// Aumente a versão quando publicar alterações para garantir atualização do PWA instalado
const CACHE_NAME = 'ot-app-cache-v62';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './script1.js',
  './limpar-dados.html',
  './js/servicosMOI.js',
  './js/documentoOT.js',
  './js/abaRelatorio.js',
  './js/syncMerge.js',
  './logo.png',
  './manifest.webmanifest'
];

// Scripts críticos: SEMPRE buscar da rede primeiro (evita sessão "perdida" por cache antigo)
const NETWORK_FIRST = [
  'script1.js',
  'config-tabelas.js',
  'servicos-custom.js',
  'servicosMOI.js',
  'syncFirebase.js',
  'index.html',
  'styles.css',
  'abaRelatorio.js'
];

function isNetworkFirst(url) {
  return NETWORK_FIRST.some(name => url.includes(name));
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    Promise.all([
      caches.keys().then((keys) =>
        Promise.all(keys.map((k) => (k !== CACHE_NAME ? caches.delete(k) : null)))
      ),
      self.clients.claim()
    ])
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  // Apenas GET deve ser tratado via cache
  if (req.method !== 'GET') return;

  // Scripts críticos: network-first (sempre pega versão nova, fallback pro cache se offline)
  if (isNetworkFirst(req.url) || req.mode === 'navigate') {
    event.respondWith(
      fetch(req, { cache: 'no-store' })
        .then((res) => {
          if (res && res.status === 200) {
            const resClone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, resClone));
          }
          return res;
        })
        .catch(() => caches.match(req))
    );
    return;
  }

  // Outros assets: cache-first (mais rápido para CSS, imagens, etc.)
  event.respondWith(
    caches.match(req).then((cached) => {
      const fetchPromise = fetch(req)
        .then((res) => {
          // Cache dinâmico (apenas respostas válidas)
          if (res && res.status === 200 && res.type === 'basic') {
            const resClone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, resClone));
          }
          return res;
        })
        .catch(() => cached);

      // Resposta imediata do cache se existir, senão aguarda rede
      return cached || fetchPromise;
    })
  );
});

// Permite forçar ativação imediata a partir da página
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
