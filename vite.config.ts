import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: 'auto',
      manifest: {
        name: 'Fappy Borbs',
        short_name: 'Fappy Borbs',
        description:
          'Chase County Computer Science Story Mode arcade game — help Nikequin the flying penguin rescue his friends from Black Shane!',
        theme_color: '#1b2838',
        background_color: '#1b2838',
        display: 'standalone',
        orientation: 'any',
        start_url: '/',
        scope: '/',
        icons: [
          {
            src: '/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,jpg,svg,ttf,mp3,ogg,webmanifest}'],
        dontCacheBustURLsMatching: /\/assets\/index-[a-zA-Z0-9_-]+\.(js|css)$/,
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [
          /^\/sw\.js$/,
          /^\/workbox-.*\.js$/,
          /^\/manifest\.webmanifest$/,
          /\.[a-z0-9]+$/i,
        ],
        runtimeCaching: [
          {
            urlPattern: /\/assets\/class\/.*\.mp4$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'class-archive-video-v1',
              rangeRequests: true,
              expiration: {
                maxEntries: 4,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
    }),
  ],
});
