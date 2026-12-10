import { expect } from '@playwright/test';

export async function checkModeAssets(page, url) {
  const origin = new URL(url).origin;
  const failures = [];
  const isLocal = request => new URL(request.url()).origin === origin;
  const isAsset = request => ['image', 'font', 'script', 'stylesheet'].includes(request.resourceType());
  const onResponse = response => {
    const request = response.request();
    if (!isLocal(request) || !isAsset(request)) return;
    if (request.resourceType() === 'image') {
      if (!response.headers()['content-type']?.startsWith('image/')) failures.push(`Not an image: ${response.url()}`);
    }
    if (response.status() !== 200 && response.status() !== 304) failures.push(`${response.status()}: ${response.url()}`);
  };
  const onFailed = request => {
    if (isLocal(request) && isAsset(request)) failures.push(`${request.failure()?.errorText}: ${request.url()}`);
  };
  page.on('response', onResponse);
  page.on('requestfailed', onFailed);
  try {
    const response = await page.goto(url);
    expect(response.status()).toBe(200);
    const decodeImages = async (selector = 'img[src]:visible') => {
      const audit = await page.locator(selector).evaluateAll(async elements => {
        elements.forEach(image => { image.loading = 'eager'; });
        return Promise.all(elements.map(async image => {
          await image.decode().catch(() => {});
          return { path: new URL(image.currentSrc || image.src).pathname, width: image.naturalWidth, rootRelative: image.getAttribute('src').startsWith('/') };
        }));
      });
      expect(audit.length).toBeGreaterThan(0);
      expect(audit.filter(({ width, rootRelative }) => !width || !rootRelative)).toEqual([]);
      return audit;
    };
    await expect(page.locator('#crystal-hero-title')).toBeVisible();
    const matchday = await decodeImages();
    const mobile = page.viewportSize().width < 768;
    expect(matchday.some(({ path }) => path.includes(mobile ? '/crystal-reference-mobile-' : '/crystal-reference-desktop-'))).toBe(true);
    expect(matchday.map(({ path }) => path)).toContain('/assets/crystal-matchday/league-lion-mark.png');
    if (!mobile) expect(matchday.map(({ path }) => path)).toContain('/assets/crystal-matchday/league-logo-transparent.png');
    const nav = page.locator(mobile ? '.crystal-bottom-nav' : '.crystal-desktop-nav');
    await nav.getByRole('button', { name: 'Archive' }).click();
    await expect(page.getByRole('heading', { name: 'Roll of Honour' })).toBeVisible();
    await expect(page.locator('.history-plate img')).toHaveCount(8);
    await expect(page.locator('.history-plate-missing')).toHaveCount(10);
    await decodeImages('.history-plate img');
    await page.locator('.history-card').first().click();
    const facsimile = page.locator('#lightbox-img');
    await expect(facsimile).toBeVisible();
    await facsimile.evaluate(image => image.decode());
    expect(await facsimile.evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
    await page.keyboard.press('Escape');
    await page.locator('.history-card').last().click();
    await expect(page.locator('#lightbox-error')).toBeVisible();
    expect(await facsimile.getAttribute('src')).toBeNull();
    await page.keyboard.press('Escape');

    const image = await page.locator('meta[property="og:image"]').getAttribute('content');
    const social = await page.request.get(new URL(new URL(image).pathname, origin).href);
    expect(social.status()).toBe(200);
    expect(social.headers()['content-type']).toMatch(/^image\//);
    expect(failures).toEqual([]);
  } finally {
    page.off('response', onResponse);
    page.off('requestfailed', onFailed);
  }
}

export async function checkEditorialLayout(page) {
  const mobileNav = page.viewportSize().width < 768;
  const nav = page.locator(mobileNav ? '.crystal-bottom-nav' : '.crystal-desktop-nav');
  await nav.getByRole('button', { name: mobileNav ? 'Matchday' : 'Home' }).click();
  await expect(page.locator('#crystal-hero-title')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const lead = await page.locator('.crystal-hero').evaluate(element => ({
    font: window.getComputedStyle(element.querySelector('h2')).fontFamily,
    loaded: [...document.fonts].some(face => face.family.replaceAll('"', '') === 'Crystal Display' && face.status === 'loaded'),
    aboveStandings: element.getBoundingClientRect().bottom < document.querySelector('#live-widget-content').getBoundingClientRect().top,
  }));
  expect(lead.font).toContain('Crystal Display');
  expect(lead.loaded).toBe(true);
  expect(lead.aboveStandings).toBe(true);
  await nav.getByRole('button', { name: 'Archive' }).click();
  await expect(page.locator('#archive-view')).toBeVisible();
  const mobile = page.viewportSize().width <= 640;
  for (const grid of ['#podium', '#history', '#awards-shame']) {
    const geometry = await page.locator(grid).evaluate(element => {
      const cards = Array.from(element.children, card => card.getBoundingClientRect());
      return {
        rows: new Set(cards.map(card => card.top)).size,
        columns: window.getComputedStyle(element).gridTemplateColumns.split(' ').length,
        count: cards.length,
      };
    });
    if (mobile) {
      const columns = grid === '#awards-shame' ? 2 : 1;
      expect(geometry.columns, grid).toBe(columns);
      expect(geometry.rows, grid).toBe(Math.ceil(geometry.count / columns));
    } else {
      expect(geometry.columns, grid).toBeGreaterThan(1);
    }
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(page.viewportSize().width);
}
