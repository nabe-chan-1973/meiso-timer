/* 瞑想 — オフライン用のサービスワーカー

   方針は stale-while-revalidate。
   キャッシュがあれば即座に返して起動を速くし、裏で新しい版を取りに行く。
   更新は次回の起動から反映される。

   チャイムの mp3 も最初に貯めておくので、オフラインでも鳴る。
   Google Fonts は取れたときに一緒に貯めておく。 */

const VERSION = "v8";   // index.html を更新したら、ここも上げると確実に配り直せる
const CACHE = "meiso-" + VERSION;

const ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./tingshaLong.mp3",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-192-maskable.png",
  "./icons/icon-512-maskable.png",
  "./icons/apple-touch-icon.png"
];

// ★ GitHub Pages は 10 分間ブラウザに覚えさせる（max-age=600）。
//   ふつうに取りに行くとその古い版が返り、新しい VERSION のキャッシュに
//   古い index.html が入ってしまう。自分のファイルは必ずサーバーに確かめる。
const fromServer = u => new Request(u, { cache: "no-cache" });

self.addEventListener("install", e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => c.addAll(ASSETS.map(fromServer)))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  const isFont = /(^|\.)fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (url.origin !== self.location.origin && !isFont) return;

  // manifest だけはネット優先。古いものを返すと、Android がアプリの
  // 名前や ID の変更に気づけず、インストールがおかしくなる
  if (url.origin === self.location.origin && url.pathname.endsWith(".webmanifest")) {
    e.respondWith(fetch(fromServer(req.url)).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true })));
    return;
  }

  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: url.origin === self.location.origin });

    const fresh = fetch(url.origin === self.location.origin ? fromServer(req.url) : req).then(res => {
      // opaque（Google Fonts）も status 0 で返るので ok では判定できない
      if (res && (res.ok || res.type === "opaque")) cache.put(req, res.clone());
      return res;
    }).catch(() => null);

    return hit || (await fresh) || new Response("offline", { status: 503 });
  })());
});
