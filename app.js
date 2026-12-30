'use strict';
/* 같이끝 화면 v0.2.0: 계획(시간표 그림·편집) / 요리 중 / 공유받은 화면. 계산은 core.js, 예시 값은 scenes.js */
const K = Kitchen, SC = Scenes;
const NS = 'http://www.w3.org/2000/svg';
const $ = (id) => document.getElementById(id);
const PAL = [
  { fill: '#E9B949', ink: '#241E18' }, { fill: '#B4482A', ink: '#FFF8EE' }, { fill: '#A9C47F', ink: '#241E18' },
  { fill: '#F6F1E7', ink: '#241E18' }, { fill: '#7A4B2A', ink: '#FFF8EE' }
];
const INK = '#211C18', PAPER = '#FBF6EC', IRON = '#2A2420';
const PH = ['준비', '가열', '마무리'], PHK = ['prep', 'heat', 'finish'];
const NUM = ['', '한', '두', '세', '네', '다섯'];

function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) { if (c == null || c === false) continue; e.append(c.nodeType ? c : document.createTextNode(String(c))); }
  return e;
}
function s(tag, attrs = {}, ...kids) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, v);
  for (const c of kids.flat()) { if (c == null) continue; e.append(c.nodeType ? c : document.createTextNode(String(c))); }
  return e;
}
const trunc = (t, n) => (t.length > n ? t.slice(0, Math.max(1, n - 1)) + '…' : t);
const clockTxt = (m) => K.clock(m);
const minsOfDay = (d) => d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
function fmtTimer(sec) {
  const neg = sec < 0, a = Math.floor(Math.abs(sec)), hh = Math.floor(a / 3600), mm = Math.floor((a % 3600) / 60), ss = a % 60;
  const body = (hh ? hh + ':' + String(mm).padStart(2, '0') : String(mm).padStart(2, '0')) + ':' + String(ss).padStart(2, '0');
  return (neg ? '+' : '') + body;
}

/* ───────────── 상태 ───────────── */
const S = { sceneId: null, menus: [], burners: 2, meal: '18:00' };
let quickBad = false, mealTouched = false, autoNote = false;
let current = null;        // { items, res, meal }
let uid = 0;

function loadScene(id) {
  quickBad = false; $('quick-err').textContent = '';
  const sc = SC.SCENES.find((x) => x.id === id) || SC.SCENES[0];
  mealTouched = !sc.soon; autoNote = false;
  S.sceneId = sc.id; S.burners = sc.burners; S.meal = sc.meal;
  if (sc.soon && !demoOn) { const sp = K.plan(sc.menus, sc.burners).span, t = Math.ceil((minsOfDay(new Date()) + sp + 10) / 5) * 5; S.meal = K.clock(((t % 1440) + 1440) % 1440).replace(/^\D+/, ''); }
  S.menus = sc.menus.map((m) => ({ name: m.name, prep: m.prep, heat: m.heat, finish: m.finish, attended: !!m.attended, src: { ...m.src }, hint: { ...m.hint }, mine: {} }));
  $('meal').value = S.meal;
  for (const r of document.querySelectorAll('input[name=burners]')) r.checked = Number(r.value) === S.burners;
  renderScenes(); renderMenus(); recompute();
}

/* ───────────── 계획 화면 ───────────── */
function renderScenes() {
  const ul = $('scenes'); ul.replaceChildren();
  for (const sc of SC.SCENES) {
    const on = S.sceneId === sc.id;
    ul.append(h('li', {}, h('button', { type: 'button', class: 'scene', 'aria-pressed': on ? 'true' : 'false', onclick: () => loadScene(sc.id) },
      h('span', { class: 'scene-t' }, sc.title), h('span', { class: 'scene-lead', 'aria-hidden': 'true' }), h('span', { class: 'scene-s' }, sc.sub))));
  }
  const sc = SC.SCENES.find((x) => x.id === S.sceneId);
  $('scene-story').textContent = sc ? sc.story : '내가 고친 값으로 계산하고 있어요.';
}
function tagFor(m, f) { return m.mine[f] ? ['mine', '내 값'] : m.src[f] ? ['ref', '출처 ' + SC.SOURCES[m.src[f]].n] : ['ex', '예시']; }

function renderMenus() {
  const ul = $('menus'); ul.replaceChildren();
  S.menus.forEach((m, i) => {
    const pal = PAL[i % 5], id = 'm' + (++uid);
    const li = h('li', { class: 'menu' });
    const sw = s('svg', { viewBox: '0 0 28 28', width: 28, height: 28, 'aria-hidden': 'true', focusable: 'false', class: 'swatch' }, s('circle', { cx: 14, cy: 14, r: 12, fill: pal.fill, stroke: INK, 'stroke-width': 2 }), s('circle', { cx: 14, cy: 14, r: 7, fill: 'none', stroke: pal.ink, 'stroke-opacity': 0.55, 'stroke-width': 1.5 }));
    const name = h('input', { type: 'text', value: m.name, maxlength: 30, 'aria-label': `${i + 1}번째 음식 이름`, class: 'name', autocomplete: 'off', oninput: (e) => { m.name = e.target.value; touch(); } });
    const del = h('button', { type: 'button', class: 'del', 'aria-label': `${m.name} 빼기`, disabled: S.menus.length <= 1, onclick: () => { S.menus.splice(i, 1); touch(); renderMenus(); recompute(); } }, '빼기');
    const times = h('div', { class: 'times' });
    PHK.forEach((f, k) => {
      const [cls, txt] = tagFor(m, f);
      times.append(h('label', {}, h('span', { class: 'lab' }, PH[k], ' ', h('em', { class: 'tag ' + cls }, txt)),
        h('input', { type: 'number', inputmode: 'numeric', min: 1, max: 120, step: 1, value: m[f], 'aria-label': `${m.name || '음식'} ${PH[k]} 시간(분)`, oninput: (e) => { m[f] = e.target.value === '' ? NaN : Number(e.target.value); m.mine[f] = true; touch(); const t = e.target.closest('label').querySelector('.tag'); t.className = 'tag mine'; t.textContent = '내 값'; } })));
    });
    const att = h('label', { class: 'att' }, h('input', { type: 'checkbox', checked: m.attended, onchange: (e) => { m.attended = e.target.checked; const p = e.target.closest('li').querySelector('.src'); if (p) p.textContent = p.textContent.replace(/ 이름을 보고[^]*$/, ''); m.guess = false; touch(); } }), h('span', {}, '가열하는 동안 손이 묶여요 ', h('small', {}, '(전 부치기·볶음)')));
    const refs = PHK.filter((f) => m.src[f] && !m.mine[f]).map((f) => `${PH[PHK.indexOf(f)]} ${m[f]}분은 공개 자료 ${SC.SOURCES[m.src[f]].n}번 값`);
    const note = h('p', { class: 'src' }, refs.length ? refs.join(', ') + '. 나머지는 예시값이에요.' : '모든 시간이 예시값이에요. 내 레시피대로 고쳐 주세요.', (m.hint && m.hint.heat && m.src.heat && !m.mine.heat ? ' ' + m.hint.heat + '.' : '') + (m.guess && m.attended ? ' 이름을 보고 손이 계속 묶이는 가열로 짐작해 체크했어요. 아니면 풀어 주세요.' : ''));
    li.append(h('div', { class: 'menu-head' }, sw, name, del), times, att, note);
    ul.append(li);
  });
  $('add').disabled = S.menus.length >= 5;
}
function touch() { quickBad = false; $('quick-err').textContent = ''; S.sceneId = null; renderScenes(); recompute(); }

function readItems() {
  const items = S.menus.map((m) => ({ name: (m.name || '').trim(), prep: m.prep, heat: m.heat, finish: m.finish, attended: !!m.attended }));
  const burners = Number(document.querySelector('input[name=burners]:checked').value);
  const clockMin = K.parseClock($('meal').value);
  if (Number.isNaN(clockMin)) { const e = Error('먹을 시각을 입력해 주세요.'); e.where = 'meal'; throw e; }
  K.validate(items, burners);
  const named = K.uniqueNames(items), renamed = named.some((x, i) => x.name !== items[i].name);
  return { items: named, renamed, burners, mealMin: demoOn ? clockMin : K.effMeal(clockMin, minsOfDay(new Date())), clockMin };
}

const PK = 'gachikkeut.plan.v1';
function savePlan() {
  if (applyingSaved) return;
  try { localStorage.setItem(PK, JSON.stringify({ S: { sceneId: S.sceneId, burners: S.burners, meal: S.meal, menus: S.menus } })); } catch (e) { /* 저장 불가는 무시 */ }
}
let applyingSaved = false;
function restorePlan() {
  try {
    const r = JSON.parse(localStorage.getItem(PK)); if (!r || !r.S || !Array.isArray(r.S.menus)) return false;
    const m = r.S.menus.map((x) => ({ name: String(x.name).slice(0, 12), prep: x.prep, heat: x.heat, finish: x.finish, attended: !!x.attended, src: x.src || {}, hint: x.hint || {}, mine: x.mine || {} }));
    K.validate(m.map(({ name, prep, heat, finish, attended }) => ({ name, prep, heat, finish, attended })), r.S.burners);
    if (!/^\d\d:\d\d$/.test(r.S.meal)) return false;
    mealTouched = true; autoNote = false;
    S.sceneId = r.S.sceneId && SC.SCENES.some((x) => x.id === r.S.sceneId) ? r.S.sceneId : null; S.burners = r.S.burners; S.meal = r.S.meal; S.menus = m;
    $('meal').value = S.meal; for (const q of document.querySelectorAll('input[name=burners]')) q.checked = Number(q.value) === S.burners;
    renderScenes(); renderMenus(); recompute(); return true;
  } catch (e) { return false; }
}
function setStale(msg) {
  current = null;
  $('btn-cook').disabled = true; $('btn-share').disabled = true; $('share-box').hidden = true;
  $('h1').replaceChildren('시간표를 아직', h('br'), h('span', {}, '짜지 못했어요.'));
  $('facts').replaceChildren(); $('when').textContent = '';
  $('drawing').replaceChildren(h('p', { class: 'empty' }, msg)); $('steps').replaceChildren(); $('status').textContent = '';
  document.title = '같이끝 · 손 하나로 한 상을 같이 끝내는 조리 시간표';
}
function recompute() {
  let r;
  if (quickBad) { setStale('위 입력을 고치면 시간표가 나와요.'); return; }
  try { r = readItems(); } catch (e) {
    if (e.where === 'meal') { $('quick-err').textContent = e.message; $('error').textContent = ''; } else { $('error').textContent = e.message; $('quick-err').textContent = ''; }
    setStale('값을 고치면 시간표가 나와요.'); return;
  }
  $('error').textContent = ''; $('quick-err').textContent = ''; $('btn-cook').disabled = false; $('btn-share').disabled = false;
  S.meal = $('meal').value; S.burners = r.burners;
  const res = K.plan(r.items, r.burners);
  current = { ...r, res };
  renderHero(); renderBoard(); renderWhen(); savePlan();
}
function renderWhen() {
  const { res, mealMin, clockMin, renamed } = current, nowM = wallNow(), startM = mealMin - res.span, out = [];
  if (autoNote && !mealTouched) out.push('먹을 시각은 지금 시작해 10분쯤 여유 있게 끝나는 시각으로 잡았어요. 바꾸려면 「먹을 시각」을 고치세요.');
  if (renamed) out.push('같은 이름이 있어 뒤에 번호를 붙였어요.');
  if (mealMin !== clockMin) out.push(`먹을 시각 ${clockTxt(clockMin)}은 지금(${clockTxt(nowM)})보다 이르지만 6시간 안이라 자정을 넘긴 다음날 식사로 봤어요.`);
  if (!demoOn && startM < nowM - 1e-9) {
    const nowE = clockTxt(Math.ceil(nowM + res.span));
    out.push(mealMin < nowM ? `먹을 시각 ${clockTxt(mealMin)}은 이미 지났어요(지금 ${clockTxt(nowM)}). 「요리 시작」에서 지금 바로 시작하면 식사는 ${nowE}이에요.`
      : `첫 손질 시각 ${clockTxt(startM)}이 이미 지났어요(지금 ${clockTxt(nowM)}). 「요리 시작」에서 지금 바로 시작하면 식사는 ${nowE}이에요.`);
  }
  if (res.span > 720) out.push('걸리는 시간이 12시간이 넘어요. 입력한 분이 맞는지 확인해 주세요.');
  $('when').textContent = out.join(' ');
}
function renderHero() {
  const { items, burners, mealMin, res } = current;
  $('h1').replaceChildren('손은 하나, 화구는 ' + burners + '.', h('br'), h('span', {}, `${NUM[items.length]} 가지를 ${clockTxt(mealMin)}에 같이.`));
  document.title = `같이끝 · ${clockTxt(mealMin)}에 ${items.length}가지를 같이 끝내는 시간표`;
}
function spansFromPlan() {
  const { res, mealMin, burners } = current;
  return K.cookSpans(K.cookInit(res, mealMin, burners), 0);
}
function renderBoard() {
  const { items, res, mealMin, burners } = current;
  const row = res.rows.slice().sort((a, b) => b.afterHeat - a.afterHeat)[0];
  $('facts').replaceChildren(
    h('div', {}, h('dt', {}, '첫 손질'), h('dd', {}, h('b', {}, clockTxt(mealMin - res.span)))),
    h('div', {}, h('dt', {}, '걸리는 시간'), h('dd', {}, h('b', {}, res.span + '분'), h('small', {}, `하나씩 차례로 하면 ${res.baseline}분`))),
    h('div', {}, h('dt', {}, '가장 오래 기다리는 음식'), h('dd', {}, h('b', {}, row.name), h('small', {}, `가열 끝 ${row.afterHeat}분 뒤 식사`)))
  );
  $('status').textContent = `${res.candidates}가지 순서를 비교했어요`;
  $('drawing').replaceChildren(drawBoard({ spans: spansFromPlan(), E: mealMin, burners, menus: items.map((x) => x.name), now: null }));
  renderSteps($('steps'), spansFromPlan(), items);
}

function renderSteps(ol, spans, items, nowMin) {
  ol.replaceChildren();
  const list = spans.slice().sort((a, b) => a.a - b.a || a.b - b.b);
  for (const sp of list) {
    const pal = PAL[sp.menu % 5];
    const res = sp.phase === 1 ? '화구 ' + (sp.burner + 1) + (sp.hand ? ' + 손' : '') : '손';
    const dot = s('svg', { viewBox: '0 0 16 16', width: 16, height: 16, 'aria-hidden': 'true', focusable: 'false', class: 'dot' }, s('circle', { cx: 8, cy: 8, r: 6.5, fill: pal.fill, stroke: INK, 'stroke-width': 1.6 }));
    const st = sp.status === 'done' ? '완료' : sp.status === 'running' ? '하는 중' : '';
    ol.append(h('li', { class: 'st-' + sp.status },
      h('time', {}, clockTxt(sp.a)), dot, h('span', { class: 'what' }, h('b', {}, sp.name), ' ', PH[sp.phase], ' ', h('small', {}, Math.round(sp.b - sp.a) + '분')),
      h('span', { class: 'res' }, res), st ? h('span', { class: 'stat' }, st) : null));
  }
}

/* ───────────── 시간표 그림 (SVG) ───────────── */
function handGlyph(cx, cy, c) {
  const x = cx - 13, y = cy - 15;
  return s('g', { fill: 'none', stroke: c, 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
    s('path', { d: `M${x + 5} ${y + 14} V${y + 5} a2 2 0 0 1 4 0 V${y + 13} M${x + 9} ${y + 12} V${y + 2} a2 2 0 0 1 4 0 V${y + 12} M${x + 13} ${y + 12} V${y + 3.5} a2 2 0 0 1 4 0 V${y + 13} M${x + 17} ${y + 13} V${y + 7} a2 2 0 0 1 4 0 V${y + 18} c0 6 -3 9 -8 9 h-3 c-5 0 -7 -3 -9 -7 l-3 -6 a2 2 0 0 1 3.5 -2 L${x + 5} ${y + 14}` }));
}
function burnerGlyph(cx, cy, c) {
  const ticks = [];
  for (let a = 0; a < 8; a++) { const r1 = 22, r2 = 27, t = (a * Math.PI) / 4; ticks.push(s('line', { x1: cx + r1 * Math.cos(t), y1: cy + r1 * Math.sin(t), x2: cx + r2 * Math.cos(t), y2: cy + r2 * Math.sin(t) })); }
  return s('g', { fill: 'none', stroke: c, 'stroke-width': 2, 'stroke-linecap': 'round' }, s('circle', { cx, cy, r: 17 }), s('circle', { cx, cy, r: 9 }), s('circle', { cx, cy, r: 2.5, fill: c }), ticks);
}

function drawBoard(o) {
  const { spans, E, burners, menus, now } = o, id = ++uid;
  const W = 340, G = 44, gap = 5, AW = W - G - 4, top = 100;
  const unit = (AW - gap * burners) / (1.3 + burners), laneW = [unit * 1.3, ...Array(burners).fill(unit)];
  const laneX = []; { let x = G; for (const w of laneW) { laneX.push(x); x += w + gap; } }
  const tMin = Math.min(...spans.map((x) => x.a)), tMax = Math.max(E, ...spans.map((x) => x.b));
  const R = Math.max(tMax - tMin, 10), ppm = Math.max(5, Math.min(11, 560 / R));
  const yOf = (t) => top + (t - tMin) * ppm, yEnd = yOf(tMax);
  const n = menus.length, tableTop = yEnd + 18, plateR = Math.max(14, Math.min(24, AW / n / 2 - 6)), tableH = plateR * 2 + 50, H = tableTop + tableH + 12;
  const first = clockTxt(tMin), last = clockTxt(tMax);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'board-svg', role: 'img', 'aria-labelledby': `bt${id} bd${id}`, preserveAspectRatio: 'xMidYMin meet' });
  svg.append(s('title', { id: 'bt' + id }, `부엌 시간표 ${first}부터 ${last}까지`),
    s('desc', { id: 'bd' + id }, `손 한 줄과 화구 ${burners}줄에 ${menus.join(', ')}의 준비·가열·마무리가 놓여 있고, 모두 ${last}에 상으로 모입니다. 아래 시각순 목록에 같은 내용이 글로 있습니다.`),
    s('defs', {}, s('pattern', { id: 'hatch' + id, width: 7, height: 7, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, s('line', { x1: 0, y1: 0, x2: 0, y2: 7, stroke: INK, 'stroke-opacity': 0.28, 'stroke-width': 2 }))));
  // 화구판(상단)
  svg.append(s('rect', { x: G - 2, y: 4, width: AW + 4, height: 82, rx: 14, fill: IRON }));
  laneW.forEach((w, i) => {
    const cx = laneX[i] + w / 2;
    svg.append(i === 0 ? handGlyph(cx, 38, PAPER) : burnerGlyph(cx, 38, PAPER));
    svg.append(s('text', { x: cx, y: 76, 'text-anchor': 'middle', fill: PAPER, 'font-size': 11, 'font-weight': 700 }, i === 0 ? '손' : '화구 ' + i));
  });
  // 레인 바탕과 눈금
  laneW.forEach((w, i) => svg.append(s('rect', { x: laneX[i], y: top - 6, width: w, height: yEnd - top + 12, rx: 8, fill: INK, 'fill-opacity': i === 0 ? 0.07 : 0.045 })));
  const stepT = R > 110 ? 20 : 10;
  for (let t = Math.ceil(tMin / stepT) * stepT; t < tMax; t += stepT) {
    if (Math.abs(yOf(t) - yOf(tMin)) < 12 || Math.abs(yEnd - yOf(t)) < 12 || (now != null && Math.abs(yOf(t) - yOf(now)) < 12)) continue;
    svg.append(s('line', { x1: G, x2: W - 2, y1: yOf(t), y2: yOf(t), stroke: INK, 'stroke-opacity': 0.14, 'stroke-dasharray': '2 4' }), s('text', { x: G - 6, y: yOf(t) + 3.5, 'text-anchor': 'end', 'font-size': 10, fill: '#5B5148' }, clockTxt(t)));
  }
  svg.append(s('text', { x: G - 6, y: yOf(tMin) + 4, 'text-anchor': 'end', 'font-size': 11, 'font-weight': 800, fill: INK }, first));
  // 가열이 끝난 뒤 식사까지 기다리는 구간(점선)
  for (const sp of spans) if (sp.phase === 1) {
    const cx = laneX[sp.burner + 1] + laneW[sp.burner + 1] / 2, y1 = yOf(sp.b), y2 = yEnd;
    if (y2 - y1 > 4) svg.append(s('line', { x1: cx, x2: cx, y1, y2, stroke: PAL[sp.menu % 5].fill === '#F6F1E7' ? INK : PAL[sp.menu % 5].fill, 'stroke-width': 4, 'stroke-linecap': 'round', 'stroke-dasharray': '0.1 8', 'stroke-opacity': 0.9 }));
  }
  const bar = (sp, lane, ghost) => {
    const pal = PAL[sp.menu % 5], x = laneX[lane] + 2, w = laneW[lane] - 4, y = yOf(sp.a), hh = Math.max(3, (sp.b - sp.a) * ppm - 2);
    const g = s('g', { class: 'bar ' + sp.status + (ghost ? ' ghost' : '') });
    g.append(s('rect', { x, y, width: w, height: hh, rx: 6, fill: ghost ? PAPER : pal.fill, 'fill-opacity': ghost ? 0.6 : 1, stroke: INK, 'stroke-width': sp.status === 'running' ? 3.5 : 1.8, 'stroke-dasharray': ghost ? '4 3' : null }));
    if (sp.phase === 1 || ghost) g.append(s('rect', { x, y, width: w, height: hh, rx: 6, fill: `url(#hatch${id})` }));
    const ink = ghost ? INK : pal.ink, cpl = Math.max(2, Math.floor((w - 10) / 11.5));
    if (hh >= 30) g.append(s('text', { x: x + 6, y: y + 15, 'font-size': 12, 'font-weight': 800, fill: ink }, trunc(sp.name, cpl)), s('text', { x: x + 6, y: y + 28, 'font-size': 10.5, 'font-weight': 600, fill: ink }, ghost ? '손 묶임' : `${PH[sp.phase]} ${Math.round(sp.b - sp.a)}분`));
    else if (hh >= 15) g.append(s('text', { x: x + 6, y: y + hh / 2 + 4, 'font-size': 10.5, 'font-weight': 800, fill: ink }, trunc(sp.name + (ghost ? '' : ' ' + PH[sp.phase]), cpl + 1)));
    if (sp.status === 'done') g.append(s('path', { d: `M${x + w - 17} ${y + 8} l4 4 l7 -8`, fill: 'none', stroke: ink, 'stroke-width': 2.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
    svg.append(g);
  };
  for (const sp of spans) {
    if (sp.phase === 1) { bar(sp, sp.burner + 1, false); if (sp.hand) bar(sp, 0, true); } else bar(sp, 0, false);
  }
  // 식사 시각선과 상
  svg.append(s('line', { x1: G - 2, x2: W - 2, y1: yEnd, y2: yEnd, stroke: INK, 'stroke-width': 2.5 }), s('text', { x: G - 6, y: yEnd + 5, 'text-anchor': 'end', 'font-size': 11, 'font-weight': 800, fill: INK }, last));
  svg.append(s('rect', { x: G - 2, y: tableTop, width: AW + 4, height: tableH, rx: 22, fill: '#4A3426', stroke: INK, 'stroke-width': 2 }));
  svg.append(s('text', { x: G + 10, y: tableTop + 15, 'font-size': 10.5, 'font-weight': 700, fill: PAPER, 'fill-opacity': 0.85 }, `${last} 상에 올라요`));
  const rows = {}; for (const sp of spans) if (sp.phase === 1) rows[sp.menu] = E - sp.b;
  menus.forEach((nm, i) => {
    const cx = G + 2 + ((AW - 4) / n) * (i + 0.5), cy = tableTop + 24 + plateR, pal = PAL[i % 5];
    svg.append(s('circle', { cx, cy, r: plateR, fill: pal.fill, stroke: INK, 'stroke-width': 2 }), s('circle', { cx, cy, r: plateR * 0.62, fill: 'none', stroke: pal.ink, 'stroke-opacity': 0.5, 'stroke-width': 1.5 }));
    const cpl = Math.max(3, Math.floor(AW / n / 9));
    svg.append(s('text', { x: cx, y: cy + plateR + 14, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 800, fill: PAPER }, trunc(nm, cpl)));
    if (rows[i] > 0) svg.append(s('text', { x: cx, y: cy + plateR + 26, 'text-anchor': 'middle', 'font-size': 9.5, fill: PAPER, 'fill-opacity': 0.85 }, `${Math.round(rows[i])}분 전 가열 끝`));
  });
  if (now != null && now >= tMin && now <= tMax) {
    const y = yOf(now);
    svg.append(s('line', { x1: G - 2, x2: W - 2, y1: y, y2: y, stroke: '#D9381E', 'stroke-width': 3 }), s('rect', { x: 0, y: y - 9, width: 42, height: 18, rx: 9, fill: '#D9381E' }), s('text', { x: 21, y: y + 4, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 800, fill: '#fff' }, clockTxt(now)));
  }
  return svg;
}

/* ───────────── 공유 ───────────── */
async function shareLink(url, text, msgEl, boxInput) {
  if (boxInput) { boxInput.value = url; }
  try {
    if (navigator.share && !/demo=/.test(location.search)) { await navigator.share({ title: '같이끝 일정', text, url }); msgEl.textContent = '보냈어요.'; return; }
  } catch (e) { if (e && e.name === 'AbortError') { msgEl.textContent = '보내기를 취소했어요. 링크는 아래에 있어요.'; return; } }
  try { await navigator.clipboard.writeText(url); msgEl.textContent = '링크를 복사했어요. 메신저에 붙여 넣으면 가족이 같은 일정을 봐요.'; }
  catch (e) { msgEl.textContent = '아래 링크를 길게 눌러 복사해 주세요.'; if (boxInput) { boxInput.focus(); boxInput.select(); } }
}
function baseUrl() { return location.href.split('#')[0].split('?')[0]; }
function summaryText(items, mealMin, res) { return `같이끝 일정 · ${clockTxt(mealMin - res.span)} 첫 손질 → ${clockTxt(mealMin)} 식사 (${items.map((x) => x.name).join('·')})`; }
function planShare() {
  const { items, burners, mealMin, res } = current;
  const url = baseUrl() + '#s=' + K.shareEncode(items, burners, mealMin, S.sceneId, null, 0);
  $('share-box').hidden = false;
  shareLink(url, summaryText(items, mealMin, res), $('share-msg'), $('share-url'));
}

/* ───────────── 요리 중 ───────────── */
const CK = 'gachikkeut.cook.v1';
const demoParam = Number(new URLSearchParams(location.search).get('demo'));
const demoOn = demoParam > 1;
let demoSpeed = demoOn ? Math.min(600, demoParam) : 1;
// 시연 모드(?demo=N): 요리 화면의 시계가 계획의 첫 손질 시각에서 N배속으로 간다. 화면에 배속을 표시한다.
function wallNow() { return demoOn && current ? current.mealMin - current.res.span : minsOfDay(new Date()); }
let C = null, timerId = null, wakeLock = null, lastAlertKey = '', nowAction = null, lastCardKey = '';

if (demoOn) window.__demo = { speed(n) { if (C && C.clock) { C.clock = { realStart: Date.now(), baseMin: nowMin(), speed: n }; } demoSpeed = n; if (C && C.st) tick(true); return demoSpeed; } };
if (demoOn) window.addEventListener('message', (e) => { if (e.data && typeof e.data.demoSpeed === 'number' && e.data.demoSpeed >= 0 && e.data.demoSpeed <= 600) window.__demo.speed(e.data.demoSpeed); });
function nowMin() { return C.clock.baseMin + ((Date.now() - C.clock.realStart) / 60000) * C.clock.speed; }
function saveCook() { try { localStorage.setItem(CK, JSON.stringify({ C, savedAt: Date.now() })); } catch (e) { /* 저장 불가는 무시 */ } }
function dropCook() { try { localStorage.removeItem(CK); } catch (e) { /* 무시 */ } }
function loadSaved() { try { const r = JSON.parse(localStorage.getItem(CK)); if (r && r.C && Date.now() - r.savedAt < 12 * 3600e3) { K.validate(r.C.items, r.C.burners); return r.C; } } catch (e) { /* 무시 */ } return null; }

function showView(name) {
  for (const v of ['plan', 'cook', 'shared']) $('view-' + v).hidden = v !== name;
  $('top').hidden = name === 'cook';
  document.body.classList.toggle('cooking', name === 'cook');
  window.scrollTo(0, 0);
}

function openCookStart() {
  if (!current) return;
  const { res, mealMin, items, burners } = current, nowM = wallNow();
  C = { items, burners, meal: mealMin, sceneId: S.sceneId, hints: S.menus.map((m) => m.hint || {}), st: null, clock: null, log: [] };
  showView('cook');
  $('cook-start').hidden = false; $('cook-run').hidden = true; $('cook-done').hidden = true; $('cook-bar').hidden = true;
  $('cook-clock').textContent = clockTxt(nowM); $('cook-meal').textContent = '식사 ' + clockTxt(mealMin);
  const nowE = Math.ceil(nowM + res.span), fixedOk = mealMin - res.span >= nowM;
  $('cook-start-info').textContent = `지금은 ${clockTxt(nowM)}. 전체 ${res.span}분 걸려요.` + (demoOn ? ` (시연 시계 ×${demoSpeed})` : '');
  $('start-now').textContent = `지금 바로 시작 · 식사 ${clockTxt(nowE)}`;
  const fx = $('start-fixed'); fx.disabled = !fixedOk;
  fx.textContent = fixedOk ? `${clockTxt(mealMin)} 식사에 맞추기 · 첫 손질 ${clockTxt(mealMin - res.span)}` : `${clockTxt(mealMin)} 식사에 맞추기엔 이미 늦었어요`;
  $('start-now').focus();
}
function beginCook(mode) {
  const { res } = current, base = wallNow();
  C.clock = { realStart: Date.now(), baseMin: base, speed: demoSpeed };
  const E = mode === 'now' ? Math.ceil(base + res.span) : C.meal;
  C.st = K.cookInit(res, E, C.burners);
  K.cookAdvance(C.st, nowMin()); saveCook(); enterCookRun();
}
function enterCookRun() {
  showView('cook');
  $('cook-start').hidden = true; $('cook-done').hidden = true; $('cook-run').hidden = false; $('cook-bar').hidden = false;
  $('cook-msg').textContent = ''; lastAlertKey = ''; lastCardKey = '';
  requestWake(); clearInterval(timerId); timerId = setInterval(tick, demoOn ? 100 : 1000); tick(true);
  $('now-btn').focus();
}
function exitCook() {
  clearInterval(timerId); timerId = null; releaseWake(); document.title = '같이끝'; showView('plan'); recompute();
  renderResume();
}
async function requestWake() {
  const el = $('wake');
  if (!('wakeLock' in navigator)) { el.textContent = '이 브라우저는 화면 꺼짐 방지를 지원하지 않아요. 휴대폰 자동 잠금 시간을 늘려 주세요.'; return; }
  try {
    wakeLock = await navigator.wakeLock.request('screen'); el.textContent = '화면 꺼짐 방지 켜짐';
    wakeLock.addEventListener('release', () => { if (C && C.st && timerId) el.textContent = '화면 꺼짐 방지가 풀렸어요. 화면이 보이면 다시 켜요.'; });
  } catch (e) { el.textContent = '화면 꺼짐 방지를 켜지 못했어요. 휴대폰 자동 잠금 시간을 늘려 주세요.'; }
}
function releaseWake() { try { if (wakeLock) wakeLock.release(); } catch (e) { /* 무시 */ } wakeLock = null; }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && C && C.st && timerId && !wakeLock) requestWake(); });

function act(fn) { const now = nowMin(); fn(now); K.cookAdvance(C.st, now); K.cookReplan(C.st, now); saveCook(); tick(true); }

function tick(force) {
  if (!C || !C.st) return;
  const now = nowMin(), st = C.st;
  K.cookAdvance(st, now);
  const mnow = Math.floor(now);
  if (mnow !== C.lastRe && st.steps.some((x) => x.status === 'running' && x.s + x.dur + (x.extra || 0) < now - 1e-9)) { C.lastRe = mnow; K.cookReplan(st, now); }
  if (K.cookFinished(st)) { finishCook(now); return; }
  const v = K.cookView(st, now);
  $('cook-clock').textContent = clockTxt(now) + (demoOn ? (demoSpeed > 0 ? ` · 시연 ×${demoSpeed}` : ' · 시연 시계 멈춤') : '');
  const delay = Math.round(st.E - st.target);
  $('cook-meal').textContent = '식사 ' + clockTxt(st.E) + (delay > 0 ? ` (${delay}분 밀림)` : '');
  renderAlerts(v, now);
  renderNowCard(v, now, force);
  renderStove(v, now);
  const dr = $('cook-drawing');
  if (dr.closest('details').open) dr.replaceChildren(drawBoard({ spans: K.cookSpans(st, now), E: st.E, burners: C.burners, menus: C.items.map((x) => x.name), now }));
}
const hint = (x) => (C.hints[x.menu] || {})[PHK[x.phase]] || '';
const loc = (x) => (x.phase === 1 ? `화구 ${x.burner + 1}` : '손');

function renderAlerts(v, now) {
  const key = v.burnerAlerts.map((a) => a.kind + a.step.id).join(',');
  if (key === lastAlertKey) {
    for (const a of v.burnerAlerts) { const t = document.querySelector(`[data-alert="${a.kind}${a.step.id}"] .alert-time`); if (t && a.kind === 'off') t.textContent = fmtTimer((a.step.s + a.step.dur + (a.step.extra || 0) - now) * 60); }
    return;
  }
  const hadFocus = document.activeElement && document.activeElement.closest && document.activeElement.closest('#cook-alerts');
  const prevKeys = lastAlertKey ? lastAlertKey.split(',') : [], fresh = v.burnerAlerts.find((a) => !prevKeys.includes(a.kind + a.step.id));
  lastAlertKey = key; const box = $('cook-alerts'); box.replaceChildren();
  if (fresh) beep(fresh.kind);
  for (const a of v.burnerAlerts) {
    const x = a.step, pal = PAL[x.menu % 5];
    const on = a.kind === 'on';
    box.append(h('div', { class: 'alert ' + a.kind, 'data-alert': a.kind + x.id },
      s('svg', { viewBox: '0 0 28 28', width: 34, height: 34, 'aria-hidden': 'true', focusable: 'false' }, s('circle', { cx: 14, cy: 14, r: 11, fill: pal.fill, stroke: PAPER, 'stroke-width': 2 }), s('circle', { cx: 14, cy: 14, r: 5, fill: 'none', stroke: pal.ink, 'stroke-opacity': 0.6, 'stroke-width': 1.5 })),
      h('div', { class: 'alert-text' }, h('b', {}, on ? `화구 ${x.burner + 1}에 ${x.name} 올리기` : `화구 ${x.burner + 1} ${x.name} 불 끄기`), h('small', {}, on ? `${Math.round(x.dur)}분 가열 ${hint(x) ? '· ' + hint(x) : ''}` : '', on ? null : h('span', { class: 'alert-time' }, ''))),
      h('button', { type: 'button', class: 'giant ' + (on ? 'primary' : 'alarm'), onclick: () => act((n) => (on ? K.cookStart(C.st, x.id, n) : K.cookDone(C.st, x.id, n))) }, on ? '올렸어요' : '껐어요')));
  }
  if (v.burnerAlerts.length) { try { navigator.vibrate && navigator.vibrate([180, 90, 180]); } catch (e) { /* 무시 */ } document.title = '[' + (v.burnerAlerts[0].kind === 'on' ? '불 올리기' : '불 끄기') + '] 같이끝'; } else document.title = '같이끝 · 요리 중';
  if (hadFocus) $('now-btn').focus();
}

function renderNowCard(v, now, force) {
  const st = C.st, x = v.hand || v.nextHand, eb = $('now-eyebrow');
  const key = x ? x.id + ':' + x.status + ':' + (x.extra || 0) : 'none';
  if (!x) {
    eb.textContent = '지금 할 일'; $('now-title').textContent = '손은 쉬어도 돼요'; $('now-sub').textContent = v.timers.length ? '불 위의 음식이 끝나면 알려 드려요.' : '';
    $('now-timer').textContent = ''; $('now-btn').hidden = true; nowAction = null;
  } else if (x.status === 'running') {
    const remain = (x.s + x.dur + (x.extra || 0) - now) * 60;
    if (key !== lastCardKey || force) {
      eb.textContent = '지금 하는 중'; $('now-title').textContent = `${x.name} ${PH[x.phase]}`;
      $('now-sub').textContent = (x.phase === 1 ? `화구 ${x.burner + 1}에서 손이 묶여요. ` : '') + (hint(x) || '') + (x.extra ? ` (+${x.extra}분 늦음 반영)` : '');
      $('now-btn').hidden = false; $('now-btn').textContent = '끝냈어요'; $('now-btn').className = 'giant primary';
      nowAction = () => act((n) => K.cookDone(C.st, x.id, n));
    }
    $('now-timer').textContent = fmtTimer(remain); $('now-timer').classList.toggle('over', remain < 0);
  } else {
    const wait = (x.ps - now) * 60, pv = x.phase > 0 ? st.steps.find((y) => y.menu === x.menu && y.phase === x.phase - 1) : null, ready = !pv || pv.status === 'done';
    if (key !== lastCardKey || force) {
      eb.textContent = ready ? '곧 할 일' : '기다리는 중'; $('now-title').textContent = `${x.name} ${PH[x.phase]}`;
      const prev = x.phase > 0 ? st.steps.find((y) => y.menu === x.menu && y.phase === x.phase - 1) : null;
      $('now-sub').textContent = ready ? (hint(x) || '') : `${prev ? prev.name + ' ' + PH[prev.phase] : ''}이(가) 끝나야 시작할 수 있어요.`;
      $('now-btn').hidden = !ready; $('now-btn').textContent = '먼저 시작할게요'; $('now-btn').className = 'giant';
      nowAction = ready ? () => act((n) => K.cookStart(C.st, x.id, n)) : null;
    }
    $('now-timer').classList.remove('over'); $('now-timer').textContent = ready ? (wait > 0 ? `${fmtTimer(wait)} 뒤` : '지금') : clockTxt(x.ps) + ' 예정';
  }
  lastCardKey = key;
  const nx = st.steps.filter((y) => y.status === 'pending' && y !== x).sort((a, b) => a.ps - b.ps)[0];
  $('next-line').textContent = nx ? `${clockTxt(nx.ps)} · ${nx.name} ${PH[nx.phase]} (${loc(nx)})` : '이게 마지막이에요.';
}

function renderStove(v, now) {
  const wrap = $('stove'), W = 340, n = C.burners, H = 150, st = C.st;
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'stove-svg', role: 'img', 'aria-label': '화구 상황: ' + (v.timers.length ? v.timers.map((t) => `화구 ${t.step.burner + 1} ${t.step.name} ${fmtTimer(t.remain * 60)}`).join(', ') : '불 위에 올린 음식 없음') });
  svg.append(s('rect', { x: 2, y: 2, width: W - 4, height: H - 4, rx: 18, fill: '#38302A', stroke: PAPER, 'stroke-opacity': 0.55, 'stroke-width': 1.5 }));
  const hx = 44, hand = v.hand;
  svg.append(handGlyph(hx, 52, PAPER), s('text', { x: hx, y: 100, 'text-anchor': 'middle', fill: PAPER, 'font-size': 11, 'font-weight': 700 }, '손'), s('text', { x: hx, y: 116, 'text-anchor': 'middle', fill: PAPER, 'font-size': 10.5, 'fill-opacity': 0.85 }, hand ? trunc(hand.name, 5) : '비어 있음'));
  const left = 96, cw = (W - left - 12) / n;
  for (let b = 0; b < n; b++) {
    const cx = left + cw * (b + 0.5), cy = 56, tm = v.timers.find((t) => t.step.burner === b);
    svg.append(burnerGlyph(cx, cy, PAPER));
    if (tm) {
      const x = tm.step, pal = PAL[x.menu % 5], total = x.dur + (x.extra || 0), frac = Math.max(0, Math.min(1, tm.remain / total)), r = 15, circ = 2 * Math.PI * r;
      svg.append(s('circle', { cx, cy, r: 13, fill: pal.fill, stroke: PAPER, 'stroke-width': 2 }), s('circle', { cx, cy, r: 19.5, fill: 'none', stroke: tm.remain <= 0 ? '#FF8A66' : '#E9B949', 'stroke-width': 3, 'stroke-dasharray': `${circ * 1.3 * frac} ${circ * 2}`, transform: `rotate(-90 ${cx} ${cy})`, 'stroke-linecap': 'round' }));
      svg.append(s('text', { x: cx, y: 100, 'text-anchor': 'middle', fill: PAPER, 'font-size': 14, 'font-weight': 800, 'font-variant-numeric': 'tabular-nums' }, fmtTimer(tm.remain * 60)), s('text', { x: cx, y: 116, 'text-anchor': 'middle', fill: PAPER, 'font-size': 10.5, 'fill-opacity': 0.85 }, trunc(x.name, 5)));
    } else svg.append(s('text', { x: cx, y: 100, 'text-anchor': 'middle', fill: PAPER, 'font-size': 11, 'font-weight': 700 }, '화구 ' + (b + 1)), s('text', { x: cx, y: 116, 'text-anchor': 'middle', fill: PAPER, 'font-size': 10.5, 'fill-opacity': 0.7 }, '비어 있음'));
  }
  svg.append(s('text', { x: W / 2, y: 140, 'text-anchor': 'middle', fill: PAPER, 'font-size': 10, 'fill-opacity': 0.6 }, `남은 ${st.steps.filter((x) => x.status !== 'done').length}단계`));
  wrap.replaceChildren(svg);
}

function late() {
  if (!C || !C.st) return;
  const now = nowMin(), before = C.st.E, r = K.cookLate(C.st, now, 5);
  K.cookAdvance(C.st, now); C.log.push({ at: Math.round(now), min: 5 }); saveCook();
  const moved = Math.round(r.E - before);
  $('cook-msg').textContent = moved > 0 ? `남은 순서를 다시 계산했어요. 식사 예상 ${clockTxt(C.st.E)}, 지금까지 ${Math.round(C.st.E - C.st.target)}분 밀렸어요.` : `틈이 있어서 식사 시각은 그대로 ${clockTxt(C.st.E)}예요. 남은 순서만 다시 짰어요.`;
  tick(true);
}
function finishCook(now) {
  clearInterval(timerId); timerId = null; releaseWake(); dropCook();
  const st = C.st, lastEnd = Math.max(...st.steps.map((x) => x.e));
  $('cook-run').hidden = true; $('cook-bar').hidden = true; $('cook-done').hidden = false; document.title = '같이끝 · 완성';
  $('done-info').textContent = `마지막 단계가 ${clockTxt(lastEnd)}에 끝났어요. 계획한 식사 ${clockTxt(st.target)}` + (C.log.length ? `, 늦음 ${C.log.length}번(${C.log.length * 5}분)을 눌렀어요.` : '.');
  $('done-back').focus();
}
function cookShare() {
  if (!C || !C.st) return;
  const now = nowMin(), url = baseUrl() + '#s=' + K.shareEncode(C.items, C.burners, C.st.target, C.sceneId, C.st, now);
  let inp = $('cook-share-url');
  if (!inp) { inp = h('input', { id: 'cook-share-url', class: 'cook-url', type: 'text', readonly: true, 'aria-label': '공유 링크' }); $('cook-msg').after(inp); }
  shareLink(url, `같이끝 · 지금 상태 · 식사 예상 ${clockTxt(C.st.E)}`, $('cook-msg'), inp);
}

/* ───────────── 공유받은 화면 ───────────── */
let sharedData = null;
function showShared(code) {
  let d;
  try { d = K.shareDecode(code); } catch (e) {
    showView('shared'); $('shared-title').textContent = '링크를 열 수 없어요'; $('shared-status').textContent = e.message; $('shared-drawing').replaceChildren(); $('shared-steps').replaceChildren(); $('shared-use').textContent = '처음 화면으로'; sharedData = null; return;
  }
  sharedData = d;
  const st = K.stepsFromShare(d), now = d.k ? d.k.n : null, spans = K.cookSpans(st, now == null ? 0 : now);
  const res = K.plan(d.items, d.burners);
  showView('shared');
  $('shared-title').textContent = `${clockTxt(d.meal)} 식사 · ${d.items.map((x) => x.name).join('·')}`;
  if (d.k) {
    const run = spans.filter((x) => x.status === 'running').map((x) => `${x.name} ${PH[x.phase]}(${loc2(x)})`), done = spans.filter((x) => x.status === 'done').length, delay = d.k.E - d.meal;
    $('shared-status').textContent = `${clockTxt(d.k.n)} 기준 · ` + (run.length ? '지금 ' + run.join(', ') : '지금 쉬는 중') + ` · ${done}/${spans.length}단계 끝 · 식사 예상 ${clockTxt(d.k.E)}` + (delay > 0 ? ` (${delay}분 밀림)` : '');
  } else $('shared-status').textContent = `첫 손질 ${clockTxt(d.meal - res.span)} → 식사 ${clockTxt(d.meal)} · 손 하나, 화구 ${d.burners}개로 ${res.span}분`;
  $('shared-drawing').replaceChildren(drawBoard({ spans, E: d.k ? d.k.E : d.meal, burners: d.burners, menus: d.items.map((x) => x.name), now }));
  renderSteps($('shared-steps'), spans, d.items);
  $('shared-use').textContent = '내 부엌에서 이 상차림 쓰기';
  document.title = `같이끝 · ${clockTxt(d.meal)} 식사 일정`;
  $('shared-title').tabIndex = -1;
}
const loc2 = (x) => (x.phase === 1 ? `화구 ${x.burner + 1}` : '손');
function useShared() {
  const d = sharedData; mealTouched = true; autoNote = false; history.replaceState(null, '', baseUrl());
  if (d) {
    S.sceneId = d.scene && SC.SCENES.some((x) => x.id === d.scene) ? d.scene : null; S.burners = d.burners; S.meal = clockTxt(d.meal);
    const base = SC.SCENES.find((x) => x.id === S.sceneId);
    S.menus = d.items.map((m, i) => { const bm = base && base.menus[i] && base.menus[i].name === m.name ? base.menus[i] : null; return { ...m, src: bm ? { ...bm.src } : {}, hint: bm ? { ...bm.hint } : {}, mine: {} }; });
    $('meal').value = S.meal; for (const r of document.querySelectorAll('input[name=burners]')) r.checked = Number(r.value) === S.burners;
    renderScenes(); renderMenus(); recompute();
  }
  showView('plan');
}

/* ───────────── 출처·저장·초기화 ───────────── */
function renderSources() {
  const ol = $('sources'); ol.replaceChildren();
  for (const k of Object.keys(SC.SOURCES)) { const x = SC.SOURCES[k]; ol.append(h('li', { value: x.n }, h('a', { href: x.url, target: '_blank', rel: 'noopener noreferrer' }, x.label), h('span', {}, x.note))); }
}
function renderSeol() {
  const d = new Date(SC.SEOL.date + 'T00:00:00+09:00'), today = new Date(), kst = new Date(today.getTime() + (today.getTimezoneOffset() + 540) * 60000);
  const kstDay = new Date(Date.UTC(kst.getFullYear(), kst.getMonth(), kst.getDate())), seolDay = new Date(Date.UTC(2027, 1, 7)), diff = Math.round((seolDay - kstDay) / 86400000);
  $('seol-chip').textContent = diff > 0 ? `설날 2/7(일) D-${diff}` : diff === 0 ? '오늘은 설날' : '';
  $('seol-chip').title = '설날 2027-02-07(일), 연휴 2/6~2/9 · 우주항공청 2027년 월력요항';
  void d;
}
function renderResume() {
  const saved = loadSaved(); $('resume').hidden = !saved;
  $('resume-go').onclick = () => { C = saved; enterCookRun(); };
  $('resume-drop').onclick = () => { dropCook(); $('resume').hidden = true; };
}
function saveTxt() {
  const { items, burners, mealMin, res } = current;
  const lines = ['같이끝 · 조리 순서', '식사 ' + clockTxt(mealMin) + ' · 손 하나, 화구 ' + burners + '개', '', ...spansFromPlan().sort((a, b) => a.a - b.a).map((x) => `${clockTxt(x.a)} ${x.name} ${PH[x.phase]} ${Math.round(x.b - x.a)}분 (${x.phase === 1 ? '화구 ' + (x.burner + 1) + (x.hand ? ' + 손' : '') : '손'})`), '', '시간은 입력한 값에 따른 계산입니다. 조리법·식품 안전 판정이 아닙니다.'];
  const url = URL.createObjectURL(new Blob(['\ufeff' + lines.join('\n')], { type: 'text/plain;charset=utf-8' }));
  const a = h('a', { href: url, download: '같이끝-조리순서.txt' }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ───────────── 시작 ───────────── */
function route() {
  const m = /^#s=([A-Za-z0-9_-]+)$/.exec(location.hash);
  if (m) { clearInterval(timerId); showShared(m[1]); return; }
  if (C && C.st && timerId) return;
  showView('plan'); document.title = '같이끝 · 손 하나로 한 상을 같이 끝내는 조리 시간표';
}

/* ───────────── 빠른 입력 ───────────── */
const wide = () => window.matchMedia('(min-width: 980px)').matches;
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
// 먹을 시각을 아직 직접 고치지 않았으면, 지금 시작해 10분쯤 여유 있게 끝나는 시각으로 맞춘다
function autoMeal() {
  autoNote = false; if (mealTouched || demoOn) return;
  try {
    const burners = Number(document.querySelector('input[name=burners]:checked').value);
    const items = K.uniqueNames(S.menus.map((m) => ({ name: (m.name || '').trim(), prep: m.prep, heat: m.heat, finish: m.finish, attended: !!m.attended })));
    K.validate(items, burners);
    const t = Math.ceil((minsOfDay(new Date()) + K.plan(items, burners).span + 10) / 5) * 5;
    $('meal').value = K.clock(((t % 1440) + 1440) % 1440).replace(/^\D+/, ''); autoNote = true;
  } catch (e) { /* 값이 올바르지 않으면 그대로 둔다 */ }
}
function applyQuick() {
  let items;
  try { items = K.parseQuick($('quick-in').value); } catch (err) {
    quickBad = true; $('quick-err').textContent = err.message; $('quick-in').setAttribute('aria-invalid', 'true'); recompute(); return;
  }
  quickBad = false; $('quick-err').textContent = ''; $('quick-in').removeAttribute('aria-invalid');
  S.sceneId = null;
  S.menus = items.map((x) => ({ name: x.name, prep: x.prep, heat: x.heat, finish: x.finish, attended: x.attended, guess: x.guess, src: {}, hint: {}, mine: x.given === 3 ? { prep: true, heat: true, finish: true } : { heat: true } }));
  autoMeal(); renderScenes(); renderMenus(); recompute();
  if (current && !wide()) document.querySelector('.board').scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' });
}

/* ───────────── 소리 알림(기본 꺼짐, 켜야 울림) ───────────── */
let audioCtx = null, soundOn = false;
function beep(kind) {
  if (!soundOn || !audioCtx) return;
  try {
    const t0 = audioCtx.currentTime, freqs = kind === 'off' ? [988, 988, 988] : [660, 880];
    freqs.forEach((hz, i) => {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain(), t = t0 + i * 0.24;
      o.type = 'sine'; o.frequency.value = hz; o.connect(g); g.connect(audioCtx.destination);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      o.start(t); o.stop(t + 0.2);
    });
  } catch (e) { /* 소리 실패는 화면 알림이 대신한다 */ }
}
function toggleSound() {
  const b = $('btn-sound');
  if (soundOn) { soundOn = false; b.setAttribute('aria-pressed', 'false'); b.textContent = '소리 알림 꺼짐'; return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) { $('cook-msg').textContent = '이 브라우저는 소리 알림을 지원하지 않아요. 화면 알림은 그대로예요.'; return; }
  try { audioCtx = audioCtx || new AC(); if (audioCtx.state === 'suspended') audioCtx.resume(); } catch (e) { $('cook-msg').textContent = '소리를 켜지 못했어요. 화면 알림은 그대로예요.'; return; }
  soundOn = true; b.setAttribute('aria-pressed', 'true'); b.textContent = '소리 알림 켜짐';
  beep('on'); $('cook-msg').textContent = '소리 알림을 켰어요. 방금 짧게 울렸어요. 안 들리면 휴대폰 무음 스위치와 볼륨을 확인해 주세요.';
}
function init() {
  renderSources(); renderSeol();
  $('meal').addEventListener('input', () => { mealTouched = true; S.sceneId = null; renderScenes(); recompute(); });
  for (const r of document.querySelectorAll('input[name=burners]')) r.addEventListener('change', () => { S.sceneId = null; autoMeal(); renderScenes(); recompute(); });
  $('add').onclick = () => { if (S.menus.length < 5) { S.menus.push({ name: '새 음식', prep: 5, heat: 10, finish: 2, attended: false, src: {}, hint: {}, mine: {} }); touch(); renderMenus(); recompute(); const ins = $('menus').querySelectorAll('.name'); ins[ins.length - 1].focus(); ins[ins.length - 1].select(); } };
  $('quick').addEventListener('submit', (e) => { e.preventDefault(); applyQuick(); });
  $('quick-in').addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); applyQuick(); } });
  $('quick-example').onclick = () => { $('quick-in').value = '김치찌개 25, 계란말이 10, 밥 40'; applyQuick(); };
  $('btn-sound').onclick = toggleSound;
  $('reset').onclick = () => loadScene('weekday');
  $('btn-cook').onclick = openCookStart; $('btn-share').onclick = planShare; $('btn-save').onclick = saveTxt; $('btn-print').onclick = () => window.print();
  $('share-copy').onclick = async () => { const i = $('share-url'); try { await navigator.clipboard.writeText(i.value); $('share-msg').textContent = '링크를 복사했어요.'; } catch (e) { i.focus(); i.select(); $('share-msg').textContent = '링크를 선택했어요. 복사해 주세요.'; } };
  $('cook-exit').onclick = () => { if (C && C.st && !K.cookFinished(C.st)) { clearInterval(timerId); timerId = null; releaseWake(); saveCook(); } exitCook(); };
  $('start-now').onclick = () => beginCook('now'); $('start-fixed').onclick = () => beginCook('fixed');
  $('now-btn').onclick = () => nowAction && nowAction(); $('btn-late').onclick = late; $('btn-cook-share').onclick = cookShare;
  $('done-back').onclick = () => { C = null; exitCook(); };
  $('shared-use').onclick = () => (sharedData ? useShared() : (history.replaceState(null, '', baseUrl()), route()));
  document.querySelector('.cook-board summary').addEventListener('click', () => setTimeout(() => tick(true), 0));
  window.addEventListener('hashchange', route);
  applyingSaved = true; loadScene('weekday'); applyingSaved = false;
  const restored = restorePlan();
  if (restored && S.menus.some((m) => Object.keys(m.mine).length)) $('scene-story').textContent = '지난번에 고친 값을 이 브라우저에서 불러왔어요. 처음 값으로 되돌리려면 아래 「처음 상차림으로」를 누르세요.';
  renderResume(); route();
}
init();
