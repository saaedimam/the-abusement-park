# The Abusement Park

The Abusement Park is a private Fantasy Premier League community founded in 2008. This repository contains its live matchday dashboard, manager comparison tools, historical archive, and Crystal Matchday visual experience.

[Open the live site](https://the-abusement-park-361.pages.dev/) · [Open the Crystal Matchday design](https://www.figma.com/design/FXLOUKZUsfga9i4S9kYaXQ/Crystal-Matchday-%E2%80%94-reference-fidelity?node-id=9-2)

## What is included

- **Crystal Matchday home:** quiet-luxury editorial hero, responsive local artwork, current gameweek context, and league shortcuts.
- **Live league:** standings, rank movement, chips, captain and vice-captain, players still to play, transfer hits, ownership, and squad details.
- **Manager comparison:** side-by-side squad and season decisions, with explicit partial-data states when a manager squad is unavailable.
- **League insights:** mini-league captaincy and ownership drawn from loaded squads.
- **Archive and chronicle:** champions, podiums, cumulative titles, droughts, awards, season records, and authentic screenshots where available.
- **Responsive experience:** desktop navigation, compact mobile navigation, reduced-motion support, and layouts tested at 320, 390, 768, and 1440 pixels.

## Navigation and scroll behavior

The interface uses native document navigation.

- Home returns to the Matchday view.
- League moves to the live standings.
- Compare moves to the manager comparison panel.
- Archive switches to the historical view.
- Chronicle opens the archive and moves to the league-history section.
- Same-page links use smooth scrolling. Users who prefer reduced motion receive immediate scrolling and shortened transitions.
- Deep links that switch views wait for the destination view before scrolling. This keeps Archive-to-Compare and similar links reliable after live data loads.
- The header is intentionally not sticky. Dense standings get the full viewport once the hero has passed.

The Figma prototype mirrors the main navigation. Its Refresh control is a visual design control; it does not fetch live squad data. The coded site uses the existing FPL data flow and page refresh behavior.

## Architecture

The application uses static HTML, CSS, and native JavaScript modules. Cloudflare Pages serves `public/` and bundles the Pages Functions under `functions/`.

| Area | Source |
| --- | --- |
| Page structure | `public/index.html` |
| Crystal Matchday styles | `public/styles/crystal.css`, `public/styles/crystal-reference.css` |
| Crystal navigation and live hero context | `public/scripts/crystal-nav.js`, `public/scripts/crystal-reference.js` |
| Progressive WebGL scene | `scripts/crystal-scene.js`, bundled to `public/scripts/crystal-scene.bundle.js` |
| Historical data and manager mapping | `public/scripts/data.js` |
| Historical calculations | `public/scripts/domain.js` |
| Live league rendering | `public/scripts/live.js` |
| View and dashboard integration | `public/scripts/app.js` |
| Live API | `functions/api/standings.js`, `functions/api/war-room/` |
| Design tokens and rules | `tokens.json`, `tailwind.theme.json`, `DESIGN.md` |

The static hero remains usable when WebGL is unavailable. The 3D scene is progressive enhancement, not a dependency for navigation or live data.

## Local development

Requirements:

- Node.js 22
- npm, using the committed `package-lock.json`

Install dependencies and the Playwright browser:

```sh
npm ci
npm run test:e2e:install
```

Start the local Cloudflare Pages application:

```sh
npm run dev
```

Open the local URL printed by Wrangler.

## Verification

Run the non-browser quality gates:

```sh
npm run check
```

Build the Crystal scene, validate the static application, and run the design-token audit:

```sh
npm run build
```

The audit scans maintained CSS/JavaScript source and inline HTML. It excludes the generated `public/scripts/crystal-scene.bundle.js` bundle, which contains vendored Three.js internals.

Run browser regression tests:

```sh
npm run test:e2e
```

The browser suite uses deterministic FPL fixtures. CI must not call the live FPL API or depend on changing rankings, deadlines, points, or manager counts.

To test a deployed preview, use the immutable Cloudflare deployment URL for the exact commit:

```sh
SMOKE_BASE_URL=https://your-immutable-preview.example npm run test:smoke
```

Do not use a mutable branch alias as deployment identity. A skipped deployed smoke test is not a passing production check.

## Live data

The browser loads standings first. Ownership and manager comparison are optional enrichment, so one unavailable squad does not block the league table. Missing or provisional values are not presented as confirmed zeroes.

| Endpoint | Purpose and cache |
| --- | --- |
| `GET /api/standings` | League `113546` standings and freshness metadata; successful results cache for two minutes. |
| `GET /api/war-room/event?event=<id>` | Event performance and fixtures; separate one-minute cache. |
| `GET /api/war-room/manager/<entry>?event=<id>` | One manager's picks, projection, chip, captain, and hit cost; separate two-minute cache. Degraded responses are not cached. |

Optional Pages Function settings:

- `FPL_API_ORIGIN`: trusted upstream HTTP(S) origin; defaults to `https://fantasy.premierleague.com`.
- `FPL_UPSTREAM_TIMEOUT_MS`: request timeout from 1 to 30000 milliseconds; defaults to 8000.
- `FPL_SUBREQUEST_BUDGET`: per-request subrequest limit from 3 to 50; defaults to 50.
- `SMOKE_BASE_URL`: immutable preview URL used by the deployed smoke test.

The browser calls FPL through the Pages Functions, not a public CORS proxy. Fresh, stale, degraded, loading, partial, and unavailable states are labeled explicitly.

## Updating league history

Edit the reviewed archive and manager configuration in `public/scripts/data.js`.

| Field | Purpose |
| --- | --- |
| `LEAGUE_ID` | FPL mini-league ID used by the external league link. |
| `seasons[]` | Season records: `{ year, winner, runnerUp?, img }`. |
| `MANAGERS_EXTRA` | Managers who have never won and are not already season winners. |
| `managers` | Built from winners and `MANAGERS_EXTRA`; optional avatars can be assigned here. |

Save authentic archive screenshots under `public/images/` at the path declared by the season record. Missing files use the unavailable state described in [the archive image register](docs/missing-archive-images.md); do not add placeholder results.

## Documentation

- [Agent and repository guidance](AGENTS.md)
- [Design system](DESIGN.md)
- [Crystal Matchday QA](design-qa.md)
- [Architecture audit](docs/architecture-audit.md)
- [Feature inventory](docs/feature-inventory.md)
- [Design documentation index](docs/design/README.md)
- [Implementation acceptance](docs/design/implementation-acceptance.md)
- [Testing baseline](docs/testing-baseline.md)
- [Testing strategy](docs/testing-strategy.md)
- [Upgrade roadmap](docs/upgrade-roadmap.md)
- [Contributor credits](CONTRIBUTORS.md)

## CI and deployment

Pull requests and `main` run the CI workflow. The expected gates are:

- Lint, test, and coverage
- Browser regression 1/2
- Browser regression 2/2
- CodeQL analysis where configured

Production deployment requires maintainer approval:

```sh
npm run deploy
```

Wrangler reads `pages_build_output_dir` from `wrangler.jsonc`, uploads `public/`, and bundles the root `functions/` directory. Run deployment from the repository root. Do not pass `.` as the deployment directory.

GitHub Pages is a manual static-only fallback and cannot run the API Functions.

## Known limits

- FPL availability and rate limits affect live enrichment.
- The Content Security Policy is report-only.
- Automated accessibility checks and screenshot tests are regression evidence, not a complete WCAG audit.
- Third-party football marks and league branding require owner review before production use.
- A repository merge does not prove that Cloudflare has deployed the same commit.

## License

MIT. Third-party fonts retain their included license files. External football marks remain the property of their respective owners.
