// HAVA YOLU: emme plenumları, runner'lar, kelebekler, şarj boruları, intercooler, filtre, eşit boylu Inconel egzoz, katalizör, egzoz uçları, turbolar.
import { hacimBagla } from '../hacim.js';
import { KAYNAK_U, YAZI, ETIKET } from '../materials.js';
// Sağ/sol: x koordinatı s = K.out(bank) ile çarpılır (ayna ölçeği yok).
// Egzoz borularının ara noktaları (|x|,y,z), bank > silindir sırası. Boy eşitleme + çakışma kontrolü çevrimdışı optimize edildi (port->flanş ≈684 mm).
const EXH = [[[[299,70,-56],[336,152,43],[465,109,127],[454,95,200]],[[311,132,-45],[429,280,157],[465,250,182],[437,131,160]],[[372,216,139],[354,295,156],[314,307,233],[389,187,171]],[[309,140,132],[377,190,231],[447,320,200],[465,277,231]]],[[[295,70,-29],[322,139,43],[463,133,115],[461,88,197]],[[306,133,-22],[454,284,168],[464,168,193],[427,128,163]],[[396,252,161],[320,316,222],[328,271,232],[388,197,173]],[[307,138,142],[385,205,233],[439,320,192],[465,277,232]]]];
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
  const rotors = [], throttles = [], wg = [];
  const flow = { hava: [], sarj: [], emme: [], egzoz: [], cikis: [] };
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
    const cOut = curve([P(398, -24.5, 85), P(432, -26, 85), P(495, -26, 80), P(545, -6, 62), P(560, 26, 30), P(560, 38, 4), P(560, 40, -16)]);
    const cIn = curve([P(560, 62, -283), P(559, 84, -322), P(540, 150, -368), P(478, 245, -388), P(340, 318, -386), P(190, 328, -386), P(108, 326, -366), P(70, 325, -338), P(66, 325, -305)]);
    {
      const alu = [], bor = [], dark = [], rub = [], clamp = [];
      const L1 = cOut.getLength(), L2 = cIn.getLength();
      hose(cOut, [[0, 30], [L1 - 34, L1 - 1]], 29, 26, bor, rub, clamp, false);
      hose(cIn, [[1, 36], [L2 * .5, L2 * .5 + 34], [L2 - 36, L2 - 1]], 32, 29, bor, rub, clamp, false);
      // intercooler: kanatçık dokulu çekirdek, öne çıkan yassı borular, kaynaklı döküm tanklar
      const X = 560, Y = 60, pet = [], kay = [], yz = [], blk = [];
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
      fc(flow.sarj, [...cOut.getSpacedPoints(10), P(560, 45, -55), P(560, 58, -150), P(560, 62, -250), ...cIn.getSpacedPoints(16), P(66, 325, -262), P(66, 325, -200), P(68, 325, -60)], b);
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
      const c = curve([V(x, y, -66), P(465, 278, -28), P(442, 232, -4), P(408, 152, 2), P(375, 85, -4), P(350, 46, 12), P(345, 40, 34), P(345, 40, 52)]);
      const L = c.getLength(); hose(c, [[2, 36], [L - 36, L - 2]], 39, 35.5, blk, rub, clamp);
      for (let i = 0; i < 7; i++) { const t = .3 + i * .03; blk.push(G.pipe(curve([c.getPointAt(t - .008), c.getPointAt(t), c.getPointAt(t + .008)]), 43, 38, { seg: 2, rad: 18 })); }
      group({ id: 'filtre', ad: 'Hava filtresi ve emiş borusu', layer: 'emme', guven: 'foto', patla: [s * 250, 220, -40], bilgi: 'Motor bölmesinin üst köşelerindeki siyah silindirik filtre kutusu ve körüklü boru; temiz havayı kompresör girişine taşır.' },
        [[H.black, blk], [H.rubber, rub], [H.aluMach, [...clamp, ...grid, ...elem]]]);
      fc(flow.hava, [V(x, y, -310), V(x, y, -200), ...c.getSpacedPoints(12), P(345, 40, 70)], b);
    }

    // ================= EGZOZ MANİFOLDU (eşit boylu, twin-scroll) =================
    const zmOf = [206, 164, 164, 206], dF = V(-.906 * s, -.423, 0), F = P(318, 98, 0);
    const runners = cyls.map((c, i) => {
      const z = c.z, zm = zmOf[i], back = k => V(F.x - dF.x * k, F.y - dF.y * k, zm);
      return curve([P(238, 122, z), P(258, 102, z), ...EXH[b][i].map(q => P(...q)), back(68), back(32), V(F.x, F.y, zm)]);
    });
    {
      const inc = [], fl = [], bolts = [], kay = [];
      runners.forEach((rc, i) => {
        const n = V(s * Math.SQRT1_2, -Math.SQRT1_2, 0), z = cyls[i].z, port = P(238, 122, z), len = rc.getLength(); bolts.push(flangeBolts(port, n, 18, 23));
        inc.push(G.boru(rc, 19, 16.2, { seg: 74, rad: 20, icSeg: 30, icRad: 8 }));
        fl.push(portFlange(port, n, 27, 32, 18, 23, 17.5, 5), box(G.ring(port.clone().addScaledVector(n, 5), port.clone().addScaledVector(n, 14), 21.5, 18.6)));
        kay.push(...kaynaklar(rc, 19), G.kaynak(rc.getPointAt(14.5 / len), rc.getTangentAt(14.5 / len), 19.3, 3.8)); // TIG dikişleri ve flanş köşe kaynağı
      });
      // ikiz girişli türbin flanşı ve toplayıcı manşonları
      const up = V(-dF.y, dF.x, 0).normalize(), fp = F.clone().addScaledVector(dF, -9);
      const plate = G.rbox(1, 1, 1, .1); plate.dispose();
      const pg = G.rbox(52, 11, 94, 5); pg.applyMatrix4(new THREE.Matrix4().makeBasis(up, dF, V(0, 0, 1).multiplyScalar(up.clone().cross(dF).z))); pg.translate(fp.x, fp.y, 185); fl.push(box(pg));
      for (const k of [-1, 1]) for (const zz of [147, 223]) { const q = V(fp.x, fp.y, zz).addScaledVector(up, 18 * k).addScaledVector(dF, -5.5); bolts.push(G.bolt(q, dF.clone().negate(), 8)); }
      for (const zm of [164, 206]) inc.push(G.pipe([V(F.x - dF.x * 44, F.y - dF.y * 44, zm), V(F.x - dF.x * 26, F.y - dF.y * 26, zm), V(F.x - dF.x * 10, F.y - dF.y * 10, zm)], t => 20.4 + t * 1.6, 17, { seg: 4, rad: 16 }));
      group({ id: 'manifold', ad: 'Inconel egzoz manifoldu', layer: 'egzoz', guven: 'tahmin', patla: [s * 260, -90, 0], bilgi: 'Banka başına 4 eşit boylu Inconel boru (model boyu ≈685 mm); 1+4 ve 2+3 çiftleri (sol: 5+8, 6+7) twin-scroll türbine ayrı girişlerden bağlanır.' },
        [[H.inconel, inc], [H.inconelPlain, fl], [M.bolt, bolts], [H.kaynak, kay]]);
      runners.forEach((rc, i) => { const z = cyls[i].z;
        fc(flow.egzoz, [P(173.6, 144.6, z), P(204, 144, z), ...rc.getSpacedPoints(26), P(290, 66, 185), P(296, 14, 185), P(345, -8, 185), P(378, 32, 185), P(345, 52, 188), P(345, 40, 200)], b, cyls[i].i); });
    }

    // ================= KATALİZÖR + ISI KALKANI + EGZOZ UCU =================
    {
      const inc = [], sh = [], st_ = [], blk = [], kay = [], etk = [];
      const x = s * T.x, y = T.y, kalkan = g => G.silUV(g, x, y, 20, 1 / 4.17);
      inc.push(box(lz([[30.5, 228], [33.5, 228], [33.5, 262], [63, 298], [65, 304], [65, 428], [62, 434], [36, 466], [33.5, 472], [30.5, 472], [33, 462], [60, 428], [62, 420], [62, 308], [59, 300], [30.5, 264]], 56, x, y)));
      sh.push(kalkan(lz([[71, 286], [76, 292], [76, 330], [72.5, 335], [76, 340], [76, 392], [72.5, 397], [76, 402], [76, 440], [71, 446], [69, 444], [73.5, 438], [73.5, 294], [69, 288]], 64, x, y)));
      for (const z of [312, 420]) st_.push(G.kelepce([x, y, z], [0, 0, 1], 76, 13, s > 0 ? -.5 : 2.2));
      st_.push(G.kelepce([x, y, 252], [0, 0, 1], 34, 12, 1));
      // kalkanın iki yarısını birleştiren kıvrık dikiş, perçinler ve sıcak yüzey etiketi
      for (const a of [62, 242]) { const n = V(Math.cos(a * D) * s, Math.sin(a * D), 0), g = G.rbox(3.2, 12, 142, 1); g.rotateZ(Math.atan2(n.y, n.x) - Math.PI / 2); g.translate(x + n.x * 79, y + n.y * 79, 366); sh.push(kalkan(g)); const t = V(-n.y, n.x, 0); for (let k = 0; k < 5; k++) for (const q of [-1, 1]) st_.push(G.cyl(V(x + n.x * 81, y + n.y * 81, 304 + k * 31).addScaledVector(t, q * 1.2), V(x + n.x * 81, y + n.y * 81, 304 + k * 31).addScaledVector(t, q * 2.9), 3, 2.3, 10)); }
      for (const [r, z] of [[33.9, 262], [65.2, 304], [65.2, 428], [36.4, 466]]) kay.push(G.kaynak([x, y, z], [0, 0, 1], r, 3.4, 36));
      // türbin üstü kabartmalı ısı kalkanı (dış yan)
      { const zz = [150, 154, 165, 200, 228, 240, 244], rr = [90, 98, 102, 101, 94, 84, 78], A = [-64, 18];
        const ring = i => { const o = [], inn = []; for (let j = 0; j <= 30; j++) { const a = lerp(A[0], A[1], j / 30) * D, r = rr[i] + (j % 6 === 0 ? -2.5 : 0); o.push(V(x + s * r * Math.cos(a), y + r * Math.sin(a), zz[i])); inn.push(V(x + s * (r - 2.2) * Math.cos(a), y + (r - 2.2) * Math.sin(a), zz[i])); } return [...o, ...inn.reverse()]; };
        sh.push(kalkan(solid(zz.map((_, i) => ring(i)))));
        for (const [a, z] of [[-45, 166], [10, 166], [-20, 232]]) { const n = V(s * Math.cos(a * D), Math.sin(a * D), 0), r = z > 220 ? 90 : 101, p = V(x + n.x * r, y + n.y * r, z); st_.push(G.bolt(p, n, 9)); }
      }
      const c = curve([V(x, y, 470), P(344, 46, 505), P(322, 90, 560), P(255, 195, 630), P(170, 292, 700), P(126, 328, 775), P(120, 330, 830), P(120, 330, 885)]);
      inc.push(G.boru(c, t => 33.5 + 6 * Math.max(0, t - .7) / .3, t => 30.8 + 6 * Math.max(0, t - .7) / .3, { seg: 46, rad: 28, icRad: 14 }));
      for (const t of [.06, KAYNAK_U[2]]) st_.push(G.kelepce(c.getPointAt(t), c.getTangentAt(t), 34, 14, 2));
      kay.push(...kaynaklar(c, 33.6, [KAYNAK_U[0], KAYNAK_U[1]]), G.kaynak(c.getPointAt(KAYNAK_U[3]), c.getTangentAt(KAYNAK_U[3]), 36.2), G.kaynak([s * 120, 330, 846], [0, 0, 1], 39.8, 3.6, 34));
      const tx = s * 120;
      st_.push(lz([[50, 846], [56, 850], [57, 898], [54, 905], [50.5, 902], [50.5, 856], [44, 850]], 56, tx, 330));
      blk.push(box(lz([[41, 858], [47, 858], [47, 892], [44, 896], [41, 892]], 48, tx, 330)));
      for (let a = 0; a < 360; a += 60) st_.push(G.cyl([tx + 39 * Math.cos(a * D), 330 + 39 * Math.sin(a * D), 868], [tx + 52 * Math.cos(a * D), 330 + 52 * Math.sin(a * D), 868], 2.5, 2.5, 8));
      // lambda sondaları (katalizör önü ve arkası)
      for (const [p, n] of [[V(x, y + 33, 244), V(s * .5, .86, -.1)], [c.getPointAt(.09).add(V(0, 30, 0)), V(s * .3, .95, 0)]]) {
        n.normalize(); const zc = p.z < 300 ? 345 : 385, e = k => p.clone().addScaledVector(n, k);
        st_.push(G.cyl(e(-2), e(10), 12, 12, 20), G.cyl(e(10), e(19), 11, 11, 6), G.cyl(e(19), e(40), 8, 8, 20), G.cyl(e(40), e(46), 6.5, 6.5, 16));
        blk.push(G.cyl(e(46), e(56), 6, 5, 14), G.pipe([e(54), e(68), V(x + s * 66, y + 104, (p.z + zc) / 2), V(x + s * 80, y + 66, zc), V(x + s * 77, y + 40, zc)], 3.2, 0, { seg: 24, rad: 6 }), G.at(G.rbox(15, 30, 17, 3), x + s * 74, y + 34, zc, 0, 0, s * .42)); // kablo, kalkandaki konnektörde biter
      }
      group({ id: 'katalizor', ad: 'Katalizör ve egzoz ucu', layer: 'egzoz', guven: 'foto', patla: [s * 260, -110, 230], bilgi: 'Türbin çıkışındaki kabartmalı ısı kalkanlı katalizör ve iki lambda sondası; borular arkada ortada yüksek konumlu iki yuvarlak çıkışta biter.' },
        [[H.inconel, inc], [H.shield, sh], [H.aluMach, st_], [H.black, blk], [H.kaynak, kay], [H.etiket, etk]]);
      fc(flow.cikis, [V(x, y, 205), V(x, y, 260), V(x, y, 365), ...c.getSpacedPoints(14), V(tx, 330, 960)], b);
    }

    // ================= TURBO =================
    const tx = s * T.x, ty = T.y;
    {
      const alu = [], iron = [], dk = [], brass = [], blk = [], stl = [], bolts = [];
      // salyangoz: a0 başlangıç açısı (sağ banka), akış CCW (+z); sol banka aynalanır
      const vol = (a0, sweep, zc, arz, wall, tail) => {
        const M_ = 24, N = 40, out = [], inn = [];
        const push = (c, rad, ax, ar, az) => { const o = [], i = []; for (let j = 0; j < M_; j++) { const f = j / M_ * TAU, cs = Math.cos(f), sn = Math.sin(f); for (const [arr, w] of [[o, 0], [i, wall]]) arr.push(c.clone().addScaledVector(rad, (ar - w) * cs).addScaledVector(ax, (az - w) * sn)); } out.push(o); inn.push(i); };
        if (tail && tail.at === 0) for (const k of [1, .5]) { const [ar, az, rc] = arz(0); const a = a0 * D, rad = V(s * Math.cos(a), Math.sin(a), 0), tg = V(-s * Math.sin(a), Math.cos(a), 0); push(V(tx + rad.x * rc, ty + rad.y * rc, zc).addScaledVector(tg, -tail.len * k), rad, V(0, 0, 1), ar, az); }
        for (let i = 0; i <= N; i++) { const u = i / N, a = (a0 + sweep * u) * D, [ar, az, rc] = arz(u), rad = V(s * Math.cos(a), Math.sin(a), 0); push(V(tx + rad.x * rc, ty + rad.y * rc, zc), rad, V(0, 0, 1), ar, az); }
        if (tail && tail.at === 1) { const [ar, az, rc] = arz(1), a = (a0 + sweep) * D, rad = V(s * Math.cos(a), Math.sin(a), 0), tg = V(-s * Math.sin(a), Math.cos(a), 0); for (let k = 1; k <= 4; k++) push(V(tx + rad.x * rc, ty + rad.y * rc, zc).addScaledVector(tg, tail.len * k / 4), rad, V(0, 0, 1), ar, az); }
        return box(tube(out, inn));
      };
      // kompresör (alüminyum): 270°'den başlar, büyüyerek 270°'de teğet çıkar
      const comp = u => { const a = 8 + 21 * u; return [a, a * (1 + .05 * u), 39 + a * lerp(1, .9, u)]; };
      alu.push(vol(-90, 360, T.zComp, comp, 3.5, { at: 1, len: 54 }));
      alu.push(box(lz([[24.5, 50], [32, 50], [32.5, 57], [30.5, 60], [31, 68], [38, 73], [52, 76], [52, 80], [37, 79.5], [34, 78.5], [27.5, 72], [24.5, 63]], 64, tx, ty)));
      alu.push(box(lz([[34, 92], [46, 90], [62, 92], [62, 99], [10, 99], [10, 93]], 56, tx, ty)));
      alu.push(box(lz([[36, 79], [50, 78], [50, 93], [46, 93], [46, 84], [36, 84]], 56, tx, ty)));
      // türbin (döküm, bölmeli twin-scroll): 115°'de ikiz giriş
      const turb = u => { const ar = lerp(24, 8, u), az = lerp(42, 14, Math.pow(u, .9)); return [ar, az, 40 + ar]; };
      iron.push(vol(115, 345, T.zTurb, turb, 3.8));
      { const N = 30, rings = []; for (let i = 0; i <= N; i++) { const u = i / N, a = (115 + 345 * u) * D, [ar, , rc] = turb(u), c = s * Math.cos(a), sn = Math.sin(a); rings.push([[36, -1.4], [rc + ar - 2, -1.4], [rc + ar - 2, 1.4], [36, 1.4]].map(([r, z]) => V(tx + c * r, ty + sn * r, T.zTurb + z))); } iron.push(box(solid(rings))); }
      iron.push(box(lz([[31.5, 190], [44, 188], [44, 214], [40, 219], [40, 222], [38.5, 224], [38.5, 230], [33.5, 230], [33.5, 214], [26, 208], [28, 200]], 64, tx, ty)));
      iron.push(box(lz([[24, 164], [58, 166], [60, 172], [44, 176], [36, 180], [24, 180]], 56, tx, ty)));
      // bypass kanalı (volütten), flap yuvası z=221'de; mil x boyunca, flap ve dış kol aynı milde
            iron.push(box(G.pipe(curve([P(383, 55, 188), P(390, 65, 200), P(390, 66, 215)]), 13.5, 9.5, { seg: 16, rad: 18 })));
      iron.push(box(G.ring(P(390, 66, 214), P(390, 66, 220.8), 16, 9.5)));
      iron.push(box(G.cyl(P(379, 44, 229), P(384, 44, 229), 7.5, 7.5, 16)), box(G.cyl(P(398, 44, 229), P(405, 44, 229), 7.5, 7.5, 16)), box(G.pipe([P(377, 52, 214), P(382, 46, 224), P(382, 44, 229)], 4.5, 0, { seg: 8, rad: 8 })));
      // orta gövde
      dk.push(box(lz([[9, 99], [44, 99], [44, 105], [31, 109], [30, 114], [38, 118], [38, 122], [33, 124], [33, 144], [38, 146], [38, 152], [30, 155], [30, 160], [44, 164], [44, 167], [9, 167]], 56, tx, ty)));
      for (let a = 30; a < 360; a += 60) dk.push(box(G.at(G.rbox(5, 14, 36, 2), tx + 35 * Math.cos(a * D), ty + 35 * Math.sin(a * D), 134, 0, 0, a * D - Math.PI / 2)));
      dk.push(box(G.at(G.rbox(26, 16, 24, 5), tx, ty + 38, 134)), box(G.at(G.rbox(30, 14, 28, 5), tx, ty - 38, 134)));
      // V-bant kelepçeler
      for (const [z, r, a] of [[96, 62, 2.4], [166, 59, .9], [240, 37, 2]]) stl.push(G.kelepce([tx, ty, z], [0, 0, 1], r + .6, 11, a));
      // yağ besleme/dönüş ve su hatları
      const line = (pts, r, arr) => { const c = curve(pts.map(p => P(...p))); arr.push(G.pipe(c, r, r * .65, { seg: 28, rad: 8 }));
        for (const t of [0, 1]) { const p = c.getPointAt(t), d = c.getTangentAt(t).multiplyScalar(t ? -1 : 1); brass.push(G.cyl(p, p.clone().addScaledVector(d, 13), r + 2.8, r + 2.8, 6), G.cyl(p.clone().addScaledVector(d, -3), p, r + 4.5, r + 4.5, 20)); } };
      line([[345, 86, 134], [330, 112, 132], [281, 100, 122], [228, 68, 118], [177, 70, 116]], 5.5, blk);
      line(s > 0 ? [[345, 54, 108], [382, 62, 106], [380, -55, 106], [290, -82, 80], [215, -62, 68], [191, -48, 68]] : [[345, 54, 108], [382, 62, 106], [384, -52, 106], [300, -80, 90], [150, -40, 70]], 7, blk);
      line([[345 - 33, 40 - 6, 150], [270, 22, 146], [215, 70, 135], [180, 76, 130]], 7, blk);
      line([[345, -6, 134], [340, -46, 134], [284, -76, 134], [190, -84, 130], [118, -84, 128]], 10, stl);
      // braket: blok yan yüzünden orta gövdeye
      const pl = [[126, 17], [140, 31], [155, 5], [192, -2], [226, 26], [312, 36], [330, 4], [305, -6], [232, -17], [158, -17], [138, -2]].map(([x, y]) => [s * x, y]);
      for (const z of [[120, 127], [143, 150]]) dk.push(box(G.extrude(pl, z[0], z[1], { bevel: 1.5, holes: [{ x: s * 252, y: 11, r: 10 }] })));
      for (const [x, y] of [[140, 18], [160, -7], [312, 16]]) bolts.push(G.bolt([s * x, y, 120], [0, 0, -1], 9), G.bolt([s * x, y, 150], [0, 0, 1], 9));
      // salyangoz flanş cıvataları
      for (let a = 0; a < 360; a += 45) { bolts.push(G.bolt([tx + 54 * Math.cos(a * D), ty + 54 * Math.sin(a * D), 99], [0, 0, 1], 6)); bolts.push(G.bolt([tx + 52 * Math.cos((a + 20) * D), ty + 52 * Math.sin((a + 20) * D), 164], [0, 0, -1], 6)); }
      stl.push(G.ring(P(345 + 54, -24.5, 85), P(345 + 59, -24.5, 85), 34, 27));
      const g = group({ id: 'turbo', ad: 'Twin-scroll turbo (IHI)', layer: 'turbo', guven: 'foto', patla: [s * 340, -180, 40], bilgi: 'Bloğun dışında, alçakta duran su soğutmalı twin-scroll turbo; alüminyum kompresör salyangozu önde, döküm türbin salyangozu arkadadır.' },
        [[H.alu, alu], [H.iron, iron], [H.aluDark, dk], [H.black, blk], [H.aluMach, stl], [M.brass, brass], [M.bolt, bolts]]);

      // ---- rotor: mil + kompresör ve türbin çarkları (gerçek burulmuş kanatlar) ----
      const blade = (hub, tip, ang, th, t0, phase, zc) => { const rings = [], N = 11, NH = 5;
        for (let i = 0; i <= N; i++) { const t = lerp(t0, 1, i / N), a = [], c = [], [rh, zh] = hub(t), [rs, zs] = tip(t);
          for (let j = 0; j <= NH; j++) { const h = j / NH, r = lerp(rh - .8, rs, h), z = zc + lerp(zh, zs, h), p = phase + ang(t, h), d = th * (1 - .45 * h) / 2 / r;
            a.push(V(r * Math.cos(s > 0 ? p - d : Math.PI - p + d), r * Math.sin(p - d), z)); c.push(V(r * Math.cos(s > 0 ? p + d : Math.PI - p - d), r * Math.sin(p + d), z)); }
          rings.push([...a, ...c.reverse()]); }
        return solid(rings); };
      const q = t => t * Math.PI / 2;
      const ch = t => [8 + 24 * (1 - Math.cos(q(t))), -22 + 24 * Math.sin(q(t))], cs = t => [23.3 + 9.5 * (1 - Math.cos(q(t))), -22 + 17 * Math.sin(q(t))];
      const cAng = (t, h) => -1.15 * (1 - (1 - t) ** 2) - .42 * h * (1 - t) ** 2;
      const cw = [], tw = [];
      for (let i = 0; i < 6; i++) { cw.push(blade(ch, cs, cAng, 1.7, 0, i * TAU / 6, T.zComp)); cw.push(blade(ch, cs, cAng, 1.4, .36, (i + .5) * TAU / 6, T.zComp)); }
      const prof = []; for (let i = 0; i <= 10; i++) { const [r, z] = ch(i / 10); prof.push([r - .3, T.zComp + z]); }
      cw.push(lz([[0, T.zComp - 22.5], ...prof, [32.8, T.zComp + 2.2], [32.8, T.zComp + 4], [12, T.zComp + 6], [0, T.zComp + 6]], 48));
      cw.push(G.cyl([0, 0, T.zComp - 31], [0, 0, T.zComp - 22], 6, 6.8, 6), G.cyl([0, 0, T.zComp - 36], [0, 0, T.zComp - 31], 3, 3, 16));
      const th_ = t => [7 + 20 * (1 - Math.cos(q(t))), 22 - 25 * Math.sin(q(t))], ts = t => [23.5 + 6.3 * (1 - Math.cos(q(t))), 22 - 15 * Math.sin(q(t))];
      const tAng = (t, h) => (.95 + .25 * h) * (1 - t) ** 2;
      for (let i = 0; i < 11; i++) tw.push(blade(th_, ts, tAng, 2, 0, i * TAU / 11, T.zTurb));
      const tp = []; for (let i = 0; i <= 10; i++) { const [r, z] = th_(i / 10); tp.push([r - .3, T.zTurb + z]); }
      tw.push(lz([[0, T.zTurb + 22.5], ...tp, [22, T.zTurb - 5], [10, T.zTurb - 8], [0, T.zTurb - 8]], 44));
      tw.push(G.cyl([0, 0, T.zTurb + 22], [0, 0, T.zTurb + 29], 6, 4.5, 6), G.cyl([0, 0, T.zComp], [0, 0, T.zTurb - 4], 6.5, 6.5, 24), G.cyl([0, 0, 118], [0, 0, 124], 8.6, 8.6, 24), G.cyl([0, 0, 146], [0, 0, 152], 8.6, 8.6, 24));
      const rotor = new THREE.Group(); rotor.userData.hareketli = true; rotor.position.set(tx, ty, 0); rotor.add(mesh(G.merge(cw), M.aluMach), mesh(G.merge(tw), M.titanium));
      rotor.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); g.add(rotor); rotors.push({ rotor, s });
    }

    // ================= ELEKTRONİK WASTEGATE =================
    {
      const blk = [], stl = [], mot = [];
      const piv = P(390, 44, 229), mx = 430, my = 72, mz = 112;
      mot.push(box(G.at(G.rbox(40, 46, 44, 10), s * mx, my, mz)), box(G.cyl([s * mx, my, mz - 54], [s * mx, my, mz - 20], 19, 19, 28)), box(G.cyl([s * mx, my, mz - 60], [s * mx, my, mz - 54], 12, 12, 20)), box(G.at(G.rbox(14, 16, 24, 3), s * (mx + 27), my - 4, mz - 4)));
      for (let k = 0; k < 4; k++) mot.push(box(G.cyl([s * mx, my, mz - 48 + k * 7], [s * mx, my, mz - 45 + k * 7], 20.6, 20.6, 28)));
      stl.push(G.extrude([[s * 411, 48], [s * 450, 48], [s * 450, 54], [s * 411, 54]], mz - 16, mz + 16), G.cyl(P(412, 56, mz), P(384, 46, 100), 5, 5, 10));
      for (const [a, c] of [[-14, -16], [14, -16], [14, 16]]) stl.push(G.bolt([s * (mx + a), my - 24, mz + c], [0, -1, 0], 6));
      stl.push(G.cyl(P(mx - 16, my, mz + 30), P(mx - 4, my, mz + 30), 7, 7, 16));
      const g = group({ id: 'wastegate', ad: 'Elektronik wastegate', layer: 'turbo', guven: 'tahmin', patla: [s * 430, -90, 40], bilgi: 'Elektrik motorlu aktüatör, itme kolu ve flapla egzozun bir kısmını türbini atlatarak aşırı doldurma basıncını sınırlar.' },
        [[H.black, mot], [H.aluMach, stl]]);
      // hareketli: motor krankı, itme çubuğu, flap kolu
      const arm = (len) => G.merge([G.extrude([[-5, 0], [-4, len], [4, len], [5, 0]], -2.5, 2.5).rotateY(Math.PI / 2), G.cyl([-6, 0, 0], [6, 0, 0], 6.5, 6.5, 14), G.cyl([-5, len, 0], [5, len, 0], 3.5, 3.5, 10)]);
      const lever = new THREE.Group(); lever.position.copy(piv);
      const lx = s * 22; // dış kol (aşağı), mil, flap kolu (yukarı) ve disk
      lever.add(mesh(G.merge([arm(20).rotateX(Math.PI).translate(lx, 0, 0), G.cyl([-s * 8, 0, 0], [lx, 0, 0], 4, 4, 12), G.cyl([-7, 0, 0], [7, 0, 0], 6.5, 6.5, 14),
        G.cyl([0, 0, -1], [0, 22, -2], 5, 4, 10), G.cyl([0, 22, -7.8], [0, 22, -4], 13.5, 13.5, 28), G.cyl([0, 22, -4], [0, 22, 0], 6, 5, 14), G.cyl([0, 22, 0], [0, 22, 2], 3.5, 3.5, 6)]), M.titanium));
      const crank = new THREE.Group(); crank.position.set(s * (mx - 17), my, mz + 30); crank.add(mesh(arm(20).rotateX(Math.PI), M.steelDark));
      const rod = mesh(G.merge([G.cyl([0, 0, 0], [0, 0, 1], 3.4, 3.4, 10)]), M.steel); g.add(lever, crank, rod);
      wg.push({ lever, crank, rod, s, a: V(0, 0, 0), c: V(0, 0, 0) });
    }
  }
  app.flow = flow;
  hacimBagla(app); // tüm parçalar kurulunca ilk 'layers' olayında hacim alanı oluşur

  const Z = V(0, 0, 1);
  function update(st) {
    const ang = (6 + 78 * st.load) * D;
    for (const t of throttles) t.rotation.x = ang;
    for (const r of rotors) r.rotor.rotation.z = r.s * st.turboAngle * D;
    const open = Math.min(1, Math.max(0, st.boost / 1.35)) * .65;
    for (const w of wg) {
      w.lever.rotation.x = w.crank.rotation.x = open; // open=0: flap yuvasına oturur
      const c = 20 * Math.cos(open), n = 20 * Math.sin(open);
      w.a.set(w.crank.position.x, w.crank.position.y - c, w.crank.position.z - n);
      w.c.set(w.lever.position.x + w.s * 22, w.lever.position.y - c, w.lever.position.z - n);
      w.rod.position.copy(w.a); w.c.sub(w.a); const l = w.c.length(); w.rod.scale.set(1, 1, l); w.rod.quaternion.setFromUnitVectors(Z, w.c.divideScalar(l));
    }
  }
  update(st);
  return { root, update };
}
