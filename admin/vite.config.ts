/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { websiteMediaManifest } from './plugins/websiteMediaManifest';
import { privateReviewGuard } from './plugins/privateReviewGuard';
import { mediaPreviewOrigin } from './plugins/mediaPreviewOrigin';
import { samplePhotoBuildEnabled } from './shared/samplePhotoPreview.js';

// https://vitejs.dev/config/
export default defineConfig(({ command }) => ({
  build: samplePhotoBuildEnabled(process.env)
    ? { rollupOptions: { input: ['index.html', 'photo-preview/index.html'] } }
    : undefined,
  define: {
    'import.meta.env.VITE_MEDIA_PREVIEW_WEBSITE_ORIGIN': JSON.stringify(mediaPreviewOrigin(
      process.env.VITE_MEDIA_PREVIEW_WEBSITE_ORIGIN,
      command === 'serve' || process.env.VERCEL_ENV === 'preview',
    )),
  },
  plugins: [privateReviewGuard(), react(), websiteMediaManifest()],
  server: {
    port: 5174,
  },
  preview: {
    port: 4174,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/setupTests.ts'],
    globals: true,
  },
}));
