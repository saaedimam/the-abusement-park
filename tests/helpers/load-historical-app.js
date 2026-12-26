import { readFileSync } from 'node:fs';
import vm from 'node:vm';

function stripLeadingImports(source) {
  let rest = source;
  while (rest.startsWith('import ')) {
    const end = rest.indexOf(';\n');
    if (end === -1) break;
    rest = rest.slice(end + 2);
  }
  return rest.startsWith('\n') ? rest.slice(1) : rest;
}

function loadModuleSource(relativePath) {
  return stripLeadingImports(readFileSync(new URL(`../../public/scripts/${relativePath}`, import.meta.url), 'utf8'))
    .replaceAll('export let ', 'let ')
    .replaceAll('export const ', 'const ')
    .replaceAll('export async function ', 'async function ')
    .replaceAll('export function ', 'function ');
}

const dataSource = loadModuleSource('data.js');
const domainSource = loadModuleSource('domain.js');
const leagueSource = loadModuleSource('league.js');
const motionPlayerSource = loadModuleSource('motion-player-card.js');
const liveSource = loadModuleSource('live.js');
const applicationScript = loadModuleSource('app.js');
const cut = applicationScript.indexOf('function init()');
const source = `${dataSource}\n${domainSource}\n${leagueSource}\n${motionPlayerSource}\n${liveSource}\n${applicationScript.slice(0, cut)}`.replace(
  /document\.addEventListener\('error',[\s\S]*?\n\}\);/,
  ''
);
const exportsSource = `${source}\n;globalThis.__app = { OWNER_ENTRY, seasons, MANAGERS_EXTRA, getFilteredSeasons, trailingStreak, longestEverStreak, seasonsSinceLastWin, seasonsForManager, comebackKing, buildStats, normalizeName, renderLiveStandings, renderLiveRow, loadLiveStandings, leagueOwnership, squadList };`;

export function loadHistoricalApp({ document = globalThis.document, fetch = globalThis.fetch } = {}) {
  const documentStub = document ?? {
    addEventListener() {},
    removeEventListener() {}
  };
  const sandbox = {
    document: documentStub,
    fetch,
    URL,
    URLSearchParams: globalThis.URLSearchParams,
    window: globalThis.window,
    Date,
    console,
    navigator: globalThis.navigator,
    setTimeout,
    clearTimeout,
    globalThis: null
  };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(exportsSource, sandbox, { filename: 'scripts/app.js' });
  return sandbox.__app;
}

export function extractHistoricalDataset() {
  return loadHistoricalApp({ document: undefined, fetch: undefined }).seasons;
}
