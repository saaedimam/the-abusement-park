import { LEAGUE_ID } from './data.js';
import { loadLiveStandings } from './live.js';

function injectJsonLd() {
  const script = document.getElementById('json-ld');
  script.textContent = JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'SportsOrganization',
        name: 'The Abusement Park',
        url: 'https://the-abusement-park-361.pages.dev/',
        description: 'Fantasy Premier League mini-league since 2008/09',
      },
    ],
  });
}

function setupFplLink() {
  const link = document.getElementById('fpl-link');
  if (!LEAGUE_ID) { link.hidden = true; return; }
  link.href = `https://fantasy.premierleague.com/leagues/${LEAGUE_ID}/standings/c`;
  link.hidden = false;
}

document.addEventListener('error', e => {
  const img = e.target;
  if (!img?.classList?.contains('avatar-img')) return;
  const wrap = img.parentElement;
  wrap.style.color = wrap.dataset.fg || 'currentColor';
  wrap.textContent = wrap.dataset.initials || '?';
}, true);

function init() {
  setupFplLink();
  injectJsonLd();
  loadLiveStandings();
}

init();
