const year = document.getElementById('footer-year');
if (year) year.textContent = String(new Date().getFullYear());

const activeLinks = [...document.querySelectorAll('.crystal-bottom-nav [href], .crystal-desktop-nav [href]')];
const refreshLinks = () => {
  const url = new URL(window.location.href);
  const hash = url.hash;
  for (const link of activeLinks) {
    const intendedHash = new URL(link.href).hash;
    if (hash === intendedHash) link.setAttribute('aria-current', hash ? 'location' : 'page');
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
    if (window.location.hash !== originalHash) {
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
const normalizeLegacyArchive = () => {
  const url = new URL(window.location.href);
  if (url.searchParams.get('view') !== 'archive') return;
  url.searchParams.set('view', 'matchday');
  if (!['#live-widget-section', '#live-ownership', '#live-compare'].includes(url.hash)) url.hash = '';
  window.history.replaceState(window.history.state, '', url);
};
function refreshNavigation() {
  normalizeLegacyArchive();
  refreshLinks();
  revealHashDestination();
}
window.addEventListener('popstate', refreshNavigation);
window.addEventListener('hashchange', refreshNavigation);
window.addEventListener('load', refreshNavigation);
refreshNavigation();
