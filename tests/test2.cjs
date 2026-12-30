// v0.2.0 새 기능 테스트: 손이 묶이는 가열, 준비 먼저 전략, 요리 중 상태, 5분 늦음 재계산, 링크 공유, 예시 상차림
const assert = require('node:assert/strict');
const K = require('../core.js');
const OLD = require('./core-v0.1.0.js');
const { SCENES, SOURCES } = require('../scenes.js');
const EPS = 1e-6;
let n = { attended: 0, notWorse: 0, sim: 0, late: 0, share: 0, scene: 0, misc: 0 };

let seed = 7;
const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
const rnd = (a, b) => a + Math.floor(rand() * (b - a + 1));
const randItems = (attP = 0.4) => Array.from({ length: rnd(1, 5) }, (_, i) => ({ name: '메뉴' + i, prep: rnd(1, 20), heat: rnd(1, 40), finish: rnd(1, 10), attended: rand() < attP }));

// 1) 손이 묶이는 가열: 손 구간(hand=true)과 화구 구간이 자원별로 겹치지 않고, 순서·길이가 보존된다
function checkPlan(items, b) {
  const r = K.plan(items, b);
  const hand = r.tasks.filter(x => x.hand), res = {};
  r.tasks.forEach(x => { if (x.resource !== '손') (res[x.resource] = res[x.resource] || []).push(x); });
  const overlap = (a, c) => a.start < c.end - EPS && a.end > c.start + EPS;
  for (let i = 0; i < hand.length; i++) for (let j = i + 1; j < hand.length; j++) assert(!overlap(hand[i], hand[j]), '손 겹침');
  for (const list of Object.values(res)) for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) assert(!overlap(list[i], list[j]), '화구 겹침');
  for (const row of r.rows) {
    const [p, h, f] = row.steps;
    assert(p.end <= h.start + EPS && h.end <= f.start + EPS && f.end <= EPS);
    assert.equal(h.hand, !!items[row.i].attended);
    assert.equal(p.end - p.start, row.prep); assert.equal(h.end - h.start, row.heat); assert.equal(f.end - f.start, row.finish);
  }
  assert.equal(-Math.min(...r.tasks.map(x => x.start)), r.span);
  assert(r.span <= r.baseline);
  return r;
}
for (let k = 0; k < 120; k++) { checkPlan(randItems(0.5), rnd(1, 3)); n.attended++; }
// 손이 묶이는 가열 2개 + 화구 2개: 두 가열이 시간상 겹치지 않아야 한다
{ const r = checkPlan([{ name: '전', prep: 5, heat: 10, finish: 2, attended: true }, { name: '잡채', prep: 5, heat: 10, finish: 2, attended: true }], 2); const hs = r.tasks.filter(x => x.phase === '가열'); assert(hs[0].end <= hs[1].start + EPS || hs[1].end <= hs[0].start + EPS); n.attended++; }
assert.throws(() => K.plan([{ name: 'a', prep: 1, heat: 1, finish: 1, attended: 'yes' }], 1));

// 2) 새 계획은 v0.1.0보다 나쁘지 않다(점수 사전식 비교), 손이 안 묶이는 입력에서
for (let k = 0; k < 120; k++) {
  const items = randItems(0).map(x => ({ name: x.name, prep: x.prep, heat: x.heat, finish: x.finish })), b = rnd(1, 3);
  const a = K.plan(items, b), o = OLD.plan(items, b);
  for (let i = 0; i < a.score.length; i++) { if (a.score[i] < o.score[i]) break; assert(a.score[i] === o.score[i], `새 점수가 나쁨 ${a.score} vs ${o.score}`); }
  n.notWorse++;
}

// 3) 요리 중 시뮬레이션
function invariants(st) {
  const rh = st.steps.filter(x => x.status === 'running' && x.hand); assert(rh.length <= 1, '손 동시 작업');
  const rb = st.steps.filter(x => x.status === 'running' && x.phase === 1);
  assert.equal(new Set(rb.map(x => x.burner)).size, rb.length, '같은 화구 중복');
  rb.forEach(x => assert(x.burner >= 0 && x.burner < st.burners));
  for (const x of st.steps) if (x.phase > 0 && x.status !== 'pending') assert.equal(st.steps.find(y => y.menu === x.menu && y.phase === x.phase - 1).status, 'done', '순서 위반');
}
function pendingValid(st, now) {
  const pend = st.steps.filter(x => x.status === 'pending');
  for (const x of pend) { assert(x.ps >= now - EPS, '과거 배치 ' + x.ps + '<' + now); assert(x.pe <= st.E + EPS); }
  for (const m of new Set(pend.map(x => x.menu))) {
    const l = pend.filter(x => x.menu === m).sort((a, b) => a.phase - b.phase);
    for (let i = 1; i < l.length; i++) assert(l[i - 1].pe <= l[i].ps + EPS, '단계 순서');
    const prev = st.steps.find(y => y.menu === m && y.phase === l[0].phase - 1);
    if (prev && prev.status === 'running') assert(l[0].ps >= prev.s + prev.dur + (prev.extra || 0) - EPS, '진행 중 단계보다 먼저 시작');
  }
  const hand = pend.filter(x => x.hand);
  for (let i = 0; i < hand.length; i++) for (let j = i + 1; j < hand.length; j++) assert(!(hand[i].ps < hand[j].pe - EPS && hand[i].pe > hand[j].ps + EPS), '남은 일 손 겹침');
  for (let b = 0; b < st.burners; b++) { const l = pend.filter(x => x.phase === 1 && x.burner === b); for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) assert(!(l[i].ps < l[j].pe - EPS && l[i].pe > l[j].ps + EPS), '남은 화구 겹침'); }
}
function simulate(items, burners, lates) {
  const res = K.plan(items, burners), meal = 18 * 60, st = K.cookInit(res, meal, burners);
  let now = meal - res.span; K.cookAdvance(st, now);
  let movedTotal = 0, lateTotal = 0;
  for (let tick = 0; tick < 900 && !K.cookFinished(st); tick++, now++) {
    K.cookAdvance(st, now);
    if (lates.includes(tick)) { const r = K.cookLate(st, now, 5); K.cookAdvance(st, now); pendingValid(st, now); movedTotal += r.moved; lateTotal += 5; n.late++; assert(st.E >= st.target); }
    for (let guard = 0; guard < 50; guard++) {
      const v = K.cookView(st, now); let acted = false;
      if (v.hand && v.hand.s + v.hand.dur + (v.hand.extra || 0) <= now + EPS) { K.cookDone(st, v.hand.id, now); acted = true; }
      else for (const a of v.burnerAlerts) { if (a.kind === 'on') K.cookStart(st, a.step.id, now); else K.cookDone(st, a.step.id, now); acted = true; break; }
      if (!acted) break;
      K.cookAdvance(st, now); if (!lates.length) { const E0 = st.E; K.cookReplan(st, now); assert.equal(st.E, E0, '정시 진행인데 식사 시각이 변함'); }
      invariants(st);
    }
    invariants(st);
  }
  assert(K.cookFinished(st), '끝나지 않음');
  const lastEnd = Math.max(...st.steps.map(x => x.e));
  assert(lastEnd <= st.E + EPS, `식사 시각 ${st.E}보다 늦게 끝남 ${lastEnd}`);
  if (!lates.length) assert.equal(lastEnd, meal);
  return { moved: movedTotal, late: lateTotal, E: st.E - st.target };
}
let over = 0, maxOver = 0;
for (let k = 0; k < 60; k++) { simulate(randItems(0.4), rnd(1, 3), []); n.sim++; }
for (let k = 0; k < 60; k++) {
  const items = randItems(0.4), b = rnd(1, 3), span = K.plan(items, b).span;
  const r = simulate(items, b, [rnd(0, Math.max(1, span - 1))]);
  assert(r.E <= r.late + 15, `지연 ${r.late}분인데 식사가 ${r.E}분 밀림`);
  if (r.E > r.late) { over++; maxOver = Math.max(maxOver, r.E - r.late); }
  n.sim++;
}
for (let k = 0; k < 40; k++) {
  const items = randItems(0.4), b = rnd(1, 3), span = K.plan(items, b).span, lt = [rnd(0, span), rnd(0, span), rnd(0, span)];
  const r = simulate(items, b, [...new Set(lt)]); assert(r.E <= r.late + 15); n.sim++;
}
// 5분 늦음 직접 시나리오: 틈이 없는 일정은 늦은 만큼 밀리고, 틈이 있으면 덜 밀린다
{
  const items = [{ name: 'A', prep: 10, heat: 10, finish: 5 }], res = K.plan(items, 1), st = K.cookInit(res, 600, 1);
  let now = 600 - res.span; K.cookAdvance(st, now);
  const r = K.cookLate(st, now, 5);
  assert.equal(r.E, 605); assert.equal(st.E, 605); n.misc++;
  const r2 = K.cookLate(st, now, 5); assert.equal(r2.E, 610); assert.equal(st.lagTotal, 10);
  const items2 = [{ name: '긴 국', prep: 2, heat: 40, finish: 1 }, { name: '나물', prep: 3, heat: 3, finish: 2 }];
  const res2 = K.plan(items2, 2), s2 = K.cookInit(res2, 720, 2); const t2 = 720 - res2.span; K.cookAdvance(s2, t2);
  const r3 = K.cookLate(s2, t2, 5); assert(r3.E - 720 <= 5); n.misc++;
}
// 손 보호: 진행 중인 손 작업이 없을 때 늦음 → holdUntil
{ const st = K.cookInit(K.plan([{ name: 'A', prep: 3, heat: 20, finish: 2 }], 1), 600, 1); const now = 600 - 25 - 5; /* 아직 시작 전 */
  const r = K.cookLate(st, now, 5); assert(st.holdUntil === now + 5); assert(st.steps[0].ps >= now + 5 - EPS); assert(r.E >= 600); n.misc++; }

// 4) 링크 공유
for (const sc of SCENES) {
  const items = sc.menus.map(m => ({ name: m.name, prep: m.prep, heat: m.heat, finish: m.finish, attended: m.attended })), meal = K.parseClock(sc.meal);
  const link = K.shareEncode(items, sc.burners, meal, sc.id, null, 0);
  const d = K.shareDecode(link);
  assert.deepEqual(d.items, items); assert.equal(d.meal, meal); assert.equal(d.burners, sc.burners); assert.equal(d.scene, sc.id); assert.equal(d.k, null);
  assert(/^[A-Za-z0-9_-]+$/.test(link)); assert(link.length < 900, 'link ' + link.length);
  const st = K.cookInit(K.plan(items, sc.burners), meal, sc.burners); let now = meal - K.plan(items, sc.burners).span; K.cookAdvance(st, now);
  K.cookLate(st, now, 5);
  const link2 = K.shareEncode(items, sc.burners, meal, sc.id, st, now + 3);
  assert(link2.length < 2000, 'link2 ' + link2.length);
  const d2 = K.shareDecode(link2); assert(d2.k && d2.k.E === Math.round(st.E));
  const st2 = K.stepsFromShare(d2); assert.equal(st2.steps.length, items.length * 3); assert.equal(st2.E, Math.round(st.E));
  n.share++;
}
for (const bad of ['', 'abc', '!!!', K.shareEncode.length ? Buffer.from('{"v":2}').toString('base64url') : '', Buffer.from('{"v":1,"e":1080,"b":9,"m":[["a",1,1,1,0]]}').toString('base64url'), Buffer.from('{"v":1,"e":1080,"b":2,"m":[["a",0,1,1,0]]}').toString('base64url'), Buffer.from('{"v":1,"e":99999,"b":2,"m":[["a",1,1,1,0]]}').toString('base64url'), Buffer.from('{"v":1,"e":1080,"b":2,"m":[["a",1,1,1,0]],"k":{"n":1,"E":1,"s":[[1,2,7,0],[1,2,0,0],[1,2,0,0]]}}').toString('base64url'), Buffer.from('{"v":1,"e":1080,"b":2,"m":[null]}').toString('base64url')]) assert.throws(() => K.shareDecode(bad), /./, 'bad: ' + bad);
const xss = K.shareDecode(K.shareEncode([{ name: '<img src=x onerror=alert(1)>', prep: 1, heat: 1, finish: 1 }], 1, 1080, null, null, 0)); assert.equal(xss.items[0].name, '<img src=x onerror=alert(1)>'); n.share++;
assert.equal(K.parseClock('18:05'), 1085); assert(Number.isNaN(K.parseClock('25:00'))); assert(Number.isNaN(K.parseClock(''))); n.misc++;

// 5) 예시 상차림: 값 범위, 출처 키, 설날 날짜
for (const sc of SCENES) {
  const items = sc.menus.map(m => ({ name: m.name, prep: m.prep, heat: m.heat, finish: m.finish, attended: m.attended }));
  K.validate(items, sc.burners); const r = K.plan(items, sc.burners); assert(r.span > 0);
  for (const m of sc.menus) for (const [f, key] of Object.entries(m.src)) { assert(SOURCES[key], '없는 출처 ' + key); assert(['prep', 'heat', 'finish'].includes(f)); }
  assert(Number.isFinite(K.parseClock(sc.meal))); n.scene++;
}
assert.equal(SCENES.find(s => s.id === 'seol-lunch').menus.find(m => m.name === '갈비찜').heat, 60);
assert.equal(SCENES.find(s => s.id === 'seol-eve').menus.find(m => m.name === '떡국').heat, 13);
assert.equal(SCENES.find(s => s.id === 'seol-eve').menus.find(m => m.name === '떡국').src.heat, 'rda');
// 설날 2027-02-07 일요일(출처: 월력요항)을 달력 계산으로도 확인
assert.equal(new Date('2027-02-07T00:00:00+09:00').getUTCDay(), 6 /* UTC로는 토요일 15:00 → KST 일요일 */);
assert.equal(new Date('2027-02-07T12:00:00+09:00').toLocaleDateString('en-US', { weekday: 'short', timeZone: 'Asia/Seoul' }), 'Sun');
assert.equal(new Date('2027-02-06T12:00:00+09:00').toLocaleDateString('en-US', { weekday: 'short', timeZone: 'Asia/Seoul' }), 'Sat'); n.misc++;

console.log('PASS v0.2.0', JSON.stringify(n), `| 늦음 시뮬레이션에서 늦은 분보다 더 밀린 경우 ${over}건(최대 +${maxOver}분)`);
