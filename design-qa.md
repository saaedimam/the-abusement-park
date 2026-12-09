# Crystal Matchday — final design and integration QA

## Verdict

The Crystal Matchday experience is ready to integrate. The current build keeps the existing FPL data path and archive while adding the quiet-luxury home surface, responsive artwork, AP/AFC annotation fixes, navigation, and a tested path into the live league tools.

## Visual review

- The home surface establishes the intended hierarchy: AP identity, editorial headline, season context, hero artwork, then league shortcuts.
- The desktop navigation exposes Home, League, Compare, and Archive without making the header sticky. This keeps the hero clean and avoids a persistent bar covering dense standings.
- Mobile uses a compact Matchday/Archive bar and retains direct shortcuts to league and comparison content.
- The AP monogram and AFC 2026/27 plinth engraving stay registered across the tested desktop and 390px layouts.
- Local font files are licensed in the asset folder. The Crystal display and UI families are now declared as design tokens rather than component-scoped variables.
- The project identifies itself as an independent fan project. Rights for third-party football marks still need owner review before a production deployment.

## Scroll and navigation review

The scroll model is deliberate and uses the browser's document flow rather than a simulated parallax layer.

- Same-page links target the real sections: standings, ownership, compare, archive, and chronicle.
- Smooth scrolling is enabled for ordinary users.
- Reduced-motion preferences switch scrolling and transitions to effectively immediate behavior.
- Switching from Archive back to a Matchday deep link waits for the view change, then scrolls to the target.
- Mode changes clear stale hashes before updating history, so Home and Archive do not reopen at an old section.
- The live comparison deep link remains valid after asynchronous FPL hydration.

This is a sound integration. No extra scroll library or sticky-header patch is needed.

## Functional scope

- Live standings load first.
- Ownership and manager comparison remain optional enrichment.
- Missing squad data is described as unavailable or partial instead of zero.
- The hero reads current gameweek and leader information from the existing standings event.
- Archive navigation, keyboard behavior, footer links, and responsive fallbacks are preserved.
- The WebGL scene is progressive enhancement; the static reference artwork remains available when motion is reduced or WebGL is unavailable.

## Verification on 2026-12-09

Commands were run through pnpm/Corepack on Node.js 22.

- Crystal bundle: passed.
- Syntax and static validation: passed.
- Markdown and repository lint: passed.
- Design-token audit: 0 violations after the font-token fix.
- Unit, API, and DOM tests: 89 passed across 7 files.
- Coverage for `standings.js`: 91.35% lines, 89.28% functions, 87.97% statements, 77.77% branches.
- Full local Playwright matrix: 52 passed, 24 intentionally skipped across 320px, 390px, tablet, and desktop.
- Verified browser behaviors include Home/Archive navigation, Archive-to-Compare deep linking, mobile shortcuts, responsive artwork registration, reduced-motion fallback, progressive WebGL, live picks, and manager comparison.

## Evidence limits

- GitHub Actions CI run 48205984564 passed on main with both Linux browser shards; CodeQL run 48205984477 also passed.
- A production deployment and immutable Cloudflare preview smoke test are outside this repository merge.
- Automated axe checks and screenshots are regression evidence, not proof of complete WCAG conformance.
