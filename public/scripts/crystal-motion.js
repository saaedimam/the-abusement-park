import { renderSquad } from './live.js';
const manager = document.getElementById('motion-manager');
const deck = document.getElementById('motion-deck');
const status = document.getElementById('motion-player-status');
const pitch = document.getElementById('motion-pitch');
const pitchToggle = document.getElementById('motion-pitch-toggle');
const prev = document.getElementById('motion-prev');
const next = document.getElementById('motion-next');
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
let rows = [];
let lastDetail = {};
function node(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text != null) el.textContent = String(text);
  return el;
}
function shirt() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(svg.namespaceURI, 'path');
  path.setAttribute('d', 'M32 12 19 18 5 39 22 51 30 40 30 87 70 87 70 40 78 51 95 39 81 18 68 12 60 24 40 24Z');
  svg.append(path);
  return svg;
}
function card(player, team) {
  const position = ['GK', 'DEF', 'MID', 'FWD'][player.position - 1] || 'Position unknown';
  const boost = team.active_chip === 'bboost' || team.chip === 'bboost';
  const role = player.projectedOut ? 'Projected OUT' : player.projectedIn ? 'Projected IN' : player.captain ? 'Captain' : player.viceCaptain ? 'Vice captain' : player.slot > 11 ? (boost ? 'Bench boost' : 'Bench') : 'Starter';
  const el = node('article', 'motion-player');
  if (player.captain) el.setAttribute('data-captain', '');
  if (role === 'Bench' || role === 'Projected OUT') el.setAttribute('data-bench', '');
  const art = node('div', 'motion-player-art');
  art.append(node('span', 'motion-player-role', position + ' · ' + role), shirt());
  const body = node('div', 'motion-player-body');
  body.append(node('p', 'motion-player-meta', player.team || position), node('h3', '', player.name || 'Unknown player'));
  const points = player.points == null || player.points === '' ? '—' : player.points;
  body.append(node('strong', 'motion-player-score', points), node('p', 'motion-player-meta', 'Reported player points'));
  const multiplier = player.multiplier == null ? 'Multiplier unavailable' : 'Multiplier ×' + player.multiplier;
  body.append(node('p', 'motion-player-detail', multiplier));
  el.append(art, body);
  return el;
}
function controls() {
  prev.disabled = deck.scrollLeft <= 2 || !deck.children.length;
  next.disabled = deck.scrollLeft + deck.clientWidth >= deck.scrollWidth - 2 || !deck.children.length;
}
function draw() {
  const team = rows.find(row => String(row.entry) === manager.value);
  const squad = Array.isArray(team?.squad) ? team.squad : [];
  const oldScroll = deck.scrollLeft;
  deck.replaceChildren(...squad.map(player => card(player, team)));
  deck.scrollLeft = oldScroll;
  pitchToggle.disabled = !squad.length;
  pitch.innerHTML = squad.length ? renderSquad(team, 'motion-selected-squad') : '';
  if (!squad.length) {
    pitch.hidden = true;
    pitchToggle.setAttribute('aria-expanded', 'false');
    pitchToggle.textContent = 'Show tactical pitch';
  }
  const stale = lastDetail.stale || lastDetail.freshness === 'stale' || team?.managerFreshness === 'stale';
  const partial = lastDetail.degraded || lastDetail.freshness === 'degraded' || team?.managerFreshness === 'degraded';
  status.textContent = lastDetail.unavailable ? 'Standings unavailable.' : squad.length ? [squad.length + ' players', stale ? 'Last known data' : partial ? 'Partial data' : 'Reported scores', 'Multipliers shown separately'].join(' · ') : 'Squad scores not yet available.';
  controls();
}
window.addEventListener('crystal:standings', event => {
  lastDetail = event.detail || {};
  rows = Array.isArray(lastDetail.rows) ? lastDetail.rows : [];
  const selected = manager.value;
  manager.replaceChildren(...rows.map(row => {
    const option = node('option', '', row.playerName || row.teamName || 'Manager');
    option.value = String(row.entry);
    return option;
  }));
  manager.disabled = !rows.length;
  if (rows.some(row => String(row.entry) === selected)) manager.value = selected;
  draw();
  for (const [panel, note] of [['live-compare','motion-compare-status'],['live-ownership','motion-insights-status']]) {
    const target = document.getElementById(panel);
    const message = document.getElementById(note);
    message.hidden = !target.hidden;
    message.textContent = lastDetail.unavailable ? 'League data unavailable.' : 'Waiting for league data.';
  }
});
manager.addEventListener('change', () => { deck.scrollLeft = 0; draw(); });
function slide(direction) {
  const cardWidth = deck.firstElementChild?.getBoundingClientRect().width || 0;
  deck.scrollBy({left:direction * (cardWidth + 12),behavior:reduce.matches ? 'auto' : 'smooth'});
}
prev.addEventListener('click', () => slide(-1));
next.addEventListener('click', () => slide(1));
deck.addEventListener('scroll', controls, {passive:true});
pitchToggle.addEventListener('click', () => {
  pitch.hidden = !pitch.hidden;
  pitchToggle.setAttribute('aria-expanded', String(!pitch.hidden));
  pitchToggle.textContent = pitch.hidden ? 'Show tactical pitch' : 'Hide tactical pitch';
});
const chapters = [...document.querySelectorAll('.motion-chapter')];
const links = [...document.querySelectorAll('.crystal-bottom-nav a')];
const progress = document.querySelector('.motion-progress');
let queued = false;
function update() {
  const max = document.documentElement.scrollHeight - window.innerHeight;
  progress.style.transform = 'scaleX(' + (max > 0 ? Math.max(0, Math.min(1, window.scrollY/max)) : 0) + ')';
  const active = chapters.reduce((best, chapter) => {
    const rect = chapter.getBoundingClientRect();
    const visible = Math.max(0, Math.min(rect.bottom, window.innerHeight - 76) - Math.max(rect.top, 64));
    return visible > best.visible ? {id:chapter.id,visible} : best;
  },{id:'motion-home',visible:0});
  links.forEach(link => {
    if (link.hash === '#' + active.id) link.setAttribute('aria-current','location');
    else link.removeAttribute('aria-current');
  });
  queued = false;
}
function schedule() { if (!queued) { queued = true; window.requestAnimationFrame(update); } }
window.addEventListener('scroll', schedule, {passive:true});
window.addEventListener('resize', () => { schedule(); controls(); });
window.addEventListener('hashchange', schedule);
if ('IntersectionObserver' in window && !reduce.matches) {
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) if (entry.isIntersecting) {
      entry.target.classList.add('motion-reveal');
      observer.unobserve(entry.target);
    }
  }, {threshold:.1});
  document.querySelectorAll('.motion-heading').forEach(heading => observer.observe(heading));
  reduce.addEventListener('change', () => {
    if (reduce.matches) {
      observer.disconnect();
      document.querySelectorAll('.motion-reveal').forEach(el => el.classList.remove('motion-reveal'));
    }
  });
}
update();
