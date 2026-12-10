import { expect, test } from '@playwright/test';

test('AP branding and the image-free points readout survive resize', async ({ page }) => {
  const sizes = [320, 390, 768, 1024, 1280, 1440, 1920, 390, 1440];
  const artwork = [];
  page.on('request', request => {
    if (/\/crystal-matchday\/(?:crystal[^/]*\.webp|league[^/]*\.png)$/.test(new URL(request.url()).pathname)) {
      artwork.push(request.url());
    }
  });
  for (const width of sizes) {
    await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
    if (width === sizes[0]) {
      await page.goto('/');
      await page.evaluate(() => document.fonts.ready);
    }
    await page.evaluate(() => new Promise(resolve => window.requestAnimationFrame(() => window.requestAnimationFrame(resolve))));
    await expect(page.locator('.crystal-wordmark .heritage-crest')).toHaveText('AP');
    await expect(page.locator('.crystal-footer-lockup > span')).toHaveText('AP');
    const hero = page.locator('.crystal-hero');
    const readout = hero.getByRole('group', { name: 'Matchday points' });
    await expect(readout).toBeVisible();
    const { copyBox, pointsBox, navBox } = await hero.evaluate(node => {
      const box = selector => {
        const { x, y, width, height } = node.querySelector(selector).getBoundingClientRect();
        return { x, y, width, height };
      };
      return { copyBox: box('.crystal-hero-copy'), pointsBox: box('.crystal-points'), navBox: box('.crystal-feature-nav') };
    });
    if (width < 768) {
      expect(copyBox.y + copyBox.height).toBeLessThanOrEqual(pointsBox.y);
    } else {
      expect(copyBox.x).toBeLessThan(pointsBox.x);
    }
    expect(pointsBox.y + pointsBox.height, 'hero nav gap at ' + width + 'px').toBeLessThanOrEqual(navBox.y);
    expect(navBox.width).toBeGreaterThan(220);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  expect(artwork).toEqual([]);
});
