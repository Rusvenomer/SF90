// MGU-K: YASA tipi eksenel akılı motor-jeneratör, motor ile DCT arasında.
// Eksen boyunca: adaptör 300..330, ön kapak 330..342, rotor 347..357, stator 359..381, rotor 383..393, arka kapak 398..410.
import { ETIKET } from '../materials.js';
export function build({ THREE, S, K, G, M, reg, mesh }) {
  const root = new THREE.Group();
  const PI = Math.PI, TAU = PI * 2, D = PI / 180;
  const zl = (pts, seg = 72) => G.at(G.lathe(pts, seg, true), 0, 0, 0, PI / 2);
  const pol = (r, a) => [r * Math.cos(a), r * Math.sin(a)];
  const sector = (r0, r1, a0, a1, z0, z1, bevel = 0, n = 8) => G.extrude([...[...Array(n + 1)].map((_, i) => pol(r1, a0 + (a1 - a0) * i / n)), ...[...Array(n + 1)].map((_, i) => pol(r0, a1 - (a1 - a0) * i / n))], z0, z1, { bevel });
  const circle = (r, n = 96) => [...Array(n)].map((_, i) => pol(r, i / n * TAU));
  const add = (meshes, meta) => { const g = new THREE.Group(); meshes.forEach(m => g.add(m)); root.add(reg(g, { layer: 'hibrit', ...meta })); return g; };
  const around = (n, off = 0) => [...Array(n)].map((_, i) => off + i / n * TAU);

  // ---------------- adaptör halkası ----------------
  const ad = [zl([[122, 300], [150, 300], [150, 308], [142, 311], [142, 321], [150, 324], [150, 330], [122, 330], [122, 322], [126, 319], [126, 310], [122, 307]], 96)], adB = [];
  for (const a of around(16, 11 * D)) ad.push(G.extrude([[138, -3], [149.5, -3], [149.5, 3], [138, 3]], 305, 327, { bevel: 1 }).rotateZ(a));
  for (const a of around(10, 0)) { const [x, y] = pol(151, a); ad.push(G.cyl([x, y, 300], [x, y, 309], 8.5, 8.5, 20)); adB.push(G.bolt([x, y, 309], [0, 0, 1], 7)); }
  add([mesh(G.boxUV(G.merge(ad)), M.h.aluDark), mesh(G.merge(adB), M.h.aluMach)], { id: 'mguadaptor', ad: 'MGU-K adaptör halkası', guven: 'tahmin', patla: [0, 0, 420], bilgi: 'MGU-K gövdesini motor bloğuna bağlayan ve volanı saran döküm ara halka.' });

  // ---------------- ön kapak ----------------
  const front = [G.extrude(circle(146), 330, 338, { bevel: 1.5, holes: [{ x: 0, y: 0, r: 44 }] }), zl([[44, 330], [54, 330], [54, 344], [44, 344]]), zl([[134, 337], [146, 337], [146, 343], [134, 343]])];
  // ---------------- gövde: yağ soğutma ceketi (iç ve dış cidar arasında kanal) ----------------
  const shell = [zl([[134, 342], [137.5, 342], [137.5, 398], [134, 398]], 96), zl([[143, 342], [146, 342], [146, 398], [143, 398]], 96), zl([[137, 342], [143.5, 342], [143.5, 347], [137, 347]], 96), zl([[137, 393], [143.5, 393], [143.5, 398], [137, 398]], 96)];
  for (const z of [358.5, 370, 381.5]) shell.push(zl([[137, z - 1.2], [143.5, z - 1.2], [143.5, z + 1.2], [137, z + 1.2]], 96));
  for (const z of [346, 355, 364, 373, 382, 391]) shell.push(zl([[145.5, z - 2], [149.5, z - 1.2], [149.5, z + 1.2], [145.5, z + 2]], 96));
  const sB = [];
  for (const a of around(8, 22.5 * D)) { const [x, y] = pol(149, a); shell.push(G.cyl([x, y, 338], [x, y, 404], 6.5, 6.5, 20)); sB.push(G.bolt([x, y, 404], [0, 0, 1], 7)); }
  const nip = [];
  for (const [a, z] of [[258, 352], [282, 388]]) { const p = r => [...pol(r, a * D), z]; shell.push(G.ring(p(145), p(158), 11, 7, 28)); nip.push(G.ring(p(157), p(161), 12.5, 7, 6), G.ring(p(161), p(174), 8.5, 6, 24), G.ring(p(167), p(169.5), 10, 6, 24)); }
  add([mesh(G.boxUV(G.merge(front)), M.h.alu)], { id: 'mgukapako', ad: 'MGU-K ön kapağı', guven: 'tahmin', patla: [0, 0, 450], bilgi: 'Ön rulman yuvasını taşıyan döküm kapak.' });
  add([mesh(G.boxUV(G.merge(shell)), M.h.alu), mesh(G.merge([...sB, ...nip]), M.h.aluMach)], { id: 'mgugovde', ad: 'MGU-K gövdesi (yağ soğutmalı)', guven: 'tahmin', patla: [0, -300, 560], bilgi: 'Çift cidarlı alüminyum gövde: cidarlar arasındaki kanallarda dolaşan yağ stator ısısını çeker. YASA eksenel akılı MGU-K: 150 kW, 266 Nm, 10,7 kg.' });

  // ---------------- arka kapak: pencerelerden rotor görünür ----------------
  const wins = around(6, 0).map(a0 => [...[...Array(11)].map((_, i) => pol(118, a0 + (9 + 42 * i / 10) * D)), ...[...Array(11)].map((_, i) => pol(66, a0 + (49 - 38 * i / 10) * D))]);
  const rear = [G.extrude(circle(150), 398, 406, { bevel: 1.8, holes: [...wins, { x: 0, y: 0, r: 40 }] }), zl([[44, 397.5], [50, 397.5], [50, 408], [46, 410], [34, 410], [34, 406], [44, 406]]), zl([[128, 405], [146, 405], [145, 409], [130, 409]], 96)];
  for (const a of around(6, 0)) rear.push(G.extrude([[48, -3.5], [132, -2.5], [132, 2.5], [48, 3.5]], 405, 409.5, { bevel: 1 }).rotateZ(a));
  const rB = around(6, 30 * D).map(a => G.bolt([...pol(58, a), 406], [0, 0, 1], 6, { h: 2.6 }));
  add([mesh(G.boxUV(G.merge(rear)), M.h.alu), mesh(G.merge(rB), M.h.aluMach)], { id: 'mgukapaka', ad: 'MGU-K arka kapağı', guven: 'tahmin', patla: [0, 0, 740], bilgi: 'Şanzımana bakan kapak; arka rulmanı taşır.' });

  // ---------------- rotorlar ----------------
  const spins = [];
  const rotor = (front_, meta) => {
    const z0 = front_ ? 347 : 386, z1 = z0 + 7, mz0 = front_ ? 354 : 382.6, mz1 = mz0 + 3.4, f = front_ ? -1 : 1, face = front_ ? z0 : z1;
    const disc = [G.extrude(circle(129), z0, z1, { bevel: 1.2, holes: [{ x: 0, y: 0, r: 30 }, ...around(10, 0).map(a => ({ x: 56 * Math.cos(a), y: 56 * Math.sin(a), r: 9 }))] }), zl([[25, z0 - (front_ ? 2 : 0)], [43, z0 - (front_ ? 2 : 0)], [43, z1 + (front_ ? 0 : 2)], [25, z1 + (front_ ? 0 : 2)]]), zl([[125, face - 1.5], [130.5, face - 1.5], [130.5, face + 1.5], [125, face + 1.5]], 96)];
    for (const a of around(10, 18 * D)) disc.push(G.extrude([[44, -2.4], [124, -1.6], [124, 1.6], [44, 2.4]], Math.min(face, face + f * 2.4), Math.max(face, face + f * 2.4), { bevel: .6 }).rotateZ(a));
    const mag = [[], []]; around(20, 0).forEach((a, i) => mag[i % 2].push(sector(70, 127, a + 1 * D, a + 17 * D, mz0, mz1, .6, 5)));
    const rb = around(6, 0).map(a => G.bolt([...pol(36, a), front_ ? z0 - 2 : z1 + 2], [0, 0, f], 5.5, { h: 2.4, flange: false }));
    const bal = [.7, 3.3].map(a => sector(108, 118, a, a + .22, face + f * .2 - .5, face + f * .2 + .5));
    const spin = new THREE.Group(); spin.add(mesh(G.merge(disc), M.crank), mesh(G.merge(mag[0]), M.magnet), mesh(G.merge(mag[1]), M.steel), mesh(G.merge(rb), M.bolt), mesh(G.merge(bal), M.copper)); spins.push(spin);
    add([spin], meta);
    return spin;
  };
  const rbilgi = 'Kalıcı mıknatıslı rotor diski (dönüşümlü N/S kutuplar). İki disk statoru iki yüzden sarar ve krankla birlikte döner.';
  rotor(true, { id: 'mgurotor', ad: 'MGU-K rotoru (ön)', guven: 'tahmin', patla: [0, 0, 510], bilgi: rbilgi });
  const r2 = rotor(false, { id: 'mgurotor', ad: 'MGU-K rotoru (arka)', guven: 'tahmin', patla: [0, 0, 660], bilgi: rbilgi });
  // tahrik mili ilk rotora bağlı
  const shaft = [zl([[0, 319], [33, 319], [33, 325], [25, 328], [25, 346], [30, 346.5], [30, 396], [24, 397], [24, 410], [0, 410]], 56)];
  const sh = new THREE.Group(); sh.add(mesh(G.merge(shaft), M.journal), mesh(G.bolt([0, 0, 410], [0, 0, 1], 16, { h: 5, flange: false }), M.bolt)); spins.push(sh);
  const brg = [344, 401].map(z => G.ring([0, 0, z - 4.5], [0, 0, z + 4.5], 44, 37, 48)), brgI = [344, 401].map(z => G.ring([0, 0, z - 4.5], [0, 0, z + 4.5], 33, z < 370 ? 25.2 : 24.2, 48)), balls = [];
  for (const z of [344, 401]) for (const a of around(14, 0)) balls.push(new THREE.SphereGeometry(3.6, 10, 8).translate(...pol(35, a), z));
  add([sh, mesh(G.merge([...brg, ...brgI]), M.polished), mesh(G.merge(balls), M.steel)], { id: 'mgumil', ad: 'MGU-K mili ve rulmanlar', guven: 'tahmin', patla: [0, 0, 590], bilgi: 'Volan göbeğinden tahrik alan kısa mil iki rotoru taşır.' });

  // ---------------- stator ----------------
  const cores = [], coils = [], insul = [], rim = zl([[129.5, 361], [134.2, 361], [134.2, 379], [129.5, 379]], 96), frame = [zl([[48, 363], [62, 363], [62, 377], [48, 377]])], bus = [];
  const N = 18, half = PI / N;
  for (const a of around(N, half)) {
    cores.push(sector(78, 115, a - 3.6 * D, a + 3.6 * D, 359, 381, .7, 4));
    // sargı: çekirdeği saran üst üste bakır sarımlar
    for (let k = 0; k < 6; k++) { const z = 361.2 + k * 3, o = [pol(127.5, a - 8.6 * D), pol(128.2, a), pol(127.5, a + 8.6 * D), pol(67, a + 8.4 * D), pol(67, a - 8.4 * D)];
      coils.push(G.extrude(o, z, z + 2.5, { bevel: .7, holes: [[pol(116.5, a - 4.2 * D), pol(116.5, a + 4.2 * D), pol(76.5, a + 4.4 * D), pol(76.5, a - 4.4 * D)]] })); }
    insul.push(sector(62, 70, a - 4 * D, a + 4 * D, 362, 378, .6, 3));
  }
  for (const [r, z] of [[121, 380.6], [125, 381.2]]) bus.push(G.pipe([...Array(49)].map((_, i) => [...pol(r + 4.6, i / 48 * TAU * .94 + 3.5), z - 1]), 1.5, 0, { seg: 96, rad: 7 }));
  for (let i = 0; i < 3; i++) { const a = (188 + i * 7) * D; bus.push(G.pipe([[...pol(126, a), 379], [...pol(136, a), 374], [...pol(153, a), 370]], 2.8, 0, { seg: 16, rad: 8 })); }
  add([mesh(G.merge(cores), M.steelDark), mesh(G.merge(coils), M.copper), mesh(G.merge(insul), M.ceramic), mesh(G.merge(frame), M.aluMach), mesh(G.merge(bus), M.brass), mesh(rim, M.h.aluDark)],
    { id: 'mgustator', ad: 'Segmanlı stator', guven: 'tahmin', patla: [0, 0, 585], bilgi: 'Boyunduruksuz segmanlı (YASA) stator: 18 ayrı kutup dişi ve bakır sargı, iki rotor arasında sabit durur.' });

  // ---------------- terminal kutusu ve yüksek gerilim kabloları ----------------
  const AT = 195 * D;
  const rect = (x0, x1, y) => [[x0, -y], [x1, -y], [x1, y], [x0, y]];
  const box = [G.extrude(rect(144, 180, 34), 348, 392, { bevel: 2.5, holes: [rect(150, 173, 27)] }), G.extrude(rect(146, 178, 32), 345, 350, { bevel: 1.5 }), G.extrude(rect(146, 178, 32), 390, 395, { bevel: 1.5 })].map(g => g.rotateZ(AT));
  const tb = [], glands = [], cab = [], orange = [], conn = [];
  for (const [x, y] of [[152, -26], [152, 26], [174, -26], [174, 26]]) tb.push(G.bolt([x, y, 395], [0, 0, 1], 5, { h: 2.4 }).rotateZ(AT));
  const rot = (x, y, z) => [x * Math.cos(AT) - y * Math.sin(AT), x * Math.sin(AT) + y * Math.cos(AT), z];
  [-21, 0, 21].forEach((t, i) => {
    glands.push(G.cyl(rot(179, t, 370), rot(187, t, 370), 10, 10, 6));
    orange.push(G.cyl(rot(187, t, 370), rot(196, t, 370), 9.6, 9, 24));
    const a = rot(195, t, 370), m = rot(222, t * 1.05, 374), x = -262 - t * .55, y = -92 + t * .9;
    cab.push(G.pipe([a, m, [x + 6, y + 8, 408], [x, y, 450], [x, y, 520]], 8.4, 0, { seg: 64, rad: 14 }));
    conn.push(G.cyl([x, y, 516], [x, y, 540], 11, 11, 24), G.cyl([x, y, 540], [x, y, 547], 8, 8, 24));
    for (const z of [520, 527]) glands.push(G.ring([x, y, z], [x, y, z + 3], 11.8, 10.5, 24));
  });
  const clamp = [G.rbox(16, 66, 10, 3).translate(-262, -92, 470)];
  const etiket = (k, en, p, n, up) => { const b = ETIKET[k]; return G.yasla(G.yama(en, en * b[3] / b[2], b, ETIKET.W, ETIKET.H), p, n, up); };
  const uy = [etiket('hv', 34, rot(162, 0, 395.35), [0, 0, 1], [Math.cos(AT + PI / 2), Math.sin(AT + PI / 2), 0].map(v => -v))];
  { const a = 62 * D, n = [Math.cos(a), Math.sin(a), 0]; uy.push(etiket('hv', 26, [n[0] * 149.9, n[1] * 149.9, 0].map((v, i) => i === 2 ? 370 : v), n, [0, 0, 1])); }
  add([mesh(G.boxUV(G.merge(box)), M.h.aluDark), mesh(G.merge([...tb, ...glands]), M.h.aluMach), mesh(G.merge([...orange, ...conn]), M.orange), mesh(G.merge(cab), M.orange), mesh(G.merge(clamp), M.plastic), mesh(G.merge(uy), M.h.etiket)],
    { id: 'ygkablo', ad: 'Yüksek gerilim kabloları', guven: 'foto', patla: [-180, 0, 560], bilgi: 'Turuncu zırhlı üç faz kablosu MGU-K\'yı invertere bağlar; turuncu renk yüksek gerilim uyarısıdır.' });

  return { root, update(st) { const a = K.crankRot(st.theta); for (let i = 0; i < spins.length; i++) spins[i].rotation.z = a; } };
}
