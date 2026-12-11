// Crystal Matchday reference view: project already-loaded FPL standings into
// decorative hero labels without making another upstream request.
const put = (selector, value) => {
  const node = document.querySelector(selector);
  if (node) node.textContent = value;
};

window.addEventListener('crystal:standings', (event) => {
  const rows = Array.isArray(event.detail?.rows) ? event.detail.rows : [];
  const currentEvent = event.detail?.currentEvent;
  const stale = event.detail?.stale === true || event.detail?.freshness === 'stale';
  const ordered = [...rows].sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity));
  const numericPoints = ordered
    .filter(row => row.season != null && String(row.season).trim() !== '' && Number.isFinite(Number(row.season)) && Number(row.season) >= 0)
    .map(row => Number(row.season));
  const leader = ordered[0];
  const leaderPoints = numericPoints.length && leader?.season != null && String(leader.season).trim() !== '' && Number.isFinite(Number(leader.season)) && Number(leader.season) >= 0 ? Number(leader.season).toLocaleString('en-GB') : '—';
  put('[data-motion-leader]', leader?.playerName || 'No leader available');

  put('[data-crystal-gw]', Number.isInteger(currentEvent) && currentEvent > 0 ? 'GW ' + currentEvent : 'LEAGUE');
  put('[data-crystal-mobile-gw]', Number.isInteger(currentEvent) && currentEvent > 0 ? String(currentEvent) : '—');
  put('[data-crystal-status]', event.detail?.unavailable ? 'UNAVAILABLE' : stale ? 'LAST KNOWN STANDINGS' : event.detail?.degraded || event.detail?.freshness === 'degraded' ? 'PARTIAL DATA' : rows.length ? 'LEAGUE STANDINGS' : 'NO STANDINGS');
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