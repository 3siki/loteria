// 디니를 위한 로테리아 — 화면·연출
import * as L from './logic.js';

const $ = (s, el = document) => el.querySelector(s);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (s = '') => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const KEY = 'dini_loteria_v1';

// ---------- 테스트 모드 (?dev=1) ----------
// 주소에 ?dev=1 을 붙여 연 그 화면에서만 켜진다. 어디에도 저장하지 않는다 (새로 열면 꺼짐).
// 예전 버전이 남겨 둔 마스터 표시(master=1, 세션 dev)는 열 때마다 지운다.
const params = new URLSearchParams(location.search);
const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { return null; } };
ls('master', null);
try { sessionStorage.removeItem('dev'); } catch {}
const DEV = { on: params.get('dev') === '1', offset: 0, force: null };
try { if (DEV.on) DEV.offset = +(sessionStorage.getItem('dev_offset') || 0); else sessionStorage.removeItem('dev_offset'); } catch {}
const now = () => Date.now() + DEV.offset;
const today = () => L.appDay(now());

let C, LETTERS, S;
let busy = false;

// 그림 파일 (navidad.png 는 아직 없음)
const IMG_MISSING = new Set([]);
const IMG_NAME = { polpe: 'polsal_fetish' };
// 그림을 바꾸면 여기 숫자를 올린다 (폰에 남은 옛 그림 대신 새 그림을 받게)
const IMG_VER = { polpe: 2, la_dini: 2, navidad: 1 };
const imgOf = (id) => (IMG_MISSING.has(id) ? null : `img/cards/${IMG_NAME[id] || id}.jpg${IMG_VER[id] ? '?v=' + IMG_VER[id] : ''}`);
const FACE = { happy: 'face2', meh: 'front', tired: 'face4', drank: 'face3' };
const roroImg = (f = 'front') => `img/roro/${f}.jpg`;
// 큰 로로(기분 고르기·흔들기·소개)는 배경이 투명한 그림을 쓴다
const roroPng = (f = 'front') => `img/roro/${f}.png`;
const BIRTHDAY_VILLAGERS = [
  ['시장 할머니', '오늘은 잔소리 안 해. …더 먹어.'],
  ['늦는 친구', '안 늦었지? 안 늦었다고 해 줘.'],
];

// ---------- 저장 ----------
function load() {
  let raw = null;
  try {
    raw = localStorage.getItem(KEY);
    if (raw) return L.migrateState(JSON.parse(raw), C, today());
  } catch (e) {
    console.warn('저장 읽기 실패', e);
    // 읽지 못한 기록은 덮어쓰지 않고 따로 보관해 둔다
    try { if (raw) localStorage.setItem(KEY + '_broken', raw); } catch {}
  }
  return L.newState(today());
}
let saveWarnAt = 0;
function save() {
  let ok = true;
  try { localStorage.setItem(KEY, JSON.stringify(S)); }
  catch (e) {
    ok = false; console.warn('저장 실패', e);
    const t = Date.now();
    if (t - saveWarnAt > 60000) { saveWarnAt = t; toast('기록을 저장하지 못했어요. 설정의 ‘기록 내보내기’로 백업해 두세요.', 5000); }
  }
  mirrorForSW();
  return ok;
}
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- 소리 ----------
const SFX = { ctx: null, buf: {}, rain: null };
function audioInit() {
  if (SFX.ctx) { SFX.ctx.resume?.(); return; }
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'ambient'; // iOS 무음 스위치 따르기
    SFX.ctx = new (window.AudioContext || window.webkitAudioContext)();
    SFX.ctx.resume?.();
    for (const n of ['shuffle', 'card_flip', 'reveal_normal', 'reveal_shiny', 'tap', 'pick', 'legendary', 'lotto_ball', 'letter', 'milestone', 'page', 'polpe', 'rain']) {
      fetch(`sfx/${n}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : null))
        .then((b) => b && SFX.ctx.decodeAudioData(b)).then((d) => { if (d) SFX.buf[n] = d; }).catch(() => {});
    }
  } catch (e) { /* 소리 없이 */ }
}
function sfx(n, vol = 0.7) {
  if (!S.settings.sound || !SFX.ctx || !SFX.buf[n]) return;
  SFX.ctx.resume?.();
  const s = SFX.ctx.createBufferSource();
  s.buffer = SFX.buf[n];
  const g = SFX.ctx.createGain(); g.gain.value = vol;
  s.connect(g).connect(SFX.ctx.destination); s.start();
}
function buzz(p) { try { if (S.settings.sound) navigator.vibrate?.(p); } catch {} }
// 종이 조각(파펠 피카도)이 흩날리기
function confetti(n = 24) {
  if (reduced()) return;
  const box = document.createElement('div'); box.className = 'confetti';
  const cols = ['#c8372d', '#e3a92b', '#e86aa0', '#4fa3c7', '#e8752a', '#3f8f5a'];
  for (let i = 0; i < n; i++) {
    const p = document.createElement('i');
    p.style.left = Math.random() * 100 + '%';
    p.style.background = cols[i % cols.length];
    p.style.animationDuration = 1.6 + Math.random() * 1.6 + 's';
    p.style.animationDelay = Math.random() * 0.4 + 's';
    p.style.setProperty('--sx', (Math.random() * 120 - 60) + 'px');
    box.appendChild(p);
  }
  document.getElementById('app').appendChild(box);
  setTimeout(() => box.remove(), 3800);
}
function rainOn() {
  if (!S.settings.sound || !SFX.ctx || SFX.rain) return;
  const ctx = SFX.ctx; ctx.resume?.();
  let b = SFX.buf.rain;
  if (!b) {
    const len = ctx.sampleRate * 2; b = ctx.createBuffer(1, len, ctx.sampleRate); const d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.04 * w) / 1.04; d[i] = last * 3; }
  }
  const src = ctx.createBufferSource(); src.buffer = b; src.loop = true;
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = SFX.buf.rain ? 9000 : 1400;
  const g = ctx.createGain(); g.gain.value = 0; g.gain.linearRampToValueAtTime(SFX.buf.rain ? 0.6 : 0.35, ctx.currentTime + 2);
  src.connect(f).connect(g).connect(ctx.destination); src.start();
  SFX.rain = { src, g };
}
function rainOff() {
  if (!SFX.rain) return;
  const { src, g } = SFX.rain; SFX.rain = null;
  g.gain.linearRampToValueAtTime(0, SFX.ctx.currentTime + 0.6);
  setTimeout(() => src.stop(), 700);
}

// ---------- 배경음악 (전설 카드가 나온 날) ----------
const MUSIC = { id: null, src: null, gain: null, bufs: {} };
const musicOn = () => S.settings.music !== false; // 값이 없으면 켜짐. false일 때만 꺼짐
async function musicPlay(id) {
  if (!musicOn() || !SFX.ctx) return musicStop();
  if (MUSIC.id === id) return;
  musicStop();
  MUSIC.id = id;
  try { SFX.ctx.resume?.(); } catch {}
  const url = C.music?.tracks?.[id];
  if (!url) return;
  try {
    let buf = MUSIC.bufs[id];
    if (!buf) {
      const r = await fetch(url); if (!r.ok) return;
      buf = MUSIC.bufs[id] = await SFX.ctx.decodeAudioData(await r.arrayBuffer());
    }
    if (MUSIC.id !== id) return;
    SFX.ctx.resume?.();
    const src = SFX.ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    const g = SFX.ctx.createGain(); g.gain.value = 0;
    g.gain.linearRampToValueAtTime(C.music.volumes?.[id] ?? C.music.volume ?? 0.35, SFX.ctx.currentTime + 0.4);
    src.connect(g).connect(SFX.ctx.destination); src.start();
    MUSIC.src = src; MUSIC.gain = g;
  } catch (e) { /* 음악 없이 */ }
}
function musicStop() {
  MUSIC.id = null;
  if (!MUSIC.src) return;
  const { src, gain } = MUSIC; MUSIC.src = MUSIC.gain = null;
  try { gain.gain.cancelScheduledValues(SFX.ctx.currentTime); gain.gain.setValueAtTime(gain.gain.value, SFX.ctx.currentTime); gain.gain.linearRampToValueAtTime(0, SFX.ctx.currentTime + 0.6); setTimeout(() => src.stop(), 700); } catch {}
}
// 지금 화면에 맞는 음악: 로또 화면 > 오늘 전설 카드 > 천막(밤 9시~새벽 5시는 밤 천막)
MUSIC.quiet = false; // 안전 카드·조용한 천막에서는 음악 없음
// 음악은 하나로 통일(main). 하루 처음 카드를 뽑으러 갈 때만 뽑기 음악(draw),
// 그 자리에서 전설 카드가 나오면 그 카드 노래. 오늘 카드 화면을 떠나면 다시 main.
MUSIC.drawSession = false;
function wantTrack() {
  if (MUSIC.quiet) return null;
  if (tab === 'today' && MUSIC.drawSession) {
    const leg = S.draws.filter((d) => d.day === today() && d.grade === 'legendary' && !d.isSafety).pop();
    return leg ? leg.cardId : 'draw';
  }
  return 'main';
}
function musicSync() {
  const id = wantTrack();
  if (id) musicPlay(id); else musicStop();
}

// ---------- 흔들기 ----------
const MOTION = { fn: null };
async function askMotion() {
  try {
    if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function')
      await DeviceMotionEvent.requestPermission();
  } catch (e) { /* 누르기 버튼으로 */ }
}
function listenShake(cb, onMove) {
  stopShake();
  let last = null, hits = [];
  MOTION.fn = (e) => {
    const a = e.accelerationIncludingGravity; if (!a || a.x == null) return;
    if (last) {
      const d = Math.abs(a.x - last.x) + Math.abs(a.y - last.y) + Math.abs(a.z - last.z);
      const t = Date.now();
      if (d > 10 && onMove) onMove(Math.min(1, d / 30));
      if (d > 22) { hits = hits.filter((h) => t - h < 900); hits.push(t); buzz(15); if (hits.length >= 3) { stopShake(); cb(); } }
    }
    last = { x: a.x, y: a.y, z: a.z };
  };
  window.addEventListener('devicemotion', MOTION.fn);
}
function stopShake() { if (MOTION.fn) window.removeEventListener('devicemotion', MOTION.fn); MOTION.fn = null; }

// ---------- 무대 ----------
const stageEl = () => $('#stage');
// 뒤로가기용 기록 한 칸. 화면이 바뀌거나 창·무대가 열릴 때마다 쌓아 두고,
// 뒤로가기(popstate)를 누르면 앱이 닫히는 대신 한 단계씩 되돌아간다.
function pushHist() { if (typeof exiting !== 'undefined' && exiting) return; try { history.pushState({ lot: 1 }, ''); } catch {} }
function stage(html, cls = '') { const st = stageEl(); if (!st.classList.contains('on')) pushHist(); st.className = 'on ' + cls; st.innerHTML = html; return st; }
function stageOff() { const st = stageEl(); st.className = ''; st.innerHTML = ''; STAGE_BACK = null; }
function tap(min = 350, label = '화면을 눌러 계속') {
  return new Promise((res) => {
    const st = stageEl(), t0 = Date.now();
    const hint = document.createElement('div'); hint.className = 'tap'; hint.textContent = label;
    setTimeout(() => st.contains(hint) || st.appendChild(hint), min);
    const f = () => { if (Date.now() - t0 < min) return; st.removeEventListener('click', f); hint.remove(); res(); };
    st.addEventListener('click', f);
  });
}
function toast(t, ms = 2000) {
  const el = $('#toast'); el.textContent = t; el.classList.add('on');
  clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.remove('on'), ms);
}

// ---------- 카드 그리기 ----------
function cardHTML(c, cls = '') {
  const src = imgOf(c.id);
  const num = c.number ? c.number : '';
  return `<div class="card ${c.grade} c-${c.id} ${src ? '' : 'noimg'} ${cls}">
    <img src="${src || 'img/cards/card_back.jpg'}" alt="${esc(c.name_ko)}" draggable="false">
    <div class="num">${num}</div>
    <div class="band"><b>${esc(c.name_ko)}</b><i>${esc(c.name_es)}</i></div></div>`;
}
const backHTML = () => `<div class="card back"><img src="img/cards/card_back.jpg" alt="" draggable="false"></div>`;
function sparkles(n = 9) {
  let s = '';
  for (let i = 0; i < n; i++) s += `<i style="left:${Math.random() * 100}%;top:${Math.random() * 100}%;animation-delay:${(Math.random() * 1.4).toFixed(2)}s"></i>`;
  return `<div class="sparkles">${s}</div>`;
}
function petals(el, n = 26) {
  if (reduced()) return;
  const b = document.createElement('div'); b.className = 'burst'; b.innerHTML = '<div class="ray"></div>';
  for (let i = 0; i < n; i++) {
    const p = document.createElement('i'); p.className = 'petal';
    p.style.left = Math.random() * 100 + '%';
    p.style.background = ['#ff9a1f', '#ffc21f', '#e8534a', '#ff7ab0'][i % 4];
    p.style.animationDuration = 2.5 + Math.random() * 2.5 + 's';
    p.style.animationDelay = Math.random() * 1.5 + 's';
    b.appendChild(p);
  }
  el.prepend(b);
}

// 이름표가 칸보다 길면 글자를 줄여서 한 줄에 맞춘다
function fitBands(root = document) {
  root.querySelectorAll('.card .band').forEach((b) => {
    if (!b.clientWidth) return;
    b.style.fontSize = '';
    let fs = parseFloat(getComputedStyle(b).fontSize);
    while (b.scrollWidth > b.clientWidth + 1 && fs > 7) { fs -= 0.5; b.style.fontSize = fs + 'px'; }
  });
}
let fitT = null;
new MutationObserver(() => { clearTimeout(fitT); fitT = setTimeout(() => fitBands(), 30); })
  .observe(document.documentElement, { childList: true, subtree: true });
addEventListener('resize', () => fitBands());
document.fonts?.ready.then(() => fitBands());

// 등급 표시 띠
const GRADE_TAG = { normal: '🃏 보통 카드', shiny: '✨ 반짝 카드', legendary: '🌈 전설 카드' };
const gradeTag = (g) => (GRADE_TAG[g] ? `<div class="gtag g-${g}"><span>${GRADE_TAG[g]}</span></div>` : '');

// ---------- 머리 장식 ----------
function decorate() {
  $('#picado').innerHTML = '<i></i>'.repeat(10);
  let l = '';
  for (let i = 0; i < 9; i++) l += `<span style="left:${5 + i * 11}%;top:${(i % 2) * 7}px;animation-delay:${i * 0.35}s"></span>`;
  $('#lights').innerHTML = l;
}

// ---------- 탭 ----------
let tab = 'home';
// 뒤로가기용 기록: 이전 탭들, 화면 안의 이전 단계, 무대(편지·쉼터 등) 닫기
let tabStack = [], subBack = null, STAGE_BACK = null;
function go(t, { back = false } = {}) {
  if (!back && t !== tab) { tabStack.push(tab); if (tabStack.length > 30) tabStack.shift(); pushHist(); }
  subBack = null;
  tab = t;
  document.getElementById('app').classList.toggle('home-mode', t === 'home');
  document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
  document.querySelectorAll('main section').forEach((s) => s.classList.toggle('on', s.id === 's-' + t));
  $('#main').scrollTop = 0;
  stopShake();
  MUSIC.quiet = false;
  MUSIC.drawSession = t === 'today' && !L.drawnToday(S, today());
  ({ home: renderHub, today: renderToday, album: renderAlbum, stats: renderStats, cal: renderCalTab, lotto: renderLotto, roro: renderRoro })[t]();
  if (SFX.ctx && !busy) musicSync();
}

// ================= 오늘 카드 =================
function renderToday() {
  if (busy) return;
  const t = today();
  updatePolpe();
  document.getElementById('app').classList.toggle('party', L.monthDay(t) === '03-15');
  const rec = L.drawnToday(S, t);
  if (rec) { const res = L.rebuildResult(S, C, rec); if (res?.card) return showResult(res, { replay: true }); }
  if (L.restedToday(S, t)) return safety(true); // 많이 힘든 날: 오늘은 카드를 다시 뽑지 않고 쉬는 화면만
  if (L.dateCardFor(S, t)) return runDraw(null, null);
  home();
}

function home() {
  musicSync();
  subBack = null;
  $('#s-today').innerHTML = `
    <div class="roro-wrap">
      <div class="bubble">오늘 기분은 어때? 골라 주면 카드가 달라져.</div>
      <img class="roro bob" src="${roroPng('front')}" alt="로로">
    </div>
    <div class="moods">${C.moods.map((m) => `<button class="mood" data-m="${m.id}"><b>${m.emoji}</b><span>${esc(m.label)}</span></button>`).join('')}</div>
    <p class="hint">📱 기분을 안 고르고 바로 흔들면 '그냥 그런 날'로 뽑아요.</p>`;
  $('#s-today').querySelectorAll('.mood').forEach((b) => (b.onclick = () => onMood(b.dataset.m)));
  listenShake(() => { if (tab === 'today' && !busy) runDraw('meh', null); });
}

// ================= 첫 화면 (홈) =================
let hubLine = null;
function greetingLine() {
  const t = today();
  let line;
  if (L.needsComeback(S, t)) {
    const ls = C.attendance.comeback.lines;
    line = ls[L.pickNotSame(ls.length, S.last.comeback)];
    S.last.comeback = ls.indexOf(line);
    const days = L.attendedDays(S); S.attendance.comebackFor = days[days.length - 1];
    save();
  } else {
    const slot = L.greetingSlot(C.greetings.slots, now());
    const prev = S.last.greeting?.startsWith(slot.id + ':') ? +S.last.greeting.split(':')[1] : -1;
    const i = L.pickNotSame(slot.lines.length, prev);
    line = slot.lines[i]; S.last.greeting = `${slot.id}:${i}`; save();
  }
  return line;
}
function renderHub() {
  musicSync();
  const t = today();
  if (!hubLine || hubLine.day !== t) hubLine = { day: t, text: greetingLine() };
  const rec = L.drawnToday(S, t);
  const rested = L.restedToday(S, t);
  const hubText = rested ? C.special_cards.safety.hub_line : hubLine.text;
  const recCard = rec && L.cardData(C, rec.cardId);
  const W = L.lottoWeek(t);
  const sets = S.lotto.round === W.round ? S.lotto.sets.length : 0;
  const { current } = L.streaks(S, t);
  const total = S.draws.filter((d) => !d.isSafety).length;
  const ids = ALBUM_ORDER();
  const got = ids.filter((id) => S.album[id]).length;
  // 그림 위 누르는 자리 (좌·위·너비·높이 %, 라벨 위치)
  const spot = (tabId, cls, box, title, sub) =>
    `<button class="hs ${cls}" data-go="${tabId}" style="left:${box[0]}%;top:${box[1]}%;width:${box[2]}%;height:${box[3]}%" aria-label="${title}">
      <span class="chip"><b>${title}</b><small>${sub}</small></span></button>`;
  $('#s-home').innerHTML = `
    <div class="home-bg"></div>
    <div class="scene-home">
      <img src="img/home.jpg" alt="" draggable="false">
      <div class="bulbs">${[[16.19,15.2],[23.38,13.4],[30.22,12.2],[37.77,11.4],[45.68,10.9],[54.32,10.9],[62.23,11.4],[69.78,12.2],[76.62,13.4],[83.81,15.2]].map(([x, y], i) => `<i style="left:${x}%;top:${y}%;animation-delay:${(i * 0.37) % 2.2}s"></i>`).join('')}</div>
      <div class="stars">${[[47.12,4.6],[57.19,8.2],[37.77,8.6],[64.39,16.5],[26.98,17.5]].map(([x, y], i) => `<i style="left:${x}%;top:${y}%;animation-delay:${i * 0.6}s"></i>`).join('')}</div>
      ${spot('today', 'deck' + (rec || rested ? '' : ' glow'), [33.45, 19.5, 22.3, 26], '🃏 오늘의 운세 카드', rec ? `오늘: ${esc(recCard.name_ko)} ✓` : rested ? '오늘은 쉬는 날' : '눌러서 뽑기')}
      ${spot('lotto', 'cage', [14.75, 29, 20.14, 14], '🎱 로또 번호', `${W.round}회 · ${sets}/5`)}
      ${spot('stats', 'board', [15.83, 69, 28.78, 23], '📊 통계', `연속 ${current}일 · ${total}장`)}
      ${spot('album', 'chest', [49.28, 69, 33.09, 22], '📒 앨범', `${got} / ${ids.length}장`)}
      <button class="hs roro-spot" id="roroSpot" style="left:56.47%;top:26%;width:28.78%;height:20%" aria-label="로로 알아보기"><span class="chip"><b>로로 알아보기</b></span></button>
      <div class="home-bubble" id="homeBubble">${esc(hubText)}</div>
    </div>`;
  $('#roroSpot').onclick = () => go('roro');
  $('#homeBubble').onclick = () => go('roro');
  $('#s-home').querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => { if (b.dataset.go === 'today') { audioInit(); askMotion(); } go(b.dataset.go); }));
}

async function onMood(m) {
  audioInit();
  askMotion();
  if (m === 'tired') {
    const q = C.mood_extra_question.tired;
    $('#s-today').innerHTML = `
      <div class="roro-wrap"><div class="bubble">${esc(q.question)}</div>
      <img class="roro" src="${roroPng('face4')}" alt="로로" style="width:120px"></div>
      <div class="twobtn" style="margin-top:12px">${q.options.map((o) => `<button class="btn cream" data-o="${o.id}">${esc(o.label)}</button>`).join('')}</div>
      <button class="btn ghost" id="backHome">다시 고를래</button>`;
    $('#backHome').onclick = home;
    subBack = home;
    $('#s-today').querySelectorAll('[data-o]').forEach((b) => (b.onclick = () => (b.dataset.o === 'lot' ? safety() : readyShake('tired', 'little'))));
    return;
  }
  readyShake(m, null);
}

function readyShake(m, level) {
  const t = today();
  const gs = C.roro[m].greetings;
  const gi = L.pickIdx(gs.length, S.lineHistory, (i) => `roro:${m}:g:${i}`, t, 10);
  S.lineHistory[`roro:${m}:g:${gi}`] = t; save();
  $('#s-today').innerHTML = `
    <div class="roro-wrap"><div class="bubble">${esc(gs[gi])}</div>
    <img class="roro" src="${roroPng(FACE[m])}" alt="로로" style="width:130px"></div>
    <div class="phone">📱</div>
    <p class="hint jua" style="font-size:18px;color:var(--cream)">폰을 흔들어 줘!</p>
    <button class="btn" id="pressBtn">흔들기 대신 누르기</button>
    <button class="btn ghost" id="backHome">기분 다시 고르기</button>`;
  subBack = () => { stopShake(); home(); };
  const go_ = () => { stopShake(); subBack = null; runDraw(m, level); };
  $('#pressBtn').onclick = go_;
  $('#backHome').onclick = () => { stopShake(); home(); };
  listenShake(go_, (k) => {
    const p = $('.phone'); if (!p) return;
    p.style.transform = `rotate(${(Math.random() * 2 - 1) * 24 * k}deg) scale(${1 + k * 0.15})`;
    clearTimeout(p._t); p._t = setTimeout(() => (p.style.transform = ''), 160);
  });
}

async function runDraw(mood, level, forced = null) {
  if (busy) return;
  if (L.restedToday(S, today())) { renderToday(); return; }
  busy = true;
  try {
    audioInit();
    const t = today();
    // 엎어 놓은 4장을 미리 정해 두고, 디니가 고른 칸이 그대로 오늘의 카드가 된다
    const cands = forced ? Array.from({ length: 4 }, () => ({ ...forced })) : L.chooseCandidates(S, C, t, mood, Math.random, DEV.force);
    DEV.force = null;
    await shuffle();
    let res;
    await pickOne((i) => { res = L.commitDraw(S, C, t, cands[i], level, Math.random, now()); save(); });
    if (res.isFirstLaDini) {
      await laDiniScene(res, false);
      stageOff();
      busy = false;
      showResult(res, { noFlip: true });
      return;
    }
    if (res.grade === 'legendary') await legendary(res);
    stageOff();
    busy = false;
    await showResult(res, {});
  } catch (e) {
    console.error(e); busy = false; stageOff(); renderToday();
  }
}

async function shuffle(ms = 1200) {
  if (reduced()) ms = 350;
  const st = stage(`
    <img class="face" src="${roroImg('face1')}" alt="" style="margin-bottom:14px">
    <div class="deck ${reduced() ? '' : 'riffle'}">
      <div class="cb l"></div><div class="cb r"></div><div class="cb l" style="top:2px"></div><div class="cb r" style="top:2px"></div><div class="cb m"></div>
      <span class="wing l">🪶</span><span class="wing r">🪶</span>
    </div>
    <p class="sub" style="margin-top:34px">촤라라락…</p>`);
  sfx('shuffle');
  await wait(ms);
  return st;
}

// 섞은 뒤 엎어 놓은 4장 중에 한 장 고르기
const PICK_LINES = ['네 장 중에 하나 골라 봐.', '자, 골라. 손 가는 대로.', '오늘은 어느 쪽이 끌려?', '하나만 골라. 나머진 내 거야.'];
function pickOne(onPick) {
  return new Promise((res) => {
    stage(`<img class="face" src="${roroImg('face1')}" alt="">
      <div class="big" style="font-size:21px">${esc(L.pick(PICK_LINES))}</div>
      <div class="spread">${[0, 1, 2, 3].map((i) => `<button class="pc" data-i="${i}" style="--r:${(i - 1.5) * 7}deg;--y:${Math.abs(i - 1.5) * 10}px;animation-delay:${i * 0.08}s"><div class="cb"></div></button>`).join('')}</div>
      <p class="sub" style="opacity:.6">카드를 눌러 골라 줘</p>`);
    const cards = [...stageEl().querySelectorAll('.pc')];
    cards.forEach((b) => (b.onclick = async (e) => {
      e.stopPropagation();
      if (stageEl().dataset.picked) return;
      stageEl().dataset.picked = '1';
      sfx('pick'); buzz(20);
      onPick?.(+b.dataset.i); // 고른 칸 번호로 바로 결정·저장
      cards.forEach((x) => x.classList.add(x === b ? 'chosen' : 'gone'));
      await wait(reduced() ? 200 : 800);
      delete stageEl().dataset.picked;
      res();
    }));
  });
}

// 뒤집기 전에는 어떤 카드인지 말하지 않는다 (로로 소개는 뒤집은 뒤에)
const SUSPENSE = ['두구두구두구…', '오늘의 카드는~~~', '자, 한 장 나왔다. 뭐게?', '뒤집는다? 뒤집는다?', '눈 감아. …아니 떠. 봐야지.'];
async function intro(res) {
  stage(`
    <img class="roro" src="${roroPng(FACE[res.mood] || 'front')}" alt="로로" style="width:150px">
    <div class="big">${esc(L.pick(SUSPENSE))}</div>
    <div class="deck" style="width:110px;height:165px;margin-top:10px"><div class="cb"></div></div>`);
  await Promise.race([wait(1700), tap(250)]);
}

async function legendary(res) {
  const st = stage(`
    <div class="cardbox" style="width:150px;margin-top:-30px"><div class="legend-glow"></div>${backHTML()}</div>
    <div id="lg"></div>`);
  petals(st);
  sfx('legendary', 0.85); buzz([60, 80, 60, 80, 160]);
  await wait(1300);
  $('#lg').innerHTML = `<div class="big rainbow fadein">${esc(C.grades.legendary.reveal.congrats)}</div>`;
  await tap(900);
}

// 결과 화면 (카드 뒤집기 → 글)
async function showResult(res, { replay = false, noFlip = false } = {}) {
  const c = res.card, t = today();
  const flip = !replay && !noFlip;
  const shiny = res.grade === 'shiny', leg = res.grade === 'legendary';
  const mission = leg ? (C.grades.legendary.reveal.mission_line_override[c.id] ?? C.grades.legendary.reveal.mission_line) : '';
  const total = S.draws.filter((d) => !d.isSafety).length;
  const letter = pendingLetter();
  const uncle = L.uncleCardFor(S, C, t);

  // 세 칸: 오늘의 조언 / 오늘의 추천 메뉴 / 로로가 디니에게
  const sec = (title, body, cls = '') => `<div class="sec ${cls}"><h5>${title}</h5>${body}</div>`;
  let text = '';
  if (L.isFilled(res.fortune)) text += sec(c.id === 'la_dini' ? '🌈 이 카드의 주인' : '🔮 오늘의 조언', `<p>${esc(res.fortune)}</p>`);
  if (L.isFilled(res.menu) || L.isFilled(res.hangover))
    text += sec('🍽️ 오늘의 추천 메뉴', `${L.isFilled(res.menu) ? `<div class="menu">${esc(res.menu)}</div>` : ''}${L.isFilled(res.hangover) ? `<div class="hangover"><b>${esc(C.hangover.label)}</b>${esc(res.hangover)}</div>` : ''}`);
  if (L.isFilled(res.warm)) text += sec(c.id === 'polpe' ? '😇 뽈페가 디니에게' : '🦜 로로가 디니에게', `<p>${esc(res.warm)}</p>`, 'warm');
  if (c.id === 'navidad' && c.closing_line) text += `<div class="warm jua" style="color:var(--chili);text-align:center;margin-top:10px">${esc(c.closing_line)}</div>`;

  let dinner = '';
  if (shiny) {
    const line = res.dinner || C.special_cards.polpe.dinner_lines[S.last.dinner ?? 0];
    dinner = `<div class="dinner"><img src="img/cards/polsal_fetish_icon.jpg" alt="뽈페"><div>${esc(line)}<small>${esc(C.grades.shiny.polpe_dinner.notice)}</small></div></div>`;
  }
  const villagers = c.id === 'birthday'
    ? `<div class="villagers">${BIRTHDAY_VILLAGERS.map(([w, l]) => `<div><b>${w}</b>${esc(l)}</div>`).join('')}</div>` : '';

  let ms = '';
  if (!replay) {
    const m = L.dueMilestone(S, t, C.attendance.milestones.days);
    if (m) {
      S.attendance.milestonesShown.push(...C.attendance.milestones.days.filter((d) => d <= m && !S.attendance.milestonesShown.includes(d)));
      save();
      ms = `<div class="roro-wrap" style="margin-top:18px"><div class="bubble">${esc(C.attendance.milestones.lines[m])}</div><img class="face" src="${roroImg('face2')}" alt=""></div>`;
    }
  }

  $('#s-today').innerHTML = `
    ${replay ? '<p class="hint" style="margin:2px 0 8px">오늘의 카드 · 내일 새벽 5시에 새 카드</p>' : ''}
    <div class="cardbox">
      ${leg ? '<div class="legend-glow"></div>' : ''}
      <div class="flip ${flip ? '' : 'open'}" id="flip">${backHTML().replace('card back', 'card back')}${cardHTML(c, 'front ' + (shiny ? 'shine' : ''))}</div>
      ${shiny ? sparkles() : ''}
    </div>
    <div id="after" style="${flip ? 'opacity:0' : ''};transition:opacity .5s">
      ${gradeTag(res.grade)}
      ${leg ? `<p class="mission">${esc(mission)}</p>` : ''}
      ${!replay && res.roro ? `<div class="roro-wrap" style="margin-top:14px"><div class="bubble">${esc(res.roro)}</div><img class="face" src="${roroImg(c.id === 'polpe' ? 'face3' : c.id === 'navidad' ? 'face2' : FACE[res.mood] || 'front')}" alt="로로" style="width:64px;height:64px"></div>` : ''}
      <div class="paper">${text}</div>
      ${villagers}${dinner}
      ${footnoteHTML(total, replay)}
      ${ms}
      ${letter ? `<button class="btn" id="letterBtn">✉️ ${esc(letter.from)}한테서 편지가 왔어</button>` : ''}
      ${uncle ? `<button class="btn navy" id="uncleBtn">🎁 카드가 한 장 더 있어</button>` : ''}
    </div>`;
  if (letter) $('#letterBtn').onclick = () => openLetter(letter, true);
  if (uncle) $('#uncleBtn').onclick = () => openUncle(uncle);
  updatePolpe();
  if (!flip) musicSync();
  if (flip) {
    await wait(350);
    $('#flip').classList.add('open');
    sfx('card_flip');
    musicSync();
    // 카드가 다 뒤집힐 즈음 등급별 등장 효과음 (전설은 음악이 대신) + 진동 + 종이 조각
    setTimeout(() => {
      if (!leg) sfx(shiny ? 'reveal_shiny' : 'reveal_normal');
      buzz(leg ? [40, 60, 40, 60, 120] : shiny ? [30, 50, 30] : 30);
      confetti(leg ? 60 : shiny ? 40 : 18);
    }, 450);
    await wait(800);
    $('#after').style.opacity = 1;
    if (ms) setTimeout(() => sfx('milestone'), 900);
  }
  if (!replay) maybeAskNotify();
}

// 다시 열 이유: 내일 카드까지 / 다음 편지까지 / 앨범 모은 수 (이미 있는 기록만 쓴다)
function footnoteHTML(total, replay) {
  const hrs = Math.ceil(L.msToNextDay(now()) / 3600000);
  const toLetter = L.cardsToNextLetter(total, LETTERS);
  const ids = ALBUM_ORDER(), got = ids.filter((id) => S.album[id]).length;
  return `<div class="footnote">
    <span>🌙 내일 카드까지 ${hrs <= 1 ? '1시간 안' : hrs + '시간'}</span>
    ${toLetter != null ? `<span>✉️ 다음 편지까지 카드 ${toLetter}장</span>` : ''}
    <span>📒 ${replay ? '' : '앨범에 꽂혔어요 · '}앨범 ${got}/${ids.length}장</span></div>`;
}
function pendingLetter() {
  const total = S.draws.filter((d) => !d.isSafety).length;
  return L.letterDue(total, LETTERS, S.lettersOpened);
}

async function openLetter(l, fresh) {
  setTimeout(() => (STAGE_BACK = () => stageEl().click()), 0);
  if (fresh) {
    stage(`<div class="envelope">✉️</div><div class="big">${esc(l.from)}한테서 편지가 왔어</div><p class="sub">${L.letterOrdinal(LETTERS, l.no)}번째 편지</p>`);
    await tap(400, '눌러서 열기');
  }
  const kid = l.from === '풍선 아이';
  sfx('letter');
  stage(`<div class="letter ${kid ? 'kid' : ''}"><span class="from">${esc(l.from)} · ${L.letterOrdinal(LETTERS, l.no)}번째 편지</span>${esc(l.body)}${kid ? '\n\n   🎈\n   ╰──────' : ''}</div>`);
  if (!S.lettersOpened.includes(l.no)) { S.lettersOpened.push(l.no); save(); }
  await tap(800, '눌러서 닫기');
  stageOff();
  if (tab === 'today') renderToday(); else if (tab === 'album') renderAlbum();
}

async function openUncle(u) {
  setTimeout(() => (STAGE_BACK = () => stageEl().click()), 0);
  stage(`<img class="face" src="${roroImg('face3')}" alt=""><div class="big" style="font-size:20px">이건 내 카드가 아니야. 내가 안 썼어.</div>`);
  await tap(400);
  stage(`<div class="unclecard"><h3>${esc(u.title)}</h3>${esc(u.body)}</div>`);
  if (!S.uncleCardsShown.includes(u.date)) { S.uncleCardsShown.push(u.date); save(); }
  await tap(800, '눌러서 닫기');
  stageOff(); renderToday();
}

// ---------- 안전 카드 ----------
function safety(again = false) {
  stopShake();
  MUSIC.quiet = true; musicStop();
  // 이미 오늘 쉬는 날로 기록했으면 다시 기록하지 않고 같은 화면만 보여 준다
  subBack = () => { MUSIC.quiet = false; go('home', { back: true }); };
  const sc = C.special_cards.safety;
  if (!again && !L.restedToday(S, today())) { L.commitSafety(S, today(), now()); save(); }
  // 번호가 없으면 전화·문자 없이, 카톡 한 줄과 천막에 남는 버튼만 보여 준다
  const phone = L.isFilled(sc.phone) ? sc.phone.trim() : '';
  const stay = sc.buttons.filter((b) => b.action).map((b) => `<button class="btn navy" data-a="${b.action}">${esc(b.label)}</button>`).join('');
  const btns = phone
    ? sc.buttons.filter((b) => b.kind).map((b) => `<a class="btn cream" href="${b.kind === 'sms' ? 'sms' : 'tel'}:${esc(phone)}" style="text-decoration:none;text-align:center">${esc(b.label)}</a>`).join('') + stay
    : `<p class="kakao-line jua">뽈페에게 카톡하세요!</p>${stay}`;
  $('#s-today').innerHTML = `
    <div class="safety">
      <div class="cardbox"><div class="card"><img src="img/cards/safety.jpg" alt="">
        <div class="over"><b>${esc(sc.title)}</b><p>${esc(sc.body)}</p></div></div></div>
      <div style="margin-top:18px">${btns}</div>
      <button class="btn ghost" id="backHome">나가기 (처음 화면으로)</button>
    </div>`;
  $('#s-today').querySelector('[data-a=quiet_tent]')?.addEventListener('click', quietTent);
  $('#backHome').onclick = () => { MUSIC.quiet = false; go('home'); };
}
// 쉬어 가는 집: 소파에서 TV 보는 뽈페, 옆에서 아령 드는 로로 (밖엔 비, 안은 따뜻)
// 농담 없이 조용한 말만 (안전 카드 mute_jokes). 문구는 content.json 의 safety.rest_lines
const REST_FALLBACK = ['어서 와. 좀 쉬다 가.', '여기 앉아. 자리 비워 놨어.', '아무 말 안 해도 돼. 그냥 있어.', '따뜻한 거 마실래? 코코아 있어.'];
function quietTent() {
  const REST_LINES = C.special_cards.safety.rest_lines || REST_FALLBACK;
  const line = REST_LINES[0];
  stage(`<div class="rest">
      <img src="img/rest.jpg" alt="" draggable="false">
      <div class="rest-say"><b>뽈페</b><span id="restLine">${esc(line)}</span></div>
      <p class="rest-sub">여기 있어도 돼. 천천히 쉬다 가.</p>
      <button class="btn cream" id="leaveTent">다 쉬었어</button>
    </div>`, 'rest-stage');
  MUSIC.quiet = true; musicStop(); rainOn();
  let k = 0;
  $('.rest img').onclick = (e) => { e.stopPropagation(); k = (k + 1) % REST_LINES.length; const s = $('#restLine'); s.textContent = REST_LINES[k]; s.parentElement.classList.remove('pop'); void s.offsetWidth; s.parentElement.classList.add('pop'); };
  $('#leaveTent').onclick = (e) => { e.stopPropagation(); rainOff(); stageOff(); MUSIC.quiet = false; musicSync(); };
  STAGE_BACK = () => $('#leaveTent')?.click();
}

// ---------- 디니 카드 첫 장면 ----------
const CROWD = [
  ['grandma', '👵', '시장 할머니'], ['taco', '🧔', '타코 아저씨'], ['eonni', '👩', '옆집 언니'],
  ['waiter', '🧑‍🍳', '종업원'], ['kid', '🧒', '풍선 아이'], ['friend', '🪑', '늦는 친구'],
];
async function laDiniScene(res, replay) {
  const c = C.special_cards.la_dini;
  const card = { ...c, id: 'la_dini', grade: 'legendary' };
  const crowd = () => `<div class="crowd" id="crowd">${CROWD.map(([k, e, n]) => `<span data-k="${k}"><em>${e}</em>${k === 'friend' ? '빈 의자' : n}</span>`).join('')}</div>`;
  const say = async (who, text, face, k) => {
    $('#line').innerHTML = `${who ? `<b>${esc(who)}</b>` : ''}${text}`;
    document.querySelectorAll('#crowd span').forEach((s) => { s.classList.toggle('talk', s.dataset.k === k); s.classList.toggle('dim', !!k && s.dataset.k !== k); });
    if (face) $('#sceneFace').src = roroImg(face);
    $('#sceneFace').style.visibility = face ? 'visible' : 'hidden';
    await tap(500);
  };
  stage(`<div class="scene">${crowd()}
      <div id="mid" style="min-height:250px;display:flex;align-items:center;justify-content:center">
        <div class="deck riffle" id="sdeck" style="width:120px;height:180px"><div class="cb l"></div><div class="cb r"></div><div class="cb m"></div></div></div>
      <img class="face" id="sceneFace" src="${roroImg('front')}" alt="" style="width:64px;height:64px">
      <div class="line" id="line"></div></div>`);
  sfx('shuffle');
  await say('', '<i>천막에 사람이 많아. 동네 사람들이 다 와 있어. 늦는 친구 의자만 비어 있어.</i>', null);
  $('#sdeck').classList.remove('riffle'); void $('#sdeck').offsetWidth; $('#sdeck').classList.add('riffle');
  await wait(500); $('#sdeck').classList.add('stop');
  await say('로로', '잠깐. 오늘 카드는 정해져 있어.', 'face3');
  await say('로로', '이거 일부러 안 뽑았어. 다 모였을 때 보여 주려고.', 'front');
  $('#mid').innerHTML = `<div class="cardbox" style="width:160px"><div class="legend-glow"></div><div class="flip" id="sflip">${backHTML()}${cardHTML(card, 'front')}</div></div>`;
  await wait(400); $('#sflip').classList.add('open'); sfx('card_flip'); musicPlay('la_dini'); await wait(900);
  await say('', `<span style="font-family:Jua;color:var(--chili);font-size:18px">${esc(res.fortune).replace(/\n/g, '<br>')}</span>`, null);
  if (!replay) {
    const st = stage(`<div class="cardbox" style="width:150px"><div class="legend-glow"></div>${cardHTML(card)}</div>
      <div class="big rainbow fadein">${esc(C.grades.legendary.reveal.congrats)}</div>
      <p class="sub fadein" style="color:var(--mustard)">${esc(C.grades.legendary.reveal.mission_line)}</p>`);
    petals(st);
    await tap(900);
  }
  stage(`<div class="envelope">📒</div><div class="big">LA DINI</div><p class="sub">${esc(c.back_text)}</p>
    <p class="sub" style="opacity:.6;font-size:13px">${replay ? '' : '앨범 빈 칸에 꽂혔어요'}</p>`);
  await tap(700, replay ? '눌러서 닫기' : '화면을 눌러 계속');
}

// ---------- 뽈페 아이콘 ----------
function updatePolpe() {
  const t = today();
  const on = S.draws.some((d) => d.day === t && d.cardId === 'polpe');
  $('#polpe').classList.toggle('on', on);
  if (!on) $('#pbub').classList.remove('on');
}
function polpeTap() {
  sfx('polpe'); buzz(20);
  const t = today(), G = C.special_cards.polpe.guard_lines;
  if (S.polpeGuard.day !== t) S.polpeGuard = { day: t, used: [] };
  let free = G.map((_, i) => i).filter((i) => !S.polpeGuard.used.includes(i));
  if (!free.length) { S.polpeGuard.used = []; free = G.map((_, i) => i); }
  const i = L.pick(free); S.polpeGuard.used.push(i); save();
  const b = $('#pbub'); b.textContent = G[i]; b.classList.remove('on'); void b.offsetWidth; b.classList.add('on');
  clearTimeout(polpeTap._t); polpeTap._t = setTimeout(() => b.classList.remove('on'), 3500);
}

// ================= 앨범 =================
const ALBUM_ORDER = () => [...C.cards.map((c) => c.id), 'navidad', 'birthday', 'polpe', 'la_dini'];
function renderAlbum() {
  const ids = ALBUM_ORDER();
  const got = ids.filter((id) => S.album[id]).length;
  const letters = S.lettersOpened.map((n) => LETTERS.find((l) => l.no === n)).filter(Boolean).sort((a, b) => L.letterOrdinal(LETTERS, a.no) - L.letterOrdinal(LETTERS, b.no));
  $('#s-album').innerHTML = `
    <div class="h2">앨범 <small>${got} / ${ids.length}</small></div>
    <div class="notice">${esc(C.album_screen.capture_notice)}</div>
    <div class="grid">${ids.map((id) => {
      const c = L.cardData(C, id); if (!c) return '';
      const a = S.album[id], leg = c.grade === 'legendary';
      const n = c.number || '';
      if (!a) {
        if (id === 'la_dini') return `<button class="slot locked leg" data-id="${id}"><div class="q">?</div></button>`;
        return `<button class="slot locked ${leg ? 'leg' : ''}" data-id="${id}"><img src="img/cards/card_back.jpg" alt="" loading="lazy"><span class="n">${n || '★'}</span></button>`;
      }
      return `<button class="slot got ${leg ? 'leg' : c.grade === 'shiny' ? 'shy' : ''}" data-id="${id}"><img src="${imgOf(id) || 'img/cards/card_back.jpg'}" alt="${esc(c.name_ko)}" loading="lazy">${n ? `<span class="n">${n}</span>` : ''}${a.count > 1 ? `<span class="cnt">×${a.count}</span>` : ''}</button>`;
    }).join('')}</div>
    <div class="letters">
      <div class="h2" style="font-size:19px">편지함 <small>${letters.length}통 · ${(() => { const n = L.cardsToNextLetter(S.draws.filter((d) => !d.isSafety).length, LETTERS); return n == null ? '받을 편지는 모두 받았어요' : '다음 편지까지 카드 ' + n + '장'; })()}</small></div>
      ${letters.length ? letters.map((l) => `<button data-l="${l.no}">✉️ <span>${esc(l.from)}<br><small style="opacity:.6">${L.letterOrdinal(LETTERS, l.no)}번째 편지</small></span></button>`).join('')
        : '<p class="hint" style="text-align:left">카드 7장을 받을 때마다 편지가 와요.</p>'}
    </div>`;
  $('#s-album').querySelectorAll('.slot').forEach((b) => (b.onclick = () => albumTap(b.dataset.id)));
  $('#s-album').querySelectorAll('[data-l]').forEach((b) => (b.onclick = () => openLetter(LETTERS.find((l) => l.no === +b.dataset.l), false)));
}
let dodge = 0;
function albumTap(id) {
  const known = L.cardData(C, id);
  if (!known) { toast('이 카드 기록은 건너뛰었어요'); return; }
  if (!S.album[id]) {
    if (id === 'la_dini') { toast(['로로: 그건… 아직 안 익었어.', '로로: 어, 해바라기씨 먹을 시간이다.'][dodge++ % 2], 2400); return; }
    toast('아직 안 나온 카드예요'); return;
  }
  sfx('page');
  const c = L.cardData(C, id), a = S.album[id];
  const leg = c.grade === 'legendary';
  const rq = C.album_screen.legendary_reward_check;
  const ans = S.rewardCheck[id];
  sheet(`
    <h3>${esc(c.name_ko)} <button class="x" data-close>×</button></h3>
    ${gradeTag(c.grade)}
    <div class="cardbox" style="width:180px">${leg ? '<div class="legend-glow"></div>' : ''}${cardHTML(c)}</div>
    <p style="text-align:center;color:var(--muted);font-size:13.5px;margin:12px 0 0">${a.count}번 받음 · 처음 받은 날 ${a.first}</p>
    ${id === 'la_dini' ? `<p style="text-align:center;font-family:Jua">LA DINI · ${esc(C.special_cards.la_dini.back_text)}</p><button class="btn" id="replayScene">처음 장면 다시 보기</button>` : ''}
    ${leg && rq.applies_to.includes(id) ? `<div class="reward"><div style="font-size:13.5px">${esc(C.album_screen.capture_notice)}</div>
      <b style="display:block;margin-top:6px">${esc(rq.question)}</b>
      <div class="twobtn"><button class="btn cream ${ans === true ? 'sel' : ''}" data-r="1">예</button><button class="btn cream ${ans === false ? 'sel' : ''}" data-r="0">아니오</button></div></div>` : ''}
    <div class="flist">${[...(a.fortunes || [])].filter((f) => f && L.isFilled(f.text)).reverse().map((f) => `<div><small>${f.day}</small>${esc(f.text)}</div>`).join('')}</div>`);
  $('#sheetIn').querySelectorAll('[data-r]').forEach((b) => (b.onclick = () => {
    S.rewardCheck[id] = b.dataset.r === '1'; save();
    $('#sheetIn').querySelectorAll('[data-r]').forEach((x) => x.classList.toggle('sel', x === b));
  }));
  const rs = $('#replayScene');
  if (rs) rs.onclick = async () => {
    closeSheet();
    const last = [...S.draws].reverse().find((d) => d.cardId === 'la_dini');
    await laDiniScene({ fortune: last?.fortuneText || '' }, true);
    stageOff();
  };
}
function sheet(html) {
  if (!$('#sheet').classList.contains('on')) pushHist();
  $('#sheetIn').innerHTML = html; $('#sheet').classList.add('on'); $('#sheetIn').scrollTop = 0;
  $('#sheetIn').querySelectorAll('[data-close]').forEach((x) => x.addEventListener('click', closeSheet));
}
function closeSheet() { $('#sheet').classList.remove('on'); }

// ================= 출석 달력 =================
let calMonth = null;
function renderCalTab() { $('#s-cal').innerHTML = '<div id="calBox"></div>'; renderCal(); }
function renderCal() {
  const t = today();
  calMonth ||= t.slice(0, 7);
  const { current, best } = L.streaks(S, t);
  const first = calMonth + '-01';
  const lead = L.dow(first);
  const [y, m] = calMonth.split('-').map(Number);
  const nDays = new Date(Date.UTC(y, m, 0)).getUTCDate();
  let cells = ['일', '월', '화', '수', '목', '금', '토'].map((w) => `<div class="w">${w}</div>`).join('');
  for (let i = 0; i < lead; i++) cells += '<div></div>';
  for (let d = 1; d <= nDays; d++) {
    const day = `${calMonth}-${String(d).padStart(2, '0')}`;
    const st = L.stampOf(S, day);
    cells += `<div class="d ${day === t ? 'today' : ''}">${d}${st ? (st === 'safety' ? '<span class="stamp safety">🕯️</span>' : `<span class="stamp ${st}"></span>`) : ''}</div>`;
  }
  const canNext = calMonth < t.slice(0, 7);
  $('#calBox').innerHTML = `
    <div class="h2">🏮 출석 달력 <small>연속 ${current}일 · 최고 ${best}일</small></div>
    <div class="monthbar"><button id="pm">‹</button><b>${y}년 ${m}월</b><button id="nm" ${canNext ? '' : 'style="visibility:hidden"'}>›</button></div>
    <div class="cal">${cells}</div>
    <div class="legend"><span><i class="stamp normal"></i>보통</span><span><i class="stamp shiny"></i>반짝</span><span><i class="stamp legendary"></i>전설</span><span>🕯️ 쉬어 간 날</span></div>
    <p class="fine cal-fine">빈칸은 그냥 쉰 날이에요.</p>`;
  const shift = (k) => { const d = new Date(Date.UTC(y, m - 1 + k, 1)); calMonth = d.toISOString().slice(0, 7); renderCal(); };
  $('#pm').onclick = () => shift(-1);
  $('#nm').onclick = () => canNext && shift(1);
}

// ================= 로로 소개 =================
function renderRoro() {
  const faces = ['front', 'face1', 'face2', 'face3', 'face4', 'face5'];
  const row = (k, v) => `<div class="prow"><b>${k}</b><span>${v}</span></div>`;
  const how = (icon, title, body) => `<div class="how"><i>${icon}</i><div><b>${title}</b><p>${body}</p></div></div>`;
  $('#s-roro').innerHTML = `
    <button class="back" id="roroBack">‹ 천막으로</button>
    <div class="roro-hero">
      <img class="roro" src="${roroPng('front')}" alt="로로" style="width:170px">
      <div><h2 class="jua">로로 <small>RORO</small></h2><p>이 천막의 주인. 루차도르 앵무새.</p></div>
    </div>
    <div class="bubble" style="max-width:none;margin:0 0 14px">"앵무새라고 부르지 마. <b>루차도르</b>라고 불러. 카드는 내가 섞고, 고르는 건 디니가 해. 그게 우리 천막 규칙이야."</div>
    <div class="faces">${faces.map((f) => `<img src="${roroImg(f)}" alt="">`).join('')}</div>
    <div class="profile">
      ${row('정체', '루차 리브레(멕시코 프로레슬링) 가면을 쓴 앵무새')}
      ${row('경력', '자칭 왕년의 레슬링 챔피언. 증거는 없음')}
      ${row('트레이드마크', '챔피언 벨트. 사실 버클이 병따개임')}
      ${row('좋아하는 것', '해바라기씨, 해먹 낮잠, 벨트 닦기, 디니가 오는 소리')}
      ${row('싫어하는 것', '"앵무새"라고 불리기. 가면 벗으라는 말')}
      ${row('친구', '뽈페 (투덜대지만 디니 편인 수호천사)')}
    </div>
    <div class="h2" style="font-size:20px;margin-top:22px">이 천막은 뭐 하는 곳이야?</div>
    <div class="hows">
      ${how('🃏', '하루 한 장, 운세 카드', '새벽 5시마다 새 카드가 와요. 기분을 고르고, 폰을 흔들고(버튼도 돼요), 엎어 놓은 4장 중 하나를 고르면 끝. 웃긴 운세, 오늘의 메뉴, 다정한 한 줄이 나와요.')}
      ${how('✨', '반짝 카드', '가끔 금빛 카드가 나와요. 나올 때마다 뽈페가 저녁을 사 줘요. 캡처해서 제작자에게 보여 주세요.')}
      ${how('🌈', '전설 카드', '전설 카드는 매우 희귀한 특별한 카드입니다. 뽑게 되면 아주 큰 행운이 따라올지도???')}
      ${how('🍺', '술 마신 날', '해장 메뉴까지 같이 골라 줘요.')}
      ${how('📒', '앨범과 편지', '카드 34장을 모아 보세요. 카드 7장을 받을 때마다 동네 사람에게서 편지가 와요.')}
      ${how('🏮', '출석', '연속으로 올수록 전설 카드가 조금씩 잘 나와요. 쉬어도 아무도 혼내지 않아요.')}
      ${how('🎱', '로로의 로또', '매주 번호 5세트를 골라 줘요. 재미로만!')}
      ${how('🕯️', '많이 힘든 날', '카드 대신, 디니를 가장 아끼는 사람에게 연락해 보라고 해요. 로로는 그 옆에 있을게요.')}
    </div>
    <p class="maker">이 천막을 누가 만들었냐고? …비밀이야.<br>힌트: 뽈페랑 많이 닮았대.</p>
    <button class="btn" id="roroGo">🃏 오늘 카드 뽑으러 가기</button>`;
  $('#roroBack').onclick = () => go('home');
  $('#roroGo').onclick = () => { audioInit(); askMotion(); go('today'); };
}

// ================= 통계 =================
function renderStats() {
  const t = today();
  const cards = S.draws.filter((d) => !d.isSafety);
  const { current, best } = L.streaks(S, t);
  const days = L.attendedDays(S).length;
  const ids = ALBUM_ORDER();
  const got = ids.filter((id) => S.album[id]).length;
  const byGrade = { normal: 0, shiny: 0, legendary: 0 };
  cards.forEach((d) => byGrade[d.grade] != null && byGrade[d.grade]++);
  const moodDays = {};
  for (const m of C.moods) moodDays[m.id] = new Set(S.draws.filter((d) => d.mood === m.id).map((d) => d.day)).size;
  const counts = {};
  cards.forEach((d) => (counts[d.cardId] = (counts[d.cardId] || 0) + 1));
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const bar = (n, max, color) => `<i class="bar"><i style="width:${max ? Math.max(4, (n / max) * 100) : 0}%;background:${color}"></i></i>`;
  const gMax = Math.max(1, ...Object.values(byGrade)), mMax = Math.max(1, ...Object.values(moodDays));
  const polpeDinners = byGrade.shiny;
  const firstDay = L.attendedDays(S)[0];
  $('#s-stats').innerHTML = `
    <div class="h2">📊 통계</div>
    <div class="streak">
      <div><b>${current}일</b>연속 출석</div><div><b>${best}일</b>최고 연속</div>
    </div>
    <div class="streak">
      <div><b>${cards.length}장</b>받은 카드</div><div><b>${got}/${ids.length}</b>앨범</div>
    </div>
    <div class="stat">
      <h4>등급별</h4>
      <div class="srow"><span>🃏 보통</span>${bar(byGrade.normal, gMax, '#e8752a')}<em>${byGrade.normal}</em></div>
      <div class="srow"><span>✨ 반짝</span>${bar(byGrade.shiny, gMax, '#f2c230')}<em>${byGrade.shiny}</em></div>
      <div class="srow"><span>🌈 전설</span>${bar(byGrade.legendary, gMax, 'linear-gradient(90deg,#ff7b7b,#ffd36b,#8cf08c,#6bd8ff,#c08bff)')}<em>${byGrade.legendary}</em></div>
    </div>
    <div class="stat">
      <h4>기분별 (고른 날)</h4>
      ${C.moods.map((m) => `<div class="srow"><span>${m.emoji} ${esc(m.label)}</span>${bar(moodDays[m.id], mMax, '#4fa3c7')}<em>${moodDays[m.id]}</em></div>`).join('')}
    </div>
    <div class="stat">
      <h4>제일 많이 뽑은 카드</h4>
      ${top.some(([id]) => L.cardData(C, id)) ? `<div class="top3">${top.filter(([id]) => L.cardData(C, id)).map(([id, n], i) => { const c = L.cardData(C, id); return `<button data-id="${id}"><img src="${imgOf(id) || 'img/cards/card_back.jpg'}" alt=""><span>${['🥇', '🥈', '🥉'][i]} ${esc(c.name_ko)}</span><small>${n}번</small></button>`; }).join('')}</div>` : '<p class="hint" style="text-align:left">아직 카드가 없어요.</p>'}
    </div>
    <div class="stat small">
      <div>🍽️ 뽈페가 사 준 저녁 <b>${polpeDinners}번</b></div>
      <div>🍲 해장 추천 받은 날 <b>${moodDays.drank || 0}일</b></div>
      <div>✉️ 받은 편지 <b>${S.lettersOpened.length}통</b></div>
      <div>🏕️ 천막에 온 날 <b>${days}일</b>${firstDay ? ` <small>(${+firstDay.slice(5, 7)}월 ${+firstDay.slice(8)}일부터)</small>` : ''}</div>
    </div>
    `;
  $('#s-stats').querySelectorAll('.top3 [data-id]').forEach((b) => (b.onclick = () => albumTap(b.dataset.id)));
}

// ================= 로로의 로또 =================
function renderLotto(line) {
  const t = today(), W = L.lottoWeek(t), LT = C.lotto;
  if (S.lotto.round !== W.round) { S.lotto = { round: W.round, sets: [] }; save(); }
  const full = S.lotto.sets.length >= LT.button.max_sets_per_week;
  if (!line) line = full ? LT.roro.done_lines[L.pickNotSame(LT.roro.done_lines.length, -1)] : '이번 주 번호, 받아 갈래? 내 깃털 걸고 골라 줄게.';
  const [, mm, dd] = W.saturday.split('-').map(Number);
  $('#s-lotto').innerHTML = `
    <div class="h2">${esc(LT.title)}</div>
    <div class="round"><b>${W.round}회</b><br><small>${mm}월 ${dd}일(토) 추첨</small></div>
    <div class="roro-wrap"><div class="bubble">${esc(line)}</div><img class="face" src="${roroImg(full ? 'face3' : 'face1')}" alt=""></div>
    <button class="btn" id="lotBtn" ${full ? 'disabled' : ''}>${esc(LT.button.label)} (${S.lotto.sets.length}/${LT.button.max_sets_per_week})</button>
    <div id="sets">${S.lotto.sets.map((s, i) => setHTML(s, W.round, i === S.lotto.sets.length - 1 && line && !full)).join('')}</div>
    ${S.lotto.sets.length ? `<div class="dinner" id="split"><img src="img/cards/polsal_fetish_icon.jpg" alt="뽈페"><div style="flex:1"><span id="splitLine">${esc(LT.polpe_split.lines[S.last.split ?? 0])}</span>
      <button class="copy" id="splitOk" style="display:block;margin-top:8px;background:var(--mustard);color:var(--ink)">${esc(LT.polpe_split.agree_button)}</button></div></div>` : ''}
    <p class="fine">${esc(LT.fun_notice)}</p>`;
  $('#lotBtn').onclick = () => {
    if (S.lotto.sets.length >= LT.button.max_sets_per_week) return;
    const rnd = (n) => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; };
    const name = LT.button.set_names[S.lotto.sets.length];
    S.lotto.sets.push({ name, numbers: L.lottoNumbers(rnd), createdAt: now() });
    const SL = LT.roro.set_lines, i = L.pickNotSame(SL.length, S.last.lotto ?? -1); S.last.lotto = i;
    S.last.split = L.pickNotSame(LT.polpe_split.lines.length, S.last.split ?? -1);
    save();
    renderLotto(SL[i]);
    for (let k = 0; k < 6; k++) setTimeout(() => sfx('lotto_ball', 0.5), 80 + k * 120);
  };
  const ok = $('#splitOk');
  if (ok) ok.onclick = () => {
    const A = LT.polpe_split.agree_lines, k = L.pickNotSame(A.length, S.last.agree ?? -1); S.last.agree = k; save();
    $('#splitLine').textContent = A[k]; ok.remove();
  };
  $('#s-lotto').querySelectorAll('[data-copy]').forEach((b) => (b.onclick = () => copy(b.dataset.copy)));
}
function setHTML(s, round, fresh) {
  const txt = `${round}회 ${s.name}세트: ${s.numbers.join(' ')}`;
  return `<div class="set"><span class="nm">${s.name}</span><div class="balls">${s.numbers.map((n, i) =>
    `<span class="ball ${L.ballColor(n)}" style="animation-delay:${fresh ? i * 0.12 : 0}s">${n}</span>`).join('')}</div>
    <button class="copy" data-copy="${esc(txt)}">${esc(C.lotto.copy.button)}</button></div>`;
}
async function copy(txt) {
  try { await navigator.clipboard.writeText(txt); }
  catch { const ta = document.createElement('textarea'); ta.value = txt; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); }
  toast('복사했어요: ' + txt);
}

// ================= 설정 =================
function renderSettings() {
  const st = S.settings, N = C.notifications;
  const times = [];
  for (let h = 18; h <= 23; h++) for (const m of ['00', '30']) if (!(h === 23 && m === '30')) times.push(`${h}:${m}`);
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const perm = 'Notification' in window ? Notification.permission : 'unsupported';
  sheet(`
    <h3>설정 <button class="x" data-close>×</button></h3>
    <div class="row"><div>${esc(N.toggle.label)}<small>카드를 안 뽑은 날만, 하루 한 번</small></div><button class="tog ${perm === 'granted' && st.notifications ? 'on' : ''}" id="tN"></button></div>
    <div class="row"><div>${esc(N.toggle.time_label)}</div><select id="tT">${times.map((x) => `<option ${x === st.notifyTime ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
    <div class="row"><div>${esc(C.draw_interaction.sound_settings.toggle.label)}<small>폰이 무음이면 소리가 안 나요</small></div><button class="tog ${st.sound ? 'on' : ''}" id="tS"></button></div>
    <div class="row"><div>배경음악<small>천막 음악, 로또 음악, 전설 카드 노래</small></div><button class="tog ${st.music !== false ? 'on' : ''}" id="tM"></button></div>
    ${perm === 'denied' || perm === 'unsupported' ? `<div class="tip">${/iPhone|iPad|iPod/.test(navigator.userAgent) ? '아이폰은 <b>홈 화면에 추가</b>한 뒤에 알림을 켤 수 있어요.' : '폰 설정에서 이 앱의 알림을 확인해 주세요.'}</div>` : ''}
    ${!standalone ? '<button class="btn cream" id="instBtn" style="margin-top:16px">📲 앱으로 설치하기</button>' : ''}
    <div class="row" style="border-bottom:0;padding-bottom:4px"><div>기록 백업<small>${st.lastBackup ? `마지막으로 내보낸 날 ${esc(st.lastBackup)}` : '폰을 바꾸거나 앱을 지워도 기록을 지킬 수 있어요'}</small></div></div>
    <div class="twobtn"><button class="btn cream" id="bkOut">📤 기록 내보내기</button><button class="btn cream" id="bkIn">📥 기록 불러오기</button></div>
    <input type="file" id="bkFile" accept=".json,application/json" hidden>
    <button class="btn ghost" id="quitBtn" style="color:var(--chili);border-color:#e3b3ae">🚪 나가기</button>
    <p class="small-note">※ 아이폰에서는 알림이 오지 않을 수 있어요.</p>
    <p class="small-note">기록은 이 폰에만 저장돼요. 가끔 ‘기록 내보내기’로 파일을 만들어 두세요.</p>`);
  $('#tN').onclick = async () => {
    const on = perm === 'granted' && st.notifications;
    if (on) { st.notifications = false; save(); setupNotify(); renderSettings(); return; }
    if (!('Notification' in window) || Notification.permission === 'denied') { st.notifications = false; save(); renderSettings(); return; }
    let p = Notification.permission;
    if (p === 'default') { try { p = await Notification.requestPermission(); } catch { p = 'denied'; } }
    st.notifications = p === 'granted';
    save(); setupNotify(); renderSettings();
  };
  $('#tT').onchange = (e) => { st.notifyTime = e.target.value; save(); setupNotify(); };
  $('#tS').onclick = () => { st.sound = !st.sound; save(); renderSettings(); };
  $('#tM').onclick = () => { st.music = st.music === false; st.musicDefaultV2 = true; save(); audioInit(); musicSync(); renderSettings(); };
  $('#instBtn')?.addEventListener('click', installGuide);
  $('#quitBtn').onclick = leaveNow;
  $('#bkOut').onclick = exportBackup;
  $('#bkIn').onclick = () => $('#bkFile').click();
  $('#bkFile').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) importBackup(f); };
}

// ---------- 기록 내보내기·불러오기 ----------
function exportBackup() {
  const json = JSON.stringify(L.makeBackup(S, now()), null, 1);
  const name = `loteria-backup-${today()}.json`;
  const download = () => {
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };
  const done = () => { S.settings.lastBackup = today(); save(); toast('기록 파일을 만들었어요', 2500); };
  try {
    const file = new File([json], name, { type: 'application/json' });
    if (navigator.canShare?.({ files: [file] })) {
      navigator.share({ files: [file], title: '로테리아 기록' }).then(done).catch((e) => { if (e?.name !== 'AbortError') { download(); done(); } });
      return;
    }
  } catch {}
  download(); done();
}
const sumLine = (m) => `카드 ${m.cards}장 · 출석 ${m.days}일 · 앨범 ${m.album}장 · 편지 ${m.letters}통${m.first ? `<br><small>${m.first} ~ ${m.last}</small>` : ''}`;
async function importBackup(file) {
  let text = '';
  try { if (file.size > 8e6) throw new Error('big'); text = await file.text(); } catch { sheet(`<h3>기록 불러오기 <button class="x" data-close>×</button></h3><p>파일을 읽을 수 없어요.</p>`); return; }
  const r = L.parseBackup(text, C);
  if (!r.ok) { sheet(`<h3>기록 불러오기 <button class="x" data-close>×</button></h3><p>${esc(r.error)}</p><button class="btn cream" data-close>닫기</button>`); return; }
  const cur = L.backupSummary(S);
  sheet(`<h3>기록 불러오기 <button class="x" data-close>×</button></h3>
    <div class="tip" style="margin-top:0"><b>파일</b><br>${sumLine(r.summary)}</div>
    <div class="tip"><b>지금 이 폰</b><br>${sumLine(cur)}</div>
    ${r.dropped ? `<p class="small">읽을 수 없는 기록 ${r.dropped}건은 건너뛰었어요.</p>` : ''}
    <button class="btn" id="bkMerge">합치기 (둘 다 살리기)</button>
    <button class="btn cream" id="bkOver">덮어쓰기 (파일 기록으로 바꾸기)</button>
    <button class="btn ghost" style="color:var(--ink);border-color:#cdbb94" data-close>취소</button>`);
  const finish = (msg) => { hubLine = null; calMonth = null; closeSheet(); go('home'); toast(msg, 3000); };
  const keepPrev = () => { try { localStorage.setItem(KEY + '_prev', JSON.stringify(S)); } catch {} };
  $('#bkMerge').onclick = () => { keepPrev(); S = L.mergeState(S, r.state, today()); save(); finish('기록을 합쳤어요'); };
  $('#bkOver').onclick = () => {
    sheet(`<h3>정말 덮어쓸까요? <button class="x" data-close>×</button></h3>
      <p>지금 이 폰의 기록(카드 ${cur.cards}장)이 파일 기록(카드 ${r.summary.cards}장)으로 바뀌어요.</p>
      <button class="btn" id="bkOver2">네, 덮어쓰기</button>
      <button class="btn cream" data-close>취소</button>`);
    $('#bkOver2').onclick = () => { keepPrev(); S = L.overwriteState(S, r.state, today()); save(); finish('기록을 불러왔어요'); };
  };
}

// ---------- 알림 ----------
async function mirrorForSW() {
  try {
    if (!('caches' in window)) return;
    const t = today();
    const c = await caches.open('dini-state');
    const old = await c.match('state.json').then((r) => r && r.json()).catch(() => null);
    await c.put('state.json', new Response(JSON.stringify({
      notifDay: old?.notifDay, lastMsg: old?.lastMsg,
      enabled: S.settings.notifications, time: S.settings.notifyTime,
      drawnDay: L.drawnToday(S, t) ? t : null, offset: DEV.offset,
      messages: C.notifications.messages,
    })));
  } catch {}
}
let notifyTimer = null;
function maybeAskNotify() {
  if (!S || S.notifAsked || !S.settings?.notifications) return;
  if (!('Notification' in window) || Notification.permission !== 'default') return;
  S.notifAsked = true;
  save();
  sheet(`<h3>하루 한 번 알림 <button class="x" data-close>×</button></h3>
    <p>카드를 아직 안 뽑은 날, 저녁에 로로가 한 번만 알려 줄게요.</p>
    <button class="btn" id="askNotif">알림 켜기</button>
    <button class="btn ghost" data-close style="color:var(--ink);border-color:#cdbb94">나중에</button>`);
  $('#askNotif').onclick = async () => {
    let p = 'denied';
    try { p = await Notification.requestPermission(); } catch {}
    S.settings.notifications = p === 'granted';
    save(); setupNotify(); closeSheet();
    if (p === 'granted') toast('알림을 켰어요', 2000);
  };
}
async function setupNotify() {
  clearTimeout(notifyTimer);
  if (!S.settings.notifications || !('Notification' in window) || Notification.permission !== 'granted') return;
  const reg = await navigator.serviceWorker?.ready.catch(() => null);
  try { if (reg?.periodicSync) await reg.periodicSync.register('dini-daily', { minInterval: 60 * 60 * 1000 }); } catch {}
  // 앱이 열려 있는 동안엔 직접 시간 맞춰 보낸다
  const { h, m } = L.kstClock(now());
  const [th, tm] = S.settings.notifyTime.split(':').map(Number);
  const ms = ((th * 60 + tm) - (h * 60 + m)) * 60000;
  if (ms > 0 && ms < 12 * 3600000) notifyTimer = setTimeout(() => sendNotify(reg), ms);
}
async function sendNotify(reg) {
  const t = today();
  if (L.drawnToday(S, t) || S.last.notifDay === t || !reg) return;
  const M = C.notifications.messages, i = L.pickNotSame(M.length, S.last.notif ?? -1);
  S.last.notif = i; S.last.notifDay = t; save();
  reg.showNotification('디니를 위한 로테리아', { body: M[i], icon: 'img/icon192.png', tag: 'dini-daily' });
}

// ---------- 개발 모드 ----------
// ---------- 테스트 패널 ----------
const clearToday = () => { const t = today(); S.draws = S.draws.filter((d) => d.day !== t); delete S.polpeGuard.day; save(); };
function setClock(iso) { DEV.offset = Date.parse(iso + '+09:00') - Date.now(); try { sessionStorage.setItem('dev_offset', DEV.offset); } catch {} }
function realClock() { DEV.offset = 0; sessionStorage.removeItem('dev_offset'); }
async function testDraw(cardId, mood = 'meh') {
  closeSheet(); clearToday(); go('today');
  const c = L.cardData(C, cardId);
  if (cardId === 'la_dini' && $('#tFirst')?.checked !== false) { S.laDiniFirstSeen = null; delete S.album.la_dini; }
  await runDraw(mood, null, { cardId, grade: c.grade, mood: c.moods ? (c.moods.includes(mood) ? mood : c.moods[0]) : mood, tier: 'base' });
}
function devPanel() {
  const ids = [...C.cards.map((c) => c.id), 'navidad', 'birthday', 'polpe', 'la_dini'];
  const opts = ids.map((id) => { const c = L.cardData(C, id); return `<option value="${id}">${c.number ? c.number + '. ' : '★ '}${esc(c.name_ko)}${c.grade === 'shiny' ? ' (반짝)' : c.grade === 'legendary' ? ' (전설)' : ''}</option>`; }).join('');
  const samples = LETTERS.filter((l) => L.isFilled(l.body));
  const d = new Date(now() + 9 * 3600000).toISOString().slice(0, 16);
  const B = (id, label, cls = 'cream') => `<button class="btn ${cls}" id="${id}" style="margin:6px 0;padding:11px;font-size:15px">${label}</button>`;
  const H = (t) => `<p style="font-family:Jua;margin:16px 0 4px;color:var(--chili)">${t}</p>`;
  sheet(`<h3>🧪 마스터 모드 <button class="x" data-close>×</button></h3>
    <p style="font-size:12.5px;color:var(--muted);margin:0">지금 시각(앱 기준) ${today()} · 기록 ${S.draws.length}건 · 카드 ${S.draws.filter((x) => !x.isSafety).length}장</p>
    ${H('카드 바로 뽑아 보기')}
    <div class="twobtn">${B('tN', '보통')}${B('tS', '반짝 ✨')}</div>
    <div class="twobtn">${B('tP', '뽈페 🌈')}${B('tD', '디니 카드 🌈')}</div>
    <label style="font-size:13px"><input type="checkbox" id="tFirst" checked> 디니 카드는 첫 등장 장면으로</label>
    <div class="row" style="gap:8px"><select id="tCard" style="flex:1">${opts}</select><button class="copy" id="tGo">이 카드 뽑기</button></div>
    ${B('tAgain', '오늘 카드 지우고 처음부터 (기분 고르기)', 'navy')}
    ${H('특별한 날')}
    <div class="twobtn">${B('tBday', '🎂 생일 3/15')}${B('tXmas', '🎄 크리스마스')}</div>
    ${H('힘든 날')}
    <div class="twobtn">${B('tSafe', '안전 카드')}${B('tTent', '조용한 천막')}</div>
    ${H('편지·삼촌 카드·말풍선')}
    ${samples.map((l) => `<button class="btn cream" data-letter="${l.no}" style="margin:6px 0;padding:10px;font-size:14.5px">✉️ ${esc(l.from)} (${L.letterOrdinal(LETTERS, l.no)}번째)</button>`).join('')}
    <div class="twobtn">${B('tUncle', '🎁 삼촌 카드 예시')}${B('tMile', '🎉 연속 출석 축하')}</div>
    <div class="twobtn">${B('tBack', '👋 복귀 인사')}${B('tNoti', '🔔 알림 문구')}</div>
    ${H('시간 바꾸기 (시간대 인사·날짜 확인)')}
    <div class="row" style="gap:8px"><input id="tTime" type="datetime-local" value="${d}" style="font:inherit;flex:1"><button class="copy" id="tSet">적용</button></div>
    ${B('tReal', '진짜 시각으로')}
    ${H('기록')}
    <div class="twobtn">${B('tSim', '지난 30일 기록 만들기')}${B('tAll', '앨범 전부 채우기')}</div>
    ${B('tLotto', '이번 주 로또 다시 받기')}
    ${B('tReset', '기록 전부 지우기', 'ghost" style="color:var(--chili);border-color:var(--chili);margin:6px 0')}
    ${B('tMasterOff', '마스터 모드 끄기', 'ghost" style="margin:6px 0')}
    <p style="font-size:12px;color:var(--muted)">주소 끝에 ?dev=1 을 붙여 연 화면에서만 켜져요. 저장되지 않아요.</p>`);
  const on = (id, f) => { const el = $('#' + id); if (el) el.onclick = f; };
  on('tN', () => testDraw(L.pick(C.cards.filter((c) => c.grade === 'normal')).id, 'happy'));
  on('tS', () => testDraw(L.pick(C.cards.filter((c) => c.grade === 'shiny')).id, 'happy'));
  on('tP', () => testDraw('polpe'));
  on('tD', () => testDraw('la_dini'));
  on('tGo', () => testDraw($('#tCard').value));
  on('tAgain', () => { clearToday(); closeSheet(); go('today'); });
  const dateCard = (iso, id) => { setClock(iso); clearToday(); delete S.legendaryLast[id]; S.navidadYears = []; save(); closeSheet(); go('today'); };
  on('tBday', () => dateCard(`${L.year(today()) + (L.monthDay(today()) > '03-15' ? 1 : 0)}-03-15T10:00:00`, 'birthday'));
  on('tXmas', () => dateCard(`${L.year(today())}-12-24T20:00:00`, 'navidad'));
  on('tSafe', () => { closeSheet(); go('today'); safety(); });
  on('tTent', () => { closeSheet(); audioInit(); quietTent(); });
  $('#sheetIn').querySelectorAll('[data-letter]').forEach((b) => (b.onclick = () => { closeSheet(); openLetter(LETTERS.find((l) => l.no === +b.dataset.letter), true); }));
  on('tUncle', async () => {
    closeSheet();
    stage(`<img class="face" src="${roroImg('face3')}" alt=""><div class="big" style="font-size:20px">이건 내 카드가 아니야. 내가 안 썼어.</div>`);
    await tap(400);
    stage(`<div class="unclecard"><h3>(예시) 생일 축하해</h3>여기에 삼촌이 쓴 말이 들어가요.\ncontent.json 의 uncle_cards 에 날짜·제목·내용을 넣으면 그날 카드 다음에 나와요.</div>`);
    await tap(600, '눌러서 닫기'); stageOff();
  });
  let mi = 0;
  on('tMile', async () => {
    closeSheet();
    const days = C.attendance.milestones.days;
    for (const m of days) {
      stage(`<div class="big">${m}일 연속</div><div class="bubble" style="color:var(--ink)">${esc(C.attendance.milestones.lines[m])}</div><img class="face" src="${roroImg('face2')}" alt="">`);
      await tap(400, days.indexOf(m) < days.length - 1 ? '눌러서 다음' : '눌러서 닫기');
    }
    stageOff();
  });
  on('tBack', () => {
    closeSheet(); go('home');
    const ls = C.attendance.comeback.lines;
    const b = $('#s-home .bubble'); if (b) b.textContent = ls[mi++ % ls.length];
    toast('복귀 인사 (연속이 끊긴 뒤 처음 열 때)');
  });
  on('tNoti', async () => {
    const M = C.notifications.messages, msg = L.pick(M);
    if ('Notification' in window && Notification.permission === 'default') await Notification.requestPermission().catch(() => {});
    const reg = await navigator.serviceWorker?.getRegistration().catch(() => null);
    if (reg && Notification.permission === 'granted') reg.showNotification('디니를 위한 로테리아', { body: msg, icon: 'img/icon192.png' });
    else toast('🔔 ' + msg, 3500);
  });
  on('tSet', () => { const v = $('#tTime').value; if (v) setClock(v + ':00'); closeSheet(); go('today'); });
  on('tReal', () => { realClock(); closeSheet(); go('today'); });
  on('tSim', () => {
    const t = today(), moods = ['happy', 'meh', 'tired', 'drank'];
    for (let i = 30; i >= 1; i--) {
      const day = L.addDays(t, -i);
      if (Math.random() < 0.15 || S.draws.some((x) => x.day === day)) continue;
      const m = L.pick(moods);
      const ch = L.chooseCard(S, C, day, m);
      if (ch.cardId === 'la_dini') continue;
      L.commitDraw(S, C, day, ch, m === 'tired' ? 'little' : null);
    }
    S.draws.sort((a, b) => a.day.localeCompare(b.day));
    save(); closeSheet(); toast('지난 30일 기록을 만들었어요'); go(tab);
  });
  on('tAll', () => {
    const t = today();
    for (const id of ids) if (!S.album[id]) {
      const c = L.cardData(C, id);
      const f = id === 'la_dini' ? L.laDiniFortune(S, C) : id === 'birthday' ? c.fortune : c.fortunes[0];
      S.album[id] = { first: t, count: 1, fortunes: [{ day: t, text: f }] };
      if (id === 'la_dini') S.laDiniFirstSeen = t;
    }
    save(); closeSheet(); go('album'); toast('앨범을 다 채웠어요 (기록·달력은 그대로)');
  });
  on('tLotto', () => { S.lotto = { round: null, sets: [] }; save(); closeSheet(); go('lotto'); });
  on('tMasterOff', () => { try { sessionStorage.removeItem('dev_offset'); } catch {} location.href = location.pathname; });
  on('tReset', () => {
    // 되돌릴 수 없어서 두 번 확인한다
    if (!confirm('기록을 전부 지울까요?')) return;
    if (!confirm('정말 전부 지워요? 되돌릴 수 없어요.\n(먼저 설정에서 ‘기록 내보내기’를 해 두는 걸 권해요)')) return;
    localStorage.removeItem(KEY); S = load(); save(); closeSheet(); go('today');
  });
}
function checkPlaceholders() {
  const found = [];
  const walk = (o, p) => {
    if (typeof o === 'string') { if (L.PLACEHOLDER.test(o)) found.push(p); }
    else if (o && typeof o === 'object') for (const k in o) walk(o[k], p + '.' + k);
  };
  walk(C, 'content'); walk(LETTERS.filter((l) => !L.isFilled(l.body)).map((l) => l.no), 'letters(빈 번호)');
  console.warn(`[자리표시자] ${found.length}곳은 숨기거나 기본값으로 처리됨`, found);
  const bad = [];
  const scan = (o, p) => { if (typeof o === 'string') { if (L.FORBIDDEN.test(o)) bad.push(p); } else if (o && typeof o === 'object') for (const k in o) scan(o[k], p + '.' + k); };
  scan({ n: C.notifications, g: C.greetings, l: C.lotto, a: C.attendance, letters: LETTERS }, '');
  if (bad.length) console.error('[금지어] 발견', bad);
}

// ---------- 앱으로 설치하기 안내 ----------
let installEvt = null;
const INSTALL_LATER = 'dini_install_later';
const installLaterOn = () => { try { return sessionStorage.getItem(INSTALL_LATER) === '1'; } catch { return false; } };
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
function hideInstallCard() { const el = $('#installCard'); if (el) el.hidden = true; }
function showInstallCard(mode) {
  if (isStandalone() || installLaterOn()) return;
  const el = $('#installCard'); if (!el) return;
  const ios = mode === 'ios';
  const go = $('#installGo'), guide = $('#installGuide');
  if (go) go.hidden = ios;
  if (guide) guide.hidden = !ios;
  el.hidden = false;
}
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; showInstallCard('android'); });
addEventListener('appinstalled', () => { installEvt = null; hideInstallCard(); toast('앱으로 설치됐어요! 홈 화면에서 열어 보세요', 3000); });
function offerIosInstall() {
  if (isStandalone() || installLaterOn() || installEvt) return;
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  if (!ios || !/Safari/i.test(ua) || /CriOS|FxiOS|EdgiOS|OPiOS|KAKAOTALK|Instagram|NAVER|FBAN|FBAV|Line\//i.test(ua)) return;
  showInstallCard('ios');
}
$('#installGo')?.addEventListener('click', async () => {
  const e = installEvt; if (!e) return;
  installEvt = null;
  try { await e.prompt(); await e.userChoice; } catch {}
  hideInstallCard();
});
$('#installLater')?.addEventListener('click', () => {
  try { sessionStorage.setItem(INSTALL_LATER, '1'); } catch {}
  hideInstallCard();
});
function installGuide() {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const kakao = /KAKAOTALK/i.test(ua), inapp = kakao || /Instagram|NAVER|FBAN|FBAV|Line\//i.test(ua);
  const steps = (arr) => `<ol class="steps">${arr.map((s) => `<li>${s}</li>`).join('')}</ol>`;
  let body;
  if (isStandalone()) body = '<p class="ok">✅ 이미 앱으로 설치돼 있어요. 홈 화면의 디니 로테리아 아이콘으로 열면 돼요.</p>';
  else if (inapp) body = `<p>지금은 ${kakao ? '카카오톡' : '다른 앱'} 안에서 열려 있어서 바로 설치가 안 돼요. 먼저 ${ios ? '사파리로' : '크롬으로'} 열어 주세요.</p>` +
    steps([`화면 오른쪽 아래(또는 위) <b>⋯</b> 버튼 누르기`, `<b>다른 브라우저로 열기</b> 누르기`, `${ios ? '사파리' : '크롬'}에서 열리면 이 안내를 다시 보기`]);
  else if (ios) body = '<p>아이폰은 <b>사파리</b>에서 이렇게 설치해요.</p>' +
    steps(['화면 아래 가운데 <b>공유 버튼</b>(네모에서 화살표가 위로 나온 모양) 누르기', '목록을 내려서 <b>홈 화면에 추가</b> 누르기', '오른쪽 위 <b>추가</b> 누르기', '홈 화면에 생긴 <b>디니 로테리아</b> 아이콘으로 열기']) +
    '<p class="small">홈 화면에서 열면 흔들기 권한·알림을 켤 수 있고, 앨범과 출석 기록도 안전하게 남아요.</p>';
  else body = (installEvt ? '<button class="btn" id="doInstall">📲 지금 바로 설치하기</button><p class="small">버튼이 안 되면 아래 방법으로 해 주세요.</p>' : '') +
    steps(['크롬 오른쪽 위 <b>⋮</b> 버튼 누르기', '<b>앱 설치</b> 또는 <b>홈 화면에 추가</b> 누르기', '<b>설치</b> 누르기', '홈 화면에 생긴 <b>디니 로테리아</b> 아이콘으로 열기']);
  sheet(`<h3>📲 앱으로 설치하기 <button class="x" data-close>×</button></h3>
    <p>설치하면 진짜 앱처럼 홈 화면 아이콘으로 열리고, 인터넷이 없어도 열려요.</p>${body}`);
  const b = $('#doInstall');
  if (b) b.onclick = async () => { const e = installEvt; if (!e) return; e.prompt(); const r = await e.userChoice.catch(() => null); if (r?.outcome === 'accepted') { closeSheet(); } };
}

// ---------- 뒤로가기 ----------
function handleBack() {
  if ($('#sheet').classList.contains('on')) return closeSheet();
  if (stageEl().classList.contains('on')) { if (STAGE_BACK) STAGE_BACK(); return; } // 카드 섞기·뽑기 중엔 무시
  if (subBack) { const f = subBack; subBack = null; return f(); }
  if (tab !== 'home') { let prev = tabStack.pop(); while (prev === tab) prev = tabStack.pop(); return go(prev || 'home', { back: true }); }
  leaveNow();
}

// ---------- 나가기 ----------
// 확인·작별 없이 바로 닫는다. 일반 탭은 브라우저가 닫기를 막으면 화면을 그대로 둔다.
// 설치한 안드로이드 앱은 가드를 다시 쌓지 않고 뒤로 넘겨, 시스템이 앱을 닫게 한다.
let exiting = false, leaveSteps = 0;
function leaveNow() {
  closeSheet();
  try { window.close(); } catch {}
  const androidApp = isStandalone() && /Android/i.test(navigator.userAgent);
  if (!androidApp || exiting) return;
  exiting = true;
  leaveSteps = 0;
  try { history.back(); } catch {}
}

// ---------- 시작 화면 (천막 들어가기) ----------
// 폰 브라우저는 한 번 눌러야 소리를 낼 수 있어서, 들어가는 버튼으로 음악을 시작한다
const ENTER_LINES = ['오늘도 왔네! 천막 불 켜 놨어.', '어서 와, 디니. 카드 섞어 놓고 기다렸어.', '로로가 벨트 닦으면서 기다리는 중.', '오늘 천막은 디니 자리부터 비워 놨어.'];
function splash() {
  // 오늘 이미 들어왔으면 건너뛴다 (하루 첫 방문에만 '천막 들어가기')
  if (S.seenSplash && S.splashDay === today()) return Promise.resolve();
  return new Promise((done) => {
    const first = !S.seenSplash, md = L.monthDay(today());
    const label = md === '03-15' ? '🎂 생일 천막 들어가기' : md === '12-24' || md === '12-25' ? '🎄 크리스마스 천막 들어가기' : '🏮 천막 들어가기';
    const sub = first ? '처음 왔구나! 로로가 천막 불 켜 놓고 기다렸어.' : L.pick(ENTER_LINES);
    stage(`<div class="splash">
        <img src="img/home.jpg" alt="" draggable="false">
        <div class="sp-top"><h1 class="jua">디니를 위한<br>로테리아</h1><small>LOTERÍA PARA DINI</small></div>
        <div class="sp-bottom"><p>${esc(sub)}</p><button class="btn" id="enterBtn">${label}</button><span>🔊 효과음이 나와요 · 배경음악은 설정에서 끌 수 있어요</span>${isStandalone() ? '' : '<button class="sp-install" id="spInstall">📲 앱으로 설치하는 법</button>'}</div>
      </div>`, 'splash-stage');
    $('#spInstall')?.addEventListener('click', (e) => { e.stopPropagation(); installGuide(); });
    $('#enterBtn').onclick = (e) => {
      e.stopPropagation();
      audioInit(); askMotion(); SFX.ctx?.resume?.(); musicSync();
      S.seenSplash = true; S.splashDay = today(); save(); pushHist();
      const sp = $('.splash'); sp.classList.add('out');
      setTimeout(() => { stageOff(); done(); }, 450);
    };
  });
}

// ---------- 시작 ----------
async function boot() {
  offerIosInstall();
  decorate();
  const [c, l] = await Promise.all([fetch('data/content.json').then((r) => r.json()), fetch('data/letters.json').then((r) => r.json())]);
  C = c; LETTERS = l.letters;
  S = load(); save();
  try { navigator.storage?.persist?.(); } catch {}
  document.querySelectorAll('nav button').forEach((b) => (b.onclick = () => { if (!busy) go(b.dataset.tab); }));
  $('#gearBtn').onclick = () => !busy && renderSettings();
  $('#exitHdr').onclick = () => !busy && leaveNow();
  $('#sheet').onclick = (e) => { if (e.target.id === 'sheet') closeSheet(); };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('#sheet').classList.contains('on')) closeSheet(); });
  $('#polpe').onclick = polpeTap;
  if (DEV.on) { window.__dev = { DEV, get S() { return S; }, set S(v) { S = v; }, go, save, L, C, MUSIC, SFX };
    $('#dev').style.display = 'grid'; $('#dev').onclick = () => !busy && devPanel(); checkPlaceholders(); }
  // 버튼을 누르면 '톡' (카드 고르기·무대는 따로 소리가 있어서 뺌)
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button, a.btn');
    if (!b || b.closest('#stage') || b.classList.contains('pc') || b.classList.contains('slot')) return;
    audioInit(); sfx('tap', 0.45);
  }, true);
  // 아이폰은 손으로 한 번 눌러야 소리를 낼 수 있다 → 첫 터치에 음악 맞추기
  document.addEventListener('pointerdown', () => { audioInit(); if (!busy) musicSync(); }, { once: true });
  document.addEventListener('visibilitychange', () => { if (!SFX.ctx) return; document.hidden ? SFX.ctx.suspend() : SFX.ctx.resume(); });
  go('home');
  tabStack = [];
  // 폰의 뒤로가기 → 이전 단계로. 홈에서는 확인 없이 나가기 (안드로이드 앱은 가드를 넘긴다)
  try { history.replaceState({ lot: 0 }, ''); history.pushState({ lot: 1 }, ''); } catch {}
  // 브라우저는 손으로 누르기 전에 쌓은 기록은 뒤로가기에서 건너뛰므로, 첫 터치에 한 칸 더 쌓는다
  document.addEventListener('pointerdown', pushHist, { once: true });
  addEventListener('popstate', () => {
    if (exiting) {
      // 우리가 쌓은 기록이면 한 칸 더 뒤로 가서 안드로이드가 앱을 닫게 한다
      if (leaveSteps < 12 && history.state && history.state.lot != null) {
        leaveSteps++;
        try { history.back(); } catch {}
      }
      return;
    }
    handleBack();
    if (!exiting) pushHist();
  });
  // ---- 새벽 5시가 지나면(앱을 켜 둔 채여도) 새 하루 화면으로
  let shownDay = today(), swUpdated = false;
  const idle = () => !busy && !stageEl().classList.contains('on') && !$('#sheet').classList.contains('on') && !exiting;
  const dayCheck = () => {
    if (!idle()) return;
    if (swUpdated) { location.reload(); return; }
    if (today() === shownDay) return;
    shownDay = today(); hubLine = null; calMonth = null;
    go(tab === 'roro' ? 'home' : tab, { back: true });
    toast('새 하루가 시작됐어요 · 오늘 카드가 와 있어요', 3000);
  };
  setInterval(dayCheck, 15000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) dayCheck(); });
  addEventListener('focus', dayCheck); addEventListener('pageshow', dayCheck);
  window.__dayCheck = dayCheck;
  splash().then(() => { if (L.dateCardFor(S, today())) go('today'); else musicSync(); });
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    // 새 버전이 받아지면 조용히 새로 고친다 (처음 설치할 때는 그대로). 보고 있는 화면이 끝난 뒤에.
    const hadCtl = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadCtl) { swUpdated = true; dayCheck(); } });
    navigator.serviceWorker.register('sw.js').then((reg) => {
      setupNotify();
      const kick = () => reg.active?.postMessage({ type: 'cache-cards' });
      navigator.serviceWorker.ready.then(kick).catch(() => {});
      document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
    }).catch(() => {});
  }
}
boot();
