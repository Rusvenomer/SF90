// Sergi sehpası: motoru kulaklarından, volan gövdesinden, intercooler ve türbin çıkışı altından taşıyan toz boyalı çelik kızak.
// Motorun parçası değildir; kesitte onunla birlikte kesilir, patlatmada gizlenir (karter aşağı iner).
import { ETIKET } from '../materials.js';

export function sehpa({ THREE, G, M, app, reg, mesh }, root) {
  let toz = [], kau = [], mak = [];
  const H = M.h, civ = [], zem = -260, y0 = -218, Y = zem;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  // kare profil: a->b, kenar k (yatay/dikey eksenli)
  const prof = (a, b, k = 34) => { const d = b.clone().sub(a), L = d.length(), g = G.rbox(k, k, L, 4, 2); g.applyQuaternion(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(V(0, 0, 0), d.clone().negate(), Math.abs(d.y) > .9 * L ? V(0, 0, 1) : V(0, 1, 0)))); const m = a.clone().add(b).multiplyScalar(.5); g.translate(m.x, m.y, m.z); return g; };
  const levha = (pts, z0, z1, holes = []) => G.extrude(pts, z0, z1, { bevel: 1, holes, seg: 10 });
  // ayar ayağı: lastik tabanlı disk, saplama, kontra somun
  const ayak = (x, z, ust = y0 - 17) => { kau.push(G.lathe([[0, Y], [36, Y], [37, Y + 3], [35, Y + 6], [0, Y + 6]], 28).translate(x, 0, z)); mak.push(G.lathe([[34, Y + 6], [30, Y + 9], [13, Y + 13], [11, Y + 17], [0, Y + 17]], 28).translate(x, 0, z), G.cyl([x, Y + 15, z], [x, ust + 2, z], 6, 6, 12), G.cyl([x, ust - 8, z], [x, ust - .5, z], 11, 11, 6)); };

  const X = 250, Z0 = -322, Z1 = 416;
  for (const s of [-1, 1]) {
    toz.push(prof(V(s * X, y0, Z0), V(s * X, y0, Z1)));
    for (const z of [Z0, Z1]) { kau.push(G.at(G.rbox(29, 29, 5, 2, 1), s * X, y0, z + (z < 0 ? -1.5 : 1.5))); }
    ayak(s * X, Z0 + 40); ayak(s * X, Z1 - 40);
    // motor kulağı kolu: dikme + 45° kol + kulak tabağı + titreşim takozu
    const zk = -106, n = V(s * Math.SQRT1_2, -Math.SQRT1_2, 0), pad = V(s * 160.5, 27.6, zk), e = k => pad.clone().addScaledVector(n, k);
    toz.push(prof(V(s * X, y0, zk), V(s * X, -58, zk)), prof(V(s * X, -66, zk), e(34).addScaledVector(n, 2), 30));
    toz.push(G.at(levha([[-26, -30], [26, -30], [26, 30], [-26, 30]], -4, 4, [{ x: -15, y: -19, r: 4.6 }, { x: 15, y: 19, r: 4.6 }]), 0, 0, 0)); // geçici yönlendirme aşağıda
    const plk = toz.pop(); G.yasla(plk, e(7), n, V(0, 0, 1)); toz.push(plk);
    kau.push(G.cyl(e(11), e(31), 21, 21, 24)); mak.push(G.cyl(e(17), e(18.6), 23, 23, 24), G.cyl(e(24), e(25.6), 23, 23, 24));
    // köşe takviyesi
    for (const zz of [zk - 13, zk + 9]) toz.push(levha([[s * (X - 15), y0 + 15], [s * (X - 62), y0 + 15], [s * (X - 15), y0 + 74]], zz, zz + 4));
    for (const y of [y0 + 28, y0 + 52]) civ.push(G.bolt([s * (X + 17), y, zk], [s, 0, 0], 8));
    // katalizör beşiği
    const zc = 324, xc = s * 445, YC = 111; // türbin çıkış borusunun altı (egzoz.js)
    toz.push(prof(V(s * (X + 15), y0, zc), V(xc + s * 14, y0, zc), 30), prof(V(xc, y0 + 12, zc), V(xc, 24, zc), 28)); ayak(xc, zc, y0 - 15);
    const yay = (r, a0, a1, m) => Array.from({ length: m + 1 }, (_, i) => { const a = (a0 + (a1 - a0) * i / m) * Math.PI / 180; return [xc + r * Math.cos(a), YC + r * Math.sin(a)]; });
    toz.push(levha([...yay(67, -128, -52, 10), ...yay(62, -52, -128, 10)], zc - 16, zc + 16)); kau.push(levha([...yay(62.2, -126, -54, 10), ...yay(58.4, -54, -126, 10)], zc - 14, zc + 14));
    toz.push(levha([[xc - 14, 20], [xc + 14, 20], [xc + 22, 46], [xc - 22, 46]], zc - 3, zc + 3));
  }
  // intercooler kolları ayrı kayıt: taşıdıkları parçalarla birlikte gizlenir
  const ana = [toz, kau, mak]; toz = []; kau = []; mak = [];
  for (const s of [-1, 1]) {
    const zi = -150, xi = s * 690;
    toz.push(prof(V(s * (X + 15), y0, zi), V(xi + s * 14, y0, zi), 30), prof(V(xi, y0 + 12, zi), V(xi, -104, zi), 30), prof(V(xi, -100, -252), V(xi, -100, -48), 26));
    ayak(xi, zi, y0 - 15); toz.push(levha([[xi - s * 13, y0 + 13], [xi - s * 60, y0 + 13], [xi - s * 13, y0 + 66]], zi - 2.5, zi + 2.5));
    for (const z of [-230, -70]) { kau.push(G.cyl([xi, -87, z], [xi, -74, z], 13, 11, 18)); mak.push(G.cyl([xi, -74, z], [xi, -72.4, z], 15, 15, 18)); }
  }
  const kol = [toz, kau, mak]; [toz, kau, mak] = ana;
  // enine bağlar
  for (const z of [Z0 + 78, 90, 318]) toz.push(prof(V(-X + 15, y0, z), V(X - 15, y0, z), 30));
  // volan gövdesi semeri: lastik kaplı yay
  { const yay = (r, a0, a1, m) => Array.from({ length: m + 1 }, (_, i) => { const a = (a0 + (a1 - a0) * i / m) * Math.PI / 180; return [r * Math.cos(a), r * Math.sin(a)]; });
    toz.push(levha([...yay(166, -122, -58, 16), [112, y0 + 14], [-112, y0 + 14]], 311, 321, [{ x: 0, y: -186, r: 11 }, { x: 52, y: -186, r: 11 }, { x: -52, y: -186, r: 11 }]));
    kau.push(levha([...yay(167, -120, -60, 16), ...yay(159, -60, -120, 16)], 308, 324)); }
  // ön bağ üstünde plaka
  const zp = Z0 + 78 - 15.2, etk = [G.yasla(G.yama(178, 28.9, ETIKET.plaka, ETIKET.W, ETIKET.H), [0, y0, zp - .3], [0, 0, -1])];
  { const q = G.rbox(182, 29.5, 1.6, .7, 1); q.translate(0, y0, zp + .5); mak.push(q); }
  for (const k of [-1, 1]) civ.push(G.bolt([k * 98, y0, zp], [0, 0, -1], 5, { hex: false, flange: false }));

  const g = new THREE.Group();
  for (const [m, l] of [[H.toz, toz], [H.rubber, kau], [H.aluMach, mak], [M.bolt, civ], [H.etiket, etk]]) g.add(mesh(G.merge(l), m));
  root.add(reg(g, { id: 'sehpa', ad: 'Sergi sehpası', layer: 'sehpa', guven: 'tahmin', patla: [0, 0, 0], bilgi: 'Motoru iki yan kulağından ve volan gövdesinden, dıştaki intercooler ile katalizörü altından taşıyan toz boyalı çelik sergi sehpası. Araçta yoktur.' }));
  const g2 = new THREE.Group();
  for (const [m, l] of [[H.toz, kol[0]], [H.rubber, kol[1]], [H.aluMach, kol[2]]]) g2.add(mesh(G.merge(l), m));
  root.add(reg(g2, { id: 'sehpa-kol', ad: 'Intercooler sehpa kolları', layer: 'hava', guven: 'tahmin', patla: [0, 0, 0], bilgi: 'Sergi sehpasının yandaki intercoolerları taşıyan iki kolu. Araçta yoktur.' }));
  // patlatmada ve zeminin altından bakarken gizlenir (render.js zemini de orada kaldırır)
  let gor = true; const bak = () => { const v = app.explode < .02 && app.camera.position.y > -2; if (v !== gor) { gor = v; for (const c of [...g.children, ...g2.children]) c.visible = v; } };
  ['explode', 'view', 'tick'].forEach(e => app.on(e, bak));
}
