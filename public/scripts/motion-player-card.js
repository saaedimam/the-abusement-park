import { escapeHtml } from './domain.js';

// Stylized home colours only: no crests, sponsor marks, or remote image requests.
const homeKits = Object.freeze({
  ARS: ['#E1262C', '#F4F2EB', 'sleeves'],
  AVL: ['#8D2449', '#9CCAE6', 'sleeves'],
  BOU: ['#D71920', '#222229', 'stripes'],
  BRE: ['#D71920', '#F4F2EB', 'stripes'],
  BHA: ['#2164B3', '#F4F2EB', 'stripes'],
  CHE: ['#2351C1', '#F4F2EB', 'trim'],
  COV: ['#82C4E8', '#F4F2EB', 'trim'],
  CRY: ['#2454AD', '#D62D46', 'stripes'],
  EVE: ['#2152AD', '#F4F2EB', 'trim'],
  FUL: ['#F4F2EB', '#26242D', 'sleeves'],
  HUL: ['#EEAE32', '#26242D', 'stripes'],
  IPS: ['#234DB0', '#F4F2EB', 'sleeves'],
  LEE: ['#F4F2EB', '#F5C746', 'trim'],
  LIV: ['#C71931', '#F4F2EB', 'trim'],
  MCI: ['#86C4EA', '#F4F2EB', 'trim'],
  MUN: ['#DA252D', '#282733', 'trim'],
  NEW: ['#F4F2EB', '#26242D', 'stripes'],
  NFO: ['#D71920', '#F4F2EB', 'trim'],
  TOT: ['#F4F2EB', '#242F55', 'trim'],
  SUN: ['#E1262C', '#F4F2EB', 'stripes']
});
const neutralKit = ['#9A83C4', '#E1D7F3', 'trim'];

function renderKit(club) {
  const [body, detail, style] = Object.hasOwn(homeKits, club) ? homeKits[club] : neutralKit;
  const pattern = style === 'stripes'
    ? '<path d="M32 30h7v55h-7zm15 0h7v55h-7zm15 0h6v55h-6z"/>'
    : style === 'sleeves'
      ? '<path d="m31 14-11 5L7 38l15 11 8-11zm38 0 11 5 13 19-15 11-8-11z"/>'
      : '<path d="m7 38 15 11 3-4L10 34zm86 0L78 49l-3-4 15-11zM32 82h36v4H32z"/>';
  return `<svg viewBox="0 0 100 100" aria-hidden="true" focusable="false" class="motion-kit">
    <path data-kit-body fill="${body}" stroke="none" d="M32 12 19 18 5 39 22 51 30 40 30 87 70 87 70 40 78 51 95 39 81 18 68 12 60 24 40 24Z"/>
    <g fill="${detail}" stroke="none">${pattern}<path d="M40 24h20l-4 5H44z"/></g>
  </svg>`;
}

export function renderMotionPlayerCard(player, team) {
  const position = ['GK', 'DEF', 'MID', 'FWD'][player.position - 1] || 'Unknown position';
  const club = String(player.team ?? '').trim().toUpperCase();
  const boost = team.active_chip === 'bboost' || team.chip === 'bboost';
  const role = player.projectedOut ? 'Projected OUT' : player.projectedIn ? 'Projected IN' : player.captain ? 'Captain' : player.viceCaptain ? 'Vice captain' : player.slot > 11 ? (boost ? 'Bench boost' : 'Bench') : 'Starter';
  const points = player.points == null || player.points === '' ? '—' : escapeHtml(player.points);
  const multiplier = player.multiplier == null ? 'Multiplier unavailable' : 'Multiplier ×' + escapeHtml(player.multiplier);
  return `<article class="motion-player"${player.captain ? ' data-captain' : ''}${role === 'Bench' || role === 'Projected OUT' ? ' data-bench' : ''}>
    <div class="motion-player-art">
      <span class="motion-player-position">${position}</span><span class="motion-player-role">${role}</span>
      ${renderKit(club)}
    </div>
    <div class="motion-player-body">
      <p class="motion-player-meta">${escapeHtml(club || position)}</p>
      <h3>${escapeHtml(player.name || 'Unknown player')}</h3>
      <strong class="motion-player-score">${points}</strong>
      <p class="motion-player-meta">Reported player points</p>
      <p class="motion-player-detail">${multiplier}</p>
    </div>
  </article>`;
}

export function observeMotionPlayerCards(rail) {
  if (!rail || typeof globalThis.IntersectionObserver !== 'function') return () => {};
  const observer = new globalThis.IntersectionObserver(entries => {
    for (const entry of entries) if (entry.isIntersecting) {
      entry.target.setAttribute('data-motion-revealed', '');
      observer.unobserve(entry.target);
    }
  }, { threshold: 0.35 });
  rail.querySelectorAll('.motion-player').forEach(card => observer.observe(card));
  return () => observer.disconnect();
}
