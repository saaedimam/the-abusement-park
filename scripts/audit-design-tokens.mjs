import { readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { JSDOM } from 'jsdom';

const root = process.cwd();
const scanRoots = ['public/styles', 'public/scripts'];
const generatedFiles = new Set(['public/scripts/crystal-scene.bundle.js']);
const inlineHtml = 'public/index.html';
const extensions = new Set(['.css', '.js']);
const tokenFile = 'public/styles/app.css';
const primitiveNames = new Set([
  '--ink', '--ink-raised', '--paper', '--white', '--brand', '--brand-soft',
  '--brass', '--slate', '--hairline', '--hairline-dark',
]);
const requiredTokens = [
  '--surface-archive', '--surface-archive-raised', '--surface-matchday', '--surface-matchday-raised',
  '--border-subtle-light', '--border-subtle-dark',
  '--text-primary-light', '--text-secondary-light', '--text-primary-dark', '--text-secondary-dark',
  '--brand-on-light', '--brand-on-ink', '--brass-text', '--live-on-ink', '--live-on-light',
  '--success-on-ink', '--success-on-light', '--danger-on-ink', '--danger-on-light',
  '--border-control-light', '--border-control-dark', '--focus-ring-light', '--focus-ring-dark',
];
const colorProperties = /^(color|background|background-color|background-image|border(?:-[a-z-]+)?|outline(?:-[a-z-]+)?|box-shadow|text-shadow|fill|stroke|caret-color)$/i;
const colorLiteral = /#[\da-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|device-cmyk)\s*\(/i;
// CSS Color 4 named colors, excluding the separate transparent and currentColor keywords.
const namedColors = new Set(`aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood
cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray
darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen
darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue
firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew
hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan
lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray
lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid
mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream
mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen
paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown
royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow
springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen`.split(/\s+/));
const violations = [];
const definedTokens = new Set();
const aliasReferences = [];
let filesScanned = 0;
let declarationsInspected = 0;
let primitiveReferences = 0;
let rawLiterals = 0;
let aliasesFound = 0;
let undersizedText = 0;

function walk(path) {
  for (const entry of readdirSync(path)) {
    const full = join(path, entry);
    const info = statSync(full);
    if (info.isDirectory()) walk(full);
    else {
      const rel = relative(root, full).replaceAll('\\', '/');
      if (extensions.has(extname(full)) && !generatedFiles.has(rel)) inspect(full);
    }
  }
}

const componentReferences = [];
const tokenValues = new Map();
const fontChecks = [];

function lineAt(source, offset) {
  return source.slice(0, offset).split(/\r?\n/).length;
}

function references(value) {
  return [...value.matchAll(/\bvar\(\s*(--[\w-]+)/gi)].map(match => match[1]);
}

// Split declarations and CSS functions without splitting quoted values or nested functions.
function splitCss(value, delimiter) {
  const parts = [];
  let start = 0;
  let depth = 0;
  let quote = '';
  for (let i = 0; i < value.length; i++) {
    const char = value[i];
    if (char === '\\') { i++; continue; }
    if (quote) {
      if (char === quote) quote = '';
    } else if (char === '"' || char === "'") quote = char;
    else if (char === '(') depth++;
    else if (char === ')') depth--;
    else if (depth === 0 && delimiter.test(char)) {
      parts.push(value.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(value.slice(start));
  return parts.map(part => part.trim()).filter(Boolean);
}

// Consume each quoted string or URL once, with no backtracking.
function stripNonColorContent(value) {
  const parts = [];
  let i = 0;
  while (i < value.length) {
    const isUrl = value.slice(i, i + 4).toLowerCase() === 'url('
      && (i === 0 || !/[\w-]/.test(value[i - 1]));
    if (isUrl || value[i] === '"' || value[i] === "'") {
      let quote = isUrl ? '' : value[i];
      i += isUrl ? 4 : 1;
      while (i < value.length) {
        const char = value[i++];
        if (char === '\\') { i++; continue; }
        if (quote) {
          if (char === quote) {
            quote = '';
            if (!isUrl) break;
          }
        } else if (char === '"' || char === "'") quote = char;
        else if (char === ')') break;
      }
      parts.push(' ');
    } else {
      parts.push(value[i++]);
    }
  }
  return parts.join('').replace(/--[\w-]+/g, '');
}

function inspectDeclaration(rel, line, selector, property, value, isTokenDefinition = false) {
  if (!property || !value) return;
  declarationsInspected += 1;
  if (property.startsWith('--')) {
    if (!isTokenDefinition) {
      violations.push(`${rel}:${line} ${selector}: component custom property ${property} is not permitted outside the token layer`);
      return;
    }
    definedTokens.add(property);
    tokenValues.set(property, [...(tokenValues.get(property) ?? []), value]);
    const targets = references(value);
    if (targets.length) aliasesFound += 1;
    for (const target of targets) aliasReferences.push({ source: property, target, rel, line });
    return;
  }
  if (property === 'font-size' || property === 'font') {
    fontChecks.push({ rel, line, selector, property, value });
  }
  if (!colorProperties.test(property) || isTokenDefinition) return;
  for (const token of new Set(references(value))) {
    if (primitiveNames.has(token)) {
      primitiveReferences += 1;
      violations.push(`${rel}:${line} ${selector}: component consumes primitive ${token}`);
    } else componentReferences.push({ token, rel, line, selector });
  }

  // URL data, quoted text and custom property names aren't literal CSS colors.
  const colorValue = stripNonColorContent(value);
  const literal = colorValue.match(colorLiteral)?.[0]
    || colorValue.match(/(?<![\w-])[a-z]+(?![\w-])/gi)?.find(name => namedColors.has(name.toLowerCase()));
  if (literal) {
    rawLiterals += 1;
    violations.push(`${rel}:${line} ${selector}: raw color literal in ${property}: ${literal}`);
  }
}

function inspectDeclarations(rel, line, selector, source, isTokenDefinition = false) {
  for (const declaration of splitCss(source, /;/)) {
    const colon = declaration.indexOf(':');
    if (colon < 1) continue;
    const property = declaration.slice(0, colon).trim();
    inspectDeclaration(rel, line, selector, property.startsWith('--') ? property : property.toLowerCase(), declaration.slice(colon + 1).trim(), isTokenDefinition);
  }
}

function inspectCss(rel, source, lineOffset = 0) {
  const withoutComments = source.replace(/\/\*[\s\S]*?\*\//g, comment => comment.replace(/[^\r\n]/g, ' '));
  for (const rule of withoutComments.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = rule[1].trim();
    const line = lineOffset + lineAt(withoutComments, rule.index + rule[1].search(/\S|$/));
    inspectDeclarations(rel, line, selector, rule[2], rel === tokenFile && selector === ':root');
  }
}

function inspectJs(rel, source) {
  const assignment = /\.style\.(\w+)\s*=\s*([^;\n]+)/g;
  for (const match of source.matchAll(assignment)) {
    const property = match[1].replace(/[A-Z]/g, char => '-' + char.toLowerCase());
    if (!colorProperties.test(property) && property !== 'font-size' && property !== 'font') continue;
    const value = match[2].trim().replace(/^(['"`])([\s\S]*)\1$/, '$2');
    inspectDeclaration(rel, lineAt(source, match.index), 'inline style assignment', property, value);
  }
  const cssText = /\.style\.cssText\s*=\s*(['"`])([\s\S]*?)\1/g;
  for (const match of source.matchAll(cssText)) {
    inspectDeclarations(rel, lineAt(source, match.index), 'inline cssText', match[2]);
  }
}

function inspectHtml(rel, source) {
  // Location-aware parsing; JSDOM does not execute or fetch document resources by default.
  const dom = new JSDOM(source, { includeNodeLocations: true });
  function inspectNodes(root) {
    for (const el of root.querySelectorAll('[style], style, template')) {
      const loc = dom.nodeLocation(el);
      if (el.hasAttribute('style')) {
        inspectDeclarations(rel, loc?.attrs?.style?.startLine ?? 1, `inline ${el.localName}`, el.getAttribute('style'));
      }
      if (el.localName === 'style') inspectCss(rel, el.textContent, (loc?.startTag?.endLine ?? 1) - 1);
      if (el.localName === 'template') inspectNodes(el.content);
    }
  }
  inspectNodes(dom.window.document);
  dom.window.close();
}

function fontSize(property, value) {
  const clean = value.replace(/\s*!important\s*$/i, '').trim();
  if (property === 'font-size' || /^(?:inherit|initial|unset)$/i.test(clean)) return clean;
  return splitCss(clean, /[\s/]/).find(part => !/^(?:normal|italic|oblique|small-caps|bold|bolder|lighter|[1-9]\d{0,2}|1000)$/i.test(part));
}

const absoluteUnits = { px: 1, pt: 4 / 3, pc: 16, in: 96, cm: 96 / 2.54, mm: 96 / 25.4, q: 96 / 101.6 };
const browserInitialSize = 16;
const minimumTextSize = 12;
function minimumFontSize(value, rootSize, parentSize, seen = new Set()) {
  if (!value) return null;
  const word = value.trim().toLowerCase();
  if (word === 'inherit' || word === 'unset') return parentSize;
  if (word === 'initial' || word === 'medium') return browserInitialSize;
  if (word === '0') return 0;
  const dimension = /^(-?(?:\d*\.\d+|\d+))([a-z]+|%)$/.exec(word);
  if (dimension) {
    const amount = Number(dimension[1]);
    const unit = dimension[2];
    if (amount < 0) return null;
    if (Object.hasOwn(absoluteUnits, unit)) return amount * absoluteUnits[unit];
    if (unit === 'rem') return rootSize === null ? null : amount * rootSize;
    if (unit === 'em' || unit === '%') return parentSize === null ? null : amount * parentSize / (unit === '%' ? 100 : 1);
    // Viewport lengths have no positive floor unless constrained by a CSS math function.
    if (/^(?:[sld]?v(?:w|h|i|b|min|max))$/.test(unit)) return 0;
    return null;
  }
  const fn = /^(clamp|min|max|var)\(([\s\S]*)\)$/i.exec(value.trim());
  if (!fn) return null;
  const name = fn[1].toLowerCase();
  const args = splitCss(fn[2], /,/);
  if (name === 'var') {
    const [token, fallback] = args;
    if (!token || seen.has(token) || args.length > 2) return null;
    const possible = [...(tokenValues.get(token) ?? []), ...(fallback ? [fallback] : [])];
    const sizes = possible.map(next => minimumFontSize(next, rootSize, parentSize, new Set([...seen, token])));
    return sizes.length && sizes.every(size => size !== null) ? Math.min(...sizes) : null;
  }
  const sizes = args.map(arg => minimumFontSize(arg, rootSize, parentSize, seen));
  if (name === 'clamp' && sizes.length === 3 && sizes[0] !== null) {
    return Math.max(sizes[0], Math.min(sizes[1] ?? 0, sizes[2] ?? 0));
  }
  if (!sizes.length || name === 'clamp') return null;
  if (name === 'max') {
    const known = sizes.filter(size => size !== null);
    return known.length ? Math.max(...known) : null;
  }
  return sizes.every(size => size !== null) ? Math.min(...sizes) : null;
}

function rootSelector(selector) {
  return selector === 'inline html' || splitCss(selector, /,/).some(part => {
    const subject = splitCss(part, /[\s>+~]/).at(-1);
    return /^html(?:[:.#\[]|$)/i.test(subject) || /^:root(?:[:.#\[]|$)/i.test(subject);
  });
}

function verifyFontChecks() {
  const rootCandidates = fontChecks.filter(check => rootSelector(check.selector)).map(check =>
    minimumFontSize(fontSize(check.property, check.value), browserInitialSize, browserInitialSize));
  const rootSize = rootCandidates.includes(null) ? null : Math.min(browserInitialSize, ...rootCandidates);
  for (const { rel, line, selector, property, value } of fontChecks) {
    const isRoot = rootSelector(selector);
    // Any other parent must itself meet the invariant, even if its exact selector is unknown.
    const parentSize = isRoot ? browserInitialSize
      : selector === 'body' || selector === 'inline body' ? rootSize : minimumTextSize;
    const size = minimumFontSize(fontSize(property, value), isRoot ? browserInitialSize : rootSize, parentSize);
    if (size === null || size < minimumTextSize) {
      undersizedText += 1;
      const reason = size === null ? 'minimum cannot be established' : `minimum ${size}px is below 12px`;
      violations.push(`${rel}:${line} ${selector}: ${property}: ${value} (${reason})`);
    }
  }
}

function inspect(path) {
  filesScanned += 1;
  const source = readFileSync(path, 'utf8');
  const rel = relative(root, path);
  if (extname(path) === '.css') inspectCss(rel, source);
  else if (extname(path) === '.html') inspectHtml(rel, source);
  else inspectJs(rel, source.replace(/\/\*[\s\S]*?\*\//g, comment => comment.replace(/[^\r\n]/g, ' ')));
}

for (const path of scanRoots) walk(join(root, path));
inspect(join(root, inlineHtml));
verifyFontChecks();
for (const { token, rel, line, selector } of componentReferences) {
  if (!definedTokens.has(token)) violations.push(`${rel}:${line} ${selector}: component color token ${token} is not defined in the token layer`);
}
for (const token of requiredTokens) {
  if (!definedTokens.has(token)) violations.push(`${tokenFile}: missing required semantic token ${token}`);
}
for (const alias of aliasReferences) {
  if (!definedTokens.has(alias.target)) violations.push(`${alias.rel}:${alias.line} ${alias.source}: alias target ${alias.target} is not defined in the token layer`);
}
const report = {
  filesScanned, declarationsInspected, primitiveReferences, rawLiterals,
  aliasesFound, undersizedText, requiredTokens: requiredTokens.length,
  definedTokens: definedTokens.size, approvedExceptions: 0, violations: violations.length,
};
console.log(JSON.stringify(report, null, 2));
if (violations.length) {
  console.error(violations.join('\n'));
  process.exitCode = 1;
}
