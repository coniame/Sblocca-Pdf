import { copyFile, mkdir, rm } from 'node:fs/promises';
import { build } from 'esbuild';

const outdir = 'dist';
const production = process.argv.includes('--production');

await rm(outdir, { recursive: true, force: true });
await mkdir(outdir, { recursive: true });

const common = { bundle: true, sourcemap: !production, minify: production, logLevel: 'warning' };

await Promise.all([
  build({
    ...common,
    entryPoints: { main: 'src/main/main.ts', preload: 'src/main/preload.ts' },
    outdir,
    platform: 'node',
    format: 'cjs',
    target: 'node22',
    // qpdf e Tesseract caricano da disco i loro file .wasm e i worker: restano in node_modules, fuori dal bundle.
    external: ['electron', '@neslinesli93/qpdf-wasm', 'tesseract.js'],
  }),
  build({
    ...common,
    entryPoints: { app: 'src/renderer/app.ts' },
    outdir,
    platform: 'browser',
    format: 'iife',
    target: 'chrome140',
  }),
  build({
    ...common,
    entryPoints: { app: 'src/renderer/app.css' },
    outdir,
    loader: { '.woff2': 'file', '.woff': 'file' },
    assetNames: 'fonts/[name]-[hash]',
  }),
  copyFile('src/renderer/index.html', `${outdir}/index.html`),
]);
