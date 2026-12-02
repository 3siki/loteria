// 디니를 위한 로테리아 — 순수 로직 (브라우저·node 테스트 공용)
// 날짜는 모두 'YYYY-MM-DD' 문자열. 하루 경계 = 한국 시간 새벽 5시.

const DAY = 86400000;
const KST = 9 * 3600000;

export const PLACEHOLDER = /\[삼촌이 채울 부분/;
export const isFilled = (s) => typeof s === 'string' && s.trim() !== '' && !PLACEHOLDER.test(s);

// ---------- 날짜 ----------
export function appDay(now = Date.now()) {
  const t = new Date(+now + KST - 5 * 3600000);
  return t.toISOString().slice(0, 10);
}
export function kstClock(now = Date.now()) {
  const t = new Date(+now + KST);
  return { h: t.getUTCHours(), m: t.getUTCMinutes() };
}
const toMs = (d) => Date.parse(d + 'T00:00:00Z');
export const addDays = (d, n) => new Date(toMs(d) + n * DAY).toISOString().slice(0, 10);
export const diffDays = (a, b) => Math.round((toMs(b) - toMs(a)) / DAY); // b - a
export const dow = (d) => new Date(toMs(d)).getUTCDay(); // 0=일
// 다음 새벽 5시(한국 시간)까지 남은 ms
export function msToNextDay(now = Date.now()) {
  const t = new Date(+now + KST - 5 * 3600000);
  const next = Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate() + 1);
  return next - (+now + KST - 5 * 3600000);
}
export const monthDay = (d) => d.slice(5);
export const year = (d) => +d.slice(0, 4);

// ---------- 공통 ----------
export function pick(arr, rng = Math.random) {
  return arr.length ? arr[Math.floor(rng() * arr.length)] : undefined;
}
// 0..n-1 중 within일 안에 안 쓴 번호. 다 걸리면 제일 오래전에 쓴 것.
export function pickIdx(n, hist, keyOf, today, within, rng = Math.random) {
  const free = [];
  let oldest = 0, oldestAge = -1;
  for (let i = 0; i < n; i++) {
    const last = hist[keyOf(i)];
    const age = last == null ? Infinity : diffDays(last, today);
    if (age >= within) free.push(i);
    if (age > oldestAge) { oldestAge = age; oldest = i; }
  }
  return free.length ? pick(free, rng) : oldest;
}
// 바로 전과 다른 번호
export function pickNotSame(n, prev, rng = Math.random) {
  if (n <= 1) return 0;
  let i;
  do { i = Math.floor(rng() * n); } while (i === prev);
  return i;
}
// '[삼촌이 채울 부분' 이 들어 있는 칸은 고르지도, 보여 주지도 않는다
export function filledIndices(arr) {
  const out = [];
  for (let i = 0; i < (arr ? arr.length : 0); i++) if (isFilled(arr[i])) out.push(i);
  return out;
}
export function pickFilled(arr, hist, keyOf, today, within, rng = Math.random) {
  const idx = filledIndices(arr);
  if (!idx.length) return -1;
  const free = [];
  let oldest = idx[0], oldestAge = -1;
  for (const i of idx) {
    const last = hist?.[keyOf(i)];
    const age = last == null ? Infinity : diffDays(last, today);
    if (!(age < within)) free.push(i);
    if (age > oldestAge) { oldestAge = age; oldest = i; }
  }
  const pool = free.length ? free : [oldest];
  return pool[Math.floor(rng() * pool.length)];
}
export const textAt = (arr, i) => (arr && Number.isInteger(i) && i >= 0 && isFilled(arr[i]) ? arr[i] : '');

// ---------- 상태 ----------
export function newState(today) {
  return {
    v: 2,
    startDay: today,
    settings: { notifications: true, notifyTime: '20:00', sound: true, music: true, musicDefaultV2: true },
    draws: [],            // {day,mood,tiredLevel,cardId,grade,fortuneIdx,warmIdx,menuIdx,fortuneText,isSafety,at}
    cardLastDrawn: {},
    legendaryLast: {},
    navidadYears: [],
    lineHistory: {},
    album: {},            // id → {first,count,fortunes:[{day,idx,text}]}
    laDiniFirstSeen: null,
    rewardCheck: {},
    lettersOpened: [],
    uncleCardsShown: [],
    attendance: { milestonesShown: [], comebackFor: null },
    lotto: { round: null, sets: [] },
    last: { greeting: null, notif: null, dinner: null },
    polpeGuard: { day: null, used: [] },
    splashDay: null,      // 천막 들어가기를 누른 날 (하루 첫 방문에만 보여 줌)
  };
}

// ---------- 출석 ----------
export function attendedDays(S) {
  return [...new Set(S.draws.map((d) => d.day))].sort();
}
export function streaks(S, today) {
  const days = attendedDays(S);
  const set = new Set(days);
  let best = 0, run = 0, prev = null;
  for (const d of days) {
    run = prev && diffDays(prev, d) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  let cur = 0;
  let d = set.has(today) ? today : addDays(today, -1);
  while (set.has(d)) { cur++; d = addDays(d, -1); }
  return { current: cur, best };
}
// 그날 도장: legendary > shiny > normal > safety
export function stampOf(S, day) {
  const rs = S.draws.filter((d) => d.day === day);
  if (!rs.length) return null;
  const rank = { legendary: 3, shiny: 2, normal: 1 };
  let best = 'safety', r = 0;
  for (const x of rs) if (!x.isSafety && rank[x.grade] > r) { r = rank[x.grade]; best = x.grade; }
  return best;
}
// 연속이 끊긴 뒤 처음 열었나 (오늘 아직 기록 없음 + 마지막 출석이 그제 이전)
export function needsComeback(S, today) {
  const days = attendedDays(S);
  if (!days.length) return false;
  const last = days[days.length - 1];
  if (last === today) return false;
  return diffDays(last, today) >= 2 && S.attendance.comebackFor !== last;
}
export function dueMilestone(S, today, milestones) {
  const { current } = streaks(S, today);
  const shown = S.attendance.milestonesShown;
  const ms = milestones.filter((m) => current >= m && !shown.includes(m));
  return ms.length ? Math.max(...ms) : null;
}

// ---------- 추첨 ----------
const TIER_RATE = {
  legendary: { base: 0.02, tired: 0.07, heavy_week: 0.12 },
};
export function isHeavyWeek(S, today) {
  // 오늘 고른 😮‍💨 포함 (오늘 기록 전이라 1일 더함)
  const from = addDays(today, -6);
  const days = new Set(
    S.draws.filter((d) => d.mood === 'tired' && d.day >= from && d.day < today).map((d) => d.day)
  );
  return days.size + 1 >= 3;
}
export function legendaryReady(S, id, today) {
  const last = S.legendaryLast[id];
  return last == null || diffDays(last, today) >= 30;
}
// 앱을 열자마자 나오는 날짜 카드 (이미 오늘 카드 받았으면 null)
export function dateCardFor(S, today) {
  if (drawnToday(S, today)) return null;
  const md = monthDay(today);
  if (md === '03-15' && legendaryReady(S, 'birthday', today)) return 'birthday';
  // 12-24와 12-25는 각각 그날 첫 뽑기에서 반드시. 24일에 받았어도 25일에 다시 나온다.
  if (md === '12-24' || md === '12-25') return 'navidad';
  return null;
}
export function drawnToday(S, today) {
  return S.draws.find((d) => d.day === today && !d.isSafety) || null;
}

// ---------- 카드 고르기 ----------
// 최근 이 날수 안에 본 카드는 가능하면 피한다 (예전: 보통 3일, 반짝 7일)
export const RECENT_DAYS = 7;
// 고른 기분의 카드가 모자랄 때 빌려 오는 이웃 기분
export const BORROW = { happy: ['meh'], meh: ['happy', 'tired'], tired: ['meh'], drank: ['meh', 'happy'] };
export function recentCardIds(S, today, days = RECENT_DAYS) {
  const ids = new Set();
  for (const d of S.draws) if (!d.isSafety && d.cardId && d.day <= today && diffDays(d.day, today) < days) ids.add(d.cardId);
  return ids;
}
// 한 장 고르기 (상태는 안 바꿈). exclude = 같은 판에서 이미 나온 카드(겹침 방지)
export function chooseCard(S, C, today, mood, rng = Math.random, force = null, exclude = new Set()) {
  const date = dateCardFor(S, today);
  if (date) return { cardId: date, grade: 'legendary', mood: null, tier: 'date' };

  let tier = 'base';
  if (mood === 'tired') tier = isHeavyWeek(S, today) ? 'heavy_week' : 'tired';
  // 연속 출석 보너스: 하루마다 +per_day (뽈페·디니), 상한 max
  const SB = C.draw_rules.streak_bonus;
  const streakDays = SB ? streaks(S, today).current : 0;
  let bonus = SB ? streakDays * SB.per_day : 0;
  if (SB && SB.max != null) bonus = Math.min(bonus, SB.max);
  const legRate = TIER_RATE.legendary[tier] + bonus;

  if (force === 'polpe' || (!force && !exclude.has('polpe') && legendaryReady(S, 'polpe', today) && rng() < legRate))
    return { cardId: 'polpe', grade: 'legendary', mood, tier };
  if (force === 'la_dini' || (!force && !exclude.has('la_dini') && legendaryReady(S, 'la_dini', today) && rng() < legRate))
    return { cardId: 'la_dini', grade: 'legendary', mood, tier };

  const recent = recentCardIds(S, today);
  const free = (c) => !exclude.has(c.id) && !recent.has(c.id);
  const own = C.cards.filter((c) => c.moods.includes(mood));
  const shiny = own.filter((c) => c.grade === 'shiny' && free(c));
  let normal = own.filter((c) => c.grade === 'normal' && free(c));
  // 고를 카드가 4장 미만이면 이웃 기분 카드를 빌려 와서 같은 그림이 며칠 만에 또 나오지 않게 한다
  if (normal.length < 4) {
    const lend = C.cards.filter((c) => c.grade === 'normal' && !c.moods.includes(mood) && (BORROW[mood] || []).some((m) => c.moods.includes(m)) && free(c));
    normal = normal.concat(lend);
  }
  const rules = C.draw_rules || {};
  const unseenW = Math.max(1, Number(rules.unseen_weight) || 1);
  const borrowP = Number(rules.unseen_borrow) || 0;
  const collected = collectedIds(S);
  const fully = own.length > 0 && own.every((c) => collected.has(c.id));
  const neighbors = BORROW[mood] || [];
  const expand = (pool, grade) => {
    if (!fully && !(borrowP > 0 && rng() < borrowP)) return pool;
    const extra = [];
    for (const c of C.cards) {
      if (c.grade !== grade || !free(c) || collected.has(c.id) || c.moods.includes(mood)) continue;
      if (fully || c.moods.some((m) => neighbors.includes(m))) extra.push(c);
    }
    return extra.length ? pool.concat(extra) : pool;
  };
  const shinyRate = rules.shiny_rate[tier];
  let card;
  const wantShiny = force === 'shiny' || (!force && rng() < shinyRate);
  // 반짝 확률은 그대로. 없는 카드 가중은 이미 고른 등급 안에서만.
  if (wantShiny && shiny.length) card = weightedPick(expand(shiny, 'shiny'), collected, unseenW, rng);
  else card = weightedPick(expand(normal, 'normal'), collected, unseenW, rng) || weightedPick(shiny, collected, unseenW, rng) || leastRecent(S, C.cards.filter((c) => c.moods.includes(mood) && !exclude.has(c.id))) || leastRecent(S, C.cards.filter((c) => !exclude.has(c.id)));
  return { cardId: card.id, grade: card.grade, mood, tier };
}
function collectedIds(S) {
  const ids = new Set();
  const album = S.album;
  if (album && typeof album === 'object') {
    for (const [id, a] of Object.entries(album)) if (a && a.count > 0) ids.add(id);
  }
  return ids;
}
function weightedPick(pool, collected, weight, rng) {
  if (!pool || !pool.length) return undefined;
  let total = 0;
  const ws = new Array(pool.length);
  for (let i = 0; i < pool.length; i++) {
    const ww = collected.has(pool[i].id) ? 1 : weight;
    ws[i] = ww;
    total += ww;
  }
  let r = rng() * total;
  for (let i = 0; i < pool.length; i++) {
    r -= ws[i];
    if (r < 0) return pool[i];
  }
  return pool[pool.length - 1];
}
function leastRecent(S, pool) {
  return [...pool].sort((a, b) => (S.cardLastDrawn[a.id] || '').localeCompare(S.cardLastDrawn[b.id] || ''))[0];
}
// 엎어 놓은 4장을 미리 정해 둔다. 디니가 고른 칸이 그대로 오늘의 카드가 된다.
// 칸마다 같은 확률로 굴리고(고른 칸의 확률 = 예전 한 장 뽑기 확률), 같은 카드는 한 판에 두 번 안 나온다.
export function chooseCandidates(S, C, today, mood, rng = Math.random, force = null, n = 4) {
  const date = dateCardFor(S, today);
  if (date || (force && force !== 'shiny')) {
    const one = chooseCard(S, C, today, mood, rng, force);
    return Array.from({ length: n }, () => ({ ...one }));
  }
  const out = [], used = new Set();
  for (let i = 0; i < n; i++) {
    const ch = chooseCard(S, C, today, mood, rng, force, used);
    used.add(ch.cardId); out.push(ch);
  }
  return out;
}
// 하루 쉬는 날: 오늘 '많이 힘든 날' 안전 카드가 나왔고 카드는 아직 안 뽑았나
export function restedToday(S, today) {
  return !drawnToday(S, today) && S.draws.some((d) => d.day === today && d.isSafety);
}

export function cardData(C, id) {
  const c = C.cards.find((x) => x.id === id);
  if (c) return { ...c, number: C.cards.indexOf(c) + 1 };
  const s = C.special_cards[id];
  if (!s) return null;
  return { ...s, id, grade: 'legendary', number: id === 'navidad' ? 31 : null };
}

// 디니 카드 운세 칸: 그날까지의 기록으로
const NATIVE = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉'];
const TENS = ['', '열', '스무', '서른', '마흔', '쉰', '예순', '일흔', '여든', '아흔'];
export function countWord(n) {
  if (n >= 100 || n <= 0) return `${n}번`;
  const t = Math.floor(n / 10), o = n % 10;
  let w = (t === 2 && o ? '스물' : TENS[t]) + NATIVE[o];
  return `${w} 번`;
}
export function laDiniFortune(S, C, today) {
  const T = C.special_cards.la_dini.record_lines;
  const fill = (s, o) => s.replace(/\{(\w+)\}/g, (_, k) => o[k] ?? '');
  const cards = S.draws.filter((d) => !d.isSafety && d.cardId !== 'la_dini');
  const lines = [];
  // 가장 많이 뽑은 카드 (두 번째는 3번 이상일 때만)
  const counts = {};
  for (const d of cards) counts[d.cardId] = (counts[d.cardId] || 0) + 1;
  const top = Object.entries(counts).filter(([id]) => C.cards.some((c) => c.id === id)).sort((a, b) => b[1] - a[1]);
  top.slice(0, 2).forEach(([id, n], i) => {
    if (i === 0 ? n >= 2 : n >= 3) lines.push(fill(T.top_card, { card: cardData(C, id).name_ko, n: countWord(n) }));
  });
  const shiny = cards.filter((d) => d.grade === 'shiny').length;
  if (shiny) lines.push(fill(T.shiny, { n: countWord(shiny) }));
  const polpe = cards.filter((d) => d.cardId === 'polpe').length;
  if (polpe) lines.push(fill(T.polpe, { n: countWord(polpe) }));
  const drankDays = new Set(S.draws.filter((d) => d.mood === 'drank').map((d) => d.day)).size;
  if (drankDays) lines.push(fill(T.drank, { n: countWord(drankDays) }));
  if (S.draws.some((d) => d.mood === 'tired')) lines.push(T.tired);
  if (S.draws.some((d) => { if (!d.at) return false; const h = kstClock(d.at).h; return h >= 23 || h < 5; })) lines.push(T.late);
  const { best } = streaks(S, today);
  if (best >= 7) lines.push(fill(T.streak, { n: best }));
  const kept = lines.slice(0, 4);
  const days = new Set([...attendedDays(S), today]).size;
  if (days <= 3) kept.push(T.early);
  else {
    const first = attendedDays(S)[0];
    kept.push(days >= 30 && first
      ? fill(T.since, { date: `${+first.slice(5, 7)}월 ${+first.slice(8)}일`, n: countWord(days) })
      : fill(T.days, { n: countWord(days) }));
  }
  return kept.join('\n');
}

// 문장 고르기 + 상태 반영. 반환: 화면에 쓸 결과
export function commitDraw(S, C, today, choice, tiredLevel = null, rng = Math.random, now = Date.now()) {
  const { cardId, grade } = choice;
  const c = cardData(C, cardId);
  const H = S.lineHistory;
  const rec = { day: today, mood: choice.mood, tiredLevel, cardId, grade, isSafety: false, at: now };
  let fortune = '', warm = '', menu = '';

  if (cardId === 'birthday') {
    fortune = c.fortune; menu = c.menu; warm = c.warm_line;
  } else if (cardId === 'la_dini') {
    // 2026-12-01 대표 결정: 기록 줄 없이 축복 문구만
    const BL = c.blessing_lines || [];
    const bi = pickFilled(BL, H, (i) => `la_dini:b:${i}`, today, 60, rng);
    if (bi >= 0) { H[`la_dini:b:${bi}`] = today; fortune = BL[bi]; }
    else fortune = laDiniFortune(S, C, today);
    rec.fortuneText = fortune;
    const W = c.warm_lines || [];
    const wi = pickFilled(W, H, (i) => `la_dini:w:${i}`, today, 60, rng);
    if (wi >= 0) { H[`la_dini:w:${wi}`] = today; rec.warmIdx = wi; warm = W[wi]; }
  } else {
    const fi = pickFilled(c.fortunes, H, (i) => `${cardId}:f:${i}`, today, 60, rng);
    const wi = pickFilled(c.warm_lines, H, (i) => `${cardId}:w:${i}`, today, 60, rng);
    const mi = pickFilled(c.menus, H, (i) => `${cardId}:m:${i}`, today, 14, rng);
    if (fi >= 0) H[`${cardId}:f:${fi}`] = today;
    if (wi >= 0) H[`${cardId}:w:${wi}`] = today;
    if (mi >= 0) H[`${cardId}:m:${mi}`] = today;
    Object.assign(rec, { fortuneIdx: fi, warmIdx: wi, menuIdx: mi });
    fortune = textAt(c.fortunes, fi); warm = textAt(c.warm_lines, wi); menu = textAt(c.menus, mi);
  }

  // 🍺 술 마신 날: 해장 추천 (14일 반복 금지)
  let hangover = '';
  const HM = C.hangover?.menus || [];
  if (choice.mood === 'drank' && HM.length) {
    const hi = pickFilled(HM, H, (i) => `hangover:${i}`, today, 14, rng);
    if (hi >= 0) { H[`hangover:${hi}`] = today; rec.hangoverIdx = hi; hangover = HM[hi]; }
    menu = ''; // 술 마신 날은 해장 메뉴만 보여 준다 (카드 기본 메뉴는 숨김)
  }

  // 로로 한마디: 보통·반짝 = 기분별 소개, 뽈페·크리스마스 = 반응
  let roro = null;
  if (c.roro_reactions) {
    const ri = pickFilled(c.roro_reactions, H, (i) => `${cardId}:r:${i}`, today, 10, rng);
    if (ri >= 0) { H[`${cardId}:r:${ri}`] = today; roro = c.roro_reactions[ri]; }
  } else if (grade !== 'legendary' && choice.mood) {
    const intros = C.roro[choice.mood].intros;
    const ri = pickFilled(intros, H, (i) => `roro:${choice.mood}:i:${i}`, today, 10, rng);
    if (ri >= 0) { H[`roro:${choice.mood}:i:${ri}`] = today; roro = intros[ri].replaceAll('{card}', c.name_ko); }
  }

  // 반짝 = 뽈페 저녁
  let dinner = null;
  if (grade === 'shiny') {
    const lines = (C.special_cards.polpe.dinner_lines || []).filter(isFilled);
    if (lines.length) {
      const di = pickNotSame(lines.length, S.last.dinner, rng);
      S.last.dinner = di;
      dinner = lines[di];
    }
  }

  // 상태
  const isFirstLaDini = cardId === 'la_dini' && !S.laDiniFirstSeen;
  S.draws.push(rec);
  S.cardLastDrawn[cardId] = today;
  if (grade === 'legendary') S.legendaryLast[cardId] = today;
  if (cardId === 'navidad') S.navidadYears.push(year(today));
  if (cardId === 'la_dini' && !S.laDiniFirstSeen) S.laDiniFirstSeen = today;
  const a = (S.album[cardId] ||= { first: today, count: 0, fortunes: [] });
  a.count++;
  a.fortunes.push({ day: today, text: fortune });

  const totalCards = S.draws.filter((d) => !d.isSafety).length;
  return { cardId, grade, card: c, fortune, warm, menu, hangover, roro, dinner, isFirstLaDini, totalCards, mood: choice.mood };
}

export function commitSafety(S, today, now = Date.now()) {
  S.draws.push({ day: today, mood: 'tired', tiredLevel: 'lot', cardId: null, grade: null, isSafety: true, at: now });
}

// 오늘 카드 다시 보기용: 기록에서 결과 복원
export function rebuildResult(S, C, rec) {
  const c = cardData(C, rec?.cardId);
  if (!c || !rec) return null;
  let fortune = '', warm = '', menu = '';
  if (rec.cardId === 'birthday') {
    fortune = textAt([c.fortune], 0); menu = textAt([c.menu], 0); warm = textAt([c.warm_line], 0);
  } else if (rec.cardId === 'la_dini') {
    fortune = isFilled(rec.fortuneText) ? rec.fortuneText : '';
    warm = textAt(c.warm_lines, rec.warmIdx);
  } else {
    fortune = textAt(c.fortunes, rec.fortuneIdx);
    warm = textAt(c.warm_lines, rec.warmIdx);
    menu = textAt(c.menus, rec.menuIdx);
  }
  const hangover = textAt(C.hangover?.menus, rec.hangoverIdx);
  if (hangover) menu = '';
  return { cardId: rec.cardId, grade: rec.grade, card: c, fortune, warm, menu, hangover, roro: null, dinner: null, replay: true, mood: rec.mood };
}

// ---------- 저장 마이그레이션 ----------
// v1 기록은 칸 모양이 같다. v2 는 깨진 칸·모르는 카드는 빼고 나머지를 남긴다.
export const SCHEMA = 2;
const DAY_OK = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);
export function migrateState(raw, C, today) {
  const base = newState(today);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const known = C?.cards ? new Set([...(C.cards || []).map((c) => c.id), ...Object.keys(C.special_cards || {})]) : null;
  const draws = [];
  if (Array.isArray(raw.draws)) {
    for (const d of raw.draws) {
      if (!d || typeof d !== 'object' || !DAY_OK(d.day)) continue;
      if (d.isSafety) { draws.push({ day: d.day, mood: d.mood || 'tired', tiredLevel: d.tiredLevel || 'lot', cardId: null, grade: null, isSafety: true, at: +d.at || 0 }); continue; }
      if (typeof d.cardId !== 'string' || (known && !known.has(d.cardId))) continue;
      draws.push(d);
    }
  }
  const album = {};
  if (raw.album && typeof raw.album === 'object' && !Array.isArray(raw.album)) {
    for (const [id, a] of Object.entries(raw.album)) {
      if (known && !known.has(id)) continue;
      if (!a || typeof a !== 'object') continue;
      const fortunes = Array.isArray(a.fortunes) ? a.fortunes.filter((f) => f && DAY_OK(f.day) && isFilled(f.text)) : [];
      album[id] = { first: DAY_OK(a.first) ? a.first : (fortunes[0]?.day || today), count: Math.max(0, +a.count || fortunes.length), fortunes };
    }
  }
  const keepDayMap = (obj) => {
    const o = {};
    if (!obj || typeof obj !== 'object') return o;
    for (const [k, v] of Object.entries(obj)) {
      if (known && !known.has(k)) continue;
      if (DAY_OK(v)) o[k] = v;
    }
    return o;
  };
  const lineHistory = {};
  if (raw.lineHistory && typeof raw.lineHistory === 'object') {
    for (const [k, v] of Object.entries(raw.lineHistory)) if (typeof k === 'string' && DAY_OK(v)) lineHistory[k] = v;
  }
  const st = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
  // 예전 기본값은 음악 꺼짐이었다. musicDefaultV2가 없으면 한 번만 켜 준다.
  // 그 다음부터는 디니가 끈 값을 그대로 둔다. 값이 없으면 켜짐.
  const musicDefaultV2 = st.musicDefaultV2 === true;
  const music = musicDefaultV2 ? st.music !== false : true;
  const lotto = raw.lotto && typeof raw.lotto === 'object' && Array.isArray(raw.lotto.sets) ? raw.lotto : base.lotto;
  return {
    ...base,
    v: SCHEMA,
    startDay: DAY_OK(raw.startDay) ? raw.startDay : base.startDay,
    splashDay: DAY_OK(raw.splashDay) ? raw.splashDay : null,
    seenSplash: !!raw.seenSplash,
    notifAsked: !!raw.notifAsked,
    laDiniFirstSeen: DAY_OK(raw.laDiniFirstSeen) ? raw.laDiniFirstSeen : null,
    settings: {
      notifications: !!st.notifications,
      notifyTime: typeof st.notifyTime === 'string' ? st.notifyTime : base.settings.notifyTime,
      sound: st.sound !== false,
      music,
      musicDefaultV2: true,
      ...(DAY_OK(st.lastBackup) ? { lastBackup: st.lastBackup } : {}),
    },
    draws,
    album,
    lineHistory,
    cardLastDrawn: keepDayMap(raw.cardLastDrawn),
    legendaryLast: keepDayMap(raw.legendaryLast),
    navidadYears: Array.isArray(raw.navidadYears) ? raw.navidadYears.map(Number).filter((n) => Number.isInteger(n)) : [],
    lettersOpened: Array.isArray(raw.lettersOpened) ? raw.lettersOpened.map(Number).filter((n) => Number.isInteger(n)) : [],
    uncleCardsShown: Array.isArray(raw.uncleCardsShown) ? raw.uncleCardsShown.filter(DAY_OK) : [],
    attendance: {
      milestonesShown: Array.isArray(raw.attendance?.milestonesShown) ? raw.attendance.milestonesShown.filter((n) => typeof n === 'number') : [],
      comebackFor: DAY_OK(raw.attendance?.comebackFor) ? raw.attendance.comebackFor : null,
    },
    rewardCheck: raw.rewardCheck && typeof raw.rewardCheck === 'object' ? raw.rewardCheck : {},
    last: { ...base.last, ...(raw.last && typeof raw.last === 'object' ? raw.last : {}) },
    polpeGuard: raw.polpeGuard && DAY_OK(raw.polpeGuard.day)
      ? { day: raw.polpeGuard.day, used: Array.isArray(raw.polpeGuard.used) ? raw.polpeGuard.used.filter((n) => typeof n === 'number') : [] }
      : base.polpeGuard,
    lotto,
  };
}

// ---------- 편지 ----------
// 내용이 채워진 편지만 번호 순서대로 줄을 세우고, k번째 편지는 카드 7k장째에 온다 (7·14·21·28·35…).
// 빈 칸(내용 없음)은 줄에 안 들어가고, 나중에 채우면 그 순서 자리로 들어간다.
export const filledLetters = (letters) => letters.filter((l) => isFilled(l.body)).sort((a, b) => a.no - b.no);
// 화면에 적는 N번째는 편지 칸 번호다. 앞 칸을 나중에 채워도 이미 연 편지의 번호는 그대로다.
export function letterOrdinal(_letters, no) {
  return no;
}
// 카드 total장 기준으로 와 있는데 아직 안 연 첫 편지
export function letterDue(total, letters, opened = []) {
  const f = filledLetters(letters);
  for (let k = 0; k < f.length && 7 * (k + 1) <= total; k++) if (!opened.includes(f[k].no)) return f[k];
  return null;
}
// 다음 편지까지 남은 카드 장수. 더 올 편지가 없으면 null
export function cardsToNextLetter(total, letters) {
  const f = filledLetters(letters);
  const delivered = f.filter((_, k) => 7 * (k + 1) <= total).length;
  return delivered >= f.length ? null : 7 * (delivered + 1) - total;
}

// ---------- 삼촌 카드 ----------
export function uncleCardFor(S, C, today) {
  return (C.uncle_cards || []).find(
    (u) => u.date === today && isFilled(u.title) && isFilled(u.body) && !S.uncleCardsShown.includes(today)
  ) || null;
}

// ---------- 시간대 인사 ----------
export function greetingSlot(slots, now = Date.now()) {
  const { h, m } = kstClock(now);
  const t = h * 60 + m;
  const mins = (s) => +s.slice(0, 2) * 60 + +s.slice(3);
  return slots.find((s) => {
    const a = mins(s.start), b = mins(s.end);
    return a < b ? t >= a && t < b : t >= a || t < b;
  });
}

// ---------- 로또 ----------
export function lottoWeek(today) {
  const sat = addDays(today, 6 - dow(today)); // 일요일 05:00 ~ 다음 일요일 05:00 = 일~토 (appDay 기준)
  const round = diffDays('2002-12-07', sat) / 7 + 1;
  return { round, saturday: sat, sunday: addDays(sat, -6) };
}
export function lottoNumbers(randInt) {
  const s = new Set();
  while (s.size < 6) s.add(randInt(45) + 1);
  return [...s].sort((a, b) => a - b);
}
export function ballColor(n) {
  return n <= 10 ? 'yellow' : n <= 20 ? 'blue' : n <= 30 ? 'red' : n <= 40 ? 'gray' : 'green';
}

// ---------- 금지어 ----------
export const FORBIDDEN = /팬(?!케이크)|방송/;

// ---------- 기록 내보내기·불러오기 ----------
export const BACKUP_APP = 'dini_loteria';
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
export function makeBackup(S, now = Date.now()) {
  return { app: BACKUP_APP, version: 1, exportedAt: new Date(+now).toISOString(), state: S };
}
export function backupSummary(st) {
  const cards = (st.draws || []).filter((d) => !d.isSafety).length;
  const days = attendedDays({ draws: st.draws || [] });
  return {
    cards, days: days.length, first: days[0] || null, last: days[days.length - 1] || null,
    album: Object.keys(st.album || {}).length, letters: (st.lettersOpened || []).length,
  };
}
// 파일 글자 → {ok, state, summary, dropped} 또는 {ok:false, error}
export function parseBackup(text, C = null) {
  let o;
  try { o = JSON.parse(text); } catch { return { ok: false, error: '파일을 읽을 수 없어요. 로테리아에서 내보낸 파일이 맞는지 확인해 주세요.' }; }
  const st = o && o.app === BACKUP_APP && o.state ? o.state : o;
  if (!st || typeof st !== 'object' || Array.isArray(st) || !Array.isArray(st.draws) || typeof st.album !== 'object' || st.album === null)
    return { ok: false, error: '로테리아 기록 파일이 아니에요.' };
  if (o.app === BACKUP_APP && typeof o.version === 'number' && o.version > 1)
    return { ok: false, error: '더 새로운 버전에서 만든 파일이라 이 앱에서는 읽을 수 없어요.' };
  if (st.draws.length > 20000) return { ok: false, error: '기록이 너무 커서 읽지 않았어요.' };
  const known = C ? new Set([...C.cards.map((c) => c.id), ...Object.keys(C.special_cards)]) : null;
  let dropped = 0;
  const draws = [];
  for (const d of st.draws) {
    const okShape = d && typeof d === 'object' && typeof d.day === 'string' && DAY_RE.test(d.day) && (d.isSafety || typeof d.cardId === 'string');
    if (!okShape || (!d.isSafety && known && !known.has(d.cardId))) { dropped++; continue; }
    draws.push(d);
  }
  const album = {};
  for (const [id, a] of Object.entries(st.album)) {
    if (known && !known.has(id)) { dropped++; continue; }
    if (!a || typeof a !== 'object' || !Array.isArray(a.fortunes) || typeof a.first !== 'string') { dropped++; continue; }
    album[id] = { first: a.first, count: Math.max(+a.count || 0, a.fortunes.length), fortunes: a.fortunes.filter((f) => f && typeof f.day === 'string') };
  }
  const state = { ...st, draws, album };
  return { ok: true, state, summary: backupSummary(state), dropped };
}
const uniq = (...as) => [...new Set(as.flat().filter((x) => x != null))];
const maxDate = (a, b) => (a && b ? (a > b ? a : b) : a || b);
const minDate = (a, b) => (a && b ? (a < b ? a : b) : a || b);
function maxMap(a = {}, b = {}) {
  const o = { ...a };
  for (const [k, v] of Object.entries(b)) o[k] = maxDate(o[k], v);
  return o;
}
// 합치기: 지금 폰 기록 + 파일 기록. 같은 날 같은 카드는 한 번만 센다. 설정은 지금 폰 것을 유지.
export function mergeState(cur, inc, today) {
  const base = newState(today);
  const out = { ...base, ...cur };
  const seen = new Set(), draws = [];
  for (const d of [...cur.draws, ...inc.draws]) {
    const k = `${d.day}|${d.isSafety ? 's' : d.cardId}`;
    if (seen.has(k)) continue;
    seen.add(k); draws.push(d);
  }
  draws.sort((a, b) => a.day.localeCompare(b.day) || (a.at || 0) - (b.at || 0));
  out.draws = draws;
  out.startDay = minDate(cur.startDay, inc.startDay) || base.startDay;
  out.cardLastDrawn = maxMap(cur.cardLastDrawn, inc.cardLastDrawn);
  out.legendaryLast = maxMap(cur.legendaryLast, inc.legendaryLast);
  out.lineHistory = maxMap(cur.lineHistory, inc.lineHistory);
  out.navidadYears = uniq(cur.navidadYears || [], inc.navidadYears || []);
  out.lettersOpened = uniq(cur.lettersOpened || [], inc.lettersOpened || []);
  out.uncleCardsShown = uniq(cur.uncleCardsShown || [], inc.uncleCardsShown || []);
  out.rewardCheck = { ...(inc.rewardCheck || {}), ...(cur.rewardCheck || {}) };
  out.laDiniFirstSeen = minDate(cur.laDiniFirstSeen, inc.laDiniFirstSeen) || null;
  const album = {};
  for (const id of uniq(Object.keys(cur.album || {}), Object.keys(inc.album || {}))) {
    const a = cur.album[id], b = inc.album?.[id];
    if (!a || !b) { album[id] = a || b; continue; }
    const fs = [], fk = new Set();
    for (const f of [...a.fortunes, ...b.fortunes]) { const k = f.day + '|' + f.text; if (!fk.has(k)) { fk.add(k); fs.push(f); } }
    fs.sort((x, y) => x.day.localeCompare(y.day));
    album[id] = { first: minDate(a.first, b.first), count: Math.max(a.count, b.count, fs.length), fortunes: fs };
  }
  out.album = album;
  out.attendance = { ...(cur.attendance || base.attendance), milestonesShown: uniq(cur.attendance?.milestonesShown || [], inc.attendance?.milestonesShown || []) };
  if ((inc.lotto?.round || 0) > (cur.lotto?.round || 0)) out.lotto = inc.lotto;
  out.seenSplash = cur.seenSplash || inc.seenSplash;
  return out;
}
// 덮어쓰기: 기록은 파일 것으로, 설정은 이 폰 것을 유지
export function overwriteState(cur, inc, today) {
  return { ...newState(today), ...inc, settings: { ...newState(today).settings, ...(cur.settings || {}) }, splashDay: cur.splashDay };
}
