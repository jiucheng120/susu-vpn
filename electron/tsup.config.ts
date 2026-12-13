import { defineConfig } from 'tsup';
import { resolve } from 'node:path';

export default defineConfig([
  {
    entry: { main: resolve(__dirname, 'main.ts') },
    outDir: resolve(__dirname, '.'),
    format: ['esm'],
    target: 'node18',
    clean: false,
    splitting: false,
    sourcemap: false,
    dts: false,
    shims: false,
    external: ['electron'],
    outExtension: () => ({ js: '.mjs' }),
  },
  {
    entry: { preload: resolve(__dirname, 'preload.ts') },
    outDir: resolve(__dirname, '.'),
    format: ['cjs'],
    target: 'node18',
    clean: false,
    splitting: false,
    sourcemap: false,
    dts: false,
    shims: false,
    external: ['electron'],
  },
]);
