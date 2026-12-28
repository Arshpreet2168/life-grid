import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// Precache only the app shell. Auth, database and AI responses never enter Cache Storage.
function offlineShell(): Plugin {
  return {
    name: 'jade-offline-shell',
    apply: 'build',
    generateBundle(_options, bundle) {
      const files = ['/', '/index.html', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png',
        ...Object.keys(bundle).filter(f => /\.(js|css|woff2?|png|svg)$/.test(f)).map(f => '/' + f)]
      const signature = files.join('|')
      let hash = 2166136261
      for (const ch of signature) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619)
      const cache = 'jade-shell-' + (hash >>> 0).toString(16)
      const source = `
const CACHE = ${JSON.stringify(cache)};
const FILES = ${JSON.stringify([...new Set(files)])};
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('jade-shell-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).catch(() => caches.match('/index.html')));
    return;
  }
  if (FILES.includes(url.pathname)) event.respondWith(caches.open(CACHE).then(async cache => (await cache.match(url.pathname)) || fetch(event.request)));
});
`
      this.emitFile({ type: 'asset', fileName: 'sw.js', source })
    }
  }
}
export default defineConfig({
  plugins: [react(), offlineShell()],
  build: { rollupOptions: { output: { manualChunks(id) {
    if (id.includes('node_modules/@supabase/')) return 'supabase'
    if (id.includes('node_modules/react') || id.includes('node_modules/scheduler')) return 'react'
  } } } }
})
