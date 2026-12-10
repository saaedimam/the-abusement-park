const year = document.getElementById('footer-year');
if (year) year.textContent = String(new Date().getFullYear());

const activeLinks = [...document.querySelectorAll('.crystal-bottom-nav [href], .crystal-desktop-nav [href]')];
const refreshLinks = () => {
  const url = new URL(window.location.href);
  const archive = url.searchParams.get('view') === 'archive';
  const hash = url.hash;
  for (const link of activeLinks) {
    const intendedHash = new URL(link.href).hash;
    const active = !archive && hash === intendedHash && Boolean(hash);
    if (active) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
};

// Live FPL sections are populated asynchronously. A normal fragment-navigation
// attempt can happen while #live-compare is hidden, leaving the user at the
// top of the page. Reveal once the data source exposes the destination.
let pendingDestination;
let pendingTimeout;
function revealHashDestination() {
  pendingDestination?.disconnect();
  clearTimeout(pendingTimeout);
  pendingDestination = null;
  const id = window.location.hash.slice(1);
  if (!['live-widget-section', 'live-ownership', 'live-compare'].includes(id)) return;
  const target = document.getElementById(id);
  const container = document.getElementById('matchday-view');
  if (!target || !container) return;
  const originalHash = window.location.hash;
  const attempt = () => {
    if (window.location.hash !== originalHash ||
        new URLSearchParams(location.search).get('view') === 'archive') {
      pendingDestination?.disconnect();
      return;
    }
    if (target.hidden || target.closest('[hidden]') || !target.getClientRects().length) return;
    // Respect the page's smooth-scroll and reduced-motion styles.
    requestAnimationFrame(() => target.scrollIntoView({ block: 'start' }));
    pendingDestination?.disconnect();
    clearTimeout(pendingTimeout);
    pendingDestination = null;
  };
  pendingDestination = new MutationObserver(attempt);
  pendingDestination.observe(container, {
    subtree: true, childList: true, attributes: true, attributeFilter: ['hidden']
  });
  pendingTimeout = setTimeout(() => {
    pendingDestination?.disconnect();
    pendingDestination = null;
  }, 10000);
  // A router may expose the view in the same task as the fragment change.
  requestAnimationFrame(attempt);
}
function refreshNavigation() {
  refreshLinks();
  revealHashDestination();
}
window.addEventListener('popstate', refreshNavigation);
window.addEventListener('hashchange', refreshNavigation);
window.addEventListener('load', refreshNavigation);
refreshLinks();
