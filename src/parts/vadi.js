// V'NİN İÇİ VE EMME: yağ-su eşanjörü, yağ filtresi, termostat, iki emme plenumu, kelebekler, süs örtüsü, yağ tankı, karbon kapak, havalandırma hortumları.
// Kaynak: parça çizimleri 0016 (filtre), 0019 (plenum, örtü), 0020 (kelebek), 0026 (hortumlar), 0031 (eşanjör), 0032 (termostat), 0058 (tank) ve motor bölmesi fotoğrafı.
// Ölçü: çizimlere kamera oturtularak motor ölçeğinde okundu, payı ±8 mm; "tahmin" yazanlar hiçbir kaynakta ölçülemedi.
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

export function build({ THREE, S, K, G, M, CYL, app, reg, mesh }) {
  const root = new THREE.Group(), H = M.h, TAU = Math.PI * 2, D = Math.PI / 180, R2 = Math.SQRT1_2;
  const V = (x, y, z) => new THREE.Vector3(x, y, z), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), sm = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  // düzgün tablo: eğimi komşu noktalardan alınan kübik geçiş (basamaklı geçiş karbon yüzeyde dalga yapıyordu)
  const tablo = (t, x) => { const n = t.length - 1; if (x <= t[0][0]) return t[0][1]; if (x >= t[n][0]) return t[n][1]; let i = 0; while (t[i + 1][0] < x) i++; const m = k => { const a = t[Math.max(0, k - 1)], c = t[Math.min(n, k + 1)]; return (c[1] - a[1]) / (c[0] - a[0]); }, h = t[i + 1][0] - t[i][0], f = (x - t[i][0]) / h, g = f * f, q = g * f;
    return (2 * q - 3 * g + 1) * t[i][1] + (q - 2 * g + f) * h * m(i) + (3 * g - 2 * q) * t[i + 1][1] + (q - g) * h * m(i + 1); };
  const egri = pts => new THREE.CatmullRomCurve3(pts.map(p => p.isVector3 ? p : V(...p)), false, 'centripetal');
  const ekle = (meta, listeler) => { const g = new THREE.Group(); for (const [mat, l] of listeler) if (l.length) { const ozel = mat.userData.detay?.[1] === 'uv' && mat !== H.carbon && mat !== H.carbonMatt; g.add(mesh(ozel ? G.merge(l) : G.boxUV(G.merge(l)), mat)); } root.add(reg(g, meta)); return g; };
  // X, Y, Z eksenlerine ve o noktasına yerleştir
  const yer = (g, o, X, Y, Z) => { g.applyMatrix4(new THREE.Matrix4().makeBasis(X, Y, Z)); g.translate(o.x, o.y, o.z); return g; };
  // hafif inbus cıvata: pul + pahlı silindirik baş + altıgen çukur (G.bolt'un yarı üçgeni; bu grupta 60'tan çok var)
  const inbus = (p, n, d = 6) => { const m = 12, y = d * .16, t = y + d * .8, R = d * .82, P = [], N = [], h = (q, yy, k = m, a0 = 0) => Array.from({ length: k }, (_, i) => { const a = a0 + i / k * TAU; return [Math.cos(a) * q, yy, Math.sin(a) * q]; });
    const uc = (a, b, c, na, nb, nc) => { P.push(...a, ...b, ...c); N.push(...na, ...nb, ...nc); }, rad = (q, dy, dr) => { const l = Math.hypot(q[0], q[2]) || 1, k = Math.hypot(dy, dr) || 1; return [q[0] / l * dy / k, -dr / k, q[2] / l * dy / k]; };
    const kus = (A, B) => { const dy = B[0][1] - A[0][1], dr = Math.hypot(B[0][0], B[0][2]) - Math.hypot(A[0][0], A[0][2]); A.forEach((a, i) => { const j = (i + 1) % A.length, b = B[i], c = A[j], e = B[j], f = q => rad(q, dy, dr); uc(a, b, c, f(a), f(a), f(c)); uc(c, b, e, f(c), f(a), f(c)); }); };
    kus(h(d * 1.16, 0), h(R, y * 1.35)); const ust = [0, 1, 0]; kus(h(R, y * 1.2), h(R, t - d * .1)); kus(h(R, t - d * .1), h(R - d * .11, t));
    const A = h(R - d * .11, t), B = h(d * .44, t, 6), C = h(d * .44, t - d * .4, 6); for (let i = 0; i < 6; i++) { const j = (i + 1) % 6, a = A[2 * i], b = A[2 * i + 1], c = A[(2 * i + 2) % m], e = B[i], f = B[j]; uc(a, e, b, ust, ust, ust); uc(b, e, f, ust, ust, ust); uc(b, f, c, ust, ust, ust);
      const g = B[i], k = B[j], nn = V(-(g[0] + k[0]), 0, -(g[2] + k[2])).normalize().toArray(); uc(g, C[i], k, nn, nn, nn); uc(k, C[i], C[j], nn, nn, nn); if (i > 1) uc(C[0], C[i], C[i - 1], ust, ust, ust); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.rotateY((d * 7.13 + (p.x ?? p[0]) * .37 + (p.z ?? p[2]) * .61) % 1.047); return G.yon(g, p, n); };
  // Seyreltme: sık hesaplanan ızgaradan, yüzeyi tol mm'den çok kaydırmayan satır/sütunları seçer; normaller sık ızgaradan alınır, ışık aynı kalır.
  const sec = (n, al, tol, kapali = false) => { const tut = new Set([0, n]); const bol = (a, b) => { if (b - a < 2) return; let en = 0, ei = -1; for (let i = a + 1; i < b; i++) { const e = al(a, b, i); if (e > en) { en = e; ei = i; } } if (en > tol) { tut.add(ei); bol(a, ei); bol(ei, b); } };
    if (kapali) { const u = Math.round(n / 3), v = Math.round(2 * n / 3); tut.add(u); tut.add(v); bol(0, u); bol(u, v); bol(v, n); } else bol(0, n); return [...tut].sort((a, b) => a - b); };
  const kayma = (a, b, p) => { const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, vx = p.x - a.x, vy = p.y - a.y, vz = p.z - a.z, l = ux * ux + uy * uy + uz * uz, t = l ? clamp((ux * vx + uy * vy + uz * vz) / l, 0, 1) : 0; return Math.hypot(vx - ux * t, vy - uy * t, vz - uz * t); };
  const seyrek = (hal, tol, kapali) => { const m = hal[0].length, n = hal.length, en = (k, f) => { let e = 0; for (let q = 0; q < k.length; q++) { const x = f(k[q]); if (x > e) e = x; } return e; }, hepsi = hal[0].map((_, j) => j);
    const sat = sec(n - 1, (a, b, i) => en(hepsi, j => kayma(hal[a][j], hal[b][j], hal[i][j])), tol), sut = sec(kapali ? m : m - 1, (a, b, j) => en(sat, i => kayma(hal[i][a], hal[i][b % m], hal[i][j])), tol, kapali); return [sat, sut]; };
  const sade = (p, tol = .15) => { const v = p.map(q => V(q[0], q[1], 0)), n = p.length; return sec(n, (a, b, i) => kayma(v[a], v[b % n], v[i]), tol, true).slice(0, -1).map(i => p[i]); };

  // ---------- halka dizisinden kapalı katı ----------
  function kati(hal, { crease = .62, ters = false, tol = .36 } = {}) {
    const m = hal[0].length, n = hal.length, P = [], I = []; for (const h of hal) for (const p of h) P.push(p.x, p.y, p.z);
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < m; j++) { const q = i * m + j, q1 = i * m + (j + 1) % m; I.push(q, q1, q + m, q1, q1 + m, q + m); }
    for (const e of [0, n - 1]) { const c = P.length / 3, o = hal[e].reduce((s, p) => s.add(p), V(0, 0, 0)).divideScalar(m); P.push(o.x, o.y, o.z); for (let j = 0; j < m; j++) { const a = e * m + j, b = e * m + (j + 1) % m; e ? I.push(c, a, b) : I.push(c, b, a); } }
    const g = yonle(P, I, crease, ters); if (n < 3 && m < 12) return g;
    const [sat, sut] = seyrek(hal, tol, true), A = g.attributes.normal.array, cv = g.userData.cevrik, Q = [], N = [], koy = (h, k) => { Q.push(h.x, h.y, h.z); N.push(A[k * 3], A[k * 3 + 1], A[k * 3 + 2]); };
    for (let u = 0; u < sat.length - 1; u++) for (let w = 0; w < sut.length - 1; w++) { const i0 = sat[u], i1 = sat[u + 1], j0 = sut[w], j1 = sut[w + 1], k = (i, j) => (i * m + j) * 6; ag(koy, [hal[i0][j0], k(i0, j0)], [hal[i0][j1 % m], k(i0, j1 - 1) + (cv ? 2 : 1)], [hal[i1][j0], k(i1 - 1, j0) + (cv ? 1 : 2)], [hal[i1][j1 % m], k(i1 - 1, j1 - 1) + (cv ? 5 : 4)], cv); }
    for (const e of [0, n - 1]) { const o = hal[e].reduce((s, p) => s.add(p), V(0, 0, 0)).divideScalar(m), t = ((n - 1) * m * 2 + (e ? m : 0)) * 3; for (let w = 0; w < sut.length - 1; w++) { const a = hal[e][sut[w]], b = hal[e][sut[w + 1] % m], k = t + sut[w] * 3, k2 = t + (sut[w + 1] - 1) * 3; if (!!e !== cv) { koy(o, k); koy(a, k + 1); koy(b, k2 + 2); } else { koy(o, k); koy(b, k2 + 1); koy(a, k + 2); } } }
    return dizi(Q, N);
  }
  const ag = (koy, a, b, c, d, cv) => { for (const q of cv ? [a, c, b, b, c, d] : [a, b, c, b, d, c]) koy(...q); };
  const dizi = (Q, N) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(Q, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); return g; };
  function yonle(P, I, crease, ters) {
    let v = 0; const a = V(0, 0, 0), b = V(0, 0, 0), c = V(0, 0, 0); for (let i = 0; i < I.length; i += 3) { a.fromArray(P, I[i] * 3); b.fromArray(P, I[i + 1] * 3); c.fromArray(P, I[i + 2] * 3); v += a.dot(b.cross(c)); }
    const cevrik = (v < 0) !== ters; if (cevrik) for (let i = 0; i < I.length; i += 3) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); const o = toCreasedNormals(g, crease); o.userData.cevrik = cevrik; return o;
  }
  // (x,z) düzleminde süper-elips kesitli, y boyunca yükselen gövde. kes: [y, cx, cz, hx, hz, p]
  const superH = ([y, cx, cz, hx, hz, p], w, n) => Array.from({ length: n }, (_, j) => { const a = (j + .5) / n * TAU, c = Math.cos(a), s = Math.sin(a); return V(cx + Math.sign(c) * Math.abs(c) ** (2 / p) * (hx - w), y, cz + Math.sign(s) * Math.abs(s) ** (2 / p) * (hz - w)); });
  const sik = (t, n) => Array.from({ length: n + 1 }, (_, k) => { const q = k / n * (t.length - 1), i = Math.min(t.length - 2, q | 0), f = q - i, a = t[Math.max(0, i - 1)], b = t[i], c = t[i + 1], d = t[Math.min(t.length - 1, i + 2)]; return b.map((_, j) => .5 * (2 * b[j] + (c[j] - a[j]) * f + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * f * f + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * f ** 3)); });
  // köşeleri yuvarlatılmış çokgen: her köşe 5, her kenar kn nokta (kesitler arasında nokta sırası sabit)
  const yuvarla = (k, r, kn = 6) => { const o = [], n = k.length; for (let i = 0; i < n; i++) { const A = k[(i + n - 1) % n], B = k[i], C = k[(i + 1) % n], u = V(A[0] - B[0], A[1] - B[1], 0), w = V(C[0] - B[0], C[1] - B[1], 0), q = Math.min(r[i], u.length() * .45, w.length() * .45); u.normalize(); w.normalize();
      const a = [B[0] + u.x * q, B[1] + u.y * q], c = [B[0] + w.x * q, B[1] + w.y * q]; for (let j = 0; j < 5; j++) { const t = j / 4, s = 1 - t; o.push([s * s * a[0] + 2 * s * t * B[0] + t * t * c[0], s * s * a[1] + 2 * s * t * B[1] + t * t * c[1]]); }
      const Nx = k[(i + 2) % n], x = V(Nx[0] - C[0], Nx[1] - C[1], 0), y = V(B[0] - C[0], B[1] - C[1], 0), q2 = Math.min(r[(i + 1) % n], x.length() * .45, y.length() * .45); y.normalize(); const e = [C[0] + y.x * q2, C[1] + y.y * q2]; for (let j = 1; j <= kn; j++) { const t = j / (kn + 1); o.push([c[0] + (e[0] - c[0]) * t, c[1] + (e[1] - c[1]) * t]); } } return o; };
  // kapalı 2B konturu içe kaydır (d bir sayı ya da nokta başına dizi)
  const ice = (p, d) => { let A = 0; const n = p.length; p.forEach((q, i) => { const r = p[(i + 1) % n]; A += q[0] * r[1] - r[0] * q[1]; }); const s = A > 0 ? 1 : -1; return p.map((q, i) => { const a = p[(i + n - 1) % n], b = p[(i + 1) % n], tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1, k = typeof d === 'number' ? d : d[i]; return [q[0] - s * ty / l * k, q[1] + s * tx / l * k]; }); };
  const kose4 = (x0, z0, x1, z1, r, n = 6) => { const p = []; [[x1 - r, z1 - r, 0], [x0 + r, z1 - r, 1], [x0 + r, z0 + r, 2], [x1 - r, z0 + r, 3]].forEach(([cx, cz, q]) => { for (let i = 0; i <= n; i++) { const a = (q + i / n) * Math.PI / 2; p.push([cx + r * Math.cos(a), cz + r * Math.sin(a)]); } }); return p; };
  const kalip = (p, a, b, o = {}) => G.extrude(p, a, b, { bs: 1, seg: 12, ...o });
  // (x,z) konturunu y0..y1 arasında yükselt
  const levha = (pts, y0, y1, o = {}) => { const g = kalip(pts.map(([x, z]) => [x, -z]), y0, y1, { ...o, holes: (o.holes || []).map(h => Array.isArray(h) ? h.map(([x, z]) => [x, -z]) : ({ x: h.x, y: -h.z, r: h.r })) }); g.rotateX(-Math.PI / 2); return g; };
  // ince hortum kelepçesi: bant, kilit ve vida (G.kelepce'nin hafifi)
  const kelepce = (p, d, r, w, don) => { const R = r + 1.6, g = G.merge([G.lathe([[r - .3, -w / 2], [R, -w / 2], [R, w / 2], [r - .3, w / 2]], 18, true), G.at(new THREE.BoxGeometry(6.6, w * .8, 6.6), -5, 0, R + 2), G.at(new THREE.BoxGeometry(6.6, w * .8, 6.6), 6, 0, R + 2), G.cyl([-15, 0, R + 3], [12, 0, R + 3], 1.9, 1.9, 6), G.cyl([10, 0, R + 3], [15, 0, R + 3], 3.9, 3.9, 6)]); g.rotateY(don); return G.yon(g, p, d); };
  // hızlı bağlantı dirseği: hortum ucundaki siyah plastik gövde ve iki halka (0026)
  const baglanti = (p, d, r) => { const n = d.clone().normalize(), e = k => p.clone().addScaledVector(n, k); return [G.cyl(e(-2), e(20), r + 2.6, r + 1.6, 12), G.cyl(e(2), e(6), r + 5, r + 5, 14), G.cyl(e(13), e(16), r + 3.6, r + 3.6, 14)]; };

  // ================= YAĞ-SU EŞANJÖRÜ (0031; yeri 0016 ve 0019) =================
  const EZ = [-62, 180], EY = 163, EH = 95, EW = 58;
  {
    const al = [], cv = [], dol = [], et = [], N = 9;
    const kont = d => kose4(-EW + d, EZ[0] + d, EW - d, EZ[1] - d, 22 - d, N), hal = (y, d) => kont(d).map(([x, z]) => V(x, y, z));
    al.push(kati([hal(EY - 9, -2), hal(EY + 3, -2), hal(EY + 4.5, -.4), hal(EY + 7, -.4), hal(EY + 8, 0), hal(EY + EH - 3.5, 0), hal(EY + EH - 1, 1), hal(EY + EH, 3.5)], { crease: .5 }));
    // taban flanşı: 7 kulak (önde 3, yanlarda birer, arkada 2)
    const kul = [[56, -64], [0, -73], [-58, -67], [-66, 16], [66, 60], [-56, 184], [50, 190]];
    const fl = []; for (let i = 0; i < 150; i++) { const a = i / 150 * TAU, cx = 0, cz = (EZ[0] + EZ[1]) / 2, c = Math.cos(a), s = Math.sin(a), h = 125.5, k = 1 / ((Math.abs(c) / 62.5) ** 6 + (Math.abs(s) / h) ** 6) ** (1 / 6); let x = cx + c * k, z = cz + s * k; for (const [ex, ez] of kul) { const q = Math.exp(-(((x - ex) ** 2 + (z - ez) ** 2) / 190)); x += (ex - x) * q * .15 + Math.sign(ex - x) * 0; x += (ex + Math.sign(ex || 0) * 7 - x) * q * .55 * (Math.abs(ex) > 30 ? 1 : 0); z += (ez + Math.sign(ez - cz) * 9 - z) * q * .6 * (Math.abs(ez - cz) > 90 ? 1 : 0); } fl.push([x, z]); }
    al.push(levha(sade(fl, .3), EY - 9, EY + .5, { bevel: 1, holes: [kont(-1.2)] })); for (const [x, z] of kul) cv.push(inbus([x, EY + .5, z], [0, 1, 0], 6));
    et.push(levha(kose4(-27, 20, 27, 76, 4, 3), EY + EH - .4, EY + EH + .35)); // üstteki etiketin yeri; yazısı çizimde okunmuyor, boş bırakıldı
    // altındaki iki dolgu: üstü geniş, alta doğru daralan, ortası köprü gibi oyuk (yüksekliği bizim vadi tabanına göre: tahmin)
    for (const [z0, z1] of [[-58, 50], [66, 176]]) { const p = [[-60, EY - 9.5], [60, EY - 9.5], [60, EY - 14], [35, 131], [22, 130], [18, 142], [12, 147], [-12, 147], [-18, 142], [-22, 130], [-35, 131], [-60, EY - 14]]; dol.push(kalip(p, z0, z1, { bevel: 2 })); }
    ekle({ id: 'esanjor', ad: 'Yağ-su eşanjörü', layer: 'yag', guven: 'cizim', patla: [0, 190, 0], bilgi: 'V’nin içini dolduran 24 cm boyunda, yuvarlatılmış köşeli metal kutu: yağın ısısını soğutma suyuna aktarır. Parça çizimi 0031’den; altındaki dolguların yüksekliği tahmin.' },
      [[H.alu, al], [H.celik, cv], [H.plastic, dol], [H.aluMach, et]]);
  }

  // ================= YAĞ FİLTRESİ (0016; yerinde duruşu 0032) =================
  {
    const al = [], mk = [], sy = [], cv = [], ped = [], a = 30 * D, ek = V(0, Math.cos(a), Math.sin(a)), yan = V(1, 0, 0), dik = yan.clone().cross(ek).negate(), T0 = V(-3, 252, 212), e = k => T0.clone().addScaledVector(ek, k);
    // blok dökümünün arka yükseltisi: filtre bunun üstüne oturur
    ped.push(kalip([[-64, 240], [64, 240], [66, 226], [66, 176], [30, 118], [-30, 118], [-66, 176], [-66, 226]], 186, 249.8, { bevel: 2.5 }));
    root.add(reg((() => { const g = new THREE.Group(); g.add(mesh(G.boxUV(G.merge(ped)), H.alu)); return g; })(), { id: 'blok', ad: 'Motor bloğu', layer: 'govde', bilgi: 'V’nin arkasındaki yükseltiye yağ filtresi oturur.', guven: 'tahmin', patla: [0, 0, 0] }));
    // dört kulaklı taban, eğik gövde ve payandalar
    const tb = [[-58, 252], [-58, 238], [-50, 232], [-50, 200], [-56, 192], [-48, 183], [-36, 188], [34, 188], [44, 180], [56, 184], [56, 196], [48, 204], [44, 240], [36, 250], [22, 254], [-46, 254]]; al.push(levha(tb, 240, 249, { bevel: 1.2, holes: [{ x: -3, z: 208, r: 26 }] }));
    for (const [x, z] of [[-51, 245], [-49, 191], [49, 189], [34, 246]]) { al.push(G.bos([x, 248.5, z], [x, 253, z], 8, 7.4, 2, 10)); cv.push(inbus([x, 253, z], [0, 1, 0], 6)); }
    al.push(G.yon(G.lathe([[0, -14], [30, -14], [35, 4], [38.5, 18], [40, 34], [40, 52], [43.5, 56], [43.5, 74], [38, 74], [38, 58], [0, 56]], 24), T0, ek));
    for (const [x, z] of [[-44, 240], [-42, 192], [42, 192], [32, 242]]) { const p = V(x, 249, z), q = e(40).addScaledVector(yan, Math.sign(x) * 32).addScaledVector(dik, z < 215 ? 20 : -20), n = V(0, 0, 1).cross(q.clone().sub(p)).normalize(); al.push(kati([[-2.6, 0], [2.6, 0]].map(([w]) => [p.clone().addScaledVector(V(0, 0, 1), w), q.clone().addScaledVector(V(0, 0, 1), w), e(8).addScaledVector(yan, Math.sign(x) * 20).addScaledVector(V(0, 0, 1), w), V(x * .55, 249, z + w)]), { crease: .3 })); }
    // siyah vidalı kapak: dişli etek, tırtıklı kuşak, üstte çukur ve üç anahtar çıkıntısı
    const kp = g => yer(g, e(74), yan, dik, ek);
    mk.push(G.yon(G.lathe([[0, 60], [36, 60], [36, 74], [41, 75], [46, 78], [46, 98], [44.5, 103], [38, 108], [30, 110], [27, 106], [0, 105]], 28), T0, ek));
    mk.push(kp(kalip(G.gearShape(47.6, 26, 1.8), 4.5, 23))); for (let i = 0; i < 3; i++) { const g = kalip([[18, -8], [38, -11], [38, 11], [18, 8]], 27, 36, { bevel: 1.5 }); g.rotateZ(i * TAU / 3 + .5); mk.push(kp(g)); }
    sy.push(G.yon(G.lathe([[43, 74], [44.6, 74], [44.6, 76.6], [43, 76.6]], 24, true), T0, ek));
    // iki algılayıcı: yağ sıcaklığı ve basıncı (0032/6-7)
    for (const [x, y, z, n] of [[-40, 266, 196, [-.75, .25, -.6]], [-46, 262, 226, [-.95, .2, -.1]]]) { const N = V(...n).normalize(), p = V(x, y, z), q = k => p.clone().addScaledVector(N, k); al.push(G.cyl(q(-14), q(2), 10, 9, 14)); cv.push(G.cyl(q(2), q(9), 9, 9, 6)); mk.push(G.cyl(q(9), q(24), 8.5, 8.5, 14), G.yasla(G.rbox(17, 13, 18, 2, 1), q(31), N)); }
    ekle({ id: 'yag_filtresi', ad: 'Yağ filtresi', layer: 'yag', guven: 'cizim', patla: [0, 250, 110], bilgi: 'V’nin arkasında, geriye yatık durur; siyah vidalı kapağı üstten sökülür. Süs örtüsünün kubbesi bu kapağın üstünü açıkta bırakmamak için kabarır. Çizim 0016.' },
      [[H.alu, al], [H.black, mk], [H.rubber, sy], [H.celik, cv]]);
  }

  // ================= TERMOSTAT GÖVDESİ (0032) =================
  {
    const al = [], cv = [], mk = [], c = V(-4, 236, -112);
    al.push(levha([[-66, -150], [-30, -150], [-20, -140], [22, -140], [34, -150], [66, -150], [70, -138], [58, -124], [54, -92], [66, -82], [60, -70], [40, -74], [-44, -74], [-62, -70], [-68, -82], [-56, -94], [-58, -126], [-70, -138]], 196, 206, { bevel: 1.5 }));
    for (const [x, z] of [[-61, -141], [60, -141], [60, -78], [-60, -78]]) { al.push(G.bos([x, 205, z], [x, 214, z], 8.5, 7.6, 3, 10)); cv.push(inbus([x, 214, z], [0, 1, 0], 6)); }
    // blokla arasındaki ayak
    al.push(kalip([[-50, 197], [50, 197], [46, 170], [26, 122], [-26, 122], [-46, 170]], -146, -76, { bevel: 3 }));
    al.push(kati(sik([[204, -4, -110, 50, 34, 3], [214, -4, -110, 42, 33, 2.8], [232, -4, -111, 37, 33, 2.4], [252, -4, -111, 35, 32, 2.3], [264, -4, -111, 29, 26, 2.2], [268, -4, -111, 20, 18, 2]], 12).map(k => superH(k, 0, 32))));
    // üstte iki kör ağız ve dik kulak
    for (const [x, z, r] of [[14, -96, 13], [-22, -100, 12]]) { al.push(G.bos([x, 250, z], [x, 275, z], r + 1, r, 4, 14)); mk.push(G.cyl([x, 274.6, z], [x, 275.4, z], r * .62, r * .62, 18)); }
    al.push(kalip([[-14, 255], [12, 255], [10, 284], [4, 291], [-6, 291], [-12, 284]], -92, -84, { bevel: 1.5, holes: [{ x: -1, y: 281, r: 4.2 }] }));
    // 1. ağız: öne uzanan kalın boru, yanında yuvarlak uçlu uzun kabartma, ucunda boğum
    const b1 = egri([[12, 238, -112], [24, 240, -150], [34, 240, -205], [38, 236, -262], [39, 233, -292]]); al.push(G.boru(b1, t => t > .93 ? 25.6 - 1.6 * Math.abs(t - .965) / .035 : 24, 20.5, { seg: 15, rad: 20, icSeg: 3, icRad: 9 }));
    al.push(G.pipe(egri([b1.getPointAt(.3).add(V(22.5, 6, 0)), b1.getPointAt(.5).add(V(23, 6, 0)), b1.getPointAt(.72).add(V(23.2, 6, 0))]), 4.2, 0, { seg: 5, rad: 7 })); al.push(G.kaynak(b1.getPointAt(.86), b1.getTangentAt(.86), 24, 3.6, 20)); al.push(G.at(G.rbox(9, 9, 10, 2, 1), 37, 263, -256));
    // 2. ağız: dört cıvatalı kare flanş ve aşağı dönen dirsek
    const N = V(-.62, .04, -.78).normalize(), F = V(-34, 238, -143), X = V(0, 1, 0).cross(N).normalize(), Y = N.clone().cross(X), f = (g, k) => yer(g, F.clone().addScaledVector(N, k), X, Y, N);
    al.push(G.cyl(F.clone().addScaledVector(N, -34), F, 30, 31, 22)); for (const [k, r] of [[0, 34], [10.5, 33.4]]) al.push(f(kalip(kose4(-r, -r, r, r, 9, 4), 0, 9, { bevel: 1.2, holes: [{ x: 0, y: 0, r: 21 }] }), k)); mk.push(f(kalip(kose4(-33.6, -33.6, 33.6, 33.6, 9, 4), 0, 1.6), 9));
    for (const x of [-25, 25]) for (const y of [-25, 25]) cv.push(inbus(F.clone().addScaledVector(X, x).addScaledVector(Y, y).addScaledVector(N, 19.5), N, 6));
    const b2 = egri([F.clone().addScaledVector(N, 16), F.clone().addScaledVector(N, 34), V(-62, 234, -198), V(-63, 226, -232), V(-66, 212, -264), V(-74, 189, -291), V(-80, 168, -307)]); al.push(G.boru(b2, t => t > .92 ? 26.4 - 1.6 * Math.abs(t - .96) / .04 : 24.8, 21, { seg: 15, rad: 20, icSeg: 3, icRad: 9 })); al.push(G.kaynak(b2.getPointAt(.66), b2.getTangentAt(.66), 24.8, 4, 20)); al.push(G.kab([b2.getPointAt(.12).add(V(-6, 24, -4)), b2.getPointAt(.3).add(V(-8, 23, -5)), b2.getPointAt(.5).add(V(-10, 21, -8))], 3, 5, [-.3, 1, -.3]));
    // radyatör hortumları motorla birlikte gelmez: iki ağız da sergideki motorlarda olduğu gibi kelepçeli kör kapakla kapalı
    for (const [b, r] of [[b1, 25.6], [b2, 26.4]]) { const P = b.getPointAt(1), T = b.getTangentAt(1), q = t => P.clone().addScaledVector(T, t); mk.push(G.cyl(q(-15), q(3), r + 2.2, r + 2, 30), G.cyl(q(3), q(5.5), r + 2, r - 1, 30), G.cyl(q(5.5), q(7), r - 6, r - 7, 24)); cv.push(G.cyl(q(-11), q(-4.5), r + 3, r + 3, 30)); }
    ekle({ id: 'termostat', ad: 'Termostat gövdesi', layer: 'yag', guven: 'cizim', patla: [0, 210, -230], bilgi: 'Eşanjörün önünde durur. Motor soğukken suyu kısa devrede dolaştırır, ısınınca kare flanşlı ağızdan radyatörlere yollar. Biçimi çizim 0032’den, mm yeri tahmin.' }, [[H.alu, al], [H.celik, cv], [H.black, mk]]);
  }

  // ================= EMME PLENUMLARI VE KELEBEKLER (0019, 0020; yerinde duruşu 0058; doku fotoğraftan) =================
  const dudakY = z => 365 - .24 * z;                                                   // iç üst kenar: önde yüksek, arkaya doğru alçalır (0058)
  const kelebekler = [], NR = V(.73, .62, .29).normalize();                            // kelebek flanşının yönü: dışa, yukarı, hafif arkaya (0019 + 0058)
  app.flow ??= {}; app.flow.emme ??= []; app.flow.sarj ??= [];
  for (const b of [0, 1]) {
    const s = K.out(b), zo = b ? S.BANK_OFFSET : -S.BANK_OFFSET, P = (x, y, z) => V(s * x, y, z + zo), kb = [], fi = [], cv = [], hf = [], mk = [], sen = [];
    const KN = 9, kesit = z => {
      const ar = Math.max(0, (z - 140) / 52), yl = dudakY(z) - 4 - 26 * ar * ar, xi = 57 + 10 * ar * ar, xo = 149 - 13 * ar * ar - 5 * sm((-120 - z) / 80), yo = yl - .47 * (xo - xi) - 4 * sm((-90 - z) / 60);
      const A = [104, 237.5], B = [133.6, 266.8], p = yuvarla([A, B, [xo, Math.max(yo, 277)], [xi, yl]], [5, 7, 15, 7], KN);
      // dış yan yüz: her silindir hizasında sığ cep, aralarda dolu yastık (0019)
      const y1 = Math.max(yo, 277) - 270, d = p.map(() => 0), u = Math.abs(((z + 208) / 104 % 1 + 1) % 1 - .5), yas = sm((u - .27) / .09); for (let j = 0; j < KN; j++) { const f = (j + 1) / (KN + 1), ust = sm((.93 - f) / .16), alt = sm((f - .06) / .12); d[(5 + KN) + 5 + j] = clamp(y1 / 9, 0, 8.5) * ust * alt * sm((z + 160) / 14) * sm((170 - z) / 22) * (1 - (f < .55 ? .72 : 0) * (1 - yas) * sm((z + 118) / 12)); }
      const on = clamp((-z - 178) / 20, 0, 1), arka = clamp((z - 164) / 28, 0, 1), uc = 19 * (1 - Math.sqrt(1 - on * on)) + 24 * (1 - Math.sqrt(1 - arka * arka)); return ice(p, d.map(q => q + uc)); };
    const zs = [-198, -197.6, -196.4, -194, -190, -185, -178]; for (let z = -172; z <= 164; z += 6) zs.push(z); zs.push(172, 179, 185, 189, 191.4, 192);
    const dis = zs.map(z => kesit(z).map(([x, y]) => P(x, y, z))), zi = [-190, -178, -150, -100, -50, 0, 50, 100, 150, 178, 184];
    kb.push(kati(dis), kati(zi.map(z => ice(kesit(z), 4.5).map(([x, y]) => P(x, y, z))), { ters: true, tol: 2 }));
    // üst iç kenarda örtüyü taşıyan ince dudak
    kb.push(G.pipe([-186, -120, -60, 0, 60, 120, 164].map(z => P(58, dudakY(z) - 3.4 - 26 * Math.max(0, (z - 140) / 52) ** 2, z)), 3.4, 0, { seg: 12, rad: 6 }));
    // taban flanşı: kafanın emme yüzüne tek parça oturur, arada boru yok; kulaklar silindir aralarında
    const n = V(-s * R2, R2, 0), yk = V(s * R2, R2, 0), O = P(127.3, 243.2, 0).addScaledVector(n, .5), kz = [-196, -93, 11, 115, 196], X = V(0, 0, s), kon = [];
    const yarim = z => { const u = Math.max(0, (Math.abs(z) - 190) / 17); return (25 + 11 * Math.max(...kz.map(k => Math.exp(-(((z - k) / 11) ** 4))))) * Math.sqrt(Math.max(.02, 1 - u * u)); };
    for (let z = -206.6; z <= 206.7; z += 5.9) kon.push([z, yarim(z)]); const kont = [...kon, ...kon.slice().reverse().map(([z, h]) => [z, -h])].map(([z, h]) => [s * z, h]); if (s < 0) kont.reverse(); const kontS = sade(kont, .35);
    kb.push(yer(kalip(kontS, 0, 12, { bevel: 1.2, holes: CYL.filter(c => c.bank === b).map(c => ({ x: s * (c.z - zo), y: 0, r: 20 })), seg: 8 }), O, X, yk, n)); fi.push(yer(kalip(kontS.map(([z, h]) => [z, h * 1.012]), -.4, .9), O, X, yk, n));
    for (const z of kz) for (const h of [-28.5, 28.5]) { const p = O.clone().addScaledVector(yk, h).add(V(0, 0, z)); kb.push(G.bos(p.clone().addScaledVector(n, 11), p.clone().addScaledVector(n, 17), 8.4, 7.8, 2.5, 9)); cv.push(inbus(p.addScaledVector(n, 17), n, 6)); }
    // arka üstteki yazı: düz blok harf, logo çizilmedi
    { const e = Math.atan(.47), nt = V(s * Math.sin(e), Math.cos(e), .22).normalize(), zE = V(0, 0, -1).addScaledVector(nt, nt.z).normalize().multiplyScalar(s > 0 ? 1 : -1), yE = nt.clone().cross(zE), tx = G.text('FERRARI', 25, 4); hf.push(yer(tx, P(86, dudakY(68) - 4 - .47 * 29 - .6, 68), zE, yE, nt)); }
    // havalandırma ağızları (0019/6-7): iç duvarda iki boğaz, rakor ve hortum ucu
    for (const [z, y] of [[-148, 372], [-104, 364]]) { const N = V(-s * .94, -.3, -.16).normalize(), p = P(66, y, z), q = k => p.clone().addScaledVector(N, k); kb.push(G.bos(q(-8), q(20), 14, 12.4, 5, 14)); cv.push(G.cyl(q(20), q(26), 9.6, 9.6, 6), G.cyl(q(26), q(44), 5, 5, 10), G.cyl(q(38), q(41), 6.2, 6.2, 10)); }
    kb.push(G.bos(P(92, 340, -190), P(92, 340, -204), 10, 9, 3, 16)); cv.push(G.ring(P(92, 340, -204), P(92, 340, -205.2), 6.4, 3, 18));
    // basınç ve sıcaklık algılayıcısı (0019/8)
    { const p = P(67, 322, 44); sen.push(G.at(G.rbox(12, 20, 46, 3, 1), p.x, p.y, p.z, 0, 0, -s * .3), G.at(G.rbox(15, 15, 22, 2.5, 1), p.x - s * 5, p.y - 2, p.z + 30)); cv.push(inbus([p.x - s * 6, p.y + 2, p.z - 17], [-s, .3, 0], 5)); }

    // ---- kelebek flanşı, ara parça ve gövde ----
    const N = V(s * NR.x, NR.y, NR.z), C = P(152, 420, -130), c = k => C.clone().addScaledVector(N, k), Mx = V(s * .1, -.72, -.69).addScaledVector(N, -V(s * .1, -.72, -.69).dot(N)).normalize(), Q = N.clone().cross(Mx), koy = (g, k) => yer(g, c(k), Mx, Q, N);
    const lob = (r, l, w = .27) => sade(Array.from({ length: 96 }, (_, i) => { const a = i / 96 * TAU, q = ((a - .34 + Math.PI / 4) % (Math.PI / 2) + Math.PI / 2) % (Math.PI / 2) - Math.PI / 4, R = r + (l - r) * Math.exp(-((q / w) ** 4)); return [R * Math.cos(a), R * Math.sin(a)]; }), .2);
    kb.push(G.boru(new THREE.LineCurve3(c(-92), c(-10)), t => 43 + 7 * Math.sin(Math.min(1, (1 - t) * 1.4) * Math.PI / 2) ** 2 - 6 * Math.max(0, .3 - t), 31.5, { seg: 9, rad: 26, icSeg: 3, icRad: 14 }), koy(kalip(lob(44, 60), -15, 0, { bevel: 1.6, holes: [{ x: 0, y: 0, r: 31.5 }] }), 0));
    for (let i = 0; i < 4; i++) { const a = .34 + i * Math.PI / 2, w = Mx.clone().multiplyScalar(Math.cos(a)).addScaledVector(Q, Math.sin(a)); kb.push(G.kab([c(-15).addScaledVector(w, 48), c(-52).addScaledVector(w, 42)], 5, 9, w, 1)); cv.push(inbus(c(38).addScaledVector(w, 49), N, 6)); }
    const ar = [koy(kalip(lob(41, 57, .24), .6, 22, { bevel: 1.6, holes: [{ x: 0, y: 0, r: 31.5 }] }), 0)];
    const gv = [koy(kalip(lob(40, 58, .22), 22.8, 38, { bevel: 1.4, holes: [{ x: 0, y: 0, r: 31.5 }] }), 0), G.yon(G.lathe([[31.5, 36], [39, 36], [38, 44], [37, 74], [39.6, 76], [39.6, 79], [37.4, 80.5], [37.4, 83], [39.6, 84.5], [39.6, 87.5], [37.4, 89], [37.4, 91.5], [39.6, 93], [39.6, 98], [38, 100], [33.5, 100], [31.5, 96]], 25, true), C, N)];
    gv.push(koy(G.at(G.rbox(26, 72, 46, 5, 1), 44, 4, 0), 57));
    const kap = kose4(-48, -30, 48, 30, 17, 5); kap[0][0] -= 0; { const g = kalip(kap, 0, 20, { bevel: 3.5 }); g.rotateY(Math.PI / 2); g.rotateX(Math.PI / 2); mk.push(koy(g, 58).translate(Mx.x * 57, Mx.y * 57, Mx.z * 57)); } mk.push(koy(G.at(G.rbox(20, 24, 30, 4, 1), 58, 56, 4), 58)); for (const [y, z] of [[-40, -24], [40, -24], [-40, 24], [40, 24], [0, -31], [0, 31]]) cv.push(koy(G.at(new THREE.BoxGeometry(6.6, 8.6, 4.8), 60, y, z), 58));
    const tb = { patla: [s * 90, 300, -30] };
    ekle({ id: 'plenum', ad: 'Emme plenumu', layer: 'emme', guven: 'cizim', ...tb, bilgi: 'Önde yüksek, arkaya doğru alçalan siyah gövde; kafanın emme yüzüne tek contayla, arada ayrı boru olmadan oturur. Biçimi çizim 0019 ve 0058’den, ince karbon dokusu fotoğraftan. Kafa yüzünün açısı bizde 45°, çizimde yaklaşık 20°.' },
      [[H.carbonMatt, kb], [H.rubber, fi], [H.celik, [...cv.slice(0, 10), ...hf, ...cv.slice(10, 17)]], [H.black, sen]]);
    const g = ekle({ id: 'kelebek', ad: 'Gaz kelebeği', layer: 'emme', guven: 'cizim', patla: [s * 210, 420, 30], bilgi: 'Her plenumun ön üst köşesinde, dışa ve yukarı bakan elektronik gaz kelebeği; siyah kutu elektrik motorunun kapağıdır. Çizim 0020.' }, [[H.aluDark, ar], [H.alu, gv], [H.plastic, mk], [H.celik, cv.slice(17)]]);
    const tut = new THREE.Group(); tut.position.copy(c(58)); tut.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(Mx, Q, N)); tut.userData.hareketli = true;
    const dk = mesh(G.merge([G.at(G.lathe([[0, -1.3], [31, -.6], [31, .6], [0, 1.3]], 28), 0, 0, 0, Math.PI / 2), G.cyl([-34, 0, 0], [34, 0, 0], 4, 4, 12)]), M.aluMach); dk.userData.hareketli = true; tut.add(dk); g.add(tut); kelebekler.push(dk);
    // hava akışı çizgileri
    const ak = (l, p, i) => { const e = egri(p); e.bank = b; if (i !== undefined) e.cyl = i; l.push(e); };
    ak(app.flow.sarj, [c(96), c(40), c(-40), P(98, 350, -90), P(98, 330, 20), P(100, 305, 150)]);
    for (const k of CYL.filter(q => q.bank === b)) { const z = k.z - zo; ak(app.flow.emme, [P(98, 340 - .2 * z, z * .85), P(108, 285, z), P(127.3, 243.3, z), P(143, 215, z), P(146.5, 188, z), P(146, 172, z)], k.i); }
  }

  // ================= SÜS ÖRTÜSÜ (0019/10; duruşu 0020 ve 0058) =================
  const oy = (x, z) => { const q = Math.abs(x) / 64, A = 92 * sm((z + 14) / 226); return dudakY(z) + 1.5 + A * Math.max(0, 1 - Math.min(1, q) ** 2.7) ** 1.25; };
  {
    const NX = 34, NZ = 36, z0 = -134, z1 = 219, w = 63.5, Pz = [], U = [], I = [], t = 1.4, id = (k, i, j) => (k * (NZ + 1) + i) * (NX + 1) + j; let vz = 0;
    for (const k of [0, 1]) { vz = 0; for (let i = 0; i <= NZ; i++) { const z = z0 + (z1 - z0) * i / NZ, on = Math.max(0, 1 - (z - z0) / 14), hw = w - 9 * on * on, sat = []; for (let j = 0; j <= NX; j++) { const x = (j / NX * 2 - 1) * hw; sat.push([x, oy(x, z) - k * t, z]); } let u = [0]; for (let j = 1; j <= NX; j++) u.push(u[j - 1] + Math.hypot(sat[j][0] - sat[j - 1][0], sat[j][1] - sat[j - 1][1])); const or = u[NX / 2]; if (i) vz += Math.hypot(oy(0, z) - oy(0, z - (z1 - z0) / NZ), (z1 - z0) / NZ); sat.forEach((p, j) => { Pz.push(...p); U.push((u[j] - or) / 100, vz / 100); }); } }
    for (let i = 0; i < NZ; i++) for (let j = 0; j < NX; j++) { const a = id(0, i, j), a1 = a + 1, c = id(0, i + 1, j), c1 = c + 1, k = (NZ + 1) * (NX + 1); I.push(a, c, a1, a1, c, c1, a + k, a1 + k, c + k, a1 + k, c1 + k, c + k); }
    const k = (NZ + 1) * (NX + 1), kn = (a, b) => I.push(a, b, a + k, b, b + k, a + k); for (let i = 0; i < NZ; i++) { kn(id(0, i + 1, 0), id(0, i, 0)); kn(id(0, i, NX), id(0, i + 1, NX)); } for (let j = 0; j < NX; j++) { kn(id(0, 0, j), id(0, 0, j + 1)); kn(id(0, NZ, j + 1), id(0, NZ, j)); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(Pz, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals();
    { const hal = Array.from({ length: NZ + 1 }, (_, i) => Array.from({ length: NX + 1 }, (_, j) => V(...Pz.slice(id(0, i, j) * 3, id(0, i, j) * 3 + 3)))), [sat, sut] = seyrek(hal, .3), J = []; I.length = 0;
      for (let u = 0; u < sat.length - 1; u++) for (let v = 0; v < sut.length - 1; v++) { const a = id(0, sat[u], sut[v]), a1 = id(0, sat[u], sut[v + 1]), c = id(0, sat[u + 1], sut[v]), c1 = id(0, sat[u + 1], sut[v + 1]); J.push(a, c, a1, a1, c, c1, a + k, a1 + k, c + k, a1 + k, c1 + k, c + k); if (!v) kn(c, a); if (v === sut.length - 2) kn(a1, c1); if (!u) kn(a, a1); if (u === sat.length - 2) kn(c1, c); } g.setIndex(J.concat(I)); }
    const kn2 = [], cv = []; for (const q of [-1, 1]) kn2.push(G.pipe(Array.from({ length: 12 }, (_, i) => { const z = z0 + 8 + (z1 - z0 - 8) * i / 11; return V(q * w, oy(w, z) - .6, z); }), 1.9, 0, { seg: 14, rad: 5 }));
    kn2.push(G.pipe(Array.from({ length: 25 }, (_, j) => { const x = (j / 12 - 1) * w; return V(x, oy(x, z1) - .6, z1); }), 2.1, 0, { seg: 24, rad: 5 }), G.pipe([-54, -20, 20, 54].map(x => V(x, oy(x, z0) - .6, z0)), 1.9, 0, { seg: 8, rad: 6 }));
    for (const q of [-1, 1]) for (const z of [-102, 24, 132]) { const x = q * 54.5, y = oy(x, z), n = V(oy(x - 1, z) - oy(x + 1, z), 2, oy(x, z - 1) - oy(x, z + 1)).normalize(); kn2.push(G.cyl(V(x, y - 1, z), V(x, y, z).addScaledVector(n, 1.6), 8, 7.6, 14)); cv.push(inbus(V(x, y, z).addScaledVector(n, 1.6), n, 5)); }
    ekle({ id: 'sus_ortusu', ad: 'Delikli süs örtüsü', layer: 'emme', guven: 'cizim', patla: [0, 430, -10], bilgi: 'İki plenumun arasını kapatan ince delikli siyah örtü; önde düz, arkada yağ filtresinin üstünden aşacak kadar kabarır. Çizim 0019.' }, [[H.delikli, [g]], [H.black, kn2], [H.celik, cv]]);
  }

  // ================= YAĞ TANKI (0058, 0026) =================
  const CZ = 440;
  {
    const tk = [], mk = [], al = [], cv = [], hr = [];
    // alt yarı elektrik motorunu (yarıçap 181, üstte 188) ve gövdesini dışarıdan dolanır: her kesitin iç kenarı eksenden en az 192 mm
    const kes = [[314, 0, CZ, 30, 30, 2], [310, 0, CZ, 40, 42, 2.1], [303, 0, CZ + 4, 58, 80, 2.6], [290, 0, CZ + 6, 72, 98, 2.9], [268, 0, CZ + 6, 79, 107, 3.1], [244, 0, CZ + 5, 81, 110, 3.3], [220, 2, CZ + 3, 83, 111, 3.6], [201, 14, 438, 84, 106, 3.8], [194, 62, 444, 58, 86, 3.4], [184, 105, 442, 48, 76, 3.2], [166, 147, 434, 43, 70, 3], [143, 177, 424, 39, 66, 3], [108, 204, 413, 37, 64, 3], [60, 225, 407, 36, 63, 3], [0, 229, 405, 35, 62, 3], [-60, 223, 404, 36, 62, 3], [-110, 207, 404, 41, 62, 3.2], [-150, 198, 404, 45, 60, 3.4], [-170, 197, 404, 43, 57, 3.2], [-177, 197, 404, 35, 48, 3]];
    tk.push(kati(sik(kes, 40).map(k => superH(k, 0, 36)), { tol: .6 }), kati(sik(kes.slice(1, -1), 22).map(k => superH(k, 4.5, 16)), { ters: true, tol: 2.5 }));
    // iki yarıyı birleştiren çevresel kaynak dudağı
    for (const [y, d] of [[241, 4], [234, 3]]) tk.push(kati([-1, 1].map(q => superH([y + q * 2.2, 1, CZ + 4.6, 81.6 + d, 110.4 + d, 3.36], 0, 56)), { crease: .5 }));
    // yan yüzde boyuna kalıp kaburgaları
    for (const z of [366, 405, 443]) tk.push(G.kab([[256, 70, z], [262, 20, z], [260, -40, z], [248, -100, z]], 3, 4, [1, .05, 0], 5));
    // boğaz, yayvan lastik huni (kapağın deliğini doldurur) ve tırtıklı kapak
    tk.push(G.at(G.cyl([0, 306, 0], [0, 334, 0], 25, 24, 28), 0, 0, CZ)); hr.push(G.at(G.lathe([[24, 311], [31, 312], [48, 317], [57.5, 325], [58.6, 330], [57, 331], [54, 327], [45, 321], [33, 319], [32, 333], [24.5, 334]], 32, true), 0, 0, CZ));
    const lob = (R, a) => sade(Array.from({ length: 168 }, (_, i) => { const f = i / 168 * TAU, r = R - a * Math.max(0, Math.cos(f * 14)) ** 2; return [r * Math.cos(f), CZ + r * Math.sin(f)]; }), .22);
    al.push(levha(lob(40, 3), 334, 351, { bevel: 2.8 }), G.at(G.lathe([[0, 350], [35, 350], [35, 351.6], [32.5, 353.6], [0, 354.2]], 32), 0, 0, CZ)); mk.push(G.at(G.text('FERRARI', 5.4, .5), 0, 354, CZ, -Math.PI / 2));
    // öne bakan üç ağız, soldaki dördüncü (0026)
    for (const [x, r] of [[42, 13], [0, 8.5], [-42, 13]]) tk.push(G.ring([x, 264, 352], [x, 264, 312], r, r * .7, 16), G.ring([x, 264, 316], [x, 264, 313], r + 2, r * .7, 16)); tk.push(G.ring([-76, 270, 448], [-104, 272, 448], 13, 9, 16));
    // alt uç: süzgeçli döküm ağız ve karterin yanına dönen boru (ucu tahmin)
    { const x = 197, z = 404; al.push(G.at(G.lathe([[0, -222], [22, -220], [37, -206], [43, -190], [50, -188], [50, -178], [0, -178]], 28), x, 0, z)); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + .3; cv.push(G.bolt([x + 46 * Math.cos(a), -188, z + 46 * Math.sin(a)], [0, -1, 0], 6)); }
      cv.push(G.bolt([x, -222, z], [0, -1, 0], 14)); const yl = egri([[x, -200, z - 30], [x, -196, z - 52], [x - 1, -181, z - 80], [x - 8, -166, z - 122], [x - 24, -146, z - 166], [x - 46, -130, z - 196], [x - 74, -126, z - 206]]), L = yl.getLength(), ara = (a, b) => egri(Array.from({ length: 9 }, (_, i) => yl.getPointAt((a + (b - a) * i / 8) / L)));
      al.push(G.boru(ara(0, 84), 16, 13, { seg: 10, rad: 14, icSeg: 3, icRad: 8 }), G.boru(ara(L - 46, L), 16, 13, { seg: 6, rad: 14, icSeg: 2, icRad: 8 }), G.cyl([121, -126, z - 206], [130, -126, z - 206], 25, 25, 24)); hr.push(G.boru(ara(62, L - 26), 19, 15.8, { seg: 18, rad: 14, icSeg: 3, icRad: 8 }));
      for (const k of [70, L - 34]) cv.push(kelepce(yl.getPointAt(k / L), yl.getTangentAt(k / L), 19.3, 9, .8)); for (const [y, q] of [[-108, 0], [-144, 0]]) cv.push(inbus([130, y, z - 206], [1, 0, 0], 6));
      al.push( G.at(G.lathe([[17, -3], [27, -3], [27, 3], [17, 3]], 18, true), x, -200, z - 46, Math.PI / 2)); }
    ekle({ id: 'yag_tanki', ad: 'Kuru karter yağ tankı', layer: 'yag', guven: 'cizim', patla: [60, 150, 260], bilgi: 'Motorun arkasındaki uzun siyah plastik tank: üstü geniş, sağ yandan volan yuvasının yanından alta iner. Biçimi çizim 0058 ve 0026’dan; alt yarının motora göre yeri tahmin.' }, [[H.blackCrackle, tk], [H.black, mk], [H.rubber, hr], [H.saten, al], [H.celik, cv]]);
  }

  // ================= KARBON KAPAK (fotoğraf) =================
  {
    const NA = 60, NZ = 84, TH = 4, Z0 = 222, Z1 = 577, RD = 61;
    const W = [[222, 51], [258, 55], [300, 62], [345, 73], [400, 87], [440, 94], [500, 101], [548, 105], [577, 102]], T = [[222, 409], [250, 398], [300, 371], [345, 349], [390, 337], [440, 331], [505, 327], [548, 321], [577, 311]], Bt = [[222, 348], [258, 326], [300, 296], [345, 264], [400, 246], [540, 238], [577, 247]];
    const son = x => Z1 - 32 * sm((44 - Math.abs(x)) / 11);
    const yuz = (x, z, w, q) => { const bot = tablo(Bt, z); let y = bot + (tablo(T, z) - bot) * Math.max(0, 1 - q ** 4.6) ** .36;
      const dx = Math.abs(x), dz = z - CZ, r = Math.hypot(dx, dz), a = Math.atan2(dz, dx) / D;                                                   // deliğin iki yanındaki damla biçimli oyuk
      y -= 10 * Math.exp(-(((r - 74) / 7.5) ** 4)) * sm((a + 38) / 30) * sm((52 - a) / 34); y += 2.4 * Math.exp(-(((r - RD - 2) / 5) ** 2));
      y += 3.2 * Math.exp(-(((dx - 28 - Math.max(0, z - 320) * .16) / 5) ** 2)) * sm((z - 262) / 22) * sm((392 - z) / 40);                       // plakanın iki yanındaki sırt
      y -= 4 * sm((26 - dx) / 5) * sm((z - 284) / 6) * sm((336 - z) / 6); return y; };
    const P = [], I = [], id = (k, i, j) => (k * (NZ + 1) + i) * (NA + 1) + j, pt = (i, j, k) => { let a = j / NA * 2 - 1; a = Math.sign(a) * (1 - (1 - Math.abs(a)) ** 1.7); const z = Z0 + (son(a * 100) - Z0) * i / NZ, w = tablo(W, z), q = Math.abs(a), x = a * w; return [a * (w - k * TH), Math.max(yuz(x, z, w, q) - k * TH * (1 - q ** 12), tablo(Bt, z)), z]; };
    for (const k of [0, 1]) for (let i = 0; i <= NZ; i++) for (let j = 0; j <= NA; j++) P.push(...pt(i, j, k));
    const dort = (a, b, c, d, f) => f ? I.push(a, c, b, a, d, c) : I.push(a, b, c, a, c, d);
    for (let i = 0; i < NZ; i++) for (let j = 0; j < NA; j++) for (const k of [0, 1]) dort(id(k, i, j), id(k, i, j + 1), id(k, i + 1, j + 1), id(k, i + 1, j), k);
    for (let i = 0; i < NZ; i++) for (const [j, f] of [[0, 0], [NA, 1]]) dort(id(0, i, j), id(0, i + 1, j), id(1, i + 1, j), id(1, i, j), f);
    for (let j = 0; j < NA; j++) for (const [i, f] of [[0, 1], [NZ, 0]]) dort(id(0, i, j), id(0, i, j + 1), id(1, i, j + 1), id(1, i, j), f);
    // seyreltme: dış yüz ince, iç yüz kaba; kenarlar merdiven üçgenleriyle kapanır (katı su geçirmez kalır)
    const sk = yonle(P, I, .8, false), sN = sk.attributes.normal.array, cvr = sk.userData.cevrik, Q = [], N = [], yk = [0, 1].map(k => Array.from({ length: NZ + 1 }, (_, i) => Array.from({ length: NA + 1 }, (_, j) => V(...P.slice(id(k, i, j) * 3, id(k, i, j) * 3 + 3)))));
    const [dS, iS] = [seyrek(yk[0], .6), seyrek(yk[1], 3)], koy = (h, k) => { Q.push(h.x, h.y, h.z); N.push(sN[k * 3], sN[k * 3 + 1], sN[k * 3 + 2]); };
    [dS, iS].forEach(([sat, sut], k) => { const f = !!k !== cvr, h = yk[k]; for (let u = 0; u < sat.length - 1; u++) for (let w = 0; w < sut.length - 1; w++) { const i0 = sat[u], i1 = sat[u + 1], j0 = sut[w], j1 = sut[w + 1], t = (i, j) => (i * NA + j) * 12 + k * 6;
      const a = [h[i0][j0], t(i0, j0)], b = [h[i0][j1], t(i0, j1 - 1) + (f ? 2 : 1)], c = [h[i1][j1], t(i1 - 1, j1 - 1) + (f ? 1 : 2)], d = [h[i1][j0], t(i1 - 1, j0) + (f ? 4 : 5)]; for (const q of f ? [a, c, b, a, d, c] : [a, b, c, a, c, d]) koy(...q); } });
    const uc3 = (a, b, c, f) => { if (f) [b, c] = [c, b]; const n = b.clone().sub(a).cross(c.clone().sub(a)).normalize(); for (const q of [a, b, c]) { Q.push(q.x, q.y, q.z); N.push(n.x, n.y, n.z); } };
    const merdiven = (A, B, al, f) => { let u = 0, w = 0; while (u < A.length - 1 || w < B.length - 1) if (w === B.length - 1 || (u < A.length - 1 && A[u + 1] <= B[w + 1])) { uc3(al(0, A[u]), al(0, A[u + 1]), al(1, B[w]), f); u++; } else { uc3(al(0, A[u]), al(1, B[w + 1]), al(1, B[w]), f); w++; } };
    for (const [j, f] of [[0, false], [NA, true]]) merdiven(dS[0], iS[0], (k, i) => yk[k][i][j], f !== cvr); for (const [i, f] of [[0, true], [NZ, false]]) merdiven(dS[1], iS[1], (k, j) => yk[k][i][j], f !== cvr);
    const kb = [G.sub(dizi(Q, N), G.cyl([0, 200, CZ], [0, 420, CZ], RD, RD, 40))], mk = [], al = [];
    const yy = (x, z) => { const w = tablo(W, z); return yuz(x, z, w, Math.abs(x) / w); };
    { const c = new THREE.CatmullRomCurve3(Array.from({ length: 44 }, (_, i) => { const a = i / 44 * TAU, x = (RD + .4) * Math.cos(a), z = CZ + (RD + .4) * Math.sin(a); return V(x, yy(x, z) - 2, z); }), true); kb.push(G.pipe(c, 2.6, 0, { seg: 44, rad: 6, closed: true })); }
    // ön kemerin parlak kalın kenarı
    kb.push(G.pipe(Array.from({ length: 21 }, (_, i) => { const p = pt(0, Math.round(i / 20 * NA), 0); return V(p[0], p[1] - 1.6, p[2] + .5); }), 3, 0, { seg: 30, rad: 6 }));
    // arka ve yan kenarların kıvrık dudağı
    kb.push(G.pipe(Array.from({ length: NA + 1 }, (_, j) => { const p = pt(NZ, j, 0); return V(p[0], p[1] - 1.4, p[2] - .6); }), 2.2, 0, { seg: 64, rad: 6 })); for (const j of [0, NA]) kb.push(G.pipe(Array.from({ length: 22 }, (_, i) => { const p = pt(i * 4, j, 0); return V(p[0] - Math.sign(p[0]) * .8, p[1], p[2]); }), 2.2, 0, { seg: 26, rad: 5 }));
    // boş plaka (gerçeğinde amblem var; çizilmedi)
    { const e = Math.atan2(yy(0, 292) - yy(0, 330), 38), y = yy(0, 311); al.push(G.at(G.rbox(46, 5, 47, 3, 1), 0, y + .4, 311, e)); mk.push(G.at(G.rbox(42, 3.4, 43, 2, 1), 0, y + 2.2, 311 + .6, e)); }
    for (const q of [-1, 1]) for (const z of [388, 552]) { const w = tablo(W, z), y = tablo(Bt, z) + 12; al.push(G.cyl([q * (w - 2), y, z], [q * (w + 1.6), y, z], 8, 7.4, 16), inbus([q * (w + 1.6), y, z], [q, 0, 0], 6)); }
    ekle({ id: 'tank_kapagi', ad: 'Karbon tank kapağı', layer: 'yag', guven: 'foto', patla: [0, 350, 250], bilgi: 'Parlak karbon kapak filtreyi ve yağ tankını örter: önde dar, arkada geniş. Yuvarlak açıklıktan dolum kapağı ve altındaki lastik huni görünür. Fotoğraftan; ön plaka boş bırakıldı.' }, [[H.carbon, kb], [H.black, mk], [H.aluDark, al]]);
  }

  // ================= HAVALANDIRMA HORTUMLARI (0026; sol arka hortum fotoğraftan) =================
  {
    const hr = [], bg = [], cl = [];
    const hat = (pts, r, r2 = r, u = .5) => { const c = egri(pts); hr.push(G.boru(c, t => t < u - .015 ? r : t > u + .015 ? r2 : r + (r2 - r) * (t - u + .015) / .03, 0, { seg: pts.length > 9 ? 52 : 34, rad: 10 })); if (r2 !== r) bg.push(G.cyl(c.getPointAt(u - .015), c.getPointAt(u + .015), r + 1.8, r + 1.8, 12)); bg.push(...baglanti(c.getPointAt(0), c.getTangentAt(0), r), ...baglanti(c.getPointAt(1), c.getTangentAt(1).negate(), r2)); return c; };
    // yan hatlar emiş borusuna gider; boru gizliyken (layer 'hava') hat kapağın kenarındaki çabuk bağlantıda biter, dış yarısı boruyla birlikte görünür
    const dh = [], db = [];
    for (const s of [1, -1]) { const c = egri([[s * 42, 264, 312], [s * 46, 265, 296], [s * 61, 284, 272], [s * 78, 306, 240], [s * 108, 338, 233], [s * 150, 370, 233], [s * 203, 387, 236], [s * 246, 364, 236], [s * 274, 327, 219], [s * 299, 297, 198], [s * 326, 286, 177], [s * 350, 290, 152], [s * 371, 289, 126], [s * 402, 272, 88], [s * 434, 262, 42], [s * 460, 264, -3]]), EK = .66, ara = (a, b, n) => egri(Array.from({ length: n + 1 }, (_, i) => c.getPointAt(a + (b - a) * i / n).toArray()));
      const ic = ara(0, EK, 18), dis = ara(EK, 1, 9), u = .5 / EK;
      hr.push(G.boru(ic, t => t < u - .02 ? 10 : t > u + .02 ? 7 : 10 - 3 * (t - u + .02) / .04, 0, { seg: 36, rad: 10 })); bg.push(G.cyl(ic.getPointAt(u - .02), ic.getPointAt(u + .02), 11.8, 11.8, 12), ...baglanti(ic.getPointAt(0), ic.getTangentAt(0), 10), ...baglanti(ic.getPointAt(1), ic.getTangentAt(1).negate(), 7));
      dh.push(G.boru(dis, () => 7, 0, { seg: 18, rad: 10 })); db.push(...baglanti(dis.getPointAt(1), dis.getTangentAt(1).negate(), 7));
      for (const t of [.42, .62]) cl.push(kelepce(c.getPointAt(t), c.getTangentAt(t), (t < .5 ? 10 : 7) + .2, 7, t * 9)); }
    hat([[0, 264, 312], [0, 262, 300], [-26, 258, 282], [-61, 277, 264], [-74, 296, 230], [-72, 300, 190]], 6.5);
    { const c = hat([[-104, 272, 448], [-124, 273, 446], [-134, 274, 428], [-137, 278, 384], [-150, 287, 358], [-178, 298, 350], [-196, 304, 339], [-199, 305, 320]], 11); cl.push(kelepce(c.getPointAt(.09), c.getTangentAt(.09), 11.4, 10, 1)); }
    ekle({ id: 'havalandirma', ad: 'Karter havalandırma hortumları', layer: 'yag', guven: 'cizim', patla: [0, 300, 200], bilgi: 'Tanktaki yağ buharını iki yandan emişe geri taşır. Tanka bağlandıkları yerler çizim 0026’dan; motorun üstünden geçtikleri yol tahmin.' }, [[H.rubber, hr], [H.black, bg], [H.celik, cl]]);
    ekle({ id: 'havalandirma-dis', ad: 'Karter havalandırma hortumu, emiş ucu', layer: 'hava', guven: 'tahmin', patla: [0, 300, 200], bilgi: 'Havalandırma hortumunun emiş borusuna giden ucu. Yolu tahmin; emiş borusuyla birlikte gösterilir.' }, [[H.rubber, dh], [H.black, db]]);
  }

  return { root, update(st) { const a = (6 + 78 * st.load) * D; for (const k of kelebekler) k.rotation.x = a; } };
}
