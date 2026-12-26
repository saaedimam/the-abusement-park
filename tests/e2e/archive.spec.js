import { expect, test } from '@playwright/test';

test('Historical archive restores the original records, filters and scan availability', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Historical archive', exact: true }).click();
  await expect(page).toHaveURL(/\/archive\/$/);
  await expect(page.locator('#archive-title')).toContainText('18 Seasons');
  await expect(page.locator('#history .history-card')).toHaveCount(18);
  await expect(page.locator('#history .history-plate-missing')).toHaveCount(10);
  await expect(page.locator('#history .history-plate img')).toHaveCount(8);
  await page.getByRole('tab', { name: 'Last 5' }).click();
  await expect(page.locator('#stats-bar .stat-val').first()).toHaveText('5');
  await page.getByRole('tab', { name: 'Last 5' }).press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Last 10' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#stats-bar .stat-val').first()).toHaveText('10');

  const latest = page.locator('#history .history-card').first();
  await latest.focus();
  await latest.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.locator('#lightbox-img')).toBeVisible();
  await expect(page.locator('#lightbox-img')).toHaveAttribute('src', '/images/2026.png');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(latest).toBeFocused();

  const oldest = page.locator('#history .history-card').last();
  await oldest.click();
  await expect(page.locator('#lightbox-error')).toBeVisible();
  await expect(page.locator('#lightbox-img')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(oldest).toBeFocused();
  await expect(page.getByRole('link', { name: 'Chronicle', exact: true })).toHaveAttribute('href', '#chronicle');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('link', { name: 'Return to Matchday' }).click();
  await expect(page.locator('#motion-home')).toBeVisible();
});

test('Legacy archive links retain historical fragments', async ({ page }) => {
  await page.goto('/?view=archive#chronicle');
  await expect(page).toHaveURL(/\/archive\/#chronicle$/);
  await expect(page.locator('#chronicle')).toBeVisible();
});

test('Legacy cabinet-title links reach the Roll of Honour', async ({ page }) => {
  await page.goto('/?view=archive#cabinet-title');
  await expect(page).toHaveURL(/\/archive\/#chronicle$/);
  await expect(page.getByRole('heading', { name: 'Roll of Honour' })).toBeInViewport();
});

test('Matchday links preserve the document and responsive masthead behavior', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => { document.body.dataset.navigationProbe = 'present'; });
  await page.getByRole('link', { name: 'Compare managers', exact: true }).first().click();
  await expect(page).toHaveURL(/\/#motion-rivalry$/);
  await expect(page.locator('body')).toHaveAttribute('data-navigation-probe', 'present');
  await expect(page.locator('#motion-rivalry')).toBeVisible();
  const header = page.locator('.crystal-header');
  const desktop = page.viewportSize().width >= 768;
  await expect(header).toHaveCSS('position', desktop ? 'fixed' : 'relative');
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(64);
  if (desktop) {
    await expect.poll(() => header.evaluate(el => Math.round(el.getBoundingClientRect().top))).toBe(0);
  } else {
    await expect.poll(() => header.evaluate(el => el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(0);
  }
});
