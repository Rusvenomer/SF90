// Ateşleme şeridi, P-V diyagramı, tork/güç eğrisi ve canlı sayılar.
import { $, svg, text, num } from './dom.js';
import { S, CYL, lerpTable } from '../spec.js';
const cvOf = (nm, rpm) => nm * rpm / 9549 * 1.35962;
export function initCharts(app) {
  const st = app.st; let sel = 0;
  const fire = $('#fire'), pv = $('#pv'), tq = $('#tqc'), pw = $('#pwc');
  let cursor, rows = [], fx0 = 0, fw = 0, pvCyc = null, pvDot, pvMap, ops = [];

  function drawFire() {
    const W = fire.clientWidth; if (!W) return; const rh = 24, H = rh * 8 + 20; fx0 = 24; fw = W - fx0 - 2;
    fire.setAttribute('viewBox', `0 0 ${W} ${H}`); fire.setAttribute('height', H); fire.replaceChildren(); rows = [];
    S.FIRE_ORDER.forEach((n, k) => {
      const c = CYL[n - 1], y = k * rh, g = svg('g', { class: 'row', tabindex: 0, role: 'button', 'aria-label': `Silindir ${n} seç`, 'aria-pressed': c.i === sel }, fire);
      svg('rect', { class: 'hit', x: 0, y, width: W, height: rh }, g);
      svg('text', { x: 6, y: y + 17 }, g).textContent = n;
      for (let s = 0; s < 4; s++) { const a = (c.fire + s * 180) % 720; for (const [from, to] of a + 180 > 720 ? [[a, 720], [0, a - 540]] : [[a, a + 180]]) svg('rect', { class: 's' + s, x: fx0 + from / 720 * fw, y: y + 6, width: Math.max(0, (to - from) / 720 * fw - 2), height: s === 0 ? 12 : 9 }, g); }
      const pick = () => choose(c.i); g.addEventListener('click', pick); g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); pick(); } });
      rows.push({ g, c });
    });
    for (const d of [0, 180, 360, 540, 720]) svg('text', { x: fx0 + d / 720 * fw, y: H - 3, 'text-anchor': d === 0 ? 'start' : d === 720 ? 'end' : 'middle' }, fire).textContent = d + '°';
    cursor = svg('line', { class: 'cursor', y1: 0, y2: rh * 8 }, fire); moveCursor();
  }
  const moveCursor = () => { if (!cursor) return; const x = fx0 + st.theta / 720 * fw; cursor.setAttribute('x1', x); cursor.setAttribute('x2', x); };
  function choose(i) {
    sel = i; rows.forEach(r => r.g.setAttribute('aria-pressed', r.c.i === i));
    text($('#pvh'), `P-V diyagramı, silindir ${i + 1}`); text($('#d-cp'), `Silindir ${i + 1} basıncı`); text($('#d-ct'), `Silindir ${i + 1} gaz sıcaklığı`); update();
  }

  function frameAxes(el, H, L, B) { const W = el.clientWidth; el.setAttribute('viewBox', `0 0 ${W} ${H}`); el.setAttribute('height', H); el.replaceChildren(); svg('path', { class: 'axis', d: `M${L} 6V${H - B}H${W - 4}` }, el); return W; }
  const label = (el, x, y, s, anchor = 'start') => { svg('text', { x, y, 'text-anchor': anchor }, el).textContent = s; };

  function drawPV() {
    if (!pv.clientWidth || !st.cyc) return; pvCyc = st.cyc;
    const H = 190, L = 34, B = 20, W = frameAxes(pv, H, L, B), { p, V } = st.cyc, top = Math.max(40, Math.ceil(st.cyc.peak / 40) * 40), v1 = S.VD + S.VC;
    const X = v => L + 6 + (v - S.VC) / (v1 - S.VC) * (W - L - 14), Y = b => H - B - b / top * (H - B - 14); pvMap = [X, Y];
    for (const b of [top / 2, top]) { svg('path', { class: 'axis', d: `M${L} ${Y(b)}H${W - 4}` }, pv); label(pv, L - 5, Y(b) + 4, b, 'end'); }
    label(pv, L - 5, H - B, '0', 'end'); label(pv, L + 4, 12, 'bar'); label(pv, X(S.VC), H - 4, Math.round(S.VC) + ' cc'); label(pv, W - 4, H - 4, Math.round(v1) + ' cc', 'end');
    let d = ''; for (let i = 0; i < 720; i += 2) d += (i ? 'L' : 'M') + X(V[i]).toFixed(1) + ' ' + Y(p[i]).toFixed(1);
    svg('path', { class: 'curve', d: d + 'Z' }, pv); pvDot = svg('circle', { class: 'dot', r: 5 }, pv); movePV();
  }
  const movePV = () => { if (!pvDot || !pvMap) return; const c = st.cyl[sel]; pvDot.setAttribute('cx', pvMap[0](c.V)); pvDot.setAttribute('cy', pvMap[1](c.p)); };

  function drawCurve(el, i, f, top, step, unit, official) {
    if (!el.clientWidth) return; const H = 130, L = 34, B = 20, W = frameAxes(el, H, L, B);
    const X = r => L + r / 8000 * (W - L - 8), Y = v => H - B - v / top * (H - B - 18);
    for (let v = step; v <= top; v += step) { svg('path', { class: 'axis', d: `M${L} ${Y(v)}H${W - 4}` }, el); label(el, L - 5, Y(v) + 4, v, 'end'); }
    label(el, L + 4, 11, unit); for (const r of [2000, 4000, 6000, 8000]) label(el, X(r), H - 4, r, r === 8000 ? 'end' : 'middle');
    let d = ''; for (let r = 900; r <= 8000; r += 100) d += (r === 900 ? 'M' : 'L') + X(r).toFixed(1) + ' ' + Y(f(r)).toFixed(1);
    svg('path', { class: 'curve est', d }, el);
    svg('circle', { class: 'official', cx: X(official[0]), cy: Y(official[1]), r: 5 }, el); label(el, X(official[0]) - 8, Y(official[1]) - 8, `${official[1]} ${unit}`, 'end');
    ops[i] = { dot: svg('circle', { class: 'op', r: 5 }, el), X, Y };
  }
  const drawCurves = () => { drawCurve(tq, 0, r => lerpTable(S.TORQUE, r), 900, 300, 'Nm', [6000, 800]); drawCurve(pw, 1, r => cvOf(lerpTable(S.TORQUE, r), r), 900, 300, 'cv', [7500, 780]); };

  const panel = $('#p-veriler');
  let isVisible = false;
  const visible = () => isVisible && !panel.hidden;
  function update() {
    const c = st.cyl[sel];
    if (!visible()) return;
    text($('#d-gear'), st.gear === 0 ? 'N' : String(st.gear));
    text($('#d-gmode'), st.gearMode === 'auto' ? 'Oto' : 'Man');
    text($('#d-speed'), num(Math.round(st.speedKmh)));
    text($('#d-pow'), num(Math.max(0, st.power))); text($('#d-tq'), num(Math.max(0, st.torque)));
    text($('#d-boost'), num(Math.max(0, st.boost), 2)); text($('#d-trpm'), num(Math.round(st.turboRpm / 500) * 500));
    text($('#d-ps'), num(2 * S.STROKE / 1000 * st.rpm / 60, 1)); text($('#d-p'), num(c.p, 1)); text($('#d-t'), num(c.T - 273));
    if (st.cyc !== pvCyc) drawPV(); else movePV();
    [st.torque, st.power].forEach((v, i) => { const o = ops[i]; if (!o) return; o.dot.setAttribute('cx', o.X(st.rpm)); o.dot.setAttribute('cy', o.Y(Math.max(0, v))); });
  }
  let lastW = 0;
  new ResizeObserver(() => {
    const w = fire.parentElement.clientWidth;
    isVisible = w > 0;
    if (!w || w === lastW) return;
    lastW = w;
    drawFire(); drawPV(); drawCurves(); update();
  }).observe(panel);
  return { update, frame() { if (visible()) { moveCursor(); movePV(); } }, choose, get selected() { return sel; } };
}
