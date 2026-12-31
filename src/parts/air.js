// HAVA YOLU: emme plenumları, runner'lar, kelebekler, şarj boruları, intercooler, filtre. Egzoz ve turbo: egzoz.js
import { hacimBagla } from '../hacim.js';
import { KAYNAK_U, YAZI, ETIKET } from '../materials.js';
// Sağ/sol: x koordinatı s = K.out(bank) ile çarpılır (ayna ölçeği yok).
export function build({ THREE, S, K, G: G0, M, CYL, st, app, reg, mesh }) {
  // üçgen bütçesi için daha az segmentli sarmalayıcılar
  const G = { ...G0, cyl: (a, b, r, r2 = r, seg = 32) => G0.cyl(a, b, r, r2, Math.min(seg, r > 20 ? 20 : 12)), ring: (a, b, ro, ri) => G0.ring(a, b, ro, ri, 24), lathe: (p, seg = 32, c) => G0.lathe(p, Math.min(seg, p.some(q => q[0] > 48) ? 52 : 32), c), bolt: (p, d, size, o) => G0.bolt(p, d, size, o), rbox: (w, h, d, r) => G0.rbox(w, h, d, r, 1) };
  const root = new THREE.Group(), H = M.h, TAU = Math.PI * 2, D = Math.PI / 180;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const T = S.TURBO, lerp = (a, b, t) => a + (b - a) * t;
  const curve = (pts, type = 'centripetal') => new THREE.CatmullRomCurve3(pts.map(p => p.isVector3 ? p : V(...p)), false, type);

  // ---------- genel loft yardımcıları (kapalı katı; yön işaretli hacimden düzeltilir) ----------
  function mkGeo(pos, idx, flip) {
    let v = 0; const a = V(0, 0, 0), b = V(0, 0, 0), c = V(0, 0, 0);
    for (let i = 0; i < idx.length; i += 3) { a.fromArray(pos, idx[i] * 3); b.fromArray(pos, idx[i + 1] * 3); c.fromArray(pos, idx[i + 2] * 3); v += a.dot(b.cross(c)); }
    if ((v < 0) !== !!flip) for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
  }
  const skinIdx = (idx, base, n, m, rev) => { for (let i = 0; i < n - 1; i++) for (let j = 0; j < m; j++) { const q = base + i * m + j, q1 = base + i * m + (j + 1) % m, w = q + m, w1 = q1 + m; rev ? idx.push(q, w, q1, q1, w, w1) : idx.push(q, q1, w, q1, w1, w); } };
  const flat = rings => rings.flatMap(r => r.flatMap(p => [p.x, p.y, p.z]));
  // dolu katı: halkalar + uç kapakları (kapaklar ayrı köşeli, keskin kenar)
  function solid(rings, inward) {
    const m = rings[0].length, n = rings.length, pos = flat(rings), idx = []; skinIdx(idx, 0, n, m);
    for (const e of [0, n - 1]) { const r = rings[e], b = pos.length / 3, c = r.reduce((s, p) => s.add(p), V(0, 0, 0)).divideScalar(m); for (const p of r) pos.push(p.x, p.y, p.z); pos.push(c.x, c.y, c.z);
      for (let j = 0; j < m; j++) e ? idx.push(b + m, b + j, b + (j + 1) % m) : idx.push(b + m, b + (j + 1) % m, b + j); }
    return mkGeo(pos, idx, inward);
  }
  // içi boş, uçları KAPALI kabuk
  const shell = (outer, inner) => G.merge([solid(outer), solid(inner, true)]);
  // içi boş, uçları AÇIK tüp (uçta halka yüzey)
  function tube(outer, inner) {
    const m = outer[0].length, n = outer.length, pos = [...flat(outer), ...flat(inner)], idx = []; skinIdx(idx, 0, n, m); skinIdx(idx, n * m, n, m, true);
    for (const e of [0, n - 1]) { const b = pos.length / 3; for (const p of outer[e]) pos.push(p.x, p.y, p.z); for (const p of inner[e]) pos.push(p.x, p.y, p.z);
      for (let j = 0; j < m; j++) { const j1 = (j + 1) % m; e ? idx.push(b + j, b + j1, b + m + j, b + j1, b + m + j1, b + m + j) : idx.push(b + j, b + m + j, b + j1, b + j1, b + m + j, b + m + j1); } }
    return mkGeo(pos, idx);
  }
  const box = G.boxUV;
  const lz = (pts, seg = 48, x = 0, y = 0) => { const g = G.lathe(pts, seg, true); g.rotateX(Math.PI / 2); g.translate(x, y, 0); return g; }; // lathe: [r,z] z ekseni etrafında
  const along = (g, p, dir) => { g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), dir.clone().normalize())); g.translate(p.x, p.y, p.z); return g; };
  const band = (p, dir, r, w = 9, th = 2.2) => { const l = [along(lz([[r, -w / 2], [r + th, -w / 2], [r + th, w / 2], [r, w / 2]], 24), p, dir)];
    const q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), dir.clone().normalize()), s = G.rbox(9, 8, w, 1.5); s.translate(0, r + 4, 0); s.applyQuaternion(q); s.translate(p.x, p.y, p.z); l.push(s);
    const b = G.cyl([-8, r + 5, 0], [8, r + 5, 0], 2.2, 2.2, 10); b.applyQuaternion(q); b.translate(p.x, p.y, p.z); l.push(b); return G.merge(l); };
  // boru + iki uçta silikon manşon ve kelepçeler
  function hose(c, p, r, ri, out, sil, clamps, uvBox = true) {
    const L = c.getLength(); { const g = G.boru(c, r, ri, { seg: 48, rad: 24 }); out.push(uvBox ? box(g) : g); }
    for (const [a, b] of p) { const t0 = a / L, t1 = b / L, n = 10, pts = []; for (let i = 0; i <= 6; i++) pts.push(c.getPointAt(lerp(t0, t1, i / 6)));
      // silikon manşon: uçta kesik dudak, kelepçe altında boğum, ortada hafif bombe
      sil.push(G.pipe(curve(pts), t => r + 3.3 + .9 * Math.sin(t * Math.PI) - 1.1 * (Math.exp(-(((t - .2) / .07) ** 2)) + Math.exp(-(((t - .8) / .07) ** 2))), r - .5, { seg: n, rad: 20 }));
      for (const f of [.2, .8]) { const t = lerp(t0, t1, f); clamps.push(G.kelepce(c.getPointAt(t), c.getTangentAt(t), r + 2.9, 11, .6 + a * .7 + f)); }
      // borunun haddelenmiş boncuğu (manşonun hemen dışında)
      for (const t of [t0 - 5 / L, t1 + 5 / L]) if (t > .02 && t < .98) out.push(G.pipe(curve([c.getPointAt(t - 2.6 / L), c.getPointAt(t), c.getPointAt(t + 2.6 / L)]), q => r + 1.7 * Math.sin(q * Math.PI), 0, { seg: 4, rad: 18 })); }
  }
  const group = (meta, lists) => { const g = new THREE.Group(); for (const [mat, l] of lists) if (l.length) g.add(mesh(G.merge(l), mat)); root.add(reg(g, meta)); return g; };
  // flanş deliklerindeki cıvatalar (port başına 4)
  const flangeBolts = (port, n, dv, dz) => { const w = n.clone().cross(V(0, 0, 1)), l = []; for (const a of [-1, 1]) for (const q of [-1, 1]) l.push(G.bolt(port.clone().addScaledVector(n, 5.4).addScaledVector(w, q * dv).add(V(0, 0, a * dz)), n, 7)); return G.merge(l); };
  // port flanşı: kafadaki 4 flanş cıvatası (v±dv, z±dz) deliklerden geçer
  const portFlange = (port, n, hv, hz, dv, dz, bore, th) => {
    const sh = new THREE.Shape(), c = 9; sh.moveTo(-hz + c, -hv); sh.lineTo(hz - c, -hv); sh.quadraticCurveTo(hz, -hv, hz, -hv + c); sh.lineTo(hz, hv - c); sh.quadraticCurveTo(hz, hv, hz - c, hv); sh.lineTo(-hz + c, hv); sh.quadraticCurveTo(-hz, hv, -hz, hv - c); sh.lineTo(-hz, -hv + c); sh.quadraticCurveTo(-hz, -hv, -hz + c, -hv);
    const holes = [{ x: 0, y: 0, r: bore }]; for (const a of [-1, 1]) for (const b2 of [-1, 1]) holes.push({ x: a * dz, y: b2 * dv, r: 6.9 });
    const g = G.extrude(sh, 0, th, { holes, seg: 8 }), za = V(0, 0, 1); g.applyMatrix4(new THREE.Matrix4().makeBasis(za, n.clone().cross(za), n)); const o = port.clone().addScaledVector(n, .5); g.translate(o.x, o.y, o.z); return box(g); };
  const yazi = (k, en, p, n, up) => { const b = YAZI[k]; return G.yasla(G.yama(en, en * b[3] / b[2], b, 512, 512, true), p, n, up); };
  const etiket = (k, en, p, n, up) => { const b = ETIKET[k]; return G.yasla(G.yama(en, en * b[3] / b[2], b, ETIKET.W, ETIKET.H), p, n, up); };
  const kaynaklar = (c, r, us = KAYNAK_U) => us.map(u => G.kaynak(c.getPointAt(u), c.getTangentAt(u), r));
  // Kalıplanmış konnektör: gövde, kilit dili, kablo körüğü. p tabanda, n dışa.
  const fis = (p, n, up, [w, h, d] = [20, 14, 22], kor = 1) => { const l = [G.rbox(w, h, d, 2.2), G.at(G.rbox(w * .42, 3, d * .62, 1), 0, h / 2 + 1, -1), G.at(G.rbox(w + 2.4, h + 2.4, 3, 1.2), 0, 0, -d * .22)]; if (kor) l.push(G.at(G.cyl([0, 0, 0], [0, 0, 9], Math.min(w, h) * .40, Math.min(w, h) * .30, 12), 0, 0, d / 2 - .5)); const g = G.merge(l); g.translate(0, 0, d / 2); return G.yasla(g, p, n, up); };
  const throttles = [];
  const flow = { hava: [], sarj: [], emme: [] };
  const fc = (list, pts, bank, cyl) => { const c = curve(pts); c.bank = bank; if (cyl !== undefined) c.cyl = cyl; list.push(c); return c; };

  for (const b of [0, 1]) {
    const s = K.out(b), cyls = CYL.filter(c => c.bank === b);
    const P = (x, y, z) => V(s * x, y, z);

    // ================= PLENUM (mat karbon) =================
    {
      const carbon = [], alu = [], lip = [], harf = [];
      const zs = [-235, -233, -228, -218, -200, -170, -130, -80, -30, 20, 70, 120, 160, 190, 212, 226, 232, 235];
      const sec = (z, inset) => {
        const t = Math.max(0, (Math.abs(z) - 190) / 45), k = 1 - .2 * t * t * t, rear = Math.max(0, (z - 120) / 115);
        const x0 = 20 + 16 * rear * rear, x1 = 118 - 14 * rear - (z < -150 ? 4 * (-150 - z) / 85 : 0), drop = 22 * rear * rear;
        const c = curve([[x0 + 7, 275, 0], [62, 266, 0], [96, 277, 0], [x1 - 2, 305, 0], [x1, 332, 0], [x1 - 6, 362, 0], [99, 376, 0], [90, 380, 0], [70, 380.5, 0], [50, 380, 0], [42, 377, 0], [x0 + 10, 362, 0], [x0, 340, 0], [x0, 298, 0]]); c.closed = true;
        const p = c.getPoints(56).slice(0, 56).map(q => V(68 + (q.x - 68) * k, 325 + (q.y - 325) * k - drop * Math.max(0, (q.y - 300) / 80), z));
        if (!inset) return p.map(q => V(s * q.x, q.y, q.z));
        let A = 0; p.forEach((q, i) => { const r = p[(i + 1) % p.length]; A += q.x * r.y - r.x * q.y; });
        return p.map((q, i) => { const a = p[(i + 55) % 56], c2 = p[(i + 1) % 56], tx = c2.x - a.x, ty = c2.y - a.y, l = Math.hypot(tx, ty) || 1, sg = A > 0 ? 1 : -1; return V(s * (q.x - sg * ty / l * inset), q.y + sg * tx / l * inset, z); });
      };
      const zi = zs.map(z => Math.max(-231, Math.min(231, z))).filter((z, i, a) => z !== a[i - 1]);
      carbon.push(box(shell(zs.map(z => sec(z, 0)), zi.map(z => sec(z, 4)))));
      // birleşim dudağı + kapak cıvataları (dış ve iç kenar)
      const edge = (i, off) => zs.slice(1, -1).map(z => { const q = sec(z, 0)[i]; return V(q.x + s * off, q.y, q.z); });
      for (const [i, off] of [[14, 0], [52, -1]]) lip.push(G.pipe(curve(edge(i, off)), 4.2, 0, { seg: 36, rad: 8 }));
      for (let z = -205; z <= 205; z += 68.3) { const q = sec(z, 0)[14]; lip.push(box(G.cyl([q.x - s * 4, q.y, z], [q.x + s * 8, q.y, z], 7.5, 7.5, 16))); alu.push(G.bolt([q.x + s * 8, q.y, z], [s, 0, 0], 6, { hex: false })); }
      // üst yüzde yazı yatağının iki yanında fitil
      for (const x of [47, 93]) carbon.push(box(G.pipe([P(x, 378.5, -205), P(x, 380, -150), P(x, 380, 110), P(x, 376, 160)], 2.6, 0, { seg: 40, rad: 8 })));
      const tx = G.text('FERRARI', 33, 5.5); tx.applyMatrix4(new THREE.Matrix4().makeBasis(V(0, 0, -1), V(-1, 0, 0), V(0, 1, 0))); tx.translate(s * 70, 378.6, -20); harf.push(tx);
      if (!b) { // ortadaki daralan omurga: arkada yağ tankı kapağına (0,380,250) bağlanır
        const spz = [-250, -246, -225, -170, -80, 20, 110, 180, 225, 249.6];
        const spine = (z, in_) => { const t = (z + 250) / 500, w = lerp(17.5, 13, Math.sin(Math.PI * t)) + Math.max(0, t - .8) * 60 - in_, top = lerp(352, 380, Math.min(1, t * 1.6)) - in_, bot = 318 + in_;
          const c = curve([[-w, bot, 0], [0, bot - 3, 0], [w, bot, 0], [w, top - 12, 0], [w * .6, top - 3, 0], [3, top - 1, 0], [0, top + 3, 0], [-3, top - 1, 0], [-w * .6, top - 3, 0], [-w, top - 12, 0]]); c.closed = true; return c.getPoints(40).slice(0, 40).map(q => V(q.x, q.y, z)); };
        carbon.push(box(shell(spz.map(z => spine(z, 0)), spz.map(z => spine(Math.max(-246, Math.min(245.6, z)), 3)))));
      }
      group({ id: 'plenum', ad: 'Emme plenumu', layer: 'emme', guven: 'foto', patla: [s * 40, 260, 0], bilgi: 'Mat karbon kapaklı uzun emme plenumu; V’nin içinde durur ve her silindire eşit, çok kısa birer emme borusu verir.' },
        [[H.carbonMatt, carbon], [H.aluMach, alu], [H.plastic, lip], [M.h.celik, harf]]);
    }

    // ================= RUNNER + KELEBEK =================
    {
      const alu = [], pl = [], disk = [], pb = [];
      for (const c of cyls) {
        const z = c.z, n = V(-s * Math.SQRT1_2, Math.SQRT1_2, 0), port = P(127.3, 243.3, z), side = V(s * Math.SQRT1_2, Math.SQRT1_2, 0);
        const rc = curve([P(74, 312, z), P(91, 281, z), P(110, 260.5, z), port.clone().addScaledVector(n, .2)]);
        alu.push(box(G.pipe(rc, t => 29 - 4 * Math.min(1, t * 1.8), 22, { seg: 14, rad: 18 })));
        alu.push(box(G.pipe(curve([rc.getPointAt(.36), rc.getPointAt(.44), rc.getPointAt(.52)]), 29, 24, { seg: 3, rad: 18 })));
        const at = (p, k) => p.clone().addScaledVector(n, k);
        alu.push(portFlange(port, n, 27, 33.5, 20, 25, 22.2, 5)); pb.push(flangeBolts(port, n, 20, 25));
        // boru üstünde döküm kaburga
        alu.push(box(G.pipe(curve([rc.getPointAt(.1).addScaledVector(side, 24), rc.getPointAt(.5).addScaledVector(side, 24), rc.getPointAt(.85).addScaledVector(side, 24)]), 3, 0, { seg: 8, rad: 6 })));
        fc(flow.emme, [P(66, 325, z * .7), P(76, 305, z), rc.getPointAt(.5), port, P(143, 215, z), P(146.5, 188, z), P(146, 172, z)], b, c.i);
      }
      // elektronik gaz kelebeği
      const x = 66, y = 325, q = (z0, z1, ro, ri) => lz([[ri, z0], [ro, z0], [ro, z1], [ri, z1]], 48, s * x, y);
      alu.push(box(q(-306, -263, 41, 35)), box(q(-308, -300, 46, 35)), box(q(-269, -261, 46, 35)), box(q(-262, -228, 39, 35)));
      for (let a = 45; a < 360; a += 90) alu.push(G.bolt([s * x + 43 * Math.cos(a * D), y + 43 * Math.sin(a * D), -308], [0, 0, -1], 5.5, { hex: false }));
      pl.push(box(G.at(G.rbox(26, 62, 40, 7), s * (x + 52), y - 6, -284)), box(G.cyl([s * (x + 62), y - 20, -284], [s * (x + 76), y - 20, -284], 11, 11, 20)), box(G.cyl([s * (x - 45), y, -284], [s * (x - 36), y, -284], 9, 9, 16)), box(G.at(G.rbox(18, 16, 24, 3), s * (x + 52), y + 32, -284)));
      const d = lz([[0, -1.3], [34.4, -.6], [34.4, .6], [0, 1.3]], 48); disk.push(d, G.cyl([-37, 0, 0], [37, 0, 0], 4.2, 4.2, 14), G.at(G.cyl([0, 0, -3], [0, 0, 3], 8, 8, 16), 0, 0, 0));
      const g = group({ id: 'kelebek', ad: 'Emme boruları ve gaz kelebeği', layer: 'emme', guven: 'tahmin', patla: [s * 90, 150, -60], bilgi: 'Kafa emme portlarına (Ø44) giden kısa borular ve elektronik kumandalı gaz kelebeği; kelebek açıklığı yüke göre değişir.' },
        [[H.alu, alu], [H.plastic, pl], [M.bolt, pb]]);
      const tm = mesh(G.merge(disk), M.aluMach); tm.userData.hareketli = true; tm.position.set(s * x, y, -284); g.add(tm); throttles.push(tm);
    }

    // ================= ŞARJ HAVASI: borular + intercooler + BOV =================
    // yandaki intercooler gerçek yerinde değil (0052 araç gövdesinde gösterir); turbonun gerçek yerine göre dışa alındı
    const [ex, ey, ez] = b ? S.TURBO.basmaSol : S.TURBO.basmaSag, cOut = curve([P(ex - 6, ey, ez + 3), P(ex + 18, ey - 1, ez - 10), P(ex + (b ? 27 : 33), ey - 4, ez - (b ? 27 : 34)), P(b ? 698 : 712, 44, b ? 0 : 8), P(690, 40, -16)]);
    const cIn = curve([P(690, 62, -283), P(689, 84, -322), P(664, 150, -368), P(575, 245, -390), P(370, 318, -386), P(190, 328, -386), P(108, 326, -366), P(70, 325, -338), P(66, 325, -305)]);
    {
      const alu = [], bor = [], dark = [], rub = [], clamp = [];
      const L1 = cOut.getLength(), L2 = cIn.getLength();
      hose(cOut, [[0, 26], [L1 - 28, L1 - 1]], 32.5, 29.5, bor, rub, clamp, false);
      hose(cIn, [[1, 36], [L2 * .5, L2 * .5 + 34], [L2 - 36, L2 - 1]], 32, 29, bor, rub, clamp, false);
      // intercooler: kanatçık dokulu çekirdek, öne çıkan yassı borular, kaynaklı döküm tanklar
      const X = 690, Y = 60, pet = [], kay = [], yz = [], blk = [];
      pet.push(box(G.at(new THREE.BoxGeometry(80, 216, 190), s * X, Y, -150)));
      for (let k = 0; k < 17; k++) { const y = Y - 104 + 13 * k + 1.3; alu.push(box(G.at(G.rbox(84, 2.6, 190, 1.2), s * X, y, -150))); }
      for (const y of [-50, 170]) dark.push(box(G.at(G.rbox(90, 5, 196, 1.5), s * X, y, -150)));
      for (const dx of [-43, 43]) for (const y of [-51.5, 171.5]) dark.push(box(G.at(G.rbox(4, 11, 190, 1), s * (X + dx), y, -150)));
      const tank = (z0, z1, face) => { const rr = (z, k, in_) => { const w = 47 * k - in_, h = 115 * k - in_, p = []; for (let i = 0; i < 32; i++) { const a = i / 32 * TAU, c = Math.cos(a), sn = Math.sin(a); p.push(V(s * X + w * Math.sign(c) * Math.abs(c) ** .45, Y + h * Math.sign(sn) * Math.abs(sn) ** .3, z)); } return p; };
        const zz = face < 0 ? [[z0, .72], [z0 + 6, .86], [z0 + 18, .97], [z1, 1]] : [[z0, 1], [z1 - 18, .97], [z1 - 6, .86], [z1, .72]];
        return shell(zz.map(([z, k]) => rr(z, k, 0)), zz.map(([z, k], i) => rr(z + (i === 0 ? 3 : i === 3 ? -3 : 0), k, 3))); };
      alu.push(box(tank(-283, -246, -1)), box(tank(-54, -17, 1)));
      for (const z of [-246, -54]) { alu.push(box(G.at(G.rbox(100, 236, 7, 3), s * X, Y, z)));
        // tank ile başlık levhası arasındaki kaynak
        const lp = []; for (let i = 0; i < 40; i++) { const a = i / 40 * TAU, c = Math.cos(a), sn = Math.sin(a); lp.push([s * X + 47 * Math.sign(c) * Math.abs(c) ** .45, Y + 115 * Math.sign(sn) * Math.abs(sn) ** .3, z + (z < -150 ? -3.6 : 3.6)]); } kay.push(G.dikis(lp, 2.1, true)); }
      // tank sırtında döküm kaburgalar, sensör bosajı ve parça yazısı (dış yüz ve üst)
      for (const [za, zb] of [[-276, -250], [-50, -24]]) for (const y of [-18, 22, 98, 138]) alu.push(box(G.kab([[s * (X + 46.3), y, za + (za < -150 ? 9 : 0)], [s * (X + 46.3), y, zb - (za < -150 ? 0 : 9)]], 2.6, 3.4, [s, 0, 0])));
      yz.push(yazi('parca', 74, [s * (X + 47.15), Y, -262], [s, 0, 0], [0, 0, s]), yazi('alasim', 58, [s * (X + 47.15), Y, -38], [s, 0, 0], [0, 0, s]));
      { const p0 = V(s * X, 172, -262); alu.push(box(G.bos(p0, V(s * X, 184, -262), 11, 10))); blk.push(G.cyl([s * X, 184, -262], [s * X, 192, -262], 8.5, 8.5, 6), fis([s * X, 190, -262], [0, 1, 0], [0, 0, 1], [16, 12, 18])); }
      for (const [y, z] of [[180, -230], [180, -70], [-60, -230], [-60, -70]]) { alu.push(box(G.at(G.rbox(20, 14, 16, 4), s * X, y, z))); clamp.push(G.bolt([s * X, y + (y > 0 ? 7 : -7), z], [0, y > 0 ? 1 : -1, 0], 7)); }
      // blow-off valfi: kelebek öncesi boruda
      const tB = .66, pB = cIn.getPointAt(tB), up = V(0, .75, -.66).normalize(), e = k => pB.clone().addScaledVector(up, k);
      kay.push(G.kaynak(e(33), up, 17.2, 3.6)); alu.push(box(G.cyl(e(24), e(46), 17, 17, 24)));
      { const g = G.lathe([[0, 44], [22, 44], [31, 47], [32.5, 49], [32.5, 52.5], [31.5, 53.4], [32.5, 54.4], [32.5, 57], [31, 58.5], [25, 59], [22, 62], [18, 71], [14, 73.5], [0, 74]], 30, false); G.yon(g, pB, up); alu.push(box(g)); }
      for (let a = 0; a < 6; a++) { const n = V(Math.cos(a * TAU / 6), 0, Math.sin(a * TAU / 6)); n.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), up)); clamp.push(G.bolt(e(58.6).addScaledVector(n, 28.2), up, 4.5)); }
      clamp.push(G.cyl(e(73), e(81), 5, 5, 12), G.cyl(e(81), e(83), 6.2, 5.4, 12));
      rub.push(G.pipe([e(40), e(40).add(P(44, 8, 6)), P(392, 262, -330), P(425, 262, -270), P(440, 275, -235)], 11, 8, { seg: 28, rad: 10 }));
      group({ id: 'sarj', ad: 'Şarj havası boruları ve intercooler', layer: 'emme', guven: 'tahmin', patla: [s * 260, 40, -130], bilgi: 'Kompresörden çıkan sıcak basınçlı hava yandaki hava-hava intercooler’da soğutulup kelebeğe gider; blow-off valfi gaz kesilince basıncı boşaltır.' },
        [[H.boru, bor], [H.alu, alu], [H.aluDark, dark], [H.rubber, rub], [H.aluMach, clamp], [H.petek, pet], [H.kaynakAlu, kay], [H.yazi, yz], [H.plastic, blk]]);
      fc(flow.sarj, [...cOut.getSpacedPoints(10), P(690, 45, -55), P(690, 58, -150), P(690, 62, -250), ...cIn.getSpacedPoints(16), P(66, 325, -262), P(66, 325, -200), P(68, 325, -60)], b);
    }

    // ================= HAVA FİLTRESİ KUTUSU + EMİŞ BORUSU =================
    {
      const blk = [], rub = [], clamp = [];
      const x = s * 468, y = 286;
      blk.push(box(lz([[66, -268], [72, -262], [72, -236], [76, -232], [76, -222], [72, -218], [72, -112], [76, -108], [76, -98], [72, -94], [72, -82], [56, -68], [44, -64], [40, -64], [40, -68], [53, -72], [68, -85], [68, -260]], 48, x, y)));
      const grid = [], elem = []; (app.seyrek ??= []).push([x, y, -292, -262, 62]);
      blk.push(box(lz([[54, -281], [62, -290], [71, -287], [75, -276], [73, -262], [66.5, -262], [66, -274], [61, -280], [56, -277]], 48, x, y)));
      for (let k = -4; k <= 4; k++) { const o = k * 12.5, h = 2 * Math.sqrt(58 * 58 - o * o); grid.push(box(G.at(new THREE.BoxGeometry(2, h, 3.5), x + o, y, -273)), box(G.at(new THREE.BoxGeometry(h, 2, 3.5), x, y + o, -271))); }
      grid.push(box(lz([[0, -277], [10, -276], [11, -269], [0, -269]], 24, x, y)));
      { const sh = new THREE.Shape(); for (let i = 0; i <= 72; i++) { const a = i / 72 * TAU, rr = i % 2 ? 46 : 62; sh[i ? 'lineTo' : 'moveTo'](rr * Math.cos(a), rr * Math.sin(a)); }
        const g = G.extrude(sh, -238, -222, { holes: [{ x: 0, y: 0, r: 20 }] }); g.translate(x, y, 0); elem.push(box(g)); elem.push(box(lz([[0, -244], [21, -240], [23, -234], [0, -234]], 32, x, y))); }
      for (const z of [-200, -130]) clamp.push(G.kelepce([x, y, z], [0, 0, 1], 72.2, 13, s > 0 ? 1.2 : -1.2));
      const c = curve([V(x, y, -66), P(478, 274, -34), P(508, 224, -22), P(540, 162, -40), P(549, 114, -36), P(538, 101, 0), P(528, 100, 34)]);
      const L = c.getLength(); hose(c, [[2, 36], [L - 36, L - 2]], 39, 35.5, blk, rub, clamp);
      for (let i = 0; i < 7; i++) { const t = .3 + i * .03; blk.push(G.pipe(curve([c.getPointAt(t - .008), c.getPointAt(t), c.getPointAt(t + .008)]), 43, 38, { seg: 2, rad: 18 })); }
      group({ id: 'filtre', ad: 'Hava filtresi ve emiş borusu', layer: 'emme', guven: 'foto', patla: [s * 250, 220, -40], bilgi: 'Motor bölmesinin üst köşelerindeki siyah silindirik filtre kutusu ve körüklü boru; temiz havayı kompresör girişine taşır.' },
        [[H.black, blk], [H.rubber, rub], [H.aluMach, [...clamp, ...grid, ...elem]]]);
      fc(flow.hava, [V(x, y, -310), V(x, y, -200), ...c.getSpacedPoints(12), P(503, 104, 122)], b);
    }
  }
  app.flow = Object.assign(app.flow || {}, flow); // egzoz ve cikis: egzoz.js
  hacimBagla(app); // tüm parçalar kurulunca ilk 'layers' olayında hacim alanı oluşur

  function update(st) {
    const ang = (6 + 78 * st.load) * D;
    for (const t of throttles) t.rotation.x = ang;
  }
  update(st);
  return { root, update };
}
