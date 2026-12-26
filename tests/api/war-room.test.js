import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  bootstrapFixture, jsonResponse, liveFixture, managerHistories, managerPicks, standingsFixture
} from '../fixtures/fpl.js';

const originalCaches = globalThis.caches;
const originalFetch = globalThis.fetch;
let store;
let writes;
function context(url, params = {}, env = {}) {
  const pending = [];
  return { request: new Request(url), params, env, waitUntil(promise) { pending.push(promise); }, pending };
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2025-08-20T12:00:00Z'));
  store = new Map();
  writes = [];
  globalThis.caches = { default: {
    async match(key) { return store.get(key.url)?.clone() || null; },
    async put(key, response) { writes.push(key.url); store.set(key.url, response.clone()); }
  } };
  globalThis.fetch = vi.fn(async (input) => {
    const url = String(input);
    if (url.includes('/leagues-classic/')) return jsonResponse(structuredClone(standingsFixture));
    if (url.includes('/bootstrap-static/')) return jsonResponse(structuredClone(bootstrapFixture));
    if (url.includes('/event/') && url.endsWith('/live/')) return jsonResponse(structuredClone(liveFixture));
    if (url.includes('/fixtures/')) return jsonResponse([]);
    const pick = url.match(/\/entry\/(\d+)\/event\/(\d+)\/picks/);
    if (pick) return jsonResponse(structuredClone(managerPicks[pick[1]] ?? { picks: [] }));
    const history = url.match(/\/entry\/(\d+)\/history/);
    if (history) return jsonResponse(structuredClone(managerHistories[history[1]] ?? { current: [], past: [] }));
    throw new Error(`unexpected upstream ${url}`);
  });
});
afterAll(() => {
  globalThis.caches = originalCaches;
  globalThis.fetch = originalFetch;
  vi.useRealTimers();
});

describe('War Room resource contracts', () => {
  it('loads independently cached event performance and fixture context for a gameweek', async () => {
    const { onRequestGet } = await import('../../functions/api/war-room/event.js');
    const ctx = context('https://example.test/api/war-room/event?event=2');
    const response = await onRequestGet(ctx);
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.event).toBe(2);
    expect(body.live.elements).toHaveLength(4);
    expect(body.fixtures).toEqual([]);
    await Promise.all(ctx.pending);
    const cached = await onRequestGet(context('https://example.test/api/war-room/event?event=2'));
    expect(cached.headers.get('X-FPL-Cache')).toBe('HIT');
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
  });

  it('loads one manager without league-wide entry fan-out', async () => {
    const { onRequestGet } = await import('../../functions/api/war-room/manager/[entry].js');
    const ctx = context('https://example.test/api/war-room/manager/101?event=2', { entry: '101' });
    const response = await onRequestGet(ctx);
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body).toMatchObject({ entry: 101, event: 2, metrics: {
      gameweek: 50, season: 100, captain: { id: 33, name: 'Saka' }, picksKnown: true,
      freeTransfers: 1, freeTransfersEvent: 3
    } });
    expect(globalThis.fetch.mock.calls.some(([url]) => String(url).includes('/entry/202/'))).toBe(false);
    await Promise.all(ctx.pending);
    expect(writes.some(url => url.includes('manager-101-2'))).toBe(true);
    const historyWrites = writes.filter(url => url.includes('history-101')).length;
    expect(historyWrites).toBe(1);
    for (const [url, response] of store) {
      if (!url.includes('manager-101-2')) continue;
      const expired = response.clone();
      expired.headers.set('Expires', 'Tue, 19 Aug 2025 12:00:00 GMT');
      store.set(url, expired);
    }
    globalThis.fetch.mockClear();
    writes.length = 0;
    vi.setSystemTime(new Date('2025-08-20T12:01:00Z'));
    const again = context('https://example.test/api/war-room/manager/101?event=2', { entry: '101' });
    expect((await onRequestGet(again)).status).toBe(200);
    await Promise.all(again.pending);
    expect(globalThis.fetch.mock.calls.map(([url]) => String(url)).filter(url => url.includes('/bootstrap-static/') || url.includes('/history/') || url.includes('/picks/'))).toEqual([]);
    expect(writes.filter(url => url.includes('bootstrap'))).toHaveLength(0);
    expect(writes.filter(url => url.includes('history-101'))).toHaveLength(0);
    expect(writes.filter(url => url.includes('picks-101-2'))).toHaveLength(0);
  });

  it('does not reuse event-two manager cache for event three', async () => {
    const { onRequestGet } = await import('../../functions/api/war-room/manager/[entry].js');
    const first = context('https://example.test/api/war-room/manager/101?event=2', { entry: '101' });
    await onRequestGet(first);
    await Promise.all(first.pending);
    globalThis.fetch.mockClear();
    const next = await onRequestGet(context('https://example.test/api/war-room/manager/101?event=3', { entry: '101' }));
    expect(next.headers.get('X-FPL-Cache')).not.toBe('HIT');
    expect((await next.json()).event).toBe(3);
    expect(globalThis.fetch.mock.calls.some(([url]) => String(url).includes('/event/3/picks/'))).toBe(true);
  });
  it('treats an official zero as unknown when live player points have arrived', async () => {
    const { onRequestGet } = await import('../../functions/api/war-room/manager/[entry].js');
    const original = globalThis.fetch;
    globalThis.fetch = vi.fn(async (input) => {
      if (String(input).includes('/picks/')) return jsonResponse({
        ...managerPicks[101], entry_history: { event: 2, points: 0, event_transfers_cost: 0 }
      });
      return original(input);
    });
    const body = await (await onRequestGet(context(
      'https://example.test/api/war-room/manager/101?event=2', { entry: '101' }
    ))).json();
    expect(body.metrics.gameweek).toBeNull();
    expect(body.metrics.scoreSource).toBe('pending');
  });

  it('distinguishes unavailable event player points from a known zero', async () => {
    const { onRequestGet } = await import('../../functions/api/war-room/manager/[entry].js');
    const original = globalThis.fetch;
    globalThis.fetch = vi.fn(async input => {
      if (String(input).endsWith('/live/')) return jsonResponse({ elements: [
        { id: 11, stats: { total_points: 0 } },
        { id: 33, stats: { total_points: 4 } }
      ] });
      return original(input);
    });
    const body = await (await onRequestGet(context(
      'https://example.test/api/war-room/manager/101?event=2', { entry: '101' }
    ))).json();
    expect(body.metrics.squad.find(p => p.id === 11).points).toBe(0);
    expect(body.metrics.squad.find(p => p.id === 11).rawPoints).toBe(0);
    expect(body.metrics.squad.find(p => p.id === 22).points).toBeNull();
    expect(body.metrics.squad.find(p => p.id === 22).rawPoints).toBeNull();
    expect(body.metrics.squad.find(p => p.id === 33).points).toBe(8);
    expect(body.metrics.squad.find(p => p.id === 33).rawPoints).toBe(4);
    expect(body.meta.freshness).toBe('degraded');
  });

  async function runFreeTransfers({ current, chips = [], events = bootstrapFixture.events }) {
    store.clear();
    const { onRequestGet } = await import('../../functions/api/war-room/manager/[entry].js');
    const original = globalThis.fetch;
    globalThis.fetch = vi.fn(async input => {
      const url = String(input);
      if (url.includes('/history/')) return jsonResponse({ current, past: [], chips });
      if (url.includes('/bootstrap-static/')) return jsonResponse({ ...bootstrapFixture, events });
      return original(input);
    });
    const body = await (await onRequestGet(context(
      'https://example.test/api/war-room/manager/101?event=2', { entry: '101' }
    ))).json();
    globalThis.fetch = original;
    return body.metrics;
  }
  const transferRow = (event, transfers = 0, cost = 0) => ({
    event, points: 44, total_points: 100, event_transfers: transfers, event_transfers_cost: cost
  });
  const eventsThrough = last => Array.from({ length: last }, (_, index) => ({
    id: index + 1, deadline_time: '2025-08-20T17:30:00Z', is_current: index + 1 === 2
  }));

  it('rolls unused free transfers over up to the bootstrap cap', async () => {
    const metrics = await runFreeTransfers({
      current: Array.from({ length: 5 }, (_, index) => transferRow(index + 1)),
      events: eventsThrough(6)
    });
    expect(metrics.freeTransfers).toBe(5);
    expect(metrics.freeTransfersEvent).toBe(6);
  });

  it('charges hits against free transfers and rolls the remainder', async () => {
    const metrics = await runFreeTransfers({
      current: [transferRow(1), transferRow(2, 2, 4), transferRow(3, 1)],
      events: eventsThrough(4)
    });
    expect(metrics.freeTransfers).toBe(1);
    expect(metrics.freeTransfersEvent).toBe(4);
  });

  it('retains saved free transfers through a wildcard or free hit gameweek', async () => {
    const wildcard = await runFreeTransfers({
      current: [transferRow(1), transferRow(2), transferRow(3)],
      chips: [{ name: 'wildcard', event: 2 }],
      events: eventsThrough(4)
    });
    expect(wildcard.freeTransfers).toBe(2);
    const freeHit = await runFreeTransfers({
      current: [transferRow(1), transferRow(2)],
      chips: [{ name: 'freehit', event: 2 }],
      events: eventsThrough(3)
    });
    expect(freeHit.freeTransfers).toBe(1);
  });

  it('supports a complete history starting at gameweek 2', async () => {
    const metrics = await runFreeTransfers({
      current: [transferRow(2)],
      events: eventsThrough(3)
    });
    expect(metrics.freeTransfers).toBe(2);
    expect(metrics.freeTransfersEvent).toBe(3);
  });

  it('withholds free transfers when history transfer data is incomplete', async () => {
    const missingCost = await runFreeTransfers({
      current: [transferRow(1), { event: 2, points: 44, total_points: 88, event_transfers: 0 }],
      events: eventsThrough(3)
    });
    expect(missingCost.freeTransfers).toBeNull();
    expect(missingCost.freeTransfersEvent).toBeNull();

    const missingChips = await runFreeTransfers({
      current: [transferRow(1), transferRow(2)],
      chips: null,
      events: eventsThrough(3)
    });
    expect(missingChips.freeTransfers).toBeNull();
    expect(missingChips.freeTransfersEvent).toBeNull();

    const partialHistory = await runFreeTransfers({
      current: [transferRow(3), transferRow(4)],
      events: eventsThrough(5)
    });
    expect(partialHistory.freeTransfers).toBeNull();
    expect(partialHistory.freeTransfersEvent).toBeNull();

    const malformedLatest = await runFreeTransfers({
      current: [transferRow(1), transferRow(2), { event: 3, points: 'invalid', event_transfers: 0, event_transfers_cost: 0 }],
      events: eventsThrough(4)
    });
    expect(malformedLatest.freeTransfers).toBeNull();
    expect(malformedLatest.freeTransfersEvent).toBeNull();

    const malformedChips = await runFreeTransfers({
      current: [transferRow(1), transferRow(2)],
      chips: [{ name: 'wildcard', event: 2 }, { name: 'wildcard', event: 0 }],
      events: eventsThrough(3)
    });
    expect(malformedChips.freeTransfers).toBeNull();
    expect(malformedChips.freeTransfersEvent).toBeNull();
  });

  it('rejects invalid entry and event IDs before any upstream request', async () => {
    const { onRequestGet: manager } = await import('../../functions/api/war-room/manager/[entry].js');
    const { onRequestGet: event } = await import('../../functions/api/war-room/event.js');
    expect((await manager(context('https://example.test/api/war-room/manager/x?event=2', { entry: '../x' }))).status).toBe(400);
    expect((await event(context('https://example.test/api/war-room/event?event=0'))).status).toBe(400);
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('does not cache partial manager data as a fresh aggregate', async () => {
    const { onRequestGet } = await import('../../functions/api/war-room/manager/[entry].js');
    globalThis.fetch = vi.fn(async (input) => {
      if (String(input).includes('/history/')) throw new Error('offline');
      if (String(input).includes('/picks/')) return jsonResponse(managerPicks[101]);
      if (String(input).includes('/bootstrap-static/')) return jsonResponse(bootstrapFixture);
      if (String(input).includes('/live/')) return jsonResponse(liveFixture);
      if (String(input).includes('/fixtures/')) return jsonResponse([]);
      if (String(input).includes('/leagues-classic/')) return jsonResponse(standingsFixture);
      throw new Error(`unexpected upstream ${input}`);
    });
    const response = await onRequestGet(context('https://example.test/api/war-room/manager/101?event=2', { entry: '101' }));
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    const body = await response.json();
    expect(body.meta.freshness).toBe('degraded');
    expect(body.metrics.squad.find(p => p.id === 33).points).toBe(8);
    expect(writes.some(url => url.includes('manager-101-2'))).toBe(false);
  });
});

describe('War Room squad projections (relocated from standings fan-out)', () => {
  async function runSquad({ positions, minutes = {}, points = {}, captainId = null, viceId = null, chip = null, history = { event: 2, points: 44, event_transfers_cost: 0 }, fixtures = [{ team_h: 1, team_a: 2, finished: true }] }) {
    const elements = positions.map((position, index) => ({ id: index + 1, web_name: `P${index + 1}`, element_type: position, team: 1 }));
    const picks = elements.map(p => ({
      element: p.id, position: p.id,
      multiplier: p.id <= 11 ? (p.id === captainId ? 2 : 1) : 0,
      is_captain: p.id === captainId, is_vice_captain: p.id === viceId
    }));
    const live = { elements: elements.map(p => ({ id: p.id, stats: { total_points: points[p.id] ?? 2, minutes: minutes[p.id] ?? 90 } })) };
    globalThis.fetch = vi.fn(async (input) => {
      const url = String(input);
      if (url.includes('/bootstrap-static/')) return jsonResponse({
        events: [{ id: 2, is_current: true, deadline_time: '2025-08-19T17:30:00Z' }],
        elements, teams: [{ id: 1, short_name: 'TST' }]
      });
      if (url.includes('/event/2/live/')) return jsonResponse(live);
      if (url.includes('/fixtures/')) return jsonResponse(fixtures);
      if (url.includes('/picks/')) return jsonResponse({ picks, entry_history: history, active_chip: chip });
      if (url.includes('/history/')) return jsonResponse({ current: [{ event: 2, points: 44, total_points: 100 }], past: [] });
      throw new Error(`unexpected upstream ${url}`);
    });
    const { onRequestGet } = await import('../../functions/api/war-room/manager/[entry].js');
    const response = await onRequestGet(context('https://example.test/api/war-room/manager/101?event=2', { entry: '101' }));
    return (await response.json()).metrics;
  }

  it('projects the first eligible bench player after a starter finishes without appearing', async () => {
    const metrics = await runSquad({
      positions: [1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 1, 3, 2, 4],
      minutes: { 5: 0 }, points: { 13: 5 }
    });
    expect(metrics.squad.find(p => p.id === 5)).toMatchObject({ multiplier: 0, projectedOut: true, points: 0 });
    expect(metrics.squad.find(p => p.id === 13)).toMatchObject({ multiplier: 1, projectedIn: true, replaces: 5, points: 5 });
    expect(metrics.scoreSource).toBe('projection');
  });

  it('respects bench order while preserving a legal formation', async () => {
    const metrics = await runSquad({
      positions: [1, 2, 2, 2, 3, 3, 3, 3, 3, 4, 4, 1, 4, 2, 3],
      minutes: { 2: 0 }, points: { 13: 8, 14: 6 }
    });
    expect(metrics.squad.find(p => p.id === 13)).not.toHaveProperty('projectedIn');
    expect(metrics.squad.find(p => p.id === 14)).toMatchObject({ projectedIn: true, replaces: 2 });
  });

  it('promotes the vice-captain multiplier when the captain is confirmed absent', async () => {
    const metrics = await runSquad({
      positions: [1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 1, 3, 2, 4],
      minutes: { 5: 0 }, captainId: 5, viceId: 6, points: { 13: 5 }
    });
    expect(metrics.squad.find(p => p.id === 6)).toMatchObject({ multiplier: 2, points: 4, captaincyProjected: true });
    expect(metrics.captain).toEqual({ id: 5, name: 'P5' });
  });

  it('preserves captaincy projection provenance without a projected substitution', async () => {
    const metrics = await runSquad({
      positions: [1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 1, 3, 2, 4],
      minutes: { 5: 0, 12: 0, 13: 0, 14: 0, 15: 0 },
      captainId: 5, viceId: 6
    });
    expect(metrics.squad.some(p => p.projectedIn || p.projectedOut)).toBe(false);
    expect(metrics.squad.find(p => p.id === 6)).toMatchObject({ multiplier: 2, points: 4, captaincyProjected: true });
  });

  it('uses only the substitute goalkeeper for a missing goalkeeper', async () => {
    const metrics = await runSquad({
      positions: [1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 1, 3, 2, 4],
      minutes: { 1: 0 }
    });
    expect(metrics.squad.find(p => p.id === 12)).toMatchObject({ projectedIn: true, replaces: 1 });
    expect(metrics.squad.filter(p => p.projectedIn)).toHaveLength(1);
  });

  it('waits until every fixture in a double gameweek is finished', async () => {
    const metrics = await runSquad({
      positions: [1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 1, 3, 2, 4],
      minutes: { 5: 0 },
      fixtures: [{ team_h: 1, team_a: 2, finished: true }, { team_h: 1, team_a: 3, finished: false }]
    });
    expect(metrics.squad.some(p => p.projectedIn || p.projectedOut)).toBe(false);
    expect(metrics.scoreSource).toBe('official');
  });

  it('rejects a substitute that would exceed the midfield maximum', async () => {
    const metrics = await runSquad({
      positions: [1, 2, 2, 2, 3, 3, 3, 3, 3, 4, 4, 1, 3, 2, 4],
      minutes: { 3: 0 }, points: { 13: 9 }
    });
    expect(metrics.squad.find(p => p.id === 13)).not.toHaveProperty('projectedIn');
    expect(metrics.squad.find(p => p.id === 14)).toMatchObject({ projectedIn: true, replaces: 3 });
  });

  it('reports the chip, hit, captain, and counts every pick to play under Bench Boost', async () => {
    const metrics = await runSquad({
      positions: [1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 1, 3, 2, 4],
      minutes: Object.fromEntries(Array.from({ length: 15 }, (_, i) => [i + 1, 0])),
      captainId: 3, chip: 'bboost',
      history: { event: 2, points: 44, event_transfers_cost: 4 },
      fixtures: [{ team_h: 1, team_a: 2, finished: false }]
    });
    expect(metrics.chip).toBe('bboost');
    expect(metrics.hitCost).toBe(4);
    expect(metrics.captain).toEqual({ id: 3, name: 'P3' });
    expect(metrics.yetToPlay).toBe(15);
    expect(metrics.gameweek).toBe(40);
    expect(metrics.gameweekGross).toBe(44);
  });
});
