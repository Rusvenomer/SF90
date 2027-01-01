// EGZOZ TARAFI: manifold ve kabuğu, turbolar, kalkanlar, yağ/su boruları, ön katalizör.
// Biçim ve yer: parça çizimleri 0027 (manifold, turbo, kalkan), 0028 (borular), 0056 (ön katalizör), 0052 (motor üstünde). Ölçüler: spec.js OLCU.
// Her şey sağ taraf koordinatında (x dışa) kurulur; sol taraf sonunda aynalanır. Sol ile sağ ayna değil: iki turbo da aynı yöne döner,
// bu yüzden solda gaz türbine mil ekseninin üstünden, sağda altından girer.
export function build({ THREE, S, K, G: G0, M, CYL, st, app, reg, mesh }) {
  // üçgen bütçesi: küçük parçalarda az segment (grubun tamamı ~70 bin)
  const G = { ...G0, rbox: (w, h, d, q) => G0.rbox(w, h, d, q, 1), bos: (a, b, r0, r1) => G0.bos(a, b, r0, r1, undefined, 10), cyl: (a, b, r0, r1 = r0, seg = 32) => G0.cyl(a, b, r0, r1, Math.min(seg, r0 > 14 ? 20 : 12)), kaynak: (p, d, r0, w, seg = 28) => G0.kaynak(p, d, r0, w, Math.min(seg, r0 > 40 ? 22 : 11)) };
  const civ = (p, n, d) => G0.bolt(p, n, d, { flange: false }); // pulsuz, 52 üçgen
  const somun = (p, n, r) => G0.cyl(p, p.clone().addScaledVector(n, r * 1.1), r, r * .92, 6); // kalkanın altında kalan basit altıgen
  const root = new THREE.Group(), H = M.h, TAU = Math.PI * 2, D = Math.PI / 180, T = S.TURBO;
  const V = (x, y, z) => new THREE.Vector3(x, y, z), A = p => p.isVector3 ? p.clone() : V(...p), lerp = (a, b, t) => a + (b - a) * t;
  const yum = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const egri = pts => new THREE.CatmullRomCurve3(pts.map(A), false, 'centripetal'), box = G.boxUV;

  // ---------- katı yardımcıları ----------
  function katiYap(pos, idx, uv) { // yönü işaretli hacimden düzelt
    let v = 0; const a = V(), b = V(), c = V();
    for (let i = 0; i < idx.length; i += 3) { a.fromArray(pos, idx[i] * 3); b.fromArray(pos, idx[i + 1] * 3); c.fromArray(pos, idx[i + 2] * 3); v += a.dot(b.cross(c)); }
    if (v < 0) for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
  }
  // iki halka dizisi arasında uçları açık, et kalınlıklı tüp (salyangoz)
  function tup(dis, ic) {
    const m = dis[0].length, n = dis.length, pos = [], idx = []; for (const R of [dis, ic]) for (const r of R) for (const p of r) pos.push(p.x, p.y, p.z);
    for (let k = 0; k < 2; k++) for (let i = 0; i < n - 1; i++) for (let j = 0; j < m; j++) { const q = k * n * m + i * m + j, q1 = k * n * m + i * m + (j + 1) % m, w = q + m, w1 = q1 + m; k ? idx.push(q, w, q1, q1, w, w1) : idx.push(q, q1, w, q1, w1, w); }
    for (const e of [0, n - 1]) { const b = pos.length / 3; for (const R of [dis, ic]) for (const p of R[e]) pos.push(p.x, p.y, p.z); for (let j = 0; j < m; j++) { const j1 = (j + 1) % m; e ? idx.push(b + j, b + j1, b + m + j, b + j1, b + m + j1, b + m + j) : idx.push(b + j, b + m + j, b + j1, b + j1, b + m + j, b + m + j1); } }
    return katiYap(pos, idx);
  }
  // dolu katı: kapalı halkalar + uç kapakları
  function dolu(R) {
    const m = R[0].length, n = R.length, pos = [], idx = []; for (const r of R) for (const p of r) pos.push(p.x, p.y, p.z);
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < m; j++) { const q = i * m + j, q1 = i * m + (j + 1) % m, w = q + m, w1 = q1 + m; idx.push(q, q1, w, q1, w1, w); }
    for (const e of [0, n - 1]) { const b = pos.length / 3, c = R[e].reduce((s, p) => s.add(p), V()).divideScalar(m); for (const p of R[e]) pos.push(p.x, p.y, p.z); pos.push(c.x, c.y, c.z); for (let j = 0; j < m; j++) e ? idx.push(b + m, b + j, b + (j + 1) % m) : idx.push(b + m, b + (j + 1) % m, b + j); }
    return katiYap(pos, idx);
  }
  // preslenmiş sac: nokta ızgarası + et kalınlığı; UV mm ölçekli (kabartma deseni kesintisiz)
  function sac(R, et = 1.4) {
    const n = R.length, m = R[0].length, N = [], pos = [], uv = [], idx = [], s = (i, j) => R[Math.max(0, Math.min(n - 1, i))][Math.max(0, Math.min(m - 1, j))];
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) N.push(s(i + 1, j).clone().sub(s(i - 1, j)).cross(s(i, j + 1).clone().sub(s(i, j - 1))).normalize());
    const U = [], W = []; for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const q = i * m + j; U[q] = j ? U[q - 1] + R[i][j].distanceTo(R[i][j - 1]) * .01 : 0; W[q] = i ? W[q - m] + R[i][j].distanceTo(R[i - 1][j]) * .01 : 0; }
    for (const k of [.5, -.5]) for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const q = i * m + j, p = R[i][j]; pos.push(p.x + N[q].x * et * k, p.y + N[q].y * et * k, p.z + N[q].z * et * k); uv.push(U[q], W[q]); }
    for (let k = 0; k < 2; k++) for (let i = 0; i < n - 1; i++) for (let j = 0; j < m - 1; j++) { const q = k * n * m + i * m + j, w = q + m; k ? idx.push(q, q + 1, w, q + 1, w + 1, w) : idx.push(q, w, q + 1, q + 1, w, w + 1); }
    const ken = []; for (let j = 0; j < m - 1; j++) ken.push([j, j + 1], [(n - 1) * m + j + 1, (n - 1) * m + j]); for (let i = 0; i < n - 1; i++) ken.push([(i + 1) * m, i * m], [i * m + m - 1, (i + 1) * m + m - 1]);
    for (const [a, b] of ken) { const q = pos.length / 3; for (const e of [a, b, a + n * m, b + n * m]) { pos.push(pos[e * 3], pos[e * 3 + 1], pos[e * 3 + 2]); uv.push(uv[e * 2], uv[e * 2 + 1]); } idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
    return katiYap(pos, idx, uv);
  }
  const ayna = g => { g = g.index ? g.toNonIndexed() : g; const P = g.attributes.position.array, N = g.attributes.normal.array, U = g.attributes.uv?.array; for (let i = 0; i < P.length; i += 3) { P[i] = -P[i]; N[i] = -N[i]; }
    for (let i = 0; i < P.length; i += 9) for (let k = 0; k < 3; k++) for (const Q of [P, N]) { const t = Q[i + 3 + k]; Q[i + 3 + k] = Q[i + 6 + k]; Q[i + 6 + k] = t; } if (U) for (let i = 0; i < U.length; i += 6) for (let k = 0; k < 2; k++) { const t = U[i + 2 + k]; U[i + 2 + k] = U[i + 4 + k]; U[i + 4 + k] = t; } return g; };
  const eksende = (g, p, d) => { g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), A(d).normalize())); const o = A(p); g.translate(o.x, o.y, o.z); return g; };
  const don = (pts, seg = 30) => { const g = G.lathe(pts, seg, true); g.rotateX(Math.PI / 2); return g; }; // [r,z] profili z ekseni çevresinde

  // Turbo takımı: çıkış flanşı merkezde, yerel +z = çıkış yönü (arkaya, 16° içe). t = flanştan öne uzaklık = -z
  const yaw = T.icAci * D, pit = 2 * D, nT = V(-Math.sin(yaw) * Math.cos(pit), Math.sin(pit), Math.cos(yaw) * Math.cos(pit)), xT = V(0, 1, 0).cross(nT).normalize(), yT = nT.clone().cross(xT), O = V(...T.cikis);
  const MT = new THREE.Matrix4().makeBasis(xT, yT, nT).setPosition(O), W = (x, y, t) => V(x, y, -t).applyMatrix4(MT), WY = (x, y, t) => V(x, y, -t).transformDirection(MT);
  const yer = p => { const q = A(p).sub(O); return V(q.dot(xT), q.dot(yT), -q.dot(nT)); }; // dünya -> (x,y,t)
  const dt = (pts, seg) => don(pts.map(([r, t]) => [r, -t]), seg);

  const rotors = [], flaplar = [], EF = app.flow || (app.flow = {}); EF.egzoz = []; EF.cikis = [];
  const akis = (list, pts, s, bank, cyl) => { const c = egri(pts.map(p => { const q = A(p); q.x *= s; return q; })); c.bank = bank; if (cyl !== undefined) c.cyl = cyl; list.push(c); };

  for (const b of [0, 1]) {
    const s = K.out(b), sol = b === 1, cyls = CYL.filter(c => c.bank === b), dz = sol ? 22 : 0, yon = sol ? -1 : 1;
    const grup = (meta, lists) => { const g = new THREE.Group(); for (const [mat, l] of lists) if (l.length) { const q = G.merge(l); g.add(mesh(sol ? ayna(q) : q, mat)); } meta.patla = [s * meta.patla[0], meta.patla[1], meta.patla[2]]; root.add(reg(g, meta)); return g; };
    const F = V(...(sol ? T.girisSol : T.girisSag)), mF = V(...(sol ? [.96, -.08, .27] : [.93, -.24, .27])).normalize(), FA = F.clone().addScaledVector(nT, 19), FB = F.clone().addScaledVector(nT, -19), geri = (p, k) => p.clone().addScaledVector(mF, -k);

    // ================= MANİFOLD: dört kısa flanş, öne dönüp U yapan borular, tek yuvarlak flanş (0027/1) =================
    const zp = cyls.map(c => c.z), P0 = z => [[238.3, 122.3, z], [258, 102.6, z]];
    const yol = sol ? {
      a3: [...P0(zp[2]), [290, 97, 58], [336, 130, 36], [376, 166, 26], [400, 180, 52], [386, 186, 96], [357, 184, 138], geri(FA, 28), FA],
      a2: [...P0(zp[1]), [290, 97, -46], [326, 120, -70], [356, 152, -68], [390, 168, -34], [420, 166, 0], [420, 172, 42], [386, 186, 96]],
      b4: [...P0(zp[3]), [290, 97, 162], [330, 118, 132], [360, 140, 92], [376, 134, 54], [382, 112, 42], [388, 108, 70], [386, 130, 108], [388, 158, 134], geri(FB, 22), FB],
      b1: [...P0(zp[0]), [290, 97, -146], [336, 122, -138], [378, 148, -104], [414, 142, -62], [430, 112, -14], [416, 98, 36], [388, 108, 70]],
    } : {
      a3: [...P0(zp[2]), [290, 97, 36], [340, 132, 14], [384, 167, 2], [417, 148, 8], [410, 122, 38], [384, 109, 74], [357, 106, 118], [341, 98, 158], geri(FA, 28), FA],
      a2: [...P0(zp[1]), [290, 97, -68], [326, 120, -92], [356, 152, -90], [388, 168, -54], [430, 152, -26], [445, 124, 6], [424, 110, 40], [384, 109, 74]],
      b4: [...P0(zp[3]), [290, 97, 141], [332, 120, 110], [365, 142, 68], [380, 130, 30], [376, 102, 16], [365, 78, 42], [356, 67, 84], [346, 68, 120], geri(FB, 24), FB],
      b1: [...P0(zp[0]), [290, 97, -168], [336, 122, -160], [378, 148, -126], [414, 142, -84], [428, 112, -34], [412, 84, 18], [386, 68, 56], [356, 67, 84]],
    };
    // bobinler (0021) kapağın egzoz yanında u 134'e, v 341'e iner: boruların o bölgeden geçen noktaları banka eksenine dik dışarı alınır (sıra bozulmadan), kalkan araya sığar
    const uc = q => q.isVector3, bobinden = q => { if (uc(q)) return q; const u = (q[0] - q[1]) * Math.SQRT1_2, v = (q[0] + q[1]) * Math.SQRT1_2, w = yum(285, 322, v), u1 = u >= 200 ? u : lerp(172, 200, Math.max(0, (u - 144) / 56)), n = lerp(u, u1, w); return [(n + v) * Math.SQRT1_2, (v - n) * Math.SQRT1_2, q[2]]; };
    const Y = Object.fromEntries(Object.entries(yol).map(([k, p]) => [k, egri(p.map(bobinden))]));
    {
      const inc = [], fl = [], bolts = [], kay = [], nK = V(Math.SQRT1_2, -Math.SQRT1_2, 0), up = V(Math.SQRT1_2, Math.SQRT1_2, 0);
      for (const [k, c] of Object.entries(Y)) { const ana = k[0] === 'a' ? k === 'a3' : k === 'b4', L = c.getLength();
        inc.push(G.boru(c, t => 22.5 + (ana && t > .55 ? 1.5 : 0), 20, { seg: 26, rad: 10, icSeg: 10, icRad: 5 }));
        // segman dikişleri: boru iki yarım kabuktan ve kısa dirseklerden kaynatılmış (0027'de çift halka)
        for (const u of ana ? [58 / L, .36, .58, .80] : [58 / L, .42, .72]) { const p = c.getPointAt(u), d = c.getTangentAt(u); kay.push(G.yon(G.lathe([[22, -6], [24.6, -5], [24.6, 5], [22, 6]], 12, true), p, d)); }
      }
      // flanş şeridi: 1 | 2-3 | 4, arası dalgalı boyunlu; kafanın yüzüne oturur
      const sek = []; const z0 = zp[0], ust = [], alt = []; for (let i = 0; i < 4; i++) { const z = zp[i]; ust.push([z - 34, 28], [z + 34, 28]); alt.push([z - 34, -28], [z + 34, -28]); if (i < 3) { const orta = i === 1; ust.push([z + 42, orta ? 24 : 4], [z + 62, orta ? 24 : 4]); alt.push([z + 42, -6], [z + 62, -6]); } }
      const del = []; for (const z of zp) { del.push({ x: z - z0, y: 0, r: 20 }); for (const a of [-1, 1]) for (const q of [-1, 1]) del.push({ x: z - z0 + a * 25, y: q * 20, r: 4 }); }
      const plaka = (y0, y1) => { const g = G.extrude([...ust, ...alt.reverse()].map(([z, v]) => [z - z0, v]), y0, y1, { holes: del, seg: 3 }); alt.reverse(); g.applyMatrix4(new THREE.Matrix4().makeBasis(V(0, 0, 1), up, nK.clone())); g.translate(238.3, 122.3, z0); return g; };
      sek.push(box(plaka(-.8, 1))); fl.push(box(plaka(1, 11)));
      for (const z of zp) for (const a of [-1, 1]) for (const q of [-1, 1]) bolts.push(somun(V(238.3, 122.3, z + a * 25).addScaledVector(up, q * 20).addScaledVector(nK, 11), nK, 5.8));
      // toplayıcı: iki boru bölmeli tek yuvarlak flanşa (0027/1, conta 26)
      fl.push(eksende(don([[31, -26], [44, -8], [50, -7], [50, -2], [46, 0], [40, 0], [40, -6], [28, -24]], 30), F, mF));
      { const q = G.rbox(4, 78, 22, 1); q.applyMatrix4(new THREE.Matrix4().makeBasis(nT, mF.clone().cross(nT).normalize(), mF)); const o = geri(F, 11); q.translate(o.x, o.y, o.z); fl.push(box(q)); }
      kay.push(eksende(G.kaynak([0, 0, 0], [0, 0, 1], 31.5, 3.6, 24), geri(F, 25), mF));
      grup({ id: 'manifold', ad: 'Egzoz manifoldu', layer: 'egzoz', guven: 'cizim', patla: [200, -60, 0], bilgi: 'Dört kısa boru kafadan çıkıp öne döner, U yapıp tek yuvarlak flanşta toplanır (çizim 0027). 1+4 ve 2+3 (solda 5+8, 6+7) türbine ayrı girişten gider. Boruların U içindeki tam yolu iki bakıştan çıkarıldı, payı ±15 mm; rengi tahmin.' },
        [[H.inconel, inc], [H.inconelPlain, fl], [M.bolt, bolts], [H.kaynak, kay], [H.celik, sek]]);
      const ic = [[173.6, 144.6], [204, 142]], don2 = q => { const [x, y, t] = q; return W(x, y, t); };
      cyls.forEach((c, i) => { const y1 = Y[['b1', 'a2', 'a3', 'b4'][i]], ek = i === 0 ? Y.b4.getSpacedPoints(30).slice(20) : i === 1 ? Y.a3.getSpacedPoints(30).slice(19) : [], g = [[-10, -54 * yon, 122], [54, -4, 122], [6, 50 * yon, 122], [-36, 8, 116], [0, 0, 96]].map(don2);
        akis(EF.egzoz, [...ic.map(([x, y]) => [x, y, c.z]), ...y1.getSpacedPoints(22), ...ek, F.clone().addScaledVector(mF, 24), ...g], s, b, c.i); });
    }

    // ================= MANİFOLD KABUĞU (0027/10): preslenmiş, kabartmalı alüminyum =================
    {
      const KS = sol ? [[230, [[246, 160], [262, 166], [284, 164], [304, 154], [320, 140], [330, 126], [334, 112]]], [196, [[262, 178], [284, 192], [310, 200], [334, 203], [352, 203], [366, 201], [376, 198]], [[141, 376], [142.5, 400], [143, 417], [146, 424], [150, 428]]], [136, [[284, 188], [310, 206], [338, 214], [364, 216], [386, 215], [402, 211], [412, 205]], [[141, 372], [142.5, 400], [144, 421], [149, 430], [155, 434]]], [74, [[296, 192], [324, 210], [360, 217], [396, 215], [424, 206], [440, 192], [446, 176]]]]
        : [[216, [[246, 158], [262, 163], [283, 158], [303, 142], [318, 120], [326, 100], [328, 84]]], [170, [[262, 172], [285, 181], [315, 180], [345, 167], [366, 147], [378, 126], [382, 110]]], [112, [[285, 184], [312, 196], [345, 199], [378, 190], [400, 172], [410, 154], [413, 140]]], [56, [[296, 190], [325, 204], [362, 208], [398, 201], [424, 184], [437, 162], [441, 142]]]];
      KS.push(...[[8, [[300, 192], [332, 208], [375, 212], [420, 203], [452, 180], [468, 144], [470, 106]]], [-60, [[300, 192], [335, 207], [380, 210], [428, 199], [460, 170], [476, 122], [471, 70]]], [-126, [[300, 190], [332, 203], [374, 204], [420, 191], [452, 160], [467, 110], [460, 54]]], [-174, [[298, 182], [325, 192], [360, 190], [402, 175], [432, 144], [447, 98], [442, 52]]], [-200, [[296, 160], [315, 167], [340, 164], [372, 150], [398, 122], [412, 88], [409, 56]]], [-209, [[294, 138], [305, 141], [322, 138], [346, 127], [366, 106], [378, 82], [377, 58]]]].map(([z, p]) => [z + dz, sol && z > -100 ? p.map(([x, y]) => [x - 7 * yum(430, 462, x), y]) : p]));
      // iç kenar: önde ve ortada bobin ile boru arasına iner (u 141), arkada kapağın dudağının altında başlar; 7 noktaya yeniden bölünür
      const UV = ([x, y]) => [(x - y) * Math.SQRT1_2, (x + y) * Math.SQRT1_2], XY = ([u, v]) => [(u + v) * Math.SQRT1_2, (v - u) * Math.SQRT1_2];
      for (const k of KS) { const [z, p] = k, arka = z > 200, q = p.map(UV), c = egri(q.map(([u, v]) => [u, v, 0])).getSpacedPoints(80), u0 = arka ? 124 : z - dz < -190 ? 134 : 141, ilk = c.find(e => e.x >= (arka || z - dz < -190 ? u0 : 152)) ?? c[80];
        const yeni = arka || z - dz < -190 ? [[u0, ilk.y]] : k[2] ?? [[141, Math.max(338, ilk.y - 58)], [142.5, Math.max(343, ilk.y - 24)]];
        for (const e of q) if (e[0] > (arka || z - dz < -190 ? u0 + 6 : 156)) yeni.push(e); const e = egri(yeni.map(XY).map(([x, y]) => [x, y, z])); k[1] = [0, 1, 2, 3, 4, 5, 6].map(i => { const t = e.getPointAt(i / 6); return [t.x, t.y]; }); }
      const sut = KS[0][1].map((_, j) => egri(KS.map(([z, p]) => [p[j][0], p[j][1], z]))), n = 34, R = [];
      const kabur = [[.30, 7], [.47, 7], [.63, 7], [.79, 7]];
      for (let i = 0; i <= n; i++) { const u = i / n, c = egri(sut.map(q => q.getPoint(u))), sat = []; for (let j = 0; j <= 16; j++) { const w = j / 16, p = c.getPointAt(w), t = c.getTangentAt(w), nn = V(-t.y, t.x, 0).normalize();
        let h = 0; for (const [k, g] of kabur) h += 4.2 * Math.exp(-(((u - k) * 430 / g) ** 2)) * yum(.26, .42, w) * yum(1, .86, w); h += 3.2 * yum(.15, .2, w) * yum(.02, .12, u) * yum(.95, .85, u); // enine pres kaburgaları ve boyuna basamak (0027)
        if (nn.y < 0 && Math.abs(nn.y) > Math.abs(nn.x)) nn.negate(); sat.push(p.addScaledVector(nn, h)); } R.push(sat); }
      const kab = [sac(R, 1.4)], pul = [], bas = [];
      for (const [i, j] of [[2, 11], [12, 6], [23, 6], [28, 13], [32, 9]]) { const p = R[i][j], q = R[i + 1][j].clone().sub(R[i - 1][j]).cross(R[i][j + 1].clone().sub(R[i][j - 1])).normalize(); if (q.dot(p.clone().sub(V(350, 90, p.z))) < 0) q.negate(); pul.push(G.cyl(p.clone().addScaledVector(q, -1), p.clone().addScaledVector(q, 1.8), 9.5, 9.5, 12)); bas.push(civ(p.clone().addScaledVector(q, 1.8), q, 6)); }
      grup({ id: 'manifold-kalkani', ad: 'Manifold ısı kalkanı', layer: 'egzoz', guven: 'cizim', patla: [330, 110, 0], bilgi: 'Manifoldun tamamını örten preslenmiş alüminyum kabuk (çizim 0027 parça 10, yeri 0052). Kabartmalı yüzeyi motor bölmesi fotoğrafındaki komşu kalkanlardan; bu kabuğun fotoğrafı yok.' }, [[H.shield, kab], [H.celik, pul], [M.bolt, bas]]);
    }

    // ================= TURBO (0027/2) =================
    {
      const alu = [], iron = [], dk = [], stl = [], bolts = [], blk = [], brass = [], isl = []; const TT = 122, TC = 228; // türbin ve kompresör düzlemleri (t)
      const L = [iron, alu, dk, stl, isl], dunya = l => l.map(g => { g.applyMatrix4(MT); return g; });
      // çıkış gövdesi: V flanş, boyun, wastegate odası
      iron.push(box(dt([[60, 0], [69, 0], [69, 4], [62.5, 9], [60, 15], [60, 22], [56.5, 26], [54, 40], [53, 78], [47, 96], [36, 100], [30, 98], [31, 88], [44, 76], [49, 60], [50, 26], [57, 6]], 34)));
      // salyangoz: girişten daralarak sarar. kes(u) -> [radyal yarı, eksenel yarı, merkez yarıçapı]
      const salyangoz = (tc, a0, tur, kes, et, giris, cikis, N = 20, M_ = 12) => { const dis = [], ic = [];
        const koy = (c, rad, ar, az) => { const o = [], q = []; for (let j = 0; j < M_; j++) { const f = j / M_ * TAU, cs = Math.cos(f), sn = Math.sin(f); o.push(c.clone().addScaledVector(rad, ar * cs).add(V(0, 0, az * sn))); q.push(c.clone().addScaledVector(rad, (ar - et) * cs).add(V(0, 0, (az - et) * sn))); } dis.push(o); ic.push(q); };
        const hal = u => { const a = (a0 + tur * u) * D, [ar, az, rc] = kes(u), rad = V(Math.cos(a), Math.sin(a), 0); return [rad.clone().multiplyScalar(rc).add(V(0, 0, -tc)), rad, ar, az]; };
        if (giris) { const [c, rad, ar, az] = hal(0); for (const k of [1, .66, .33]) koy(giris.p.clone().lerp(c, 1 - k), rad, lerp(ar, giris.r, k * k * (3 - 2 * k)), lerp(az, giris.r, k)); }
        for (let i = 0; i <= N; i++) koy(...hal(i / N)); return box(tup(dis, ic)); };
      const volRm = a => { const u = Math.min(1, Math.max(0, ((((a - (m2 - 90 * yon)) * yon) % 360 + 360) % 360) / 335)), k = turb(u); return k[2] + k[0]; }; // salyangozun o açıdaki dış yarıçapı
      const Fy = yer(F.clone().addScaledVector(mF, 2)); const gp = V(Fy.x, Fy.y, -Fy.z), m2 = Math.atan2(mF.dot(yT), mF.dot(xT)) / D; // giriş yönünün yerel açısı
      const turb = u => { const ar = lerp(22, 9, u), az = lerp(35, 15, Math.pow(u, .9)); return [ar, az, 32 + ar]; };
      iron.push(salyangoz(TT, m2 - 90 * yon, 335 * yon, turb, 4, { p: gp, r: 45 }));
      { const R = []; for (let i = 0; i <= 16; i++) { const u = i / 16, a = (m2 - 90 * yon + 335 * yon * u) * D, [ar, , rc] = turb(u), c = Math.cos(a), q = Math.sin(a); R.push([[33, -1.5], [rc + ar - 2, -1.5], [rc + ar - 2, 1.5], [33, 1.5]].map(([r, z]) => V(c * r, q * r, z - TT))); } iron.push(box(dolu(R))); }
      // giriş flanşı + V kelepçeler (0027/5)
      { const l = yer(F), d = V(mF.dot(xT), mF.dot(yT), mF.dot(nT)); iron.push(eksende(don([[41, 1], [46, 1], [50, 3], [50, 8], [45, 12], [45, 20], [41, 20]], 30), [l.x, l.y, -l.z], d)); stl.push(G.kelepce([l.x, l.y, -l.z], [d.x, d.y, d.z], 50.6, 15, sol ? 2.2 : .6)); }
      stl.push(G.kelepce([0, 0, 3], [0, 0, 1], 69.6, 17, 2.4));
      // gövdeyi salyangoza bağlayan döküm: üstte cıvata kulesi, iki kaburga, ön disk
      iron.push(box(dt([[34, 150], [60, 150], [63, 152], [63, 161], [60, 163], [34, 163]], 30)), box(dt([[31, 88], [52, 90], [58, 104], [50, 112], [31, 108]], 24)));
      for (const [a, t0, t1, r] of [[78, 34, 0, 0]]) iron.push(box(G.bos([Math.cos(a * D) * 50, Math.sin(a * D) * 50, -t0], [Math.cos(a * D) * 64, Math.sin(a * D) * 64, -t0], 11, 9)));
      { const a = 38 * D, q = (r, t, o = 0) => [Math.cos(a) * r - Math.sin(a) * o, Math.sin(a) * r + Math.cos(a) * o, -t]; iron.push(box(G.bos(q(46, 112), q(volRm(38) + 5, 112), 11, 9)), box(G.kab([q(56, 60), q(volRm(38) + 1, 108)], 4, 9, [Math.cos(a), Math.sin(a), 0]))); } // kalkan cıvatası kulesi ve kaburgası
      iron.push(box(G.at(G.rbox(26, 16, 22, 2), 14, -66, -88)));
      for (let k = 0; k < 6; k++) { const a = (k * 60 + 24) * D; bolts.push(civ([Math.cos(a) * 54, Math.sin(a) * 54, -163], [0, 0, -1], 7)); }
      // orta gövde: su soğutmalı yatak gövdesi, ağızlar (0028 A-H)
      dk.push(box(dt([[9, 163], [40, 163], [40, 167], [31, 170], [31, 180], [38, 184], [9, 184]], 20)), box(G.at(G.rbox(26, 18, 18, 4), 0, 36, -173)), box(G.at(G.rbox(34, 12, 20, 4), 0, -36, -173)), box(G.at(G.rbox(14, 40, 18, 4), -34, 2, -173)));
      // kompresör arka plakası: 20 soğutma penceresi (sayı kestirim) (0027)
      { const del = []; for (let k = 0; k < 20; k++) { const a = k * 18 * D, q = (r, d) => [Math.cos(a + d) * r, Math.sin(a + d) * r], y = 5.6 * D; del.push([q(44, y), q(44, -y), q(47, -y * 1.12), q(62, -y), q(65, -y * .6), q(65, y * .6), q(62, y), q(47, y * 1.12)]); }
        const sh = new THREE.Shape(); sh.absarc(0, 0, 77, 0, TAU); const g = G.extrude(sh, -193, -186, { holes: [...del, { x: 0, y: 0, r: 36 }], seg: 17 }); alu.push(box(g)); alu.push(box(dt([[36, 184], [44, 185], [44, 187], [36, 187]], 24))); dk.push(box(dt([[34, 199], [80, 199], [80, 201], [34, 201]], 28))); }
      // kompresör flanşı + 8 kulak ve cıvata
      alu.push(box(dt([[66, 193], [80, 193], [83, 195], [83, 206], [80, 208], [66, 208]], 34)));
      for (let k = 0; k < 8; k++) { const a = (k * 45 + 14) * D, x = Math.cos(a) * 82, y = Math.sin(a) * 82; alu.push(box(G.cyl([x, y, -191.5], [x, y, -210], 8.6, 8.6, 14))); bolts.push(G.bolt([x, y, -191.5], [0, 0, 1], 6)); }
      // kompresör salyangozu ve çıkış borusu: altta (solda üstte) dışa çıkar, öne döner, boğumlu uç
      const komp = u => { const a = 8 + 19 * u; return [a, a * 1.04, 41 + a]; }, a1 = -90 * yon; alu.push(salyangoz(TC, a1, 360 * yon, komp, 3.5));
      const E = yer(sol ? T.basmaSol : T.basmaSag), dE = V(.77, 0, .637), rc = komp(1)[2], ey = -rc * yon;
      const cb = egri([[-6, ey, -TC], [16, ey, -TC - 1], [54, ey * (sol ? .86 : .99), -TC - 6], [sol ? 98 : 104, sol ? lerp(ey, E.y, .62) : lerp(ey, E.y, .4), -TC - 24], [E.x - dE.x * 34, E.y, -E.z + dE.z * 34], [E.x, E.y, -E.z]]), LB = cb.getLength();
      alu.push(box(G.boru(cb, t => lerp(27, 34, yum(.05, .6, t)) + 2.6 * Math.exp(-(((t - 1 + 56 / LB) * LB / 4.2) ** 2)) + 1.2 * Math.exp(-(((t - 1 + 4 / LB) * LB / 3) ** 2)), t => lerp(23.5, 31, yum(.05, .6, t)), { seg: 30, rad: 18, icSeg: 10, icRad: 9 })));
      // ön kapak ve emiş ağzı
      alu.push(box(dt([[33, 206], [66, 206], [66, 212], [50, 236], [47, 250], [47, 270], [44, 274], [40.5, 274], [40, 262], [36, 260], [36, 268], [33, 268]], 30)));
      for (let k = 0; k < 5; k++) { const a = (k * 72 + 40) * D, y = [Math.cos(a), Math.sin(a), 0]; alu.push(box(G.kab([[y[0] * 47, y[1] * 47, -266], [y[0] * 54, y[1] * 54, -232]], 3, 6, y))); }
      // hız algılayıcısı (0027/3)
      { const a = (sol ? 215 : 150) * D, p = V(Math.cos(a) * 62, Math.sin(a) * 62, -216), n = V(Math.cos(a), Math.sin(a), -.25).normalize(), e = k => p.clone().addScaledVector(n, k); for (const g of [G.cyl(e(0), e(16), 6, 6, 12), G.yon(G.at(G.rbox(26, 14, 18, 3), 0, 21, 0), p, n)]) { g.applyMatrix4(MT); blk.push(box(g)); } }
      // elektrikli denetleyici: dişli kutusu, motor ve fiş; sağda ağzın altında, solda üstünde (0027 alt kutu, 0028)
      { const c = V(sol ? -18 : -46, sol ? 82 : -88, -288), q = (g, l = dk) => { g.translate(c.x, c.y, c.z); l.push(box(g)); };
        q(G.rbox(78, 60, 42, 7)); q(G.at(G.rbox(70, 52, 12, 5), 0, 0, -26), dk); q(G.cyl([-14, 0, 18], [-14, 0, 60], 19, 19, 20)); q(G.at(G.rbox(20, 22, 30, 4), 46, sol ? 6 : -6, -10), blk.yerel ??= []); q(G.at(G.rbox(12, 16, 24, 3), 62, sol ? 6 : -6, -12), blk.yerel);
        for (const [x, y] of [[-31, -22], [31, -22], [31, 22], [-31, 22]]) bolts.push(civ([c.x + x, c.y + y, c.z - 32], [0, 0, -1], 5));
        dk.push(box(G.extrude([[-40, sol ? 40 : -40], [16, sol ? 40 : -40], [10, sol ? 78 : -78], [-34, sol ? 78 : -78]].map(([x, y]) => [x, y]), -262, -254, { bevel: 1 }))); for (const g of blk.yerel) { g.applyMatrix4(MT); blk.push(g); } }
      for (const l of L) dunya(l); dunya(bolts);
      const g = grup({ id: 'turbo', ad: 'Twin-scroll turbo (IHI)', layer: 'turbo', guven: 'cizim', patla: [360, -60, 60], bilgi: 'Yeri, boyu ve biçimi çizim 0027, 0028, 0052 ve 0056’dan ölçüldü: mil krank eksenine göre 16° dönük, türbin çıkışı arkada, soğutma pencereli plakanın önünde alüminyum kompresör var. İki turbo aynı yöne döndüğü için sol ile sağ birbirinin aynası değil. Yüzey renkleri tahmin.' },
        [[H.alu, alu], [H.iron, iron], [H.aluDark, dk], [H.black, blk], [H.celik, stl], [M.bolt, bolts]]);

      // ---- rotor: iki yanda aynı çark (aynalanmaz) ----
      const kanat = (hub, tip, ang, th, t0, faz, zc) => { const R = [], N = 5, NH = 2; for (let i = 0; i <= N; i++) { const t = lerp(t0, 1, i / N), a = [], c = [], [rh, zh] = hub(t), [rs, zs] = tip(t); for (let j = 0; j <= NH; j++) { const h = j / NH, r = lerp(rh - .8, rs, h), z = zc + lerp(zh, zs, h), p = faz + ang(t, h), d = th * (1 - .45 * h) / 2 / r; a.push(V(r * Math.cos(p - d), r * Math.sin(p - d), z)); c.push(V(r * Math.cos(p + d), r * Math.sin(p + d), z)); } R.push([...a, ...c.reverse()]); } return dolu(R); };
      const q = t => t * Math.PI / 2, zc = -TC + 8, zt = -TT, cw = [], tw = [];
      const ch = t => [8 + 23 * (1 - Math.cos(q(t))), -24 + 26 * Math.sin(q(t))], cs = t => [23.5 + 8.5 * (1 - Math.cos(q(t))), -24 + 18 * Math.sin(q(t))], cA = (t, h) => -1.15 * (1 - (1 - t) ** 2) - .42 * h * (1 - t) ** 2;
      for (let i = 0; i < 6; i++) cw.push(kanat(ch, cs, cA, 1.7, 0, i * TAU / 6, zc), kanat(ch, cs, cA, 1.4, .36, (i + .5) * TAU / 6, zc));
      const gob = (f, z) => Array.from({ length: 6 }, (_, i) => { const [r, y] = f(i / 5); return [r - .3, z + y]; });
      cw.push(don([[0, zc - 24.5], ...gob(ch, zc), [31.5, zc + 4], [12, zc + 7], [0, zc + 7]], 22), G.cyl([0, 0, zc - 32], [0, 0, zc - 24], 6, 6.8, 6));
      const th_ = t => [7 + 20 * (1 - Math.cos(q(t))), 24 - 27 * Math.sin(q(t))], ts = t => [23.5 + 6.5 * (1 - Math.cos(q(t))), 24 - 16 * Math.sin(q(t))], tA = (t, h) => (.95 + .25 * h) * (1 - t) ** 2;
      for (let i = 0; i < 11; i++) tw.push(kanat(th_, ts, tA, 2, 0, i * TAU / 11, zt));
      tw.push(don([[0, zt + 24.5], ...gob(th_, zt), [22, zt - 6], [10, zt - 9], [0, zt - 9]], 20), G.cyl([0, 0, zt + 24], [0, 0, zt + 31], 6, 4.5, 6), G.cyl([0, 0, zt - 6], [0, 0, zc + 5], 6.5, 6.5, 16));
      const rotor = new THREE.Group(), kare = new THREE.Group(); rotor.userData.hareketli = true; rotor.add(mesh(G.merge(cw), M.aluMach), mesh(G.merge(tw), M.titanium)); rotor.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
      const AY = new THREE.Matrix4().makeScale(-1, 1, 1), mk = sol ? AY.clone().multiply(MT).multiply(AY) : MT; mk.decompose(kare.position, kare.quaternion, kare.scale); kare.add(rotor); g.add(kare); rotors.push(rotor);

      // ================= WASTEGATE KLAPESİ: çıkış ağzının içinde (0027) =================
      { const yuva = [box(G.ring([-14, -19 * yon, -66], [-14, -19 * yon, -58], 21, 14)), box(G.at(G.rbox(20, 12, 16, 3), -40, -19 * yon, -60))]; dunya(yuva);
        const w = grup({ id: 'wastegate', ad: 'Elektronik wastegate', layer: 'turbo', guven: 'cizim', patla: [360, -60, 120], bilgi: 'Klape türbin çıkışının içinde görünür; açılınca egzozun bir kısmı çarkı atlayıp basıncı sınırlar. Denetleyici kutu kompresörün önündedir. Aradaki kolun yolu çizimlerde görünmüyor, konmadı.' }, [[H.iron, yuva]]);
        const kol = new THREE.Group(), k2 = new THREE.Group(); kol.add(mesh(G.merge([don([[0, 0], [18, 0], [18, 4], [12, 6], [0, 6]], 28), G.cyl([0, 0, 5], [0, 0, 12], 5, 5, 12), G.cyl([0, 0, 9], [s * -26, 0, 8], 5, 6.5, 10), G.cyl([s * -26, -15, 6], [s * -26, 15, 6], 6, 6, 14)].map(x => { x.translate(s * 26, 0, -6); return x; })), M.titanium)); kol.userData.hareketli = true;
        const p = V(-40, -19 * yon, -57); k2.add(kol); mk.decompose(k2.position, k2.quaternion, k2.scale); kol.position.set(s * p.x, p.y, p.z); w.add(k2); flaplar.push({ kol, s }); }

      // ================= TÜRBİN KALKANLARI (0027/16 üst, 22 alt) =================
      { const sh = [], pul = [], bas = [], saci = (a0, a1, t0, t1, r, n = 10, m = 15) => { const R = []; for (let i = 0; i <= n; i++) { const t = lerp(t0, t1, i / n), sat = []; for (let j = 0; j <= m; j++) { const w = j / m, a = lerp(a0, a1, w) * D, q = r(t, w); sat.push(W(Math.cos(a) * q, Math.sin(a) * q, t)); } R.push(sat); } return R; };
        const ru = (t, w) => lerp(66, Math.max(62, volRm(lerp(142, -26, w)) + 6), yum(34, 92, t)) + 6 * yum(.92, 1, w) + 3 * Math.exp(-(((t - 112) / 15) ** 2 + ((w - .64) / .1) ** 2)) + 1.8 * Math.exp(-(((t - 74) / 6) ** 2)) + 5 * yum(.12, 0, w) + 4 * yum(143, 152, t);
        const U = saci(142, -26, 26, 152, ru); sh.push(sac(U, 1.3));
        const ra = (t, w) => lerp(76, 88, yum(40, 90, t)) + 3 * Math.exp(-(((t - 84) / 7) ** 2)) + 8 * yum(.14, 0, w) + 8 * yum(.86, 1, w), B = saci(-52, -128, 20, 146, ra, 8, 9); sh.push(sac(B, 1.3));
        const tak = (R, i, j, y) => { const p = R[i][j], q = p.clone().sub(W(0, 0, yer(p).z)).normalize(); pul.push(G.cyl(p.clone().addScaledVector(q, -2), p.clone().addScaledVector(q, 2), y, y, 20)); bas.push(civ(p.clone().addScaledVector(q, 2), q, 8)); };
        tak(U, 1, 6, 13); tak(U, 7, 9, 14); tak(B, 2, 5, 12); tak(B, 6, 5, 12);
        const kol2 = [box(G.extrude([[-12, -60], [12, -60], [12, -84], [-12, -84]], -46, -42))]; dunya(kol2);
        grup({ id: 'turbin-kalkani', ad: 'Türbin ısı kalkanları', layer: 'turbo', guven: 'cizim', patla: [420, 70, 70], bilgi: 'Türbinin üstünde ve altında birer pres sac kalkan (çizim 0027 parça 16 ve 22). Kabartma dokusu fotoğraftaki komşu kalkanlardan.' }, [[H.shield, sh], [H.celik, [...pul, ...kol2]], [M.bolt, bas]]); }

      // ================= YAĞ VE SU BORULARI (0028) =================
      { const cel = [], kil = [], pir = [], br = []; const hat = (pts, r, kilif) => { const c = egri(pts), L2 = c.getLength(); cel.push(G.pipe(c, r, 0, { seg: 30, rad: 7 })); for (const [u0, u1] of kilif) { const w = []; for (let i = 0; i <= 10; i++) w.push(c.getPointAt(lerp(u0, u1, i / 10))); { const g = G.pipe(egri(w), r + 2.8, 0, { seg: 18, rad: 8 }), q = g.attributes.uv, l = L2 * (u1 - u0) * .022; for (let i = 0; i < q.count; i++) q.setXY(i, q.getX(i) * l, q.getY(i) * .96); kil.push(g); } }
          for (const e of [0, 1]) { const p = c.getPointAt(e), d = c.getTangentAt(e).multiplyScalar(e ? -1 : 1), k = x => p.clone().addScaledVector(d, x); pir.push(G.cyl(k(0), k(13), r + 4.4, r + 4.4, 6), G.cyl(k(13), k(17), r + 2.6, r + 1.2, 12), G.cyl(k(-2), k(0), r + 5.4, r + 5.4, 18)); } return c; };
        // dördü de içe ve arkaya, motorun arka yanına iner (0028'de sağa-aşağı uzanan borular; 0052'de kabukla turbo arasındaki kılıflılar)
        hat([W(0, 45, 173), W(0, 70, 173), ...(sol ? [W(4, 96, 172), [470, 236, 150], [410, 232, 194], [378, 184, 226], [328, 114, 249], [274, 88, 260]] : [W(-14, 90, 172), [440, 200, 166], [394, 190, 196], [362, 150, 226], [308, 106, 246], [262, 86, 258]])], 4.5, [[.3, .8]]);
        hat([W(-42, 12, 173), W(-58, 14, 175), ...(sol ? [[402, 98, 156], [372, 90, 200], [318, 70, 238], [264, 58, 252]] : [[422, 158, 172], [376, 142, 206], [322, 92, 238], [268, 60, 252]])], 5.5, [[.3, .8]]);
        hat([W(-42, -10, 173), W(-58, -12, 176), [412, 34, 126], [370, 8, 152], [308, -8, 200], [240, -12, 222], [184, -14, 229], [138, -14, 229]], 5.5, [[.34, .82]]);
        hat([W(0, -42, 173), W(0, -66, 173), W(-10, -90, 171), [440, -8, 166], [380, -40, 198], [290, -58, 222], [205, -62, 230], [125, -62, 231]], 9, [[.3, .8]]);
        { const g = box(G.rbox(46, 8, 26, 4)); g.applyMatrix4(new THREE.Matrix4().makeTranslation(0, -44, -173)).applyMatrix4(MT); cel.push(g); for (const x of [-16, 16]) br.push(G.bolt(W(x, -48, 173), WY(0, -1, 0), 6)); }
        grup({ id: 'turbo-borulari', ad: 'Turbo yağ ve su boruları', layer: 'turbo', guven: 'cizim', patla: [250, -150, 20], bilgi: 'Her turboda dört metal boru: yağ geliş üstten, yağ dönüş alttan, su geliş ve dönüş iç yandan; orta bölümleri ısı kılıflı (çizim 0028). Bloktaki uçlarının tam yeri tahmin.' }, [[H.boru, cel], [H.shield, kil], [H.aluMach, pir], [M.bolt, br]]); }

      // ================= ÖN KATALİZÖR + KALKANI + LAMBDA (0056/6-7, FOTO) =================
      { const inc = [], stl2 = [], sh = [], kay = [], blk2 = [], bas = [], pul = [];
        const c1 = egri([O, O.clone().addScaledVector(nT, 26), [420, 146, 366], [384, 214, 402], [350, 276, 436], [332, 305, 456]]), c2 = egri([[350, 276, 436], [318, 322, 478], [294, 345, 535], [280, 360, 600], [271, 371, 660], [265, 375, 710]]), L1 = c1.getLength(), L22 = c2.getLength();
        inc.push(dt([[60, 0], [69, 0], [69, -4], [62.5, -9], [60, -15], [57, -15], [57, -4]], 34).applyMatrix4(MT));
        inc.push(G.boru(c1, t => 60 - 11 * yum(.06, .45, t), t => 57 - 11 * yum(.06, .45, t), { seg: 24, rad: 26, icSeg: 8, icRad: 9 }));
        const rk = t => 49 + 37 * yum(.03, .24, t) - 39 * yum(.52, .76, t) + 1.8 * (Math.exp(-(((t - .27) * L22 / 4) ** 2)) + Math.exp(-(((t - .5) * L22 / 4) ** 2)));
        inc.push(G.boru(c2, rk, t => rk(t) - 2.6, { seg: 34, rad: 24, icSeg: 14, icRad: 10 }));
        for (const [c, u, r] of [[c2, .27, 87.6], [c2, .5, 87.6], [c2, .78, 47.4]]) kay.push(G.kaynak(c.getPointAt(u), c.getTangentAt(u), r + .6, 3.6, 34));
        for (const u of [.42, .74]) { const p = c1.getPointAt(u), d = c1.getTangentAt(u); inc.push(G.yon(G.lathe([[47, -8.5], [52.4, -6.5], [52.4, 6.5], [47, 8.5]], 26, true), p, d)); }
        // askı plakası: iki delikli (0056)
        const cer = u => { const p = c2.getPointAt(u), t = c2.getTangentAt(u), y = V(0, 1, 0).addScaledVector(t, -t.y).normalize(), x = y.clone().cross(t).normalize(); if (x.x < 0) x.negate(); return { p, t, x, y, at: (a, r) => p.clone().addScaledVector(x, Math.cos(a * D) * r).addScaledVector(y, Math.sin(a * D) * r) }; };
        { const e = cer(.36), g = G.extrude([[-30, 76], [30, 76], [44, 118], [40, 128], [26, 130], [10, 114], [-10, 114], [-26, 130], [-40, 128], [-44, 118]], -1.5, 1.5, { holes: [{ x: -33, y: 118, r: 4.6 }, { x: 33, y: 118, r: 4.6 }] }); g.applyMatrix4(new THREE.Matrix4().makeBasis(e.x, e.y, e.x.clone().cross(e.y)).setPosition(e.p)); stl2.push(box(g)); }
        // kalkan: kovanın üstünü ve dış yanını örter; dikiş kaburgası, dört pul
        const R = []; for (let i = 0; i <= 18; i++) { const u = lerp(.10, .70, i / 18), e = cer(u), sat = []; for (let j = 0; j <= 18; j++) { const w = j / 18, a = lerp(-48, 196, w); sat.push(e.at(a, Math.max(58, rk(u)) + 8 + 3.5 * Math.exp(-(((w - .444) * 18 / .7) ** 2)) + 6 * (yum(.05, 0, w) + yum(.95, 1, w)) - 4 * Math.exp(-(((i - 9) / 1.1) ** 2)))); } R.push(sat); } sh.push(sac(R, 1.4));
        for (const [i, j] of [[3, 3], [14, 3], [3, 14], [14, 14]]) { const p = R[i][j], q = p.clone().sub(cer(lerp(.10, .70, i / 18)).p).normalize(); pul.push(G.cyl(p.clone().addScaledVector(q, -1.5), p.clone().addScaledVector(q, 2), 12, 12, 20)); bas.push(civ(p.clone().addScaledVector(q, 2), q, 7)); }
        // lambda sondaları: kovan girişinde ve çıkış konisinde (0056 sol, FOTO)
        for (const [u, a, k] of [[.10, 60, 1], [.76, 66, -1]]) { const e = cer(u), n = e.at(a, 1).sub(e.p), p = e.at(a, rk(u) - 2), q = x => p.clone().addScaledVector(n, x);
          stl2.push(G.cyl(q(0), q(9), 12, 12, 18), G.cyl(q(9), q(17), 12.6, 12.6, 6), G.cyl(q(17), q(44), 8, 8, 16), G.cyl(q(44), q(50), 6.6, 6.6, 14)); const pl = cer(.36), uc = [.5, 1].map(f => q(84).lerp(pl.at(90, 104).addScaledVector(pl.x, 6 * k).addScaledVector(pl.t, -k * 9), f).add(V(0, f < 1 ? 30 : 0, 0))); blk2.push(G.cyl(q(50), q(62), 6, 4.4, 12), G.pipe([q(60), q(82), ...uc], 3.1, 0, { seg: 20, rad: 5 }), G.at(G.rbox(26, 30, 15, 3), uc[1].x, uc[1].y, uc[1].z)); }
        grup({ id: 'katalizor', ad: 'Ön katalizör ve ısı kalkanı', layer: 'egzoz', guven: 'cizim', patla: [150, 40, 260], bilgi: 'Türbin çıkışından dik yükselip içe dönen ön katalizör (çizim 0056 parça 6-7) ve fotoğraftaki kabartmalı kalkanı, lambda sondaları. Arkasındaki partikül filtresi ve susturucu araca bağlı olduğu için burada yok.' },
          [[H.inconelPlain, inc], [H.celik, [...stl2, ...pul]], [H.shield, sh], [H.kaynak, kay], [H.black, blk2], [M.bolt, bas]]);
        akis(EF.cikis, [W(0, 0, 96), W(0, 0, 30), ...c1.getSpacedPoints(8), ...c2.getSpacedPoints(10).slice(1), [262, 378, 800]], s, b); }
    }
  }

  function update(st) {
    for (const r of rotors) r.rotation.z = st.turboAngle * D;
    const ac = Math.min(1, Math.max(0, st.boost / 1.35)) * .6; for (const f of flaplar) f.kol.rotation.y = -f.s * ac;
  }
  // kabuk alttan açık: borularla kafa arasındaki dar aralık alttan görünür, iç yüz ayıklaması burada çalışmasın
  (app.acikBolge ??= []).push([215, 430, 0, 150, -225, 235]);
  update(st);
  return { root, update };
}
