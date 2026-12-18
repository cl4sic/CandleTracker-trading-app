import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const desktopDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(desktopDir, '..');
const outDir = path.join(desktopDir, 'dist');

const frontendDistSrc = path.join(repoRoot, 'frontend', 'dist');
if (!fs.existsSync(path.join(frontendDistSrc, 'index.html'))) {
  throw new Error(
    `Frontend build output not found at ${frontendDistSrc}. Run "pnpm --filter @candletracker/frontend build" first.`
  );
}

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

// Bundle Electron main + embedded Fastify backend + @candletracker/shared into a single CJS entrypoint.
// Using bundle + external['electron', 'node:*'] avoids pnpm workspace symlink issues in electron-builder.
await build({
  entryPoints: [path.join(desktopDir, 'src', 'main.ts')],
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  outfile: path.join(outDir, 'main.cjs'),
  sourcemap: false,
  minify: false,
  define: {
    'import.meta.url': 'undefined',
  },
  external: [
    'electron',
    'node:*',
    'bufferutil',
    'utf-8-validate',
  ],
});

// Bundle minimal sandboxed preload bridge for native menu -> renderer IPC
await build({
  entryPoints: [path.join(desktopDir, 'src', 'preload.ts')],
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  outfile: path.join(outDir, 'preload.cjs'),
  sourcemap: false,
  minify: false,
  external: ['electron'],
});

// Copy built frontend static assets (never touches personal/ gitignored dir)
fs.cpSync(frontendDistSrc, path.join(outDir, 'frontend'), { recursive: true });

// Copy window icon inside packaged dist
const iconSrc = path.join(desktopDir, 'resources', 'icon.png');
if (fs.existsSync(iconSrc)) {
  fs.copyFileSync(iconSrc, path.join(outDir, 'icon.png'));
}

console.log(`Prepared CandleTracker desktop bundle at ${outDir}`);
