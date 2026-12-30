// Dönen/salınan takım: düz (180°) krank, 8 biyel, 8 piston, burulma damperi, volan.
// Krank grubu yerel çerçevesi: throw 1,4 muyluları +Y'de, 2,3 -Y'de (bkz. kin.js crankRot).
export function build({ THREE, S, K, G, M, CYL, reg, mesh }) {
  const root = new THREE.Group();
  const PI = Math.PI, D = PI / 180, V2 = (x, y) => new THREE.Vector2(x, y);
  const zl = (pts, seg = 48) => G.at(G.lathe(pts, seg, true), 0, 0, 0, PI / 2); // [r,z] profili, Z ekseni etrafında
  const throwsZ = [0, 1, 2, 3].map(i => (i - 1.5) * S.PITCH), sign = [1, -1, -1, 1];

  // ---------------- KRANK ----------------
  // z0..z1 arası dolgu radyüslü muylu profili
  const journal = (r, z0, z1, f) => { const p = [[0, z0], [r + f, z0]]; for (let i = 1; i <= 6; i++) { const a = i / 6 * PI / 2; p.push([r + f - f * Math.sin(a), z0 + f - f * Math.cos(a)]); }
    for (let i = 0; i <= 6; i++) { const a = i / 6 * PI / 2; p.push([r + f - f * Math.cos(a), z1 - f + f * Math.sin(a)]); } p.push([0, z1]); return zl(p, 56); };
  const webShape = () => { const s = new THREE.Shape(), R = S.CW_R, a0 = 199 * D, a1 = 341 * D;
    s.moveTo(R * Math.cos(a0), R * Math.sin(a0)); s.absarc(0, 0, R, a0, a1, false);
    s.quadraticCurveTo(37, -3, 36.4, 34.6); s.absarc(0, S.R, 37, -10 * D, 190 * D, false);
    s.quadraticCurveTo(-37, -3, R * Math.cos(a0), R * Math.sin(a0)); return s; };
  const webs = [], jour = [], oil = [], fine = [];
  throwsZ.forEach((z, t) => {
    const s = sign[t];
    for (const side of [-1, 1]) {
      const za = z + side * (S.PIN_W / 2), zb = z + side * (S.PIN_W / 2 + S.WEB_W - .25); // yatak yanağına eksenel boşluk
      const end = (t === 0 && side < 0) || (t === 3 && side > 0);
      const g = G.extrude(webShape(), Math.min(za, zb), Math.max(za, zb), { bevel: 3, seg: 48, holes: end ? [{ x: -26, y: -60, r: 6.5 }, { x: 24, y: -62, r: 5 }] : [] });
      if (s < 0) g.rotateZ(PI); webs.push(g);
      // karşı ağırlık yüzündeki işlenmiş göbek kabartması
      const zf = side > 0 ? zb : za - S.WEB_W; // eksene göre -side yüz
      if (side < 0) webs.push(zl([[0, zb - .8], [33, zb - .8], [34, zb + .2], [0, zb + .2]], 40));
    }
    jour.push(G.at(journal(S.PIN_D / 2, z - S.PIN_W / 2, z + S.PIN_W / 2, 2), 0, s * S.R, 0));
    // muylu yağ delikleri (her biyele bir adet)
    for (const [dz, a] of [[-11, 40], [11, -40]]) { const d = [Math.sin(a * D) * s, Math.cos(a * D) * s], r = S.PIN_D / 2;
      oil.push(G.cyl([d[0] * (r - 1.5), s * S.R + d[1] * (r - 1.5), z + dz], [d[0] * (r + .12), s * S.R + d[1] * (r + .12), z + dz], 3.2, 3.2, 16));
      fine.push(G.ring([d[0] * (r - .6), s * S.R + d[1] * (r - .6), z + dz], [d[0] * (r + .22), s * S.R + d[1] * (r + .22), z + dz], 4.6, 3.2, 16)); }
  });
  for (const z of [-208, -104, 0, 104, 208]) {
    jour.push(journal(S.MAIN_D / 2, z - S.MAIN_W / 2, z + S.MAIN_W / 2, 3));
    for (const a of [20, 200]) oil.push(G.cyl([Math.sin(a * D) * 28.5, Math.cos(a * D) * 28.5, z], [Math.sin(a * D) * 30.12, Math.cos(a * D) * 30.12, z], 3.4, 3.4, 16));
  }
  // ön burun ve arka çıkış flanşı
  const shaft = [
    zl([[0, -318], [19, -318], [20, -316], [20, -262], [27, -262], [28, -260], [28, -233], [34, -231], [34, -220], [0, -220]], 48),
    zl([[0, 220], [36, 220], [36, 227], [32, 230], [32, 250], [28, 252], [28, 261], [22, 262], [22, 285], [30, 286], [30, 298], [33, 300.5], [53, 300.5], [55, 302], [55, 305], [20, 305], [20, 303], [0, 303]], 56),
  ];
  const flangeHoles = [];
  for (let i = 0; i < 8; i++) { const a = (i + .5) / 8 * PI * 2, x = Math.cos(a) * 42, y = Math.sin(a) * 42; flangeHoles.push(G.cyl([x, y, 299.9], [x, y, 300.6], 5.5, 5.5, 16)); }
  const spins = [];
  const spinPart = (meta, meshes, parent = root) => { const holder = new THREE.Group(), spin = new THREE.Group(); spins.push(spin); meshes.forEach(m => spin.add(m)); holder.add(spin); parent.add(reg(holder, meta)); return spin; };
  spinPart({ id: 'krank', ad: 'Düz krank mili (180°)', layer: 'krank', guven: 'tahmin', patla: [0, 0, 0],
    bilgi: 'Düz düzlemli (180°) çelik krank: 5 ana yatak, 4 kol muylusu, 82 mm strok. Her muyluda iki biyel yan yana çalışır; ateşleme her 90°\'de bir ve bankalar arasında dönüşümlüdür.' },
    [mesh(G.merge(webs), M.crank), mesh(G.merge([...jour, ...shaft]), M.journal), mesh(G.merge([...oil, ...flangeHoles]), M.black), mesh(G.merge(fine), M.steel)]);

  // ---------------- DAMPER / KASNAK ----------------
  const hub = [zl([[20.1, -312], [38, -312], [40, -310], [40, -278], [38, -276], [20.1, -276]]), zl([[39, -301], [56, -301], [56, -291], [39, -291]]), zl([[55, -312], [61, -312], [61, -276], [55, -276]], 64)];
  const ringP = [[65, -313], [73, -313], [75, -311]];
  for (let i = 0; i < 6; i++) { const z = -307 + i * 4.6; ringP.push([75, z], [71.5, z + 1.6], [75, z + 3.2]); }
  ringP.push([75, -277], [73, -275], [65, -275]);
  const dBolts = [G.bolt([0, 0, -318], [0, 0, -1], 17, { h: 8 })];
  for (let i = 0; i < 6; i++) { const a = i / 6 * PI * 2; dBolts.push(G.bolt([Math.cos(a) * 30, Math.sin(a) * 30, -312], [0, 0, -1], 7)); }
  const marks = []; for (let i = 0; i < 8; i++) { const a = i / 8 * PI * 2; marks.push(G.cyl([Math.cos(a) * 48, Math.sin(a) * 48, -301.4], [Math.cos(a) * 48, Math.sin(a) * 48, -300.8], 5, 5, 20)); }
  spinPart({ id: 'damper', ad: 'Burulma damperi / kasnak', layer: 'krank', guven: 'tahmin', patla: [0, 0, -190],
    bilgi: 'Kauçuk bağlı atalet halkası kranktaki burulma titreşimlerini sönümler; dış yivler ön aksesuar kayışını sürer.' },
    [mesh(G.merge(hub), M.steelDark), mesh(zl([[61, -311], [65, -311], [65, -277], [61, -277]], 64), M.rubber), mesh(zl(ringP, 72), M.steel), mesh(G.merge(dBolts), M.bolt), mesh(G.merge(marks), M.black)]);

  // ---------------- VOLAN ----------------
  const slots = []; for (let i = 0; i < 8; i++) { const a0 = (i * 45 + 8) * D, a1 = (i * 45 + 37) * D, p = [];
    for (let j = 0; j <= 8; j++) { const a = a0 + (a1 - a0) * j / 8; p.push([Math.cos(a) * 88, Math.sin(a) * 88]); }
    for (let j = 8; j >= 0; j--) { const a = a0 + .06 + (a1 - a0 - .12) * j / 8; p.push([Math.cos(a) * 66, Math.sin(a) * 66]); } slots.push(p); }
  const disc = G.extrude([...Array(96)].map((_, i) => [Math.cos(i / 96 * PI * 2) * 98, Math.sin(i / 96 * PI * 2) * 98]), 310, 317, { bevel: 1.2, holes: [...slots, { x: 0, y: 0, r: 56 }] });
  const fw = [disc, zl([[22, 305.05], [56, 305.05], [59, 308], [59, 317], [55, 319], [22, 319]], 64), zl([[97, 307], [111, 307], [115, 310], [115, 319], [112, 322], [100, 322], [97, 318]], 96)];
  const fb = []; for (let i = 0; i < 8; i++) { const a = (i + .5) / 8 * PI * 2; fb.push(G.bolt([Math.cos(a) * 42, Math.sin(a) * 42, 319], [0, 0, 1], 9, { h: 5.5 })); }
  for (let i = 0; i < 12; i++) { const a = i / 12 * PI * 2; fb.push(G.bolt([Math.cos(a) * 106, Math.sin(a) * 106, 322], [0, 0, 1], 5, { h: 2.5, hex: false, flange: false })); }
  const bal = []; for (const a of [.4, 2.9, 4.4]) bal.push(G.cyl([Math.cos(a) * 93, Math.sin(a) * 93, 316.6], [Math.cos(a) * 93, Math.sin(a) * 93, 317.3], 3.4, 3.4, 16));
  spinPart({ id: 'volan', ad: 'Küçültülmüş volan', layer: 'krank', guven: 'tahmin', patla: [0, 0, 340],
    bilgi: 'Hafifletme cepli küçük çaplı volan; 8 cıvatayla krank flanşına bağlanır. Arkasında MGU-K rotorlarını süren mil bulunur.' },
    [mesh(G.merge(fw), M.steelDark), mesh(G.merge(fb), M.bolt), mesh(G.merge(bal), M.black)]);

  // ---------------- BİYEL (yerel: büyük baş merkezi orijin, +Y küçük başa) ----------------
  const arcPts = (r, a0, a1, n) => [...Array(n + 1)].map((_, i) => { const a = (a0 + (a1 - a0) * i / n) * D; return [r * Math.cos(a), r * Math.sin(a)]; });
  const RI = 26.8, L = S.ROD, W = S.ROD_W / 2;
  const upper = [[RI, .25], [33, .25], [33, 12], [29, 14.5], ...arcPts(33.4, 32, 148, 24), [-29, 14.5], [-33, 12], [-33, .25], [-RI, .25], ...arcPts(RI, 178, 2, 32)];
  const lower = upper.map(([x, y]) => [x, -y]).reverse();
  const rodG = [G.extrude(upper, -W, W, { bevel: 1.2 }), G.extrude(lower, -W, W, { bevel: 1.2 })];
  rodG.push(G.extrude([...arcPts(34.8, 235, 305, 12), ...arcPts(32, 305, 235, 12)], -4, 4, { bevel: .8 })); // kapak kaburgası
  rodG.push(G.extrude([[-24, 22.5], [-13, 29.5], [0, 28.5], [13, 29.5], [24, 22.5], [16.5, 44], [-16.5, 44]], -8.6, 8.6, { bevel: 1.4 }));
  const w0 = 17.5, w1 = 11.5, xw = y => w0 + (w1 - w0) * (y - 34) / 94;
  for (const s of [-1, 1]) rodG.push(G.extrude([[s * xw(34), 34], [s * xw(128), 128], [s * (xw(128) - 3.6), 128], [s * (xw(34) - 4.6), 34]], -8, 8, { bevel: 1.2 }));
  rodG.push(G.extrude([[-13.5, 38], [13.5, 38], [8.5, 126], [-8.5, 126]], -2.6, 2.6));
  rodG.push(G.extrude([[-12, 122], [12, 122], [14, L - 8], [9, L - 13], [-9, L - 13], [-14, L - 8]], -8, 8, { bevel: 1.2 }));
  rodG.push(G.extrude(arcPts(16.5, 0, 352.5, 48), -10, 10, { bevel: 1.2, holes: [{ x: 0, y: 0, r: 13 }] }).translate(0, L, 0));
  const shells = [zl([[26.4, -10.5], [26.8, -10.5], [26.8, 10.5], [26.4, 10.5], [25.05, 8.5], [25.05, -8.5]], 48), G.ring([0, L, -10.2], [0, L, 10.2], 13, 11.03, 40)];
  const rodBolts = [-1, 1].map(s => G.bolt([s * 29.3, -12.4, 0], [0, -1, 0], 6.4, { flange: false, hex: false, h: 4.4 }));
  const rodGeo = G.merge(rodG), shellGeo = G.merge(shells), rbGeo = G.merge(rodBolts);

  // ---------------- PİSTON (yerel: pim merkezi orijin, +Y taca) ----------------
  const R = S.BORE / 2 - .075, CH = S.PISTON_CH;
  const yl = (pts, seg = 72) => G.lathe(pts, seg, true);
  const belt = yl([[37, 12], [R, 12], [R, 14.8], [40.4, 14.8], [40.4, 17.8], [R, 17.8], [R, 20.3], [40.4, 20.3], [40.4, 21.9], [R, 21.9], [R, 23.9], [40.4, 23.9], [40.4, 25.3], [R, 25.3], [R, 26.05], [0, 26.05], [0, 20], [33, 19]]);
  const sector = (a0, a1, ro, ri) => [...arcPts(ro, a0, a1, 20), ...arcPts(ri, a1, a0, 20)];
  // ekstrüzyonu XZ düzlemine yatır (derinlik -> y)
  const vert = (pts, y0, y1, bevel = .7) => G.at(G.extrude(pts, -y1, -y0, { bevel }), 0, 0, 0, PI / 2);
  const body = [belt, vert(sector(-44, 44, R, R - 2.8), -S.PISTON_SKIRT, 12.3), vert(sector(144, 216, R, R - 2.8), -S.PISTON_SKIRT + 2, 12.3),
    vert(sector(-40, 40, R - .5, R - 3.5), 8, 12.5), vert(sector(147, 213, R - .5, R - 3.5), 8, 12.5)];
  const panel = [[-33.5, 13], [-20, 19.6], [20, 19.6], [33.5, 13], [33.5, -4], [22, -10], [14, -14.5], [-14, -14.5], [-22, -10], [-33.5, -4]];
  for (const s of [-1, 1]) {
    body.push(G.extrude(panel, s > 0 ? 21 : -25, s > 0 ? 25 : -21, { bevel: .9, holes: [{ x: 0, y: 0, r: 11.05 }] }));
    body.push(G.ring([0, 0, s * 11.5], [0, 0, s * 29], 16, 11.05, 40));
    body.push(G.extrude([[-7, 9], [7, 9], [10, 20.5], [-10, 20.5]], s > 0 ? 12 : -22, s > 0 ? 22 : -12, { bevel: .8 }));
  }
  const bodyGeo = G.merge(body);
  // taç: hafif çanak + 4 içbükey supap cebi (banka aynalaması: 180° Y dönüşü)
  const crown0 = (() => {
    const slab = yl([[0, 26], [R, 26], [R, CH - .8], [R - .8, CH], [34, CH], [26, CH - .9], [0, CH - 1.5]]);
    const tools = [];
    for (const k of ['I', 'E']) { const v = S.VALVE[k], r = v.d / 2 + 1.1, t = v.tilt * D, x = K.out(0) * v.u, rz = -K.out(0) * t;
      for (const s of [-1, 1]) tools.push(G.at(G.lathe([[0, 0], [r * .55, .1], [r * .85, .5], [r, 1.4], [r, 14], [0, 14]], 48, true), x, CH - 2.6, s * v.dz, 0, 0, rz)); }
    return G.sub(slab, G.merge(tools));
  })();
  const crownGeo = [crown0, crown0.clone().rotateY(PI)];
  const ringsG = [];
  for (const [y0, y1] of [[24.05, 25.15], [20.45, 21.75]]) ringsG.push(vert(sector(2, 358, 43.98, 40.7), y0, y1, .2));
  for (const [y0, y1] of [[14.95, 15.7], [16.9, 17.65]]) ringsG.push(vert(sector(2, 358, 43.98, 41), y0, y1, .15));
  ringsG.push(vert(sector(4, 356, 42.6, 40.6), 15.75, 16.85, 0));
  const pinG = [G.ring([0, 0, -26.8], [0, 0, 26.8], S.WRIST_D / 2, 6.8, 40)];
  for (const s of [-1, 1]) pinG.push(G.extrude(sector(105, 435, 11.7, 9.4), s > 0 ? 27 : -28.2, s > 0 ? 28.2 : -27));
  const ringGeo = G.merge(ringsG), pinGeo = G.merge(pinG);

  // ---------------- ÖRNEKLEME (banka başına) ----------------
  const banks = [0, 1].map(b => {
    const bank = new THREE.Group(); bank.rotation.z = K.bankRot(b); root.add(bank);
    const cyls = CYL.filter(c => c.bank === b).map(c => c.i);
    const inst = (g, m) => { const o = new THREE.InstancedMesh(g, m, 4); o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); o.frustumCulled = false; o.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 100, 0), 420); return o; };
    const rods = [inst(rodGeo, M.rod), inst(shellGeo, M.bronze), inst(rbGeo, M.boltBlack)];
    const pist = [inst(bodyGeo, M.piston), inst(crownGeo[b], M.pistonCrown), inst(ringGeo, M.ring), inst(pinGeo, M.polished)];
    const rg = new THREE.Group(), pg = new THREE.Group(); rods.forEach(o => rg.add(o)); pist.forEach(o => pg.add(o));
    const yan = b ? 'sol' : 'sağ';
    bank.add(reg(rg, { id: 'biyel', ad: 'Biyel (I-kesit)', layer: 'krank', guven: 'tahmin', patla: [0, 110, 0],
      bilgi: `I-kesitli dövme biyel (${yan} banka): eksen arası 143 mm, iki cıvatalı büyük baş kapağı, yatak zarları ve bronz küçük baş burcu.` }));
    bank.add(reg(pg, { id: 'piston', ad: 'Piston ve segmanlar', layer: 'krank', guven: 'tahmin', patla: [0, 250, 0],
      bilgi: `88 mm kısa etekli yarış pistonu (${yan} banka): 2 kompresyon + 1 yağ segmanı, 4 supap cebi, içi boş 22 mm pim. Sıkıştırma oranı 9,5:1.` }));
    return { cyls, rods, pist, rg, pg };
  });
  const o = new THREE.Object3D();
  const update = st => {
    const a = K.crankRot(st.theta);
    for (let i = 0; i < spins.length; i++) {
      const sp = spins[i];
      if (!sp.parent || sp.parent.visible) sp.rotation.z = a;
    }
    for (let b = 0; b < 2; b++) {
      const bk = banks[b], doRods = bk.rg.visible, doPist = bk.pg.visible;
      if (!doRods && !doPist) continue;
      for (let j = 0; j < 4; j++) {
        const c = st.cyl[bk.cyls[j]];
        if (doRods) {
          const al = c.alpha, s = Math.sin(al * D);
          o.position.set(-S.R * s, S.R * Math.cos(al * D), c.z);
          o.rotation.set(0, 0, K.rodRot(al));
          o.updateMatrix();
          for (let k = 0; k < 3; k++) bk.rods[k].setMatrixAt(j, o.matrix);
        }
        if (doPist) {
          o.position.set(0, c.h, c.z);
          o.rotation.set(0, 0, 0);
          o.updateMatrix();
          for (let k = 0; k < 4; k++) bk.pist[k].setMatrixAt(j, o.matrix);
        }
      }
      if (doRods) for (let k = 0; k < 3; k++) bk.rods[k].instanceMatrix.needsUpdate = true;
      if (doPist) for (let k = 0; k < 4; k++) bk.pist[k].instanceMatrix.needsUpdate = true;
    }
  };
  return { root, update };
}
