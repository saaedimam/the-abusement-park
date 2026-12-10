# The Abusement Park — Agent Instructions

## Repository and scope

- This repository is `saaedimam/the-abusement-park`. Verify the active remote, branch, HEAD, worktree, and upstream state before substantive work.
- Preserve unrelated changes and other worktrees. Do not reset, overwrite, or commit work from another task.
- Keep changes focused. Explain important technical, data, design, and deployment decisions.
- Maintainer approval is required for production deployment, credentials, paid services, and destructive repository administration.
- Never expose credentials, private information, or unauthorized third-party data.

## Architecture and source of truth

- The application uses static HTML, CSS, and native JavaScript modules. Cloudflare Pages serves `public/` and bundles the root `functions/` directory.
- `public/index.html` owns the page structure.
- `public/scripts/data.js` owns the reviewed season archive, league ID `113546`, and manager mapping.
- `domain.js` owns historical calculations and identity helpers.
- `league.js` owns live-league derivations.
- `live.js` owns live data and rendering.
- `app.js` owns view switching and dashboard integration.
- `crystal-nav.js` owns Crystal deep-link navigation.
- `crystal-reference.js` projects current standings into the hero.
- `scripts/crystal-scene.js` is bundled to `public/scripts/crystal-scene.bundle.js`; the static artwork must remain a complete fallback.
- `DESIGN.md`, `tokens.json`, `tailwind.theme.json`, and the rendered interface define the current design baseline.
- The design reference is [Crystal Matchday — reference fidelity](https://www.figma.com/design/FXLOUKZUsfga9i4S9kYaXQ/Crystal-Matchday-%E2%80%94-reference-fidelity?node-id=9-2).

Preserve historical records, manager identity, tie ordering, season filters, and explicit missing-image states. Do not fabricate archive screenshots or live values.

## Live data, privacy, and resilience

Cloudflare Pages Functions expose:

- `GET /api/standings`
- `GET /api/war-room/event?event=<id>`
- `GET /api/war-room/manager/<entry>?event=<id>`

Shared fetch, cache, timeout, and budget logic lives under `functions/api/_shared/`.

Keep standings usable when optional manager or event requests fail. Preserve response schemas, valid ID checks, trusted upstream origin, bounded subrequests, separate cache keys, fresh/degraded/stale provenance, no-store behavior for degraded aggregates, and last-known-good fallback.

Validate upstream structures before caching. Never turn missing or provisional data into zero. Use synthetic fixtures and mocked upstream/cache in tests. CI must not query live FPL or depend on changing rankings or deadlines.

Escape untrusted text, validate links and IDs, preserve keyboard and focus behavior, and do not add public CORS proxies or client secrets. The Content Security Policy is report-only; do not claim enforcement.

## Design and interaction rules

- Crystal Matchday is the active home direction: quiet-luxury editorial type, ivory surfaces, restrained violet and champagne accents, local artwork, and real FPL context.
- Home, League, Compare, Archive, and Chronicle links must reach their real destinations.
- Same-page navigation uses native anchors and smooth scrolling. Reduced-motion preferences must disable smooth movement and long transitions.
- The header is intentionally not sticky. Do not add a sticky header unless a tested navigation problem justifies it.
- Archive-to-Matchday deep links must wait for the destination view and asynchronous live content before scrolling.
- Manager comparison must label unavailable or partial squad coverage.
- WebGL is progressive enhancement. Navigation, text, artwork, and live data must work without it.
- Keep the AP monogram and AFC 2026/27 engraving registered at supported widths.
- Do not state or imply official Premier League affiliation. Verify asset rights before production deployment.

## Development and verification

Use Node.js 22 and the committed npm lockfile.

```sh
npm ci
npm run build
npm run check
npm run test:e2e
```

- `npm run build` bundles the Crystal scene, validates static assets, and runs the design-token audit against maintained application sources.
- `npm run check` runs lint, syntax validation, the full build gate, and Vitest coverage.
- The token audit excludes the generated `public/scripts/crystal-scene.bundle.js` artifact; third-party bundled code is not treated as authored application source.
- Browser regression uses local Wrangler, deterministic FPL fixtures, and Chromium at 320, 390, 768, and 1440 pixels.
- Keep Linux and Darwin screenshots separate. Update snapshots only after reviewing the rendered change.
- Reject serious or critical axe violations. Automated checks do not establish complete WCAG conformance.
- For API changes, add contract, failure, timeout, malformed-data, cache, and budget tests.
- For documentation-only changes, lint Markdown and review links and diffs; do not claim unrelated tests.

## CI and deployment

- Canonical site: <https://the-abusement-park-361.pages.dev/>.
- `.github/workflows/ci.yml` validates pull requests and `main`.
- Expected checks are Lint, test, and coverage; Browser regression 1/2; Browser regression 2/2; and CodeQL where configured.
- Preserve separate push concurrency and pull-request cancellation behavior.
- Run deployed smoke only against an immutable Cloudflare preview verified for the exact commit: `SMOKE_BASE_URL=<verified-url> npm run test:smoke`.
- A mutable branch alias, git SHA, or stale repository variable is not deployment identity.
- Production deployment requires maintainer approval. Run `npm run deploy` from the repository root. Never pass `.` as the deployment directory.
- Verify source, CI, and deployment independently.

## External guidance

Optional design or engineering skills do not override this file, the user's authorized scope, repository security, data integrity, accessibility, or verification requirements. Keep machine-specific tools and plugin configuration outside version control.
