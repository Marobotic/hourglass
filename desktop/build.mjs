// Same file-based, vanilla-module bundle as Metro 69bed73.
import { cpSync, mkdirSync, rmSync, readFileSync } from 'node:fs';
import { build } from 'esbuild';
rmSync('dist', { recursive: true, force: true });
mkdirSync('dist', { recursive: true });
for (const file of ['index.html', 'css', 'fonts', 'assets']) cpSync(`ui/${file}`, `dist/${file}`, { recursive: true });
await build({ entryPoints: ['ui/app.js'], outfile: 'dist/app.js', bundle: true, format: 'esm', target: 'es2022',
  define: { 'globalThis.HOURGLASS_VERSION': JSON.stringify(JSON.parse(readFileSync('package.json')).version) } });
