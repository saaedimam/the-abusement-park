import { seasons } from './data.js';
import { currentPlayerByEntry, normalizeName } from './domain.js';

const CHIP_LABELS = {
  wildcard: ['WC', 'Wildcard'],
  bboost: ['BB', 'Bench Boost'],
  freehit: ['FH', 'Free Hit'],
  '3xc': ['TC', 'Triple Captain'],
};

export function chipBadge(chip) {
  if (typeof chip !== 'string' || !chip.trim()) return null;
  const known = CHIP_LABELS[chip];
  if (known) return { code: known[0], label: known[1] };
  return { code: chip.trim().slice(0, 4).toUpperCase(), label: chip.trim() };
}

export function rankMovement(rank, lastRank) {
  if (!Number.isInteger(rank) || !Number.isInteger(lastRank) || lastRank <= 0) return null;
  const delta = lastRank - rank;
  if (delta > 0) return { direction: 'up', places: delta };
  if (delta < 0) return { direction: 'down', places: -delta };
  return { direction: 'flat', places: 0 };
}

export function formatHitScore(gross, hitCost, net) {
  if (!Number.isFinite(hitCost) || hitCost <= 0 || !Number.isFinite(gross) || !Number.isFinite(net)) return null;
  return `${gross} (−${hitCost}) = ${net}`;
}

function isBenched(player) {
  if (player.projectedIn) return false;
  if (player.projectedOut) return true;
  return player.multiplier === 0 || player.slot > 11;
}

export function leagueOwnership(managers) {
  const counted = (managers || []).filter(manager => manager.picksKnown && Array.isArray(manager.squad));
  const unavailable = (managers || []).length - counted.length;
  const byPlayer = new Map();

  for (const manager of counted) {
    // Bench Boost activates every squad member, so only a projected-out player
    // counts as benched; slot numbers alone would misclassify the whole bench.
    const benchBoost = manager.chip === 'bboost';
    for (const player of manager.squad) {
      if (!Number.isInteger(player.id)) continue;
      const record = byPlayer.get(player.id) || {
        id: player.id,
        name: player.name || `Player ${player.id}`,
        team: player.team || '',
        owners: [],
        captains: [],
        vices: [],
      };
      const benched = benchBoost
        ? Boolean(player.projectedOut) && !player.projectedIn
        : isBenched(player);
      record.owners.push({
        entry: manager.entry,
        managerName: manager.playerName,
        benched,
      });
      if (player.captain) record.captains.push({ entry: manager.entry, managerName: manager.playerName });
      if (player.viceCaptain) record.vices.push({ entry: manager.entry, managerName: manager.playerName });
      byPlayer.set(player.id, record);
    }
  }

  const players = [...byPlayer.values()]
    .map(player => ({
      ...player,
      starting: player.owners.filter(owner => !owner.benched).length,
      benched: player.owners.filter(owner => owner.benched).length,
      differential: player.owners.length === 1,
    }))
    .sort((a, b) => b.owners.length - a.owners.length || a.name.localeCompare(b.name));

  return {
    managersCounted: counted.length,
    squadsUnavailable: unavailable,
    players,
    differentials: players.filter(player => player.differential),
    captaincy: players.filter(player => player.captains.length > 0),
  };
}

const archiveSpellings = new Map();
for (const season of seasons) {
  for (const name of [season.winner, season.runnerUp]) {
    if (!name) continue;
    const key = normalizeName(name);
    if (!archiveSpellings.has(key)) archiveSpellings.set(key, name);
  }
}

export function archiveIdentity(entry) {
  const player = currentPlayerByEntry.get(Number(entry));
  if (!player) return null;
  const candidates = [player.name, ...(player.aliases || [])];
  for (const name of candidates) {
    const spelling = archiveSpellings.get(normalizeName(name));
    if (spelling) return spelling;
  }
  return null;
}

function sameName(left, right) {
  return normalizeName(left) === normalizeName(right);
}

export function rivalryRecord(entryA, entryB) {
  const leftName = archiveIdentity(entryA);
  const rightName = archiveIdentity(entryB);
  if (!leftName || !rightName || sameName(leftName, rightName)) {
    return {
      available: false,
      leftName,
      rightName,
      note: 'Season titles are only matched when a manager has a reviewed archive name. Gameweek head-to-head results are not in the archive.',
    };
  }

  const meetings = seasons.filter(season => (
    (sameName(season.winner, leftName) && sameName(season.runnerUp, rightName))
    || (sameName(season.winner, rightName) && sameName(season.runnerUp, leftName))
  )).map(season => ({
    year: season.year,
    winner: season.winner,
    runnerUp: season.runnerUp,
  }));

  const titles = name => seasons.filter(season => sameName(season.winner, name)).length;
  const titlesOver = (winner, runnerUp) => meetings.filter(season => (
    sameName(season.winner, winner) && sameName(season.runnerUp, runnerUp)
  )).length;

  return {
    available: true,
    leftName,
    rightName,
    leftTitles: titles(leftName),
    rightTitles: titles(rightName),
    leftTitlesOverRight: titlesOver(leftName, rightName),
    rightTitlesOverLeft: titlesOver(rightName, leftName),
    meetings,
    note: 'The archive records the season winner and runner-up only. These are not gameweek head-to-head wins.',
  };
}

const POSITION_GROUPS = [
  { id: 1, code: 'GK', label: 'Goalkeepers' },
  { id: 2, code: 'DEF', label: 'Defenders' },
  { id: 3, code: 'MID', label: 'Midfielders' },
  { id: 4, code: 'FWD', label: 'Forwards' },
];

export function positionLabel(position) {
  return POSITION_GROUPS.find(group => group.id === position)?.code || '';
}

function finiteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function metricGap(leftValue, rightValue) {
  const left = finiteNumber(leftValue);
  const right = finiteNumber(rightValue);
  if (left == null || right == null) {
    return {
      available: false,
      left,
      right,
      leader: null,
      trailing: null,
      diff: null,
      margin: null,
      toLevel: null,
      toLead: null,
      isTie: false,
    };
  }
  const diff = left - right;
  if (diff === 0) {
    return {
      available: true,
      left,
      right,
      leader: 'tie',
      trailing: null,
      diff: 0,
      margin: 0,
      toLevel: 0,
      toLead: 1,
      isTie: true,
    };
  }
  const margin = Math.abs(diff);
  const leftLeads = diff > 0;
  return {
    available: true,
    left,
    right,
    leader: leftLeads ? 'left' : 'right',
    trailing: leftLeads ? 'right' : 'left',
    diff,
    margin,
    toLevel: margin,
    toLead: margin + 1,
    isTie: false,
  };
}

function effectiveChip(manager) {
  const raw = manager?.active_chip ?? manager?.chip ?? null;
  return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
}

function normalizeComparedPlayer(player, benchBoostActive) {
  const benched = benchBoostActive
    ? Boolean(player.projectedOut) && !player.projectedIn
    : isBenched(player);
  const rawPoints = finiteNumber(player.rawPoints);
  const countedPoints = finiteNumber(player.points);
  const multiplier = finiteNumber(player.multiplier) ?? (benched ? 0 : 1);
  return {
    id: player.id,
    name: player.name || `Player ${player.id}`,
    team: player.team || '',
    position: Number.isInteger(player.position) ? player.position : null,
    slot: Number.isInteger(player.slot) ? player.slot : null,
    countedPoints,
    rawPoints,
    multiplier,
    benched,
    captain: Boolean(player.captain),
    viceCaptain: Boolean(player.viceCaptain),
    captaincyProjected: Boolean(player.captaincyProjected),
    projectedIn: Boolean(player.projectedIn),
    projectedOut: Boolean(player.projectedOut),
    toPlay: Boolean(player.toPlay),
    tripleCaptain: benchBoostActive ? false : multiplier === 3 && (Boolean(player.captain) || Boolean(player.captaincyProjected)),
  };
}

function sumCountedPoints(players) {
  let total = 0;
  for (const player of players) {
    if (player.countedPoints == null) return null;
    total += player.countedPoints;
  }
  return total;
}

function groupByPosition(players) {
  const sortPlayers = list => [...list].sort((a, b) => (
    ((b.countedPoints ?? -Infinity) - (a.countedPoints ?? -Infinity))
    || a.name.localeCompare(b.name)
  ));
  const groups = POSITION_GROUPS
    .map(group => {
      const items = sortPlayers(players.filter(player => player.position === group.id));
      return items.length ? { ...group, players: items, subtotal: sumCountedPoints(items) } : null;
    })
    .filter(Boolean);
  const other = sortPlayers(players.filter(player => !POSITION_GROUPS.some(group => group.id === player.position)));
  if (other.length) {
    groups.push({ id: 0, code: 'OTH', label: 'Other', players: other, subtotal: sumCountedPoints(other) });
  }
  return groups;
}

function managerSummary(manager) {
  const chip = effectiveChip(manager);
  return {
    entry: manager?.entry ?? null,
    playerName: manager?.playerName || 'Unknown manager',
    teamName: manager?.teamName || '',
    rank: Number.isInteger(manager?.rank) ? manager.rank : null,
    season: finiteNumber(manager?.season),
    month: finiteNumber(manager?.month),
    gameweekNet: finiteNumber(manager?.gameweek),
    gameweekGross: finiteNumber(manager?.gameweekGross),
    hitCost: finiteNumber(manager?.hitCost),
    chip,
    chipInfo: chipBadge(chip),
    captain: manager?.captain ?? null,
    vice: manager?.vice ?? null,
    yetToPlay: Number.isInteger(manager?.yetToPlay) ? manager.yetToPlay : null,
    scoreSource: manager?.scoreSource ?? null,
    freshness: manager?.managerFreshness ?? null,
    event: Number.isInteger(manager?.event) ? manager.event : null,
    picksKnown: manager?.picksKnown === true && Array.isArray(manager?.squad),
  };
}

function effectiveCaptainId(players) {
  const projected = players.find(player => player.captaincyProjected);
  if (projected) return projected.id;
  const captain = players.find(player => player.captain);
  return captain ? captain.id : null;
}

function buildExposure(leftSummary, rightSummary, leftPlayers, rightPlayers, sharedIds) {
  const summarize = (summary, players, rivalPlayers, isLeft) => {
    if (!players.length) {
      return {
        toPlayTotal: summary.yetToPlay,
        toPlayExclusive: null,
        toPlayShared: null,
        captainId: summary.captain?.id ?? null,
        captainName: summary.captain?.name ?? null,
        captainToPlay: null,
        captainExposure: null,
      };
    }
    const toPlayKnown = summary.yetToPlay != null;
    const toPlayPlayers = players.filter(player => player.toPlay);
    const toPlayShared = toPlayKnown ? toPlayPlayers.filter(player => sharedIds.has(player.id)).length : null;
    const toPlayExclusive = toPlayKnown ? toPlayPlayers.length - toPlayShared : null;
    const toPlayTotal = toPlayKnown
      ? (toPlayPlayers.length === 0 ? summary.yetToPlay : toPlayPlayers.length)
      : null;
    const capId = effectiveCaptainId(players);
    const capPlayer = players.find(player => player.id === capId) || null;
    const rivalCapId = effectiveCaptainId(rivalPlayers);
    const captainToPlay = capPlayer ? capPlayer.toPlay : null;
    const captainExposure = capPlayer && capPlayer.toPlay
      ? (capId != null && capId === rivalCapId ? 'shared' : 'exclusive')
      : null;
    const vice = players.find(player => player.viceCaptain) || null;
    return {
      side: isLeft ? 'left' : 'right',
      toPlayTotal,
      toPlayExclusive,
      toPlayShared,
      captainId: capPlayer?.id ?? summary.captain?.id ?? null,
      captainName: capPlayer?.name ?? summary.captain?.name ?? null,
      viceName: vice?.name ?? summary.vice?.name ?? null,
      captainProjected: Boolean(capPlayer?.captaincyProjected),
      captainToPlay,
      captainExposure,
    };
  };
  return {
    left: summarize(leftSummary, leftPlayers, rightPlayers, true),
    right: summarize(rightSummary, rightPlayers, leftPlayers, false),
  };
}

function reconcileSide(summary, exclusiveTotal, sharedTotal) {
  const squadGross = exclusiveTotal != null && sharedTotal != null ? exclusiveTotal + sharedTotal : null;
  const reportedGross = summary.gameweekGross;
  const reportedNet = summary.gameweekNet;
  const hitCost = summary.hitCost;
  const impliedGross = reportedGross != null
    ? reportedGross
    : (reportedNet != null && hitCost != null ? reportedNet + hitCost : null);
  const grossDiscrepancy = squadGross != null && impliedGross != null ? squadGross - impliedGross : null;
  const squadNet = squadGross != null && hitCost != null ? squadGross - hitCost : null;
  const netDiscrepancy = squadNet != null && reportedNet != null ? squadNet - reportedNet : null;
  const hasDiscrepancy = (grossDiscrepancy != null && grossDiscrepancy !== 0)
    || (netDiscrepancy != null && netDiscrepancy !== 0);
  return {
    exclusiveTotal,
    sharedTotal,
    squadGross,
    reportedGross,
    hitCost,
    squadNet,
    reportedNet,
    grossDiscrepancy,
    netDiscrepancy,
    reconciled: squadGross != null && !hasDiscrepancy && (
      (hitCost != null && reportedNet != null && squadNet === reportedNet)
      || (reportedGross != null && squadGross === reportedGross)
    ),
    hasDiscrepancy,
  };
}

export function compareManagers(leftManager, rightManager, context = {}) {
  const left = managerSummary(leftManager);
  const right = managerSummary(rightManager);
  const eventMismatch = left.event != null && right.event != null && left.event !== right.event;
  const currentEvent = Number.isInteger(context.currentEvent) && context.currentEvent > 0
    ? context.currentEvent
    : (eventMismatch ? null : (left.event ?? right.event ?? null));

  const margins = {
    overall: metricGap(left.season, right.season),
    month: metricGap(left.month, right.month),
    gameweek: metricGap(left.gameweekNet, right.gameweekNet),
  };

  const canCompareSquads = left.picksKnown && right.picksKnown && !eventMismatch;
  if (!canCompareSquads) {
    return {
      left,
      right,
      currentEvent,
      eventMismatch,
      canCompareSquads: false,
      margins,
      exclusive: { left: [], right: [], leftGroups: [], rightGroups: [], leftTotal: null, rightTotal: null, advantage: metricGap(null, null) },
      shared: { pairs: [], unequal: [], equal: [], leftTotal: null, rightTotal: null, advantage: metricGap(null, null) },
      reconciliation: {
        left: reconcileSide(left, null, null),
        right: reconcileSide(right, null, null),
        explainedGrossDiff: null,
        hitDiff: null,
        explainedNetDiff: null,
      },
      exposure: buildExposure(left, right, [], [], new Set()),
      hasProjected: left.scoreSource === 'projection' || right.scoreSource === 'projection',
    };
  }

  const leftBenchBoost = left.chip === 'bboost';
  const rightBenchBoost = right.chip === 'bboost';
  const leftPlayers = (leftManager.squad || [])
    .filter(player => Number.isInteger(player?.id))
    .map(player => normalizeComparedPlayer(player, leftBenchBoost));
  const rightPlayers = (rightManager.squad || [])
    .filter(player => Number.isInteger(player?.id))
    .map(player => normalizeComparedPlayer(player, rightBenchBoost));

  const leftById = new Map(leftPlayers.map(player => [player.id, player]));
  const rightById = new Map(rightPlayers.map(player => [player.id, player]));

  const sharedIds = new Set();
  const sharedPairs = [];
  const onlyLeft = [];
  const onlyRight = [];

  for (const player of leftPlayers) {
    const rival = rightById.get(player.id);
    if (rival) {
      sharedIds.add(player.id);
      const diff = player.countedPoints != null && rival.countedPoints != null
        ? player.countedPoints - rival.countedPoints
        : null;
      const equalContribution = diff === 0
        && player.benched === rival.benched
        && player.multiplier === rival.multiplier
        && player.captain === rival.captain
        && player.viceCaptain === rival.viceCaptain
        && player.projectedIn === rival.projectedIn
        && player.projectedOut === rival.projectedOut
        && player.captaincyProjected === rival.captaincyProjected;
      sharedPairs.push({
        id: player.id,
        name: player.name,
        team: player.team || rival.team,
        position: player.position ?? rival.position,
        left: player,
        right: rival,
        diff,
        equal: equalContribution,
      });
    } else {
      onlyLeft.push(player);
    }
  }

  for (const player of rightPlayers) {
    if (!leftById.has(player.id)) onlyRight.push(player);
  }

  sharedPairs.sort((a, b) => (
    Number(a.equal) - Number(b.equal)
    || Math.abs(b.diff ?? 0) - Math.abs(a.diff ?? 0)
    || a.name.localeCompare(b.name)
  ));

  const exclusiveLeftTotal = sumCountedPoints(onlyLeft);
  const exclusiveRightTotal = sumCountedPoints(onlyRight);
  const sharedLeftTotal = sumCountedPoints(sharedPairs.map(pair => pair.left));
  const sharedRightTotal = sumCountedPoints(sharedPairs.map(pair => pair.right));

  const explainedGrossDiff = exclusiveLeftTotal != null && exclusiveRightTotal != null
    && sharedLeftTotal != null && sharedRightTotal != null
    ? (exclusiveLeftTotal - exclusiveRightTotal) + (sharedLeftTotal - sharedRightTotal)
    : null;
  const hitDiff = left.hitCost != null && right.hitCost != null
    ? -(left.hitCost - right.hitCost)
    : null;
  const explainedNetDiff = explainedGrossDiff != null && hitDiff != null
    ? explainedGrossDiff + hitDiff
    : null;

  const hasProjected = left.scoreSource === 'projection'
    || right.scoreSource === 'projection'
    || leftPlayers.some(p => p.projectedIn || p.projectedOut || p.captaincyProjected)
    || rightPlayers.some(p => p.projectedIn || p.projectedOut || p.captaincyProjected);

  return {
    left,
    right,
    currentEvent,
    eventMismatch: false,
    canCompareSquads: true,
    margins,
    exclusive: {
      left: onlyLeft,
      right: onlyRight,
      leftGroups: groupByPosition(onlyLeft),
      rightGroups: groupByPosition(onlyRight),
      leftTotal: exclusiveLeftTotal,
      rightTotal: exclusiveRightTotal,
      advantage: metricGap(exclusiveLeftTotal, exclusiveRightTotal),
    },
    shared: {
      pairs: sharedPairs,
      unequal: sharedPairs.filter(pair => !pair.equal),
      equal: sharedPairs.filter(pair => pair.equal),
      leftTotal: sharedLeftTotal,
      rightTotal: sharedRightTotal,
      advantage: metricGap(sharedLeftTotal, sharedRightTotal),
    },
    reconciliation: {
      left: reconcileSide(left, exclusiveLeftTotal, sharedLeftTotal),
      right: reconcileSide(right, exclusiveRightTotal, sharedRightTotal),
      explainedGrossDiff,
      hitDiff,
      explainedNetDiff,
    },
    exposure: buildExposure(left, right, leftPlayers, rightPlayers, sharedIds),
    hasProjected,
  };
}
