// Motor bloğu, alt yatak tavası, kuru karter, ön aksesuarlar, yağlama/soğutma, yağ tankı ve şanzıman.
import { sehpa } from './sehpa.js';
import { YAZI, ETIKET } from '../materials.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

export function build(ctx) {
  const { THREE, S, K, G, M, CYL, reg, mesh } = ctx;
  const root = new THREE.Group(), H = M.h, PI = Math.PI;
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  const lerp = (t, x) => { if (x <= t[0][0]) return t[0][1]; for (let i = 1; i < t.length; i++) if (x <= t[i][0]) return t[i - 1][1] + (t[i][1] - t[i - 1][1]) * smooth((x - t[i - 1][0]) / (t[i][0] - t[i - 1][0])) ; return t[t.length - 1][1]; };
  // malzeme -> geometri listesi; her grup tek mesh'e birleşir
  const bag = () => { const m = new Map(); const b = (mat, ...g) => { if (!m.has(mat)) m.set(mat, []); m.get(mat).push(...g); }; b.group = () => { const h = new THREE.Group(); for (const [mat, l] of m) h.add(mesh(mat.userData.detay?.[1] === 'uv' && mat !== H.carbon || mat === H.etiket ? G.merge(l) : G.boxUV(G.merge(l)), mat)); return h; }; return b; };
  const part = (b, parent, meta) => parent.add(reg(b.group(), meta));
  const poly = (pts, z0, z1, o) => G.extrude(pts, z0, z1, o);
  const rrect = (x0, y0, x1, y1, r, n = 5) => { const p = []; [[x1 - r, y1 - r, 0], [x0 + r, y1 - r, 1], [x0 + r, y0 + r, 2], [x1 - r, y0 + r, 3]].forEach(([cx, cy, q]) => { for (let i = 0; i <= n; i++) { const a = (q + i / n) * PI / 2; p.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } }); return p; };
  // y boyunca ekstrüzyon: kontur (x,z), y0..y1
  const slab = (pts, y0, y1, { holes = [], bevel = 0, seg = 20 } = {}) => G.at(poly(pts.map(([x, z]) => [x, -z]), y0, y1, { bevel, seg, holes: holes.map(h => Array.isArray(h) ? h.map(([x, z]) => [x, -z]) : { x: h.x, y: -h.z, r: h.r }) }), 0, 0, 0, -PI / 2);
  const bolt = (p, n, d = 8) => { const u = V3(...n).normalize(), a = V3(...p); return G.merge([G.bolt(a.clone().addScaledVector(u, d * .15), u, d, { flange: false }), G.cyl(a, a.clone().addScaledVector(u, d * .18), d * 1.12, d * 1.05, 10)]); };
  const tube = (pts, ro, ri = 0, o = {}) => G.pipe(pts, ro, ri, { seg: 24, rad: 12, tension: .35, ...o });
  const yazi = (k, en, p, n, up) => { const b = YAZI[k]; return G.yasla(G.yama(en, en * b[3] / b[2], b, 512, 512, true), p, n, up); };
  const etiket = (k, en, p, n, up) => { const b = ETIKET[k]; return G.yasla(G.yama(en, en * b[3] / b[2], b, ETIKET.W, ETIKET.H), p, n, up); };
  const ON = [0, 0, -1];
  // hortum + iki uçta kelepçe
  const hose = (b, pts, r) => { const c = new THREE.CatmullRomCurve3(pts.map(p => V3(...p)), false, 'catmullrom', .35); b(H.rubber, G.pipe(c, r, r - 3.5, { seg: 40, rad: 12 }));
    const L = c.getLength(); for (const t of [10 / L, 1 - 10 / L]) b(H.aluMach, G.kelepce(c.getPointAt(t), c.getTangentAt(t), r + .2, 9, t * 5 + r)); };
  // Kapalı katı: indeksli nokta/üçgen listesinden; hacim işaretine göre yön düzeltilir
  function solid(P, I, crease = .7) {
    let vol = 0; const a = V3(), b = V3(), c = V3();
    for (let i = 0; i < I.length; i += 3) { a.fromArray(P, I[i] * 3); b.fromArray(P, I[i + 1] * 3); c.fromArray(P, I[i + 2] * 3); vol += a.dot(b.cross(c)); }
    if (vol < 0) for (let i = 0; i < I.length; i += 3) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); return toCreasedNormals(g, crease);
  }
  // Z boyunca süper-elips kesitli, et kalınlıklı gövde. sec: [z, cx, cy, rx, ry, p]
  function loft(sec, wall, n = 56) {
    const P = [], I = [], m = sec.length;
    for (const inner of [0, 1]) for (const [z, cx, cy, rx, ry, p] of sec) for (let j = 0; j < n; j++) { const a = j / n * PI * 2, c = Math.cos(a), s = Math.sin(a), w = inner ? wall : 0; P.push(cx + Math.sign(c) * Math.abs(c) ** (2 / p) * (rx - w), cy + Math.sign(s) * Math.abs(s) ** (2 / p) * (ry - w), z); }
    const id = (k, i, j) => (k * m + i) * n + (j % n);
    for (let i = 0; i < m - 1; i++) for (let j = 0; j < n; j++) { const q = [id(0, i, j), id(0, i, j + 1), id(0, i + 1, j + 1), id(0, i + 1, j)]; I.push(q[0], q[1], q[2], q[0], q[2], q[3]); const r = [id(1, i, j), id(1, i, j + 1), id(1, i + 1, j + 1), id(1, i + 1, j)]; I.push(r[0], r[2], r[1], r[0], r[3], r[2]); }
    for (const [i, f] of [[0, 1], [m - 1, 0]]) for (let j = 0; j < n; j++) { const q = [id(0, i, j), id(0, i, j + 1), id(1, i, j + 1), id(1, i, j)]; f ? I.push(q[0], q[2], q[1], q[0], q[3], q[2]) : I.push(q[0], q[1], q[2], q[0], q[2], q[3]); }
    return solid(P, I);
  }

  // ================= SİLİNDİR BANKALARI =================
  for (const b of [0, 1]) {
    const bank = new THREE.Group(); bank.rotation.z = K.bankRot(b); root.add(bank);
    const o = K.out(b), cyl = CYL.filter(c => c.bank === b), zc = cyl.map(c => c.z), waist = [zc[0] - 52, zc[0] + 52, zc[1] + 52, zc[2] + 52, zc[3] + 52];
    const s = z => Math.max(0, ...zc.map(c => Math.sqrt(Math.max(0, 1 - ((z - c) / 54) ** 2))));
    // silindir çevresini izleyen dalgalı döküm konturu (x,z)
    const wavy = (out0, outA, in0, inA) => { const a = [], c = []; for (let i = 0; i <= 100; i++) { const z = -250 + i * 5; a.push([o * (out0 + outA * s(z)), z]); c.push([-o * (in0 + inA * s(z)), z]); } return a.concat(c.reverse()); };
    const hu = (u, z, r) => ({ x: o * u, z, r });
    const block = bag();
    block(H.alu, slab(wavy(61, 14, 60, 8), 95, 109, { holes: zc.map(z => hu(0, z, 48)), seg: 22 }));
    block(H.alu, slab(wavy(60, 14, 59, 8), 109, 201, { holes: zc.map(z => hu(0, z, 51.6)), seg: 22 }));
    // güverte: silindir, cıvata, su ve yağ delikleri
    const dh = zc.map(z => hu(0, z, 48));
    for (const z of waist) dh.push(hu(-S.STUD_U, z, 6.5), hu(S.STUD_U, z, 6.5));
    const yarik = (u, z, w, h) => { const r = h / 2, e = w / 2 - r; return Array.from({ length: 14 }, (_, i) => { const a = (i < 7 ? i / 6 : 1 + (i - 7) / 6) * PI; return [o * (u + r * Math.cos(a)), z + (i < 7 ? e : -e) + r * Math.sin(a)]; }); };
    for (const z of zc) { dh.push(yarik(-67, z, 34, 13), yarik(60, z, 34, 9)); for (const d of [-26, 26]) dh.push(hu(-52.5, z + d, 1.8)); }
    for (const z of waist.slice(1, 4)) for (const d of [-13, 13]) dh.push(hu(66, z + d, 7));
    // çizim 0004: V kenarı düz ve 88 mm'de, egzoz kenarı silindir aralarında 85, hizalarında 73 mm (dalgalı)
    const deck = [[o * -88, -250]]; for (let i = 0; i <= 50; i++) { const z = -250 + i * 10, a = Math.cos((z - zc[0]) / S.PITCH * PI * 2); deck.push([o * (79 - 5.5 * a), z]); } deck.push([o * -88, 250]);
    block(H.alu, slab(deck, 201, 213.5, { holes: dh, seg: 20 }));
    block(H.aluMach, slab(deck, 213.5, 215, { holes: dh, seg: 20 }));
    // ön/arka alın flanşları
    for (const [z0, z1] of [[-250, -240], [240, 250]]) block(H.alu, poly([[o * -70, 95], [o * 70, 95], [o * 78, 112], [o * 78, 208], [o * -70, 208]], z0, z1, { bevel: 1.5 }));
    for (const [u, v] of [[-62, 103], [-12, 101], [64, 103], [72, 160], [70, 200], [8, 201], [-62, 201], [-64, 150]]) block(H.alu, G.bos([o * u, v, -249.7], [o * u, v, -258], 8.5, 7.8, 3.5)), block(H.aluMach, bolt([o * u, v, -258], [0, 0, -1], 7));
    { const face = [[-70, 95], [70, 95], [78, 112], [78, 208], [-70, 208]], map = l => l.map(([u, v]) => [o * u, v]);
      const shp = new THREE.Shape(map(face).map(q => new THREE.Vector2(...q))); shp.holes.push(new THREE.Path(map([[-64, 101], [68, 101], [72, 113], [72, 202], [-64, 202]]).map(q => new THREE.Vector2(...q))));
      block(H.alu, G.extrude(shp, -255, -249, { bevel: 1.5 })); }
    // döküm kaburgaları
    for (const [u0, v0, u1, v1] of [[20, 101, 20, 204], [-64, 170, -50, 202], [22, 150, 72, 150], [22, 196, 46, 150], [-46, 101, -14, 128], [-64, 120, -20, 142], [46, 150, 72, 110]])
      block(H.alu, G.kab([[o * u0, v0, -249.6], [o * u1, v1, -249.6]], 3.4, 5, ON));
    // su kör tapaları
    for (const [u, v, R] of [[48, 174, 19], [46, 126, 14]]) { block(H.alu, G.ring([o * u, v, -249], [o * u, v, -259], R + 5, R, 28)); block(H.aluDark, G.cyl([o * u, v, -249], [o * u, v, -253], R + .3, R + .3, 24)); block(H.aluMach, G.ring([o * u, v, -252], [o * u, v, -256], R - 1.5, R - 5, 24)); }
    // cıvatalı kapakçık ve yüksek döküm yastığı
    block(H.alu, poly(rrect(o * -2 - 20, 108, o * -2 + 20, 140, 9, 3), -256, -249, { bevel: 1.5 }));
    block(H.aluMach, poly(rrect(o * -2 - 15, 112, o * -2 + 15, 136, 7, 3), -260, -255, { bevel: 1 }));
    for (const [a, b] of [[-10, 117], [6, 131], [6, 117], [-10, 131]]) block(H.aluMach, bolt([o * a, b, -260], [0, 0, -1], 5));
    block(H.alu, poly(rrect(o * 6 - 18, 172, o * 6 + 18, 196, 8, 3), -259, -249, { bevel: 2 }));
    block(H.aluMach, G.ring([o * 6, 184, -263], [o * 6, 184, -258], 8, 4, 16));
    // dış yüz: dikey kaburgalar, cıvata bosajları, boyuna yağ ve su kanalı kabartmaları
    for (const z of waist) {
      block(H.alu, poly([[o * 54, 96], [o * 77, 110], [o * 72, 188], [o * 77, 203], [o * 54, 203]], z - 4.5, z + 4.5, { bevel: 2 }));
      block(H.alu, G.cyl([o * 62, 120, z], [o * 80, 120, z], 10, 8.5, 18), G.cyl([o * 60, 190, z], [o * 79, 190, z], 8.5, 7.5, 18));
      block(H.aluMach, bolt([o * 80, 120, z], [o, 0, 0], 8));
      // V tarafı
      block(H.alu, poly([[o * -52, 96], [o * -71, 104], [o * -69, 200], [o * -52, 202]], z - 4, z + 4, { bevel: 1.8 }));
      block(H.aluMach, bolt([o * -71, 150, z], [-o, 0, 0], 7));
    }
    block(H.alu, tube([[o * 70, 138, -246], [o * 70, 138, 246]], 7.5, 3.5, { seg: 2 }), tube([[o * 66, 176, -246], [o * 66, 176, 246]], 5, 0, { seg: 2 }), tube([[o * 72, 103, -246], [o * 72, 103, 246]], 5.5, 0, { seg: 2 }));
    block(H.alu, tube([[-o * 65, 186, -246], [-o * 65, 186, 246]], 8, 4, { seg: 2 }));
    for (const z of zc) {
      // döküm kum tapaları
      block(H.alu, G.ring([o * 68, 157, z], [o * 78, 157, z], 18, 11.5, 32));
      block(H.aluMach, G.cyl([o * 69, 157, z], [o * 75.5, 157, z], 11.6, 11.6, 24));
      // çapraz kabartma kaburgalar
      for (const d of [-1, 1]) block(H.alu, tube([[o * 71, 172, z + d * 16], [o * 69, 196, z + d * 40]], 3.5, 0, { seg: 4, rad: 8 }), tube([[o * 72, 143, z + d * 14], [o * 70, 108, z + d * 40]], 3.5, 0, { seg: 4, rad: 8 }));
      block(H.alu, G.at(G.rbox(9, 42, 30, 4), -o * 68, 135, z));
      for (const d of [-9, 9]) block(H.aluMach, bolt([-o * 72.5, 135, z + d], [-o, 0, 0], 6));
    }
    // motor kulağı yatağı
    block(H.alu, poly([[o * 66, 103], [o * 91, 110], [o * 91, 156], [o * 66, 170]], -138, -74, { bevel: 4 }));
    for (const [v, z] of [[119, -126], [119, -86], [147, -126], [147, -86]]) block(H.aluMach, G.ring([o * 90, v, z], [o * 94, v, z], 9, 4, 20), bolt([o * 94, v, z], [o, 0, 0], 8));
    part(block, bank, { id: 'blok', ad: 'Motor bloğu', layer: 'govde', bilgi: 'Alüminyum alaşımlı, 90° V açılı blok. 88 mm çaplı silindirler 104 mm aralıklıdır; gömleklerin çevresinde su ceketi dolaşır.', guven: 'tahmin', patla: [0, 0, 0] });
    const liners = bag();
    // iç yüz 96 segment ve 44,08: poligon kirişi segmanlara (r 43,98) değmesin
    for (const z of zc) liners(H.liner, G.lathe([[44.08, S.LINER_BOTTOM], [47.5, S.LINER_BOTTOM], [47.5, 196], [48, 197], [48, 214.6], [44.6, 214.6], [44.08, 214]], 96, true).translate(0, 0, z));
    part(liners, bank, { id: 'gomlek', ad: 'Silindir gömlekleri', layer: 'govde', bilgi: 'İç çapı 88 mm olan gömlekler pistonların çalışma yüzeyidir; dış yüzlerini soğutma suyu yalar.', guven: 'tahmin', patla: [0, 85, 0] });
  }

  // ================= KRANK KARTERİ (üst yarı) =================
  {
    const c = bag(), D = 180 / PI;
    const w = (u, v) => [(u + v) * Math.SQRT1_2, (v - u) * Math.SQRT1_2];
    const arc = (r, a0, a1, n = 14) => Array.from({ length: n + 1 }, (_, i) => { const a = (a0 + (a1 - a0) * i / n) / D; return [r * Math.cos(a), r * Math.sin(a)]; });
    const ang = p => Math.atan2(p[1], p[0]) * D, mir = l => l.map(([x, y]) => [-x, y]);
    const e1 = w(48, 79.7), e0 = w(-48, 79.7);
    const side = [[93, 0], [136, 0], [137, 14], w(78, 95), w(47, 95), ...arc(93, ang(e1), 0, 8)];
    for (const l of [side, mir(side)]) c(H.alu, poly(l, -250, 250));
    c(H.alu, poly([w(-48, 95), w(-70, 95), ...mir([w(-70, 95), w(-48, 95)]), ...arc(93, 180 - ang(e0), ang(e0), 12)], -250, 250));
    // ana yatak perdeleri (üst)
    const notch = [w(48, 79.7), w(36, 75), w(-36, 75), w(-48, 79.7)];
    const web = [[33.8, 0], [95, 0], ...arc(95, 8, ang(notch[0]), 3), ...notch, ...arc(95, ang(notch[3]), 180 - ang(notch[3]), 10), ...mir(notch).reverse(), ...arc(95, 180 - ang(notch[0]), 172, 3), [-95, 0], [-33.8, 0], ...arc(33.8, 180, 0, 24)];
    for (let i = 0; i < 5; i++) { const z = (i - 2) * S.PITCH;
      c(H.alu, poly(web, z - 11.7, z + 11.7, { holes: [{ x: -55, y: 34, r: 13 }, { x: 55, y: 34, r: 13 }, { x: 0, y: 62, r: 11 }] }));
      c(H.aluMach, G.at(G.lathe([[33.6, -11.8], [34.2, -11.8], [34.2, 11.8], [33.6, 11.8], [30.3, 8.4], [30.3, -8.4]], 24, true, -PI / 2, PI), 0, 0, z, -PI / 2));
    }
    // V vadisi: boyuna yağ galerileri, enine kaburgalar, sensör bosajları
    c(H.alu, slab(rrect(-19, -238, 19, 238, 8), 114, 120, { bevel: 2 }));
    for (const x of [-15, 15]) c(H.alu, tube([[x, 119, -240], [x, 119, 240]], 7, 3, { seg: 2 }));
    for (let z = -224; z <= 224; z += 32) c(H.alu, poly([[-33, 114], [33, 114], [14, 127], [-14, 127]], z - 3, z + 3, { bevel: 1.2 }));
    for (const z of [-192, -64, 64, 192]) { c(H.alu, G.cyl([0, 116, z], [0, 136, z], 12, 10, 20)); c(H.aluMach, bolt([0, 136, z], [0, 1, 0], 10)); }
    part(c, root, { id: 'blok', ad: 'Motor bloğu', layer: 'govde', bilgi: 'Krank karteri beş ana yatak perdesiyle krank milini taşır. Perde pencereleri karter basıncını dengeler.', guven: 'tahmin', patla: [0, 0, 0] });
  }

  // ================= ALT YATAK TAVASI =================
  {
    const t = bag();
    const arc = (r, a0, a1, n) => Array.from({ length: n + 1 }, (_, i) => { const a = (a0 + (a1 - a0) * i / n) * PI / 180; return [r * Math.cos(a), r * Math.sin(a)]; });
    const side = [[94, 0], [136, 0], [137, -18], [119, -34], [112, -98], [127, -103], [127, -110], [36, -110], ...arc(96, -68, 0, 14)];
    const void_ = [[60, -104], [106, -104], [108, -72], [103, -45], [86, -68]]; // yağ dönüş boşluğu
    for (const k of [1, -1]) t(H.alu, poly(side.map(([x, y]) => [k * x, y]), -250, 250, { holes: [void_.map(([x, y]) => [k * x, y])] }));
    for (const [z0, z1] of [[-250, -238], [238, 250]]) t(H.alu, poly([[-118, -110], [118, -110], [120, -55], [135, 0], [54, 0], ...arc(54, 0, -180, 20).slice(1, -1), [-54, 0], [-135, 0], [-120, -55]], z0, z1, { bevel: 1.5 }));
    const cap = [[33.8, 0], [98, 0], ...arc(98, -10, -64, 7), [36, -103], [-36, -103], ...arc(98, -116, -170, 7), [-98, 0], [-33.8, 0], ...arc(33.8, -180, 0, 24).slice(1, -1)];
    for (let i = 0; i < 5; i++) { const z = (i - 2) * S.PITCH;
      t(H.alu, poly(cap, z - 11.7, z + 11.7, { bevel: 1.5, holes: [{ x: -62, y: -38, r: 14 }, { x: 62, y: -38, r: 14 }, { x: 0, y: -68, r: 13 }] }));
      t(H.aluMach, G.at(G.lathe([[33.6, -11.8], [34.2, -11.8], [34.2, 11.8], [33.6, 11.8], [30.3, 8.4], [30.3, -8.4]], 24, true, PI / 2, PI), 0, 0, z, -PI / 2));
      for (const x of [-44, 44]) t(H.alu, G.cyl([x, -8, z], [x, -58, z], 11, 10, 16)), t(H.aluMach, bolt([x, -58, z], [0, -1, 0], 10));
      for (const k of [1, -1]) {
        t(H.alu, poly([[112, -12], [139, -3], [139, -24], [124, -40], [119, -100], [108, -100]].map(([x, y]) => [k * x, y]), z - 7, z + 7, { bevel: 2.5 }));
        t(H.alu, G.cyl([k * 120, -15, z], [k * 143, -15, z], 12, 10.5, 20)); t(H.aluMach, bolt([k * 143, -15, z], [k, 0, 0], 11)); // çapraz cıvata
      }
    }
    for (const k of [1, -1]) {
      t(H.alu, tube([[k * 121, -52, -245], [k * 121, -52, 245]], 9, 4, { seg: 2 }), tube([[k * 116, -82, -245], [k * 116, -82, 245]], 4.5, 0, { seg: 2 }));
      for (let i = 0; i < 4; i++) { const z = (i - 1.5) * S.PITCH; for (const d of [-1, 1]) t(H.alu, tube([[k * 124, -18, z + d * 40], [k * 114, -95, z - d * 4]], 3.8, 0, { seg: 4, rad: 8 }));
        t(H.aluMach, G.ring([k * 112, -72, z], [k * 122, -73, z], 13, 7, 24), bolt([k * 119, -73, z], [k, 0, 0], 7)); }
      for (let z = -234; z <= 234; z += 52) { t(H.aluMach, bolt([k * 132, -1, z + 26 > 240 ? z : z], [0, 1, 0], 7)); t(H.aluMach, bolt([k * 121, -103, z], [0, 1, 0], 7)); }
    }
    part(t, root, { id: 'alt_tava', ad: 'Alt yatak tavası', layer: 'govde', bilgi: 'Krank ekseninden ayrılan yapısal alt yarı; ana yatak kepleri dikey ve çapraz cıvatalarla bağlanarak bloğu rijitleştirir.', guven: 'tahmin', patla: [0, -130, 0] });
  }

  // ================= KURU KARTER =================
  {
    const p = bag();
    const inner = rrect(-113, -236, 113, 236, 14).reverse();
    const frame = (x, z, r, y0, y1, bevel) => { const s = new THREE.Shape(rrect(-x, -z, x, z, r).map(q => new THREE.Vector2(...q))); s.holes.push(new THREE.Path(inner.map(q => new THREE.Vector2(...q)))); return G.at(G.extrude(s, y0, y1, { bevel }), 0, 0, 0, -PI / 2); };
    p(H.aluDark, frame(130, 250, 22, -117, -110, 1.5), frame(123, 246, 22, -141, -117, 0), slab(rrect(-124, -248, 124, 248, 24), -150, -141, { bevel: 3 }));
    for (const x of [-92, -62, -32, 0, 32, 62, 92]) p(H.aluDark, G.at(G.rbox(7, 8, 440 - Math.abs(x) * .6, 3), x, -152, 0));
    for (let i = 0; i < 5; i++) { const z = (i - 2) * S.PITCH; p(H.aluDark, G.at(G.rbox(236, 7, 9, 3), 0, -151.5, z)); p(H.aluDark, poly([[-113, -141], [113, -141], [113, -118], [60, -130], [0, -133], [-60, -130], [-113, -118]], z - 4, z + 4)); }
    // bölme başına emiş ağzı ve kanalı
    for (let i = 0; i < 4; i++) { const z = (i - 1.5) * S.PITCH;
      p(H.aluDark, G.ring([-22, -141, z], [-22, -133, z], 24, 17, 32)); p(H.aluDark, tube([[-40, -150, z], [-85, -150, z + 6], [-126, -137, z + 6]], 10, 6.5));
      p(H.aluMach, G.cyl([-22, -141, z], [-22, -138, z], 16, 16, 24));
      for (let j = -2; j <= 2; j++) p(H.aluDark, G.at(G.rbox(2.5, 2, 30, 1), -22 + j * 6, -137.5, z)); }
    for (let z = -225; z <= 225; z += 50) for (const k of [1, -1]) p(H.aluMach, bolt([k * 126, -117, z], [0, -1, 0], 7), G.cyl([k * 124, -117, z], [k * 124, -110, z], 6, 6, 12));
    p(H.aluMach, bolt([60, -150, 180], [0, -1, 0], 18));
    // karter contası: iki döküm arasından taşan siyah hat
    for (const k of [-1, 1]) p(H.rubber, G.at(new THREE.BoxGeometry(1.2, 1.8, 462), k * 130.2, -110, 0), G.at(new THREE.BoxGeometry(218, 1.8, 1.2), 0, -110, k * 250.2));
    part(p, root, { id: 'karter', ad: 'Kuru karter yağ tavası', layer: 'govde', bilgi: 'Sığ kuru karter: yağ burada birikmez, bölmelerden pompayla çekilir. Bu sayede motor araçta çok alçağa yerleştirilir.', guven: 'tahmin', patla: [0, -240, 0] });
  }

  // ================= ÖN KAPAK =================
  {
    const f = bag(), out = [[-124, -148], [124, -148], [136, -14], [137, 14], [120, 46], [78, 100], [68, 165], [46, 204], [-46, 204], [-68, 165], [-78, 100], [-120, 46], [-137, 14], [-136, -14]];
    f(H.alu, poly(out, -261, -250, { bevel: 2.5, holes: [{ x: 0, y: 0, r: 39 }] }));
    const rim = new THREE.Shape(out.map(q => new THREE.Vector2(...q))); rim.holes.push(new THREE.Path(out.map(([x, y]) => new THREE.Vector2(x * .9, (y - 25) * .91 + 25))));
    f(H.alu, G.extrude(rim, -266, -260, { bevel: 2 }));
    f(H.alu, G.ring([0, 0, -272], [0, 0, -258], 52, 39, 56)); f(H.rubber, G.ring([0, 0, -270], [0, 0, -262], 39, 31, 48));
    for (let i = 0; i < 10; i++) { const a = (i + .5) / 10 * PI * 2, c = Math.cos(a), s = Math.sin(a); f(H.alu, G.kab([[c * 56, s * 56, -260.6], [c * (s > .6 ? 62 : 106), s * (s > .6 ? 150 : 112), -260.6]], 3.6, 5, ON)); }
    f(H.alu, G.ring([0, 0, -266], [0, 0, -259], 92, 84, 64));
    out.forEach(([x, y]) => { const q = [x * .95, (y - 25) * .955 + 25]; f(H.alu, G.bos([...q, -260.6], [...q, -268], 9, 8.6, 3.5)); f(H.aluMach, bolt([...q, -268], [0, 0, -1], 7)); });
    // bölüm yüzeyleri, takviye kaburgaları, kör tapalar, kapakçıklar (damper/kayış düzlemi temiz)
    for (const k of [1, -1]) {
      f(H.alu, G.kab([[k * 40, -112, -260.6], [k * 122, -112, -260.6]], 3.4, 4.6, ON), G.kab([[k * 88, -6, -260.6], [k * 130, -6, -260.6]], 3.4, 4.6, ON));
      f(H.alu, G.kab([[k * 28, 92, -260.6], [k * 34, 122, -260.6], [k * 58, 160, -260.6]], 3.4, 4.6, ON), G.kab([[k * 62, 72, -260.6], [k * 108, 42, -260.6]], 3.4, 4.6, ON));
      f(H.alu, G.ring([k * 104, -46, -260], [k * 104, -46, -267], 19, 13, 28)); f(H.aluDark, G.cyl([k * 104, -46, -260], [k * 104, -46, -263], 13.3, 13.3, 20)); f(H.aluMach, G.ring([k * 104, -46, -262], [k * 104, -46, -265], 11.5, 8, 20));
      f(H.alu, poly(rrect(k * 90 - 22, -140, k * 90 + 22, -117, 8, 3), -266, -259, { bevel: 2 }));
      for (const d of [-14, 14]) f(H.aluMach, bolt([k * 90 + d, -128.5, -266], [0, 0, -1], 6));
      f(H.alu, poly(rrect(k * 66 - 14, 104, k * 66 + 14, 138, 9, 3), -265, -259, { bevel: 2 }));
      for (const y of [112, 130]) f(H.aluMach, bolt([k * 66, y, -265], [0, 0, -1], 6));
    }
    f(H.alu, poly(rrect(-22, 96, 22, 116, 7, 3), -267, -259, { bevel: 2 })); for (const x of [-14, 14]) f(H.aluMach, bolt([x, 106, -267], [0, 0, -1], 5));
    f(H.yazi, yazi('ad', 76, [0, -127, -261.05], ON), yazi('saat', 25, [-62, -118, -261.05], ON), yazi('alasim', 44, [62, -98, -261.05], ON), yazi('no', 40, [-62, -98, -261.05], ON));
    out.forEach(([x, y], i) => { const a = i * 1.7, q = [x * .95 + Math.cos(a) * 7.2, (y - 25) * .955 + 25 + Math.sin(a) * 7.2]; f(H.etiket, G.yasla(G.yama(3.4, 1.5, i % 5 === 2 ? ETIKET.boya : ETIKET.boyaY, ETIKET.W, ETIKET.H), [...q, -268.6], ON, [Math.sin(a), Math.cos(a), 0])); });
    f(H.rubber, G.extrude(out.map(([x, y]) => [x + Math.sign(x) * .7, y + (y > 0 ? .7 : -.7)]), -250.4, -249));
    part(f, root, { id: 'on_kapak', ad: 'Ön kapak', layer: 'govde', bilgi: 'Krank ön keçesini taşıyan ve aksesuarlara bağlantı yüzeyi veren döküm kapak. Zamanlama zinciri bu motorda arkadadır.', guven: 'tahmin', patla: [0, 0, -150] });
  }

  // ================= AKSESUAR KAYIŞI, SU POMPASI, TERMOSTAT =================
  const PUL = [[0, 0, 76.5], [0, 170, 38], [-156, -82, 30], [112, 52, 23]];
  const hull = pts => { pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), h = l => l.reduce((r, p) => { while (r.length > 1 && cr(r[r.length - 2], r[r.length - 1], p) <= 0) r.pop(); r.push(p); return r; }, []).slice(0, -1); return h(pts).concat(h(pts.slice().reverse())); };
  const around = d => hull(PUL.flatMap(([x, y, r]) => Array.from({ length: 72 }, (_, i) => [x + (r + d) * Math.cos(i / 36 * PI), y + (r + d) * Math.sin(i / 36 * PI)])));
  const pulley = (b, x, y, r, z) => { b(H.aluMach, G.at(G.lathe([[r - 9, -11], [r + 2.5, -11], [r + 2.5, -8], [r - .5, -7], [r - .5, 7], [r + 2.5, 8], [r + 2.5, 11], [r - 9, 11]], 48, true), x, y, z, PI / 2), G.ring([x, y, z - 6], [x, y, z + 6], 11, 4, 24));
    for (let i = 0; i < 5; i++) { const a = i / 5 * PI * 2; b(H.aluMach, G.cyl([x + 9 * Math.cos(a), y + 9 * Math.sin(a), z], [x + (r - 8) * Math.cos(a), y + (r - 8) * Math.sin(a), z], 3.6, 3, 10)); }
    b(H.aluDark, G.cyl([x, y, z - 10], [x, y, z + 6], 5, 5, 16)); b(H.aluMach, bolt([x, y, z - 10], [0, 0, -1], 7)); };
  {
    const d = bag();
    const belt = new THREE.Shape(around(4).map(q => new THREE.Vector2(...q))); belt.holes.push(new THREE.Path(around(.3).map(q => new THREE.Vector2(...q))));
    d(H.rubber, G.extrude(belt, -301, -287));
    pulley(d, 112, 52, 23, -294);
    d(H.alu, G.cyl([112, 52, -283], [112, 52, -260], 15, 19, 24), tube([[112, 52, -270], [96, 30, -264]], 9, 0, { seg: 4 }));
    part(d, root, { id: 'kayis', ad: 'Aksesuar kayışı ve gergi', layer: 'yag', bilgi: 'Krank damperinden su pompasına ve yağ pompası paketine hareket aktaran kayış düzeni.', guven: 'tahmin', patla: [0, 0, -260] });
  }
  {
    const w = bag(), cy = 170, z = -267;
    w(H.alu, G.ring([0, cy, -262], [0, cy, -250], 52, 14, 48));
    const sp = []; for (let i = 0; i <= 24; i++) { const t = i / 24, a = -PI * .15 + t * PI * 1.75, r = 30 + 14 * t; sp.push([r * Math.cos(a), cy + r * Math.sin(a), z]); }
    w(H.alu, G.pipe(sp, t => 8 + 10 * t, t => 4.5 + 9 * t, { seg: 64, rad: 20 }));
    w(H.alu, G.ring([0, cy, -279], [0, cy, -258], 27, 8, 40), G.ring([0, cy, -285], [0, cy, -279], 17, 6, 32));
    for (let i = 0; i < 8; i++) { const a = i / 8 * PI * 2; w(H.aluMach, bolt([47 * Math.cos(a), cy + 47 * Math.sin(a), -262], [0, 0, -1], 6)); }
    pulley(w, 0, cy, 38, -294);
    for (const k of [1, -1]) { w(H.alu, tube([[k * 26, cy - 24, z], [k * 62, cy - 34, z - 2], [k * 92, 142, -262], [k * 96, 136, -248]], 15, 10.5)); w(H.aluMach, G.ring([k * 96, 136, -257], [k * 96, 136, -249], 22, 12, 28)); for (const e of [-18, 18]) w(H.aluMach, bolt([k * 96 + e, 136, -257], [0, 0, -1], 6)); }
    part(w, root, { id: 'su_pompasi', ad: 'Su pompası', layer: 'yag', bilgi: 'Salyangoz gövdeli santrifüj pompa soğutma suyunu iki silindir sırasının su ceketine basar.', guven: 'tahmin', patla: [0, 110, -250] });
    const t = bag();
    t(H.alu, G.at(G.lathe([[13, 0], [27, 0], [30, 6], [30, 28], [22, 40], [16, 42], [16, 56], [12, 56], [12, 38], [23, 26], [23, 6]], 36, true), 64, 204, -252, -PI / 2));
    t(H.aluMach, G.ring([64, 204, -282], [64, 204, -275], 33, 22, 36));
    for (let i = 0; i < 3; i++) { const a = i * 2.094 + .5; t(H.aluMach, bolt([64 + 30 * Math.cos(a), 204 + 30 * Math.sin(a), -282], [0, 0, -1], 6)); }
    hose(t, [[64, 204, -304], [68, 206, -332], [110, 214, -346], [170, 190, -330], [215, 120, -300]], 16);
    t(H.alu, G.ring([64, 204, -310], [64, 204, -292], 16, 12, 24), tube([[50, 196, -268], [26, 196, -267], [16, 188, -267]], 11, 7.5));
    hose(t, [[-34, 160, -268], [-78, 180, -292], [-130, 170, -320], [-200, 110, -305]], 16);
    t(H.alu, tube([[-22, 166, -268], [-38, 160, -268]], 20, 15));
    for (const [p, d] of [[[215, 120, -300], [.5, -.78, .35]], [[-200, 110, -305], [-.72, -.66, .2]]]) t(H.tapa, G.yon(G.lathe([[0, -14], [12, -14], [12.6, -2], [18.5, -1.5], [19, 2], [18, 3.4], [6, 3.4], [5, 7.5], [0, 7.5]], 24), p, d));
    part(t, root, { id: 'termostat', ad: 'Termostat gövdesi', layer: 'yag', bilgi: 'Motor soğukken suyu kısa devrede dolaştırır, ısınınca radyatörlere yönlendirir.', guven: 'tahmin', patla: [80, 180, -250] });
  }

  // ================= YAĞ POMPASI PAKETİ =================
  {
    const p = bag(), x = -156, y = -82;
    p(H.alu, G.ring([x, y, -262], [x, y, -250], 35, 8, 40));
    let z = -250;
    for (let i = 0; i < 5; i++) { const L = i ? 33 : 38;
      p(H.alu, G.ring([x, y, z + 3], [x, y, z + L - 3], 29, 19, 40), G.ring([x, y, z], [x, y, z + 3], 34, 8, 40), G.ring([x, y, z + L - 3], [x, y, z + L], 34, 8, 40));
      p(H.aluDark, G.at(G.extrude(G.gearShape(18.5, 9, 6, 6), z + 6, z + L - 6), x, y, 0));
      p(H.alu, G.at(G.rbox(20, 24, L - 8, 5), x - 25, y + 3, z + L / 2), G.at(G.rbox(36, 16, 14, 5), x + 34, y + 2, z + L / 2));
      for (const a of [.7, 2.4, 4, 5.5]) p(H.aluMach, bolt([x + 33 * Math.cos(a), y + 33 * Math.sin(a), z], [0, 0, -1], 4.5));
      if (i) hose(p, [[x, y - 26, z + L / 2], [x + 2, y - 50, z + L / 2], [-138, -137, z + L / 2], [-118, -137, z + L / 2]], 10);
      z += L; }
    p(H.aluMach, G.cyl([x, y, z], [x, y, z + 12], 20, 14, 24), G.cyl([x, y, -285], [x, y, -255], 7, 7, 16));
    pulley(p, x, y, 30, -294);
    for (const zz of [-200, -110]) p(H.alu, tube([[x + 24, y + 14, zz], [-115, -52, zz]], 10, 0, { seg: 4 }));
    part(p, root, { id: 'yag_pompasi', ad: 'Yağ pompası paketi', layer: 'yag', bilgi: 'Tek mil üzerinde çok kademeli kuru karter pompası: emiş kademeleri karter bölmelerini boşaltır, basınç kademesi yağlamayı besler.', guven: 'tahmin', patla: [-190, -60, -60] });
    const l = bag();
    hose(l, [[x, y, z + 6], [-172, -95, -40], [-178, -110, 100], [-178, -110, 200], [-178, -100, 250], [-203, -66, 292], [-215, -20, 336], [-212, 18, 382], [-198, 62, 418], [-162, 130, 437], [-114, 198, 437], [-78, 226, 430]], 14);
    hose(l, [[x - 28, y + 3, -226], [-198, -62, -205], [-200, -60, -140], [-194, -58, -70], [-170, -50, -10], [-146, -50, 15], [-121, -52, 30]], 11);
    l(H.alu, G.ring([-134, -52, 30], [-114, -52, 30], 18, 8, 24), G.ring([-90, 217, 432], [-76, 227, 430], 19, 13, 28));
    for (const [zz, yy] of [[20, -104], [186, -110]]) l(H.aluMach, G.ring([-178, yy, zz - 6], [-178, yy, zz + 6], 21, 13.5, 24), tube([[-160, yy, zz], [-118, yy + 2, zz]], 4, 0, { seg: 2, rad: 8 }));
    part(l, root, { id: 'yag_hat', ad: 'Yağ hatları', layer: 'yag', bilgi: 'Pompadan tanka dönüş ve basınçlı yağ besleme hatları.', guven: 'tahmin', patla: [-230, -30, 60] });
  }

  // ================= FİLTRE VE EŞANJÖR =================
  {
    const f = bag(), x = 164, z = -170;
    f(H.alu, slab(rrect(x - 40, z - 45, x + 36, z + 45, 30, 12), -34, -8, { bevel: 5 }), G.at(G.rbox(30, 22, 60, 6), 122, -22, z));
    f(H.black, G.at(G.lathe([[0, 0], [24, 0], [33, 7], [35, 14], [35, 82], [38, 84], [38, 96], [33, 96], [32, 84], [32, 14], [22, 4], [0, 4]], 48, true), x, -128, z));
    for (let i = 0; i < 4; i++) f(H.black, G.ring([x, -108 + i * 16, z], [x, -102 + i * 16, z], 36.5, 34, 48));
    f(H.black, G.at(G.extrude(G.gearShape(19, 12, 3), 0, 9), x, -128, z, PI / 2));
    for (const [a, b] of [[-28, -30], [-28, 30], [26, -30], [26, 30]]) f(H.aluMach, bolt([x + a, -8, z + b], [0, 1, 0], 7));
    f(H.etiket, G.yasla(G.sar(54, 27, ETIKET.barkod, ETIKET.W, ETIKET.H, 36.8), [x + 36.8 * .5, -82, z - 36.8 * .866], [.5, 0, -.866]));
    part(f, root, { id: 'yag_filtresi', ad: 'Yağ filtresi', layer: 'yag', bilgi: 'Basınç hattındaki yağı yataklara ve eksantriklere gitmeden önce süzer.', guven: 'tahmin', patla: [200, -40, -40] });
    const e = bag();
    for (let i = 0; i < 12; i++) e(H.aluMach, slab(rrect(130, -74, 184, 56, 12), -90 + i * 6, -87 + i * 6));
    e(H.aluDark, slab(rrect(133, -70, 181, 52, 10), -90, -22, { bevel: 0 }));
    e(H.alu, slab(rrect(128, -78, 187, 60, 14), -23, -13, { bevel: 3 }), slab(rrect(128, -78, 187, 60, 14), -100, -90, { bevel: 3 }), G.at(G.rbox(24, 40, 100, 5), 122, -54, -9));
    for (const zz of [-62, 44]) for (const xx of [138, 176]) e(H.aluMach, bolt([xx, -13, zz], [0, 1, 0], 6));
    for (const zz of [-48, 30]) e(H.alu, G.ring([160, -13, zz], [160, 6, zz], 14, 9, 24));
    hose(e, [[158, -52, -74], [158, -51, -94], [158, -30, -108], [158, -21, -130]], 11); e(H.aluMach, bolt([160, 5, -48], [0, 1, 0], 13));
    hose(e, [[160, 4, 30], [164, 18, 48], [166, -8, 78], [158, -54, 112], [154, -60, 170], [168, -34, 250], [180, -6, 300], [176, 45, 338], [140, 140, 385], [70, 195, 420]], 12);
    part(e, root, { id: 'esanjor', ad: 'Yağ-su eşanjörü', layer: 'yag', bilgi: 'Plakalı ısı değiştirici: yağın ısısını soğutma suyuna aktarır.', guven: 'tahmin', patla: [240, 0, 0] });
  }

  // ================= YAĞ TANKI =================
  {
    const t = bag();
    const sec = [[336, 0, 214, 56, 40, 3], [348, 0, 214, 68, 48, 3.4], [380, 0, 214, 73, 49, 3.6], [430, 0, 213, 73, 48, 3.6], [490, 0, 214, 78, 49, 3.6], [538, 0, 216, 77, 47, 3.4], [555, 0, 220, 64, 38, 3]];
    t(H.blackCrackle, loft(sec, 4));
    for (const i of [0, sec.length - 1]) { const [z, cx, cy, rx, ry] = sec[i]; t(H.blackCrackle, loft([[z - 2, cx, cy, rx - 2, ry - 2, sec[i][5]], [z + 2, cx, cy, rx - 2, ry - 2, sec[i][5]]], Math.min(rx, ry) - 3)); }
    for (const z of [372, 500]) t(H.black, loft([[z - 5, 0, 214, z > 450 ? 81 : 75.5, z > 450 ? 52 : 52, 3.6], [z + 5, 0, 214, z > 450 ? 81 : 75.5, 52, 3.6]], 5));
    for (const k of [1, -1]) { t(H.black, G.at(G.rbox(30, 14, 34, 6), k * 80, 182, 500)); t(H.aluMach, bolt([k * 86, 189, 500], [0, 1, 0], 9)); t(H.black, tube([[k * 74, 176, 500], [k * 56, 120, 480]], 8, 0, { seg: 3 })); }
    // soldaki siyah hortum ve dirsekler (foto)
    t(H.alu, G.ring([-86, 236, 390], [-68, 232, 390], 19, 11, 24));
    hose(t, [[-82, 235, 390], [-112, 238, 386], [-140, 222, 372], [-164, 178, 362], [-174, 125, 354], [-172, 85, 345]], 11);
    t(H.aluMach, G.ring([-172, 97, 347], [-172, 73, 343], 19, 12, 20));
    t(H.alu, G.ring([72, 244, 520], [92, 246, 520], 14, 9, 20));
    hose(t, [[88, 246, 520], [112, 248, 512], [118, 240, 470], [112, 232, 405], [92, 232, 366], [58, 224, 354]], 10);
    t(H.aluMach, G.ring([66, 226, 355], [52, 222, 352], 15, 8, 20));
    part(t, root, { id: 'yag_tanki', ad: 'Kuru karter yağ tankı', layer: 'yag', bilgi: 'Motordan çekilen yağ burada havasından ayrılıp depolanır; V’nin arkasında, ortada durur.', guven: 'foto', patla: [0, 190, 170] });

    // ---- karbon kapak: kendi kesitlerimizden kapalı loft ----
    const NA = 64, NZ = 92, TH = 4.5, CZ = 440, CR = 50;
    const W = [[250, 21], [285, 28], [330, 46], [390, 66], [440, 75], [480, 79], [535, 83], [572, 79]];
    const T = [[250, 383], [300, 352], [345, 327], [390, 324], [500, 327], [540, 320], [572, 298]];
    const Bt = [[250, 360], [300, 312], [345, 250], [420, 236], [540, 232], [572, 244]];
    const zEnd = x => 572 - 24 * smooth((34 - Math.abs(x)) / 14);
    const surf = (i, j, inner) => {
      let a = j / NA * 2 - 1; a = Math.sign(a) * (1 - (1 - Math.abs(a)) ** 1.8);
      const z1 = zEnd(a * 80), z = 250 + (z1 - 250) * i / NZ, w = lerp(W, z) - (inner ? TH : 0), top = lerp(T, z) - (inner ? TH : 0), bot = lerp(Bt, z), x = a * w;
      const q = Math.abs(a), prof = Math.max(0, 1 - q ** 5) ** .34;
      let y = bot + (top - bot) * prof;
      // omuz olukları ve orta sırt (ön boyun)
      y -= 3.5 * Math.exp(-(((q - .62) / .1) ** 2)) * smooth((z - 300) / 60) * smooth((560 - z) / 30);
      y += 4 * Math.exp(-((a / .34) ** 2)) * smooth((372 - z) / 40);
      // dolum kapağı çukuru ve çevresindeki dudak
      const r = Math.hypot(x, z - CZ), floor = 300 - (inner ? TH : 0);
      y += 3.5 * Math.exp(-(((r - CR - 3) / 6) ** 2));
      const k = smooth((r - CR + 10) / 11); y = Math.min(y, floor + (y - floor) * k);
      return [x, Math.max(y, bot + (inner ? 0 : 0)), z];
    };
    const P = [], I = [], id = (s, i, j) => (s * (NZ + 1) + i) * (NA + 1) + j;
    for (const s of [0, 1]) for (let i = 0; i <= NZ; i++) for (let j = 0; j <= NA; j++) P.push(...surf(i, j, s));
    const quad = (a, b, c, d, f) => f ? I.push(a, c, b, a, d, c) : I.push(a, b, c, a, c, d);
    for (let i = 0; i < NZ; i++) for (let j = 0; j < NA; j++) for (const s of [0, 1]) quad(id(s, i, j), id(s, i, j + 1), id(s, i + 1, j + 1), id(s, i + 1, j), s);
    for (let i = 0; i < NZ; i++) for (const [j, f] of [[0, 0], [NA, 1]]) quad(id(0, i, j), id(0, i + 1, j), id(1, i + 1, j), id(1, i, j), f);
    for (let j = 0; j < NA; j++) for (const [i, f] of [[0, 1], [NZ, 0]]) quad(id(0, i, j), id(0, i, j + 1), id(1, i, j + 1), id(1, i, j), f);
    const c = bag(); c(H.carbon, solid(P, I, .9));
    // kenar fitili
    for (const j of [0, NA]) c(H.black, tube(Array.from({ length: 16 }, (_, i) => { const q = surf(Math.round(i / 15 * NZ), j, 0); return [q[0] * 1.005, q[1], q[2]]; }), 3.2, 0, { seg: 60, rad: 8 }));
    // çukur bileziği: yüzeyi izleyen işlenmiş çerçeve ve dik iç duvar
    { const yuz = (x, z) => { const w = lerp(W, z), q = Math.abs(x / w), bot = lerp(Bt, z); let y = bot + (lerp(T, z) - bot) * Math.max(0, 1 - q ** 5) ** .34; y -= 3.5 * Math.exp(-(((q - .62) / .1) ** 2)) * smooth((z - 300) / 60) * smooth((560 - z) / 30); return y + 3.5; };
      const hp = Array.from({ length: 40 }, (_, i) => { const a = i / 40 * PI * 2, r = 50.5; return [r * Math.cos(a), yuz(r * Math.cos(a), CZ + r * Math.sin(a)) - 1.2, CZ + r * Math.sin(a)]; });
      const cv = new THREE.CatmullRomCurve3(hp.map(q => V3(...q)), true); c(H.aluMach, G.pipe(cv, 3.1, 0, { seg: 72, rad: 8, closed: true }));
      const P = [], I = [], n = 72; for (let i = 0; i <= n; i++) { const t = (i % n) / n, q = cv.getPointAt(t), k = 47.6 / 50.5; P.push(q.x * k, q.y, CZ + (q.z - CZ) * k, q.x * k, 299, CZ + (q.z - CZ) * k); if (i) { const b = (i - 1) * 2; I.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); const N = g.attributes.normal; if (N.getX(0) * P[0] > 0) { for (let i = 0; i < I.length; i += 3) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; } g.setIndex(I); g.computeVertexNormals(); } c(H.black, g); }
    // çukur iç halkası, boyun ve tırtıklı dolum kapağı
    c(H.black, G.at(G.lathe([[27, 295], [45, 297], [46, 303], [40, 304], [34, 312], [29, 323], [24, 323], [24, 300]], 56, true), 0, 0, CZ));
    const lobed = (R, amp) => Array.from({ length: 144 }, (_, i) => { const a = i / 144 * PI * 2, r = R - amp * Math.max(0, Math.cos(a * 12)) ** 3; return [r * Math.cos(a), r * Math.sin(a)]; });
    c(H.aluMach, slab(lobed(38, 4).map(([x, z]) => [x, z + CZ]), 322, 341, { bevel: 2.5 }));
    c(H.aluMach, G.at(G.lathe([[0, 340], [33, 340], [33, 341.5], [30, 344], [0, 344]], 64, true), 0, 0, CZ));
    c(H.black, G.at(G.text('FERRARI', 7, .9), 0, 344, CZ, -PI / 2));
    // ön plaka (logosuz)
    const slope = Math.atan2(lerp(T, 333) - lerp(T, 367), 34), py = (lerp(T, 333) + lerp(T, 367)) / 2 + 4;
    c(H.aluDark, G.at(G.rbox(40, 5, 50, 2), 0, py, 350, slope)); c(H.black, G.at(G.rbox(34, 3, 43, 1), 0, py + 2.2, 350, slope));
    c(H.aluMach, G.at(G.text('SF90', 7.5, .8), 0, py + 4.3 - 0, 346, -PI / 2 + slope), G.at(new THREE.BoxGeometry(26, .8, 1.6), 0, py + 1.9, 361, slope));
    for (const [x, z] of [[-58, 535], [58, 535]]) { const y = 232; c(H.aluMach, bolt([x * 1.45, y + 14, z], [Math.sign(x), 0, 0], 7)); }
    part(c, root, { id: 'tank_kapagi', ad: 'Karbon tank kapağı ve dolum kapağı', layer: 'yag', bilgi: 'Parlak karbon fiber kapak yağ tankını örter; ortasındaki çukurda tırtıklı alüminyum yağ dolum kapağı vardır.', guven: 'foto', patla: [0, 330, 230] });
  }

  // ================= ŞANZIMAN =================
  {
    const t = bag();
    const sec = [[390, 0, 14, 152, 131, 2.2], [445, 0, 4, 150, 141, 2.3], [500, 0, -10, 140, 140, 2.4], [560, 0, -22, 142, 140, 2.8], [690, 0, -22, 140, 138, 2.8], [740, 0, -12, 118, 118, 2.6], [860, 0, -8, 102, 106, 2.5], [930, 0, -6, 84, 88, 2.3]];
    const at = z => { let i = 1; while (i < sec.length - 1 && sec[i][0] < z) i++; const a = sec[i - 1], b = sec[i], k = clamp((z - a[0]) / (b[0] - a[0]), 0, 1); return a.map((v, j) => v + (b[j] - v) * k); };
    const onSkin = (z, ang, d = 0) => { const [, cx, cy, rx, ry, p] = at(z), c = Math.cos(ang), s = Math.sin(ang); return [cx + Math.sign(c) * Math.abs(c) ** (2 / p) * (rx + d), cy + Math.sign(s) * Math.abs(s) ** (2 / p) * (ry + d), z]; };
    t(H.alu, loft(sec, 7, 72));
    t(H.alu, loft([[928, 0, -6, 85, 89, 2.3], [948, 0, -6, 76, 80, 2.3], [960, 0, -6, 50, 52, 2]], 8, 56), G.ring([0, -6, 952], [0, -6, 960], 52, 0, 40));
    // ön flanş: elektrik motorunun hattı ve ondan geçen yedi uzun saplamanın somunları (0006, 0194)
    { const yay = (r, y0) => { const a = Math.asin(y0 / r), n = 60; return Array.from({ length: n + 1 }, (_, i) => { const q = a + (PI - 2 * a) * i / n; return [r * Math.cos(q), r * Math.sin(q)]; }); }, sap = [[-48, 165], [-110, 134], [53, 167], [113, 134], [-117, -98], [168, -14], [117, -93]];
      t(H.alu, G.extrude(yay(179, -114), 390.2, 403, { bevel: 1.2, holes: [yay(140, -104)] })); for (const [x, y] of sap) { t(H.alu, G.cyl([x, y, 402], [x, y, 414], 11.5, 10.5, 18)); t(H.aluMach, bolt([x, y, 414], [0, 0, 1], 9.6)); } }
    for (const [z, th] of [[462, 6], [560, 7], [690, 7], [745, 10], [852, 6], [926, 8]]) { const [, cx, cy, rx, ry, p] = at(z); t(H.alu, loft([[z - th / 2, cx, cy, rx + 5, ry + 5, p], [z + th / 2, cx, cy, rx + 5, ry + 5, p]], 8, 72)); }
    for (const a of [-2.85, -2.25, -1.57, -.9, -.3, .35, 2.8, 1.15, 1.99]) t(H.alu, tube([430, 500, 560, 625, 690, 745, 800, 860, 924].map(z => onSkin(z, a, 1)), 5, 0, { seg: 60, rad: 8 }));
    // diferansiyel kabarığı ve aks çıkışları
    t(H.alu, G.at(G.lathe([[52, -168], [80, -168], [84, -150], [108, -128], [112, -105], [105, -105], [101, -124], [76, -144], [52, -150]], 56, true), 0, -40, 625, 0, 0, -PI / 2));
    t(H.alu, G.at(G.lathe([[52, 168], [80, 168], [84, 150], [108, 128], [112, 105], [105, 105], [101, 124], [76, 144], [52, 150]], 56, true), 0, -40, 625, 0, 0, -PI / 2));
    for (const k of [1, -1]) {
      t(H.aluMach, G.ring([k * 166, -40, 625], [k * 184, -40, 625], 62, 30, 48), G.ring([k * 184, -40, 625], [k * 214, -40, 625], 38, 24, 36));
      t(H.iron, G.ring([k * 206, -40, 625], [k * 220, -40, 625], 46, 12, 36));
      for (let i = 0; i < 8; i++) { const a = i / 8 * PI * 2; t(H.aluMach, bolt([k * 184, -40 + 52 * Math.cos(a), 625 + 52 * Math.sin(a)], [k, 0, 0], 8)); t(H.alu, tube([[k * 168, -40 + 70 * Math.cos(a + .39), 625 + 70 * Math.sin(a + .39)], [k * 132, -40 + 100 * Math.cos(a + .39), 625 + 100 * Math.sin(a + .39)]], 5, 0, { seg: 2, rad: 8 })); }
    }
    // hidrolik blok ve üst kapak
    t(H.aluDark, G.at(G.rbox(40, 90, 150, 10), -132, 30, 760), G.at(G.rbox(86, 16, 190, 6), 0, 108, 650));
    for (const [x, z] of [[-34, 565], [34, 565], [-34, 735], [34, 735]]) t(H.aluMach, bolt([x, 116, z], [0, 1, 0], 8));
    for (let i = 0; i < 4; i++) t(H.black, G.cyl([-150, 45, 710 + i * 32], [-172, 45, 710 + i * 32], 11, 11, 16));
    for (const [x, y] of [[-152, 4], [-152, 56]]) for (const z of [695, 825]) t(H.aluMach, bolt([x, y, z], [-1, 0, 0], 7));
    part(t, root, { id: 'sanziman', ad: '8 ileri çift kavramalı şanzıman', layer: 'sanziman', bilgi: '8 ileri DCT, MGU-K’nın arkasına flanşlanır ve diferansiyeli aynı gövdede taşır. Geri hareket elektrik motorlarıyla sağlanır.', guven: 'tahmin', patla: [0, 0, 320] });
  }

  sehpa(ctx, root);
  return { root, update() {} };
}
