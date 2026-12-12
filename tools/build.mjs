import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dev = process.argv.includes('--dev');
const outDir = path.join(root, 'dist');
mkdirSync(outDir, { recursive: true });

const common = {
  bundle: true,
  target: ['es2020'],
  logLevel: 'info',
  sourcemap: dev,
  legalComments: 'none',
  define: { 'process.env.NODE_ENV': JSON.stringify(dev ? 'development' : 'production') },
};

// browser bundle
await build({
  ...common,
  entryPoints: [path.join(root, 'src/main.ts')],
  outfile: path.join(outDir, 'game.js'),
  format: 'iife',
  minify: !dev,
});

// the simulation as an ES module, so the tests can import the same code the
// browser runs (no drift between "tested" and "shipped")
await build({
  ...common,
  entryPoints: [path.join(root, 'src/sim.ts')],
  outfile: path.join(outDir, 'sim.mjs'),
  format: 'esm',
  minify: false,
});

// stamp the build so a live page can prove which build it is
const stamp = {
  builtAt: new Date().toISOString(),
  version: JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).version,
};
writeFileSync(path.join(outDir, 'build.json'), JSON.stringify(stamp, null, 2));
console.log('built', stamp);
