import { MISSING_ARCHIVE_IMAGES, OLD_GUARDS, seasons } from './data.js';
import { buildStats, escapeHtml, renderManagerName, trailingStreak } from './domain.js';

const missingArchiveImages = new Set(MISSING_ARCHIVE_IMAGES);
const archiveThumbDims = Object.freeze({
  '/images/2016.png': { src: '/images/thumbs/2016.webp', width: 360, height: 260 },
  '/images/2018.png': { src: '/images/thumbs/2018.webp', width: 360, height: 1234 },
  '/images/2020.png': { src: '/images/thumbs/2020.webp', width: 360, height: 1082 },
  '/images/2022.png': { src: '/images/thumbs/2022.webp', width: 360, height: 739 },
  '/images/2023.png': { src: '/images/thumbs/2023.webp', width: 360, height: 717 },
  '/images/2024.png': { src: '/images/thumbs/2024.webp', width: 360, height: 714 },
  '/images/2025.png': { src: '/images/thumbs/2025.webp', width: 360, height: 714 },
  '/images/2026.png': { src: '/images/thumbs/2026.webp', width: 360, height: 594 },
});
let html2canvasPromise = null;

function loadHtml2Canvas() {
  if (typeof window.html2canvas === 'function') return Promise.resolve(window.html2canvas);
  if (!html2canvasPromise) {
    html2canvasPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = '/vendor/html2canvas.min.js';
      script.async = true;
      script.onload = () => (typeof window.html2canvas === 'function' ? resolve(window.html2canvas) : reject(new Error('html2canvas unavailable')));
      script.onerror = () => reject(new Error('Failed to load html2canvas'));
      document.head.append(script);
    }).catch(error => {
      html2canvasPromise = null;
      throw error;
    });
  }
  return html2canvasPromise;
}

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

function updateView(mode, btn) {
  document.querySelectorAll('.filter-btn').forEach(b => {
    b.classList.remove('active');
    b.setAttribute('aria-selected', 'false');
    b.tabIndex = -1;
  });
  btn.classList.add('active');
  btn.setAttribute('aria-selected', 'true');
  btn.tabIndex = 0;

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
  document.getElementById('archive-content').inert = true;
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
  document.getElementById('archive-content').inert = false;
  img.onload = null;
  img.onerror = null;
  img.hidden = true;
  img.removeAttribute('src');
  document.removeEventListener('keydown', handleLightboxKeydown);
  if (restoreFocus) lightboxReturnFocus?.focus?.();
  lightboxReturnFocus = null;
}

function handleLightboxKeydown(e) {
  if (e.key === 'Escape') { e.preventDefault(); closeLightbox(); }
  if (e.key === 'Tab') {
    const controls = [...document.querySelectorAll('#lightbox button:not(:disabled)')];
    const first = controls[0];
    const last = controls.at(-1);
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  if (e.key === 'ArrowLeft' && lightboxIndex > 0) { lightboxIndex--; showLightboxImage(); }
  if (e.key === 'ArrowRight' && lightboxIndex < seasons.length - 1) { lightboxIndex++; showLightboxImage(); }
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
      const thumb = archiveThumbDims[s.img];
      scan.alt = '';
      scan.loading = 'lazy';
      scan.decoding = 'async';
      if (thumb) {
        scan.width = thumb.width;
        scan.height = thumb.height;
      }
      scan.addEventListener('error', showMissingPlate, { once: true });
      scan.src = thumb ? thumb.src : s.img;
      plate.append(scan);
    }
    card.prepend(plate);
    card.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openLightboxAt(idx); }
    });
    historyEl.appendChild(card);
  });
}

// --- FEATURE: Bragging Rights Generator ---
function setupBraggingRights() {
  const btn = document.getElementById('btn-share-podium');

  btn.addEventListener('click', () => {
    const target = document.getElementById('brag-container');
    const originalBg = target.style.background;
    const exportSurface = getComputedStyle(document.body).backgroundColor;
    target.style.background = exportSurface;
    btn.textContent = 'Generating…';

    loadHtml2Canvas().then(renderCanvas => renderCanvas(target, {
      backgroundColor: getComputedStyle(target).backgroundColor,
      scale: 2,
      useCORS: true
    })).then(canvas => {
      target.style.background = originalBg;
      btn.textContent = 'Download podium image';

      const link = document.createElement('a');
      link.download = 'abusement-park-podium.png';
      link.href = canvas.toDataURL('image/png');
      link.click();
    }).catch(err => {
      console.error('Screenshot failed:', err);
      btn.textContent = 'Export failed';
      target.style.background = originalBg;
      setTimeout(() => { btn.textContent = 'Download podium image'; }, 2000);
    });
  });
}

function init() {
  buildHistory();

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

  document.querySelector('.filter-bar').addEventListener('keydown', e => {
    const tabs = [...document.querySelectorAll('.filter-btn')];
    const index = tabs.indexOf(e.target);
    if (index < 0) return;
    const next = e.key === 'ArrowRight' ? (index + 1) % tabs.length : e.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : -1;
    if (next < 0) return;
    e.preventDefault();
    tabs[next].focus();
    updateView(tabs[next].dataset.mode, tabs[next]);
  });
  const start = () => updateView('all', document.getElementById('tab-all'));
  injectArchiveJsonLd();
  start();
}

function injectArchiveJsonLd() {
  const script = document.getElementById('json-ld');
  if (!script) return;
  script.textContent = JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'ItemList',
        name: 'The Abusement Park Season Champions',
        itemListElement: seasons.map((season, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          name: `${season.year}: ${season.winner}`,
        })),
      },
    ],
  });
}

init();
