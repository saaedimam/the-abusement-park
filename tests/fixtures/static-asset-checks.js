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
    await expect(page.locator('#crystal-hero-title')).toBeVisible();
    await expect(page.locator('.crystal-hero picture, .crystal-hero img, #archive-view')).toHaveCount(0);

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
  await nav.getByRole('link', { name: mobileNav ? 'Matchday' : 'Home' }).click();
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
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(page.viewportSize().width);
}
