// Crystal Matchday reference view: project already-loaded FPL standings into
// decorative hero labels without making another upstream request.
const put = (selector, value) => {
  const node = document.querySelector(selector);
  if (node) node.textContent = value;
};

window.addEventListener('crystal:standings', (event) => {
  const rows = Array.isArray(event.detail?.rows) ? event.detail.rows : [];
  const currentEvent = event.detail?.currentEvent;
  const stale = event.detail?.freshness === 'stale';
  const ordered = [...rows].sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity));
  const numericPoints = ordered
    .filter(row => Number.isFinite(Number(row.season)) && Number(row.season) >= 0)
    .map(row => Number(row.season));
  const leaderPoints = numericPoints.length ? Math.max(...numericPoints).toLocaleString('en-GB') : '—';

  put('[data-crystal-gw]', Number.isInteger(currentEvent) && currentEvent > 0 ? 'GW ' + currentEvent : 'LEAGUE');
  put('[data-crystal-mobile-gw]', Number.isInteger(currentEvent) && currentEvent > 0 ? String(currentEvent) : '—');
  put('[data-crystal-status]', stale ? 'LAST KNOWN STANDINGS' : 'LIVE LEAGUE');
  put('[data-crystal-managers]', String(rows.length));
  put('[data-crystal-mobile-managers]', String(rows.length));
  put('[data-crystal-mobile-points]', leaderPoints);
  const heroPoints = document.querySelector('[data-crystal-hero-points]');
  if (heroPoints) {
    heroPoints.textContent = leaderPoints;
    heroPoints.toggleAttribute('data-ready', leaderPoints !== '—');
  }
  put('[data-crystal-form-title]', 'LEAGUE LEADERS');

  for (const [index, selector] of [
    '[data-crystal-leader-1]',
    '[data-crystal-leader-2]',
    '[data-crystal-leader-3]'
  ].entries()) {
    put(selector, ordered[index]?.playerName || (index === 0 ? 'League standings' : '—'));
  }
});