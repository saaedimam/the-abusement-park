# Crystal Matchday integration acceptance — 2026-12-09

- [x] Home, League, Compare, Archive, Insights, and Chronicle destinations exist in the coded interface.
- [x] Archive-to-Compare deep linking waits for Matchday and asynchronous FPL hydration.
- [x] Reduced-motion preferences disable smooth scrolling and long transitions.
- [x] The header stays in normal flow; no sticky overlay covers standings.
- [x] Static responsive artwork remains available without WebGL.
- [x] AP monogram and AFC 2026/27 engraving remain registered at desktop and 390 pixels.
- [x] Manager comparison labels partial and unavailable data.
- [x] Crystal fonts are local, licensed, and declared through the token layer.
- [x] Design-token audit reports zero violations.
- [x] Unit/API/DOM suite: 101 tests passed.
- [x] Full local Playwright matrix: 52 passed, 24 intentionally skipped.
- [x] Final Linux screenshots and full CI passed on main commit e41ecea in run 48205984564.
- [ ] Immutable Cloudflare preview and deployed smoke: verify after deployment.
- [ ] Third-party football-mark rights: owner review before production deployment.

## League Chronicle v4 — implementation acceptance

**Source authority:** Supplied League Chronicle design pack v4.
**Implementation branch:** `design/league-chronicle-v4-20261206`.
**Base commit:** `a292c37ae592616456e5a09f9a39e1b5f95d9041`.
**Contrast and screenshot evidence:** CI run `47669537055` (all standard checks and both Playwright shards); Archive baseline generation run `47669556103`.

This document records the acceptance status of the remote implementation. The v4 pack remains authoritative if a detail is not repeated here.

## 1. Shared identity and modes

- [x] Shared masthead: “The Abusement Park — The League Chronicle”.
- [x] Matchday is the default mode.
- [x] Archive is a separate mode, not a second long page below Matchday.
- [x] Mode navigation updates accessible pressed state and supports a URL query parameter.
- [x] Matchday uses Ink / raised Ink semantic surfaces.
- [x] Archive uses Paper / White semantic surfaces.
- [x] Season count and coverage range are derived from the archive dataset; no hardcoded current-season label.

## 2. Matchday behavior

- [x] Render standings as soon as the standings payload is valid; optional manager enrichment updates the existing view asynchronously.
- [x] Default to five managers; provide Show all with the loaded count.
- [x] Search the complete loaded manager list, not only the initial five.
- [x] Preserve search, expansion and squad-toggle state when enrichment updates the rows.
- [x] Display rank movement and month, gameweek and season metrics.
- [x] Expose a retry action when live standings cannot be loaded.
- [x] Distinguish current, stale and degraded standings with text, not color alone.
- [x] Display captaincy distribution with a textual count/percentage legend.
- [x] Manager comparison reports squad coverage and freshness; withhold exclusive/shared conclusions if either squad is unavailable.
- [x] Show exclusive picks before collapsed shared picks.
- [x] Keep archive rivalry limited to documented season winner/runner-up records.

## 3. Archive behavior

- [x] Historical filters and standings remain available in Archive mode.
- [x] Archive headline and date range derive from the historical dataset.
- [x] Podium cards include the winning-season sequence for each manager.
- [x] Season history remains navigable through the existing modal/lightbox.
- [x] Historical awards and manager records remain data-derived.
- [x] Mobile history reflows into a vertical list.

## 4. Design-system governance

- [x] Canonical palette primitives and semantic tokens are centralized in `public/styles/app.css`.
- [x] Components consume semantic/surface tokens rather than palette primitives.
- [x] No component aliases are currently approved or defined.
- [x] Token audit runs as part of `npm run check` and CI.
- [x] Audit covers first-party CSS and inline style assignments in first-party scripts.
- [x] Audit enforces required semantic tokens and the 12 CSS px minimum.
- [x] Audit result: 6 files scanned, 812 declarations inspected, 23 required semantic tokens, 68 defined tokens, zero primitive references, zero raw literals, zero aliases, zero undersized text and zero violations.
- [x] No Google Fonts network dependency.
- [x] Reduced-motion preference is respected.
- [x] Surface-specific control borders and dual-ring focus tokens are implemented.

## 5. Responsive and browser evidence

- [x] Local browser regression passes at 320px, 390px, 768px and 1440px.
- [x] Darwin Matchday and Archive screenshots were regenerated and reviewed after local font and image changes.
- [ ] Linux screenshot baselines must be regenerated in Linux CI before merge; Docker was unavailable on the Mac during this review.
- [x] Automated axe gate reports no critical or serious violations.
- [x] Archive mode has browser assertions for visibility, mode state and hidden Matchday content.
- [x] Keyboard-accessible controls retain visible focus styling.

## 6. Data integrity and regression evidence

- [x] Existing FPL endpoints and response contracts were not changed.
- [x] War Room manager and event data paths remain in use.
- [x] Historical source data and historical calculations remain in place.
- [x] `npm run check`: 7 test files, 90 tests passed; coverage completed successfully after development-tool updates.
- [x] Local Playwright E2E after dependency updates: 48 tests total, 39 passed, 9 skipped by desktop-only route-check conditions; 0 failed.
- [x] `npm audit`: 0 vulnerabilities after updating ESLint, markdownlint-cli, Wrangler and pinning patched cross-spawn / markdownlint transitive versions.
- [x] Both Playwright CI shards passed on the acceptance commit (historical CI evidence).
- [x] No screenshot baseline was updated before reviewing the rendered Matchday layouts.

## 7. Visual review and asset follow-up

- [x] **Font licensing and assets (resolved in remediation branch):** Barlow Condensed (700/900), Newsreader, Inter and IBM Plex Mono are bundled as local Latin WOFF2 subsets with their SIL OFL 1.1 licence texts and registered through `@font-face`. No runtime Google Fonts request is required. A shared publication spread now appears in both Matchday and Archive, using locally optimized Unsplash player and action photography alongside a historical season scan; the Archive hero retains its locally optimized vintage-football photograph. Source and licence provenance is recorded in `docs/design/visual-assets-and-inspiration.md`. Local font and image loading, canonical/Open Graph/Twitter/JSON-LD host consistency, and local-only font requests have browser regression coverage.
- [x] **Token alias integrity:** The design-token audit now counts aliases and verifies every `var()` target resolves to a declared token.
- [x] **31-pair contrast review:** All 31 design-pack pairs are recomputed in a browser test using WCAG relative luminance; the test asserts the documented ratios, AA text threshold (4.5:1), non-text/focus threshold (3:1), and the rendered Archive secondary/brass roles plus Matchday positive/negative movement colors. The test attaches a JSON evidence report to CI. The browser test verifies the canonical pair table and representative computed styles; overlays and arbitrary composited image states remain subject to manual visual review.
- [x] **Shared editorial spread:** The publication cover and image spread remain visible across both Matchday and Archive, while the live terminal and historical archive remain separate modes.
- [x] **Archive screenshot baseline:** Dedicated Archive snapshots are maintained independently of the Matchday `homepage.png` baseline. The Darwin snapshots were regenerated and passed at desktop, tablet, 320px mobile and 390px mobile. The Linux snapshots were regenerated by the reviewed GitHub Actions baseline job after the final publication spread and typography changes.

The local remediation refreshes Darwin snapshots after reviewing the rendered layouts. Linux snapshot regeneration remains outstanding because the Mac's Docker daemon was unavailable; do not treat Darwin screenshots as Linux baselines. Automated contrast and Archive baseline gates pass locally. **Maintainer visual sign-off remains outstanding:** review the final Archive hero image treatment, the four viewport captures, and composited overlays / transient interaction states. Screenshot determinism and the 31-pair contrast test do not replace that visual review.

## 8. Repository boundary

- Remediation worktree: `/Users/ioriimasu/Projects/chronicle-review-remediation-20261208`.
- Local remediation branch: `review/chronicle-remediation-20261208`.
- Intended GitHub PR branch: `design/league-chronicle-v4-20261206` (existing PR #12).
- Integrated dependency/check fix commit: `16f48754902f8a69884edf88f1c2c55d139867a5` (PR #14).
- The primary checkout and all pre-existing worktrees remain unchanged.
- `main` remains at `a292c37ae592616456e5a09f9a39e1b5f95d9041`.
- Local validation is green: 90 unit/API tests, 39 browser tests (9 platform-conditional skips), 31 contrast pairs, zero audit vulnerabilities.
- GitHub push, main integration, Linux screenshot baselines, CI, and CodeQL are complete. Immutable Cloudflare deployment verification remains pending.
