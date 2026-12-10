import { expect, test } from '@playwright/test';

for (const mode of ['reduce', 'no-preference']) {
  test('Text points respect motion preference: ' + mode, async ({ page }, info) => {
    test.skip(![390, 1440].includes(info.project.use.viewport.width), 'Review at 390px and 1440px.');
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.emulateMedia({ reducedMotion: mode });
    await page.goto('/');
    const points = page.locator('[data-crystal-hero-points]');
    await expect(points).toBeVisible();
    await page.evaluate(() => window.dispatchEvent(new window.CustomEvent('crystal:standings', {
      detail: { rows: [{ season: 1284 }], currentEvent: 16 }
    })));
    await expect(points).toHaveText('1,284');
    await expect(page.locator('.crystal-points [data-crystal-gw]')).toHaveText('GW 16');
    expect(await points.evaluate(node => window.getComputedStyle(node).animationName))
      .toBe(mode === 'reduce' ? 'none' : 'crystal-points-reveal');
    await expect(page.getByRole('link', { name: /Explore the league/ })).toHaveAttribute('href', '#live-widget-section');
    await expect(page.locator('#live-widget-content')).toBeVisible();
    expect(errors).toEqual([]);
  });
}
