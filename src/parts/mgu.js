// Elektrik motoru (MGU-K): YASA tipi eksenel akılı, motor ile şanzıman arasında. Kaynak: çizim 0194; kapalı iç düzen tahmin.
// Eksen boyunca: gövde 318..390, ön rulman 322, rotor 328..340, stator 342..364, rotor 366..378, arka rulman 383, arka kapağın halkası 399,6.
import GOVDE from './veri/mgu-govde.js';
import KAPAK from './veri/mgu-kapak.js';
import { dokum, torna, kama, vida } from './torna.js';
export function build({ THREE, S, K, G, M, reg, mesh }) {
  const root = new THREE.Group();
  const PI = Math.PI, TAU = PI * 2, D = PI / 180;
  const zl = (pts, seg = 72) => G.at(G.lathe(pts, seg, true), 0, 0, 0, PI / 2);
  const pol = (r, a) => [r * Math.cos(a), r * Math.sin(a)];
  const sector = (r0, r1, a0, a1, z0, z1, bevel = 0, n = 8) => G.extrude([...[...Array(n + 1)].map((_, i) => pol(r1, a0 + (a1 - a0) * i / n)), ...[...Array(n + 1)].map((_, i) => pol(r0, a1 - (a1 - a0) * i / n))], z0, z1, { bevel });
  const circle = (r, n = 96) => [...Array(n)].map((_, i) => pol(r, i / n * TAU));
  const add = (meshes, meta) => { const g = new THREE.Group(); meshes.forEach(m => g.add(m)); root.add(reg(g, { layer: 'hibrit', ...meta })); return g; };
  const around = (n, off = 0) => [...Array(n)].map((_, i) => off + i / n * TAU);

  const H = M.h, IC = -17;                                                         // IC: rotor ve stator kesitleri eski düzende yazılı, topluca öne kayar
  const yer = (g, o, x, y, z) => g.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(...x), new THREE.Vector3(...y), new THREE.Vector3(...z)).setPosition(...o));   // yerel eksenler -> dünya
  const cok = (r, n, x = 0, y = 0) => Array.from({ length: n }, (_, i) => [x + r * Math.cos(i / n * TAU), y + r * Math.sin(i / n * TAU)]);
  // dış bükey kabuk: daireleri saran flanş hattı
  const sar = (L, n = 14) => { const p = L.flatMap(([x, y, r]) => cok(r, n, x, y)).sort((a, b) => a[0] - b[0] || a[1] - b[1]), y = q => { const h = []; for (const k of q) { while (h.length > 1 && (h.at(-1)[0] - h.at(-2)[0]) * (k[1] - h.at(-2)[1]) - (h.at(-1)[1] - h.at(-2)[1]) * (k[0] - h.at(-2)[0]) <= 1e-6) h.pop(); h.push(k); } h.pop(); return h; }; return [...y(p), ...y(p.reverse())]; };

  // rotor ve stator gövdenin düz altına (krankın 112 mm altı) sığsın: 50 mm'den sonrası içeri çekilir, göbek ölçüleri değişmez
  const cek = m => { const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), q = Math.hypot(x, y); if (q > 50) { const k = (50 + (q - 50) * .72) / q; p.setXY(i, x * k, y * k); } } return m; };

  // ---------------- gövde (tools/mgu-govde.mjs) ----------------
  {
    const [ham, frz] = dokum(GOVDE, (x, y, z) => z > 389.3 || GOVDE.kulak.some(k => Math.abs(z - 390 - k[2]) < .6 && Math.hypot(x - k[0], y - k[1]) < 11)), isl = [frz], cel = [], sac = [];
    // arka kapağa tutan üç vida (0194/4, M8 x 50)
    for (const [x, y, q] of GOVDE.kulak) cel.push(vida(8, x).translate(x, y, 390 + q), torna(x, y, [[4, 306], [4, 390 + q]], 10));
    for (const [x, y, q, h] of GOVDE.delik) isl.push(torna(x, y, [[q + 1.1, 389.8], [q + 1.1, 390.08], [q + .3, 390.08], [q - .3, 389.6], [q - .3, 390 - h]], q > 10 ? 28 : 16));
    // iki yağ ağzının flanşı: ortada geçit, iki vida, bir merkezleme pimi
    for (const { c, v, p } of GOVDE.agiz) { const o = [c[0], 181, c[1]], y = ([x, z]) => [x - c[0], c[1] - z];
      isl.push(yer(G.extrude(sar([[0, 0, 14.5], ...v.map(q => [...y(q), 6.6]), [...y(p), 5.4]]), 0, 7.6, { bevel: .5, holes: [cok(8.8, 22), cok(2.4, 8, ...y(p))] }), o, [1, 0, 0], [0, 0, -1], [0, 1, 0]), yer(torna(0, 0, [[8.7, 7], [8.7, -20], [0, -20]], 20), o, [1, 0, 0], [0, 0, -1], [0, 1, 0]));
      for (const [x, z] of v) cel.push(yer(vida(5, x), [x, 188.6, z], [1, 0, 0], [0, 0, -1], [0, 1, 0])); }
    // sinyal kablosu: rakor, hortumlu kablo ve fiş (0194/6)
    const s0 = [94, 169.5, 349], sg = [[94, 188, 349], [94.4, 203, 348], [101, 215, 341], [118, 217, 330], [137, 210, 324], [150, 206, 323], [158, 215, 325], [159.5, 230, 326]];
    isl.push(yer(torna(0, 0, [[13, 0], [13, 1.6], [10.6, 1.6]], 22), s0, [1, 0, 0], [0, 0, -1], [0, 1, 0]), G.cyl([94, 171, 349], [94, 177.5, 349], 11.6, 11.6, 6), G.cyl([94, 179, 349], [94, 186, 349], 11, 11, 6), G.cyl([94, 177, 349], [94, 179.5, 349], 9.4, 9.4, 18), G.cyl([94, 186, 349], [94, 190, 349], 9.2, 7.8, 18));
    const kb = [G.pipe(sg, 6.2, 0, { seg: 40, rad: 10 }), G.ring([159.4, 226, 326], [159.6, 232, 326], 8.2, 5, 16)], fis = [G.at(G.rbox(17, 20, 22, 3), 159.6, 242, 326), G.at(G.rbox(21, 11, 26, 2.5), 159.6, 256, 326), G.at(G.rbox(8, 16, 5, 1.2), 159.6, 247, 338.5)];
    for (const [i, j] of [[2, 3], [4, 5]]) { const a = new THREE.Vector3(...sg[i]).lerp(new THREE.Vector3(...sg[j]), .5), b = a.clone().lerp(new THREE.Vector3(...sg[j]), .6); kb.push(G.ring(a, b, 7.4, 5.8, 16)); }
    add([mesh(G.boxUV(ham), H.alu), mesh(G.boxUV(G.merge(isl)), H.aluMach), mesh(G.merge(cel), H.celik), mesh(G.merge(kb), H.rubber), mesh(G.merge(fis), M.plastic)], { id: 'mgugovde', ad: 'Elektrik motoru gövdesi', guven: 'cizim', patla: [0, -430, 560],
      bilgi: 'YASA eksenel akılı elektrik motorunun döküm gövdesi: 72 mm kalınlığında, motorla şanzımanın arasına girer. Üstteki iki ağızdan soğutma yağı girip çıkar. 150 kW, 266 Nm, 10,7 kg.' });
  }
  // ---------------- ön kapak (çizimde görünmüyor: tahmin) ----------------
  add([mesh(G.merge([torna(0, 0, [[44.2, 326.4], [44.2, 319.6], [31, 319.6], [31, 318.4], [111.8, 318.4], [111.8, 325.6], [60, 325.6], [52, 326.4], [44.2, 326.4]].reverse(), 64)]), H.aluMach)], { id: 'mgukapako', ad: 'Elektrik motoru ön kapağı', guven: 'tahmin', patla: [0, 0, 450], bilgi: 'Volana bakan yüz; ön rulmanı taşır.' });
  // ---------------- arka kapak ----------------
  {
    const [ham, frz] = dokum(KAPAK, (x, y, z) => z > 399.2), Q = q => 390 + q;
    const disk = torna(0, 0, [[101.3, Q(-6)], [101.3, Q(4)], [64, Q(3.5)], [62.7, Q(3.4)], [61.9, Q(2.8)], [60.6, Q(2.7)], [48, Q(3.1)], [44, Q(4)], [41, Q(5.8)], [39, Q(6.7)], [34.5, Q(6.9)], [32.8, Q(6.2)], [31.6, Q(3.6)], [28.6, Q(3.2)], [27.6, Q(2.2)], [27.6, Q(-2.6)], [44.1, Q(-2.6)], [44.1, Q(-11)], [48.5, Q(-11)], [52, Q(-8)], [60, Q(-5)], [101.3, Q(-6)]], 96);
    const cel = KAPAK.vida.map(([x, y]) => vida(6, x + y).translate(x, y, Q(-4))), kece = torna(0, 0, [[27.5, Q(-2)], [27.5, Q(1.4)], [26.4, Q(1.8)], [24.4, Q(1.2)], [23, Q(1.6)], [21.3, Q(.6)], [21.3, Q(-2)]], 48);
    add([mesh(G.boxUV(G.merge([ham, disk])), H.alu), mesh(G.boxUV(frz), H.aluMach), mesh(G.merge(cel), H.celik), mesh(kece, H.rubber)], { id: 'mgukapaka', ad: 'Elektrik motoru arka kapağı', guven: 'cizim', patla: [0, 0, 740], bilgi: 'Şanzımana bakan kapak: çevresinde cepli kalın bir halka, ortasında düz disk var. Arka rulmanı taşır; soldaki eğik kapağın altında faz kablolarının uçları durur.' });
  }

  // ---------------- rotorlar ----------------
  const spins = [];
  const rotor = (front_, meta) => {
    const z0 = (front_ ? 347 : 386) + IC, z1 = z0 + 7, mz0 = (front_ ? 354 : 382.6) + IC, mz1 = mz0 + 3.4, f = front_ ? -1 : 1, face = front_ ? z0 : z1;
    const disc = [G.extrude(circle(129), z0, z1, { bevel: 1.2, holes: [{ x: 0, y: 0, r: 30 }, ...around(10, 0).map(a => ({ x: 56 * Math.cos(a), y: 56 * Math.sin(a), r: 9 }))] }), zl([[25, z0 - (front_ ? 2 : 0)], [43, z0 - (front_ ? 2 : 0)], [43, z1 + (front_ ? 0 : 2)], [25, z1 + (front_ ? 0 : 2)]]), zl([[125, face - 1.5], [130.5, face - 1.5], [130.5, face + 1.5], [125, face + 1.5]], 96)];
    for (const a of around(10, 18 * D)) disc.push(G.extrude([[53, -2.3], [124, -1.6], [124, 1.6], [53, 2.3]], Math.min(face, face + f * 2.4), Math.max(face, face + f * 2.4), {}).rotateZ(a));
    const mag = [[], []]; around(20, 0).forEach((a, i) => mag[i % 2].push(sector(70, 127, a + 1 * D, a + 17 * D, mz0, mz1, 0, 5)));
    const rb = around(6, 0).map(a => G.bolt([...pol(36, a), front_ ? z0 - 2 : z1 + 2], [0, 0, f], 5.5, { h: 2.4, flange: false }));
    const bal = [.7, 3.3].map(a => sector(108, 118, a, a + .22, face + f * .2 - .5, face + f * .2 + .5));
    const spin = new THREE.Group(); spin.add(mesh(G.merge(disc), M.crank), mesh(G.merge(mag[0]), M.magnet), mesh(G.merge(mag[1]), M.steel), mesh(G.merge(rb), M.bolt), mesh(G.merge(bal), M.copper)); spin.children.forEach(cek); spins.push(spin);
    add([spin], meta);
    return spin;
  };
  const rbilgi = 'Kalıcı mıknatıslı rotor diski (dönüşümlü N/S kutuplar). İki disk statoru iki yüzden sarar ve krankla birlikte döner.';
  rotor(true, { id: 'mgurotor', ad: 'MGU-K rotoru (ön)', guven: 'tahmin', patla: [0, 0, 510], bilgi: rbilgi });
  const r2 = rotor(false, { id: 'mgurotor', ad: 'MGU-K rotoru (arka)', guven: 'tahmin', patla: [0, 0, 660], bilgi: rbilgi });
  // kamalı mil (0009/3): önü volanın göbeğinde, arkası rotor milinin içinde; ikisi de krankla döner
  const km = [G.extrude(kama(18.2, 19.4), 288.2, 289.1), G.extrude(kama(16.2, 17.35), 289.1, 307.6), G.extrude(kama(16.2, 17.35), 318, 348), torna(0, 0, [[16.3, 307.4], [15.2, 308.4], [15.2, 317.2], [16.3, 318.2]], 34)];
  const rm = [torna(0, 0, [[17.6, 319], [24.4, 319], [24.4, 326], [29.6, 327.4], [29.6, 378.6], [24.4, 378.8], [24.4, 387.4], [21.2, 388], [21.2, 394.6], [20.6, 395.2], [17.6, 395.2]], 48), G.extrude(cok(18.8, 34), 352, 395.1, { holes: [kama(15.4, 16.6)] }), torna(0, 0, [[17.6, 352], [17.6, 319]], 34)];
  const sh = new THREE.Group(); sh.add(mesh(G.merge(rm), M.journal), mesh(G.merge(km), M.steel)); spins.push(sh);
  const RZ = [[322.3, 3.6], [383, 4]], brg = RZ.map(([z, h]) => G.ring([0, 0, z - h], [0, 0, z + h], 44, 38, 48)), brgI = RZ.map(([z, h]) => G.ring([0, 0, z - h], [0, 0, z + h], 32, 24.5, 48)), balls = [];
  for (const [z] of RZ) for (const a of around(14, 0)) balls.push(new THREE.SphereGeometry(3.3, 8, 6).translate(...pol(35, a), z));
  add([sh, mesh(G.merge([...brg, ...brgI]), M.polished), mesh(G.merge(balls), M.steel)], { id: 'mgumil', ad: 'Kamalı mil, rotor mili ve rulmanlar', guven: 'cizim', patla: [0, 0, 830], bilgi: 'İki ucu kamalı kısa mil volanın göbeğinden rotor milinin içine girer: motorla elektrik motoru aynı eksende birlikte döner. Kısa mil çizimden, rotor mili ve rulmanlar tahmin.' });

  // ---------------- stator ----------------
  const cores = [], coils = [], insul = [], rim = zl([[129.5, 361], [134.2, 361], [134.2, 379], [129.5, 379]], 96), frame = [zl([[48, 363], [62, 363], [62, 377], [48, 377]])], bus = [];
  const N = 18, half = PI / N;
  for (const a of around(N, half)) {
    cores.push(sector(78, 115, a - 3.6 * D, a + 3.6 * D, 359, 381, .7, 4));
    // sargı: çekirdeği saran üst üste bakır sarımlar
    for (let k = 0; k < 6; k++) { const z = 361.2 + k * 3, o = [pol(127.5, a - 8.6 * D), pol(128.2, a), pol(127.5, a + 8.6 * D), pol(67, a + 8.4 * D), pol(67, a - 8.4 * D)];
      coils.push(G.extrude(o, z, z + 2.5, { holes: [[pol(116.5, a - 4.2 * D), pol(116.5, a + 4.2 * D), pol(76.5, a + 4.4 * D), pol(76.5, a - 4.4 * D)]] })); }
    insul.push(sector(62, 70, a - 4 * D, a + 4 * D, 362, 378, .6, 3));
  }
  for (const [r, z] of [[121, 380.6], [125, 381.2]]) bus.push(G.pipe([...Array(49)].map((_, i) => [...pol(r + 4.6, i / 48 * TAU * .94 + 3.5), z - 1]), 1.5, 0, { seg: 96, rad: 7 }));
  for (let i = 0; i < 3; i++) { const a = (133 + i * 7) * D; bus.push(G.pipe([[...pol(126, a), 379], [...pol(136, a), 380], [...pol(150, a), 382]], 2.8, 0, { seg: 16, rad: 8 })); }
  for (const g of [...cores, ...coils, ...insul, ...frame, ...bus, rim]) g.translate(0, 0, IC);
  add([mesh(G.merge(cores), M.steelDark), mesh(G.merge(coils), M.copper), mesh(G.merge(insul), M.ceramic), mesh(G.merge(frame), M.aluMach), mesh(G.merge(bus), M.brass), mesh(rim, M.h.aluDark)].map(cek),
    { id: 'mgustator', ad: 'Segmanlı stator', guven: 'tahmin', patla: [0, 0, 585], bilgi: 'Boyunduruksuz segmanlı (YASA) stator: 18 ayrı kutup dişi ve bakır sargı, iki rotor arasında sabit durur.' });

  // ---------------- şanzıman volanı (0194/2): elektrik motorunun arkasında, şanzımanın çanı içinde ----------------
  {
    const Z = 396.5, del = []; for (const [r, a, d] of [[84, 1.9, 3.6], [84, 5.04, 3.6], [51, 2.5, 5], [51, 5.6, 5], [62, .6, 3]]) del.push(torna(...pol(r, a), [[0, Z + 1], [d, Z + 1], [d, Z + 60]].map(([q, z]) => [q, Math.min(z, Z + (r > 70 ? 35.7 : 31.2))]).reverse(), 14));
    const g = torna(0, 0, [[0, Z + 8], [14, Z + 8], [14, Z], [92, Z], [97, Z + 2], [98, Z + 5], [98, Z + 26], [95, Z + 33], [90, Z + 35.6], [71, Z + 35.6], [69, Z + 35], [66.5, Z + 31.4], [62, Z + 31], [36, Z + 31], [33, Z + 30], [31, Z + 24], [27, Z + 22], [20, Z + 23], [17.5, Z + 26], [14, Z + 26.5]], 80);
    const k = [G.extrude(kama(12.2, 13.3, 26), Z + 26, Z + 57), torna(0, 0, [[12.6, Z + 56.9], [11.6, Z + 57.8], [3, Z + 57.8], [2.4, Z + 54], [0, Z + 53]], 26)];
    const sp = new THREE.Group(); sp.add(mesh(g, M.steelDark), mesh(G.merge(k), M.steel), mesh(G.merge(del), M.black)); spins.push(sp);
    add([sp], { id: 'sanzimanvolani', ad: 'Şanzıman volanı', layer: 'sanziman', guven: 'cizim', patla: [0, 0, 930], bilgi: 'Elektrik motorunun arkasına takılan ağır disk; ortasındaki kamalı uç gücü çift kavramaya verir.' });
  }

  // ---------------- faz kabloları (0194): üç rakor, geçiş plakası, kablo pabuçları ----------------
  {
    const A = 140.5 * D, N = [Math.cos(A), Math.sin(A), 0], T = [Math.sin(A), -Math.cos(A), 0], P = (d, s, z) => [N[0] * d + T[0] * s, N[1] * d + T[1] * s, z], kare = (w, h, r) => sar([[w - r, h - r, r], [r - w, h - r, r], [r - w, r - h, r], [w - r, r - h, r]], 16);
    const rak = [], cab = [], kau = [], pab = [], cel = [], RC = 9.6, X = -216;
    [[-52, 176, 742], [-12, 212, 706], [28, 248, 672]].forEach(([s, y, zu], i) => {
      for (const [d0, d1, w, h, r] of [[190.5, 195, 18.5, 19.5, 6], [195, 208, 16.6, 17.6, 8], [208, 216, 18.2, 19.2, 9], [216, 221, 14.5, 14.5, 12]]) rak.push(yer(G.extrude(kare(w, h, r), d0, d1, { bevel: .8 }), [T[0] * s, T[1] * s, 368], T, [0, 0, -1], N));
      cab.push(G.pipe([P(212, s, 368), P(236, s, 369), P(251, s + 6, 382), [X - 16 + i * 3, y - 10, 432], [X - 6, y + 3, 490], [X + 2, y + 1, 540], [X, y, 578], [X, y, 600]], RC, 0, { seg: 72, rad: 14, tension: .5 }));
      // plakanın önündeki kilitli kovan, arkasındaki lastik geçit
      kau.push(torna(X, y, [[10, 562], [15, 562.6], [18, 566], [18, 594]], 26)); for (const a of [.5, 2.6, 4.2, 5.8]) kau.push(G.at(G.rbox(3, 9, 15, 1), X + 18 * Math.cos(a), y + 18 * Math.sin(a), 580, 0, 0, a));
      kau.push(torna(X, y, [[19, 602], [19, 607], [17, 609], [18, 612], [16, 616], [13.5, 616.4], [13, 621], [11.6, 623], [9.4, 623]], 26));
      cab.push(G.cyl([X, y, 598], [X, y, zu], RC, RC, 18));
      // sıkma pabuç: kovan, yassı uç, delik
      pab.push(torna(X, y, [[RC - 1, zu - .5], [RC + .3, zu - .2], [RC + .3, zu + 21], [RC - 1.2, zu + 21.4], [RC - 1.2, zu + 4]], 20), yer(G.extrude([[-10, 17], [10, 17], [12.5, 30], [12.5, 58], [9.5, 61], [-9.5, 61], [-12.5, 58], [-12.5, 30]], -2, 2, { bevel: .5, holes: [cok(6, 16, 0, 47)] }), [X - 4.4, y, zu], [0, 1, 0], [0, 0, 1], [1, 0, 0]));
      for (let j = 0; j < 3; j++) pab.push(G.ring([X, y, zu + 5 + j * 5], [X, y, zu + 6.4 + j * 5], RC + .9, RC - .5, 18));
    });
    kau.push(G.extrude([[-23, -58], [-14, -66], [10, -66], [21, -58], [24, -36], [21, -18], [24, -2], [35, 14], [35, 22], [24, 30], [20, 40], [22, 54], [6, 74], [-4, 78], [-13, 74], [-17, 60], [-23, 40]], 594, 602, { bevel: 1.4, holes: [cok(4.4, 12, -4, 68), cok(4.4, 12, 27, 18), cok(4.4, 12, -12, -58)] }).translate(X, 212, 0));
    for (const [x, y] of [[-4, 68], [27, 18], [-12, -58]]) cel.push(G.ring([X + x, 212 + y, 593.4], [X + x, 212 + y, 602.8], 5.6, 4, 16));
    // kablo kelepçeleri
    for (const [y, z, s] of [[251, 508, 1], [214, 528, -1], [178, 514, -1]]) { cel.push(G.ring([X - 2, y, z - 6], [X - 2, y, z + 6], RC + 1.7, RC + .2, 24), G.at(G.rbox(2.2, 20, 12, .8), X - 2 + s * (RC + 2), y + 15, z, 0, 0, -s * .25), G.ring([X - 5 + s * (RC + 5.6), y + 19, z], [X + 1 + s * (RC + 5.6), y + 19, z], 5, 3, 14)); }
    add([mesh(G.boxUV(G.merge(rak)), H.aluMach), mesh(G.merge(cab), M.orange), mesh(G.merge(kau), M.plastic), mesh(G.merge(pab), M.steel), mesh(G.merge(cel), H.celik)],
      { id: 'ygkablo', ad: 'Yüksek gerilim kabloları', guven: 'cizim', patla: [-220, 0, 560], bilgi: 'Üç faz kablosu elektrik motorunu inverter kutusuna bağlar; turuncu renk yüksek gerilim uyarısıdır. Uçları ve geçiş plakası çizimden, motorun yanındaki yolu tahmin.' });
  }

  return { root, update(st) { const a = K.crankRot(st.theta); for (let i = 0; i < spins.length; i++) spins[i].rotation.z = a; } };
}
