// Arka (volan tarafı) zamanlama tahriki: her banka için iki kademeli zincir, VVT fazlayıcıları, raylar, gergiler ve arka kapak.
// Kademe 1: krank 24d -> ara dişli 32d. Kademe 2: ara 24d -> eksantrik 36d. Toplam 24/32*24/36 = 1/2 (tam).
import KP from './veri/arka-kapak.js';
export function build({ THREE, S, K, G, M, CYL, reg, mesh }) {
  const root = new THREE.Group();
  const PI = Math.PI, TAU = PI * 2, D = PI / 180, P = 8, V2 = (x, y) => new THREE.Vector2(x, y);
  const rp = n => P * n / TAU, T = { crank: 24, big: 32, small: 24, cam: 36 };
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

  // ---------------- arka kapak: zincir muhafazası + volan yuvası (tek döküm) ----------------
  // Çizim 0006 (dış yüz) ve 0007 (iç yüz). Döküm tools/arka-kapak.mjs ile üretilir (kapalı katı); burada üstündeki torna ve bağlantı parçaları var.
  {
    const F = 318, u8 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer;                // F: volan flanşı düzlemi
    const P0 = new Int16Array(u8(KP.P)), N0 = new Int8Array(u8(KP.N)), I0 = KP.nv < 65536 ? new Uint16Array(u8(KP.I)) : new Uint32Array(u8(KP.I));
    // frezeli yüzler: flanş düzlemi ile cıvata ve delik bosajlarının tepeleri (0006'da düz, dökümden açık)
    const goz = [...KP.civata, ...KP.ic].map(([x, y, z, r]) => [x, y, z, (r || 10) + 1]), ham = [], frz = [];
    for (let q = 0; q < I0.length; q += 3) { const a = I0[q] * 3, b = I0[q + 1] * 3, c = I0[q + 2] * 3, ux = P0[b] - P0[a], uy = P0[b + 1] - P0[a + 1], uz = P0[b + 2] - P0[a + 2], vx = P0[c] - P0[a], vy = P0[c + 1] - P0[a + 1], vz = P0[c + 2] - P0[a + 2], nz = ux * vy - uy * vx; let m = false;
      if (nz > .985 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, nz)) { const z = (P0[a + 2] + P0[b + 2] + P0[c + 2]) / 150, x = (P0[a] + P0[b] + P0[c]) / 150, y = (P0[a + 1] + P0[b + 1] + P0[c + 1]) / 150; m = z > F - .7 || goz.some(k => Math.abs(z - k[2]) < .7 && Math.hypot(x - k[0], y - k[1]) < k[3]); }
      (m ? frz : ham).push(a, b, c); }
    const al = (L, duz) => { const g = new THREE.BufferGeometry(), A = new Float32Array(L.length * 3), B = new Float32Array(L.length * 3); L.forEach((s, i) => { for (let k = 0; k < 3; k++) { A[i * 3 + k] = P0[s + k] / 50; B[i * 3 + k] = duz ? +(k === 2) : N0[s + k] / 127; } }); g.setAttribute('position', new THREE.BufferAttribute(A, 3)); g.setAttribute('normal', new THREE.BufferAttribute(B, 3)); return g; };
    // z ekseni çevresinde torna: profil boyunca da yumuşak normal (kıvrım açısı 38 dereceden büyükse keskin kenar)
    const torna = (x0, y0, pr, n) => { const nn = pr.slice(1).map((q, i) => { const dr = q[0] - pr[i][0], dz = q[1] - pr[i][1], l = Math.hypot(dr, dz) || 1; return [dz / l, -dr / l]; }), A = [], B = [], or = (a, b) => { if (!a || !b) return a || b; if (a[0] * b[0] + a[1] * b[1] < .79) return null; const l = Math.hypot(a[0] + b[0], a[1] + b[1]); return [(a[0] + b[0]) / l, (a[1] + b[1]) / l]; };
      for (let i = 1; i < pr.length; i++) { const m = nn[i - 1], m0 = or(nn[i - 2], m) || m, m1 = or(m, nn[i]) || m, [r0, z0] = pr[i - 1], [r1, z1] = pr[i];
        for (let k = 0; k < n; k++) { const a = k / n * TAU, b = (k + 1) / n * TAU, K = (r, z, w, h) => { A.push(x0 + r * Math.cos(w), y0 + r * Math.sin(w), z); B.push(h[0] * Math.cos(w), h[0] * Math.sin(w), h[1]); };
          if (r0 > 0) { K(r0, z0, a, m0); K(r0, z0, b, m0); K(r1, z1, b, m1); } if (r1 > 0) { K(r0, z0, a, m0); K(r1, z1, b, m1); K(r1, z1, a, m1); } } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(A, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(B, 3)); return g; };
    // flanşlı inbus vida (0006/3, 7, 8): baş tabanı x,y,z'de
    const vida = (x, y, z, d) => { const n = 12, w = (x * 7.1 + y * 3.7) % TAU, A = [], B = [], h = d * .98, R = d * .82, H = (r, q, m) => Array.from({ length: m }, (_, i) => { const a = w + i / m * TAU; return [r * Math.cos(a), r * Math.sin(a), q]; });
      const it = (p, nr) => { A.push(x + p[0], y + p[1], z + p[2]); B.push(...nr); }, kus = (a, b, nr, nz, duz) => { const m = a.length; for (let i = 0; i < m; i++) { const k = (i + 1) % m, o = (i + .5) / m * TAU + w, N = q => { const g = duz ? o : Math.atan2(q[1], q[0]); return [nr * Math.cos(g), nr * Math.sin(g), nz]; }; for (const q of [a[i], a[k], b[k], a[i], b[k], b[i]]) it(q, N(q)); } };
      kus(H(d * 1.08, 0, n), H(d * 1.06, d * .14, n), 1, 0); kus(H(d * 1.06, d * .14, n), H(R, d * .26, n), .35, .94); kus(H(R, d * .26, n), H(R, h - .7, n), 1, 0); kus(H(R, h - .7, n), H(R - .8, h, n), .7, .7);
      const u = H(R - .8, h, n), v = H(d * .42, h, 6), t = H(d * .42, h - d * .45, 6), uz = [0, 0, 1]; for (let i = 0; i < 6; i++) { const k = (i + 1) % 6; for (const q of [u[i * 2], u[i * 2 + 1], v[i], u[i * 2 + 1], v[k], v[i], u[i * 2 + 1], u[(i * 2 + 2) % n], v[k]]) it(q, uz); } kus(v, t, -1, 0, true); for (let i = 1; i < 5; i++) for (const q of [t[0], t[i], t[i + 1]]) it(q, uz);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(A, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(B, 3)); return g; };
    const dok = [al(ham)], isl = [al(frz, true)], lst = [], cel = [];
    // fazlayıcı kubbelerinin tepeleri (profil üreticideki `don` ile aynı, köşeleri yuvarlatılmış); etekleri dökümün yuvasına 2 mm gömülür
    for (const b of [0, 1]) for (const k of ['I', 'E']) { const C = F + (b ? 3.5 : 12.5), [x, y] = toW(b, ...camLocal(b, k));
      dok.push(torna(x, y, [[45.3, C - 18], [45.6, C - 15.7], [45.3, C - 15.2], [43, C - 13.4], [38, C - 12.2], [27, C - 10.6], [23.4, C - 9.6], [21.3, C - 7.4], [19.4, C - 2.6], [18, C - .7], [16, C], [0, C]], 40), torna(x, y, [[0, C - 4.6], [14.3, C - 4.6], [16.4, C - 14.8], [20, C - 16.2], [45.3, C - 18]], 20)); }   // ikincisi iç yüz: kesitte dolu görünsün
    // delik ağızları: dökümün seyrek üçgenleri küçük deliği köşeli bırakır; frezeli yüz ve delik cidarı torna halkasıyla yuvarlak
    for (const [x, y, z, r] of KP.ic) isl.push(torna(x, y, [[r - .7, z - .6], [r - .7, z + .12], [3.9, z + .12], [3.9, z - 8.5]], 16));
    for (const [x, y, r] of KP.delik.slice(0, 3)) isl.push(torna(x, y, [[r + 2.6, F - .4], [r + 2.6, F + .1], [r - .4, F + .1], [r - .4, F - 14]], 16));
    for (const [x, y, z] of KP.yuva) isl.push(torna(x, y, [[13.8, F - .4], [13.8, F + .1], [12.4, F + .1], [12.4, z - .2]], 28));
    // çevre vidaları (0006/3, M8 x 30; pompa yanındaki uzun 0006/7 aynı baş) ve yuva tabanı
    for (const [x, y, z, r] of KP.civata) cel.push(vida(x, y, z, (r || 10) < 9 ? 6.2 : 8));
    // somun + pul + saplama ucu (0006/14, 15). Flanştaki beş büyük yuvada çizimde görülür; tabandaki dört geniş yuvaya da konması tahmin (yuva çapı aynı)
    const somun = (x, y, z) => cel.push(torna(x, y, [[10, z], [10, z + 1.6], [4, z + 1.6]], 16), G.bolt([x, y, z + 1.6], [0, 0, 1], 9.6, { flange: false, h: 8 }), torna(x, y, [[4.9, z + 8], [4.9, z + 12.4], [4, z + 13.2], [0, z + 13.2]], 12));
    for (const [x, y, z] of KP.yuva) somun(x, y, z);
    for (const [x, y, z, r] of KP.taban) r > 11 ? somun(x, y, z) : cel.push(vida(x, y, z, 8));
    // uzun saplamalar: elektrik motorundan geçip şanzımana gider. Boylar 0006'nın kamerasından okundu (139 ve 122 mm, pay ±5); çizim birer örnek gösterir,
    // adedi (7 düz + 2 merkezleyen) flanştaki delik çaplarından çıkarıldı: tahmin
    const Z = F - 22; KP.delik.forEach(([x, y, r], i) => { if (i < 3) return;
      cel.push(r > 7 ? torna(x, y, [[7, F - 6], [7, F + 2.5], [5.5, F + 2.8], [5.5, F + 9], [4.2, F + 13], [4.2, F + 58], [5.6, F + 63], [5.6, F + 82], [4, F + 84], [5, F + 85.5], [5, F + 99], [4.2, F + 100], [0, F + 100]], 12)
        : torna(x, y, [[4.9, Z], [4.9, F + 3], [4.4, F + 4.5], [4.9, F + 6], [4.9, F + 13], [3.9, F + 18], [3.9, Z + 118], [4.9, Z + 122], [4.9, Z + 138], [4.1, Z + 139], [0, Z + 139]], 12)); });
    // krank arka keçesi (0006/2): çelik gövde, içeride lastik dudak
    cel.push(torna(0, 0, [[51.2, 288], [51.2, 300.2], [50.4, 300.8], [48.6, 300.8], [48.6, 298.6]], 48)); lst.push(torna(0, 0, [[48.7, 298.4], [47.6, 299.8], [46.6, 299.8], [46.2, 297], [45, 296.4], [44, 298.8], [43.3, 298.4], [43.2, 294], [45, 289.5], [51, 288.5]], 48));
    // yağ pompası zincirinin kapağındaki tapa ve contası (0006/5, 4)
    cel.push(torna(194, -30, [[17.6, 291], [17.6, 292.2], [15.6, 292.2], [15.6, 299], [14.6, 300], [5, 300], [5, 295], [0, 295]], 26));
    // karter havalandırma rekoru ve pulu (0006/16, 17): yalnız sol bankada; hortumu yağ tankına gider, burada yok
    { const [x, y, z] = KP.rekor; cel.push(torna(x, y, [[12, z - .2], [12, z + 1.2], [9, z + 1.2]], 20), G.cyl([x, y, z + 1.2], [x, y, z + 10], 15.6, 15.6, 6), torna(x, y, [[11.4, z + 9.8], [12.6, z + 12], [12.6, z + 24], [11, z + 26], [11, z + 29], [12.8, z + 31.5], [12.8, z + 34], [11.6, z + 38], [9.6, z + 38], [9.6, z + 14], [0, z + 14]], 22)); }
    const cg2 = new THREE.Group(); cg2.add(mesh(G.merge(dok), M.h.alu), mesh(G.merge(isl), M.h.aluMach), mesh(G.merge(cel), M.h.celik), mesh(G.merge(lst), M.h.rubber));
    root.add(reg(cg2, { id: 'zincirkapak', ad: 'Arka kapak ve volan yuvası', layer: 'zamanlama', guven: 'cizim', patla: [0, 0, 300],
      bilgi: 'İki bankanın zincirlerini ve volanı tek parçada örten döküm alüminyum kapak. Tepelerdeki dört kubbe supap zamanlayıcıların üstünü kapatır; ortadaki yuvarlak yuvaya volan girer, arkasına elektrik motoru bağlanır.' }));
  }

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
