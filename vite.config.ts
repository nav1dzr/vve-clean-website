/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { assertCompanyDisclosure } from './src/data/companyDisclosure';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const EOT_GALLERY_ID = 'virtual:eot-gallery';
const EOT_GALLERY_RESOLVED_ID = `\0${EOT_GALLERY_ID}`;
const EOT_GALLERY_DIR = fileURLToPath(new URL('./public/end_of_tenancy/gallery/', import.meta.url));
const EOT_PAIRS_DIR = fileURLToPath(new URL('./public/end_of_tenancy/before-after/', import.meta.url));
const PUBLIC_IMAGE_EXTENSION = /\.(avif|jpe?g|png|webp)$/i;

function galleryFiles() {
  const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
  return readdirSync(EOT_GALLERY_DIR, { withFileTypes: true })
    .filter(entry => entry.isFile() && PUBLIC_IMAGE_EXTENSION.test(entry.name))
    .map(entry => entry.name)
    .sort(collator.compare)
    .slice(0, 15);
}

function eotGalleryManifest() {
  return {
    name: 'vve-eot-gallery-manifest',
    resolveId(id: string) {
      return id === EOT_GALLERY_ID ? EOT_GALLERY_RESOLVED_ID : undefined;
    },
    load(id: string) {
      if (id !== EOT_GALLERY_RESOLVED_ID) return undefined;

      const images = galleryFiles().map(filename => `/end_of_tenancy/gallery/${encodeURIComponent(filename)}`);

      return `export default ${JSON.stringify(images)};`;
    },
  };
}

/** Only public Gallery cards use these smaller copies. Filenames are derived
 * from the original bytes and resize recipe in both builds, so prerender and
 * hydration agree. Only the browser build needs to write the WebP assets. */
function galleryThumbnails(): Plugin {
  const id = 'virtual:eot-thumbnails';
  let build = false;
  let emit = false;
  return {
    name: 'vve-gallery-thumbnails',
    configResolved(config) {
      build = config.command === 'build';
      emit = build && !config.build.ssr;
    },
    resolveId(source) { return source === id ? `\0${id}` : undefined; },
    async load(source) {
      if (source !== `\0${id}`) return;
      if (!build) return 'export default {};';
      const thumbnails: Record<string, string> = {};
      const pairs = readdirSync(EOT_PAIRS_DIR, { withFileTypes: true })
        .filter(entry => entry.isFile() && /_(before|after)\.jpg$/i.test(entry.name))
        .map(entry => entry.name);
      const sets = [
        { dir: EOT_GALLERY_DIR, folder: 'gallery', files: galleryFiles(), edge: 840 },
        { dir: EOT_PAIRS_DIR, folder: 'before-after', files: pairs, edge: 640 },
      ];
      const sharp = emit ? (await import('sharp')).default : null;
      for (const { dir, folder, files, edge } of sets) {
        for (const filename of files) {
          if (!/\.jpg$/i.test(filename)) continue;
          const path = join(dir, filename);
          this.addWatchFile(path);
          const bytes = readFileSync(path);
          const url = `/end_of_tenancy/${folder}/${encodeURIComponent(filename)}`;
          const quality = 80;
          const key = createHash('sha256').update(`${url}:${edge}:${quality}`).update(bytes).digest('hex').slice(0, 16);
          const fileName = `assets/eot-thumb-${key}.webp`;
          if (sharp) {
            const preview = await sharp(bytes).rotate()
              .resize(edge, edge, { fit: 'inside', withoutEnlargement: true })
              .webp({ quality }).toBuffer();
            this.emitFile({ type: 'asset', fileName, source: preview });
          }
          thumbnails[url] = `/${fileName}`;
        }
      }
      return `export default ${JSON.stringify(thumbnails)};`;
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react(),
    eotGalleryManifest(),
    galleryThumbnails(),
    {
      name: 'vve-company-disclosure',
      apply: 'build',
      buildStart() {
        const { VERCEL, VERCEL_ENV, VERCEL_TARGET_ENV } = process.env;
        assertCompanyDisclosure({ VERCEL, VERCEL_ENV, VERCEL_TARGET_ENV });
        if ((VERCEL_ENV === 'production' || VERCEL_TARGET_ENV === 'production') && process.env.VITE_OFFERS_PREVIEW === 'draft') {
          throw new Error('Draft packages are for private review only.');
        }
      },
    },
  ],
  build: { manifest: true },
  optimizeDeps: {
    exclude: ['lucide-react'],
  },
  test: {
    environment: 'jsdom',
    // Vitest's 5s default is too tight for this suite. Several specs render a
    // whole page (ServiceLandingLayout + QuoteCalculator + galleries) and then
    // drive it with userEvent; on a loaded machine or a slow CI runner those
    // exceed 5s and fail as timeouts with no underlying defect — two
    // consecutive local runs produced 9 and then 11 spurious failures from
    // *different* files, while the same suite passed 1209/1209 at a higher
    // timeout. A genuinely hung test still fails, just 20s later.
    testTimeout: 20000,
    // Named vitestSetup.ts, NOT setupTests.ts — admin/ has its own
    // vite.config.ts with setupFiles: ['./src/setupTests.ts'], and giving
    // this file the identical relative path (src/setupTests.ts) causes
    // Vite's workspace-root resolution to load THIS file when running
    // admin's own `npm test` from within admin/, instead of admin's own
    // setup file — silently breaking every admin test. Confirmed by
    // reproducing and fixing during this change; keep the names distinct.
    setupFiles: ['./src/vitestSetup.ts'],
    globals: true,
    // admin/ is a fully separate app with its own vite.config.ts and test
    // suite (its own `npm test` inside admin/) — keep the two projects'
    // test runs independent rather than have the root config sweep into it.
    //
    // API route tests live under tests/api/, not api/ itself — Vercel treats
    // every non-underscore-prefixed file under api/ as a deployable Serverless
    // Function, so a co-located *.test.js file would be deployed (and error,
    // having no default-exported handler) rather than just being test-only.
    include: ['src/**/*.{test,spec}.{ts,tsx}', 'tests/**/*.{test,spec}.js', 'cloudflare/**/*.{test,spec}.js'],
  },
});
