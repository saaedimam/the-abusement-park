import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('Quiet Luxury league picks and compare remain functional and responsive', async ({ page }, testInfo) => {
  const width = testInfo.project.use.viewport.width;
  test.skip(![320, 390, 768, 1440].includes(width), 'Review widths are 320, 390, 768 and 1440');
  await page.goto('/');
  await expect(page.locator('#live-ownership .live-panel')).toBeVisible();
  await expect(page.locator('#live-compare .live-panel')).toBeVisible();
  await expect(page.locator('#live-ownership .live-panel-title')).toContainText('League picks');
  await expect(page.locator('#live-compare .live-panel-title')).toContainText('Compare managers');
  await expect.poll(async () => page.locator('#live-ownership .live-panel').evaluate(el =>
    window.getComputedStyle(el).backgroundColor)).toBe('rgb(255, 255, 255)');
  await expect.poll(async () => page.locator('#live-ownership .live-panel').evaluate(el =>
    window.getComputedStyle(el).color)).toBe('rgb(23, 25, 22)');
  const managerA = page.locator('#compare-a');
  const managerB = page.locator('#compare-b');
  await expect(managerA).toBeVisible();
  await expect(managerB).toBeVisible();
  const options = await managerA.locator('option').count();
  expect(options).toBeGreaterThan(1);
  await managerA.selectOption({ index: 0 });
  await managerB.selectOption({ index: 1 });
  await expect(page.locator('#live-compare-result')).toContainText('Squad coverage');
  await expect(page.locator('#live-compare-result')).toContainText('GW gap breakdown');
  await expect(page.locator('#live-compare-result summary', { hasText: 'Full squad detail' })).toHaveCount(0);
  await expect(page.locator('#live-compare-result summary', { hasText: 'Archive rivalry' })).toBeVisible();
  await expect(page.locator('#compare-swap')).toBeVisible();
  await page.locator('#compare-swap').click();
  await expect(page.locator('#live-compare-result')).toContainText('GW gap breakdown');
  await page.locator('#live-ownership details').first().locator('summary').click();
  await expect(page.locator('#live-ownership details').first()).toHaveAttribute('open', '');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const violations = await new AxeBuilder({ page })
    .include('#live-ownership').include('#live-compare')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  expect(violations.violations).toEqual([]);
  await page.addStyleTag({ content: '.crystal-header, .crystal-bottom-nav { visibility: hidden !important; }' });
  await page.locator('#live-ownership .live-panel').screenshot({ path: 'test-results/quiet-picks-' + width + '.png' });
  await page.locator('#live-compare .live-panel').screenshot({ path: 'test-results/quiet-compare-' + width + '.png' });
});
