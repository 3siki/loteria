// 오프라인 캐시 + 하루 한 번 알림 (Android 크롬 홈 화면 앱: periodic sync)
const VER = 'dini-v13'; // 앱 파일이나 그림을 바꾸면 숫자를 올린다 (옛 캐시는 새 버전이 켜질 때 지워짐)
const CARDS = [
  'img/cards/abuela.jpg', 'img/cards/almeja.jpg', 'img/cards/amigo.jpg', 'img/cards/bandolon.jpg',
  'img/cards/birthday.jpg', 'img/cards/borracho.jpg', 'img/cards/calamar.jpg', 'img/cards/camaron.jpg',
  'img/cards/cantarito.jpg', 'img/cards/card_back.jpg', 'img/cards/chimaek.jpg', 'img/cards/churro.jpg',
  'img/cards/corazon.jpg', 'img/cards/elote.jpg', 'img/cards/escalera.jpg', 'img/cards/estrella.jpg',
  'img/cards/gallo.jpg', 'img/cards/garza.jpg', 'img/cards/hamaca.jpg', 'img/cards/la_dini.jpg',
  'img/cards/luna.jpg', 'img/cards/maceta.jpg', 'img/cards/mesero.jpg', 'img/cards/michelada.jpg',
  'img/cards/navidad.jpg', 'img/cards/ostra.jpg', 'img/cards/paraguas.jpg', 'img/cards/polsal_fetish.jpg',
  'img/cards/polsal_fetish_icon.jpg', 'img/cards/pulpo.jpg', 'img/cards/resaca.jpg', 'img/cards/roro_sheet.jpg',
  'img/cards/safety.jpg', 'img/cards/salsa.jpg', 'img/cards/soju.jpg', 'img/cards/sol.jpg',
  'img/cards/taco_noche.jpg', 'img/cards/valiente.jpg',
];
async function cacheCards() {
  const c = await caches.open(VER);
  await Promise.all(CARDS.map(async (u) => {
    try {
      if (await c.match(u)) return;
      const res = await fetch(u);
      if (res.ok) await c.put(u, res);
    } catch {}
  }));
}
const SHELL = [
  './', 'index.html', 'app.js', 'logic.js', 'manifest.webmanifest',
  'data/content.json', 'data/letters.json',
  'img/cards/card_back.jpg', 'img/cards/safety.jpg', 'img/cards/polsal_fetish_icon.jpg',
  'img/roro/front.jpg', 'img/roro/face1.jpg', 'img/roro/face2.jpg', 'img/roro/face3.jpg', 'img/roro/face4.jpg', 'img/roro/face5.jpg',
  'img/roro/front.png', 'img/roro/face1.png', 'img/roro/face2.png', 'img/roro/face3.png', 'img/roro/face4.png', 'img/roro/face5.png',
  'img/icon192.png', 'img/icon512.png', 'img/icon512-maskable.png', 'img/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(VER);
    await c.addAll(SHELL);
    await self.skipWaiting();
    await cacheCards();
  })());
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VER && k !== 'dini-state').map((k) => caches.delete(k)))).then(() => self.clients.claim()).then(() => cacheCards()));
});
self.addEventListener('message', (e) => { if (e.data?.type === 'cache-cards') e.waitUntil(cacheCards()); });

// 앱 파일·데이터는 새것 먼저(오프라인이면 캐시).
// 그림·소리·글꼴은 캐시에 있는 걸 먼저 보여 주고, 뒤에서 새것을 받아 캐시를 갱신한다 (stale-while-revalidate)
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const isAsset = /\.(jpg|png|mp3|woff2?)$/.test(url.pathname) || url.host.includes('fonts.g');
  if (isAsset) {
    e.respondWith(caches.open(VER).then((c) => c.match(req).then((exact) => (exact || c.match(req, { ignoreSearch: true }))).then((hit) => {
      // 뒤에서 받을 때는 브라우저가 들고 있는 옛 파일 말고 서버에 새것인지 물어본다
      const net = fetch(req, hit ? { cache: 'no-cache' } : undefined).then((res) => {
        if ((res.ok && res.status === 200) || res.type === 'opaque') c.put(req, res.clone()).catch(() => {});
        return res;
      }).catch(() => hit);
      if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
      return net;
    })));
  } else if (url.origin === location.origin) {
    // 브라우저가 들고 있는 옛 파일 대신 늘 서버에 새것인지 물어본다
    e.respondWith(fetch(req, { cache: 'no-cache' }).then((res) => {
      if (res.ok && res.status === 200) { const cp = res.clone(); caches.open(VER).then((c) => c.put(req, cp)); }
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
