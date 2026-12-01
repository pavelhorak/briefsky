import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { VitePWA } from 'vite-plugin-pwa';

import * as child_process from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { createRequire } from 'module';
import { getIcons } from '@iconify/utils';

const require = createRequire(import.meta.url);

/* Get commit id */
let commitId: string;
try {
  commitId = child_process.execSync('git rev-parse --short HEAD 2>/dev/null').toString();
} catch {
  commitId = 'unknown';
}

/* Unique per build. Deliberately NOT the commit id: briefsky is often deployed with
   uncommitted changes, so the commit would stay identical across two deploys and the
   auto-updater would never notice the second one. */
const buildId = `${process.env.npm_package_version ?? '0'}-${Date.now().toString(36)}`;

/* Emits version.json alongside the bundle. The running app fetches this with
   `cache: 'no-store'` to discover new deploys — see src/AutoUpdate.ts. It must stay OUT
   of the Workbox precache, or the service worker would answer from cache and the check
   could never see a new build. Vite PWA's default globPatterns cover
   js/css/html/ico/png/svg only, so .json is already excluded; globIgnores below makes
   that explicit so a future glob change can't silently break the updater. */
function emitVersionFile() {
  return {
    name: 'briefsky-version-file',
    generateBundle() {
      this.emitFile({
        type: 'asset' as const,
        fileName: 'version.json',
        source: JSON.stringify({ buildId, version: process.env.npm_package_version, commit: commitId.trim() }),
      });
    },
  };
}

/* Bundles the icons the app uses, so nothing is fetched from api.iconify.design at runtime:
   the panel renders complete with the internet down, and a cold load contacts no third party.

   Icon names are found by scanning src/ for 'prefix:name' string literals, then subset out
   of the matching @iconify-json/<prefix> package. An icon whose name is assembled at runtime
   (not a literal) would be missed and silently fall back to the online API — keep names literal.
   The scan runs when the module is first loaded, so in dev a newly added icon is fetched
   online until the dev server restarts. */
const ICONS_ID = 'virtual:briefsky-icons';
function bundleIcons() {
  const walk = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const p = path.join(dir, e.name);
      return e.isDirectory() ? walk(p) : /\.(svelte|ts)$/.test(e.name) ? [p] : [];
    });
  return {
    name: 'briefsky-bundle-icons',
    resolveId(id: string) {
      return id === ICONS_ID ? '\0' + ICONS_ID : undefined;
    },
    load(id: string) {
      if (id !== '\0' + ICONS_ID) return undefined;
      const wanted = new Map<string, Set<string>>();
      for (const file of walk(path.resolve(__dirname, 'src'))) {
        for (const m of fs.readFileSync(file, 'utf8').matchAll(/['"`]([a-z0-9]+(?:-[a-z0-9]+)*):([a-z0-9]+(?:-[a-z0-9]+)*)['"`]/g)) {
          if (!wanted.has(m[1])) wanted.set(m[1], new Set());
          wanted.get(m[1])!.add(m[2]);
        }
      }
      const collections = [];
      for (const [prefix, names] of wanted) {
        let data;
        try {
          data = require(`@iconify-json/${prefix}/icons.json`);
        } catch {
          continue; /* not an icon set (e.g. 'sensor:foo') or its package is not installed */
        }
        const subset = getIcons(data, [...names]);
        if (subset) collections.push(subset);
      }
      return `export default ${JSON.stringify(collections)};`;
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig({
  base: '',
  define: {
    'window.__APP_VERSION__': JSON.stringify(process.env.npm_package_version),
    'window.__APP_COMMIT_ID__': JSON.stringify(commitId),
    'window.__APP_BUILD_ID__': JSON.stringify(buildId),
  },
  plugins: [
    svelte(),
    bundleIcons(),
    emitVersionFile(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'icon-192x192.png', 'icon-512x512.png'],
      workbox: {
        globIgnores: ['**/version.json'],
      },
      manifest: {
        name: 'Briefsky',
        short_name: 'Briefsky',
        description: 'A privacy-focused Home Automation Dashboard and Weather Station.',
        theme_color: '#f9fafb',
        background_color: '#f9fafb',
        display: 'fullscreen',
        orientation: 'any',
        start_url: 'index.html?storage=local',
        icons: [
          {
            src: 'icon-192x192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'icon-512x512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: 'icon-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      },
    }),
  ],
});
