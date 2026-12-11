import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('Crystal Matchday has a responsive text-only hero, navigation and footer', async ({ page, baseURL }, info) => {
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

  const points = hero.getByRole('group', { name: 'Matchday points' });
  await expect(points).toBeVisible();
  await expect(points.getByText('Leader points')).toBeVisible();
  await expect(points.getByText('Matchday board')).toBeVisible();
  const heroSize = await hero.boundingBox();
  expect(heroSize.height).toBeLessThan(width === 390 ? 490 : 545);
  await expect(hero.locator('picture, img, canvas, video, [data-crystal-stage]')).toHaveCount(0);
  expect(failedLocal).toEqual([]);
  await expect(hero.getByRole('navigation', { name: 'Explore the league' }).getByRole('link')).toHaveCount(2);

  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const copy = await hero.locator('.crystal-hero-copy').boundingBox();
  const readout = await points.boundingBox();
  if (width === 390) {
    expect(copy.y + copy.height).toBeLessThanOrEqual(readout.y);
    expect(readout.height).toBeLessThan(150);
    await expect(page.locator('.crystal-bottom-nav')).toBeVisible();
    await expect(page.locator('.crystal-bottom-nav').getByRole('link', { name: 'Matchday' })).toBeVisible();
    await expect(page.locator('.crystal-desktop-nav')).toBeHidden();
  } else {
    expect(copy.x).toBeLessThan(readout.x);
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
  await expect(page.locator('#archive-view')).toHaveCount(0);

  const audit = await new AxeBuilder({ page })
    .include('.crystal-header').include('.crystal-hero').include('.crystal-footer')
    .include(width === 390 ? '.crystal-bottom-nav' : '.crystal-desktop-nav')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(audit.violations).toEqual([]);
});

test('Legacy Archive URLs recover to Matchday Compare after async FPL hydration', async ({ page }, info) => {
  const width = info.project.use.viewport.width;
  test.skip(![390, 1440].includes(width), 'Design acceptance targets 390px and 1440px.');
  await page.goto('/?view=archive#live-compare');
  await expect(page).toHaveURL(/view=matchday#live-compare$/);
  await expect(page.locator('#live-compare')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
  await expect.poll(async () => page.locator('#live-compare').evaluate(
    el => Math.round(el.getBoundingClientRect().top)
  )).toBeLessThan(140);
  await expect(page.locator('#archive-view')).toHaveCount(0);
});

test('Mobile shortcuts open their intended live sections', async ({ page }, info) => {
  test.skip(info.project.use.viewport.width !== 390, 'Mobile shortcut layout targets 390px.');
  await page.goto('/');
  const shortcuts = page.getByRole('navigation', { name: 'Explore the league' });
  await shortcuts.getByRole('link', { name: /Insights/ }).click();
  await expect(page).toHaveURL(/#live-ownership$/);
  await expect(page.locator('#live-ownership')).toBeVisible();
});
