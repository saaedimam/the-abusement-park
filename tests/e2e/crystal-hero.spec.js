import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('Crystal Matchday has responsive local artwork, navigation and footer', async ({ page, baseURL }, info) => {
  const width = info.project.use.viewport.width;
  test.skip(![390, 1440].includes(width), 'Design acceptance targets 390px and 1440px.');
  const failedLocal = [];
  page.on('response', response => {
    if (response.status() >= 400 && new URL(response.url()).origin === new URL(baseURL).origin) {
      failedLocal.push(response.url());
    }
  });
  await page.goto('/');
  const hero = page.locator('.crystal-hero');
  await expect(hero).toBeVisible();
  await expect(hero.getByRole('heading', { name: /more than\s+a game/i })).toBeVisible();
  await expect(hero.getByText('A private league for those who live the season, every season.')).toBeVisible();

  const img = hero.locator('.crystal-still img');
  await img.evaluate(async element => { element.loading = 'eager'; await element.decode(); });
  const asset = await img.evaluate(element => ({
    currentSrc: element.currentSrc,
    naturalWidth: element.naturalWidth,
    complete: element.complete,
    alt: element.alt,
  }));
  expect(asset.complete).toBe(true);
  expect(asset.naturalWidth).toBeGreaterThan(0);
  expect(asset.alt).toBe('');
  expect(asset.currentSrc).toContain(width === 390 ? '/crystal-reference-mobile-' : '/crystal-reference-desktop-');
  expect(new URL(asset.currentSrc).origin).toBe(new URL(baseURL).origin);
  const response = await page.request.get(asset.currentSrc);
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toMatch(/image\/webp/);
  expect(failedLocal).toEqual([]);
  const emblem = hero.locator('.crystal-ball-emblem');
  await emblem.evaluate(async element => element.decode());
  expect(await emblem.evaluate(element => element.naturalWidth)).toBeGreaterThan(0);
  await expect(hero.locator('.crystal-plinth-engraving')).toHaveText('AFC 2026/27');
  await expect(hero.getByRole('navigation', { name: 'Explore the league' }).getByRole('link')).toHaveCount(4);

  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const copy = await hero.locator('.crystal-hero-copy').boundingBox();
  const stage = await hero.locator('[data-crystal-stage]').boundingBox();
  if (width === 390) {
    expect(copy.y).toBeLessThan(stage.y);
    expect(stage.height).toBeLessThan(270);
    await expect(page.locator('.crystal-bottom-nav')).toBeVisible();
    await expect(page.locator('.crystal-bottom-nav').getByRole('button', { name: 'Matchday' })).toBeVisible();
    await expect(page.locator('.crystal-desktop-nav')).toBeHidden();
  } else {
    expect(copy.x).toBeLessThan(stage.x);
    await expect(page.locator('.crystal-desktop-nav')).toBeVisible();
    await expect(page.locator('.crystal-bottom-nav')).toBeHidden();
  }
  await page.screenshot({ path: 'test-results/crystal-acceptance-' + width + '.png', animations: 'disabled' });

  const footer = page.locator('.crystal-footer');
  await footer.scrollIntoViewIfNeeded();
  await expect(footer).toBeVisible();
  await expect(footer.getByRole('navigation', { name: 'Footer navigation' })).toBeVisible();
  await expect(footer.getByText(/Data sourced from Fantasy Premier League/)).toBeVisible();
  await expect(footer.getByText(/Independent fan project/)).toBeVisible();
  await expect(footer.getByText(String(new Date().getFullYear()))).toBeVisible();
  await expect(footer.getByRole('link', { name: /Back to top/i })).toHaveAttribute('href', '#top');
  await expect(page.locator('#archive-view')).toBeHidden();

  const audit = await new AxeBuilder({ page })
    .include('.crystal-header').include('.crystal-hero').include('.crystal-footer')
    .include(width === 390 ? '.crystal-bottom-nav' : '.crystal-desktop-nav')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(audit.violations).toEqual([]);
});

test('Primary navigation retains Archive and Home behavior', async ({ page }, info) => {
  const width = info.project.use.viewport.width;
  test.skip(![390, 1440].includes(width), 'Design acceptance targets 390px and 1440px.');
  await page.goto('/');
  const nav = width === 390 ? page.locator('.crystal-bottom-nav') : page.locator('.crystal-desktop-nav');
  const archive = nav.getByRole('button', { name: 'Archive' });
  const home = nav.getByRole('button', { name: width === 390 ? 'Matchday' : 'Home' });
  await archive.click();
  await expect(archive).toBeFocused();
  await expect(page.locator('#archive-view')).toBeVisible();
  await expect(page.locator('#matchday-view')).toBeHidden();
  await home.click();
  await expect(home).toBeFocused();
  await expect(page.locator('#matchday-view')).toBeVisible();
  await page.goBack();
  await expect(archive).toBeFocused();
  await page.goForward();
  await expect(home).toBeFocused();
  await expect(page.locator('.crystal-hero')).toBeVisible();
});

test('Archive-to-Compare deep link scrolls after async FPL hydration', async ({ page }, info) => {
  const width = info.project.use.viewport.width;
  test.skip(![390, 1440].includes(width), 'Design acceptance targets 390px and 1440px.');
  await page.goto('/?view=archive');
  const nav = width === 390 ? page.locator('.crystal-bottom-nav') : page.locator('.crystal-desktop-nav');
  const compareLink = width === 390
    ? page.getByRole('navigation', { name: 'Footer navigation' }).getByRole('link', { name: 'Compare' })
    : nav.getByRole('link', { name: 'Compare' });
  await compareLink.click();
  await expect(page).toHaveURL(/view=matchday#live-compare$/);
  await expect(page.locator('#live-compare')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
  await expect.poll(async () => page.locator('#live-compare').evaluate(
    el => Math.round(el.getBoundingClientRect().top)
  )).toBeLessThan(140);
  await nav.getByRole('button', { name: 'Archive' }).click();
  await expect(page).not.toHaveURL(/#live-compare$/);
  await expect(page.locator('#archive-view')).toBeVisible();
});

test('Mobile shortcuts open their intended league and archive sections', async ({ page }, info) => {
  test.skip(info.project.use.viewport.width !== 390, 'Mobile shortcut layout targets 390px.');
  await page.goto('/');
  const shortcuts = page.getByRole('navigation', { name: 'Explore the league' });
  await shortcuts.getByRole('link', { name: /Insights/ }).click();
  await expect(page).toHaveURL(/#live-ownership$/);
  await expect(page.locator('#live-ownership')).toBeVisible();
  await page.goto('/');
  await shortcuts.getByRole('link', { name: /Chronicle/ }).click();
  await expect(page).toHaveURL(/view=archive#chronicle$/);
  await expect(page.locator('#archive-view')).toBeVisible();
  await expect(page.locator('#chronicle')).toBeInViewport();
});
