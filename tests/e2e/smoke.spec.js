import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {
  bootstrapFixture,
  managerHistories,
  standingsFixture
} from '../fixtures/fpl.js';

function managerMetricsFor(entry) {
  const history = managerHistories[entry];
  const current = history.current.at(-1) ?? {};
  const squad = entry === 101
    ? [
      { id: 11, name: 'Raya', team: 'ARS', position: 1, slot: 1, points: 6, multiplier: 1, captain: false, viceCaptain: true },
      { id: 33, name: 'Saka', team: 'ARS', position: 3, slot: 3, points: 16, multiplier: 2, captain: true, viceCaptain: false }
    ]
    : [
      { id: 11, name: 'Raya', team: 'ARS', position: 1, slot: 12, points: 0, multiplier: 0, captain: false, viceCaptain: false },
      { id: 44, name: 'Haaland', team: 'MCI', position: 4, slot: 9, points: 8, multiplier: 1, captain: true, viceCaptain: false }
    ];
  return {
    month: current.points ?? 0,
    event: current.event ?? null,
    gameweek: current.points ?? null,
    gameweekGross: entry === 101 ? (current.points ?? 0) + 4 : null,
    hitCost: entry === 101 ? 4 : 0,
    freeTransfers: entry === 101 ? 2 : 1,
    freeTransfersEvent: bootstrapFixture.events[2].id,
    chip: entry === 101 ? 'wildcard' : null,
    captain: squad.find(player => player.captain) || null,
    vice: squad.find(player => player.viceCaptain) ? { id: 11, name: 'Raya' } : null,
    yetToPlay: entry === 101 ? 2 : 0,
    picksKnown: true,
    season: current.total_points ?? null,
    seasons: history.past.length,
    careerBestPct: history.past[0]?.rank_percentage ? `${history.past[0].rank_percentage}%` : null,
    careerBestSeason: history.past[0]?.season_name ?? null,
    careerAvgPct: history.past[0]?.rank_percentage ? `${history.past[0].rank_percentage}%` : null,
    squad
  };
}
async function mockStandings(page) {
  await page.route('**/api/standings', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ...standingsFixture,
        meta: {
          fetchedAt: '2025-08-20T12:00:00.000Z',
          leagueId: '113546',
          freshness: 'fresh',
          stale: false,
          degraded: false,
          currentEvent: bootstrapFixture.events[1].id,
          nextDeadline: {
            event: bootstrapFixture.events[1].id,
            name: bootstrapFixture.events[1].name,
            deadlineTime: bootstrapFixture.events[1].deadline_time
          }
        }
      })
    });
  });
  await page.route(/\/api\/war-room\/manager\/\d+/, async (route) => {
    const entry = Number(new URL(route.request().url()).pathname.split('/').pop());
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ entry, event: 2, metrics: managerMetricsFor(entry) })
    });
  });
}
test.beforeEach(async ({ page }) => {
  await mockStandings(page);
  await page.goto('/');
});

async function settleVisuals(page) {
  await page.locator('img').evaluateAll(async (images) => {
    images.forEach((image) => { image.loading = 'eager'; });
    await Promise.all(images.map((image) => image.decode().catch(() => undefined)));
  });
  await page.evaluate(() => document.fonts.ready);
}

test('homepage visual baseline matches', async ({ page }) => {
  await expect(page.locator('#live-widget-content .live-row')).toHaveCount(2);
  await settleVisuals(page);
  await expect(page).toHaveScreenshot('homepage.png', {
    fullPage: true,
    animations: 'disabled'
  });
});

test('archive visual baseline matches', async ({ page }) => {
  await page.goto('/archive/');
  await expect(page.locator('#podium .podium-card')).toHaveCount(3);
  await expect(page.locator('#history .history-card')).toHaveCount(18);
  await expect(page.locator('#history .history-plate-missing')).toHaveCount(10);
  const scans = page.locator('#history .history-plate img');
  await expect(scans).toHaveCount(8);
  await scans.evaluateAll(images => Promise.all(images.map(image => {
    image.loading = 'eager';
    return image.decode();
  })));
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot('archive.png', {
    fullPage: true,
    animations: 'disabled'
  });
});

test('Matchday stands alone with deterministic live standings', async ({ page }) => {
  await expect(page.getByRole('heading', { level: 1, name: /every point\s+is personal/i })).toBeVisible();
  await expect(page.locator('.crystal-wordmark .title')).toHaveText('The Abusement Park');
  await expect(page.locator('#live-widget-content .live-row')).toHaveCount(2);
  await expect(page.locator('#live-widget-content')).toContainText('Alpha FC');
  await expect(page.locator('#live-widget-content')).toContainText('2 free transfers left');
  await expect(page.locator('#live-widget-content')).toContainText('1 free transfer left');
  await expect(page.locator('#archive-view, #lightbox')).toHaveCount(0);
  const canonical = 'https://the-abusement-park.pages.dev/';
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', canonical);
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', canonical);
  await expect(page.locator('meta[name="twitter:title"]')).toHaveAttribute('content', await page.locator('meta[property="og:title"]').getAttribute('content'));
  const jsonLd = await page.locator('#json-ld').textContent();
  expect(JSON.parse(jsonLd)['@graph'][0].url).toBe(canonical);
});

test('the show-more control does not clip its text', async ({ page }) => {
  await expect(page.locator('#live-widget-content .live-row')).toHaveCount(2);
  const clipped = await page.evaluate(() => {
    const nodes = [
      ...document.querySelectorAll('.live-toggle, .live-jump a')
    ];
    return nodes
      .filter((node) => node.scrollWidth > node.clientWidth + 1)
      .map((node) => node.textContent.trim());
  });
  expect(clipped).toEqual([]);
});

test('page has no JavaScript exceptions or horizontal overflow', async ({ page }) => {
  const exceptions = [];
  page.on('pageerror', (error) => exceptions.push(error.message));
  await page.reload();
  await expect(page.locator('#live-widget-content .live-row')).toHaveCount(2);

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(overflow).toBe(false);
  expect(exceptions).toEqual([]);
});

test('local Cloudflare Pages routing reaches the standings Function', async ({ request }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'One route integration check is sufficient.');

  const response = await request.post('/api/standings');
  expect(response.status()).toBe(405);
  expect(response.headers().allow).toBe('GET');
  await expect(response.json()).resolves.toEqual({ error: 'Method not allowed.' });
});

test('GET /api/standings returns the standings-only contract', async ({ request }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'One route integration check is sufficient.');
  const response = await request.get('/api/standings');
  expect(response.status()).toBe(200);
  const body = await response.json();
  expect(body.standings.results.map((row) => row.entry)).toEqual([101, 202]);
  expect(body.meta).toMatchObject({
    leagueId: '113546',
    freshness: 'fresh',
    stale: false,
    degraded: false,
    currentEvent: 2
  });
  expect(body.meta.managerMetrics).toBeUndefined();
});
test('GET /api/war-room/manager returns per-manager metrics without league fan-out', async ({ request }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'One route integration check is sufficient.');
  const response = await request.get('/api/war-room/manager/101?event=2');
  expect(response.status()).toBe(200);
  const body = await response.json();
  expect(body).toMatchObject({ entry: 101, event: 2 });
  expect(body.metrics.picksKnown).toBe(true);
  expect(Number.isFinite(body.metrics.season)).toBe(true);
});
test('automated accessibility baseline has no critical or serious violations', async ({ page }, testInfo) => {
  // Scan only after the standings + War Room enrichment passes have rendered,
  // so axe sees the final DOM instead of racing the two-phase live update.
  await page.waitForSelector('.live-status');
  const results = await new AxeBuilder({ page }).analyze();
  const severe = results.violations.filter((violation) =>
    ['critical', 'serious'].includes(violation.impact)
  );
  await testInfo.attach('axe-results', {
    body: JSON.stringify(results.violations, null, 2),
    contentType: 'application/json'
  });

  // Automated checks are a regression gate, not a claim of full WCAG conformance.
  expect(severe).toEqual([]);
});

const expectedTokens = {
  '--text-primary-dark': '#F3F0E8',
  '--surface-matchday': '#171916',
  '--surface-matchday-raised': '#242923',
  '--text-secondary-dark': '#A9A99F',
  '--brand-on-ink': '#F28B82',
  '--danger-on-ink': '#FBBF24',
  '--live-on-ink': '#56B7C5',
  '--success-on-ink': '#66D19E',
  '--text-primary-light': '#171916',
  '--surface-archive': '#F3F0E8',
  '--text-secondary-light': '#62665F',
  '--surface-archive-raised': '#FFFFFF',
  '--brand-on-light': '#B52B32',
  '--brass-text': '#735A28',
  '--live-on-light': '#0F6674',
  '--success-on-light': '#236B4F',
  '--danger-on-light': '#9A3412',
  '--border-control-light': '#787C73',
  '--border-control-dark': '#787D75',
  '--focus-ring-light': '#171916',
  '--focus-offset-light': '#FFFFFF',
  '--focus-ring-dark': '#F3F0E8'
};

const contrastPairs = [
  ['--text-primary-dark', '--surface-matchday', 15.53, 4.5],
  ['--text-primary-dark', '--surface-matchday-raised', 13.02, 4.5],
  ['--text-secondary-dark', '--surface-matchday', 7.47, 4.5],
  ['--text-secondary-dark', '--surface-matchday-raised', 6.26, 4.5],
  ['--brand-on-ink', '--surface-matchday', 7.41, 4.5],
  ['--brand-on-ink', '--surface-matchday-raised', 6.21, 4.5],
  ['--danger-on-ink', '--surface-matchday', 10.60, 4.5],
  ['--danger-on-ink', '--surface-matchday-raised', 8.88, 4.5],
  ['--live-on-ink', '--surface-matchday', 7.56, 4.5],
  ['--live-on-ink', '--surface-matchday-raised', 6.34, 4.5],
  ['--success-on-ink', '--surface-matchday', 9.42, 4.5],
  ['--success-on-ink', '--surface-matchday-raised', 7.89, 4.5],
  ['--text-primary-light', '--surface-archive', 15.53, 4.5],
  ['--text-secondary-light', '--surface-archive', 5.14, 4.5],
  ['--text-secondary-light', '--surface-archive-raised', 5.86, 4.5],
  ['--brand-on-light', '--surface-archive', 5.49, 4.5],
  ['--brand-on-light', '--surface-archive-raised', 6.26, 4.5],
  ['--brass-text', '--surface-archive', 5.72, 4.5],
  ['--brass-text', '--surface-archive-raised', 6.52, 4.5],
  ['--live-on-light', '--surface-archive', 5.81, 4.5],
  ['--live-on-light', '--surface-archive-raised', 6.62, 4.5],
  ['--success-on-light', '--surface-archive', 5.61, 4.5],
  ['--success-on-light', '--surface-archive-raised', 6.39, 4.5],
  ['--danger-on-light', '--surface-archive', 6.42, 4.5],
  ['--danger-on-light', '--surface-archive-raised', 7.31, 4.5],
  ['--border-control-light', '--surface-archive', 3.74, 3],
  ['--border-control-light', '--surface-archive-raised', 4.26, 3],
  ['--border-control-dark', '--surface-matchday', 4.20, 3],
  ['--border-control-dark', '--surface-matchday-raised', 3.52, 3],
  ['--focus-ring-light', '--focus-offset-light', 17.69, 3],
  ['--focus-ring-dark', '--surface-matchday-raised', 13.02, 3]
];

function luminance(hex) {
  const rgb = [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255);
  const linear = rgb.map((channel) => channel <= 0.04045
    ? channel / 12.92
    : ((channel + 0.055) / 1.055) ** 2.4);
  return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
}

function contrastRatio(foreground, background) {
  const [lighter, darker] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

test('legacy contrast tokens and Quiet Luxury rendered roles remain accessible', async ({ page }, testInfo) => {
  const matchday = await page.evaluate((tokens) => {
    const resolve = (token) => {
      const probe = document.createElement('span');
      probe.style.color = `var(${token})`;
      document.body.append(probe);
      const rgb = window.getComputedStyle(probe).color;
      probe.remove();
      const channels = rgb.match(/[\d.]+/g).slice(0, 3).map((value) => Math.round(Number(value)));
      return `#${channels.map((value) => value.toString(16).padStart(2, '0')).join('')}`.toUpperCase();
    };
    const resolved = Object.fromEntries(Object.keys(tokens).map((token) => [token, resolve(token)]));
    const movementColor = (className) => {
      const node = document.createElement('span');
      node.className = `live-trend ${className}`;
      node.textContent = '−2 ↓';
      document.querySelector('.live-section').append(node);
      const rgb = window.getComputedStyle(node).color;
      node.remove();
      const channels = rgb.match(/[\d.]+/g).slice(0, 3).map((value) => Math.round(Number(value)));
      return `#${channels.map((value) => value.toString(16).padStart(2, '0')).join('')}`.toUpperCase();
    };
    return {
      resolved,
      matchdayBackground: window.getComputedStyle(document.body).backgroundColor,
      negativeMovement: movementColor('trend-down'),
      positiveMovement: movementColor('trend-up')
    };
  }, expectedTokens);

  const report = contrastPairs.map(([foregroundToken, backgroundToken, documented, minimum], index) => {
    const foreground = matchday.resolved[foregroundToken];
    const background = matchday.resolved[backgroundToken];
    const actual = contrastRatio(foreground, background);
    return {
      pair: index + 1,
      foregroundToken,
      foreground,
      backgroundToken,
      background,
      actual: Number(actual.toFixed(2)),
      documented,
      minimum,
      pass: actual >= minimum && Math.abs(actual - documented) < 0.015
    };
  });
  await testInfo.attach('chronicle-v4-31-pair-contrast-review.json', {
    body: JSON.stringify({ pairs: report, matchday }, null, 2),
    contentType: 'application/json'
  });

  expect(report).toHaveLength(31);
  expect(report.filter((pair) => !pair.pass)).toEqual([]);
  expect(matchday.resolved).toMatchObject(expectedTokens);
  expect(matchday.matchdayBackground).toBe('rgb(23, 25, 22)');
  expect(matchday.negativeMovement).toBe('#9A3412');
  expect(matchday.positiveMovement).toBe('#236B4F');
  // Unified Chronicle palette contrast spot-checks on paper surface.
  expect(contrastRatio('#171916', '#F3F0E8')).toBeGreaterThan(7);
  expect(contrastRatio('#735A28', '#F3F0E8')).toBeGreaterThan(4.5);
  expect(contrastRatio('#B52B32', '#F3F0E8')).toBeGreaterThan(4.5);
});

test('Motion player deck uses manager scores without applying the multiplier twice', async ({ page }) => {
  const cards = page.locator('#motion-deck .motion-player');
  await expect(cards).toHaveCount(2);
  const captain = cards.filter({ hasText: 'Saka' });
  await expect(captain.locator('.motion-player-score')).toHaveText('16');
  await expect(captain).toContainText('Multiplier ×2');
  await page.locator('#motion-pitch-toggle').click();
  await expect(page.locator('#motion-selected-squad')).toBeVisible();
  await page.locator('#motion-manager').selectOption('202');
  await expect(cards.filter({ hasText: 'Haaland' })).toHaveCount(1);
  await expect(cards.filter({ hasText: 'Saka' })).toHaveCount(0);
  await expect(page.locator('.crystal-bottom-nav a')).toHaveCount(5);
});

test('Motion labels a captaincy-only projection as projected', async ({ page }) => {
  await page.route(/\/api\/war-room\/manager\/101\?/, async route => {
    const metrics = managerMetricsFor(101);
    metrics.squad[0].captaincyProjected = true;
    await route.fulfill({ json: { entry: 101, event: 2, metrics } });
  });
  await page.reload();
  await expect(page.locator('#motion-player-status')).toContainText('Projected contributions');
  await expect(page.locator('#motion-deck .motion-player').first()).toContainText('Projected player contribution');
});

test('Projected roles clear the position and jersey in both player rails', async ({ page }) => {
  await page.route(/\/api\/war-room\/manager\/101\?/, async route => {
    const metrics = managerMetricsFor(101);
    metrics.squad[0].captaincyProjected = true;
    metrics.squad[1].projectedOut = true;
    metrics.squad.push({
      id: 77, name: 'Reserve', team: 'MCI', position: 4, slot: 12,
      points: 3, multiplier: 1, projectedIn: true
    });
    await route.fulfill({ json: { entry: 101, event: 2, metrics } });
  });
  await page.reload();
  const row = page.locator('[data-live-entry="101"]');
  await row.getByRole('button', { name: 'Player scores' }).click();
  await page.evaluate(() => document.fonts.ready);
  for (const rail of [page.locator('#motion-deck'), row.locator('.motion-inline-rail')]) {
    const roles = rail.locator('.motion-player-role');
    await expect(roles).toHaveText([/Projected captaincy/, /Projected OUT/, /Projected IN/]);
    const collisions = await roles.evaluateAll(labels => labels.filter(label => {
      const art = label.closest('.motion-player-art');
      const position = art.querySelector('.motion-player-position').getBoundingClientRect();
      const jersey = art.querySelector('.motion-kit').getBoundingClientRect();
      const role = label.getBoundingClientRect();
      return role.left < position.right || role.bottom > jersey.top || label.scrollWidth > label.clientWidth;
    }).map(label => label.textContent));
    expect(collisions).toEqual([]);
  }
});

test('Motion honors reduced motion and chapter navigation', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await expect(page.locator('#motion-deck .motion-player')).toHaveCount(2);
  await expect.poll(() => page.evaluate(() => window.getComputedStyle(document.documentElement).scrollSnapType)).toBe('none');
  const navSelector = page.viewportSize().width < 768 ? '.crystal-bottom-nav' : '.crystal-desktop-nav';
  await page.locator(navSelector).getByRole('link', { name: 'Players' }).click();
  await expect(page).toHaveURL(/#motion-players$/);
  await expect(page.locator(navSelector).getByRole('link', { name: 'Players' })).toHaveAttribute('aria-current', 'location');
});


test('Standings expansion shows Motion jerseys, player scores and accessible motion', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile-390', 'Exercises the mobile standings shown in the report.');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.route(/\/api\/war-room\/manager\/101\?/, async route => {
    const metrics = managerMetricsFor(101);
    metrics.squad.push({
      id: 77, name: 'Bench Player', team: 'MCI', position: 4, slot: 12,
      points: null, multiplier: 0, captain: false, viceCaptain: false
    });
    await route.fulfill({ json: { entry: 101, event: 2, metrics } });
  });
  await page.reload();
  const row = page.locator('[data-live-entry="101"]');
  await row.getByRole('button', { name: 'Player scores' }).click();
  const region = row.getByRole('region', { name: /player score cards/i });
  const cards = region.locator('.motion-player');
  await expect(cards).toHaveCount(3);
  const captain = cards.filter({ hasText: 'Saka' });
  const bench = cards.filter({ hasText: 'Bench Player' });
  await captain.scrollIntoViewIfNeeded();
  await expect(captain.locator('.motion-player-score')).toHaveText('16');
  await expect(captain).toContainText('Multiplier ×2');
  await expect(bench.locator('.motion-player-score')).toHaveText('—');
  await expect(captain.locator('[data-kit-body]')).toHaveAttribute('fill', '#E1262C');
  await expect(bench.locator('[data-kit-body]')).toHaveAttribute('fill', '#86C4EA');
  await expect.poll(() => captain.evaluate(card => window.getComputedStyle(card).animationName)).toBe('motion-card-enter');
  await expect.poll(() => captain.locator('.motion-player-position').evaluate(el => window.getComputedStyle(el).position)).toBe('absolute');
  await expect.poll(() => captain.evaluate(card => window.getComputedStyle(card).borderColor)).toBe('rgb(180, 154, 106)');
  await bench.evaluate(card => Promise.all(card.getAnimations().map(animation => animation.finished)));
  await expect(bench).toHaveCSS('opacity', '0.86');
  const next = row.locator('.motion-inline-arrows button[aria-label="Next player"]');
  const nextBox = await next.boundingBox();
  expect(nextBox.width).toBeGreaterThanOrEqual(44);
  expect(nextBox.height).toBeGreaterThanOrEqual(44);
  await next.click();
  await expect.poll(() => region.evaluate(el => el.scrollLeft)).toBeGreaterThan(5);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(() => captain.evaluate(card => window.getComputedStyle(card).animationName)).toBe('none');
  await expect(bench).toHaveCSS('opacity', '0.86');
  await row.getByText('Show tactical pitch', { exact: true }).click();
  await expect(row.locator('.live-squad-pitch')).toBeVisible();
  await expect(page.locator('#motion-deck [data-kit-body]').first()).toHaveAttribute('fill', '#E1262C');
});

test('Active desktop navigation keeps keyboard focus visible and honors reduced motion', async ({ page }, info) => {
  test.skip(info.project.use.viewport.width < 768, 'Desktop navigation is shown at 768px and above.');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.reload();
  const activeLink = page.locator('.crystal-desktop-nav a[aria-current]').first();
  await expect(activeLink).toBeVisible();
  await expect(activeLink).toHaveCSS('transition-duration', '0.15s');

  const restingShadow = await activeLink.evaluate(el => window.getComputedStyle(el).boxShadow);
  expect(restingShadow).toContain('inset');

  await page.locator('.crystal-wordmark').focus();
  await page.keyboard.press('Tab');
  await expect(activeLink).toBeFocused();
  const focused = await activeLink.evaluate(el => ({
    focusVisible: el.matches(':focus-visible'),
    boxShadow: window.getComputedStyle(el).boxShadow
  }));
  expect(focused.focusVisible).toBe(true);
  expect(focused.boxShadow).not.toBe(restingShadow);
  expect(focused.boxShadow).toContain('inset');
  expect(focused.boxShadow).toContain('rgb(243, 240, 232) 0px 0px 0px 4px');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(activeLink).toHaveCSS('transition-property', 'none');
  await expect(activeLink).toHaveCSS('transition-duration', '0s');
});

test('Projected-out tactical player labels preserve contrast while dimming only decorative shirt', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'Verifies tactical pitch projected-out contrast on desktop.');
  await page.route(/\/api\/war-room\/manager\/101\?/, async route => {
    const metrics = managerMetricsFor(101);
    metrics.squad[1].projectedOut = true;
    metrics.squad.push({
      id: 77, name: 'Reserve', team: 'MCI', position: 4, slot: 12,
      points: 5, multiplier: 1, captain: false, viceCaptain: false, projectedIn: true
    });
    await route.fulfill({ json: { entry: 101, event: 2, metrics } });
  });
  await page.reload();
  const row = page.locator('[data-live-entry="101"]');
  await row.getByRole('button', { name: 'Player scores' }).click();
  await row.getByText('Show tactical pitch', { exact: true }).click();

  const outPlayer = row.locator('.live-player.live-player-benched.live-player-sub-out');
  await expect(outPlayer).toBeVisible();
  await expect(outPlayer).toHaveCSS('opacity', '1');
  await expect(outPlayer.locator('.live-player-shirt')).toHaveCSS('opacity', '0.6');

  const colors = await outPlayer.evaluate(el => {
    const toHex = rgb => {
      const channels = rgb.match(/[\d.]+/g).slice(0, 3).map(v => Math.round(Number(v)));
      return `#${channels.map(v => v.toString(16).padStart(2, '0')).join('')}`.toUpperCase();
    };
    const captain = el.querySelector('.live-player-name b');
    const status = el.querySelector('.live-player-name em');
    const name = el.querySelector('.live-player-name');
    const points = el.querySelector('.live-player-points');
    return {
      bg: toHex(window.getComputedStyle(el).backgroundColor),
      name: toHex(window.getComputedStyle(name).color),
      captain: toHex(window.getComputedStyle(captain).color),
      status: toHex(window.getComputedStyle(status).color),
      points: toHex(window.getComputedStyle(points).color)
    };
  });
  expect(contrastRatio(colors.name, colors.bg)).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(colors.captain, colors.bg)).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(colors.status, colors.bg)).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(colors.points, colors.bg)).toBeGreaterThanOrEqual(4.5);

  const axe = await new AxeBuilder({ page })
    .include('.live-squad')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  expect(axe.violations).toEqual([]);
});

test('Expanded viewport-exceeding standings keeps League active until Players takes over', async ({ page }, info) => {
  test.skip(![390, 1440].includes(info.project.use.viewport.width), 'Verifies chapter tracking on mobile and desktop.');
  await page.route(/\/api\/war-room\/manager\//, async route => {
    const entry = Number(new URL(route.request().url()).pathname.split('/').pop());
    await route.fulfill({
      json: {
        entry,
        event: bootstrapFixture.events[1].id,
        metrics: { month: 60, event: bootstrapFixture.events[1].id, gameweek: 60, season: 1500, picksKnown: true, squad: [] }
      }
    });
  });
  await page.route('**/api/standings', async route => {
    const results = Array.from({ length: 18 }, (_, index) => ({
      entry: 1001 + index,
      rank: index + 1,
      last_rank: index + 1,
      total: 1500 - index * 12,
      event_total: 60 - index,
      player_name: `Manager ${index + 1}`,
      entry_name: `Club ${index + 1}`
    }));
    await route.fulfill({
      json: {
        ...standingsFixture,
        standings: { ...standingsFixture.standings, results },
        meta: {
          fetchedAt: '2025-08-20T12:00:00.000Z',
          leagueId: '113546',
          freshness: 'fresh',
          stale: false,
          degraded: false,
          currentEvent: bootstrapFixture.events[1].id
        }
      }
    });
  });
  await page.reload();
  const toggle = page.locator('[data-live-toggle]');
  await expect(toggle).toBeVisible();
  await toggle.click();
  await expect(page.locator('#live-widget-content .live-row')).toHaveCount(18);

  const navSelector = info.project.use.viewport.width < 768 ? '.crystal-bottom-nav' : '.crystal-desktop-nav';
  const leagueLink = page.locator(navSelector).getByRole('link', { name: 'League' });
  const playersLink = page.locator(navSelector).getByRole('link', { name: 'Players' });

  const metrics = await page.evaluate(() => {
    const standings = document.getElementById('live-widget-section');
    const players = document.getElementById('motion-players');
    const sRect = standings.getBoundingClientRect();
    const pRect = players.getBoundingClientRect();
    const topPad = parseFloat(window.getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    const bottomNav = document.querySelector('.crystal-bottom-nav');
    const navH = bottomNav && window.getComputedStyle(bottomNav).display !== 'none'
      ? bottomNav.getBoundingClientRect().height
      : 0;
    const usable = window.innerHeight - topPad - navH;
    return {
      standingsTop: sRect.top + window.scrollY,
      standingsHeight: sRect.height,
      playersTop: pRect.top + window.scrollY,
      topPad,
      usable,
      viewportHeight: window.innerHeight
    };
  });
  expect(metrics.standingsHeight).toBeGreaterThan(metrics.viewportHeight * 1.5);

  // Midpoint of expanded standings: League must stay active.
  await page.evaluate(y => window.scrollTo(0, y), Math.round(metrics.standingsTop + metrics.standingsHeight * 0.45));
  await expect(leagueLink).toHaveAttribute('aria-current', 'location');

  // Near bottom of standings with Players peeking into the bottom ~30% of usable viewport: League must stay active.
  const peekScrollY = Math.round(metrics.playersTop - (metrics.topPad + metrics.usable * 0.7));
  await page.evaluate(y => window.scrollTo(0, y), peekScrollY);
  await expect(leagueLink).toHaveAttribute('aria-current', 'location');

  // Once Players occupies the majority of the viewport: Players activates.
  await page.evaluate(y => window.scrollTo(0, y), Math.round(metrics.playersTop - metrics.topPad));
  await expect(playersLink).toHaveAttribute('aria-current', 'location');
});
