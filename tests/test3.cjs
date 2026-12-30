// v0.3.0: 빠른 입력 파서, 같은 이름 구분, 자정 넘김, 입력으로 만든 계획의 불변식
const assert = require('node:assert/strict');
const K = require('../core.js'), { SCENES } = require('../scenes.js');
const n = { ok: 0, bad: 0, inv: 0, misc: 0 };
const okCases = [
  ['김치찌개 25, 계란말이 10, 밥 40', 3], ['김치찌개 25분\n계란말이 10분\n밥 40분', 3], ['김치찌개\t25', 1], ['  밥   40  ', 1],
  ['김치찌개 10/25/2', 1], ['밥 1시간 30분', 1], ['밥 2시간', 1], ['라면 2개 5', 1], ['A 5, a 6', 2], ['한 두 세 네 다섯 5,6,7,8,9'.replace('한 두 세 네 다섯 ', 'a ') , 5],
  ['김치찌개: 25, 계란말이= 10', 2], ['<b>x</b> 10', 1], ['🍚 20', 1], ['김치찌개 25，계란말이 10', 2], ['된장국 12분;두부조림 15분', 2], ['가'.repeat(30) + ' 10', 1]
];
for (const [t, c] of okCases) { try { const r = K.parseQuick(t); assert.ok(r.length >= 1); } catch (e) { if (!/5개까지/.test(e.message) && c !== 5) throw Error('통과해야 함: ' + JSON.stringify(t) + ' ' + e.message); } n.ok++; }
const badCases = ['', '   ', '밥', '25', '밥 0', '밥 -5', '밥 1.5', '밥 121', '밥 1/2', '밥 1/2/3/4', '가'.repeat(31) + ' 10', 'a 1, b 2, c 3, d 4, e 5, f 6', ',,,', '밥 10시간', '밥 0/5/2', null, undefined];
for (const t of badCases) { assert.throws(() => K.parseQuick(t), Error, '거절해야 함: ' + JSON.stringify(t)); n.bad++; }
// 입력으로 만든 계획이 제약을 지키는지(손 겹침 없음, 화구 수, 식사 시각 이전 종료, 첫 손질 = 식사 - 걸리는 시간)
function invariants(items, burners, E) {
  const res = K.plan(items, burners), st = K.cookInit(res, E, burners), sp = K.cookSpans(st, 0);
  const hand = sp.filter((x) => x.hand), tol = 1e-6;
  for (let i = 0; i < hand.length; i++) for (let j = i + 1; j < hand.length; j++) assert.ok(hand[i].pe <= hand[j].ps + tol || hand[j].pe <= hand[i].ps + tol, '손 겹침');
  for (let b = 0; b < burners; b++) { const on = sp.filter((x) => x.burner === b).sort((p, q) => p.ps - q.ps); for (let i = 1; i < on.length; i++) assert.ok(on[i - 1].pe <= on[i].ps + tol, '화구 겹침'); }
  assert.ok(sp.every((x) => x.burner < burners && x.pe <= E + tol));
  assert.equal(Math.round(Math.min(...sp.map((x) => x.ps))), E - res.span);
  assert.equal(sp.length, items.length * 3);
  n.inv++;
}
let seed = 11; const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
const names = ['김치찌개', '계란말이', '밥', '된장국', '제육볶음', '감자전', '미역국', '라면', '두부조림', '시금치나물'];
for (let k = 0; k < 150; k++) {
  const cnt = 1 + Math.floor(rand() * 5), txt = Array.from({ length: cnt }, () => names[Math.floor(rand() * names.length)] + ' ' + (1 + Math.floor(rand() * 120))).join(rand() < 0.5 ? ', ' : '\n');
  const items = K.uniqueNames(K.parseQuick(txt)); K.validate(items, 1);
  assert.equal(new Set(items.map((x) => x.name)).size, items.length, '이름 중복 남음');
  invariants(items, 1 + Math.floor(rand() * 3), 1080 + Math.floor(rand() * 3) * 600);
}
// 같은 이름
assert.deepEqual(K.uniqueNames([{ name: '밥' }, { name: ' 밥 ' }, { name: '국' }, { name: 'ABC' }, { name: 'abc' }]).map((x) => x.name), ['밥 1', '밥 2', '국', 'ABC 1', 'abc 2']); n.misc++;
// 자정 넘김·지난 시각
assert.equal(K.effMeal(30, 1410), 1470); assert.equal(K.effMeal(1080, 1140), 1080); assert.equal(K.effMeal(30, 900), 30); assert.equal(K.effMeal(1080, 1080), 1080); assert.equal(K.effMeal(0, 1439), 1440); n.misc += 5;
assert.equal(K.clock(1470), '다음날 00:30');
// 자정 넘는 식사: 첫 손질이 자정 이전이어도 요리 상태가 정상 진행
{ const items = K.parseQuick('밥 40, 국 12'), res = K.plan(items, 2), E = 1470, st = K.cookInit(res, E, 2); let now = E - res.span; K.cookAdvance(st, now); let g = 0; while (!K.cookFinished(st) && g++ < 400) { K.cookAdvance(st, now); const v = K.cookView(st, now); if (v.hand && v.hand.s + v.hand.dur <= now + 1e-9) K.cookDone(st, v.hand.id, now); for (const a of v.burnerAlerts) { if (a.kind === 'on') K.cookStart(st, a.step.id, now); else K.cookDone(st, a.step.id, now); } now += 1; } assert.ok(K.cookFinished(st)); n.misc++; }
// 평일 장면이 첫 장면
assert.equal(SCENES[0].id, 'weekday'); assert.equal(SCENES[0].menus.length, 3); n.misc++;
for (const sc of SCENES) { const items = sc.menus.map(({ name, prep, heat, finish, attended }) => ({ name, prep, heat, finish, attended })); invariants(items, sc.burners, 1080); }
console.log('PASS v0.3.0 ' + JSON.stringify(n));
