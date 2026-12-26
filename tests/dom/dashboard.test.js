import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadHistoricalApp } from '../helpers/load-historical-app.js';

const html = readFileSync(new URL('../../public/index.html', import.meta.url), 'utf8');

function setupDom(fetchImpl = vi.fn(), url = 'https://example.test/') {
  const dom = new JSDOM(html, { url });
  globalThis.document = dom.window.document;
  globalThis.window = dom.window;
  return { dom, app: loadHistoricalApp({ document: dom.window.document, fetch: fetchImpl }) };
}

beforeEach(() => {
  vi.restoreAllMocks();
});

describe('live standings DOM behavior', () => {
  it('renders profile links, metrics, and expand/collapse state', () => {
    const { app } = setupDom();
    const container = document.querySelector('#live-widget-content');
    const rows = Array.from({ length: 7 }, (_, index) => ({
      rank: index + 1,
      lastRank: index + 2,
      teamName: `Team ${index + 1}`,
      playerName: `Manager ${index + 1}`,
      entry: 100 + index,
      month: 10 + index,
      gameweek: 5 + index,
      season: 100 - index
    }));

    app.renderLiveStandings(container, rows);
    expect(container.querySelectorAll('.live-row')).toHaveLength(5);
    expect(container.querySelector('[data-live-toggle]').getAttribute('aria-expanded')).toBe('false');
    expect(container.querySelector('a').href).toBe('https://fantasy.premierleague.com/entry/100/history');
    expect(container.querySelector('.live-identity')).not.toBeNull();
    expect(container.querySelector('.live-performance')).not.toBeNull();
    expect(container.querySelector('.live-actions')).not.toBeNull();
    expect(container.querySelector('.live-trend svg')).not.toBeNull();

    container.querySelector('[data-live-toggle]').click();
    expect(container.querySelectorAll('.live-row')).toHaveLength(7);
    expect(container.querySelector('[data-live-toggle]').getAttribute('aria-expanded')).toBe('true');
  });

  it('shows how many free transfers each manager has left', () => {
    const { app } = setupDom();
    const container = document.createElement('div');
    container.innerHTML = app.renderLiveRow({
      entry: 101, playerName: 'Alex', teamName: 'Alpha FC', rank: 1, lastRank: 1,
      month: 50, gameweek: 50, season: 100, freeTransfers: 2, freeTransfersEvent: 17, squad: []
    });
    const flag = container.querySelector('.live-flags .live-meta');
    expect(flag.textContent).toBe('2 free transfers left');
    expect(flag.getAttribute('title')).toBe('Free transfers left for GW 17');
    expect(flag.getAttribute('aria-label')).toBe('2 free transfers left for GW 17');

    container.innerHTML = app.renderLiveRow({
      entry: 102, playerName: 'Blair', teamName: 'Beta FC', rank: 2, lastRank: 2,
      month: 50, gameweek: 50, season: 90, freeTransfers: 1, freeTransfersEvent: 17, squad: []
    });
    expect(container.querySelector('.live-flags .live-meta').textContent).toBe('1 free transfer left');

    container.innerHTML = app.renderLiveRow({
      entry: 103, playerName: 'Casey', teamName: 'Gamma FC', rank: 3, lastRank: 3,
      month: 50, gameweek: 50, season: 80, freeTransfers: 0, freeTransfersEvent: 17, squad: []
    });
    expect(container.querySelector('.live-flags .live-meta').textContent).toBe('0 free transfers left');

    container.innerHTML = app.renderLiveRow({
      entry: 104, playerName: 'Dana', teamName: 'Delta FC', rank: 4, lastRank: 4,
      month: 50, gameweek: 50, season: 70, freeTransfers: null, squad: []
    });
    expect(container.querySelector('.live-flags')).toBeNull();
  });

  it('keeps seventh place in the full standings without pinning or adding a Your team badge', () => {
    const { app } = setupDom();
    const container = document.querySelector('#live-widget-content');
    const rows = Array.from({ length: 7 }, (_, index) => ({
      rank: index + 1, lastRank: index + 1, teamName: "Club " + (index + 1),
      playerName: "Manager " + (index + 1), entry: index === 6 ? app.OWNER_ENTRY : 300 + index,
      month: 10, gameweek: 5, season: 100
    }));
    const ranks = () => [...container.querySelectorAll('.live-rank')]
      .map(node => Number(node.textContent.match(/\d+/)?.[0]));

    app.renderLiveStandings(container, rows);
    expect(ranks()).toEqual([1, 2, 3, 4, 5]);
    expect(container.querySelector('[data-live-toggle]').textContent).toContain('Show all (7)');

    container.querySelector('[data-live-toggle]').click();
    expect(ranks()).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(container.querySelectorAll('[data-live-entry="' + app.OWNER_ENTRY + '"]')).toHaveLength(1);
    expect(container.querySelector('[data-live-entry="' + app.OWNER_ENTRY + '"] .live-team').textContent).toBe('Club 7');
    expect(container.querySelector('.live-owner-badge, .live-entry-owner, [data-owner-entry]')).toBeNull();

    container.querySelector('[data-live-toggle]').click();
    expect(ranks()).toEqual([1, 2, 3, 4, 5]);
  });

  it('searches the complete loaded manager set, including rows outside the top five', () => {
    const { app } = setupDom();
    const container = document.querySelector('#live-widget-content');
    const rows = Array.from({ length: 7 }, (_, index) => ({
      rank: index + 1, lastRank: index + 1, teamName: `Club ${index + 1}`,
      playerName: `Manager ${index + 1}`, entry: 200 + index,
      month: 10, gameweek: 5, season: 100
    }));
    app.renderLiveStandings(container, rows);
    expect(container.querySelectorAll('.live-row')).toHaveLength(5);
    const search = container.querySelector('#live-manager-search');
    search.value = 'Manager 7';
    search.dispatchEvent(new window.Event('input', { bubbles: true }));
    expect(container.querySelectorAll('.live-row')).toHaveLength(1);
    expect(container.querySelector('.live-row').textContent).toContain('Manager 7');
    expect(container.querySelector('.live-status').textContent).toContain('1 matching manager');
  });

  it('expands a manager row into a formation with player scores', () => {
    const { app } = setupDom();
    const container = document.createElement('div');
    const squad = [
      { id: 1, name: 'Keeper', team: 'ARS', position: 1, slot: 1, points: 6, multiplier: 1 },
      { id: 2, name: 'Defender', team: 'ARS', position: 2, slot: 2, points: 16, multiplier: 2, captain: true },
      { id: 3, name: 'Midfielder', team: 'MCI', position: 3, slot: 6, points: 4, multiplier: 1 },
      { id: 4, name: 'Forward', team: 'MCI', position: 4, slot: 9, points: 2, multiplier: 1 },
      { id: 5, name: 'Benched', team: 'CHE', position: 3, slot: 12, points: 0, multiplier: 0 }
    ];

    app.renderLiveStandings(container, [{
      entry: 100, playerName: 'Test Manager', teamName: 'Test FC', rank: 1, lastRank: 1,
      month: 20, gameweek: 20, season: 100, squad
    }]);

    const trigger = container.querySelector('[data-squad-toggle]');
    expect(trigger).not.toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(container.querySelector('.live-squad')).toBeNull();

    trigger.click();
    expect(container.querySelector('[data-squad-toggle]').getAttribute('aria-expanded')).toBe('true');
    expect(container.querySelectorAll('.live-player')).toHaveLength(5);
    expect(container.querySelector('.live-player-captain').textContent).toContain('16');
    expect(container.querySelector('.live-squad-bench').textContent).toContain('Benched');
  });

  it('uses singular grammar for a one-season career mark', () => {
    const { app } = setupDom();
    const container = document.createElement('div');
    app.renderLiveStandings(container, [{
      entry: 100, playerName: 'One Season', teamName: 'New Club',
      rank: 1, lastRank: 1, seasons: 1, month: 1, gameweek: 1, season: 1, squad: []
    }]);
    expect(container.textContent).toContain('1 season');
    expect(container.textContent).not.toContain('1 seasons');
  });

  it('labels projected outgoing and incoming players', () => {
    const { app } = setupDom();
    const container = document.createElement('div');
    const squad = [
      { id: 1, name: 'Missing', team: 'ARS', position: 2, slot: 2, points: 0, multiplier: 0, projectedOut: true },
      { id: 2, name: 'First Sub', team: 'MCI', position: 3, slot: 12, points: 5, multiplier: 1, projectedIn: true, replaces: 1 }
    ];

    app.renderLiveStandings(container, [{
      entry: 100, playerName: 'Test Manager', teamName: 'Test FC', rank: 1, lastRank: 1,
      month: 20, gameweek: 20, season: 100, squad
    }]);
    container.querySelector('[data-squad-toggle]').click();

    expect(container.querySelector('.live-player-sub-out').textContent).toContain('Missing');
    expect(container.querySelector('.live-player-sub-out').textContent).toContain('OUT');
    expect(container.querySelector('.live-player-sub-out').closest('.live-squad-bench')).not.toBeNull();
    expect(container.querySelector('.live-player-sub-in').textContent).toContain('First Sub');
    expect(container.querySelector('.live-player-sub-in').textContent).toContain('IN');
    expect(container.querySelector('.live-player-sub-in').closest('.live-squad-pitch')).not.toBeNull();
    expect(container.querySelector('.live-projected-note').textContent).toContain('Projected');
    expect(container.querySelector('[aria-label="Projected substitute in"] svg')).not.toBeNull();
  });

  it('renders valid standings before optional War Room enrichment resolves', async () => {
    const fetchImpl = vi.fn((input) => {
      const url = String(input);
      if (url.includes('/api/standings')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            standings: { results: [{ entry: 101, entry_name: 'Early FC', player_name: 'Early Manager', rank: 1, last_rank: 1, total: 50 }] },
            new_entries: { results: [] },
            meta: { currentEvent: 3, freshness: 'fresh', fetchedAt: '2025-08-20T12:00:00.000Z' }
          })
        });
      }
      return new Promise(() => {});
    });
    const { app } = setupDom(fetchImpl);
    const pending = app.loadLiveStandings();
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(document.querySelectorAll('#live-widget-content .live-row')).toHaveLength(1);
    expect(document.querySelector('#live-widget-content').textContent).toContain('Early Manager');
    expect(fetchImpl).toHaveBeenCalledWith('./api/war-room/manager/101?event=3', expect.anything());
    void pending;
  });

  it('labels stale standings instead of presenting them as live', async () => {
    const { app } = setupDom(vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        standings: { results: [] },
        new_entries: { results: [] },
        meta: {
          fetchedAt: '2025-08-20T12:00:00.000Z',
          freshness: 'stale',
          stale: true,
          ageSeconds: 600
        }
      })
    }));
    await app.loadLiveStandings();
    expect(document.querySelector('#live-widget-section .section-label').textContent)
      .toBe('LAST KNOWN STANDINGS');
    expect(document.querySelector('#live-widget-content').textContent)
      .toContain('These are not live results.');
  });

  it('shows movement, chip, captain, players still to play, and the hit in the gameweek score', () => {
    const { app } = setupDom();
    const container = document.createElement('div');
    app.renderLiveStandings(container, [{
      entry: 100,
      playerName: 'Alex Test',
      teamName: 'Alpha FC',
      rank: 1,
      lastRank: 4,
      month: 20,
      gameweek: 73,
      gameweekGross: 77,
      hitCost: 4,
      chip: 'wildcard',
      captain: { id: 2, name: 'Saka' },
      vice: { id: 1, name: 'Raya' },
      yetToPlay: 2,
      picksKnown: true,
      season: 100,
      squad: []
    }]);

    const row = container.querySelector('.live-row');
    expect(row.querySelector('.trend-up').getAttribute('aria-label')).toBe('Rank improved by 3 places');
    expect(row.querySelector('.live-move').textContent).toBe('3');
    expect(row.querySelector('.live-chip').textContent).toBe('WC');
    expect(row.querySelector('.live-chip').getAttribute('aria-label')).toBe('Wildcard');
    expect(row.textContent).toContain('C Saka');
    expect(row.textContent).toContain('V Raya');
    expect(row.textContent).toContain('2 to play');
    expect(row.textContent).toContain('77 (−4) = 73');
  });

  it('explains career marks in words and skips a finished yet-to-play count', () => {
    const { app } = setupDom();
    const container = document.createElement('div');
    app.renderLiveStandings(container, [{
      entry: 570338,
      playerName: 'Mac Alvi',
      teamName: 'Stars',
      rank: 1,
      lastRank: 1,
      seasons: 16,
      careerBestPct: '0.3%',
      careerBestSeason: '2014/15',
      careerAvgPct: '14.9%',
      yetToPlay: 0,
      month: 1,
      gameweek: 1,
      season: 10,
      squad: []
    }]);

    const text = container.textContent;
    expect(text).toContain('16 seasons');
    expect(text).toContain('Best 0.3%');
    expect(text).toContain('Avg 14.9%');
    expect(text).not.toContain('CBF');
    expect(text).not.toContain('CAF');
    expect(text).not.toContain('0 to play');
    expect(container.querySelector('[title*="2014/15"]')).not.toBeNull();
  });

  it('renders league ownership and a two-manager archive rivalry', async () => {
    const metric570338 = {
      picksKnown: true,
      month: 10,
      gameweek: 40,
      season: 80,
      chip: 'bboost',
      captain: { id: 11, name: 'Saka' },
      vice: { id: 12, name: 'Raya' },
      yetToPlay: 1,
      squad: [
        { id: 11, name: 'Saka', multiplier: 2, slot: 3, points: 10, captain: true, viceCaptain: false },
        { id: 12, name: 'Raya', multiplier: 1, slot: 1, points: 6, captain: false, viceCaptain: true }
      ]
    };
    const metric523129 = {
      picksKnown: true,
      month: 8,
      gameweek: 30,
      season: 70,
      captain: { id: 13, name: 'Haaland' },
      vice: null,
      yetToPlay: 0,
      squad: [
        { id: 12, name: 'Raya', multiplier: 0, slot: 12, points: 2, captain: false, viceCaptain: false },
        { id: 13, name: 'Haaland', multiplier: 2, slot: 9, points: 12, captain: true, viceCaptain: false }
      ]
    };
    const fetchImpl = vi.fn(async (input) => {
      const url = String(input);
      if (url.includes('/api/standings')) {
        return { ok: true, json: async () => ({
          standings: {
            results: [
              { entry: 570338, entry_name: 'Stars', player_name: 'MAC Alvi', rank: 2, last_rank: 2, total: 80 },
              { entry: 523129, entry_name: 'Theatre', player_name: 'Irfan Ahmed', rank: 4, last_rank: 1, total: 70 }
            ]
          },
          new_entries: { results: [] },
          meta: { fetchedAt: '2025-08-20T12:00:00.000Z', currentEvent: 2, freshness: 'fresh', stale: false, degraded: false }
        }) };
      }
      if (url.includes('/api/war-room/manager/570338')) {
        return { ok: true, json: async () => ({ entry: 570338, event: 2, metrics: metric570338 }) };
      }
      if (url.includes('/api/war-room/manager/523129')) {
        return { ok: true, json: async () => ({ entry: 523129, event: 2, metrics: metric523129 }) };
      }
      throw new Error(`unexpected fetch ${url}`);
    });
    const { app } = setupDom(fetchImpl);
    await app.loadLiveStandings();
    const ownership = document.querySelector('#live-ownership');
    expect(ownership.hidden).toBe(false);
    expect(ownership.textContent).toContain('League picks');
    expect(ownership.textContent).toContain('Saka');
    expect(ownership.textContent).toContain('Owned by one manager');
    expect(ownership.textContent).toContain('Haaland');
    const compare = document.querySelector('#live-compare');
    expect(compare.textContent).toContain('Shared');
    expect(compare.textContent).toContain('Raya');
    expect(compare.textContent).toContain('Archive rivalry');
    expect(compare.textContent).toContain('Mac Alvi');
    expect(compare.textContent).toContain('2022/23');
    expect(compare.textContent).toContain('not gameweek head-to-head');
    compare.querySelector('#compare-b').value = '570338';
    compare.querySelector('#compare-b').dispatchEvent(new window.Event('change'));
    expect(compare.textContent).toContain('Choose two different managers.');
  });
  it('enriches standings rows with War Room manager metrics per entry', async () => {
    const row = (entry, name, total) => ({
      entry, entry_name: `${name} FC`, player_name: name, rank: entry, last_rank: entry, total
    });
    const metric = (playerId, playerName, points) => ({
      picksKnown: true,
      month: points,
      gameweek: points,
      season: points,
      captain: { id: playerId, name: playerName },
      vice: null,
      yetToPlay: 0,
      squad: [{ id: playerId, name: playerName, multiplier: 2, slot: 3, points: 8, captain: true, viceCaptain: false }]
    });
    const fetchImpl = vi.fn(async (input) => {
      const url = String(input);
      if (url.includes('/api/standings')) {
        return { ok: true, json: async () => ({
          standings: { results: [row(101, 'Alex', 40), row(202, 'Blair', 30)] },
          new_entries: { results: [] },
          meta: { fetchedAt: '2025-08-20T12:00:00.000Z', currentEvent: 2, freshness: 'fresh', stale: false, degraded: false }
        }) };
      }
      if (url.includes('/api/war-room/manager/101')) {
        return { ok: true, json: async () => ({ entry: 101, event: 2, metrics: metric(11, 'Saka', 40) }) };
      }
      if (url.includes('/api/war-room/manager/202')) {
        return { ok: true, json: async () => ({ entry: 202, event: 2, metrics: metric(13, 'Haaland', 30) }) };
      }
      throw new Error(`unexpected fetch ${url}`);
    });
    const { app } = setupDom(fetchImpl);
    await app.loadLiveStandings();
    expect(fetchImpl.mock.calls.filter(([url]) => String(url).includes('/api/standings'))).toHaveLength(1);
    expect(fetchImpl.mock.calls.filter(([url]) => String(url).includes('/api/war-room/manager/'))).toHaveLength(2);
    const ownership = document.querySelector('#live-ownership');
    expect(ownership.hidden).toBe(false);
    expect(ownership.textContent).toContain('Saka');
    expect(ownership.textContent).toContain('Haaland');
    expect(ownership.textContent).not.toContain('unavailable');
  });
  it('keeps standings usable when a War Room manager lookup fails', async () => {
    const fetchImpl = vi.fn(async (input) => {
      const url = String(input);
      if (url.includes('/api/standings')) {
        return { ok: true, json: async () => ({
          standings: { results: [{ entry: 101, entry_name: 'Alpha', player_name: 'Alex', rank: 1, last_rank: 1, total: 40 }] },
          new_entries: { results: [] },
          meta: { fetchedAt: '2025-08-20T12:00:00.000Z', currentEvent: 2, freshness: 'fresh', stale: false, degraded: false }
        }) };
      }
      throw new Error('offline');
    });
    const { app } = setupDom(fetchImpl);
    await app.loadLiveStandings();
    const content = document.querySelector('#live-widget-content').textContent;
    expect(content).toContain('Alex');
    expect(content).not.toContain('Live standings are temporarily unavailable');
  });
  it('keeps focus on the live-list toggle after expanding or collapsing', () => {
    const { app } = setupDom();
    const container = document.querySelector('#live-widget-content');
    const rows = Array.from({ length: 7 }, (_, index) => ({
      rank: index + 1, lastRank: index + 1, teamName: `T${index}`, playerName: `M${index}`,
      entry: 900 + index, month: 1, gameweek: 1, season: 10, scoreSource: 'official', squad: []
    }));
    app.renderLiveStandings(container, rows);
    const toggle = container.querySelector('[data-live-toggle]');
    toggle.click();
    const expanded = container.querySelector('[data-live-toggle]');
    expect(expanded.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(expanded);
    expanded.click();
    const collapsed = container.querySelector('[data-live-toggle]');
    expect(collapsed.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(collapsed);
  });
  it('marks projected gameweek scores with provenance and leaves official scores unmarked', () => {
    const { app } = setupDom();
    const container = document.createElement('div');
    const base = { entry: 100, playerName: 'A', teamName: 'FC', rank: 1, lastRank: 1, month: 1, season: 10, squad: [] };
    app.renderLiveStandings(container, [{ ...base, gameweek: 50, scoreSource: 'projection' }]);
    expect(container.querySelector('.live-score[title*="Projected"]')).not.toBeNull();
    container.innerHTML = '';
    app.renderLiveStandings(container, [{ ...base, gameweek: 50, scoreSource: 'official' }]);
    expect(container.querySelector('.live-score[title*="Projected"]')).toBeNull();
  });
  it('counts every Bench Boost pick as starting in league ownership', () => {
    const { app } = setupDom();
    const ownership = app.leagueOwnership([{
      entry: 100,
      playerName: 'Booster',
      picksKnown: true,
      chip: 'bboost',
      squad: [
        { id: 1, name: 'Starter', slot: 1, multiplier: 1 },
        { id: 2, name: 'Bench Pick', slot: 12, multiplier: 1 }
      ]
    }, {
      entry: 200,
      playerName: 'Regular',
      picksKnown: true,
      squad: [
        { id: 1, name: 'Starter', slot: 1, multiplier: 1 },
        { id: 2, name: 'Bench Pick', slot: 12, multiplier: 0 }
      ]
    }]);
    const benchPick = ownership.players.find(player => player.id === 2);
    expect(benchPick.starting).toBe(1);
    expect(benchPick.benched).toBe(1);
  });
  it('renders active_chip Bench Boost slots 12–15 as active expanded-squad players', () => {
    const { app } = setupDom();
    const container = document.createElement('div');
    container.innerHTML = app.renderLiveRow({
      entry: 777, playerName: 'Booster', teamName: 'Boost FC', rank: 1, lastRank: 1,
      month: 1, gameweek: 20, season: 100, active_chip: 'bboost',
      squad: [
        { id: 1, name: 'Starting Keeper', slot: 1, position: 1, multiplier: 1, points: 5 },
        { id: 12, name: 'Bench Boost Keeper', slot: 12, position: 1, multiplier: 1, points: 4 },
        { id: 13, name: 'Bench Boost Defender', slot: 13, position: 2, multiplier: 1, points: 3 },
        { id: 14, name: 'Bench Boost Midfielder', slot: 14, position: 3, multiplier: 1, points: 2 },
        { id: 15, name: 'Bench Boost Forward', slot: 15, position: 4, multiplier: 1, points: 1 }
      ]
    }, true);
    const pitch = container.querySelector('.live-squad-pitch');
    expect(pitch.textContent).toContain('Bench Boost Keeper');
    expect(pitch.textContent).toContain('Bench Boost Defender');
    expect(pitch.textContent).toContain('Bench Boost Midfielder');
    expect(pitch.textContent).toContain('Bench Boost Forward');
    expect(container.querySelector('.live-squad-bench')).toBeNull();
    expect(container.querySelectorAll('.live-player-benched')).toHaveLength(0);
  });

  it('lists Bench Boost players as playing and keeps a projected-out player on the bench', () => {
    const { app } = setupDom();
    const container = document.createElement('div');
    container.innerHTML = app.squadList({
      playerName: 'Booster',
      chip: 'bboost',
      squad: [
        { id: 1, name: 'Starter', slot: 1, multiplier: 1, points: 4 },
        { id: 2, name: 'Bench Scorer', slot: 12, multiplier: 1, points: 3 },
        { id: 3, name: 'Projected Out', slot: 2, multiplier: 1, points: 0, projectedOut: true }
      ]
    });
    const playing = container.querySelectorAll('h5');
    expect(playing[0].textContent).toBe('Playing');
    expect(playing[0].nextElementSibling.textContent).toContain('Starter');
    expect(playing[0].nextElementSibling.textContent).toContain('Bench Scorer');
    expect(playing[1].textContent).toBe('Bench');
    expect(playing[1].nextElementSibling.textContent).toContain('Projected Out');
    expect(playing[1].nextElementSibling.textContent).not.toContain('Bench Scorer');
  });
  it('renders the characterized unavailable state after API failure', async () => {
    const { app } = setupDom(vi.fn().mockRejectedValue(new Error('offline')));
    await app.loadLiveStandings();
    expect(document.querySelector('#live-widget-content').textContent)
      .toContain('Live standings are temporarily unavailable');
  });
});

describe('Chronicle review regressions', () => {
  const basicRow = (entry, playerName) => ({
    entry, playerName, teamName: playerName + ' FC', rank: entry === 101 ? 1 : 2,
    lastRank: entry === 101 ? 1 : 2, season: 100,
  });

  it('matches normalized star-emoji manager names in live search', () => {
    const { app } = setupDom();
    const container = document.querySelector('#live-widget-content');
    app.renderLiveStandings(container, [basicRow(101, '⭐ Alex'), basicRow(102, 'Other')]);
    const input = container.querySelector('input');
    input.value = '⭐ Alex';
    input.dispatchEvent(new window.Event('input'));
    expect(container.querySelectorAll('.live-row')).toHaveLength(1);
    expect(container.textContent).toContain('⭐ Alex');
  });

  it('preserves the actual backward search selection on input and enrichment', () => {
    const { app } = setupDom();
    const container = document.querySelector('#live-widget-content');
    const rows = [basicRow(101, 'Alpha')];
    const list = app.renderLiveStandings(container, rows);
    const input = container.querySelector('input');
    input.focus();
    input.value = 'Alph';
    input.setSelectionRange(1, 3, 'backward');
    input.dispatchEvent(new window.Event('input'));
    const check = () => {
      const fresh = container.querySelector('input');
      expect(document.activeElement).toBe(fresh);
      expect([fresh.selectionStart, fresh.selectionEnd, fresh.selectionDirection]).toEqual([1, 3, 'backward']);
    };
    check();
    list.update(rows);
    check();
    const outside = document.querySelector('.crystal-desktop-nav .mode-tab');
    outside.focus();
    list.update(rows);
    expect(document.activeElement).toBe(outside);
  });

  it('restores a focused row action after the standings are enriched', () => {
    const { app } = setupDom();
    const container = document.querySelector('#live-widget-content');
    const rows = [{ ...basicRow(101, 'Alpha'), squad: [{ id: 1, name: 'Keeper', slot: 1, position: 1 }] }];
    const list = app.renderLiveStandings(container, rows);
    container.querySelector('[data-squad-toggle="101"]').focus();
    list.update(rows);
    expect(document.activeElement).toBe(container.querySelector('[data-squad-toggle="101"]'));
  });

  it('keeps an unpositioned Bench Boost scorer visible', () => {
    const { app } = setupDom();
    const container = document.querySelector('#live-widget-content');
    app.renderLiveStandings(container, [{
      ...basicRow(101, 'Alpha'), chip: 'bboost',
      squad: [
        { id: 1, name: 'Known Defender', slot: 13, position: 2, points: 5 },
        { id: 2, name: 'Position Unknown', slot: 14, position: null, points: 4 },
      ],
    }]);
    container.querySelector('[data-squad-toggle="101"]').click();
    expect(container.querySelector('.live-squad-pitch').textContent).toContain('Known Defender');
    expect(container.querySelector('.live-squad').textContent).toContain('Position Unknown');
    expect([...container.querySelectorAll('.live-player-name')].filter(p => p.textContent === 'Position Unknown')).toHaveLength(1);
  });

  function deferredManagerLoad({ freshness = 'fresh' } = {}) {
    let release;
    const wait = new Promise(resolve => { release = resolve; });
    const entries = [101, 202];
    const fetchImpl = vi.fn(async url => {
      if (url.endsWith('/api/standings')) return { ok: true, async json() {
        return {
          standings: { results: entries.map((entry, i) => ({
            entry, entry_name: ['Alpha FC', 'Beta FC'][i], player_name: ['Alpha', 'Beta'][i],
            rank: i + 1, last_rank: i + 1, total: 100,
          })) },
          new_entries: { results: [] },
          meta: { currentEvent: 2, freshness, fetchedAt: '2025-08-20T12:00:00.000Z' },
        };
      } };
      await wait;
      const degraded = url.includes('/202?');
      return { ok: true, async json() {
        return { metrics: { picksKnown: true, squad: [] }, meta: { freshness: degraded ? 'degraded' : 'fresh' } };
      } };
    });
    const { app } = setupDom(fetchImpl);
    return { pending: app.loadLiveStandings(), release };
  }

  it('keeps manager freshness independent of fresh standings', async () => {
    const { pending, release } = deferredManagerLoad();
    release();
    await pending;
    const compare = document.querySelector('#live-compare-result').textContent;
    expect(compare).toContain('Alpha — loaded (fresh)');
    expect(compare).toContain('Beta — loaded (degraded)');
    expect(document.querySelector('#live-widget-content').textContent).toContain('Some live details are unavailable.');
  });

  it('preserves both comparison entries when enrichment redraws the panel', async () => {
    const { pending, release } = deferredManagerLoad();
    await vi.waitFor(() => expect(document.querySelector('#compare-b')).not.toBeNull());
    document.querySelector('#compare-a').value = '202';
    document.querySelector('#compare-b').value = '101';
    document.querySelector('#compare-b').focus();
    document.querySelector('#compare-b').dispatchEvent(new window.Event('change'));
    release();
    await pending;
    expect([document.querySelector('#compare-a').value, document.querySelector('#compare-b').value]).toEqual(['202', '101']);
    expect(document.activeElement).toBe(document.querySelector('#compare-b'));
  });

  it('keeps the degraded freshness warning after searching', async () => {
    const { pending, release } = deferredManagerLoad({ freshness: 'degraded' });
    release();
    await pending;
    const container = document.querySelector('#live-widget-content');
    expect(container.textContent).toContain('Some live details are unavailable.');
    const search = container.querySelector('input');
    search.focus();
    search.value = 'Alph';
    search.dispatchEvent(new window.Event('input'));
    expect(container.textContent).toContain('Some live details are unavailable.');
  });
});
