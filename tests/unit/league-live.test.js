import { describe, expect, it } from 'vitest';
import {
  archiveIdentity,
  chipBadge,
  compareManagers,
  formatHitScore,
  leagueOwnership,
  metricGap,
  rankMovement,
  rivalryRecord
} from '../../public/scripts/league.js';

describe('live league derivations', () => {
  it('names the four chips and a position change', () => {
    expect(chipBadge('wildcard')).toEqual({ code: 'WC', label: 'Wildcard' });
    expect(chipBadge('bboost').code).toBe('BB');
    expect(chipBadge('freehit').code).toBe('FH');
    expect(chipBadge('3xc')).toEqual({ code: 'TC', label: 'Triple Captain' });
    expect(chipBadge('')).toBeNull();
    expect(rankMovement(1, 4)).toEqual({ direction: 'up', places: 3 });
    expect(rankMovement(5, 2)).toEqual({ direction: 'down', places: 3 });
    expect(rankMovement(3, 3)).toEqual({ direction: 'flat', places: 0 });
    expect(rankMovement(1, 0)).toBeNull();
    expect(formatHitScore(77, 4, 73)).toBe('77 (−4) = 73');
    expect(formatHitScore(50, 0, 50)).toBeNull();
  });

  it('counts captains, benches, and single-manager picks inside the league', () => {
    const ownership = leagueOwnership([
      {
        entry: 1,
        playerName: 'Alex',
        picksKnown: true,
        squad: [
          { id: 10, name: 'Shared', multiplier: 1, slot: 1, captain: false, viceCaptain: true },
          { id: 11, name: 'Saka', multiplier: 2, slot: 3, captain: true, viceCaptain: false }
        ]
      },
      {
        entry: 2,
        playerName: 'Blair',
        picksKnown: true,
        squad: [
          { id: 10, name: 'Shared', multiplier: 0, slot: 12, captain: false, viceCaptain: false },
          { id: 12, name: 'Haaland', multiplier: 2, slot: 9, captain: true, viceCaptain: false }
        ]
      },
      { entry: 3, playerName: 'Casey', picksKnown: false, squad: [] }
    ]);

    expect(ownership.managersCounted).toBe(2);
    expect(ownership.squadsUnavailable).toBe(1);
    expect(ownership.captaincy.map(player => player.name)).toEqual(['Haaland', 'Saka']);
    expect(ownership.differentials.map(player => player.name)).toEqual(['Haaland', 'Saka']);
    const shared = ownership.players.find(player => player.name === 'Shared');
    expect(shared).toMatchObject({ starting: 1, benched: 1, differential: false });
    expect(shared.vices).toHaveLength(1);
  });

  it('uses reviewed archive names for titles and runner-up meetings only', () => {
    expect(archiveIdentity(570338)).toBe('Mac Alvi');
    expect(archiveIdentity(523129)).toBe('Irfan Ahmed');
    expect(archiveIdentity(999)).toBeNull();

    const record = rivalryRecord(570338, 523129);
    expect(record.available).toBe(true);
    expect(record.leftTitles).toBe(5);
    expect(record.rightTitles).toBe(1);
    expect(record.leftTitlesOverRight).toBe(1);
    expect(record.rightTitlesOverLeft).toBe(0);
    expect(record.meetings).toEqual([{ year: '2022/23', winner: 'Mac Alvi', runnerUp: 'Irfan Ahmed' }]);
    expect(record.note).toContain('not gameweek head-to-head');

    expect(rivalryRecord(101, 202).available).toBe(false);
  });
});

describe('head-to-head manager comparison', () => {
  it('computes separate draw-level and outright-lead margins including ties, negatives, and missing values', () => {
    expect(metricGap(68, 54)).toMatchObject({
      available: true, leader: 'left', trailing: 'right', diff: 14, margin: 14, toLevel: 14, toLead: 15, isTie: false,
    });
    expect(metricGap(60, 60)).toMatchObject({
      available: true, leader: 'tie', trailing: null, diff: 0, margin: 0, toLevel: 0, toLead: 1, isTie: true,
    });
    expect(metricGap(-1, -5)).toMatchObject({
      available: true, leader: 'left', trailing: 'right', diff: 4, margin: 4, toLevel: 4, toLead: 5, isTie: false,
    });
    expect(metricGap(null, 50)).toMatchObject({ available: false, margin: null, toLevel: null, toLead: null });
  });

  it('pairs shared picks by ID, reconciles hits and chips, separates raw bench scores, and reverses on swap', () => {
    const alex = {
      entry: 1, playerName: 'Alex', rank: 1, season: 1500, month: 180, event: 20,
      yetToPlay: 2, gameweekGross: 34, hitCost: 4, gameweek: 30, scoreSource: 'official', chip: '3xc', picksKnown: true,
      captain: { id: 10, name: 'Saka' }, vice: { id: 11, name: 'Salah' },
      squad: [
        { id: 10, name: 'Saka', team: 'ARS', position: 3, slot: 7, points: 24, rawPoints: 8, multiplier: 3, captain: true, toPlay: false },
        { id: 11, name: 'Salah', team: 'LIV', position: 3, slot: 8, points: 6, rawPoints: 6, multiplier: 1, viceCaptain: true, toPlay: true },
        { id: 12, name: 'Defender', team: 'MCI', position: 2, slot: 12, points: 0, rawPoints: 7, multiplier: 0, toPlay: false },
        { id: 20, name: 'OnlyAlex', team: 'CHE', position: 4, slot: 10, points: 4, rawPoints: 4, multiplier: 1, toPlay: true },
      ],
    };
    const blair = {
      entry: 2, playerName: 'Blair', rank: 2, season: 1480, month: 180, event: 20,
      yetToPlay: 1, gameweekGross: 23, hitCost: 0, gameweek: 23, scoreSource: 'official', chip: 'bboost', picksKnown: true,
      captain: { id: 11, name: 'Salah' }, vice: { id: 10, name: 'Saka' },
      squad: [
        { id: 10, name: 'Saka', team: 'ARS', position: 3, slot: 7, points: 8, rawPoints: 8, multiplier: 1, viceCaptain: true, toPlay: false },
        { id: 11, name: 'Salah', team: 'LIV', position: 3, slot: 8, points: 12, rawPoints: 6, multiplier: 2, captain: true, toPlay: true },
        { id: 12, name: 'Defender', team: 'MCI', position: 2, slot: 12, points: 7, rawPoints: 7, multiplier: 1, toPlay: false },
        { id: 30, name: 'OnlyBlair', team: 'TOT', position: 4, slot: 10, points: -4, rawPoints: -4, multiplier: 1, toPlay: false },
      ],
    };

    const fwd = compareManagers(alex, blair, { currentEvent: 20 });
    expect(fwd.canCompareSquads).toBe(true);
    expect(fwd.margins.overall).toMatchObject({ leader: 'left', margin: 20, toLevel: 20, toLead: 21 });
    expect(fwd.margins.month).toMatchObject({ leader: 'tie', isTie: true, toLead: 1 });
    expect(fwd.margins.gameweek).toMatchObject({ leader: 'left', margin: 7, toLevel: 7, toLead: 8 });

    const sakaPair = fwd.shared.pairs.find(p => p.id === 10);
    expect(sakaPair).toMatchObject({ diff: 16, equal: false });
    expect(sakaPair.left.tripleCaptain).toBe(true);

    const benchPair = fwd.shared.pairs.find(p => p.id === 12);
    expect(benchPair.left).toMatchObject({ benched: true, countedPoints: 0, rawPoints: 7 });
    expect(benchPair.right).toMatchObject({ benched: false, countedPoints: 7, rawPoints: 7 });

    expect(fwd.exclusive.leftTotal).toBe(4);
    expect(fwd.exclusive.rightTotal).toBe(-4);
    expect(fwd.shared.leftTotal).toBe(30);
    expect(fwd.shared.rightTotal).toBe(27);
    expect(fwd.reconciliation.left).toMatchObject({ squadGross: 34, squadNet: 30, reconciled: true, hasDiscrepancy: false });
    expect(fwd.reconciliation.right).toMatchObject({ squadGross: 23, squadNet: 23, reconciled: true, hasDiscrepancy: false });
    expect(fwd.reconciliation.explainedGrossDiff).toBe(11);
    expect(fwd.reconciliation.hitDiff).toBe(-4);
    expect(fwd.reconciliation.explainedNetDiff).toBe(7);

    expect(fwd.exposure.left).toMatchObject({ toPlayTotal: 2, toPlayExclusive: 1, toPlayShared: 1 });
    expect(fwd.exposure.right).toMatchObject({ toPlayTotal: 1, toPlayExclusive: 0, toPlayShared: 1, captainToPlay: true, captainExposure: 'exclusive' });

    const rev = compareManagers(blair, alex, { currentEvent: 20 });
    expect(rev.margins.gameweek).toMatchObject({ leader: 'right', margin: 7, diff: -7 });
    expect(rev.reconciliation.explainedNetDiff).toBe(-7);
  });

  it('keeps remaining-player exposure unavailable when yetToPlay is unknown', () => {
    const left = {
      entry: 1, playerName: 'Alex', event: 20, yetToPlay: null, picksKnown: true,
      squad: [
        { id: 10, name: 'Saka', position: 3, slot: 7, points: null, rawPoints: null, multiplier: 1, toPlay: false },
        { id: 11, name: 'Salah', position: 3, slot: 8, points: 6, rawPoints: 6, multiplier: 1, toPlay: true },
      ],
    };
    const right = {
      entry: 2, playerName: 'Blair', event: 20, yetToPlay: 0, picksKnown: true,
      squad: [{ id: 11, name: 'Salah', position: 3, slot: 8, points: 6, rawPoints: 6, multiplier: 1, toPlay: false }],
    };

    const cmp = compareManagers(left, right, { currentEvent: 20 });
    expect(cmp.exposure.left).toMatchObject({ toPlayTotal: null, toPlayExclusive: null, toPlayShared: null });
    expect(cmp.exposure.right).toMatchObject({ toPlayTotal: 0, toPlayExclusive: 0, toPlayShared: 0 });
  });

  it('withholds squad classifications on missing squads or gameweek mismatch and flags projected subs', () => {
    const missing = compareManagers(
      { entry: 1, playerName: 'A', event: 20, picksKnown: true, squad: [{ id: 1, name: 'P1', points: 5, multiplier: 1, slot: 1 }] },
      { entry: 2, playerName: 'B', event: 20, picksKnown: false, squad: [] },
    );
    expect(missing.canCompareSquads).toBe(false);
    expect(missing.exclusive.left).toEqual([]);
    expect(missing.shared.pairs).toEqual([]);

    const mismatch = compareManagers(
      { entry: 1, playerName: 'A', event: 20, picksKnown: true, squad: [{ id: 1, name: 'P1', points: 5, multiplier: 1, slot: 1 }] },
      { entry: 2, playerName: 'B', event: 21, picksKnown: true, squad: [{ id: 1, name: 'P1', points: 5, multiplier: 1, slot: 1 }] },
    );
    expect(mismatch.canCompareSquads).toBe(false);
    expect(mismatch.eventMismatch).toBe(true);

    const projected = compareManagers(
      {
        entry: 1, playerName: 'A', event: 20, picksKnown: true, scoreSource: 'projection',
        squad: [
          { id: 1, name: 'Out', position: 3, slot: 5, points: 0, rawPoints: 0, multiplier: 0, projectedOut: true },
          { id: 2, name: 'In', position: 3, slot: 12, points: 6, rawPoints: 6, multiplier: 1, projectedIn: true },
        ],
      },
      {
        entry: 2, playerName: 'B', event: 20, picksKnown: true,
        squad: [{ id: 3, name: 'Other', position: 3, slot: 5, points: 2, rawPoints: 2, multiplier: 1 }],
      },
    );
    expect(projected.hasProjected).toBe(true);
    expect(projected.exclusive.leftGroups[0].players.find(p => p.id === 1).projectedOut).toBe(true);
    expect(projected.exclusive.leftGroups[0].players.find(p => p.id === 2).projectedIn).toBe(true);
  });
});
