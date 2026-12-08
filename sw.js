// GNSS位置記録 — オフライン用キャッシュ
// アプリを更新したら VERSION を上げる
const VERSION = 'gnss-rec-v1.1';
const TILE_CACHE = 'gnss-tiles-v1';           // 地図タイル（アプリ更新後も残す）
const TILE_HOST = 'cyberjapandata.gsi.go.jp'; // 国土地理院 地理院タイル
const TILE_MAX = 4000;
const FILES = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION && k !== TILE_CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// 地図タイルが増えすぎたら古いものから消す
async function trimTiles(cache) {
  if (Math.random() > 0.02) return;
  const keys = await cache.keys();
  if (keys.length > TILE_MAX) await Promise.all(keys.slice(0, keys.length - TILE_MAX + 500).map(k => cache.delete(k)));
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // 地図タイル: 一度表示・保存したものはキャッシュから返す
  if (url.hostname === TILE_HOST) {
    e.respondWith(
      caches.open(TILE_CACHE).then(async cache => {
        const hit = await cache.match(req.url);
        if (hit) return hit;
        const res = await fetch(req);
        if (res && res.ok) { cache.put(req.url, res.clone()); e.waitUntil(trimTiles(cache)); }
        return res;
      })
    );
    return;
  }

  if (url.origin !== location.origin) return;

  // アプリ本体: キャッシュ優先。オンラインのときは裏で最新版を取り込み、次回起動から反映する
  e.respondWith(
    caches.open(VERSION).then(async cache => {
      const hit = await cache.match(req, { ignoreSearch: true });
      const fresh = fetch(req).then(res => {
        if (res && res.ok) cache.put(req, res.clone());
        return res;
      }).catch(() => null);
      if (hit) { e.waitUntil(fresh); return hit; }
      const res = await fresh;
      return res || (req.mode === 'navigate' ? cache.match('./index.html') : Response.error());
    })
  );
});
