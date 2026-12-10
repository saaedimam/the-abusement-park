import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
// Three.js 0.187.0 generates UUIDs with Math.random(). Use the browser's
// cryptographic RNG for UUIDs only; leave artistic randomness unchanged.
// Fail the build if the pinned upstream implementation changes.
const secureThreeUUID = {
  name: 'secure-three-uuid',
  setup(build) {
    let patched = false;
    build.onEnd(result => {
      if (!patched && result.errors.length === 0) return { errors: [{ text: 'Three.js UUID source was not patched.' }] };
    });
    build.onLoad({ filter: /(?:MathUtils|three\.core)\.js$/ }, ({ path }) => {
      if (!['/three/src/math/MathUtils.js', '/three/build/three.core.js'].some(suffix => path.replaceAll('\\', '/').endsWith(suffix))) return;
      const source = readFileSync(path, 'utf8');
      const original = [0, 1, 2, 3].map(i => `const d${i} = Math.random() * 0xffffffff | 0;`);
      const pattern = original.join('\n\t');
      if (source.split(pattern).length !== 2) throw new Error('Three.js UUID implementation changed; review secure RNG patch.');
      const replacement = 'const [d0, d1, d2, d3] = globalThis.crypto.getRandomValues(new Uint32Array(4));';
      patched = true;
      return { contents: source.replace(pattern, replacement), loader: 'js' };
    });
  },
};
const threeLicense = readFileSync(new URL('../node_modules/three/LICENSE', import.meta.url), 'utf8').trim();

await build({
  entryPoints: ['scripts/crystal-scene.js'],
  outfile: 'public/scripts/crystal-scene.bundle.js',
  bundle: true,
  plugins: [secureThreeUUID],
  minify: true,
  format: 'esm',
  platform: 'browser',
  target: ['chrome109', 'safari16.4', 'firefox115'],
  legalComments: 'inline',
  banner: { js: `/*! Three.js
${threeLicense}
*/` },
});
// Bundled Three.js shader chunks include trailing tabs/spaces. Normalize only
// insignificant whitespace so signed source diffs pass Git whitespace checks.
const target = 'public/scripts/crystal-scene.bundle.js';
const bundled = readFileSync(target, 'utf8');
writeFileSync(target, bundled.replace(/[ \t]+$/gm, '').replace(/^ +\t/gm, '\t'));
console.log('Crystal Matchday scene bundled for local serving.');
