/* 같이끝 계산 핵심 v0.2.0
 * - plan(): 식사 시각(0)에서 거꾸로 손 1개·화구 N개 일정을 배치한다 (v0.1.0과 같은 휴리스틱, 손이 묶이는 가열 attended 추가)
 * - cook*(): 요리 중 상태. 단계 시작/종료, 지연(5분 늦음) 뒤 남은 일 재계산(replan)
 * - shareEncode/Decode(): 서버 없이 URL 해시에 일정·진행 상태를 담는다
 * 외부 호출·난수·저장 없음. 시각은 하루 0시부터의 분(abs minutes).
 */
(function (root) {
'use strict';
const PHASES = ['준비', '가열', '마무리'];
const EPS = 1e-9;
const LEAD = 1; // 화구에 올리라는 알림은 계획 시각 1분 전부터 보인다(올리는 동작 시간)

function validate(items, burners) {
  if (!Number.isInteger(burners) || burners < 1 || burners > 3) throw Error('화구는 1~3개로 선택해 주세요.');
  if (!Array.isArray(items) || items.length < 1 || items.length > 5) throw Error('메뉴는 1~5개까지 입력해 주세요.');
  for (const x of items) {
    if (!x || typeof x.name !== 'string' || !x.name.trim() || x.name.length > 30) throw Error('메뉴 이름을 1~30자로 입력해 주세요.');
    for (const k of ['prep', 'heat', 'finish']) if (!Number.isInteger(x[k]) || x[k] < 1 || x[k] > 120) throw Error('시간은 1~120분 사이 정수로 입력해 주세요.');
    if (x.attended !== undefined && typeof x.attended !== 'boolean') throw Error('손이 묶이는 가열 값이 올바르지 않습니다.');
  }
}
function permutations(a) { if (a.length <= 1) return [a]; return a.flatMap((x, i) => permutations(a.filter((_, j) => i !== j)).map(p => [x, ...p])); }
// book 안의 구간과 겹치지 않는 가장 늦은 시작 시각 (end 이전에 끝나야 함)
function fit(book, end, duration) {
  let t = end - duration;
  while (true) {
    const clash = book.filter(x => t < x.end - EPS && t + duration > x.start + EPS);
    if (!clash.length) return t;
    t = Math.min(...clash.map(x => x.start)) - duration;
  }
}
function lexLess(a, b) { for (let i = 0; i < a.length; i++) { if (a[i] < b[i] - EPS) return true; if (a[i] > b[i] + EPS) return false; } return false; }

// 공통 배치: order 순서로 메뉴를 식사 시각 E에서 거꾸로 놓는다.
// mode 0: 메뉴별로 마무리→가열→준비를 이어서(준비가 가열 바로 앞).
// mode 1: 모든 마무리·가열을 먼저 놓고, 준비는 손이 빈 곳(가열 시작이 늦은 메뉴부터)에 몰아서 앞에 놓는다. 손이 묶이는 가열을 뒤로 모으는 데 유리.
// m = { key, att, d:[준비,가열,마무리] (없는 단계는 null), floor }
function placeAll(order, mode, c) {
  const hand = c.hand.slice(), stoves = c.stoves.map(a => a.slice()), placed = {};
  const pass1 = m => {
    let bound = c.E;
    if (m.d[2] != null) { const s = fit(hand, c.E, m.d[2]); hand.push({ start: s, end: s + m.d[2] }); placed[m.key * 3 + 2] = { ps: s, pe: s + m.d[2], burner: -1 }; bound = s; }
    if (m.d[1] != null) {
      let b = 0, hs = -Infinity;
      for (let j = 0; j < stoves.length; j++) { const s = fit(m.att ? hand.concat(stoves[j]) : stoves[j], bound, m.d[1]); if (s > hs) { hs = s; b = j; } }
      stoves[b].push({ start: hs, end: hs + m.d[1] }); if (m.att) hand.push({ start: hs, end: hs + m.d[1] });
      placed[m.key * 3 + 1] = { ps: hs, pe: hs + m.d[1], burner: b }; bound = hs;
    }
    return bound;
  };
  const pass2 = (m, bound) => { if (m.d[0] != null) { const s = fit(hand, bound, m.d[0]); hand.push({ start: s, end: s + m.d[0] }); placed[m.key * 3] = { ps: s, pe: s + m.d[0], burner: -1 }; } };
  if (mode === 0) for (const m of order) pass2(m, pass1(m));
  else { const bounds = new Map(); for (const m of order) bounds.set(m, pass1(m)); order.slice().sort((a, b) => bounds.get(b) - bounds.get(a)).forEach(m => pass2(m, bounds.get(m))); }
  for (const m of order) { const first = [0, 1, 2].find(ph => m.d[ph] != null); if (placed[m.key * 3 + first].ps < m.floor - EPS) return null; }
  return placed;
}

function plan(items, burners = 2) {
  validate(items, burners);
  let best = null;
  const ms = items.map((x, i) => ({ key: i, att: !!x.attended, d: [x.prep, x.heat, x.finish], floor: -Infinity }));
  const orders = permutations(ms);
  for (const order of orders) for (const mode of [0, 1]) {
    const placed = placeAll(order, mode, { E: 0, hand: [], stoves: Array.from({ length: burners }, () => []) });
    const rows = items.map((x, i) => {
      const att = !!x.attended, P = placed[i * 3], H = placed[i * 3 + 1], F = placed[i * 3 + 2];
      const p = { menu: i, name: x.name, phase: '준비', resource: '손', hand: true, start: P.ps, end: P.pe };
      const h = { menu: i, name: x.name, phase: '가열', resource: '화구 ' + (H.burner + 1), hand: att, start: H.ps, end: H.pe };
      const f = { menu: i, name: x.name, phase: '마무리', resource: '손', hand: true, start: F.ps, end: F.pe };
      return { i, ...x, attended: att, steps: [p, h, f], done: f.end, wait: -f.end, afterHeat: -h.end, gap: f.start - h.end };
    });
    const tasks = rows.flatMap(x => x.steps), span = -Math.min(...tasks.map(x => x.start));
    const maxWait = Math.max(...rows.map(x => x.wait)), totalWait = rows.reduce((s, x) => s + x.wait, 0);
    const maxAfterHeat = Math.max(...rows.map(x => x.afterHeat)), totalAfterHeat = rows.reduce((s, x) => s + x.afterHeat, 0);
    const score = [maxAfterHeat, totalAfterHeat, span, maxWait, totalWait];
    if (!best || lexLess(score, best.score)) {
      best = { rows, tasks: tasks.sort((a, b) => a.start - b.start || a.end - b.end), span, maxWait, totalWait, maxAfterHeat, totalAfterHeat, score, baseline: items.reduce((s, x) => s + x.prep + x.heat + x.finish, 0), candidates: 1 };
    }
  }
  best.candidates = orders.length * 2;
  return best;
}

function clock(min) {
  min = Math.floor(min + EPS);
  const day = Math.floor(min / 1440), m = ((min % 1440) + 1440) % 1440;
  return (day < 0 ? '전날 ' : day > 0 ? '다음날 ' : '') + String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
}
function parseClock(s) { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s)); if (!m) return NaN; const h = +m[1], mi = +m[2]; if (h > 23 || mi > 59) return NaN; return h * 60 + mi; }

/* ───────────── 요리 중 상태 ───────────── */
// st = { steps:[{id,menu,name,phase,dur,hand,burner,ps,pe,status,s,e,extra}], E, target, burners, holdUntil, lagTotal }
function cookInit(res, E, burners) {
  const steps = [];
  for (const row of res.rows) row.steps.forEach((s, ph) => steps.push({
    id: row.i * 3 + ph, menu: row.i, name: row.name, phase: ph, dur: s.end - s.start,
    hand: ph !== 1 || !!row.attended, burner: ph === 1 ? parseInt(s.resource.slice(3), 10) - 1 : -1,
    ps: E + s.start, pe: E + s.end, status: 'pending', s: null, e: null, extra: 0
  }));
  steps.sort((a, b) => a.id - b.id);
  return { steps, E, target: E, burners, holdUntil: 0, lagTotal: 0 };
}
const byId = (st, id) => st.steps.find(x => x.id === id);
const prevOf = (st, x) => x.phase === 0 ? null : st.steps.find(y => y.menu === x.menu && y.phase === x.phase - 1);
const isReady = (st, x) => { const p = prevOf(st, x); return !p || p.status === 'done'; };
const estEnd = (x, now) => Math.max(x.s + x.dur + (x.extra || 0), now);

function burnerBusy(st, x) { return st.steps.some(y => y.status === 'running' && y.phase === 1 && y.burner === x.burner && y.id !== x.id); }

function cookAdvance(st, now) {
  for (let guard = 0; guard < 20; guard++) {
    if (st.steps.some(x => x.status === 'running' && x.hand) || (st.holdUntil || 0) > now + EPS) return;
    const cand = st.steps.filter(x => x.status === 'pending' && x.hand && isReady(st, x) && x.ps <= now + EPS && !(x.phase === 1 && burnerBusy(st, x))).sort((a, b) => a.ps - b.ps)[0];
    if (!cand) return;
    cand.status = 'running'; cand.s = now;
  }
}
function cookStart(st, id, now) {
  const x = byId(st, id);
  if (!x || x.status !== 'pending' || !isReady(st, x)) return false;
  if (x.hand && st.steps.some(y => y.status === 'running' && y.hand)) return false;
  x.status = 'running'; x.s = now; return true;
}
function cookDone(st, id, now) {
  const x = byId(st, id);
  if (!x || x.status !== 'running') return false;
  x.status = 'done'; x.e = now; return true;
}
function cookFinished(st) { return st.steps.every(x => x.status === 'done'); }

function placementValid(st, now, handFree, running, pend) {
  const ov = (a, b) => a.ps < b.pe - EPS && a.pe > b.ps + EPS;
  for (const x of pend) {
    if (x.ps < now - EPS || x.pe > st.E + EPS) return false;
    if (x.hand && x.ps < handFree - EPS) return false;
    const p = prevOf(st, x);
    if (p && p.status === 'running' && x.ps < estEnd(p, now) - EPS) return false;
    if (p && p.status === 'pending' && p.pe > x.ps + EPS) return false;
    if (x.phase === 1) for (const r of running) if (r.phase === 1 && r.burner === x.burner && x.ps < estEnd(r, now) - EPS) return false;
  }
  for (let i = 0; i < pend.length; i++) for (let j = i + 1; j < pend.length; j++) {
    const a = pend[i], b = pend[j];
    if (a.hand && b.hand && ov(a, b)) return false;
    if (a.phase === 1 && b.phase === 1 && a.burner === b.burner && ov(a, b)) return false;
  }
  return true;
}
// 남은 단계를 지금부터 다시 배치. 식사 시각 E는 원래 목표 이상에서 가장 이른 값.
function cookReplan(st, now) {
  const pend = st.steps.filter(x => x.status === 'pending');
  const running = st.steps.filter(x => x.status === 'running');
  const runFinish = Math.max(-Infinity, ...running.filter(x => x.phase === 2).map(x => estEnd(x, now)));
  if (!pend.length) { const E = Math.max(st.E, Math.ceil(runFinish - EPS)); const moved = E - st.E; st.E = E; return { E, moved }; }
  const runHand = running.filter(x => x.hand);
  const handFree = runHand.length ? Math.max(...runHand.map(x => estEnd(x, now))) : Math.max(now, st.holdUntil || 0);
  const menus = [...new Set(st.steps.map(x => x.menu))];
  const active = menus.filter(m => st.steps.some(x => x.menu === m && x.phase === 2 && x.status !== 'done'));
  const pendByMenu = Object.fromEntries(active.map(m => [m, st.steps.filter(x => x.menu === m && x.status === 'pending').sort((a, b) => a.phase - b.phase)]));
  const placeMenus = active.filter(m => pendByMenu[m].length);
  const attendedOf = m => !!st.steps.find(x => x.menu === m && x.phase === 1).hand;
  const floorOf = m => { const first = pendByMenu[m][0], p = prevOf(st, first); return p && p.status === 'running' ? estEnd(p, now) : now; };
  // 지금 배치가 아직 유효하면(틈으로 지연이 흡수되면) 그대로 둔다
  if (st.E >= runFinish - EPS && placementValid(st, now, handFree, running, pend)) return { E: st.E, moved: 0 };
  const ms = placeMenus.map(m => { const l = pendByMenu[m]; return { key: m, att: attendedOf(m), d: [0, 1, 2].map(ph => { const x = l.find(y => y.phase === ph); return x ? x.dur : null; }), floor: floorOf(m) }; });
  const orders = permutations(ms);
  const E0 = Math.max(Math.ceil(st.target - EPS), Math.ceil(runFinish - EPS));
  for (let E = E0; E <= E0 + 360; E++) {
    let best = null;
    const stoves0 = Array.from({ length: st.burners }, () => []);
    for (const x of running) if (x.phase === 1) stoves0[x.burner].push({ start: x.s, end: estEnd(x, now) });
    for (const order of orders) for (const mode of [0, 1]) {
      const placed = placeAll(order, mode, { E, hand: [{ start: now - 1e6, end: handFree }], stoves: stoves0 });
      if (!placed) continue;
      let maxAH = 0, totAH = 0, minStart = Infinity;
      for (const m of active) {
        const h = st.steps.find(x => x.menu === m && x.phase === 1);
        const end = h.status === 'done' ? h.e : h.status === 'running' ? estEnd(h, now) : placed[h.id].pe;
        maxAH = Math.max(maxAH, E - end); totAH += E - end;
      }
      for (const k in placed) minStart = Math.min(minStart, placed[k].ps);
      const score = [maxAH, totAH, E - minStart];
      if (!best || lexLess(score, best.score)) best = { score, placed };
    }
    if (best) {
      const before = st.E;
      for (const x of pend) { const p = best.placed[x.id]; x.ps = p.ps; x.pe = p.pe; if (x.phase === 1) x.burner = p.burner; }
      st.E = E;
      return { E, moved: E - before };
    }
  }
  throw Error('남은 일정을 다시 계산하지 못했습니다.');
}
// '5분 늦음': 지금 손이 mins분 더 묶인다고 보고 남은 일을 다시 계산
function cookLate(st, now, mins = 5) {
  const runHand = st.steps.filter(x => x.status === 'running' && x.hand)[0];
  if (runHand) runHand.extra = (runHand.extra || 0) + mins;
  else st.holdUntil = Math.max(now, st.holdUntil || 0) + mins;
  st.lagTotal = (st.lagTotal || 0) + mins;
  return cookReplan(st, now);
}
// 화면용: 지금 해야 할 것
function cookView(st, now) {
  const running = st.steps.filter(x => x.status === 'running');
  const hand = running.find(x => x.hand) || null;
  const burnerAlerts = [];
  for (const x of running) if (x.phase === 1 && !x.hand && x.s + x.dur + (x.extra || 0) <= now + EPS) burnerAlerts.push({ kind: 'off', step: x });
  for (const x of st.steps) if (x.status === 'pending' && x.phase === 1 && !x.hand && isReady(st, x) && x.ps <= now + LEAD + EPS && !burnerBusy(st, x)) burnerAlerts.push({ kind: 'on', step: x });
  burnerAlerts.sort((p, q) => (p.kind === q.kind ? p.step.ps - q.step.ps : p.kind === 'off' ? -1 : 1));
  const pendHand = st.steps.filter(x => x.status === 'pending' && x.hand).sort((a, b) => a.ps - b.ps);
  const nextHand = pendHand.find(x => isReady(st, x)) || pendHand[0] || null;
  const nextAny = st.steps.filter(x => x.status === 'pending').sort((a, b) => a.ps - b.ps)[0] || null;
  const timers = running.filter(x => x.phase === 1).map(x => ({ step: x, remain: x.s + x.dur + (x.extra || 0) - now }));
  return { hand, burnerAlerts, nextHand, nextAny, timers, finished: cookFinished(st) };
}
// 그림·목록용: 단계별 표시 구간
function cookSpans(st, now) {
  return st.steps.map(x => {
    let a = x.ps, b = x.pe;
    if (x.status === 'done') { a = x.s; b = x.e; }
    else if (x.status === 'running') { a = x.s; b = estEnd(x, now); }
    return { ...x, a, b };
  });
}

/* ───────────── 링크 공유 (서버 없음) ───────────── */
const b64 = {
  enc(str) { const bytes = new TextEncoder().encode(str); let bin = ''; bytes.forEach(c => { bin += String.fromCharCode(c); }); return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); },
  dec(s) { const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/')); const bytes = Uint8Array.from(bin, c => c.charCodeAt(0)); return new TextDecoder().decode(bytes); }
};
// payload: { v:1, e:식사시각(분), b:화구, m:[[이름,준비,가열,마무리,손묶임0/1]], sc:상차림id|null, k:null|{n:기준시각, E:예상식사, s:[[시작,끝,상태0/1/2,화구]...]} }
function shareEncode(items, burners, mealMin, scene, st, now) {
  validate(items, burners);
  const p = { v: 1, e: Math.round(mealMin), b: burners, m: items.map(x => [x.name, x.prep, x.heat, x.finish, x.attended ? 1 : 0]), sc: scene || null, k: null };
  if (st) {
    const sp = cookSpans(st, now);
    p.k = { n: Math.round(now), E: Math.round(st.E), s: sp.map(x => [Math.round(x.a), Math.round(x.b), x.status === 'done' ? 2 : x.status === 'running' ? 1 : 0, x.burner]) };
  }
  return b64.enc(JSON.stringify(p));
}
function shareDecode(str) {
  let p;
  try { p = JSON.parse(b64.dec(String(str).trim())); } catch (e) { throw Error('링크를 읽지 못했습니다.'); }
  if (!p || p.v !== 1 || !Array.isArray(p.m) || !Number.isInteger(p.b)) throw Error('지원하지 않는 링크입니다.');
  const items = p.m.map(a => ({ name: String(a && a[0] || ''), prep: a && a[1], heat: a && a[2], finish: a && a[3], attended: a && a[4] === 1 }));
  validate(items, p.b);
  if (!Number.isFinite(p.e) || p.e < 0 || p.e > 2880) throw Error('식사 시각이 올바르지 않습니다.');
  let k = null;
  if (p.k) {
    const ok = Number.isFinite(p.k.n) && Number.isFinite(p.k.E) && Array.isArray(p.k.s) && p.k.s.length === items.length * 3 && p.k.s.every(a => Array.isArray(a) && a.length === 4 && a.every(Number.isFinite) && a[2] >= 0 && a[2] <= 2 && a[3] >= -1 && a[3] < p.b);
    if (!ok) throw Error('진행 상태가 올바르지 않습니다.');
    k = p.k;
  }
  return { items, burners: p.b, meal: p.e, scene: typeof p.sc === 'string' ? p.sc.slice(0, 40) : null, k };
}
// 공유 상태 → 화면용 st (cookSpans와 같은 모양으로 쓸 수 있음)
function stepsFromShare(d) {
  const res = plan(d.items, d.burners);
  const st = cookInit(res, d.k ? d.k.E : d.meal, d.burners);
  if (d.k) {
    st.steps.forEach((x, i) => {
      const a = d.k.s[i]; x.ps = a[0]; x.pe = a[1]; x.status = ['pending', 'running', 'done'][a[2]]; x.burner = a[3];
      if (x.status === 'done') { x.s = x.ps; x.e = x.pe; } else if (x.status === 'running') { x.s = x.ps; x.extra = (x.pe - x.ps) - x.dur; }
    });
    st.E = d.k.E; st.target = d.meal;
  }
  return st;
}

/* ───────────── 빠른 입력: "김치찌개 25, 계란말이 10" ───────────── */
const QUICK_DEFAULT = { prep: 5, finish: 2 };
const LONG_MSG = '120분을 넘는 조리는 미리 해 두고, 당일에 데우거나 마무리하는 시간만 넣어 주세요.';
// 이름만 보고 손이 계속 묶일 것 같은 조리를 짐작한다(틀릴 수 있어 화면에서 풀 수 있게 표시한다)
function guessAttended(name) { return /(볶음|볶이|튀김|부침|계란말이|달걀말이|프라이)/.test(name) || /(전|구이|지짐)$/.test(name.trim()); }
function parseQuick(text) {
  const raw = String(text == null ? '' : text).replace(/[\u200b\ufeff\u00a0]/g, ' ');
  const parts = raw.split(/[\n\r,，、;；]+/).map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (!parts.length) throw Error('음식 이름과 분을 적어 주세요. 예: 김치찌개 25, 계란말이 10, 밥 40');
  if (parts.length > 5) throw Error('메뉴는 5개까지예요. 지금 ' + parts.length + '개를 적었어요.');
  const items = [];
  for (const p of parts) {
    let m, name, nums;
    if ((m = /(?:^|\s|[:=])-\s*\d+(?:\.\d+)?\s*분?$/.exec(p))) throw Error('「' + p + '」: 0분 이하는 계산할 수 없어요. 1분 이상으로 써 주세요.');
    if ((m = /^(.*?)\s*(\d+)\s*시간(?:\s*(\d+)\s*분?)?$/.exec(p))) { name = m[1]; nums = [Number(m[2]) * 60 + Number(m[3] || 0)]; }
    else if ((m = /^(.*?)[\s:=]*(\d+(?:\.\d+)?(?:\s*\/\s*\d+(?:\.\d+)?)*)\s*분?$/.exec(p))) { name = m[1]; nums = m[2].split('/').map((x) => Number(x.trim())); }
    else throw Error('「' + p + '」: 분을 찾지 못했어요. 「김치찌개 25」처럼 이름 뒤에 분을 적어 주세요.');
    name = name.replace(/[\s:=~\-·/]+$/, '').trim();
    if (!name) throw Error('「' + p + '」: 음식 이름이 없어요.');
    if (name.length > 30) throw Error('「' + name.slice(0, 12) + '…」: 이름은 30자까지예요.');
    if (nums.length === 2 || nums.length > 3) throw Error('「' + p + '」: 숫자는 가열 분 하나, 또는 준비/가열/마무리 세 개로 적어 주세요.');
    if (nums.some((n) => !Number.isInteger(n))) throw Error('「' + p + '」: 분은 정수로 적어 주세요.');
    if (nums.some((n) => n < 1)) throw Error('「' + p + '」: 0분은 계산할 수 없어요. 1분 이상으로 써 주세요.');
    if (nums.some((n) => n > 120)) throw Error('「' + p + '」: 한 단계는 120분까지예요. ' + LONG_MSG);
    const it = nums.length === 3 ? { prep: nums[0], heat: nums[1], finish: nums[2] } : { prep: QUICK_DEFAULT.prep, heat: nums[0], finish: QUICK_DEFAULT.finish };
    items.push({ name, ...it, attended: guessAttended(name), guess: guessAttended(name), given: nums.length === 3 ? 3 : 1 });
  }
  return items;
}
// 같은 이름이 있으면 구분되게 번호를 붙인다(대소문자·공백 무시)
function uniqueNames(items) {
  const seen = new Map(), total = new Map(), key = (n) => n.trim().toLowerCase().replace(/\s+/g, ' ');
  for (const x of items) total.set(key(x.name), (total.get(key(x.name)) || 0) + 1);
  return items.map((x) => { const k = key(x.name); if (total.get(k) < 2) return x; const n = (seen.get(k) || 0) + 1; seen.set(k, n); return { ...x, name: x.name.trim() + ' ' + n }; });
}
// 식사 시각(하루 안의 분)이 지금보다 이르고 6시간 안에 다시 오면 자정을 넘긴 다음날 식사로 본다
function effMeal(mealMin, nowMin) { return mealMin < nowMin && mealMin + 1440 - nowMin <= 360 ? mealMin + 1440 : mealMin; }

const api = { parseQuick, uniqueNames, effMeal, guessAttended, QUICK_DEFAULT, plan, validate, clock, parseClock, PHASES, cookInit, cookAdvance, cookStart, cookDone, cookFinished, cookReplan, cookLate, cookView, cookSpans, shareEncode, shareDecode, stepsFromShare, estEnd };
if (typeof module !== 'undefined') module.exports = api;
root.Kitchen = api;
})(typeof window !== 'undefined' ? window : globalThis);
