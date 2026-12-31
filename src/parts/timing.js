// Arka (volan tarafı) zamanlama tahriki: her banka için iki kademeli zincir, VVT fazlayıcıları, raylar, gergiler ve arka kapak.
// Kademe 1: krank 24d -> ara dişli 32d. Kademe 2: ara 24d -> eksantrik 36d. Toplam 24/32*24/36 = 1/2 (tam).
import { YAZI, ETIKET } from '../materials.js';
export function build({ THREE, S, K, G, M, CYL, reg, mesh }) {
  const root = new THREE.Group();
  const PI = Math.PI, TAU = PI * 2, D = PI / 180, P = 8, V2 = (x, y) => new THREE.Vector2(x, y);
  const rp = n => P * n / TAU, T = { crank: 24, big: 32, small: 24, cam: 36 };
  const zl = (pts, seg = 48) => G.at(G.lathe(pts, seg, true), 0, 0, 0, PI / 2);
  const toW = (b, x, y) => { const a = K.bankRot(b); return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]; };
  const camLocal = (b, k) => [K.out(b) * S.CAM[k].u, S.CAM[k].v];

  // Dairelerin etrafından CCW dolaşan kayış yolu; içbükey köşelerde teğetler kesiştirilir
  const belt = cs => {
    const n = cs.length, an = cs.map((c, i) => { const d = cs[(i + 1) % n], dx = d.x - c.x, dy = d.y - c.y; return Math.atan2(dy, dx) - Math.acos((c.r - d.r) / Math.hypot(dx, dy)); });
    const pts = [], info = [], spans = []; let len = 0;
    const push = (x, y) => { const l = pts[pts.length - 1]; if (l) len += Math.hypot(x - l[0], y - l[1]); pts.push([x, y, len]); };
    for (let i = 0; i < n; i++) {
      const c = cs[i], ai = an[(i + n - 1) % n], ao = an[i], sw = K.mod(ao - ai, TAU), d = cs[(i + 1) % n];
      if (sw < PI * 1.5) { /* büyük süpürme = içbükey dönüş */ const m = Math.max(2, Math.ceil(sw / (3 * D))); for (let j = 0; j <= m; j++) { const a = ai + sw * j / m; push(c.x + c.r * Math.cos(a), c.y + c.r * Math.sin(a)); if (j === 0) info[i] = { a: ai, s: len }; } }
      else { // n1.p = n1.c + r, n2.p = n2.c + r
        const n1 = [Math.cos(ai), Math.sin(ai)], n2 = [Math.cos(ao), Math.sin(ao)], k1 = n1[0] * c.x + n1[1] * c.y + c.r, k2 = n2[0] * c.x + n2[1] * c.y + c.r, det = n1[0] * n2[1] - n1[1] * n2[0];
        push((k1 * n2[1] - k2 * n1[1]) / det, (n1[0] * k2 - n2[0] * k1) / det); info[i] = { a: ai, s: len }; }
      spans.push({ a: [c.x + c.r * Math.cos(ao), c.y + c.r * Math.sin(ao)], b: [d.x + d.r * Math.cos(ao), d.y + d.r * Math.sin(ao)], n: [Math.cos(ao), Math.sin(ao)] });
    }
    push(pts[0][0], pts[0][1]);
    return { pts, len, info, spans };
  };
  const ccw = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) > 0 ? [a, b, c] : [a, c, b];
  const stages = (b, d) => {
    const [ix, iy] = toW(b, 0, d), I = toW(b, ...camLocal(b, 'I')), E = toW(b, ...camLocal(b, 'E'));
    const s1 = [{ x: 0, y: 0, r: rp(T.crank) }, { x: ix, y: iy, r: rp(T.big) }];
    const s2 = ccw({ x: ix, y: iy, r: rp(T.small) }, { x: I[0], y: I[1], r: rp(T.cam), k: 'I' }, { x: E[0], y: E[1], r: rp(T.cam), k: 'E' });
    return { ix, iy, s1, s2 };
  };
  // ara dişli mesafesi: iki zincir boyu da 8 mm'nin katına olabildiğince yakın olsun
  let DI = 170, best = 9;
  for (let d = 160; d <= 182; d += .02) { const q = stages(0, d), e = [q.s1, q.s2].map(s => { const l = belt(s).len / P; return Math.abs(l - 2 * Math.round(l / 2)); }); const m = Math.max(...e); if (m < best) { best = m; DI = d; } }

  // ---------------- zincir baklaları ----------------
  const plateShape = (r) => { const p = [], h = P / 2; for (let i = 0; i <= 6; i++) { const a = -PI / 2 + PI * i / 6; p.push([h + r * Math.cos(a), r * Math.sin(a)]); } p.push([0, r * .68]); for (let i = 0; i <= 6; i++) { const a = PI / 2 + PI * i / 6; p.push([-h + r * Math.cos(a), r * Math.sin(a)]); } p.push([0, -r * .68]); return p; };
  const innerG = G.merge([...[-1, 1].map(s => G.extrude(plateShape(3.4), s > 0 ? 2.1 : -3.1, s > 0 ? 3.1 : -2.1)), ...[-1, 1].map(s => G.cyl([s * P / 2, 0, -2.2], [s * P / 2, 0, 2.2], 2.5, 2.5, 10))]);
  const outerG = G.merge([...[-1, 1].map(s => G.extrude(plateShape(3.1), s > 0 ? 3.2 : -4.2, s > 0 ? 4.2 : -3.2)), ...[-1, 1].map(s => G.cyl([s * P / 2, 0, -4.7], [s * P / 2, 0, 4.7], 1.25, 1.25, 8))]);

  // ---------------- dişli ----------------
  const toothed = (n, phase, z, hole, th = 3) => { const r = rp(n), d = TAU / n, p = [];
    for (let i = 0; i < n; i++) for (const [f, R] of [[-.22, r - 1.1], [0, r - 2.65], [.22, r - 1.1], [.37, r + 2.1], [.63, r + 2.1]]) { const a = phase + (i + f) * d; p.push([R * Math.cos(a), R * Math.sin(a)]); }
    return G.extrude(p, z - th / 2, z + th / 2, { bevel: .35, holes: [{ x: 0, y: 0, r: hole }] }); };
  const phaseOf = (inf, n) => inf.a - inf.s / rp(n);
  const webDisc = (ro, ri, z, holes, hr, hc, rot = 0) => G.extrude([...Array(64)].map((_, i) => [ro * Math.cos(i / 64 * TAU), ro * Math.sin(i / 64 * TAU)]), z - 1.4, z + 1.4,
    { holes: [{ x: 0, y: 0, r: ri }, ...[...Array(holes)].map((_, i) => ({ x: hc * Math.cos(rot + i / holes * TAU), y: hc * Math.sin(rot + i / holes * TAU), r: hr }))] });

  const chains = [], rots = [], rails = [], railBack = [], fixed = [], tens = [], tensRod = [], crankRows = [];
  const phasers = [];
  for (const b of [0, 1]) {
    const q = stages(b, DI), z1 = b ? 279 : 266, z2 = b ? 266 : 279; // kademe düzlemleri
    const p1 = belt(q.s1), p2 = belt(q.s2);
    for (const [path, z] of [[p1, z1], [p2, z2]]) { const n = 2 * Math.round(path.len / P / 2); chains.push({ b, z, path, n, pitch: path.len / n, rp: path === p1 ? rp(T.crank) : rp(T.small), ratio: path === p1 ? 1 : .75 }); }
    // krank dişlisi sırası
    crankRows.push(toothed(T.crank, phaseOf(p1.info[0], T.crank), z1, 21.5, 3.2));
    // ara dişli (birleşik)
    const iInt = q.s2.findIndex(c => !c.k);
    const ig = G.merge([toothed(T.big, phaseOf(p1.info[1], T.big), z1, rp(T.big) - 9), webDisc(rp(T.big) - 8, 15, z1, 6, 6.5, 24),
      toothed(T.small, phaseOf(p2.info[iInt], T.small), z2, 14), G.ring([0, 0, 261], [0, 0, 284], 16.5, 10.2, 36)]);
    const ib = G.merge([...Array(5)].map((_, i) => G.bolt([23 * 0 + 13.4 * Math.cos(i / 5 * TAU), 13.4 * Math.sin(i / 5 * TAU), 284], [0, 0, 1], 3.6, { flange: false, h: 2.4 })));
    const ih = new THREE.Group(); ih.position.set(q.ix, q.iy, 0); ih.add(mesh(ig, M.steelDark), mesh(ib, M.bolt)); rots.push({ o: ih, ratio: .75 }); root.add(reg(wrap(ih), { id: 'aradisli', ad: 'Ara zincir dişlisi', layer: 'zamanlama', guven: 'tahmin', patla: [0, 0, 170],
      bilgi: 'Birleşik ara dişli (32/24 diş): kranktan 0,75 hızla döner ve eksantrik zincirini sürer; 36 dişli fazlayıcılarla toplam oran tam 2:1 olur.' }));
    fixed.push(G.cyl([q.ix, q.iy, 250], [q.ix, q.iy, 289], 10, 10, 28), G.cyl([q.ix, q.iy, 250], [q.ix, q.iy, 260], 18, 17, 28), G.bolt([q.ix, q.iy, 289], [0, 0, 1], 8, { h: 3.2 }));
    // raylar ve gergiler: 0. açıklık sürücüden çıkan (gevşek) koldur
    for (const [path, z, di] of [[p1, z1, 0], [p2, z2, iInt]]) path.spans.forEach((sp, i) => {
      const slack = i === di, dx = sp.b[0] - sp.a[0], dy = sp.b[1] - sp.a[1], L = Math.hypot(dx, dy), t = [dx / L, dy / L], n = sp.n;
      const s0 = 20, s1 = L - 20, at = (s, o) => [sp.a[0] + t[0] * s + n[0] * o, sp.a[1] + t[1] * s + n[1] * o];
      const shoe = [at(s0 - 5, 6), at(s0, 3.9)], back = [];
      shoe.push(at(s1, 3.9), at(s1 + 5, 6)); for (let j = 10; j >= 0; j--) { const f = j / 10, s = s0 + (s1 - s0) * f; shoe.push(at(s, 8 + (slack ? 2.5 : 1) * Math.sin(PI * f))); }
      for (let j = 0; j <= 10; j++) { const f = j / 10; back.push(at(s0 + (s1 - s0) * f, 7.9 + (slack ? 2.5 : 1) * Math.sin(PI * f))); }
      for (let j = 10; j >= 0; j--) { const f = j / 10; back.push(at(s0 + (s1 - s0) * f, 10.6 + (slack ? 3.5 : 1.5) * Math.sin(PI * f))); }
      rails.push(G.extrude(shoe, z - 5, z + 5, { bevel: .8 })); railBack.push(G.extrude(back, z - 3, z + 3, { bevel: .5 }));
      for (const s of slack ? [s0] : [s0 + 4, s1 - 4]) { const p = at(s, 10); fixed.push(G.cyl([p[0], p[1], 250], [p[0], p[1], z + 4.5], 4.5, 4.5, 16), G.bolt([p[0], p[1], z + 4.5], [0, 0, 1], 5, { h: 2.2 })); }
      if (slack) { const m = L * .55, V = o => [...at(m, o), z];
        tensRod.push(G.cyl(V(11), V(18), 4.6, 4.6, 20), G.cyl(V(11), V(13.5), 6, 6, 20));
        tens.push(G.ring(V(15), V(27), 8.8, 4.8, 24), G.cyl(V(26), V(29), 10.5, 10.5, 6));
        const p = at(m, 22); fixed.push(G.cyl([p[0], p[1], 250], [p[0], p[1], z - 6], 7, 6, 16)); }
    });
    // ---------------- fazlayıcılar (banka yerel) ----------------
    const bg = new THREE.Group(); bg.rotation.z = K.bankRot(b); root.add(bg);
    const pg = new THREE.Group();
    for (const k of ['I', 'E']) {
      const inf = p2.info[q.s2.findIndex(c => c.k === k)], [cx, cy] = camLocal(b, k), zc = z2;
      const house = new THREE.Group(), rotor = new THREE.Group(); house.position.set(cx, cy, 0); rotor.position.set(cx, cy, 0);
      const sprocket = toothed(T.cam, phaseOf(inf, T.cam) - K.bankRot(b), zc, 37.8, 3.4);
      const sec = (a0, a1, ro, ri, z0, z1_) => G.extrude([...[...Array(9)].map((_, i) => { const a = a0 + (a1 - a0) * i / 8; return [ro * Math.cos(a), ro * Math.sin(a)]; }), ...[...Array(9)].map((_, i) => { const a = a1 - (a1 - a0) * i / 8; return [ri * Math.cos(a), ri * Math.sin(a)]; })], z0, z1_, { bevel: .5 });
      const drum = [sprocket, G.ring([0, 0, 257], [0, 0, 287], 38, 30, 56), G.ring([0, 0, 254], [0, 0, 257.2], 39, 17.2, 56), G.ring([0, 0, zc - 3.2], [0, 0, zc + 3.2], 40.6, 37.6, 56)];
      const lobes = []; for (let i = 0; i < 4; i++) lobes.push(sec((25 + i * 90) * D, (65 + i * 90) * D, 30.4, 15.6, 257, 287));
      const win = [...Array(4)].map((_, i) => { const p = []; for (let j = 0; j <= 8; j++) { const a = (-27 + 54 * j / 8 + i * 90) * D; p.push([28.5 * Math.cos(a), 28.5 * Math.sin(a)]); } for (let j = 8; j >= 0; j--) { const a = (-25 + 50 * j / 8 + i * 90) * D; p.push([18 * Math.cos(a), 18 * Math.sin(a)]); } return p; });
      const cover = G.extrude([...Array(64)].map((_, i) => [40 * Math.cos(i / 64 * TAU), 40 * Math.sin(i / 64 * TAU)]), 287, 289.6, { bevel: .7, holes: [{ x: 0, y: 0, r: 13 }, ...win] });
      const cb = [...Array(8)].map((_, i) => { const a = (22.5 + i * 45) * D; return G.bolt([34.2 * Math.cos(a), 34.2 * Math.sin(a), 289.5], [0, 0, 1], 4.4, { flange: false, hex: false, h: 2.2 }); });
      house.add(mesh(G.merge(drum), M.steel), mesh(G.merge([cover, ...lobes]), M.steelDark), mesh(G.merge(cb), M.bolt));
      const vanes = []; for (let i = 0; i < 4; i++) vanes.push(sec((-9 + i * 90) * D, (9 + i * 90) * D, 29.7, 13, 258, 286));
      const hub = [G.ring([0, 0, 250], [0, 0, 286], 15.3, 6, 36), G.cyl([0, 0, 286], [0, 0, 290], 11, 11, 36), G.bolt([0, 0, 290], [0, 0, 1], 9, { flange: false, hex: false, h: 2.6 })];
      rotor.add(mesh(G.merge(vanes), M.brass), mesh(G.merge(hub), M.polished));
      pg.add(house, rotor); phasers.push({ house, rotor, k });
    }
    bg.add(reg(pg, { id: 'fazlayici', ad: 'Değişken supap zamanlaması (fazlayıcı)', layer: 'zamanlama', guven: 'tahmin', patla: [0, 0, 170],
      bilgi: 'Kanatlı hidrolik fazlayıcı: yağ basıncı rotoru dişli gövdesine göre döndürerek emme ve egzoz eksantriklerinin zamanlamasını sürekli değiştirir.' }));
  }
  function wrap(o) { const g = new THREE.Group(); g.add(o); return g; }
  // krank zincir dişlisi (çift sıra)
  const cs = new THREE.Group(); cs.add(mesh(G.merge([...crankRows, G.ring([0, 0, 262.2], [0, 0, 285], 24.5, 22.05, 40)]), M.steel));
  root.add(reg(wrap(cs), { id: 'krankdislisi', ad: 'Krank zincir dişlisi', layer: 'zamanlama', guven: 'tahmin', patla: [0, 0, 170], bilgi: 'Krank arka ucundaki çift sıralı 24 dişli: her banka kendi zinciriyle tahrik edilir. Zincir tahriki motorun volan tarafındadır.' })); rots.push({ o: cs, ratio: 1 });

  const fix = new THREE.Group();
  fix.add(mesh(G.merge(rails), M.plastic), mesh(G.merge(railBack), M.alu), mesh(G.merge(fixed), M.steelDark), mesh(G.merge(tens), M.aluMach), mesh(G.merge(tensRod), M.polished));
  root.add(reg(fix, { id: 'zincirray', ad: 'Zincir rayları ve hidrolik gergiler', layer: 'zamanlama', guven: 'tahmin', patla: [0, 0, 170], bilgi: 'Kaydırma rayları zinciri yönlendirir; yağ basınçlı gergiler gevşek koldaki boşluğu otomatik alır.' }));

  const cg = new THREE.Group();
  for (const c of chains) { c.m = [innerG, outerG].map(g => { const o = new THREE.InstancedMesh(g, M.chain, c.n / 2); o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); o.frustumCulled = false; o.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 150, c.z), 450); cg.add(o); return o; }); }
  root.add(reg(cg, { id: 'zincir', ad: 'Zamanlama zincirleri', layer: 'zamanlama', guven: 'tahmin', patla: [0, 0, 170], bilgi: 'Her banka için iki kademeli, yaklaşık 8 mm hatveli burçlu zincir; dişlilerle tam eşzamanlı ilerler.' }));

  // ---------------- arka zincir kapağı ----------------
  const coverCircles = shrink => { const c = (p, r) => ({ x: p[0], y: p[1], r: r - shrink });
    const list = [c([0, 0], 72)];
    const R = [c(toW(0, 0, DI), 80), c(toW(0, ...camLocal(0, 'E')), 62), c(toW(0, ...camLocal(0, 'I')), 62)], L = [c(toW(1, 0, DI), 80), c(toW(1, ...camLocal(1, 'I')), 62), c(toW(1, ...camLocal(1, 'E')), 62)];
    list.push(R[0], R[1], R[2], { ...R[0] }, { ...L[0] }, L[1], L[2], { ...L[0] }); return list; };
  const outer = belt(coverCircles(0)).pts.slice(0, -1).map(p => [p[0], p[1]]), inner = belt(coverCircles(4.5)).pts.slice(0, -1).map(p => [p[0], p[1]]);
  const clean = l => l.filter((p, i) => { const q = l[(i + 1) % l.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > .4; });
  const domes = [0, 1].flatMap(b => ['I', 'E'].map(k => ({ b, p: toW(b, ...camLocal(b, k)) })));
  const cov = [G.extrude(clean(outer), 250, 294.2, { holes: [clean(inner)] }),
    G.extrude(clean(outer), 294, 299, { bevel: 1.2, holes: [{ x: 0, y: 0, r: 36 }, ...domes.map(d => ({ x: d.p[0], y: d.p[1], r: 50.5 }))] })];
  const covDark = [], cbolts = [], sol = [], solB = [], cable = [], yz = [], ARKA = [0, 0, 1];
  const yazi = (k, en, p, n, up) => { const b = YAZI[k]; return G.yasla(G.yama(en, en * b[3] / b[2], b, 512, 512, true), p, n, up); };
  // çevre dudağı (kalıp ayrım kenarı) ve blok arasındaki conta hattı
  cov.push(G.extrude(clean(outer), 298.6, 302.4, { bevel: 1.1, holes: [clean(belt(coverCircles(5.2)).pts.slice(0, -1).map(p => [p[0], p[1]]))] }));
  covDark.push(G.extrude(clean(belt(coverCircles(-.8)).pts.slice(0, -1).map(p => [p[0], p[1]])), 248.8, 250.6, { holes: [clean(inner)] }));
  const domeProf = [[54.5, 298], [54.5, 317], [53, 320.5], [49, 323.5], [44, 325], [40, 328], [15, 328], [13, 329.5], [0, 329.5], [0, 323.5], [40, 323.5], [46, 321], [50, 316], [50, 298]];
  for (const d of domes) {
    const [x, y] = d.p;
    cov.push(zl(domeProf, 64).translate(x, y, 0), G.ring([x, y, 298], [x, y, 304], 58.5, 53.5, 64), G.ring([x, y, 324], [x, y, 330], 30, 25, 40));
    for (let i = 0; i < 5; i++) { const a = K.bankRot(d.b) + (i * 72 + 54) * D; cov.push(G.extrude([[17, -2.2], [39, -2.2], [39, 2.2], [17, 2.2]], 326.5, 330.5, { bevel: 1 }).rotateZ(a).translate(x, y, 0)); }
    for (let i = 0; i < 6; i++) { const a = K.bankRot(d.b) + (i * 60 + 15) * D; cbolts.push(G.bolt([x + 56.2 * Math.cos(a), y + 56.2 * Math.sin(a), 304], [0, 0, 1], 4, { flange: false, h: 2.6 })); }
    // VVT solenoidi + konnektör
    sol.push(G.cyl([x, y, 329], [x, y, 333], 14, 14, 6), G.cyl([x, y, 333], [x, y, 342], 10.5, 10.5, 24), G.cyl([x, y, 342], [x, y, 344], 8.5, 7, 24));
    const u = toW(d.b, 0, 1);
    solB.push(G.rbox(12, 22, 9, 2).rotateZ(K.bankRot(d.b)).translate(x + u[0] * 17, y + u[1] * 17, 338));
  }
  for (const b of [0, 1]) {
    const s = b ? -1 : 1, I = toW(b, ...camLocal(b, 'I')), E = toW(b, ...camLocal(b, 'E')), u = toW(b, 0, 1), end = p => [p[0] + u[0] * 27, p[1] + u[1] * 27, 338];
    const w = toW(b, 1, 0), dis = (p, d, k = 0, z = 339) => [p[0] + u[0] * d + w[0] * k, p[1] + u[1] * d + w[1] * k, z]; // konnektörden dışa çıkıp geniş yayla dönen kablolar
    cable.push(G.kilif([dis(E, 27), dis(E, 42), dis(E, 58, -24, 337), dis(E, 62, -64, 334), dis(I, 58, 24, 337), dis(I, 42, 4), dis(I, 27, 3)], 3.8));
    // ana tesisat: kapağın V tarafındaki bağlantı kutusuna iner
    cable.push(G.kilif([dis(I, 27, -4), dis(I, 40, -5), dis(I, 51, -22), [s * 186, 356, 337], [s * 150, 338, 332], [s * 108, 292, 318], [s * 70, 248, 312], [s * 62, 222, 304]], 4.6));
    solB.push(G.rbox(22, 26, 12, 3).translate(s * 62, 218, 304));
    // kol üzerinde döküm kaburgaları
    const c = toW(b, 0, DI);
    for (const p of [I, E]) { const dx = p[0] - c[0], dy = p[1] - c[1], l = Math.hypot(dx, dy), q = f => [c[0] + dx * f, c[1] + dy * f]; const a = q(12 / l), e = q(1 - 55 / l); cov.push(G.kab([[a[0], a[1], 298.7], [e[0], e[1], 298.7]], 3.8, 5.4, ARKA)); }
    // krank yuvasından ve kolun iki yanından çevreye giden takviye ağı
    const cl = Math.hypot(c[0], c[1]), ux = c[0] / cl, uy = c[1] / cl, R = (r, w) => [ux * r - uy * w, uy * r + ux * w, 298.7];
    for (const [p, q] of [[R(166, -16), R(cl - 20, -8)], [R(166, 16), R(cl - 20, 8)], [R(cl, 18), R(cl + 4, 72)], [R(cl, -18), R(cl + 4, -72)], [R(168, -58), R(cl - 6, -66)], [R(168, 58), R(cl - 6, 66)], [R(cl + 20, 6), R(cl + 74, 34)], [R(cl + 20, -6), R(cl + 74, -34)]]) cov.push(G.kab([p, q], 3.2, 4.4, ARKA));
    const up = [ux, uy, 0]; yz.push(yazi(b ? 'ad' : 'hacim', b ? 66 : 70, [...R(188, 0).slice(0, 2), 299.15], ARKA, up), yazi('saat', 24, [...R(cl - 24, b ? 38 : -38).slice(0, 2), 299.15], ARKA, up), yazi('parca', 58, [...R(cl - 24, b ? -40 : 40).slice(0, 2), 299.15], ARKA, up));
    cov.push(G.bos([c[0], c[1], 298.8], [c[0], c[1], 303], 16.5, 15.5, 4, 24)); cbolts.push(G.bolt([c[0], c[1], 303], [0, 0, 1], 9, { h: 4 }));
  }
  // çevre cıvata boşları (MGU adaptörünün oturduğu r 100..160 halkası hariç)
  const bp = belt(coverCircles(3)).pts; let next = 20;
  for (let i = 1; i < bp.length; i++) while (bp[i][2] >= next) { const f = (next - bp[i - 1][2]) / (bp[i][2] - bp[i - 1][2]), x = bp[i - 1][0] + (bp[i][0] - bp[i - 1][0]) * f, y = bp[i - 1][1] + (bp[i][1] - bp[i - 1][1]) * f, r = Math.hypot(x, y); next += 56;
    if (r > 96 && r < 162) continue; cov.push(G.cyl([x, y, 285], [x, y, 303.4], 7.6, 7.3, 18)); cbolts.push(G.bolt([x, y, 303.4], [0, 0, 1], 5.8, { h: 4 })); }
  // krank arka keçesi ve kapağı
  cov.push(zl([[36, 297], [68, 297], [68, 299.3], [66, 300], [36, 300]], 64));
  for (let i = 0; i < 8; i++) { const a = (i * 45 + 22.5) * D; cbolts.push(G.bolt([61 * Math.cos(a), 61 * Math.sin(a), 300], [0, 0, 1], 5, { flange: false, hex: false, h: 2.6 })); }
  covDark.push(G.ring([0, 0, 294], [0, 0, 299.6], 36.2, 30.15, 56));
  const coverG = new THREE.Group();
  coverG.add(mesh(G.boxUV(G.merge(cov)), M.h.alu), mesh(G.merge(cbolts), M.h.aluMach), mesh(G.merge(covDark), M.h.rubber), mesh(G.merge(yz), M.h.yazi));
  root.add(reg(coverG, { id: 'zincirkapak', ad: 'Arka zincir kapağı', layer: 'zamanlama', guven: 'foto', patla: [0, 0, 300], bilgi: 'Döküm alüminyum arka kapak: zincir tahrikini yağ içinde kapatır; her banka tepesindeki iki yuvarlak kabarık fazlayıcıları örter.' }));
  const sg = new THREE.Group();
  sg.add(mesh(G.merge(sol), M.h.aluMach), mesh(G.merge(solB), M.h.plastic), mesh(G.merge(cable), M.h.oluklu));
  root.add(reg(sg, { id: 'vvtsolenoid', ad: 'VVT solenoidleri', layer: 'zamanlama', guven: 'foto', patla: [0, 0, 370], bilgi: 'Motor kontrol ünitesinin sürdüğü yağ valfleri fazlayıcıya giden basıncı ayarlar.' }));

  // ---------------- animasyon ----------------
  const obj = new THREE.Object3D();
  const sample = (path, s, out) => { const p = path.pts; s = K.mod(s, path.len); let lo = 0, hi = p.length - 1; while (hi - lo > 1) { const m = lo + hi >> 1; if (p[m][2] <= s) lo = m; else hi = m; }
    const a = p[lo], b = p[hi], f = (s - a[2]) / (b[2] - a[2] || 1); return out.set(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f); };
  const pa = V2(), pb = V2();
  // theta 0..720'de sarar: zincir boyu bu aralıkta periyodik değil, o yüzden açı sürekli biriktirilir
  let last = null, total = 0;
  const update = st => {
    if (last === null) total = st.theta; else { let d = st.theta - last; if (d > 360) d -= 720; if (d < -360) d += 720; total += d; }
    last = st.theta; const a = total * D;
    for (let i = 0; i < rots.length; i++) { const r = rots[i]; if (!r.o.parent || r.o.parent.visible) r.o.rotation.z = a * r.ratio; }
    for (let i = 0; i < phasers.length; i++) { const p = phasers[i]; if (p.house.parent && !p.house.parent.visible) continue; const vvt = p.k === 'I' ? st.vvtI : st.vvtE; p.house.rotation.z = K.camRot(total); p.rotor.rotation.z = K.camRot(total, vvt); }
    if (!cg.visible) return;
    for (let i = 0; i < chains.length; i++) { const c = chains[i], off = c.rp * c.ratio * a;
      for (let k = 0; k < c.n; k++) { sample(c.path, off + k * c.pitch, pa); sample(c.path, off + (k + 1) * c.pitch, pb);
        obj.position.set((pa.x + pb.x) / 2, (pa.y + pb.y) / 2, c.z); obj.rotation.z = Math.atan2(pb.y - pa.y, pb.x - pa.x); obj.updateMatrix(); c.m[k & 1].setMatrixAt(k >> 1, obj.matrix); }
      c.m[0].instanceMatrix.needsUpdate = c.m[1].instanceMatrix.needsUpdate = true; }
  };
  return { root, update };
}
