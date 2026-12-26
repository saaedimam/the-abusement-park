import { LEAGUE_ID } from './data.js';
import { currentPlayerByEntry, escapeHtml, fplProfileUrl } from './domain.js';
import { observeMotionPlayerCards, renderMotionPlayerCard } from './motion-player-card.js';
import {
  archiveIdentity,
  chipBadge,
  compareManagers,
  formatHitScore,
  leagueOwnership,
  positionLabel,
  rankMovement,
  rivalryRecord,
} from './league.js';

// One reference timezone for both live clocks, independent of the viewer's device.
const clockOptions = { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };
const deadlineFormat = new Intl.DateTimeFormat('en-GB', {
  ...clockOptions, weekday: 'short', day: 'numeric', month: 'short',
});
const updatedFormat = new Intl.DateTimeFormat('en-GB', clockOptions);

function displayTeamName(name) {
  return String(name).replace(/\u2B50\uFE0F?/gu, '★');
}

// --- FEATURE: Live FPL Standings ---
export function liveScore(value) {
  return value === null || value === undefined ? '—' : escapeHtml(value);
}

export function renderNextDeadline(nextDeadline) {
  const deadlineEl = document.getElementById('live-deadline');
  const deadline = nextDeadline?.deadlineTime ? new Date(nextDeadline.deadlineTime) : null;
  if (!deadline || Number.isNaN(deadline.getTime())) {
    deadlineEl.hidden = true;
    deadlineEl.textContent = '';
    return;
  }

  const eventName = nextDeadline.name || `Gameweek ${nextDeadline.event}`;
  deadlineEl.textContent = `${eventName} • Deadline: ${deadlineFormat.format(deadline)} UTC`;
  deadlineEl.hidden = false;
}

function movementMarkup(team) {
  const movement = rankMovement(team.rank, team.lastRank);
  if (!movement || movement.direction === 'flat') {
    return '<span class="live-trend trend-flat" role="img" aria-label="Rank unchanged"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 8h8"/></svg></span>';
  }
  const up = movement.direction === 'up';
  const placeWord = movement.places === 1 ? 'place' : 'places';
  const label = up
    ? `Rank improved by ${movement.places} ${placeWord}`
    : `Rank declined by ${movement.places} ${placeWord}`;
  return `<span class="live-trend ${up ? 'trend-up' : 'trend-down'}" role="img" aria-label="${label}"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="${up ? 'm4 10 4-4 4 4' : 'm4 6 4 4 4-4'}"/></svg><span class="live-move">${movement.places}</span></span>`;
}

function gameweekMarkup(team) {
  const equation = formatHitScore(team.gameweekGross, team.hitCost, team.gameweek);
  // Provenance: 'projection' scores come from live player data before FPL confirms them.
  const projected = team.scoreSource === 'projection';
  const title = projected ? ' title="Projected from live player scores; official FPL total may differ"' : '';
  if (!equation) return `<span class="live-score"${title}><small>GW</small>${liveScore(team.gameweek)}</span>`;
  return `<span class="live-score"${title}><small>GW</small><span class="live-gw-net">${escapeHtml(team.gameweek)}</span><span class="live-gw-hit">${escapeHtml(equation)}</span></span>`;
}

function managerLabel(entry, fplName) {
  const safeFplName = fplName || 'Unknown manager';
  const archiveName = archiveIdentity(entry);
  return {
    playerName: archiveName || safeFplName,
    fplName: archiveName && archiveName !== safeFplName ? safeFplName : '',
  };
}

function careerMarkup(team) {
  const bits = [];
  if (team.seasons) {
    bits.push(`<span class="live-meta" title="Seasons recorded for this manager">${team.seasons} season${team.seasons === 1 ? '' : 's'}</span>`);
  }
  if (team.careerBestPct) {
    const season = team.careerBestSeason ? `, ${escapeHtml(team.careerBestSeason)}` : '';
    bits.push(`<span class="live-meta" title="Career best finish ${escapeHtml(team.careerBestPct)}${season}">Best ${escapeHtml(team.careerBestPct)}</span>`);
  }
  if (team.careerAvgPct) {
    bits.push(`<span class="live-meta" title="Career average finish">Avg ${escapeHtml(team.careerAvgPct)}</span>`);
  }
  return bits.length ? `<div class="live-team-line">${bits.join('')}</div>` : '';
}

function flagsMarkup(team) {
  const chip = chipBadge(team.chip);
  const chipHtml = chip
    ? `<span class="live-chip" title="${escapeHtml(chip.label)}" aria-label="${escapeHtml(chip.label)}">${escapeHtml(chip.code)}</span>`
    : '';
  const captain = team.captain?.name
    ? `<span class="live-role" aria-label="Captain ${escapeHtml(team.captain.name)}">C ${escapeHtml(team.captain.name)}</span>`
    : '';
  const vice = team.vice?.name
    ? `<span class="live-role" aria-label="Vice-captain ${escapeHtml(team.vice.name)}">V ${escapeHtml(team.vice.name)}</span>`
    : '';
  const toPlay = Number.isInteger(team.yetToPlay) && team.yetToPlay > 0
    ? `<span class="live-meta" aria-label="${team.yetToPlay} ${team.yetToPlay === 1 ? 'player' : 'players'} yet to play">${team.yetToPlay} to play</span>`
    : '';
  const freeTransferCount = Number.isInteger(team.freeTransfers) ? team.freeTransfers : null;
  const freeTransferSuffix = Number.isInteger(team.freeTransfersEvent) ? ` for GW ${team.freeTransfersEvent}` : '';
  const freeTransfers = freeTransferCount == null
    ? ''
    : `<span class="live-meta" title="Free transfers left${freeTransferSuffix}" aria-label="${freeTransferCount} free transfer${freeTransferCount === 1 ? '' : 's'} left${freeTransferSuffix}">${freeTransferCount} free transfer${freeTransferCount === 1 ? '' : 's'} left</span>`;
  if (!chipHtml && !captain && !vice && !toPlay && !freeTransfers) return '';
  return `<div class="live-flags">${chipHtml}${captain}${vice}${toPlay}${freeTransfers}</div>`;
}

export function renderLiveRow(team, squadExpanded = false) {
  const trend = movementMarkup(team);

  const hasSquad = Array.isArray(team.squad) && team.squad.length > 0;
  const hasProjectedSubs = hasSquad && team.squad.some(player => player.projectedIn || player.projectedOut);
  const toggle = hasSquad ? `
    <button class="live-squad-toggle" type="button" data-squad-toggle="${team.entry}"
      aria-expanded="${squadExpanded}" aria-controls="live-squad-${team.entry}">
      <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.5 9.5 8 5 12.5"/></svg>
      <span>${squadExpanded ? 'Hide players' : 'Player scores'}</span>
    </button>` : '';

  return `
    <div class="live-entry" data-live-entry="${team.entry}">
      <div class="live-row">
        <div class="live-rank"><span class="sr-only">Position </span>${team.rank}${trend}</div>
        <div class="live-identity">
          <div class="live-manager-line">
            <div class="live-manager"><a class="live-profile-link" href="${fplProfileUrl(team.entry)}" target="_blank" rel="noopener noreferrer"${team.fplName ? ` title="FPL profile · ${escapeHtml(team.fplName)}"` : ''}>${escapeHtml(team.playerName)}</a></div>
            <span class="live-team">${escapeHtml(team.teamName)}</span>
          </div>
          ${flagsMarkup(team)}
          ${careerMarkup(team)}
        </div>
        <div class="live-performance" aria-label="Month ${liveScore(team.month)}, gameweek ${formatHitScore(team.gameweekGross, team.hitCost, team.gameweek) || liveScore(team.gameweek)}, season ${liveScore(team.season)}">
          <span class="live-score"><small>Month</small>${liveScore(team.month)}</span>
          ${gameweekMarkup(team)}
          <span class="live-score"><small>Total</small>${liveScore(team.season)}</span>
        </div>
        <div class="live-actions">
          ${hasProjectedSubs ? '<span class="live-projected-chip" title="Calculated from current fixture and appearance data">Projected changes</span>' : ''}
          ${toggle}
        </div>
      </div>
      ${squadExpanded && hasSquad ? renderInlinePlayerCards(team) : ''}
    </div>
  `;
}

function renderPlayer(player, benchBoostActive = false) {
  const role = ['GK', 'DEF', 'MID', 'FWD'][player.position - 1] || '';
  const badge = player.captain ? 'C' : player.viceCaptain ? 'V' : '';
  const subBadge = player.projectedIn
    ? '<em aria-label="Projected substitute in"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4"/></svg>IN</em>'
    : player.projectedOut
      ? '<em aria-label="Projected substitute out"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13 8H3m4-4L3 8l4 4"/></svg>OUT</em>'
      : '';
  const stateClass = player.projectedIn
    ? ' live-player-sub-in'
    : player.projectedOut
      ? ' live-player-benched live-player-sub-out'
      : player.multiplier === 0 && !benchBoostActive ? ' live-player-benched' : '';
  return `
    <div class="live-player${stateClass}${player.captain ? ' live-player-captain' : ''}">
      <div class="live-player-shirt" aria-hidden="true"><span>${escapeHtml(player.team || role)}</span></div>
      <div class="live-player-name">${escapeHtml(player.name)}${badge ? `<b>${badge}</b>` : ''}${subBadge}</div>
      <div class="live-player-points">${liveScore(player.points)}</div>
    </div>`;
}

export function renderSquad(team, squadId = `live-squad-${team.entry}`) {
  const benchBoost = team.active_chip === 'bboost' || team.chip === 'bboost';
  const starters = team.squad.filter(player => {
    if (player.projectedOut) return false;
    if (player.projectedIn) return true;
    return player.slot <= 11 || (benchBoost && player.slot >= 12 && player.slot <= 15);
  });
  const bench = team.squad.filter(player => !starters.includes(player));
  const positions = [1, 2, 3, 4];
  const lines = positions
    .map(position => starters.filter(player => player.position === position))
    .filter(line => line.length);
  const unpositioned = starters.filter(player => !positions.includes(player.position));
  const hasProjectedSubs = team.squad.some(player => player.projectedIn || player.projectedOut);
  const renderSquadPlayer = player => renderPlayer(
    player,
    benchBoost && player.slot >= 12 && player.slot <= 15 && !player.projectedOut
  );
  return `
    <div class="live-squad" id="${escapeHtml(squadId)}" aria-label="${escapeHtml(team.playerName)} player scores">
      ${hasProjectedSubs ? '<p class="live-projected-note"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 5h8l-2-2m4 8H5l2 2"/></svg><strong>Projected</strong> changes use current fixture and appearance data; official FPL processing may differ.</p>' : ''}
      <div class="live-squad-pitch">
        ${lines.map(line => `<div class="live-squad-line">${line.map(renderSquadPlayer).join('')}</div>`).join('')}
      </div>
      ${unpositioned.length ? `<div class="live-squad-bench"><span>Position unavailable</span><div>${unpositioned.map(renderSquadPlayer).join('')}</div></div>` : ''}
      ${bench.length ? `<div class="live-squad-bench"><span>Bench</span><div>${bench.map(player => renderPlayer(player)).join('')}</div></div>` : ''}
    </div>`;
}

function renderInlinePlayerCards(team) {
  const id = `live-squad-${escapeHtml(team.entry)}`;
  return `<div class="motion-inline-squad" id="${id}">
    <div class="motion-inline-toolbar">
      <h3>Player score cards</h3>
      <div class="motion-inline-arrows">
        <button type="button" id="${id}-prev" data-inline-slide="-1" aria-controls="${id}-cards" aria-label="Previous player" disabled>‹</button>
        <button type="button" id="${id}-next" data-inline-slide="1" aria-controls="${id}-cards" aria-label="Next player" disabled>›</button>
      </div>
    </div>
    <div class="motion-inline-rail" id="${id}-cards" role="region" aria-label="${escapeHtml(team.playerName || team.teamName || 'Manager')} player score cards" tabindex="0">
      ${team.squad.map(player => renderMotionPlayerCard(player, team)).join('')}
    </div>
    <details class="motion-inline-pitch"><summary>Show tactical pitch</summary>${renderSquad(team, id + '-pitch')}</details>
  </div>`;
}

function mountInlinePlayerCards(panel) {
  const rail = panel.querySelector('.motion-inline-rail');
  const prev = panel.querySelector('[data-inline-slide="-1"]');
  const next = panel.querySelector('[data-inline-slide="1"]');
  const stop = observeMotionPlayerCards(rail);
  const sync = () => {
    prev.disabled = rail.scrollLeft <= 2;
    next.disabled = rail.scrollLeft >= rail.scrollWidth - rail.clientWidth - 2;
  };
  const slide = direction => {
    const first = rail.children[0], second = rail.children[1];
    if (!second) return;
    const step = second.getBoundingClientRect().left - first.getBoundingClientRect().left;
    const reduced = rail.ownerDocument.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    rail.scrollBy({ left: direction * step, behavior: reduced ? 'auto' : 'smooth' });
  };
  prev.addEventListener('click', () => slide(-1));
  next.addEventListener('click', () => slide(1));
  rail.addEventListener('scroll', sync, { passive: true });
  const resize = typeof globalThis.ResizeObserver === 'function' ? new globalThis.ResizeObserver(sync) : null;
  resize?.observe(rail);
  const raf = rail.ownerDocument.defaultView?.requestAnimationFrame;
  if (typeof raf === 'function') raf(sync);
  else sync();
  return () => { stop(); resize?.disconnect(); };
}

export function renderLiveRows(rows, expanded = false, expandedSquads = new Set(), searchTerm = '') {
  const query = displayTeamName(searchTerm).trim().toLocaleLowerCase();
  const matches = query
    ? rows.filter(team => displayTeamName(`${team.playerName} ${team.teamName}`).toLocaleLowerCase().includes(query))
    : rows;
  const visibleRows = expanded || query ? matches : matches.slice(0, 5);
  const currentMonth = new Intl.DateTimeFormat('en', { month: 'long' }).format(new Date());
  return `
    <div class="live-search">
      <label for="live-manager-search">Search all managers</label>
      <input id="live-manager-search" type="search" value="${escapeHtml(searchTerm)}" placeholder="Manager or team name" autocomplete="off">
    </div>
    <div class="live-table">
      <div class="live-table-head" aria-hidden="true">
        <span>Rank</span><span>Manager / Team</span>
        <div class="live-score-head"><span>${currentMonth}</span><span>GW</span><span>Season</span></div><span></span>
      </div>
      ${visibleRows.map(team => renderLiveRow(team, expandedSquads.has(team.entry))).join('')}
      ${!query && rows.length > 5 ? `<button type="button" class="live-toggle" aria-expanded="${expanded}" data-live-toggle>${expanded ? 'Show top 5' : `Show all (${rows.length})`}</button>` : ''}
      ${query && !matches.length ? '<p class="empty-note">No managers match that search.</p>' : ''}
      ${query ? `<p class="live-status" role="status">${matches.length} matching managers across the loaded league.</p>` : ''}
    </div>`;
}

function captureLiveFocus(container) {
  const active = container.ownerDocument.activeElement;
  if (!active || active === container || !container.contains(active)) return null;
  let find;
  if (active.id) find = () => container.ownerDocument.getElementById(active.id);
  else if (active.hasAttribute('data-live-toggle')) find = () => container.querySelector('[data-live-toggle]');
  else if (active.hasAttribute('data-squad-toggle')) {
    find = () => [...container.querySelectorAll('[data-squad-toggle]')]
      .find(button => button.dataset.squadToggle === active.dataset.squadToggle);
  } else if (active.matches('.live-profile-link')) {
    find = () => [...container.querySelectorAll('.live-profile-link')].find(link => link.href === active.href);
  }
  if (!find) return null;
  const selection = typeof active.selectionStart === 'number'
    ? [active.selectionStart, active.selectionEnd, active.selectionDirection]
    : null;
  return () => {
    const next = find();
    if (!next || !container.contains(next)) return;
    next.focus({ preventScroll: true });
    if (selection) next.setSelectionRange?.(...selection);
  };
}

export function renderLiveStandings(container, initialRows, expanded = false, expandedSquads = new Set(), searchTerm = '', status = '') {
  let rows = initialRows;
  let showAll = expanded;
  let squads = new Set(expandedSquads);
  let query = searchTerm;
  let dispose = [];

  const draw = () => {
    const restoreFocus = captureLiveFocus(container);
    const panelState = new Map([...container.querySelectorAll('.motion-inline-squad')].map(panel => [
      panel.id, [panel.querySelector('.motion-inline-rail').scrollLeft, panel.querySelector('details').open]
    ]));
    dispose.forEach(stop => stop());
    const warning = status ? `<p class="live-status" role="status">${escapeHtml(status)}</p>` : '';
    container.innerHTML = renderLiveRows(rows, showAll, squads, query) + warning;
    dispose = [...container.querySelectorAll('.motion-inline-squad')].map(panel => {
      const previous = panelState.get(panel.id);
      if (previous) {
        panel.querySelector('.motion-inline-rail').scrollLeft = previous[0];
        panel.querySelector('details').open = previous[1];
      }
      return mountInlinePlayerCards(panel);
    });
    restoreFocus?.();
    const search = container.querySelector('#live-manager-search');
    search?.addEventListener('input', () => {
      query = search.value;
      draw();
    });
    container.querySelector('[data-live-toggle]')?.addEventListener('click', () => {
      showAll = !showAll;
      draw();
      container.querySelector('[data-live-toggle]')?.focus();
    });
    container.querySelectorAll('[data-squad-toggle]').forEach(button => button.addEventListener('click', () => {
      const entry = Number(button.dataset.squadToggle);
      if (squads.has(entry)) squads.delete(entry);
      else squads.add(entry);
      draw();
      container.querySelector(`[data-squad-toggle="${entry}"]`)?.focus();
    }));
  };

  draw();
  return {
    update(nextRows, nextStatus = status) {
      rows = nextRows;
      status = nextStatus;
      draw();
    },
  };
}

function ownerPhrase(owner) {
  return `${escapeHtml(owner.managerName)}${owner.benched ? ' (bench)' : ''}`;
}

function ownershipNote(ownership) {
  const loaded = `${ownership.managersCounted} squad${ownership.managersCounted === 1 ? '' : 's'} loaded`;
  if (!ownership.squadsUnavailable) return `This mini-league only. ${loaded}.`;
  const missing = `${ownership.squadsUnavailable} could not be loaded`;
  return `This mini-league only. ${loaded}. ${missing}. Refresh the page to try again.`;
}

function renderOwnership(managers) {
  const ownership = leagueOwnership(managers);
  if (!ownership.managersCounted) {
    return `<section class="live-panel" aria-labelledby="live-ownership-title">
      <h3 id="live-ownership-title" class="live-panel-title">League picks</h3>
      <p class="empty-note">Squads are not available for this gameweek.</p>
    </section>`;
  }
  const captainTotal = ownership.captaincy.reduce((sum, player) => sum + player.captains.length, 0);
  const captainSegments = ownership.captaincy.map(player => {
    const count = player.captains.length;
    const percentage = Math.round((count / ownership.managersCounted) * 100);
    return `<span class="live-captain-segment" style="width:${percentage}%" aria-hidden="true"></span>`;
  }).join('');
  const captainLegend = ownership.captaincy.map(player => {
    const count = player.captains.length;
    const percentage = Math.round((count / ownership.managersCounted) * 100);
    return `<li><span class="live-pick-name">${escapeHtml(player.name)}</span><span>${count}/${ownership.managersCounted} managers · ${percentage}%</span></li>`;
  }).join('');
  const unassigned = Math.max(0, ownership.managersCounted - captainTotal);
  const unassignedPercent = Math.round((unassigned / ownership.managersCounted) * 100);
  const differentials = ownership.differentials.map(player => `
    <li><span class="live-pick-name">${escapeHtml(player.name)}</span>
      <span>${ownerPhrase(player.owners[0])}</span></li>`).join('');
  const everyone = ownership.players.map(player => `
    <li><span class="live-pick-name">${escapeHtml(player.name)}</span>
      <span>${player.owners.length} own, ${player.benched} bench${player.captains.length ? `, C ${player.captains.map(owner => escapeHtml(owner.managerName)).join(', ')}` : ''}</span></li>`).join('');
  const gap = ownership.squadsUnavailable
    ? `<p class="live-gap" role="status">${ownership.squadsUnavailable} squad${ownership.squadsUnavailable === 1 ? '' : 's'} missing from this view.</p>`
    : '';
  return `<section class="live-panel" aria-labelledby="live-ownership-title">
    <h3 id="live-ownership-title" class="live-panel-title">League picks</h3>
    <p class="live-panel-note">${ownershipNote(ownership)}</p>
    ${gap}
    <h4 class="live-panel-label">Captaincy distribution · ${ownership.managersCounted} squads</h4>
    ${ownership.captaincy.length ? `<div class="live-captain-bar" role="img" aria-label="Captaincy distribution across ${ownership.managersCounted} loaded squads">${captainSegments}${unassigned ? `<span class="live-captain-unassigned" style="width:${unassignedPercent}%" aria-hidden="true"></span>` : ''}</div>
      <ul class="live-captain-legend">${captainLegend}${unassigned ? `<li><span class="live-pick-name">No captain data</span><span>${unassigned}/${ownership.managersCounted} managers · ${unassignedPercent}%</span></li>` : ''}</ul>`
      : '<p class="empty-note">No captain is marked.</p>'}
    <details class="live-pick-details">
      <summary>Owned by one manager (${ownership.differentials.length})</summary>
      ${differentials ? `<ul class="live-pick-list">${differentials}</ul>` : '<p class="empty-note">No single-manager picks.</p>'}
    </details>
    <details class="live-pick-details">
      <summary>Every pick in the league (${ownership.players.length})</summary>
      <ul class="live-pick-list">${everyone}</ul>
    </details>
  </section>`;
}

export function squadList(manager) {
  const squad = manager.squad || [];
  // Bench Boost scores slots 12–15, matching leagueOwnership. Only a projected-out player is benched.
  const benchBoost = manager.chip === 'bboost';
  const starting = squad.filter(player => {
    if (player.projectedOut) return false;
    if (player.projectedIn) return true;
    if (benchBoost) return player.multiplier !== 0;
    return player.multiplier !== 0 && player.slot <= 11;
  });
  const bench = squad.filter(player => !starting.includes(player));
  const item = player => `<li><span class="live-pick-name">${escapeHtml(player.name)}</span> <span>${player.captain ? 'C ' : ''}${player.viceCaptain ? 'V ' : ''}${liveScore(player.points)}</span></li>`;
  return `<article class="live-compare-side">
    <h4 class="live-compare-name">${escapeHtml(manager.playerName)}</h4>
    ${squad.length ? `<h5 class="live-compare-kicker">Playing</h5><ul class="live-pick-list">${starting.map(item).join('')}</ul>
      ${bench.length ? `<h5 class="live-compare-kicker">Bench</h5><ul class="live-pick-list">${bench.map(item).join('')}</ul>` : ''}` : '<p class="empty-note">Squad unavailable.</p>'}
  </article>`;
}

function formatSigned(value) {
  if (value == null || !Number.isFinite(value)) return '—';
  if (value > 0) return `+${escapeHtml(value)}`;
  if (value < 0) return `−${escapeHtml(Math.abs(value))}`;
  return '0';
}

function formatHitValue(value) {
  if (value == null || !Number.isFinite(value)) return '—';
  if (value > 0) return `−${escapeHtml(value)}`;
  return '0';
}

function formatScoreSource(source) {
  if (source === 'projection') return 'Projected';
  if (source === 'official') return 'Official';
  if (source === 'pending') return 'Pending';
  return 'Unavailable';
}

function formatMarginSummary(gap, leftName, rightName) {
  if (!gap?.available) return '<span class="live-compare-margin-text">Unavailable</span>';
  if (gap.isTie) {
    return '<span class="live-compare-margin-text">Level · <strong>1</strong> to lead outright</span>';
  }
  const leaderName = gap.leader === 'left' ? leftName : rightName;
  const trailingName = gap.trailing === 'left' ? leftName : rightName;
  return `<span class="live-compare-margin-text"><strong>${escapeHtml(leaderName)}</strong> leads by ${escapeHtml(gap.margin)} · ${escapeHtml(trailingName)} needs <strong>${escapeHtml(gap.toLevel)}</strong> to level, <strong>${escapeHtml(gap.toLead)}</strong> to lead</span>`;
}

function compareBadges(player) {
  const badges = [];
  if (player.tripleCaptain) badges.push('<span class="live-compare-badge is-cap">TC</span>');
  else if (player.captain) badges.push('<span class="live-compare-badge is-cap">C</span>');
  if (player.viceCaptain) badges.push('<span class="live-compare-badge">V</span>');
  if (player.captaincyProjected) badges.push('<span class="live-compare-badge is-proj">Proj C</span>');
  if (player.multiplier > 1 && !player.tripleCaptain) badges.push(`<span class="live-compare-badge">×${escapeHtml(player.multiplier)}</span>`);
  if (player.projectedIn) badges.push('<span class="live-compare-badge is-proj">Proj IN</span>');
  if (player.projectedOut) badges.push('<span class="live-compare-badge is-proj">Proj OUT</span>');
  if (player.benched && !player.projectedOut) badges.push('<span class="live-compare-badge is-bench">Bench</span>');
  if (player.toPlay) badges.push('<span class="live-compare-badge is-pending">To play</span>');
  return badges.length ? `<span class="live-compare-badges">${badges.join('')}</span>` : '';
}

function renderExclusiveSide(title, groups, subtotal) {
  const body = groups.length
    ? groups.map(group => `
        <div class="live-compare-pos-group">
          <div class="live-compare-pos-head">
            <span>${escapeHtml(group.code)}</span>
            <span class="live-compare-num">${liveScore(group.subtotal)}</span>
          </div>
          <ul class="live-compare-list">${group.players.map(player => {
            const meta = [player.team, positionLabel(player.position)].filter(Boolean).join(' · ');
            const rawNote = player.benched && player.rawPoints != null
              ? `<span class="live-compare-raw">raw ${escapeHtml(player.rawPoints)}</span>`
              : '';
            return `<li class="live-compare-row${player.benched ? ' is-benched' : ''}">
              <div class="live-compare-player">
                <span class="live-compare-player-name">${escapeHtml(player.name)}</span>
                <span class="live-compare-player-meta">${escapeHtml(meta)}${rawNote}</span>
                ${compareBadges(player)}
              </div>
              <span class="live-compare-pts live-compare-num">${liveScore(player.countedPoints)}</span>
            </li>`;
          }).join('')}</ul>
        </div>`).join('')
    : '<p class="empty-note">None</p>';
  return `<section class="live-compare-side-card">
    <div class="live-compare-side-head">
      <h4 class="live-panel-label">${escapeHtml(title)}</h4>
      <span class="live-compare-subtotal live-compare-num">${liveScore(subtotal)}</span>
    </div>
    ${body}
  </section>`;
}

function renderSharedPairRow(pair) {
  const meta = [pair.team, positionLabel(pair.position)].filter(Boolean).join(' · ');
  const sideText = (side) => {
    const rawNote = side.benched && side.rawPoints != null
      ? ` <span class="live-compare-raw">(raw ${escapeHtml(side.rawPoints)})</span>`
      : '';
    return `<span class="live-compare-shared-cell">${liveScore(side.countedPoints)}${compareBadges(side)}${rawNote}</span>`;
  };
  return `<li class="live-compare-shared-row">
    <div class="live-compare-player">
      <span class="live-compare-player-name">${escapeHtml(pair.name)}</span>
      <span class="live-compare-player-meta">${escapeHtml(meta)}</span>
    </div>
    <div class="live-compare-shared-scores">
      ${sideText(pair.left)}
      ${sideText(pair.right)}
      <span class="live-compare-shared-diff live-compare-num">${formatSigned(pair.diff)}</span>
    </div>
  </li>`;
}

function renderExposureCard(label, side, manager) {
  const chip = manager.chipInfo ? `${escapeHtml(manager.chipInfo.label)} (${escapeHtml(manager.chipInfo.code)})` : 'None';
  const captain = side.captainName
    ? `${escapeHtml(side.captainName)}${side.captainProjected ? ' (projected)' : ''}${side.captainToPlay ? ` · ${escapeHtml(side.captainExposure)} to play` : ''}`
    : '—';
  const vice = side.viceName || manager.vice?.name ? escapeHtml(side.viceName || manager.vice.name) : '—';
  const toPlayDetail = side.toPlayTotal == null
    ? '—'
    : side.toPlayExclusive != null && side.toPlayShared != null
      ? `${escapeHtml(side.toPlayTotal)} (${escapeHtml(side.toPlayExclusive)} excl · ${escapeHtml(side.toPlayShared)} shared)`
      : escapeHtml(side.toPlayTotal);
  return `<div class="live-compare-exposure-card">
    <h5 class="live-compare-exposure-title">${escapeHtml(label)}</h5>
    <dl class="live-compare-dl">
      <div><dt>Captain</dt><dd>${captain}</dd></div>
      <div><dt>Vice</dt><dd>${vice}</dd></div>
      <div><dt>Active chip</dt><dd>${chip}</dd></div>
      <div><dt>To play</dt><dd>${toPlayDetail}</dd></div>
    </dl>
  </div>`;
}

function renderReconciliationTable(cmp) {
  const l = cmp.reconciliation.left;
  const r = cmp.reconciliation.right;
  const row = (label, leftVal, rightVal, diffVal = '') => `
    <tr>
      <th scope="row">${escapeHtml(label)}</th>
      <td class="live-compare-num">${leftVal}</td>
      <td class="live-compare-num">${rightVal}</td>
      <td class="live-compare-num">${diffVal}</td>
    </tr>`;
  const discrepancyNotes = [];
  if (l.hasDiscrepancy) {
    discrepancyNotes.push(`${escapeHtml(cmp.left.playerName)}: squad sum differs from reported score by ${formatSigned(l.grossDiscrepancy ?? l.netDiscrepancy)}.`);
  }
  if (r.hasDiscrepancy) {
    discrepancyNotes.push(`${escapeHtml(cmp.right.playerName)}: squad sum differs from reported score by ${formatSigned(r.grossDiscrepancy ?? r.netDiscrepancy)}.`);
  }
  return `<section class="live-compare-block" aria-label="Gameweek gap breakdown">
    <h4 class="live-panel-label">GW gap breakdown</h4>
    <div class="live-compare-table-wrap" role="region" aria-label="Gameweek gap breakdown table" tabindex="0">
      <table class="live-compare-table">
        <thead>
          <tr>
            <th scope="col">Line</th>
            <th scope="col" class="live-compare-num">${escapeHtml(cmp.left.playerName)}</th>
            <th scope="col" class="live-compare-num">${escapeHtml(cmp.right.playerName)}</th>
            <th scope="col" class="live-compare-num">Δ</th>
          </tr>
        </thead>
        <tbody>
          ${row('Exclusive picks', liveScore(l.exclusiveTotal), liveScore(r.exclusiveTotal), formatSigned(cmp.exclusive.advantage.diff))}
          ${row('Shared picks', liveScore(l.sharedTotal), liveScore(r.sharedTotal), formatSigned(cmp.shared.advantage.diff))}
          ${row('Squad gross', liveScore(l.squadGross), liveScore(r.squadGross), formatSigned(cmp.reconciliation.explainedGrossDiff))}
          ${row('Reported gross', liveScore(l.reportedGross), liveScore(r.reportedGross), '—')}
          ${row('Transfer hits', formatHitValue(l.hitCost), formatHitValue(r.hitCost), formatSigned(cmp.reconciliation.hitDiff))}
          ${row('GW net', liveScore(l.reportedNet), liveScore(r.reportedNet), formatSigned(cmp.margins.gameweek.diff))}
        </tbody>
      </table>
    </div>
    ${discrepancyNotes.length ? `<p class="live-compare-note is-warning" role="status">Reconciliation note: ${discrepancyNotes.join(' ')}</p>` : ''}
    <p class="live-panel-note">Counted scores already include captaincy and chip multipliers; hits apply once. Raw bench points are shown separately and excluded from totals unless Bench Boost is active.</p>
  </section>`;
}

export function renderComparison(left, right, currentEvent = null) {
  if (!left || !right) return '<p class="empty-note">Choose two managers.</p>';
  const cmp = compareManagers(left, right, { currentEvent });
  const gwLabel = cmp.currentEvent ? `GW ${escapeHtml(cmp.currentEvent)}` : 'Gameweek';

  const statusBits = [];
  if (cmp.hasProjected) statusBits.push('Includes projected scores/captaincy or auto-subs.');
  if (cmp.left.freshness && cmp.left.freshness !== 'fresh') statusBits.push(`${cmp.left.playerName}: ${cmp.left.freshness} data.`);
  if (cmp.right.freshness && cmp.right.freshness !== 'fresh') statusBits.push(`${cmp.right.playerName}: ${cmp.right.freshness} data.`);
  if (cmp.eventMismatch) statusBits.push(`Gameweek mismatch (${cmp.left.playerName} GW ${cmp.left.event}, ${cmp.right.playerName} GW ${cmp.right.event}).`);

  const coverage = `<p class="live-panel-note">Squad coverage: ${escapeHtml(cmp.left.playerName)} — ${cmp.left.picksKnown ? 'loaded' : 'unavailable'} (${escapeHtml(cmp.left.freshness || 'unknown freshness')}); ${escapeHtml(cmp.right.playerName)} — ${cmp.right.picksKnown ? 'loaded' : 'unavailable'} (${escapeHtml(cmp.right.freshness || 'unknown freshness')}).</p>`;
  const notice = statusBits.length ? `<p class="live-gap" role="status">${escapeHtml(statusBits.join(' '))}</p>` : '';

  const scoreboard = `<section class="live-compare-scoreboard" aria-label="Head-to-head scoreboard">
    <div class="live-compare-score-head">
      <div class="live-compare-col">
        <span class="live-compare-kicker">${escapeHtml(cmp.left.playerName)}</span>
        <span class="live-compare-big-score live-compare-num">${liveScore(cmp.left.gameweekNet)}</span>
        <span class="live-compare-source">${escapeHtml(gwLabel)} net · ${escapeHtml(formatScoreSource(cmp.left.scoreSource))}</span>
      </div>
      <div class="live-compare-col">
        <span class="live-compare-kicker">${escapeHtml(cmp.right.playerName)}</span>
        <span class="live-compare-big-score live-compare-num">${liveScore(cmp.right.gameweekNet)}</span>
        <span class="live-compare-source">${escapeHtml(gwLabel)} net · ${escapeHtml(formatScoreSource(cmp.right.scoreSource))}</span>
      </div>
    </div>
    <div class="live-compare-table-wrap" role="region" aria-label="Head-to-head comparison table" tabindex="0">
      <table class="live-compare-table">
        <thead>
          <tr>
            <th scope="col">Metric</th>
            <th scope="col" class="live-compare-num">${escapeHtml(cmp.left.playerName)}</th>
            <th scope="col" class="live-compare-num">${escapeHtml(cmp.right.playerName)}</th>
          </tr>
        </thead>
        <tbody>
          <tr><th scope="row">League rank</th><td class="live-compare-num">${cmp.left.rank != null ? escapeHtml(cmp.left.rank) : '—'}</td><td class="live-compare-num">${cmp.right.rank != null ? escapeHtml(cmp.right.rank) : '—'}</td></tr>
          <tr><th scope="row">Overall season</th><td class="live-compare-num">${liveScore(cmp.left.season)}</td><td class="live-compare-num">${liveScore(cmp.right.season)}</td></tr>
          <tr><th scope="row">Month (recorded)</th><td class="live-compare-num">${liveScore(cmp.left.month)}</td><td class="live-compare-num">${liveScore(cmp.right.month)}</td></tr>
          <tr><th scope="row">GW gross</th><td class="live-compare-num">${liveScore(cmp.left.gameweekGross)}</td><td class="live-compare-num">${liveScore(cmp.right.gameweekGross)}</td></tr>
          <tr><th scope="row">Transfer hits</th><td class="live-compare-num">${formatHitValue(cmp.left.hitCost)}</td><td class="live-compare-num">${formatHitValue(cmp.right.hitCost)}</td></tr>
          <tr><th scope="row">GW net</th><td class="live-compare-num">${liveScore(cmp.left.gameweekNet)}</td><td class="live-compare-num">${liveScore(cmp.right.gameweekNet)}</td></tr>
        </tbody>
      </table>
    </div>
    <ul class="live-compare-margins" aria-label="Leader and margin summary">
      <li><span class="live-compare-margin-label">Overall</span>${formatMarginSummary(cmp.margins.overall, cmp.left.playerName, cmp.right.playerName)}</li>
      <li><span class="live-compare-margin-label">Month</span>${formatMarginSummary(cmp.margins.month, cmp.left.playerName, cmp.right.playerName)}</li>
      <li><span class="live-compare-margin-label">${escapeHtml(gwLabel)} net</span>${formatMarginSummary(cmp.margins.gameweek, cmp.left.playerName, cmp.right.playerName)}</li>
    </ul>
    <p class="live-panel-note">League tie-breaks are separate from points needed to draw level or lead outright.</p>
  </section>`;

  const rivalry = rivalryRecord(left.entry, right.entry);
  const rivalryHtml = rivalry.available
    ? `<details class="live-pick-details live-rivalry" aria-label="Archive rivalry">
        <summary>Archive rivalry</summary>
        <p>${escapeHtml(rivalry.leftName)} ${rivalry.leftTitles} title${rivalry.leftTitles === 1 ? '' : 's'} · ${escapeHtml(rivalry.rightName)} ${rivalry.rightTitles} title${rivalry.rightTitles === 1 ? '' : 's'}.</p>
        <p>${escapeHtml(rivalry.leftName)} won ${rivalry.leftTitlesOverRight} season${rivalry.leftTitlesOverRight === 1 ? '' : 's'} with ${escapeHtml(rivalry.rightName)} runner-up. ${escapeHtml(rivalry.rightName)} won ${rivalry.rightTitlesOverLeft} with ${escapeHtml(rivalry.leftName)} runner-up.</p>
        ${rivalry.meetings.length ? `<ul class="live-pick-list">${rivalry.meetings.map(season => `<li>${escapeHtml(season.year)} · ${escapeHtml(season.winner)} beat ${escapeHtml(season.runnerUp)}</li>`).join('')}</ul>` : ''}
        <p class="live-panel-note">${escapeHtml(rivalry.note)}</p>
      </details>`
    : `<details class="live-pick-details live-rivalry" aria-label="Archive rivalry"><summary>Archive rivalry</summary><p class="live-panel-note">${escapeHtml(rivalry.note)}</p></details>`;

  const squadDetails = `<details class="live-pick-details"><summary>Full squad detail</summary><div class="live-compare-squads">${squadList(left)}${squadList(right)}</div></details>`;

  if (!cmp.canCompareSquads) {
    const reason = cmp.eventMismatch
      ? 'Squad comparison withheld because the selected managers are on different gameweeks.'
      : 'Partial comparison. Exclusive and shared picks are withheld until both squads are available.';
    return `${scoreboard}${coverage}${notice}<p class="live-gap" role="status">${escapeHtml(reason)}</p>${squadDetails}${rivalryHtml}`;
  }

  const unequalHtml = cmp.shared.unequal.length
    ? `<ul class="live-compare-list live-compare-shared-list">${cmp.shared.unequal.map(renderSharedPairRow).join('')}</ul>`
    : '<p class="empty-note">No unequal shared contributions.</p>';
  const equalHtml = cmp.shared.equal.length
    ? `<details class="live-pick-details"><summary>Equal shared picks (${cmp.shared.equal.length})</summary><ul class="live-compare-list live-compare-shared-list">${cmp.shared.equal.map(renderSharedPairRow).join('')}</ul></details>`
    : '';

  const exclusiveSummary = cmp.exclusive.advantage.available
    ? `<p class="live-panel-note">Exclusive advantage: ${formatMarginSummary(cmp.exclusive.advantage, cmp.left.playerName, cmp.right.playerName)}</p>`
    : '';

  return `${scoreboard}${coverage}${notice}
    <section class="live-compare-block" aria-label="Exposure summary">
      <h4 class="live-panel-label">Captaincy &amp; remaining exposure</h4>
      <div class="live-compare-exposure-grid">
        ${renderExposureCard(cmp.left.playerName, cmp.exposure.left, cmp.left)}
        ${renderExposureCard(cmp.right.playerName, cmp.exposure.right, cmp.right)}
      </div>
    </section>
    <section class="live-compare-block" aria-label="Exclusive picks">
      ${exclusiveSummary}
      <div class="live-differential-grid">
        ${renderExclusiveSide(`Only ${cmp.left.playerName} (${cmp.exclusive.left.length})`, cmp.exclusive.leftGroups, cmp.exclusive.leftTotal)}
        ${renderExclusiveSide(`Only ${cmp.right.playerName} (${cmp.exclusive.right.length})`, cmp.exclusive.rightGroups, cmp.exclusive.rightTotal)}
      </div>
    </section>
    <section class="live-compare-block" aria-label="Shared picks">
      <div class="live-compare-side-head">
        <h4 class="live-panel-label">Shared picks (${cmp.shared.pairs.length})</h4>
        <span class="live-compare-subtotal live-compare-num">${liveScore(cmp.shared.leftTotal)} vs ${liveScore(cmp.shared.rightTotal)}</span>
      </div>
      <div class="live-compare-shared-head" aria-hidden="true">
        <span>Player</span>
        <span class="live-compare-shared-scores">
          <span>${escapeHtml(cmp.left.playerName)}</span>
          <span>${escapeHtml(cmp.right.playerName)}</span>
          <span>Δ</span>
        </span>
      </div>
      ${unequalHtml}
      ${equalHtml}
    </section>
    ${renderReconciliationTable(cmp)}
    ${squadDetails}
    ${rivalryHtml}`;
}

function renderCompareControls(rows) {
  const options = rows.map(team => `<option value="${team.entry}">${escapeHtml(team.playerName)}</option>`).join('');
  return `<section class="live-panel" aria-labelledby="live-compare-title">
    <h3 id="live-compare-title" class="live-panel-title">Compare managers</h3>
    <div class="live-compare-picks">
      <label for="compare-a">First manager <select id="compare-a">${options}</select></label>
      <button type="button" id="compare-swap" class="live-compare-swap" aria-label="Swap compared managers">⇄ Swap</button>
      <label for="compare-b">Second manager <select id="compare-b">${options}</select></label>
    </div>
    <div id="live-compare-result" aria-live="polite"></div>
  </section>`;
}

function bindComparison(rows, currentEvent = null) {
  const root = document.getElementById('live-compare');
  if (!root) return;
  root.hidden = rows.length < 2;
  if (rows.length < 2) {
    root.innerHTML = '';
    return;
  }
  const restoreFocus = captureLiveFocus(root);
  const previousFirst = root.querySelector('#compare-a')?.value;
  const previousSecond = root.querySelector('#compare-b')?.value;
  const entries = rows.map(team => String(team.entry));
  root.innerHTML = renderCompareControls(rows);
  const first = root.querySelector('#compare-a');
  const second = root.querySelector('#compare-b');
  const swap = root.querySelector('#compare-swap');
  const result = root.querySelector('#live-compare-result');
  first.value = entries.includes(previousFirst) ? previousFirst : entries[0];
  second.value = entries.includes(previousSecond) ? previousSecond : entries.find(entry => entry !== first.value);
  const draw = () => {
    const left = rows.find(team => String(team.entry) === first.value);
    const right = rows.find(team => String(team.entry) === second.value);
    if (left && right && left.entry === right.entry) {
      result.innerHTML = '<p class="empty-note">Choose two different managers.</p>';
      return;
    }
    result.innerHTML = renderComparison(left, right, currentEvent);
  };
  first.addEventListener('change', draw);
  second.addEventListener('change', draw);
  swap?.addEventListener('click', () => {
    const prevA = first.value;
    first.value = second.value;
    second.value = prevA;
    draw();
  });
  draw();
  restoreFocus?.();
}

function setLiveJump(rows) {
  const jump = document.getElementById('live-jump');
  if (!jump) return;
  jump.hidden = !rows;
  const compareLink = document.getElementById('live-jump-compare');
  if (compareLink) compareLink.hidden = !rows || rows.length < 2;
}

function showLivePanels(rows, currentEvent = null) {
  const ownership = document.getElementById('live-ownership');
  if (ownership) {
    ownership.hidden = false;
    ownership.innerHTML = renderOwnership(rows);
  }
  setLiveJump(rows);
  bindComparison(rows, currentEvent);
}

function hideLivePanels() {
  setLiveJump(null);
  for (const id of ['live-ownership', 'live-compare']) {
    const panel = document.getElementById(id);
    if (!panel) continue;
    panel.hidden = true;
    panel.innerHTML = '';
  }
}

function hasStandings(data) {
  return Array.isArray(data?.standings?.results) && Array.isArray(data?.new_entries?.results);
}

async function fetchStandingsPayload() {
  const response = await fetch('./api/standings', {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error('Network response was not ok');
  const data = await response.json();
  if (!hasStandings(data)) throw new Error('Standings payload was incomplete');
  return data;
}
async function fetchManagerMetrics(entry, event) {
  try {
    const response = await fetch(`./api/war-room/manager/${entry}?event=${event}`, {
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return { metrics: {}, unavailable: true };
    const data = await response.json();
    return {
      metrics: data?.metrics || {},
      freshness: data?.meta?.freshness ?? (data?.meta?.degraded ? 'degraded' : null),
      unavailable: !data?.metrics || data?.meta?.degraded === true || ['degraded', 'stale'].includes(data?.meta?.freshness),
    };
  } catch {
    // War Room metrics are optional enrichment; standings stay usable without them.
    return { metrics: {}, unavailable: true };
  }
}
function metricFields(metrics, fallbackSeason, career = {}) {
  return {
    careerBestPct: career.careerBestPct ?? metrics.careerBestPct,
    careerBestSeason: career.careerBestSeason ?? metrics.careerBestSeason,
    careerAvgPct: career.careerAvgPct ?? metrics.careerAvgPct,
    seasons: career.seasons ?? metrics.seasons,
    month: metrics.month,
    event: Number.isInteger(metrics.event) ? metrics.event : null,
    gameweek: metrics.gameweek,
    scoreSource: metrics.scoreSource ?? null,
    gameweekGross: metrics.gameweekGross ?? null,
    hitCost: metrics.hitCost ?? null,
    freeTransfers: Number.isInteger(metrics.freeTransfers) ? metrics.freeTransfers : null,
    freeTransfersEvent: Number.isInteger(metrics.freeTransfersEvent) ? metrics.freeTransfersEvent : null,
    chip: metrics.active_chip ?? metrics.chip ?? null,
    active_chip: metrics.active_chip ?? metrics.chip ?? null,
    captain: metrics.captain ?? null,
    vice: metrics.vice ?? null,
    yetToPlay: Number.isInteger(metrics.yetToPlay) ? metrics.yetToPlay : null,
    picksKnown: metrics.picksKnown === true,
    season: metrics.season ?? fallbackSeason,
    squad: metrics.squad || [],
  };
}
function standingsStatus(meta, managerDetailsUnavailable = false) {
  const stale = meta?.stale === true || meta?.freshness === 'stale';
  const degraded = meta?.degraded === true || meta?.freshness === 'degraded';
  const updated = new Date(meta?.fetchedAt ?? NaN);
  const time = Number.isNaN(updated.getTime()) ? '' : `${updatedFormat.format(updated)} UTC`;
  const warning = degraded || managerDetailsUnavailable ? 'Some live details are unavailable.' : '';
  if (stale) return [time ? `Stale standings from ${time}. These are not live results.` : 'Stale standings. These are not live results.', warning].filter(Boolean).join(' ');
  return [time ? `Last updated ${time}${warning ? '.' : ''}` : '', warning].filter(Boolean).join(' ');
}

export async function loadLiveStandings() {
  const container = document.getElementById('live-widget-content');
  if (!LEAGUE_ID) {
    container.innerHTML = '<div class="empty-note">Set LEAGUE_ID at the top of the script to see live standings.</div>';
    hideLivePanels();
    return;
  }
  try {
    const data = await fetchStandingsPayload();
    renderNextDeadline(data.meta?.nextDeadline);
    const currentEvent = data.meta?.currentEvent;
    const standingsRows = data.standings.results.map(team => {
      const career = currentPlayerByEntry.get(team.entry) || {};
      const label = managerLabel(team.entry, team.player_name);
      return {
        entry: team.entry,
        playerName: label.playerName,
        fplName: label.fplName,
        teamName: displayTeamName(team.entry_name || 'Unknown team'),
        rank: team.rank,
        lastRank: team.last_rank,
        standingsTotal: team.total,
        ...metricFields({}, team.total, career),
      };
    });
    const newEntryRows = data.new_entries.results.map((team, index) => {
      const career = currentPlayerByEntry.get(team.entry) || {};
      const fplName = [team.player_first_name, team.player_last_name].filter(Boolean).join(' ');
      const label = managerLabel(team.entry, fplName);
      return {
        entry: team.entry,
        playerName: label.playerName,
        fplName: label.fplName,
        teamName: displayTeamName(team.entry_name || 'Unknown team'),
        rank: index + 1,
        lastRank: 0,
        ...metricFields({}, 'New', career),
      };
    });
    const rows = standingsRows.length ? standingsRows : newEntryRows;
    const liveView = renderLiveStandings(container, rows, false, new Set(), '', standingsStatus(data.meta));
    showLivePanels(rows, currentEvent);
    if (typeof window.CustomEvent === 'function') window.dispatchEvent(new window.CustomEvent('crystal:standings', {
      detail: { currentEvent, rows, freshness: data.meta?.freshness, stale: data.meta?.stale, degraded: data.meta?.degraded }
    }));
    const stale = data.meta?.stale === true || data.meta?.freshness === 'stale';
    const heading = document.querySelector('#live-widget-section .section-label');
    if (heading) {
      const eventLabel = Number.isInteger(currentEvent) && currentEvent > 0 ? ` · GW ${currentEvent}` : '';
      heading.textContent = `${stale ? 'LAST KNOWN STANDINGS' : 'LEAGUE STANDINGS'}${eventLabel}`;
    }
    if (Number.isInteger(currentEvent) && currentEvent > 0) {
      const metricsList = await Promise.all(rows.map(row => fetchManagerMetrics(row.entry, currentEvent)));
      rows.forEach((row, index) => {
        const career = currentPlayerByEntry.get(row.entry) || {};
        const { metrics, freshness } = metricsList[index];
        Object.assign(row, metricFields(metrics, row.season, career), { managerFreshness: freshness });
      });
      liveView.update(rows, standingsStatus(data.meta, metricsList.some(result => result.unavailable)));
      showLivePanels(rows, currentEvent);
      if (typeof window.CustomEvent === 'function') window.dispatchEvent(new window.CustomEvent('crystal:standings', {
        detail: { currentEvent, rows, freshness: data.meta?.freshness, stale: data.meta?.stale, degraded: data.meta?.degraded }
      }));
    }
  } catch (error) {
    console.error("Error fetching live FPL data:", error);
    renderNextDeadline(null);
    hideLivePanels();
    if (typeof window.CustomEvent === 'function') window.dispatchEvent(new window.CustomEvent('crystal:standings', { detail: { rows: [], unavailable: true } }));
    container.innerHTML = '<div class="empty-note" role="status">Live standings are temporarily unavailable. Please try again shortly. <button type="button" class="live-retry" data-live-retry>Retry</button></div>';
    container.querySelector('[data-live-retry]')?.addEventListener('click', () => loadLiveStandings());
  }
}
