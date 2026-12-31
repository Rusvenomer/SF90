// Silindir kafaları, supap mekanizması, eksantrikler, külbütör kapakları, yakıt ve ateşleme (F154 FA, DOHC 32 supap).
// Banka-yerel eksenler: x = out*u, y = v (silindir ekseni), z = dünya z. Ölçüler mm.
export function build({ THREE, S, K, G, M, CYL, st, app, reg, mesh }) {
  const root = new THREE.Group(), D = Math.PI / 180;
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z), RR = S.CAM.rollerR, BASE = S.CAM.baseR, RT = 6, KINDS = ['I', 'E'];
  const SEAT_T = 59;                       // yay oturma yüzeyi: supap ekseni boyunca tabladan uzaklık
  const CW = 9;                            // kam lobu genişliği
  const SB = { flange: false };            // küçük cıvata: pul flanşsız (üçgen tasarrufu)

  // ---------- kinematik ön hesap (her banka, her supap tipi) ----------
  function train(b, kind) {
    const out = K.out(b), v = S.VALVE[kind], [su, cv] = K.valveAxis(kind), ax = out * su, ay = cv;
    const face = [out * v.u, v.v], tip = [face[0] + ax * v.len, face[1] + ay * v.len];
    const side = kind === 'I' ? -1 : 1, P = [tip[0] + out * side * 34, tip[1] - 1.5];
    const cam = [out * S.CAM[kind].u, S.CAM[kind].v];
    const rx = tip[0] + ax * RT - P[0], ry = tip[1] + ay * RT - P[1];      // pabuç merkezi (pivota göre)
    const phiOf = L => { let f = 0; for (let i = 0; i < 6; i++) { const c = Math.cos(f), s = Math.sin(f);
      const e = (P[0] + c * rx - s * ry - tip[0]) * ax + (P[1] + s * rx + c * ry - tip[1]) * ay - RT + L;
      const d = (-s * rx - c * ry) * ax + (c * rx - s * ry) * ay; f -= e / d; } return f; };
    // makara merkezi: kapalıyken kamdan baseR+RR, tam açıkken + lift/ratio uzakta olacak şekilde çöz
    const place = s => { const u = P[0] - out * side * s, du = u - cam[0]; return [u - P[0], cam[1] - Math.sqrt((BASE + RR) ** 2 - du * du) - P[1]]; };
    const distAt = (q, L) => { const f = phiOf(L), c = Math.cos(f), s = Math.sin(f); return Math.hypot(P[0] + c * q[0] - s * q[1] - cam[0], P[1] + s * q[0] + c * q[1] - cam[1]); };
    let lo = 12, hi = 30; const want = BASE + RR + v.lift / S.CAM.ratio;
    for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; distAt(place(m), v.lift) < want ? lo = m : hi = m; }
    const q = place((lo + hi) / 2);
    const rollerAt = (L, o = [0, 0]) => { const f = phiOf(L), c = Math.cos(f), s = Math.sin(f); o[0] = P[0] + c * q[0] - s * q[1]; o[1] = P[1] + s * q[0] + c * q[1]; return o; };
    const rm = rollerAt(v.lift), contact = Math.atan2(rm[1] - cam[1], rm[0] - cam[0]);
    // kam profili: K.camRadius yasasına göre hareket eden makaranın iç zarfı (burun yerel 0 rad)
    const N = 720, pit = [];
    for (let i = 0; i < N; i++) { const beta = i / N * 360 - 180, L = K.lift(kind, K.liftCenter(kind) + 2 * beta), r = rollerAt(L);
      let d = Math.atan2(r[1] - cam[1], r[0] - cam[0]) - contact; const a = -beta * D + d, R = Math.hypot(r[0] - cam[0], r[1] - cam[1]); pit.push([Math.cos(a) * R, Math.sin(a) * R]); }
    const prof = pit.map((p, i) => { const a = pit[(i + N - 1) % N], c = pit[(i + 1) % N]; let nx = -(c[1] - a[1]), ny = c[0] - a[0]; const l = Math.hypot(nx, ny); nx /= l; ny /= l; if (nx * p[0] + ny * p[1] > 0) { nx = -nx; ny = -ny; } return [p[0] + nx * RR, p[1] + ny * RR]; });
    return { b, out, kind, v, ax, ay, face, tip, P, cam, q, phiOf, rollerAt, contact, prof, rot: -Math.atan2(ax, ay), dz: v.dz };
  }
  const trains = [0, 1].map(b => ({ I: train(b, 'I'), E: train(b, 'E') }));

  // ---------- geometri yardımcıları ----------
  const axisQ = (x, y) => new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), V3(x, y, 0).normalize());
  const along = (g, o, dir, z) => { g.applyQuaternion(axisQ(...dir)); g.translate(o[0], o[1], z); return g; };  // +Y boyunca modellenen parçayı eksene yerleştir
  const ext = (pts, z0, z1, o) => G.extrude(pts, z0, z1, o);
  function chamber(out, z) {               // pentroof yanma odası: daire r=43, tavan iki eğik düzlem
    const VI = S.VALVE.I, VE = S.VALVE.E, eI = Math.tan(-VI.tilt * D), eE = Math.tan(VE.tilt * D), R = 43, roof = u => Math.min(225 + eI * (u - VI.u), 225 - eE * (u - VE.u));
    const apex = VI.u + eE * (VE.u - VI.u) / (eI + eE);
    const us = [...Array.from({ length: 19 }, (_, i) => -R * Math.cos(i / 18 * Math.PI)), apex].sort((a, b) => a - b);
    const P = [], quad = (a, b, c, d) => P.push(...a, ...b, ...c, ...a, ...c, ...d);
    const pt = (u, s, top) => [out * u, top ? roof(u) : 209, z + s * Math.sqrt(Math.max(0, R * R - u * u))];
    for (let i = 0; i < us.length - 1; i++) { const a = us[i], b = us[i + 1];
      quad(pt(a, -1, 1), pt(a, 1, 1), pt(b, 1, 1), pt(b, -1, 1));
      quad(pt(a, -1, 0), pt(b, -1, 0), pt(b, 1, 0), pt(a, 1, 0));
      quad(pt(a, 1, 0), pt(b, 1, 0), pt(b, 1, 1), pt(a, 1, 1));
      quad(pt(a, -1, 1), pt(b, -1, 1), pt(b, -1, 0), pt(a, -1, 0)); }
    if (out < 0) for (let i = 0; i < P.length; i += 9) for (let k = 0; k < 3; k++) { const t = P[i + 3 + k]; P[i + 3 + k] = P[i + 6 + k]; P[i + 6 + k] = t; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); return g;
  }
  const plugAxis = out => [out * Math.sin(S.PLUG.tilt * D), Math.cos(S.PLUG.tilt * D)];
  const plugBase = out => [out * S.PLUG.u, S.PLUG.v];
  // eksantrik yatakları: her silindirin merkezinde bir, arkada bir (çizim 0012)
  const yatakZ = b => { const z = CYL.filter(c => c.bank === b).map(c => c.z); return [...z, z[3] + 57]; }, YW = 6.6, J = S.JOINT;

  // ---------- kafa dökümü ----------
  let headGeo0 = null, coverShell0 = null;
  function headGeo(b) {
    if (b === 1 && headGeo0) return headGeo0.clone().rotateY(Math.PI);
    const out = K.out(b), X = u => out * u, cz = CYL.filter(c => c.bank === b).map(c => c.z), T = trains[b];
    const prof = [[-80, 215], [74, 215], [79, 224], [79, 272], [93, 286], [93, J], [82, J], [82, 292], [-84, 292], [-84, J], [-96, J], [-96, 286], [-83, 272], [-83, 224]]; // dış duvar tabandan önce açılır: taban köşesi dışarı taşmasın
    const body = ext(prof.map(([u, v]) => [X(u), v]), -245, 245);
    // eksantrik yatak perdesi / alın duvarı: iki yarım yuva
    const arc = (cu, cv, r) => Array.from({ length: 9 }, (_, i) => { const a = Math.PI + i / 8 * Math.PI; return [cu + Math.cos(a) * r, cv + Math.sin(a) * r]; });
    const bulkPts = (top) => [[-86, 289], [86, 289], [86, J - .3], ...arc(S.CAM.E.u, J - .3, 16.4).reverse(), [S.CAM.E.u - 23, J - .3], [S.CAM.E.u - 25, top], [S.CAM.I.u + 25, top], [S.CAM.I.u + 23, J - .3], ...arc(S.CAM.I.u, J - .3, 16.4).reverse(), [-86, J - .3]].map(([u, v]) => [X(u), v]);
    const adds = [], web = [], well = [], tup = [], hla = [], zb = [cz[0] - 52, ...cz.map(z => z + 52)];
    for (const z of yatakZ(b)) web.push(ext(bulkPts(J - .4), z - YW, z + YW));
    // merkez kuyu: enjektör (çizim 0012, 0022); iç çapı O halkasından (29,87)
    for (const z of cz) well.push(G.cyl([X(S.INJ.u), 286, z], [X(S.INJ.u), J, z], S.WELL_R, S.WELL_R, 36));
    // buji kovanı egzoz yanından girer (çizim 0021)
    for (const z of cz) tup.push(along(G.cyl([0, 60, 0], [0, 118, 0], 14.5, 13, 24), plugBase(out), plugAxis(out), z));
    web.push(ext(bulkPts(338), -244.6, -236), ext(bulkPts(338), 236, 244.6));
    for (const z of cz) {
      for (const [u0, u1, v0, v1, w] of [[-82, -74, 235, 287, 31], [74, 82, 231, 279, 29]]) { const g = G.rbox(u1 - u0, v1 - v0, 2 * w, 3.6, 1); adds.push(G.at(g, X((u0 + u1) / 2), (v0 + v1) / 2, z)); }
      for (const kind of KINDS) for (const s of [-1, 1]) { const t = T[kind]; hla.push(G.cyl([t.P[0], 287, z + s * t.dz], [t.P[0], t.P[1] - 13, z + s * t.dz], 9, 8.2, 16)); }
    }
    for (const z of zb) for (const sd of [-1, 1]) adds.push(ext([[X(sd * 76), 222], [X(sd * 81), 224], [X(sd * 85), 236], [X(sd * 85), 286], [X(sd * 76), 286]], z - 4.5, z + 4.5));
    let g = body; for (const l of [adds, web, well, hla, tup]) g = G.add(g, G.merge(l));
    const c1 = [], c2 = [], c3 = [], c4 = [], c5 = [];
    for (const z of cz) {
      c1.push(chamber(out, z));                                                   // yanma odası
      for (const [u0, v0, u1, v1] of [[-70, 225, -49, 240], [-30, 263, -13, 282], [48, 222, 72, 236], [38, 270, 72, 284]])   // su ceketi
        c1.push(ext([[X(u0), v0 + 3], [X(u0 + 4), v0], [X(u1 - 4), v0], [X(u1), v0 + 4], [X(u1), v1 - 4], [X(u1 - 4), v1], [X(u0 + 4), v1], [X(u0), v1 - 4]], z - 33, z + 33, { bevel: 3 }));
      for (const kind of KINDS) for (const s of [-1, 1]) {                        // Y portun iki kolu
        const t = T[kind], I = kind === 'I', r0 = t.v.d / 2 - 2.3, F = [t.face[0], t.face[1]];
        const p = (d, zz) => V3(F[0] + t.ax * d, F[1] + t.ay * d, z + s * zz);
        const pts = I ? [p(-5, t.dz), p(8, t.dz), V3(X(-35), 249, z + s * 17), V3(X(-58), 261, z + s * 12.5), V3(X(-79), 262, z + s * 11)]
          : [p(-5, t.dz), p(8, t.dz), V3(X(37), 247, z + s * 14), V3(X(58), 254.5, z + s * 10.5), V3(X(79), 255, z + s * 9.5)];
        const r1 = I ? 10.5 : 8.8;
        c2.push(G.pipe(pts, q => q < .25 ? r0 : r0 + (r1 - r0) * Math.min(1, (q - .25) / .55), 0, { seg: 12, rad: 14 }));
        c4.push(along(G.lathe([[0, 8], [5.4, 8], [5.4, SEAT_T], [12.6, SEAT_T], [12.6, 92], [0, 92]], 14), F, [t.ax, t.ay], z + s * t.dz));
      }
      c3.push(G.cyl([X(-61), 262, z], [X(-83.3), 262.13, z], 19, S.PORT_I.r, 28), G.cyl([X(61), 255, z], [X(83.4), 255.17, z], 16.5, S.PORT_E.r, 28));
      c3.push(G.at(G.lathe([[0, 221], [4.1, 221], [4.1, 256], [8.6, 256], [8.6, 306], [15, 308], [15, 350], [0, 350]], 28), X(S.INJ.u), 0, z));
      c5.push(along(G.lathe([[0, -6], [5.9, -6], [5.9, 20], [9.6, 20], [9.6, 122], [0, 122]], 20), plugBase(out), plugAxis(out), z));
    }
    for (const c of [c1, c3, c5, c2, c4]) g = G.sub(g, G.merge(c));
    const boxed = G.boxUV(g);
    if (b === 0) headGeo0 = boxed;
    return boxed;
  }

  // ---------- döküm dış detayları: ön alın ve yan yüz bandı ----------
  function endDetails(b) {
    const out = K.out(b), X = u => out * u, cz = CYL.filter(c => c.bank === b).map(c => c.z), F = -245;
    const cast = [], mach = [], iron = [], blk = [];
    const rib = (u0, v0, u1, v1, w = 5, d = 4.5) => cast.push(G.kab([[X(u0), v0, F + .4], [X(u1), v1, F + .4]], w * .62, d + .4, [0, 0, -1]));
    const bossF = (u, v, r, d) => { cast.push(G.bos([X(u), v, F + .3], [X(u), v, F - d], r, r - 1, 3.5)); mach.push(G.cyl([X(u), v, F - d], [X(u), v, F - d - .5], r - 1.4, r - 1.4, 16)); iron.push(G.bolt([X(u), v, F - d - .5], [0, 0, -1], r * .8)); };
    // çerçeve ve çapraz kaburgalar
    rib(-70, 222, 70, 222, 6); rib(-77, 232, -77, 288); rib(77, 232, 77, 288); rib(-77, 288, -86, 338); rib(77, 288, 86, 338); rib(-48, 300, 40, 300, 6, 5.5);
    rib(-70, 226, -20, 298); rib(70, 226, 20, 298); rib(0, 226, 0, 250); rib(-30, 303, -30, 332); rib(30, 303, 30, 332); rib(-30, 332, 30, 332);
    for (const [u, v] of [[-72, 228], [72, 228], [-77, 290], [77, 290], [-30, 332], [30, 332]]) bossF(u, v, 8, 7);
    // kör tapalar (su ceketi maça delikleri)
    const welch = (u, v, r) => { cast.push(G.ring([X(u), v, F + 1], [X(u), v, F - 4], r + 4, r, 24)); mach.push(G.cyl([X(u), v, F + 1], [X(u), v, F - 1.6], r, r, 24), G.cyl([X(u), v, F - 1.6], [X(u), v, F - 2.8], r * .65, r * .55, 24)); };
    welch(-40, 248, 13); welch(40, 248, 13); welch(0, 272, 17);
    // egzoz eksantriği ön kapakçığı
    const cu = S.CAM.E.u - 1, cv = S.CAM.E.v;
    mach.push(G.cyl([X(cu), cv, F + 1], [X(cu), cv, F - 6], 22, 22, 32), G.cyl([X(cu), cv, F - 6], [X(cu), cv, F - 10], 14, 12, 24));
    for (let i = 0; i < 3; i++) { const a = Math.PI / 2 + i * Math.PI * 2 / 3; iron.push(G.bolt([X(cu + Math.cos(a) * 17.5), cv + Math.sin(a) * 17.5, F - 6], [0, 0, -1], 5, SB)); }
    // kaldırma kulağı (çelik sac, iki cıvata)
    const eye = [[58, 254], [84, 252], [104, 268], [108, 290], [100, 300], [88, 298], [80, 282], [58, 278]].map(([u, v]) => [X(u), v]);
    iron.push(G.extrude(eye, F - 13, F - 7, { holes: [{ x: X(97), y: 286, r: 6 }], bevel: 1, seg: 16 }));
    for (const u of [63, 75]) { cast.push(G.cyl([X(u), 266, F + 1], [X(u), 266, F - 7], 7.5, 7, 16)); iron.push(G.bolt([X(u), 266, F - 13], [0, 0, -1], 7, SB)); }
    // su sıcaklık sensörü
    cast.push(G.cyl([X(-56), 270, F + 1], [X(-56), 270, F - 6], 10, 9, 20)); iron.push(G.cyl([X(-56), 270, F - 6], [X(-56), 270, F - 12], 8, 8, 6));
    blk.push(G.cyl([X(-56), 270, F - 12], [X(-56), 270, F - 22], 5.5, 5.5, 14), G.at(G.rbox(12, 13, 9, 2, 1), X(-56), 273, F - 24));
    // yan yüz bandı: yağ galerisi, dikey kaburgalar, tapalar (egzoz yanı manifold için daha alçak)
    for (const sd of [-1, 1]) {
      const h = sd < 0 ? 1 : .6, U = d => X(sd * (91 + d * h));
      if (sd < 0) cast.push(G.cyl([U(0), 316, -243], [U(0), 316, 243], 5.5 * h + 1, 5.5 * h + 1, 16));
      if (sd < 0) for (const e of [-1, 1]) iron.push(G.cyl([U(0), 316, e * 243], [U(0), 316, e * 248], 5.5, 5.5, 6));
      for (const z of [cz[0] - 52, ...cz.map(z => z + 52)]) { const zc = Math.max(-240, Math.min(240, z));
        cast.push(G.at(G.rbox(7 * h + 2, 40, 8, 2, 1), U(1), 325, zc), G.cyl([X(sd * 89), 334, zc], [X(sd * 89), 345, zc], 5.5, 7.2, 14)); }
      for (const z of cz) {
        if (sd > 0) continue;
        cast.push(G.ring([U(-2), 331, z], [U(3.5), 331, z], 11.5, 8, 20)); mach.push(G.cyl([U(-2), 331, z], [U(1.5), 331, z], 8, 8, 20));
        for (const e of [-1, 1]) cast.push(G.kab([[U(.4), 317, z + e * 12], [U(.4), 343, z + e * 40]], 2.4, 3.4 * h, [sd * out, 0, 0]));
        if (sd < 0) for (const e of [-26, 26]) { cast.push(G.cyl([U(-2), 303, z + e], [U(3), 303, z + e], 6.5, 6, 14)); iron.push(G.bolt([U(3), 303, z + e], [sd * out, 0, 0], 5, SB)); }
      }
    }
    return [mesh(G.boxUV(G.merge(cast)), M.h.alu), mesh(G.merge(mach), M.h.aluMach), mesh(G.merge(iron), M.h.celik), mesh(G.merge(blk), M.h.plastic)];
  }

  // ---------- külbütör kapağı ----------
  function coverGeo(b) {
    const out = K.out(b), X = u => out * u, cz = CYL.filter(c => c.bank === b).map(c => c.z);
    let shell;
    if (b === 1 && coverShell0) {
      shell = coverShell0.clone().rotateY(Math.PI);
    } else {
      const M2 = l => l.map(([u, v]) => [X(u), v]);
      const outer = ext(M2([[-93, 345], [93, 345], [93, 353], [89, 357], [88, 376], [82, 389], [69, 391], [60, 381.5], [-30, 381.5], [-40, 391], [-80, 392], [-88, 378], [-89, 357], [-93, 353]]), -245, 245, { bevel: 4 });
      const inner = ext(M2([[-86, 335], [86, 335], [84.5, 375], [79.5, 385], [70, 386.5], [61, 377], [-31, 377], [-41, 386.5], [-78, 387.5], [-84, 376]]), -239, 239, { bevel: 2 });
      const holes = [];
      for (const z of cz) holes.push(G.cyl([X(S.INJ.u), 365, z], [X(S.INJ.u), 400, z], 12.5));
      for (const [k, v] of [['I', S.CAM.I], ['E', S.CAM.E]]) for (const e of [-1, 1]) holes.push(G.cyl([X(v.u), v.v, e * 225], [X(v.u), v.v, e * 260], 17.6));
      shell = G.sub(G.sub(outer, inner), G.merge(holes));
      if (b === 0) coverShell0 = shell;
    }
    const add = [shell];
    for (const [u, v, len] of [[-52, 391.8, 420], [-66, 392.2, 440], [-78, 392, 420], [75, 390.4, 430]]) add.push(G.at(G.rbox(5, 4.4, len, 2, 1), X(u), v, 0));
    const zr = [cz[0] - 52, ...cz.map(z => z + 52)];
    for (const z of zr) { add.push(G.at(G.rbox(86, 4.6, 7, 2, 1), X(14), 382, z), G.at(G.rbox(3.6, 4, 40, 1.6, 1), X(30), 382, z + (z > cz[3] ? -20 : 20)));
      for (const sd of [-1, 1]) add.push(G.cyl([X(sd * 90), 345, z], [X(sd * 90), 358, z], 7.5, 6.8, 16)); }
    for (const z of cz) { add.push(G.ring([X(S.INJ.u), 380.5, z], [X(S.INJ.u), 386, z], 17, 12.5, 36));
      for (const s of [-1, 1]) add.push(G.at(G.rbox(28, 3.4, 4, 1.5, 1), X(-60), 391.2, z + s * 21, 0, 0, out * .02)); }
    const bolts = [], isl = [], conta = [];
    for (const z of zr) for (const sd of [-1, 1]) { isl.push(G.cyl([X(sd * 90), 357.8, z], [X(sd * 90), 358.5, z], 6.7, 6.7, 18)); bolts.push(G.bolt([X(sd * 90), 358.5, z], [0, 1, 0], 6.2)); }
    for (const e of [-1, 1]) for (const [u, v] of [[-34, 383.4], [44, 381.5]]) { add.push(G.bos([X(u), v - 3, e * 232], [X(u), v + 3.5, e * 232], 8.5, 7.6, 3)); isl.push(G.cyl([X(u), v + 3.4, e * 232], [X(u), v + 4, e * 232], 6.9, 6.9, 18)); bolts.push(G.bolt([X(u), v + 4, e * 232], [0, 1, 0], 6)); }
    // boyadan sonra frezelenmiş çıplak alüminyum nervür sırtları
    for (const [u, v, len] of [[-52, 394, 416], [-66, 394.4, 436], [-78, 394.2, 416], [75, 392.6, 426]]) isl.push(G.at(G.rbox(3.3, .9, len, .35, 1), X(u), v, 0));
    // kapak contası: kafa ile kapak arasından taşan siyah lastik hat
    for (const sd of [-1, 1]) conta.push(G.at(new THREE.BoxGeometry(1.4, 2.2, 488), X(sd * 92.6), 345, 0), G.at(new THREE.BoxGeometry(184, 2.2, 1.4), 0, 345, sd * 244.6));
    for (const z of cz) conta.push(G.ring([X(S.INJ.u), 374.6, z], [X(S.INJ.u), 377, z], 12.7, 4.7, 28), G.ring([X(S.INJ.u), 376.6, z], [X(S.INJ.u), 378.6, z], 12.7, 10.6, 28)); // enjektör kuyusu toz contası
    return { red: G.boxUV(G.merge(add)), bolts: G.merge(bolts), isl: G.merge(isl), conta: G.merge(conta) };
  }

  // ---------- hareketli supap parçaları ----------
  function valveGeo(kind) {
    const v = S.VALVE[kind], R = v.d / 2, L = v.len, r = v.stem / 2;
    return G.lathe([[0, .9], [R * .55, .9], [R * .72, 0], [R - .6, 0], [R, .6], [R, 1.8], [R - 2.4, 4], [R * .66, 5.6], [R * .44, 8], [R * .29, 11.5], [r + 1.1, 16], [r + .25, 21], [r, 28], [r, L - 7.5], [r - .9, L - 7], [r - .9, L - 5], [r, L - 4.5], [r, L - .7], [r - .7, L], [0, L]], 18);
  }
  const springGeo = () => { const h = 37, turns = 6, pts = []; for (let i = 0; i <= 52; i++) { const t = i / 52, a = t * turns * Math.PI * 2, e = .1;
    const y = t < e ? t * .55 : t > 1 - e ? 1 - (1 - t) * .55 : e * .55 + (t - e) / (1 - 2 * e) * (1 - e * 1.1); pts.push(V3(Math.cos(a) * 9.1, 1.6 + y * (h - 3.2), Math.sin(a) * 9.1)); } return G.pipe(pts, 1.6, 0, { seg: 52, rad: 5 }); };
  const retainerGeo = () => G.merge([G.lathe([[3.4, 0], [6.8, 0], [7.4, 1.6], [10.8, 2.2], [10.8, 4], [7, 4.6], [5.2, 6.2], [4.1, 6.2], [3.1, 2]], 12, true), G.lathe([[2.2, 4], [4.1, 6.2], [3.8, 7.4], [2.9, 7.4]], 8, true)]);

  function rockerGeo(t) {                  // pivot orijinde; iki yan sac + köprüler
    const rt = [t.tip[0] + t.ax * RT - t.P[0], t.tip[1] + t.ay * RT - t.P[1]], q = t.q;
    const circles = [[0, 0, 7.4], [q[0], q[1], 5.6], [rt[0], rt[1], RT - .2]], pts = [];
    for (const [x, y, r] of circles) for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; pts.push([x + Math.cos(a) * r, y + Math.sin(a) * r]); }
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), half = l => { const h = []; for (const p of l) { while (h.length > 1 && cr(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p); } h.pop(); return h; };
    const hull = [...half(pts), ...half(pts.slice().reverse())];
    const plate = z => ext(hull, z - 1.3, z + 1.3, { holes: [{ x: q[0], y: q[1], r: 2.6 }], seg: 6 });
    return G.merge([plate(-6.5), plate(6.5), G.cyl([rt[0], rt[1], -7], [rt[0], rt[1], 7], RT, RT, 14), G.cyl([0, 0, -7], [0, 0, 7], 6.4, 6.4, 12), G.cyl([q[0], q[1], -8.6], [q[0], q[1], 8.6], 2.5, 2.5, 8)]);
  }
  const rollerGeo = () => { const g = [G.lathe([[3.2, -4.6], [RR - .5, -4.6], [RR, -4.1], [RR, 4.1], [RR - .5, 4.6], [3.2, 4.6]], 16, true)]; g[0].rotateX(Math.PI / 2);
    for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2; for (const z of [-4.6, 4.6]) g.push(G.cyl([Math.cos(a) * 4.5, Math.sin(a) * 4.5, z - .25], [Math.cos(a) * 4.5, Math.sin(a) * 4.5, z + .25], .9, .9, 4)); } return G.merge(g); };

  // ---------- eksantrik mili ----------
  function camGeo(t) {
    const cyl = CYL.filter(c => c.bank === t.b), l = [], zr = yatakZ(t.b);
    const zmin = t.kind === 'I' ? -276 : -238;
    l.push(G.ring([0, 0, -238], [0, 0, 250], 11.5, 6.5, 20));
    if (t.kind === 'I') {                   // ön uç: yüksek basınç pompasının üçlü kamı
      l.push(G.ring([0, 0, zmin], [0, 0, -237], 8, 3.5, 24));
      const tri = []; for (let i = 0; i < 90; i++) { const a = i / 90 * Math.PI * 2, r = 11 + 1.4 * Math.cos(3 * a); tri.push([Math.cos(a) * r, Math.sin(a) * r]); }
      l.push(ext(tri, -272, -258, { bevel: 1, holes: [{ x: 0, y: 0, r: 7.5 }] }));
    }
    for (const z of zr) l.push(G.ring([0, 0, z - YW - .8], [0, 0, z + YW + .8], 16, 10, 24));
    l.push(G.ring([0, 0, 238], [0, 0, 250], 17, 6.5, 36));
    for (const c of cyl) {
      const a = K.lobeAngle(c, t.kind, t.contact), ca = Math.cos(a), sa = Math.sin(a);
      const pts = t.prof.filter((_, i) => i % 6 === 0).map(([x, y]) => [x * ca - y * sa, x * sa + y * ca]);
      for (const s of [-1, 1]) l.push(ext(pts, c.z + s * t.dz - CW / 2, c.z + s * t.dz + CW / 2, { holes: [{ x: 0, y: 0, r: 10.5 }], seg: 10 }));
      l.push(G.cyl([0, 0, c.z + 47], [0, 0, c.z + 57], 12.6, 12.6, 6));   // altı köşe tutma yüzeyi: silindirlerin arasında
    }
    return G.merge(l);
  }
  function capGeo(t) {
    const cyl = CYL.filter(c => c.bank === t.b), [x, y] = t.cam, caps = [], bolts = [];
    const pts = [[-22, 0], [-16.4, 0]]; for (let i = 1; i < 16; i++) { const a = Math.PI - i / 16 * Math.PI; pts.push([Math.cos(a) * 16.4, Math.sin(a) * 16.4]); }
    pts.push([16.4, 0], [22, 0], [22, 9], [17, 11], [13, 18], [6, 21.5], [-6, 21.5], [-13, 18], [-17, 11], [-22, 9]);
    for (const z of yatakZ(t.b)) { caps.push(ext(pts.map(([a, b]) => [x + a, y + b]), z - YW, z + YW), G.at(G.rbox(5, 3, 11, 1), x, y + 22.3, z));
      for (const s of [-1, 1]) bolts.push(G.bolt([x + s * 19.3, y + 9.6, z], [0, 1, 0], 4.6, { h: 4, flange: false })); }
    return { caps: G.boxUV(G.merge(caps)), bolts: G.merge(bolts) };
  }

  // ---------- montaj ----------
  const dyn = [], add = (bank, id, ad, layer, bilgi, guven, patla, ...items) => { const h = new THREE.Group(); h.add(...items); bank.add(reg(h, { id, ad, layer, bilgi, guven, patla })); return h; };
  const inst = (g, m, n) => { const x = new THREE.InstancedMesh(g, m, n); x.frustumCulled = false; return x; };
  const gValve = { I: valveGeo('I'), E: valveGeo('E') }, gSpring = springGeo(), gRet = retainerGeo(), gRoller = rollerGeo();

  for (const b of [0, 1]) {
    const bank = new THREE.Group(); bank.rotation.z = K.bankRot(b); root.add(bank);
    const out = K.out(b), X = u => out * u, cyl = CYL.filter(c => c.bank === b), T = trains[b];

    add(bank, 'kafa', 'Silindir kafası', 'kafa', 'Alüminyum alaşım döküm: pentroof yanma odaları, Y biçimli emme/egzoz portları ve su ceketi. Emme V tarafında, egzoz dışta.', 'tahmin', [0, 80, 0], mesh(headGeo(b), M.h.alu), ...endDetails(b));
    const cv = coverGeo(b);
    // enjektör kuyuları dar ama içi görünür: iç yüz ayıklayıcısı ağızlarını açık saysın
    for (const c of cyl) for (let v = 335; v < 405; v += 6) for (const [p, q] of [[0, 0], [8, 0], [-8, 0], [0, 8], [0, -8]]) { const r = K.bankRot(b), x = X(S.INJ.u) + p; (app.kuyu ??= []).push([x * Math.cos(r) - v * Math.sin(r), x * Math.sin(r) + v * Math.cos(r), c.z + q]); }
    add(bank, 'kulbutor-kapagi', 'Külbütör kapağı', 'kafa', 'Kırmızı krinkıl boyalı kapak; bobin ve enjektör kuyuları ortada. Ferrari’nin kırmızı kapak geleneği.', 'foto', [0, 330, 0], mesh(cv.red, M.h.red), mesh(cv.bolts, M.h.celik), mesh(cv.isl, M.h.aluMach), mesh(cv.conta, M.h.rubber));

    // supap yuvaları, kılavuzlar, yay altlıkları, hidrolik iticiler
    const seats = [], guides = [], hla = [];
    for (const c of cyl) for (const k of KINDS) for (const s of [-1, 1]) {
      const t = T[k], R = t.v.d / 2, z = c.z + s * t.dz, put = g => along(g, t.face, [t.ax, t.ay], z);
      seats.push(put(G.lathe([[R - 2.2, .15], [R - .7, .15], [R + .35, 1.8], [R + 1.8, 1.8], [R + 1.8, 6], [R - 1.4, 6], [R - 2.3, 3]], 16, true)));
      guides.push(put(G.lathe([[3.05, 30], [4.6, 30], [5.4, 33], [5.4, 62], [4.2, 63], [4.2, 67], [3.05, 67]], 10, true)), put(G.lathe([[5.5, SEAT_T], [12.4, SEAT_T], [12.4, SEAT_T + 1.6], [5.5, SEAT_T + 1.6]], 14, true)), put(G.lathe([[3, 66], [4.6, 66], [4.6, 70], [3.4, 71], [3, 71]], 8, true)));
      hla.push(G.cyl([t.P[0], 298, z], [t.P[0], t.P[1] - 9, z], 7, 7, 12), G.cyl([t.P[0], t.P[1] - 9, z], [t.P[0], t.P[1] - 6, z], 4.6, 4.6, 10), G.cyl([t.P[0], t.P[1] - 6, z], [t.P[0], t.P[1], z], 4, 4, 10), G.at(new THREE.SphereGeometry(4.6, 10, 6), t.P[0], t.P[1], z));
    }
    add(bank, 'supap-yuvasi', 'Supap yuvası ve kılavuzu', 'supap', 'Sinter çelik oturma halkaları ve bronz kılavuzlar; supabın ısısını kafaya iletir.', 'tahmin', [0, 80, 0], mesh(G.merge(seats), M.copper), mesh(G.merge(guides), M.bronze));

    const vm = { I: inst(gValve.I, M.valveI, 8), E: inst(gValve.E, M.valveE, 8) }, sm = inst(gSpring, M.spring, 16), rm = inst(gRet, M.steel, 16);
    add(bank, 'supap', 'Supaplar ve yaylar', 'supap', `Silindir başına 4 supap: emme Ø${S.VALVE.I.d} mm / ${S.VALVE.I.lift} mm, egzoz Ø${S.VALVE.E.d} mm / ${S.VALVE.E.lift} mm lift. Yaylar supabı kama bağlı tutar.`, 'tahmin', [0, 140, 0], vm.I, vm.E, sm, rm);
    const rk = { I: inst(rockerGeo(T.I), M.steelDark, 8), E: inst(rockerGeo(T.E), M.steelDark, 8) }, ro = inst(gRoller, M.journal, 16);
    add(bank, 'kulbutor', 'Makaralı parmak külbütör', 'supap', 'İğne yataklı makara sürtünmeyi düşürür; dış uçtaki hidrolik itici supap boşluğunu kendiliğinden sıfırlar.', 'tahmin', [0, 180, 0], rk.I, rk.E, ro, mesh(G.merge(hla), M.brushed));

    const cams = {};
    for (const k of KINDS) {
      const t = T[k], g = new THREE.Group(); g.position.set(t.cam[0], t.cam[1], 0); const spin = new THREE.Group(); spin.add(mesh(camGeo(t), M.steel)); g.add(spin); cams[k] = spin;
      bank.add(reg(g, { id: k === 'I' ? 'eksantrik-emme' : 'eksantrik-egzoz', ad: (k === 'I' ? 'Emme' : 'Egzoz') + ' eksantrik mili', layer: 'zamanlama', bilgi: 'İçi boş mil, krankın yarı hızında döner; fazlayıcı ile zamanlaması sürekli değiştirilir.', guven: 'tahmin', patla: [0, 230, 0] }));
    }
    const ci = capGeo(T.I), ce = capGeo(T.E);
    add(bank, 'yatak-kapagi', 'Eksantrik yatak kapakları', 'zamanlama', 'Her eksantrik beş yatakta taşınır; kapaklar ikişer cıvatayla kafaya bağlanır.', 'tahmin', [0, 270, 0], mesh(G.merge([ci.caps, ce.caps]), M.h.aluMach), mesh(G.merge([ci.bolts, ce.bolts]), M.h.celik));

    // ---------- enjektör, buji, bobin ----------
    const inj = [], injBlk = [], seal = [], plug = [], cer = [], boot = [], coil = [], coilPin = [], coilPul = [];
    for (const c of cyl) {
      const x = X(S.INJ.u), z = c.z;
      inj.push(G.at(G.lathe([[0, 227.5], [2.6, 227.5], [3.6, 229], [3.6, 250], [4.2, 251], [4.2, 256], [7.4, 258], [7.4, 296], [6, 298], [6, 312], [8.2, 314], [8.2, 338], [0, 338]], 20), x, 0, z), G.at(G.lathe([[0, 368], [8, 368], [8, 373], [5, 375], [5, 392], [6.5, 393], [6.5, 397], [0, 397]], 20), x, 0, z));
      injBlk.push(G.at(G.lathe([[0, 338], [10.6, 338], [11, 341], [11, 364], [9, 368], [0, 368]], 20), x, 0, z), G.at(G.rbox(16, 11, 11, 2), x + out * 11, 372, z), G.at(G.rbox(9, 13, 13, 2), x + out * 22, 372, z));
      seal.push(G.at(G.lathe([[3.6, 244], [4.4, 244], [4.4, 247], [3.6, 247]], 20, true), x, 0, z), G.at(G.lathe([[7.4, 262], [8.4, 262], [8.4, 265], [7.4, 265]], 20, true), x, 0, z));
      const put = g => along(g, plugBase(out), plugAxis(out), z);
      const thread = [[0, 0], [5.9, 0]]; for (let y = .8; y < 18; y += 1.5) thread.push([6, y], [5.3, y + .75]); thread.push([6, 19], [0, 19]);
      plug.push(put(G.lathe(thread, 12)), put(G.lathe([[0, 19], [8.8, 19], [8.8, 21], [0, 21]], 24)), put(G.lathe([[0, 21], [9.2, 21], [9.2, 28], [0, 28]], 6)), put(G.lathe([[0, 28], [7.2, 28], [6.6, 33], [0, 33]], 24)), put(G.lathe([[0, 56], [3, 56], [3, 58], [2.2, 59], [3.2, 60], [3.2, 63], [0, 63]], 14)),
        put(G.cyl([0, -3.4, 0], [0, 0, 0], .8, .8, 10)), put(G.cyl([4.6, -4.6, 0], [4.6, .5, 0], .8, .8, 8)), put(G.at(G.rbox(5.8, 1.3, 2.2, .4), 2, -4.6, 0)));
      const porc = [[0, 33], [5.6, 33], [5.6, 40]]; for (let y = 40; y < 52; y += 3) porc.push([4.6, y + 1], [5.3, y + 2], [5.3, y + 3]); porc.push([4.2, 56], [0, 56]);
      cer.push(put(G.lathe(porc, 14)), put(G.lathe([[0, -2.6], [1.2, -2.6], [3.6, 0], [0, 0]], 16)));
      const [bx, by] = plugBase(out), [tx, ty] = plugAxis(out), q = (d, e = 0) => [bx + tx * d - out * ty * e * 0, by + ty * d + e, z];
      boot.push(put(G.lathe([[5.8, 40], [7.4, 42], [7.4, 74], [8.4, 76], [8.4, 80], [7.4, 82], [8.4, 84], [8.4, 88], [7.4, 90], [7.4, 118], [3.6, 118], [3.6, 63], [5.8, 56]], 20, true)),
        put(G.lathe([[9.4, 116], [12, 116.5], [12.5, 119], [12, 122], [8.6, 124], [7.4, 124]], 22, false)));
      const e0 = q(117), cu = X(121), cv = 366;                                    // bobin gövdesi merkezi
      boot.push(G.pipe([e0, q(128), [X(107), 331, z], [X(116), 340, z], [cu, cv - 22, z]], 8.6, 0, { seg: 16, rad: 14, tension: .5 }), G.cyl([cu, cv - 32, z], [cu, cv - 22, z], 11, 13, 18));
      const g = l => l.map(m => G.at(m, 0, 0, z));
      coil.push(G.at(G.rbox(25, 50, 47, 6, 2), cu, cv, z), G.at(G.rbox(17, 60, 38, 5, 2), cu - out * 1, cv + 1, z), G.at(G.rbox(8, 17, 66, 4, 1), cu - out * 8, cv + 8, z), G.at(G.rbox(16, 14, 20, 2, 1), cu + out * 1, cv + 34, z + 6));
      for (const k of [-1, 0, 1]) coil.push(G.at(G.rbox(2, 40, 4, .8, 1), cu + out * 12.8, cv, z + k * 13));
      coilPin.push(G.at(G.rbox(12, 9, 15, 1.5), cu + out * 1, cv + 42, z + 6));
      for (const k of [-1, 1]) { coilPin.push(G.cyl([cu - out * 12, cv + 8, z + k * 27], [X(93), cv + 8, z + k * 27], 4.6, 4.6, 12)); coilPul.push(G.bolt([cu - out * 3.8, cv + 8, z + k * 27], [out, 0, 0], 6)); }
    }
    add(bank, 'enjektor', 'Direkt enjektör', 'yakit', 'Yanma odasının tepesinde merkezi konumlu; benzini 350 bar basınçla doğrudan silindire püskürtür.', 'resmi', [0, 400, 0], mesh(G.merge(inj), M.brushed), mesh(G.merge(injBlk), M.black), mesh(G.merge(seal), M.copper));
    add(bank, 'buji', 'Buji', 'yakit', `Kafaya egzoz yanından girer (parça çizimi 0021); ${S.PLUG.tilt}° eğim ve M12 diş kestirim. Sırası 1-5-3-7-4-8-2-6.`, 'tahmin', [60 * out, 370, 0], mesh(G.merge(plug), M.steel), mesh(G.merge(cer), M.ceramic));
    // ateşleme tesisatı: kıvrımlı kılıf içinde ana demet, bobin başına dal, kelepçeli askı, uçta çok kutuplu fiş
    const kil = [], ask = [], ask2 = [], z0 = cyl[0].z - 22, LU = 112, LV = 424;
    kil.push(G.kilif([[X(LU), LV - 3, z0], ...cyl.map(c => [X(LU + (c.i % 2 ? .8 : -.8)), LV + (c.i % 3 - 1), c.z + 20]), [X(LU), LV, 205], [X(LU - 6), LV + 2, 236]], 5.6));
    for (const c of cyl) { const z = c.z; kil.push(G.kilif([[X(122), 411, z + 6], [X(122), 420, z + 8], [X(118), LV, z + 16], [X(LU + .5), LV, z + 26]], 3.1, { rad: 6, adim: 2.4 })); ask.push(G.ring([X(LU), LV, z + 24], [X(LU), LV, z + 34], 7, 5.2, 14)); }
    for (const z of [cyl[1].z - 52, cyl[2].z - 52, cyl[3].z - 52]) ask2.push(G.ring([X(LU), LV, z - 5], [X(LU), LV, z + 5], 7.3, 5.4, 16));
    ask.push(G.at(G.rbox(25, 17, 30, 3, 1), X(LU - 9), LV + 3, 249), G.at(G.rbox(28, 20, 5, 2, 1), X(LU - 9), LV + 3, 242));
    add(bank, 'bobin', 'Ateşleme bobini', 'yakit', 'Kapağın egzoz yanında duran yassı bobin; dirsekli lastik kılıfla bujiye iner (parça çizimi 0021). Bağlantı ayakları ve boyutları kestirim.', 'cizim', [150 * out, 330, 0], mesh(G.merge([...coil, ...boot]), M.plastic), mesh(G.merge(coilPin), M.boltBlack), mesh(G.merge(coilPul), M.h.celik), mesh(G.merge(kil), M.h.oluklu), mesh(G.merge(ask), M.plastic), mesh(G.merge(ask2), M.h.celik));

    // kıvılcım / püskürtme göstergesi yok: yakıt rayı ve yüksek basınç pompası
    const rail = [], fit = [], railZ0 = cyl[0].z - 26, railZ1 = cyl[3].z + 26, ru = -23, rv = 399;
    rail.push(G.pipe([[X(ru), rv, railZ0], [X(ru), rv, (railZ0 + railZ1) / 2], [X(ru), rv, railZ1]], 8.5, 5, { seg: 8, rad: 16 }));
    for (const e of [[railZ0, -1], [railZ1, 1]]) fit.push(G.cyl([X(ru), rv, e[0]], [X(ru), rv, e[0] + e[1] * 7], 10, 10, 6), G.cyl([X(ru), rv, e[0] + e[1] * 7], [X(ru), rv, e[0] + e[1] * 13], 6, 4.5, 16));
    for (const c of cyl) { const z = c.z;
      rail.push(G.pipe([[X(ru + 6), rv, z - 14], [X(ru + 14), rv + 2, z - 13], [X(S.INJ.u - 3), 405, z - 3], [X(S.INJ.u), 402, z], [X(S.INJ.u), 395, z]], 3.4, 1.8, { seg: 18, rad: 8, tension: .35 }));
      fit.push(G.cyl([X(ru + 5), rv, z - 14], [X(ru + 13), rv + 1.6, z - 13], 5.6, 5.6, 6), G.cyl([X(S.INJ.u), 394, z], [X(S.INJ.u), 401, z], 5.8, 5.8, 6));
    }
    for (const z of [cyl[0].z + 52, cyl[2].z + 52]) fit.push(G.ring([X(ru), rv, z - 5], [X(ru), rv, z + 5], 11.5, 8.5, 28), G.at(G.rbox(9, 13, 9, 2), X(ru), 387, z), G.bolt([X(ru + 11), 383, z], [0, 1, 0], 6, SB), G.at(G.rbox(16, 3.5, 11, 1.5), X(ru + 8), 383, z));
    const pu = S.CAM.I.u, pv = S.CAM.I.v;
    const hp = [G.pipe([[X(pu), pv + 66, -265], [X(pu + 4), pv + 82, -258], [X(pu + 22), pv + 70, -232], [X(ru), rv + 12, railZ0 - 36], [X(ru), rv, railZ0 - 20], [X(ru), rv, railZ0 - 12]], 4.2, 2.4, { seg: 32, rad: 10, tension: .4 }),
      G.pipe([[X(pu - 14), pv + 46, -265], [X(pu - 34), pv + 50, -265], [X(pu - 40), pv + 40, -250], [X(pu - 40), pv + 30, -215]], 6, 4, { seg: 28, rad: 12 })];
    add(bank, 'yakit-rayi', 'Yakıt rayı (350 bar)', 'yakit', 'Paslanmaz ortak ray: yüksek basınçlı benzini dört enjektöre eşit dağıtır.', 'tahmin', [0, 470, 0], mesh(G.merge([...rail, ...hp.slice(0, 1)]), M.h.aluMach), mesh(G.merge(fit), M.h.celik), mesh(hp[1], M.h.rubber));

    const x = X(pu), body = [G.ring([x, pv, -279], [x, pv, -245.5], 25, 17, 40), G.ring([x, pv, -283], [x, pv, -279], 25, 4, 40),
      G.ring([x, pv + 24, -265], [x, pv + 30, -265], 17, 7, 32), G.ring([x, pv + 30, -265], [x, pv + 55, -265], 14, 7, 32), G.ring([x, pv + 55, -265], [x, pv + 62, -265], 16, 2.4, 32)];
    const pbolt = [G.cyl([x, pv + 62, -265], [x, pv + 69, -265], 7, 7, 6), G.cyl([X(pu - 13), pv + 46, -265], [X(pu - 20), pv + 46, -265], 8, 8, 6)];
    for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + i * Math.PI / 2; pbolt.push(G.bolt([x + Math.cos(a) * 20.5, pv + Math.sin(a) * 20.5, -283], [0, 0, -1], 5, SB)); }
    const plunger = new THREE.Group(); plunger.add(mesh(G.merge([G.cyl([0, 0, -270], [0, 0, -260], 5, 5, 20), G.cyl([0, 2, -265], [0, 10, -265], 6.4, 6.4, 20), G.cyl([0, 10, -265], [0, 26, -265], 3.5, 3.5, 16), G.at(G.spring(5.2, 1, 15, 5, 60), 0, 11, -265)]), M.steel)); plunger.position.set(x, pv + 17, 0);
    add(bank, 'yb-pompa', 'Yüksek basınç yakıt pompası', 'yakit', 'Emme eksantriğinin ucundaki üç tepeli kamla çalışan pistonlu pompa; basıncı 350 bara çıkarır.', 'tahmin', [0, 270, -90], mesh(G.boxUV(G.merge(body)), M.h.aluDark), mesh(G.merge(pbolt), M.h.celik), plunger);

    dyn.push({ b, T, vm, sm, rm, rk, ro, cams, plunger, cyl });
  }

  // ---------- animasyon ----------
  const m4 = new THREE.Matrix4(), me = m4.elements, rp = [0, 0];
  const set = (im, i, x, y, z, ang, sy = 1) => {
    const c = Math.cos(ang), s = Math.sin(ang);
    me[0] = c; me[1] = s; me[4] = -s * sy; me[5] = c * sy;
    me[12] = x; me[13] = y; me[14] = z;
    im.setMatrixAt(i, m4);
  };
  function update(state) {
    for (const d of dyn) {
      const doValves = !d.vm.I.parent || d.vm.I.parent.visible;
      const doRockers = !d.rk.I.parent || d.rk.I.parent.visible;
      if (!d.cams.I.parent?.parent || d.cams.I.parent.parent.visible) {
        d.cams.I.rotation.z = K.camRot(state.theta, state.vvtI);
      }
      if (!d.cams.E.parent?.parent || d.cams.E.parent.parent.visible) {
        d.cams.E.rotation.z = K.camRot(state.theta, state.vvtE);
      }
      if (doValves || doRockers) {
        let n = 0;
        for (let ki = 0; ki < 2; ki++) {
          const k = KINDS[ki], t = d.T[k], H0 = t.v.len - 7 - SEAT_T - 1.6;
          for (let ci = 0; ci < 4; ci++) {
            const c = d.cyl[ci], sc0 = state.cyl[c.i], L = ki ? sc0.liftE : sc0.liftI;
            const phi = doRockers ? t.phiOf(L) : 0;
            if (doRockers) t.rollerAt(L, rp);
            for (let si = 0; si < 2; si++, n++) {
              const z = c.z + (si ? 1 : -1) * t.dz, j = ci * 2 + si;
              if (doValves) {
                set(d.vm[k], j, t.face[0] - t.ax * L, t.face[1] - t.ay * L, z, t.rot);
                set(d.sm, n, t.face[0] + t.ax * (SEAT_T + 1.6), t.face[1] + t.ay * (SEAT_T + 1.6), z, t.rot, (H0 - L) / 37);
                const s = t.v.len - 9 - L;
                set(d.rm, n, t.face[0] + t.ax * s, t.face[1] + t.ay * s, z, t.rot);
              }
              if (doRockers) {
                set(d.rk[k], j, t.P[0], t.P[1], z, phi);
                set(d.ro, n, rp[0], rp[1], z, -state.theta * D);
              }
            }
          }
        }
        if (doValves) {
          d.vm.I.instanceMatrix.needsUpdate = true;
          d.vm.E.instanceMatrix.needsUpdate = true;
          d.sm.instanceMatrix.needsUpdate = true;
          d.rm.instanceMatrix.needsUpdate = true;
        }
        if (doRockers) {
          d.rk.I.instanceMatrix.needsUpdate = true;
          d.rk.E.instanceMatrix.needsUpdate = true;
          d.ro.instanceMatrix.needsUpdate = true;
        }
      }
      // pompa pistonu üçlü kamın tepesinde
      if (!d.plunger.parent || d.plunger.parent.visible) {
        const a = Math.PI / 2 - K.camRot(state.theta, state.vvtI);
        d.plunger.position.y = S.CAM.I.v + 11 + 1.4 * Math.cos(3 * a) + 5;
      }
    }
  }
  update(st);

  // ---------- doğrulama (testte çağrılır) ----------
  root.userData.check = () => {
    let minClr = 1e9, at = null, maxErr = 0, maxRad = 0; const nose = [];
    const segD = (px, py, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(px - a[0] - t * dx, py - a[1] - t * dy); };
    for (let th = 0; th < 720; th += 5) for (const c of CYL) for (const k of KINDS) {
      const t = trains[c.bank][k], psi = K.psi(c, th), L = K.lift(k, psi), R = t.v.d / 2;
      const low = t.face[1] - t.ay * L - R * Math.abs(t.ax), crown = K.pinH(K.mod(psi, 360)) + 30, clr = low - crown;
      if (clr < minClr) { minClr = clr; at = { th, n: c.n, k, L }; }
      const r = t.rollerAt(L), a = -(K.camRot(th) + K.lobeAngle(c, k, t.contact)), dx = r[0] - t.cam[0], dy = r[1] - t.cam[1];
      const px = dx * Math.cos(a) - dy * Math.sin(a), py = dx * Math.sin(a) + dy * Math.cos(a), poly = t.prof.filter((_, i) => i % 3 === 0);
      let m = 1e9; for (let i = 0; i < poly.length; i++) m = Math.min(m, segD(px, py, poly[i], poly[(i + 1) % poly.length]));
      maxErr = Math.max(maxErr, Math.abs(m - RR));
    }
    for (const k of KINDS) { const t = trains[0][k];
      for (let beta = -90; beta <= 90; beta += 5) { const i = Math.round((beta + 180) * 2); maxRad = Math.max(maxRad, Math.abs(Math.hypot(...t.prof[i]) - K.camRadius(k, beta))); }
      const c = CYL[0], th = c.fire + K.liftCenter(k), ang = (K.camRot(th) + K.lobeAngle(c, k, t.contact) - t.contact) / D;
      nose.push({ k, theta: th, noseMinusContactDeg: +K.mod(ang + 180, 360).toFixed(2) - 180, pivot: t.P.map(x => +x.toFixed(1)), rollerArm: +Math.hypot(...t.q).toFixed(2), rockerDegMax: +(t.phiOf(t.v.lift) / D).toFixed(1) });
    }
    return { minValvePiston: +minClr.toFixed(2), at, maxCamGap: +maxErr.toFixed(3), profVsCamRadius: +maxRad.toFixed(2), nose };
  };
  return { root, update };
}
