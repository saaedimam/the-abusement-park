import { expect, test } from '@playwright/test';
import { standingsFixture, bootstrapFixture } from '../fixtures/fpl.js';
import { checkEditorialLayout, checkModeAssets } from '../fixtures/static-asset-checks.js';

const smokeUrl = process.env.SMOKE_BASE_URL;

test.describe('deployed preview smoke', () => {
  test.skip(!smokeUrl, 'SMOKE_BASE_URL is required for deployed smoke tests.');

  for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
    test(`production-like assets and layouts at ${viewport.width}px`, async ({ page }) => {
      await page.setViewportSize(viewport);
      // Keep preview layout checks independent of the live FPL upstream.
      await page.route('**/api/**', async route => {
        const path = new URL(route.request().url()).pathname;
        if (path === '/api/standings') {
          return route.fulfill({ json: { ...standingsFixture, meta: {
            fetchedAt: '2025-08-20T12:00:00.000Z', leagueId: '113546', freshness: 'fresh',
            stale: false, degraded: false, currentEvent: bootstrapFixture.events[1].id
          } } });
        }
        if (/^\/api\/war-room\/manager\/\d+$/.test(path)) {
          const entry = Number(path.split('/').pop());
          return route.fulfill({ json: { entry, event: 2, metrics: {
            month: 50, event: 2, gameweek: 50, season: 100, squad: [], picksKnown: false
          } } });
        }
        return route.fulfill({ status: 404, json: { error: 'Unexpected fixture route' } });
      });
      await checkModeAssets(page, new URL('/', smokeUrl).href);
      await checkEditorialLayout(page);
    });
  }

  test('homepage and Cloudflare Pages Function route are reachable', async ({ request }) => {
    const homepage = await request.get(smokeUrl);
    expect(homepage.status()).toBe(200);
    expect(await homepage.text()).toContain('<title>The Abusement Park');

    // POST is deterministic and proves /api/standings resolves to the Pages Function
    // without calling the live FPL upstream.
    const endpoint = new URL('/api/standings', smokeUrl).toString();
    const api = await request.post(endpoint);
    expect(api.status()).toBe(405);
    expect(api.headers().allow).toBe('GET');
    await expect(api.json()).resolves.toEqual({ error: 'Method not allowed.' });
  });
});
