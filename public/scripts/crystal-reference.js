// Crystal Matchday reference view: project already-loaded FPL standings into
// decorative hero labels without making another upstream request.
const put = (selector, value) => {
  const node = document.querySelector(selector);
  if (node) node.textContent = value;
};

const isValidSeason = (value) =>
  value != null && String(value).trim() !== '' && Number.isFinite(Number(value));

window.addEventListener('crystal:standings', (event) => {
  const rows = Array.isArray(event.detail?.rows) ? event.detail.rows : [];
  const currentEvent = event.detail?.currentEvent;
  const unavailable = event.detail?.unavailable === true;
  const stale = event.detail?.stale === true || event.detail?.freshness === 'stale';
  const ordered = [...rows].sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity));
  const leader = ordered[0];
  const standingsValue = leader?.standingsTotal ?? leader?.season;
  const leaderPoints = !unavailable && isValidSeason(standingsValue)
    ? Number(standingsValue).toLocaleString('en-GB')
    : '—';
  put('[data-motion-leader]', leader?.playerName || 'No leader available');

  put('[data-crystal-gw]', Number.isInteger(currentEvent) && currentEvent > 0 ? 'GW ' + currentEvent : 'LEAGUE');
  put('[data-crystal-mobile-gw]', Number.isInteger(currentEvent) && currentEvent > 0 ? String(currentEvent) : '—');
  put('[data-crystal-status]', unavailable ? 'UNAVAILABLE' : stale ? 'LAST KNOWN STANDINGS' : event.detail?.degraded || event.detail?.freshness === 'degraded' ? 'PARTIAL DATA' : rows.length ? 'LEAGUE STANDINGS' : 'NO STANDINGS');
  const managerCount = unavailable ? '—' : String(rows.length);
  put('[data-crystal-managers]', managerCount);
  put('[data-crystal-mobile-managers]', managerCount);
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