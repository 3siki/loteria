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

// ---------- 상태 ----------
export function newState(today) {
  return {
    v: 1,
    startDay: today,
    settings: { notifications: true, notifyTime: '20:00', sound: true },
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
  legendary: { base: 0.01, tired: 0.05, heavy_week: 0.10 },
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
  if (md === '12-24' && legendaryReady(S, 'navidad', today)) return 'navidad';
  if (md === '12-25' && !S.navidadYears.includes(year(today)) && legendaryReady(S, 'navidad', today)) return 'navidad';
  return null;
}
export function drawnToday(S, today) {
  return S.draws.find((d) => d.day === today && !d.isSafety) || null;
}

// 카드 고르기만 한다 (상태는 안 바꿈). 결과 → commitDraw.
export function chooseCard(S, C, today, mood, rng = Math.random, force = null) {
  const date = dateCardFor(S, today);
  if (date) return { cardId: date, grade: 'legendary', mood: null, tier: 'date' };

  let tier = 'base';
  if (mood === 'tired') tier = isHeavyWeek(S, today) ? 'heavy_week' : 'tired';
  // 연속 출석 보너스: 하루마다 +0.1%p (뽈페·디니)
  const SB = C.draw_rules.streak_bonus;
  const streakDays = SB ? streaks(S, today).current : 0;
  let bonus = SB ? streakDays * SB.per_day : 0;
  if (SB && SB.max != null) bonus = Math.min(bonus, SB.max);
  const legRate = TIER_RATE.legendary[tier] + bonus;

  if (force === 'polpe' || (!force && legendaryReady(S, 'polpe', today) && rng() < legRate))
    return { cardId: 'polpe', grade: 'legendary', mood, tier };
  if (force === 'la_dini' || (!force && legendaryReady(S, 'la_dini', today) && rng() < legRate))
    return { cardId: 'la_dini', grade: 'legendary', mood, tier };

  const pool = C.cards.filter((c) => c.moods.includes(mood));
  const rested = (c) => {
    const last = S.cardLastDrawn[c.id];
    return last == null || diffDays(last, today) >= (c.grade === 'shiny' ? 7 : 3);
  };
  const shiny = pool.filter((c) => c.grade === 'shiny' && rested(c));
  const normal = pool.filter((c) => c.grade === 'normal' && rested(c));
  const shinyRate = C.draw_rules.shiny_rate[tier];
  let card;
  const wantShiny = force === 'shiny' || (!force && rng() < shinyRate);
  if (wantShiny && shiny.length) card = pick(shiny, rng);
  else card = pick(normal, rng) || pick(shiny, rng) || leastRecent(S, pool);
  return { cardId: card.id, grade: card.grade, mood, tier };
}
function leastRecent(S, pool) {
  return [...pool].sort((a, b) => (S.cardLastDrawn[a.id] || '').localeCompare(S.cardLastDrawn[b.id] || ''))[0];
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
    if (BL.length) {
      const bi = pickIdx(BL.length, H, (i) => `la_dini:b:${i}`, today, 60, rng);
      H[`la_dini:b:${bi}`] = today;
      fortune = BL[bi];
    } else fortune = laDiniFortune(S, C, today);
    rec.fortuneText = fortune;
    const W = c.warm_lines || [];
    if (W.length) {
      const wi = pickIdx(W.length, H, (i) => `la_dini:w:${i}`, today, 60, rng);
      H[`la_dini:w:${wi}`] = today; rec.warmIdx = wi; warm = W[wi];
    }
  } else {
    const fi = pickIdx(c.fortunes.length, H, (i) => `${cardId}:f:${i}`, today, 60, rng);
    const wi = pickIdx(c.warm_lines.length, H, (i) => `${cardId}:w:${i}`, today, 60, rng);
    const mi = pickIdx(c.menus.length, H, (i) => `${cardId}:m:${i}`, today, 14, rng);
    H[`${cardId}:f:${fi}`] = H[`${cardId}:w:${wi}`] = H[`${cardId}:m:${mi}`] = today;
    Object.assign(rec, { fortuneIdx: fi, warmIdx: wi, menuIdx: mi });
    fortune = c.fortunes[fi]; warm = c.warm_lines[wi]; menu = c.menus[mi];
  }

  // 🍺 술 마신 날: 해장 추천 (14일 반복 금지)
  let hangover = '';
  const HM = C.hangover?.menus || [];
  if (choice.mood === 'drank' && HM.length) {
    const hi = pickIdx(HM.length, H, (i) => `hangover:${i}`, today, 14, rng);
    H[`hangover:${hi}`] = today; rec.hangoverIdx = hi; hangover = HM[hi];
  }

  // 로로 한마디: 보통·반짝 = 기분별 소개, 뽈페·크리스마스 = 반응
  let roro = null;
  if (c.roro_reactions) {
    const ri = pickIdx(c.roro_reactions.length, H, (i) => `${cardId}:r:${i}`, today, 10, rng);
    H[`${cardId}:r:${ri}`] = today;
    roro = c.roro_reactions[ri];
  } else if (grade !== 'legendary' && choice.mood) {
    const intros = C.roro[choice.mood].intros;
    const ri = pickIdx(intros.length, H, (i) => `roro:${choice.mood}:i:${i}`, today, 10, rng);
    H[`roro:${choice.mood}:i:${ri}`] = today;
    roro = intros[ri].replaceAll('{card}', c.name_ko);
  }

  // 반짝 = 뽈페 저녁
  let dinner = null;
  if (grade === 'shiny') {
    const L = C.special_cards.polpe.dinner_lines;
    const di = pickNotSame(L.length, S.last.dinner, rng);
    S.last.dinner = di;
    dinner = L[di];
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
  const c = cardData(C, rec.cardId);
  let fortune, warm = '', menu = '';
  if (rec.cardId === 'birthday') { fortune = c.fortune; menu = c.menu; warm = c.warm_line; }
  else if (rec.cardId === 'la_dini') { fortune = rec.fortuneText; warm = c.warm_lines?.[rec.warmIdx] ?? c.warm_lines?.[0] ?? ''; }
  else { fortune = c.fortunes[rec.fortuneIdx]; warm = c.warm_lines[rec.warmIdx]; menu = c.menus[rec.menuIdx]; }
  const hangover = rec.hangoverIdx != null ? C.hangover?.menus?.[rec.hangoverIdx] || '' : '';
  return { cardId: rec.cardId, grade: rec.grade, card: c, fortune, warm, menu, hangover, roro: null, dinner: null, replay: true };
}

// ---------- 편지 ----------
// 카드 n장째에 열릴 편지 번호 (7장마다). 내용이 없으면 null (건너뜀)
export function letterForCount(total, letters) {
  if (!total || total % 7) return null;
  const no = total / 7;
  const L = letters.find((l) => l.no === no);
  return L && isFilled(L.body) ? L : null;
}
export function cardsToNextLetter(total) {
  return 7 - (total % 7);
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
