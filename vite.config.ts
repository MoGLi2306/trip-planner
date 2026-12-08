import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// base './' so the build works from any GitHub Pages sub-path.
export default defineConfig({
  base: './',
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'מסלול — תכנון טיול',
        short_name: 'מסלול',
        description: 'תכנון טיול: יומן צבעוני, מפה ומסך היום. עובד גם בלי אינטרנט.',
        lang: 'he',
        dir: 'rtl',
        display: 'standalone',
        orientation: 'portrait',
        start_url: './',
        scope: './',
        theme_color: '#f4f5f2',
        background_color: '#f4f5f2',
        icons: [
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' },
        ],
      },
      workbox: {
        // App shell offline. Map tiles are cached at runtime so places you
        // already looked at stay visible without signal.
        globPatterns: ['**/*.{js,css,html,svg,woff2}'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        runtimeCaching: [
          {
            // OpenFreeMap (dark/light) + Esri (satellite): see src/map/basemaps.ts
            urlPattern: /^https:\/\/(tiles\.openfreemap\.org|server\.arcgisonline\.com)\//,
            handler: 'CacheFirst',
            options: {
              cacheName: 'map-tiles',
              expiration: { maxEntries: 3000, maxAgeSeconds: 60 * 60 * 24 * 60 },
            },
          },
        ],
      },
    }),
  ],
});
