import { LEAGUE_ID, MISSING_ARCHIVE_IMAGES, OLD_GUARDS, seasons } from './data.js';
import { buildStats, escapeHtml, renderManagerName, trailingStreak } from './domain.js';
import { loadLiveStandings } from './live.js';

const missingArchiveImages = new Set(MISSING_ARCHIVE_IMAGES);

let lightboxIndex = 0;
let lightboxReturnFocus = null;

function renderPodium(sorted, data = seasons) {
  const el = document.getElementById('podium');
  const places = ['1st', '2nd', '3rd'];
  const top3 = sorted.slice(0, 3);

  el.innerHTML = top3.map((entry, i) => {
    const [name, wins] = entry;
    const years = data.filter(season => season.winner === name).map(season => season.year).join(' · ');
    return `<div class="podium-card place-${i + 1}">
      <div class="podium-medal">${places[i]} place</div>
      <div class="podium-name">${renderManagerName(name)}</div>
      <div class="podium-titles">${wins}</div>
      <div class="podium-lbl">${wins === 1 ? 'title' : 'titles'}</div>
      <div class="podium-years">${escapeHtml(years)}</div>
    </div>`;
  }).join('');
}

function renderAwards(shame) {
  document.getElementById('awards-shame').innerHTML = shame.map((a, i) => `
    <div class="award-card shame">
      <div class="award-index" aria-hidden="true">No. 0${i + 1}</div>
      <div class="award-title">${escapeHtml(a.title)}</div>
      <div class="award-winner">${escapeHtml(a.winner)}</div>
      <div class="award-detail">${escapeHtml(a.detail)}</div>
    </div>
  `).join('');
}

function updateArchiveHero() {
  const title = document.getElementById('archive-title');
  const range = document.getElementById('archive-range');
  if (!title || !range) return;
  title.textContent = `${seasons.length} Seasons. A Permanent Record.`;
  const archiveFirst = seasons[0]?.year;
  const archiveLast = seasons[seasons.length - 1]?.year;
  range.textContent = archiveFirst && archiveLast ? `Archive coverage · ${archiveFirst} — ${archiveLast}` : 'Archive coverage unavailable';
}

function setupModeNavigation() {
  const buttons = [...document.querySelectorAll('[data-view]')];
  const visibleModeButton = mode => buttons.find(button => {
    if (button.dataset.view !== mode) return false;
    for (let element = button; element; element = element.parentElement) {
      const style = window.getComputedStyle(element);
      if (element.hidden || style.display === 'none' || style.visibility === 'hidden') return false;
    }
    return true;
  });
  const modeFromLocation = () => new URLSearchParams(window.location.search).get('view') === 'archive'
    ? 'archive'
    : 'matchday';

  const focusLocationTarget = () => {
    const hash = window.location.hash.slice(1);
    if (hash) {
      let targetId = hash;
      try { targetId = decodeURIComponent(hash); } catch {}
      const target = document.getElementById(targetId);
      const hiddenView = target?.closest('.mode-view[hidden]');
      if (target && !hiddenView && !target.hidden) {
        if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
        target.focus({ preventScroll: true });
        target.scrollIntoView?.({ block: 'start', behavior: 'auto' });
        return;
      }
    }
    visibleModeButton(modeFromLocation())?.focus({ preventScroll: true });
  };

  const applyLocation = ({ restoreFocus = false } = {}) => {
    const mode = modeFromLocation();
    const archive = mode === 'archive';
    const leavingDialog = !archive && !document.getElementById('lightbox').hidden;
    if (leavingDialog) closeLightbox({ restoreFocus: false });
    document.body.classList.toggle('is-archive', archive);
    document.getElementById('matchday-view').hidden = archive;
    document.getElementById('archive-view').hidden = !archive;
    buttons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.view === mode)));
    if (leavingDialog) visibleModeButton(mode)?.focus({ preventScroll: true });
    else if (restoreFocus) focusLocationTarget();
  };

  buttons.forEach(button => button.addEventListener('click', () => {
    const url = new URL(window.location.href);
    url.hash = '';
    if (button.dataset.view === 'archive') url.searchParams.set('view', 'archive');
    else url.searchParams.delete('view');
    window.history.pushState({ view: button.dataset.view }, '', url);
    applyLocation({ restoreFocus: true });
  }));

  window.addEventListener('popstate', () => applyLocation({ restoreFocus: true }));
  window.addEventListener('hashchange', () => applyLocation({ restoreFocus: true }));
  applyLocation();
}

function updateView(mode, btn) {
  document.querySelectorAll('.filter-btn').forEach(b => {
    b.classList.remove('active');
    b.setAttribute('aria-selected', 'false');
  });
  btn.classList.add('active');
  btn.setAttribute('aria-selected', 'true');

  const stats = buildStats(mode);
  updateArchiveHero();
  document.getElementById('standings-panel').setAttribute('aria-labelledby', btn.id);

  const bottleName = stats.bottleLeader?.name || '—';
  const bottleTitle = stats.bottleLeader
    ? `${stats.bottleLeader.count} runner-up finish${stats.bottleLeader.count !== 1 ? 'es' : ''} in this view`
    : 'No runner-up data in this view';
  const mostTitleCount = stats.sorted[0]?.[1] || 0;
  const mostTitleLeaders = stats.sorted
    .filter(([, wins]) => wins === mostTitleCount)
    .map(([name]) => name);
  const mostTitleNames = mostTitleLeaders.join(' & ');
  const reigningName = stats.data[stats.data.length - 1]?.winner || '—';
  const oldGuardNames = OLD_GUARDS.map(manager => manager.name).join(', ');
  const oldGuardItems = OLD_GUARDS.map(manager => `<li>${escapeHtml(manager.displayName)}</li>`).join('');
  document.getElementById('stats-bar').innerHTML = `
    <div class="stat"><div class="stat-val">${stats.total}</div><div class="stat-lbl">Seasons</div></div>
    <div class="stat"><div class="stat-val">${stats.uniqueChamps}</div><div class="stat-lbl">Champions</div></div>
    <div class="stat stat-named"><div class="stat-val stat-val-text">${escapeHtml(reigningName)}</div><div class="stat-lbl">Reigning champ</div></div>
    <div class="stat stat-named" title="${escapeHtml(bottleTitle)}"><div class="stat-val stat-val-text">${escapeHtml(bottleName)}</div><div class="stat-lbl">Chief bottler</div></div>
    <div class="stat stat-most-titles" title="${escapeHtml(mostTitleNames)} · ${mostTitleCount} title${mostTitleCount !== 1 ? 's' : ''} each">
      <div class="stat-val">${mostTitleCount}</div>
      <p class="stat-detail">${escapeHtml(mostTitleNames)}</p>
      <div class="stat-lbl">Most titles</div>
    </div>
    <div class="stat stat-old-guards" title="${escapeHtml(oldGuardNames)}" aria-label="The OGs: ${escapeHtml(oldGuardNames)}">
      <ul class="old-guards-list">${oldGuardItems}</ul>
      <div class="stat-lbl">The OGs</div>
    </div>
  `;

  renderPodium(stats.sorted, stats.data);

  const standingsEl = document.getElementById('standings');
  standingsEl.innerHTML = '';
  stats.sorted.forEach(([name], i) => {
    const safeName = escapeHtml(name);
    const wonYears = stats.data.filter(s => s.winner === name).map(s => s.year.slice(-2));
    const streak = trailingStreak(stats.data, name);
    const rankClass = i === 0 ? 'rank-1' : i === 1 ? 'rank-2' : i === 2 ? 'rank-3' : '';
    const streakTag = streak >= 2 ? `<span class="streak-badge" title="${streak} in a row">${streak} in a row</span>` : '';

    const row = document.createElement('div');
    row.className = `row ${rankClass}`;
    row.innerHTML = `
      <div class="rank-num">${i + 1}</div>
      <div class="manager-col" title="${safeName}">
                  <div>
                    <div class="manager-name">${renderManagerName(name)}${streakTag}</div>
                  </div>
                </div>
                <div class="wins-col">
                            <div class="wins-years">${wonYears.map(y => `<span class="season-badge">${escapeHtml(y)}</span>`).join('')}</div>
                          </div>`;
    standingsEl.appendChild(row);
  });
}

function updateLightboxNav() {
  document.getElementById('lightbox-prev').disabled = lightboxIndex <= 0;
  document.getElementById('lightbox-next').disabled = lightboxIndex >= seasons.length - 1;
}

function showLightboxImage() {
  const s = seasons[lightboxIndex];
  const img = document.getElementById('lightbox-img');
  const err = document.getElementById('lightbox-error');
  const caption = document.getElementById('lightbox-caption');
  const title = document.getElementById('lightbox-title');

  caption.textContent = `${s.year} · Won by ${s.winner}`;
  title.textContent = `Final league table – ${s.year}`;
  img.alt = `Final league table – ${s.year}`;
  img.onload = () => { img.hidden = false; err.hidden = true; };
  img.onerror = () => { img.hidden = true; err.hidden = false; };
  if (missingArchiveImages.has(s.img)) {
    img.onload = null;
    img.onerror = null;
    img.hidden = true;
    img.removeAttribute('src');
    err.hidden = false;
    updateLightboxNav();
    return;
  }
  err.hidden = true;
  img.hidden = true;
  img.src = s.img;
  updateLightboxNav();
}

function openLightboxAt(index) {
  lightboxIndex = index;
  const modal = document.getElementById('lightbox');
  lightboxReturnFocus = document.activeElement;
  showLightboxImage();
  modal.hidden = false;
  modal.classList.add('active');
  document.getElementById('lightbox-close').focus();
  document.addEventListener('keydown', handleLightboxKeydown);
}

function closeLightbox({ restoreFocus = true } = {}) {
  const modal = document.getElementById('lightbox');
  const img = document.getElementById('lightbox-img');
  modal.classList.remove('active');
  modal.hidden = true;
  img.onload = null;
  img.onerror = null;
  img.hidden = true;
  img.removeAttribute('src');
  document.removeEventListener('keydown', handleLightboxKeydown);
  if (restoreFocus) lightboxReturnFocus?.focus?.();
  lightboxReturnFocus = null;
}

function handleLightboxKeydown(e) {
  if (e.key === 'Escape') closeLightbox();
  if (e.key === 'ArrowLeft' && lightboxIndex > 0) { lightboxIndex--; showLightboxImage(); }
  if (e.key === 'ArrowRight' && lightboxIndex < seasons.length - 1) { lightboxIndex++; showLightboxImage(); }
}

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
      {
        '@type': 'ItemList',
        name: 'Season champions',
        itemListElement: seasons.map((s, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          name: s.year,
          description: `Winner: ${s.winner}`,
        })),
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

function setupStickyFilter() {
  const wrap = document.getElementById('filter-sticky');
  const observer = new IntersectionObserver(
    ([e]) => wrap.classList.toggle('is-stuck', !e.isIntersecting),
    { rootMargin: '-1px 0px 0px 0px', threshold: [1] }
  );
  const sentinel = document.createElement('div');
  sentinel.style.cssText = 'height:1px;margin-top:-1px';
  wrap.parentNode.insertBefore(sentinel, wrap);
  observer.observe(sentinel);
}

function buildHistory() {
  const historyEl = document.getElementById('history');
  const latestYear = seasons[seasons.length - 1].year;
  seasons.map((s, idx) => ({ s, idx })).reverse().forEach(({ s, idx }) => {
    const isCurrent = s.year === latestYear;
    const card = document.createElement('div');
    card.className = `history-card${isCurrent ? ' current-season' : ''}`;
    card.addEventListener('click', () => openLightboxAt(idx));
    card.setAttribute('role', 'button');
    card.setAttribute('tabindex', '0');
    const winnerFirstName = s.winner.split(' ')[0];
    // Keep visible card text contiguous in the accessible name for axe's label check.
    card.setAttribute(
      'aria-label',
      `View season details ${s.year} ${s.winner}${isCurrent ? ' Latest' : ''}`
    );
    card.innerHTML = `
      <div class="history-caption">
        <div class="history-season">${escapeHtml(s.year)}</div>
        <div class="history-winner">${escapeHtml(winnerFirstName)}</div>
        ${isCurrent ? '<div class="current-label">Latest</div>' : ''}
      </div>`;
    const plate = document.createElement('div');
    plate.className = 'history-plate';
    plate.setAttribute('aria-hidden', 'true');
    const showMissingPlate = () => {
      plate.classList.add('history-plate-missing');
      const year = document.createElement('b');
      year.textContent = s.year;
      plate.replaceChildren(year, document.createTextNode('Scan unavailable'));
    };
    if (missingArchiveImages.has(s.img)) {
      showMissingPlate();
    } else {
      const scan = document.createElement('img');
      scan.alt = '';
      scan.loading = 'lazy';
      scan.decoding = 'async';
      scan.addEventListener('error', showMissingPlate, { once: true });
      scan.src = s.img;
      plate.append(scan);
    }
    card.prepend(plate);
    card.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openLightboxAt(idx); }
    });
    historyEl.appendChild(card);
  });
}

document.addEventListener('error', e => {
  const img = e.target;
  if (!img?.classList?.contains('avatar-img')) return;
  const wrap = img.parentElement;
  wrap.style.color = wrap.dataset.fg || 'currentColor';
  wrap.textContent = wrap.dataset.initials || '?';
}, true);

// --- FEATURE: Bragging Rights Generator ---
function setupBraggingRights() {
  const btn = document.getElementById('btn-share-podium');

  btn.addEventListener('click', () => {
    const target = document.getElementById('brag-container');
    const originalBg = target.style.background;

    if (typeof html2canvas !== 'function') {
      btn.textContent = '❌ Failed';
      setTimeout(() => { btn.textContent = 'Share Podium to WhatsApp'; }, 2000);
      return;
    }

    const exportSurface = getComputedStyle(document.body).backgroundColor;
    target.style.background = exportSurface;
    btn.textContent = 'Generating…';

    html2canvas(target, {
      backgroundColor: getComputedStyle(target).backgroundColor,
      scale: 2,
      useCORS: true
    }).then(canvas => {
      target.style.background = originalBg;
      btn.textContent = 'Share Podium to WhatsApp';

      const link = document.createElement('a');
      link.download = 'abusement-park-podium.png';
      link.href = canvas.toDataURL('image/png');
      link.click();
    }).catch(err => {
      console.error("Screenshot failed:", err);
      btn.textContent = '❌ Failed';
      target.style.background = originalBg;
      setTimeout(() => btn.textContent = 'Share Podium to WhatsApp', 2000);
    });
  });
}

function init() {
  setupModeNavigation();
  setupFplLink();
  injectJsonLd();
  buildHistory();
  setupStickyFilter();

  loadLiveStandings();
  setupBraggingRights();

  const allTimeStats = buildStats('all');
  renderAwards(allTimeStats.awardsShame);

  document.getElementById('lightbox').addEventListener('click', e => {
    if (e.target.id === 'lightbox') closeLightbox();
  });
  document.getElementById('lightbox-close').addEventListener('click', closeLightbox);
  document.getElementById('lightbox-prev').addEventListener('click', e => {
    e.stopPropagation();
    if (lightboxIndex > 0) { lightboxIndex--; showLightboxImage(); }
  });
  document.getElementById('lightbox-next').addEventListener('click', e => {
    e.stopPropagation();
    if (lightboxIndex < seasons.length - 1) { lightboxIndex++; showLightboxImage(); }
  });

  document.querySelector('.filter-bar').addEventListener('click', e => {
    const btn = e.target.closest('.filter-btn');
    if (btn) updateView(btn.dataset.mode, btn);
  });

  const start = () => updateView('all', document.getElementById('tab-all'));
  start();
}

init();
