import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import project from './supabase/project.json';

export default defineConfig(({ command, mode }) => ({
  define: {
    __APP_VERSION__: JSON.stringify(process.env.npm_package_version || '2.1.0'),
  },
  plugins: [
    {
      name: 'valuto-content-security-policy',
      transformIndexHtml(html) {
        const env = loadEnv(mode, '.', 'VITE_');
        const origin = new URL(env.VITE_SUPABASE_URL?.trim() || project.url);
        if (origin.protocol !== 'https:' && origin.protocol !== 'http:') {
          throw new Error('VITE_SUPABASE_URL must be an HTTP or HTTPS URL.');
        }
        return html
          .replace('__VALUTO_SUPABASE_ORIGIN__', origin.origin)
          .replace('__VALUTO_DEV_SCRIPT__', command === 'serve' ? " 'unsafe-inline'" : '')
          .replace('__VALUTO_DEV_CONNECT__', command === 'serve' ? ' ws: wss:' : '');
      },
    },
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      devOptions: {
        enabled: true,
        type: 'module',
      },
      includeAssets: ['icon.svg', 'apple-touch-icon.png', 'icon.png', 'pwa-badge-96x96.png'],
      manifest: {
        id: '/',
        name: 'Valuto — Family & Personal Budget',
        short_name: 'Valuto',
        description:
          'Real-time family and personal expense tracker with cashflow, reminders, split bills, and spending analytics.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#FBF7F2',
        theme_color: '#FF6B00',
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        navigateFallbackDenylist: [/__/],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-cache',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'gstatic-fonts-cache',
              expiration: {
                maxEntries: 10,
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
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom'],
          'vendor-supabase': ['@supabase/supabase-js'],
          'vendor-recharts': ['recharts'],
          'vendor-icons': ['lucide-react'],
        },
      },
    },
  },
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 3000,
  },
}));
