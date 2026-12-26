import { fetchFplJson, fplUrl, readCachedJson, writeCachedJson } from './fpl.js';

const TTL = { bootstrap: 300, history: 600, picks: 120, live: 60, fixtures: 60 };

function percentage(value) {
  if (!Number.isFinite(value)) return null;
  const rounded = Math.round(value * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)}%`;
}
function careerProfile(past) {
  const ranked = (past || []).map(row => ({
    season: row.season_name, percentage: Number.parseFloat(row.rank_percentage)
  })).filter(row => row.season && Number.isFinite(row.percentage));
  const best = ranked.reduce((lowest, row) => !lowest || row.percentage < lowest.percentage ? row : lowest, null);
  return {
    seasons: past?.length || null,
    careerBestPct: best ? percentage(best.percentage) : null,
    careerBestSeason: best?.season ?? null,
    careerAvgPct: ranked.length
      ? percentage(ranked.reduce((sum, row) => sum + row.percentage, 0) / ranked.length) : null,
  };
}
export function isLegalFormation(players) {
  if (!Array.isArray(players) || players.length !== 11) return false;
  const counts = { 1: 0, 2: 0, 3: 0, 4: 0 };
  for (const player of players) {
    if (!Object.hasOwn(counts, player?.position)) return false;
    counts[player.position] += 1;
  }
  return counts[1] === 1 && counts[2] >= 3 && counts[2] <= 5
    && counts[3] >= 2 && counts[3] <= 5 && counts[4] >= 1 && counts[4] <= 3;
}
function finishedTeams(fixtures) {
  const status = new Map();
  for (const fixture of fixtures || []) {
    for (const id of [fixture.team_h, fixture.team_a]) {
      const values = status.get(id) || [];
      values.push(fixture.finished === true);
      status.set(id, values);
    }
  }
  return new Set([...status].filter(([, values]) => values.length && values.every(Boolean)).map(([id]) => id));
}
function pendingTeams(fixtures, finished) {
  return new Set((fixtures || []).flatMap(f => [f.team_h, f.team_a])
    .filter(id => id != null && !finished.has(id)));
}
function projectSubs(squad, finished) {
  if (!finished.size) return squad;
  const result = squad.map(player => ({ ...player }));
  const starters = result.filter(player => player.slot <= 11);
  const bench = result.filter(player => player.slot > 11).sort((a, b) => a.slot - b.slot);
  const absent = player => !player.appeared && finished.has(player.teamId);
  const active = new Map(starters.map(player => [player.id, player]));
  const used = new Set();
  for (const outgoing of starters.filter(absent)) {
    const candidates = outgoing.position === 1
      ? bench.filter(player => player.position === 1)
      : bench.filter(player => player.position !== 1);
    for (const incoming of candidates) {
      if (used.has(incoming.id) || absent(incoming)) continue;
      if (!isLegalFormation([...active.values()].filter(player => player.id !== outgoing.id).concat(incoming))) continue;
      if (!incoming.appeared) break;
      outgoing.multiplier = 0;
      outgoing.points = 0;
      outgoing.projectedOut = true;
      incoming.multiplier = 1;
      incoming.points = incoming.rawPoints;
      incoming.projectedIn = true;
      incoming.replaces = outgoing.id;
      active.delete(outgoing.id);
      active.set(incoming.id, incoming);
      used.add(incoming.id);
      break;
    }
  }
  const captain = starters.find(player => player.captain);
  const vice = result.find(player => player.viceCaptain);
  if (captain && absent(captain) && vice?.appeared && active.has(vice.id)) {
    if (vice.multiplier !== 2) vice.captaincyProjected = true;
    vice.multiplier = 2;
    vice.points = vice.rawPoints * 2;
  }
  return result;
}
function normalizeHistory(history) {
  if (!Array.isArray(history?.current) || !Array.isArray(history?.past)) return null;
  let degraded = false;
  let currentIncomplete = false;
  const current = history.current.flatMap(row => {
    if (!Number.isInteger(row?.event) || row.event <= 0 || !Number.isFinite(row?.points)) {
      degraded = true;
      currentIncomplete = true;
      return [];
    }
    if (row.total_points != null && !Number.isFinite(row.total_points)) degraded = true;
    const transfers = Number.isInteger(row.event_transfers) && row.event_transfers >= 0 ? row.event_transfers : null;
    if (row.event_transfers != null && transfers == null) degraded = true;
    const transfersCost = Number.isInteger(row.event_transfers_cost) && row.event_transfers_cost >= 0
      && row.event_transfers_cost % 4 === 0 ? row.event_transfers_cost : null;
    if (row.event_transfers_cost != null && transfersCost == null) degraded = true;
    return [{
      event: row.event, points: row.points,
      total_points: Number.isFinite(row.total_points) ? row.total_points : null,
      event_transfers: transfers, event_transfers_cost: transfersCost,
    }];
  });
  const past = history.past.flatMap(row => {
    if (!row?.season_name || typeof row.season_name !== 'string') { degraded = true; return []; }
    const pct = Number.parseFloat(row.rank_percentage);
    if (!Number.isFinite(pct)) degraded = true;
    return [{ season_name: row.season_name, rank_percentage: Number.isFinite(pct) ? String(pct) : null }];
  });
  let chipsIncomplete = false;
  let chips = null;
  if (Array.isArray(history.chips)) {
    chips = history.chips.flatMap(chip => {
      if (typeof chip?.name === 'string' && Number.isInteger(chip.event) && chip.event > 0) {
        return [{ name: chip.name, event: chip.event }];
      }
      degraded = true;
      chipsIncomplete = true;
      return [];
    });
  } else if (history.chips != null) {
    degraded = true;
    chipsIncomplete = true;
  }
  return { current, past, chips, degraded, currentIncomplete, chipsIncomplete };
}
function freeTransfersLeft(history, cap, hasNextEvent) {
  const rows = history?.current;
  if (!Array.isArray(rows) || !rows.length || !Array.isArray(history?.chips)
    || history?.currentIncomplete || history?.chipsIncomplete) return null;
  const firstEvent = rows[0]?.event;
  // A complete recent history starts at gameweek 1 or 2; free transfers start after gameweek 1.
  if (firstEvent !== 1 && firstEvent !== 2) return null;
  for (let index = 0; index < rows.length; index++) {
    const row = rows[index];
    if (index > 0 && row.event !== rows[index - 1].event + 1) return null;
    if (!Number.isInteger(row.event_transfers) || row.event_transfers < 0) return null;
    if (!Number.isInteger(row.event_transfers_cost) || row.event_transfers_cost < 0
      || row.event_transfers_cost % 4 !== 0) return null;
  }
  const chipEvents = new Set(history.chips
    .filter(chip => (chip.name === 'wildcard' || chip.name === 'freehit') && Number.isInteger(chip.event))
    .map(chip => chip.event));
  let available = 1;
  const start = firstEvent === 1 ? 1 : 0;
  for (let index = start; index < rows.length; index++) {
    const row = rows[index];
    if (chipEvents.has(row.event)) continue;
    const paid = row.event_transfers_cost / 4;
    const used = Math.max(0, row.event_transfers - paid);
    available = Math.max(0, available - used);
    if (index < rows.length - 1 || hasNextEvent) available = Math.min(cap, available + 1);
  }
  return available;
}
function normalizePicks(picks) {
  if (!Array.isArray(picks?.picks)) return null;
  return {
    picks: picks.picks.filter(p => Number.isInteger(p?.element) && Number.isInteger(p?.position)),
    entry_history: picks.entry_history ?? null,
    active_chip: typeof picks.active_chip === 'string' ? picks.active_chip : null
  };
}
function currentMonthIds(events) {
  const now = new Date();
  return new Set(events.filter(e => {
    const date = new Date(e.deadline_time);
    return date.getUTCFullYear() === now.getUTCFullYear() && date.getUTCMonth() === now.getUTCMonth();
  }).map(e => e.id));
}
async function resource(cache, state, env, key, ttl, path, validate) {
  const cached = await readCachedJson(cache, key, state);
  if (validate(cached)) { state.cacheHits += 1; return { value: cached, fresh: false }; }
  const raw = await fetchFplJson(fplUrl(env, path), state);
  if (!validate(raw)) throw new Error(`Invalid ${key}`);
  return { value: raw, fresh: true };
}
export async function managerMetrics({ entry, event, env, cache, state, eventData, seasonTotal, eventTotal }) {
  const failed = state.partialFailures;
  let bootstrap = null;
  let bootstrapFresh = false;
  let history = null;
  let picks = null;
  try {
    const loaded = await resource(cache, state, env, 'bootstrap', TTL.bootstrap, '/api/bootstrap-static/',
      value => Array.isArray(value?.events) && Array.isArray(value?.elements) && Array.isArray(value?.teams));
    bootstrap = loaded.value;
    bootstrapFresh = loaded.fresh;
  } catch { failed.push('bootstrap'); }
  try {
    const loaded = await resource(cache, state, env, `history-${entry}`, TTL.history,
      `/api/entry/${entry}/history/`, value => Array.isArray(value?.current) && Array.isArray(value?.past));
    history = normalizeHistory(loaded.value);
    if (history?.degraded) failed.push('history-shape');
    else if (loaded.fresh) state.writes.push(writeCachedJson(cache, `history-${entry}`, loaded.value, TTL.history, state));
  } catch { failed.push('history'); }
  try {
    const loaded = await resource(cache, state, env, `picks-${entry}-${event}`, TTL.picks,
      `/api/entry/${entry}/event/${event}/picks/`, value => Array.isArray(value?.picks));
    picks = normalizePicks(loaded.value);
    if (loaded.fresh) state.writes.push(writeCachedJson(cache, `picks-${entry}-${event}`, picks, TTL.picks, state));
  } catch { failed.push('picks'); }
  if (!bootstrap || !eventData?.live || !Array.isArray(eventData.fixtures)) failed.push('event');
  const players = new Map((bootstrap?.elements || []).map(p => [p.id, p]));
  const teams = new Map((bootstrap?.teams || []).map(t => [t.id, t.short_name]));
  const live = new Map((eventData?.live?.elements || []).map(p => [p.id, {
    points: Number.isFinite(p.stats?.total_points) ? p.stats.total_points : null,
    appeared: (p.stats?.minutes ?? 0) > 0 || (p.stats?.yellow_cards ?? 0) > 0 || (p.stats?.red_cards ?? 0) > 0
  }]));
  const finished = finishedTeams(eventData?.fixtures);
  const pending = pendingTeams(eventData?.fixtures, finished);
  const squad = picks ? projectSubs(picks.picks.map(pick => {
    const player = players.get(pick.element) || {};
    const stats = live.get(pick.element) || { points: null, appeared: false };
    const multiplier = pick.multiplier ?? 0;
    return {
      id: pick.element, name: player.web_name || `Player ${pick.element}`,
      team: teams.get(player.team) || '', teamId: player.team ?? null,
      position: player.element_type ?? null, slot: pick.position,
      points: stats.points == null ? null : stats.points * multiplier, rawPoints: stats.points, appeared: stats.appeared, multiplier,
      captain: Boolean(pick.is_captain), viceCaptain: Boolean(pick.is_vice_captain)
    };
  }), picks.picks.every(pick => Number.isFinite(live.get(pick.element)?.points)) ? finished : new Set()).map(player => {
    const active = player.projectedIn || ((player.slot <= 11 || picks.active_chip === 'bboost') && !player.projectedOut);
    return {
      id: player.id, name: player.name, team: player.team, position: player.position, slot: player.slot,
      points: player.points, rawPoints: player.rawPoints, multiplier: player.multiplier, captain: player.captain,
      viceCaptain: player.viceCaptain,
      ...(player.projectedIn ? { projectedIn: true, replaces: player.replaces } : {}),
      ...(player.projectedOut ? { projectedOut: true } : {}),
      ...(player.captaincyProjected ? { captaincyProjected: true } : {}),
      ...(active && player.rawPoints != null && !player.appeared && pending.has(player.teamId) ? { toPlay: true } : {})
    };
  }) : [];
  if (squad.some(player => player.points == null) && !failed.includes('event')) failed.push('event');
  const latest = history?.current.at(-1);
  const nextFreeTransfersEvent = latest && !history?.currentIncomplete && Array.isArray(bootstrap?.events)
    && bootstrap.events.some(item => item.id === latest.event + 1)
    ? latest.event + 1 : null;
  const freeTransferCap = Number.isInteger(bootstrap?.game_settings?.max_extra_free_transfers)
    ? 1 + bootstrap.game_settings.max_extra_free_transfers : null;
  const freeTransfers = freeTransferCap != null
    ? freeTransfersLeft(history, freeTransferCap, nextFreeTransfersEvent != null) : null;
  const freeTransfersEvent = freeTransfers == null ? null : nextFreeTransfersEvent;
  const hit = picks?.entry_history?.event === event && Number.isFinite(picks.entry_history.event_transfers_cost)
    ? picks.entry_history.event_transfers_cost : null;
  const official = picks?.entry_history?.event === event && Number.isFinite(picks.entry_history.points)
    ? picks.entry_history.points : null;
  const projected = squad.every(p => Number.isFinite(p.points)) && squad.some(p => p.projectedIn || p.projectedOut)
    ? squad.reduce((sum, p) => sum + p.points, 0) - (hit ?? 0) : null;
  const liveHasPoints = [...live.values()].some(p => p.points > 0);
  const gross = official === 0 && liveHasPoints ? null : (official ?? (latest?.event === event ? latest.points : null));
  const net = projected ?? (gross == null ? null : gross - (hit ?? 0));
  const monthIds = currentMonthIds(bootstrap?.events || []);
  const month = history?.current.length
    ? history.current.filter(row => monthIds.has(row.event)).reduce((sum, row) => sum + row.points, 0) : null;
  const metrics = {
    month, event: latest?.event ?? null, gameweek: net,
    gameweekGross: projected != null && hit != null ? projected + hit : hit != null && gross != null ? gross : null,
    hitCost: hit, chip: picks?.active_chip ?? null,
    freeTransfers, freeTransfersEvent,
    captain: squad.find(p => p.captain) ? { id: squad.find(p => p.captain).id, name: squad.find(p => p.captain).name } : null,
    vice: squad.find(p => p.viceCaptain) ? { id: squad.find(p => p.viceCaptain).id, name: squad.find(p => p.viceCaptain).name } : null,
    yetToPlay: picks && eventData && squad.every(p => p.points != null) ? squad.filter(p => p.toPlay).length : null,
    picksKnown: Boolean(picks), season: seasonTotal ?? latest?.total_points ?? null,
    squad, scoreSource: projected != null ? 'projection' : net != null ? 'official' : 'pending',
    ...careerProfile(history?.past)
  };
  if (eventTotal != null && metrics.gameweek == null && !liveHasPoints) {
    metrics.gameweek = eventTotal - (hit ?? 0);
    metrics.scoreSource = 'official';
  }
  if (bootstrapFresh && bootstrap) {
    state.writes.push(writeCachedJson(cache, 'bootstrap', bootstrap, TTL.bootstrap, state));
  }
  return metrics;
}
