// 오프라인 캐시 + 하루 한 번 알림 (Android 크롬 홈 화면 앱: periodic sync)
const VER = 'dini-v1';
const SHELL = [
  './', 'index.html', 'app.js', 'logic.js', 'manifest.webmanifest',
  'data/content.json', 'data/letters.json',
  'img/cards/card_back.jpg', 'img/cards/safety.jpg', 'img/cards/polsal_fetish_icon.jpg',
  'img/roro/front.jpg', 'img/roro/face1.jpg', 'img/roro/face2.jpg', 'img/roro/face3.jpg', 'img/roro/face4.jpg', 'img/roro/face5.jpg',
  'img/icon192.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VER).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VER && k !== 'dini-state').map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

// 앱 파일·데이터는 새것 먼저(오프라인이면 캐시), 그림·글꼴은 캐시 먼저
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const isAsset = /\.(jpg|png|mp3|woff2?)$/.test(url.pathname) || url.host.includes('fonts.g');
  if (isAsset) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok || res.type === 'opaque') { const cp = res.clone(); caches.open(VER).then((c) => c.put(req, cp)); }
      return res;
    })));
  } else if (url.origin === location.origin) {
    e.respondWith(fetch(req).then((res) => {
      if (res.ok) { const cp = res.clone(); caches.open(VER).then((c) => c.put(req, cp)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true })));
  }
});

// ---------- 알림 ----------
const appDay = (now) => new Date(now + 4 * 3600000).toISOString().slice(0, 10); // KST-5h
async function maybeNotify() {
  const c = await caches.open('dini-state');
  const r = await c.match('state.json');
  if (!r) return;
  const st = await r.json();
  if (!st.enabled) return;
  const now = Date.now() + (st.offset || 0);
  const day = appDay(now);
  const k = new Date(now + 9 * 3600000);
  const mins = k.getUTCHours() * 60 + k.getUTCMinutes();
  const [h, m] = st.time.split(':').map(Number);
  if (mins < h * 60 + m || st.drawnDay === day || st.notifDay === day) return;
  let i;
  do { i = Math.floor(Math.random() * st.messages.length); } while (st.messages.length > 1 && i === st.lastMsg);
  st.notifDay = day; st.lastMsg = i;
  await c.put('state.json', new Response(JSON.stringify(st)));
  await self.registration.showNotification('디니를 위한 로테리아', { body: st.messages[i], icon: 'img/icon192.png', tag: 'dini-daily' });
}
self.addEventListener('periodicsync', (e) => { if (e.tag === 'dini-daily') e.waitUntil(maybeNotify()); });
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((ws) => (ws[0] ? ws[0].focus() : self.clients.openWindow('./'))));
});
