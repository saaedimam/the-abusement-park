import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const audit = fileURLToPath(new URL('../../scripts/audit-design-tokens.mjs', import.meta.url));
const tokens = readFileSync(new URL('../../public/styles/app.css', import.meta.url), 'utf8');

function runAudit({ css = '', js = '', bundle = '', html = '' }) {
  const cwd = mkdtempSync(join(tmpdir(), 'chronicle-token-audit-'));
  try {
    for (const dir of ['public/styles', 'public/scripts']) mkdirSync(join(cwd, dir), { recursive: true });
    writeFileSync(join(cwd, 'public/styles/app.css'), tokens + '\n' + css);
    writeFileSync(join(cwd, 'public/scripts/test.js'), js);
    if (bundle) writeFileSync(join(cwd, 'public/scripts/crystal-scene.bundle.js'), bundle);
    writeFileSync(join(cwd, 'public/index.html'), html);
    try {
      return { status: 0, stdout: execFileSync(process.execPath, [audit], { cwd, encoding: 'utf8', stdio: 'pipe', timeout: 15000 }), stderr: '' };
    } catch (error) {
      return { status: error.status, stdout: error.stdout, stderr: error.stderr };
    }
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

describe('design token audit', () => {
  it('accepts semantic references, contextual sizes and color-independent URLs', () => {
    const result = runAudit({
      css: '.review {font-size:1rem;color:var(--text-primary-dark);background-image:url("/images/navy.jpg")} body {font-size:.8em}',
      js: 'node.style.color = "var(--text-primary-dark)"; node.style.cssText = "background:var(--surface-archive)";',
      html: '<span style="font-size: 100%; color:var(--text-primary-dark)"></span>',
    });
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });

  it('excludes the generated Crystal bundle while still auditing authored scripts', () => {
    const result = runAudit({
      js: 'node.style.color = "var(--text-primary-dark)";',
      bundle: 'node.style.color = "rebeccapurple";',
    });
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
  });

  it('handles quoted URL content in bounded time and still checks following colors', () => {
    const quoted = 'url("/images/navy.jpg?label=' + 'a'.repeat(20000) + '")';
    expect(runAudit({ css: '.x{background:' + quoted + ' var(--surface-archive)}' }).status).toBe(0);
    const invalid = runAudit({ css: '.x{background:' + quoted + ' red}' });
    expect(invalid.status).toBe(1);
    expect(invalid.stderr).toContain('raw color literal in background: red');
  });

  it('rejects primitives, unresolved fallback references and named colors from all inspected sources', () => {
    const result = runAudit({
      css: '.review{color:var(--text-typo, var(--brand));border-color:GrEy;outline-color:NAVY}',
      js: 'node.style.color = "var(--ink)"; node.style.cssText = "color:var(--white);background:var(--misspelled)";',
      html: '<span style="color:var(--paper);background-color:REBECCAPURPLE"></span><style>.x{fill:aliceblue}</style>',
    });
    expect(result.status).toBe(1);
    for (const failure of ['--text-typo', '--brand', '--ink', '--white', '--misspelled', '--paper', 'GrEy', 'NAVY', 'REBECCAPURPLE', 'aliceblue']) {
      expect(result.stderr).toContain(failure);
    }
    expect(result.stderr).toContain('public/index.html');
  });

  it('rejects too-small relative sizes and sizes with no provable minimum', () => {
    const result = runAudit({
      css: 'html {font-size:75%}.x{font-size:.75rem}.y{font:600 .75em/1.2 sans-serif}.z{font-size:var(--unresolved)}',
      js: 'node.style.fontSize = "8pt";',
      html: '<span style="font-size:10px"></span>',
    });
    expect(result.status).toBe(1);
    for (const failure of ['.75rem', '.75em', '--unresolved', '8pt', '10px']) expect(result.stderr).toContain(failure);
  });
});
