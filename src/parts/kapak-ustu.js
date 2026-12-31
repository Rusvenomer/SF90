// Kırmızı kapağın üstündekiler. 1. iş: ateşleme bobini, yakıt rayı, enjektör, buji (iş 2: pompa, borular, şapka, VVT; iş 3: kablo kanalı, hava valfi).
// Kaynak: 0021 (bobin, buji), 0022 (ray, enjektör), 0030 (sol bankada takılı duran bobinler). Kapaktaki karşılıkları kapak.js `boslar`.
// Eksenler: u = + egzoz, h = v - 345 (birleşme düzleminden yukarı), s = bankaya dışarıdan bakınca sağa (sağ bankada -z, sol bankada +z), sıfırı silindir merkezi.
// Banka grubunda x = out*u, y = 345 + h, z = silindir z'si - out*s. İki bankanın parçası aynıdır, y çevresinde 180° döner.
//
// SONRAKİ İŞLER İÇİN UÇLAR (banka grubu; dünya x = out*(u + v)*0,7071, y = (v - u)*0,7071, v = 345 + h):
//  iş 2 (pompa): ray girişi, çelik rekorun ağzı UC.giris, boru oraya UC.girisYon yönünden iner (iki bankada da arka uç).
//                kule tepesi kapak.js KU: u -57, h 100. Ray gövdesi u -1, h 90, çap 23; ayak cıvatalarının tepesi h 109.
//  iş 3 (kablo): bobin soketi ağzı s 40, u 30, h 63 (fiş +h yönünden iner); enjektör soketi ağzı s 0, u 33,5, h 59, yönü u 0,77 / h 0,64;
//                ray basınç algılayıcısının fişi UC.basinc (ön uç). Rayın üstü h 102, ayak cıvataları h 109; kanal bunun üstünden ya da rayın egzoz yanından (u 14..22) geçer.
export const UC = { giris: b => ({ u: -20, h: 109, z: b ? 177 : 155 }), girisYon: { u: -.7071, h: .7071 }, basinc: b => ({ u: 13, h: 108, z: b ? -171 : -193 }) };
const J = 345, SAAT = Math.PI * 2;

export function kapakUstu({ THREE, S, K, G, M, CYL, mesh, plugBase, plugAxis, along }) {
  // ---- az üçgenli yardımcılar: hepsi (s, u) düzleminde çizilir, h boyunca yükselir ----
  const nokta = (s, u, h) => [u, J + h, -s];                                          // sağ banka, silindir z = 0
  const geo = P => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); return g; };
  // yumuşatma: birbirine 40 dereceden yakın yüzlerin normali köşede ortalanır
  const yumusat = (g, esik = .76) => { g = g.index ? g.toNonIndexed() : g; const P = g.attributes.position.array, n = P.length / 9, F = [], A = [], kom = new Map(); for (let i = 0; i < n; i++) { const q = P.subarray(i * 9, i * 9 + 9), x1 = q[3] - q[0], y1 = q[4] - q[1], z1 = q[5] - q[2], x2 = q[6] - q[0], y2 = q[7] - q[1], z2 = q[8] - q[2], a = y1 * z2 - z1 * y2, b = z1 * x2 - x1 * z2, c = x1 * y2 - y1 * x2, l = Math.hypot(a, b, c) || 1; F.push([a / l, b / l, c / l]); A.push(l); for (let k = 0; k < 3; k++) { const key = [0, 1, 2].map(m => Math.round(q[k * 3 + m] * 50)).join(); (kom.get(key) || kom.set(key, []).get(key)).push(i); } }
    const N = new Float32Array(P.length); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const key = [0, 1, 2].map(m => Math.round(P[i * 9 + k * 3 + m] * 50)).join(); let x = 0, y = 0, z = 0; for (const j of kom.get(key)) if (F[i][0] * F[j][0] + F[i][1] * F[j][1] + F[i][2] * F[j][2] > esik) { x += F[j][0] * A[j]; y += F[j][1] * A[j]; z += F[j][2] * A[j]; } const l = Math.hypot(x, y, z) || 1; N.set([x / l, y / l, z / l], i * 9 + k * 3); }
    g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.deleteAttribute('uv'); return g; };
  const alanI = q => q.reduce((t, [a, b], i) => { const [c, d] = q[(i + 1) % q.length]; return t + a * d - c * b; }, 0);
  // kesitleri üst üste dizili kapalı katı: kat = [[h, dış hat(s,u)], ...] aşağıdan yukarı, hepsi aynı sayıda nokta
  function kati(kat, { alt = true, ust = true, d = nokta } = {}) {
    const don = alanI(kat[0][1]) > 0, P = [], q3 = (a, b, c) => don ? P.push(...a, ...b, ...c) : P.push(...a, ...c, ...b), L = kat.map(([h, q]) => q.map(([s, u]) => d(s, u, h))), n = L[0].length;
    for (let k = 1; k < L.length; k++) for (let i = 0; i < n; i++) { const j = (i + 1) % n, [A, B, C, D] = [L[k - 1][i], L[k - 1][j], L[k][i], L[k][j]]; q3(A, B, C); q3(B, D, C); }
    const yuz = (l, q, yon) => { for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(q.map(p => new THREE.Vector2(...p)), [])) { const ccw = alanI([q[a], q[b], q[c]]) > 0 === don; yon === ccw ? q3(l[a], l[b], l[c]) : q3(l[a], l[c], l[b]); } };
    if (alt) yuz(L[0], kat[0][1], false); if (ust) yuz(L[L.length - 1], kat[kat.length - 1][1], true);
    let o = [0, 0, 0], vol = 0; for (let i = 0; i < P.length; i++) o[i % 3] += P[i] * 3 / P.length; const X = i => [P[i] - o[0], P[i + 1] - o[1], P[i + 2] - o[2]];   // d yansıtıyorsa yüzleri çevir
    for (let i = 0; i < P.length; i += 9) { const [a, b, c] = [X(i), X(i + 3), X(i + 6)]; vol += a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]); }
    if (vol < 0) for (let i = 0; i < P.length; i += 9) for (let k = 0; k < 3; k++) { const x = P[i + 3 + k]; P[i + 3 + k] = P[i + 6 + k]; P[i + 6 + k] = x; }
    return yumusat(geo(P));
  }
  const icer = (q, e) => { const t = alanI(q) > 0 ? 1 : -1, n = q.length; return q.map((p, i) => { const a = q[(i + n - 1) % n], b = q[(i + 1) % n], d1 = [p[0] - a[0], p[1] - a[1]], d2 = [b[0] - p[0], b[1] - p[1]], l1 = Math.hypot(...d1), l2 = Math.hypot(...d2), n1 = [-d1[1] / l1 * t, d1[0] / l1 * t], n2 = [-d2[1] / l2 * t, d2[0] / l2 * t], k = 1 / Math.max(.4, 1 + n1[0] * n2[0] + n1[1] * n2[1]); return [p[0] + (n1[0] + n2[0]) * k * e, p[1] + (n1[1] + n2[1]) * k * e]; }); };
  const levha = (q, h0, h1, b = 1, o) => kati([[h0, q], [h1 - b, q], [h1, icer(q, b)]], o);
  const daire = (s, u, r, n = 12, a0 = 0) => Array.from({ length: n }, (_, i) => [s + Math.cos(a0 + i / n * SAAT) * r, u + Math.sin(a0 + i / n * SAAT) * r]);
  const kutu = (s, u, a, b, r = 0, n = 1) => { const q = []; for (const [x, y, t] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let i = 0; i <= (r ? n : 0); i++) { const w = (t + (r ? i / n : .5)) * Math.PI / 2; q.push(r ? [s + x * (a - r) + Math.cos(w) * r, u + y * (b - r) + Math.sin(w) * r] : [s + x * a, u + y * b]); } return q; };
  // flanşlı, gömme altıgen başlı cıvata ve üstünde durduğu burç pulu (0021/7, 14, 21)
  const civata = (s, u, h, r = 4.7, b = 5.6, n = 10) => { const dis = daire(s, u, r, n), alti = Array.from({ length: n }, (_, i) => { const w = i / n * SAAT, c = Math.cos((w % (SAAT / 6)) - SAAT / 12); return [s + Math.cos(w) * r * .5 / c, u + Math.sin(w) * r * .5 / c]; }); return kati([[h, dis], [h + b - .6, dis], [h + b, icer(dis, .6)], [h + b, alti], [h + b - 2.6, alti]], { alt: false }); };
  const pul = (s, u, h, r, t, n = 12) => kati([[h, daire(s, u, r, n)], [h + t, daire(s, u, r - .3, n)]], { alt: false }), sande = (x, y, z) => new THREE.BoxGeometry(x, y, z);
  const boru = (pts, r, seg, rad, ten = .5) => G.pipe(pts.map(p => nokta(...p)), r, 0, { seg, rad, tension: ten });
  const inst = (g, m, n) => { const x = new THREE.InstancedMesh(g, m, n); x.frustumCulled = false; return x; };

  // ================= bobin (0021/2; ölçek 0030'da silindir aralığından) =================
  // çizimdeki gibi gövde bankaya göre 10° dönük: üst ucu öteki silindire, alt ucu kulağa yakın. Yerel (s, u): sıfırı sol kulağın deliği.
  const B0 = [-2, 44], OT = 42, BB = ([s, u]) => [s + B0[0], u + B0[1]];
  function bobin() {
    const pl = [], me = [], go = [
      [17, -3], [46, -2.5], [50.5, 3], [52, 14], [51, 29], [47, 42], [41, 50], [34, 55.5], [24, 58], [14, 56.5], [9.5, 50], [12.5, 24]].map(BB);
    const ik = icer(go, 1.3);
    pl.push(kati([[36.5, icer(go, 2.4)], [38.5, ik], [61.6, ik]], { ust: false }), kati([[61.6, ik], [61.6, go], [63.6, go], [64.6, icer(go, 1.1)]], { alt: false }));
    // sol kulak ve gövdeye çıkan basamak
    const ku = [...Array.from({ length: 6 }, (_, i) => { const w = (.36 + i / 5 * .52) * SAAT; return [Math.cos(w) * 9.6 + (i ? 0 : 1), Math.sin(w) * -9.6]; }).reverse(), [3, -11], [18, -3.5], [16, 14], [4, 18.5]].map(BB);
    pl.push(levha(ku, OT + 1.2, OT + 9, 1), kati([[OT + 8, [[10.5, -5.5], [19, -3], [17, 14], [9.5, 12.5]].map(BB)], [OT + 14.5, [[13.5, -5], [19, -3], [17, 14], [12.5, 12.5]].map(BB)]], { alt: false }));
    // sağ alt kulak: 7 mm aşağıda (0021/14)
    const D2 = [54, 44], DH = 35;
    pl.push(levha([...Array.from({ length: 6 }, (_, i) => { const w = (-.27 + i / 5 * .6) * SAAT; return [D2[0] + Math.cos(w) * 8.4, D2[1] + Math.sin(w) * 8.4]; }), [40, 53], [45, 30]].map(BB), DH + 1.2, DH + 8.5, 1));
    for (const [q, h] of [[[0, 0], OT], [D2, DH]]) { const [s, u] = BB(q); pl.push(kati([[h - .1, daire(s, u, 6.6, 9)], [h + 1.4, daire(s, u, 7, 9)]], { alt: false, ust: false }), pul(s, u, h + (h === OT ? 8.8 : 8.3), 7.6, 1.7)); const t = h + (h === OT ? 10.4 : 9.9); me.push(pul(s, u, t, 6.6, 1.2), civata(s, u, t + 1.1)); }
    // soket: üst uçta, ağzı dışarı (+h) bakar, içinde üç uç; iki yanında tutma tırnağı
    { const c = BB([42, -13.5]), d = kutu(...c, 10.5, 7.6, 4.6, 2), i = icer(d, 1.7); pl.push(kati([[40, icer(d, 2.6)], [43, d], [63, d], [63, i], [47, i]], {}), kati([[41, kutu(c[0], c[1] + 9, 8.5, 4)], [56, kutu(c[0], c[1] + 9, 8.5, 4)]], { alt: false }));
      for (const k of [-1, 1]) pl.push(kati([[55, kutu(c[0] + k * 6.4, c[1] - k * 8.4, 2.4, 1.6)], [61.5, kutu(c[0] + k * 6.4, c[1] - k * 8.4, 2, 1.4)]], { alt: false })); for (const k of [-1, 0, 1]) me.push(kati([[47, kutu(c[0] + k * 5, c[1], 1.2, .5)], [57, kutu(c[0] + k * 5, c[1], .9, .4)]], { alt: false })); }
    // alt yüzden çıkan yüksek gerilim boynu, dirsek ve bujiye inen lastik boğaz
    const [bx, by] = plugBase(1), [tx, ty] = plugAxis(1), ek = d => [0, bx + tx * d, by + ty * d - J];
    pl.push(boru([[17, 92, 49], [17, 104, 48.5], [15.5, 111.5, 41], [13, 114, 29]], 9.8, 5, 11, .6), boru([[13.3, 114, 31], [10, 114.2, 17], [4, 111.5, 2], ek(136), ek(121)], 8.2, 7, 9),
      yumusat(G.yon(G.lathe([[9.6, -2.4], [11, 0], [9.6, 2.4]], 11), nokta(13, 114, 29.5), [.05, -1, .22])),
      along(G.lathe([[5.9, 70], [7.6, 71], [7.6, 100], [9.4, 102.5], [7.8, 105], [9.4, 107.5], [7.6, 110], [12.3, 118], [12.3, 121], [8.2, 123]], 8), [bx, by], [tx, ty], 0));
    return { pl: G.merge(pl), me: G.merge(me) };
  }

  // ================= enjektör (0022/3) =================
  const IU = S.INJ.u, EL = 40 * Math.PI / 180;
  function enjektor() {
    const me = [], pl = [], sl = [], L = (p, n = 12) => G.at(G.lathe(p, n), IU, 0, 0);
    me.push(L([[0, 227.5], [3, 227.5], [3.6, 229], [3.6, 256], [8.1, 264], [8.1, 283]], 8), L([[4.6, 392], [4.6, 401], [3.7, 402], [3.7, 408], [0, 408]], 7));
    sl.push(L([[3.5, 238], [4.3, 239.5], [3.5, 241]], 7), L([[8, 270], [9, 272], [8, 274]], 9), L([[4.5, 398], [6.2, 400.3], [3.6, 403]], 8));
    // plastik gövde: yukarı doğru genişleyen boyun, yanlarında kademeli kaburgalar
    pl.push(L([[7.2, 283], [6.6, 285], [7.6, 330], [8.2, 376]], 9)); for (const k of [-1, 1]) for (let i = 0; i < 2; i++) pl.push(kati([[294 - J + i * 36, kutu(k * 6.6, IU, 2.6, 3.6)], [320 - J + i * 36, kutu(k * 6.8, IU, 2.8, 4)]], { alt: false }));
    // kovan ağzına oturan lastik yaka, üstünde kaburgalı baş
    pl.push(L([[8, 375], [14.2, 377], [14.2, 381.2], [17.4, 381.4], [17.4, 384.4], [8, 386]], 11), kati([[39, kutu(0, IU, 8.6, 8.6, 3, 1)], [47, kutu(0, IU, 7.4, 7.4, 3, 1)]], { alt: false }));
    // soket: egzoz yanına ve yukarı bakar
    const e = [Math.cos(EL), Math.sin(EL)], d = (a, b, t) => { const c = [IU + 5 + e[0] * t - e[1] * b, 41.5 + e[1] * t + e[0] * b]; return nokta(a, c[0], c[1]); }, q = kutu(0, 0, 6.6, 5.2, 2.6, 1), qi = icer(q, 1.2), dar = kutu(0, 0, 4.6, 3.8, 1.4, 1);
    pl.push(kati([[0, dar], [12, dar], [13.5, q], [31, q], [31, qi], [22, qi]].map(([t, l]) => [t, l]), { d })); me.push(...[-1, 1].map(k => kati([[22, kutu(k * 2.4, 0, .9, .4)], [29, kutu(k * 2.4, 0, .7, .3)]], { d, alt: false })));
    return { me: G.merge(me), pl: G.merge(pl), sl: G.merge(sl) };
  }

  // ================= buji (0021/1): dişli boyun, conta bileziği, on iki köşe, seramik =================
  function buji() {
    const p = [[0, 0], [5.9, 0]]; for (let y = 1; y < 26; y += 4) p.push([6, y], [5.3, y + 1.5]); p.push([6, 27], [9.3, 27.8], [9.3, 33.5], [7.6, 35]);
    return { me: G.merge([G.lathe(p, 9), G.lathe([[7.6, 35], [9, 36], [9, 45], [5.3, 47]], 12), G.lathe([[3, 80], [2.2, 83.5], [3.2, 84.5], [3.2, 87.5], [0, 88]], 7), G.cyl([0, -3.4, 0], [0, 0, 0], .8, .8, 6), G.at(sande(1.6, 5, 2), 4.6, -2.2, 0), G.at(sande(5.6, 1.3, 2.2), 2.4, -4.6, 0)]), se: G.merge([G.lathe([[5.3, 46], [5.3, 79], [4.6, 80.2], [0, 80.2]], 10), G.lathe([[0, -2.6], [1.2, -2.6], [3.6, 0]], 8)]) };
  }

  // ================= yakıt rayı (0022/1, 2) =================
  // boru iki bankada aynı uçlarla durur (rekor arkada, algılayıcı önde); ayaklar ve kulplar silindire göre 180° döner
  const RH = 90, RR = 11.5, AH = 68.2, AT = 101, AY = [[-47, 19.5, 1], [22, -25, 0]];                         // ayak: [s, u, hangi üç silindir]
  function ray(b) {
    const out = K.out(b), w = b ? -1 : 1, ce = [], pl = [], bo = [], cz = CYL.filter(c => c.bank === b).map(c => c.z), yer = (g, z) => G.at(b ? g.rotateY(Math.PI) : g, 0, 0, z), X = u => out * u;
    const z0 = cz[0] - 37, z1 = cz[3] + 24, dz = (a, c, h) => [X(IU + a), J + RH + c, h];
    // gövde: üstte iki uzun düzlük, uçta pahlı kapak
    const kes = r => Array.from({ length: 20 }, (_, i) => { const t = i / 20 * SAAT, d = Math.min(r, r * .93 / Math.max(.2, Math.abs(Math.cos(t - .9)), Math.abs(Math.cos(t - 2.25)))); return [Math.cos(t) * d, Math.sin(t) * d]; });
    ce.push(kati([[z0, kes(RR - 1.4)], [z0 + 1.4, kes(RR)], [z1 - 1.4, kes(RR)], [z1, kes(RR - 1.4)]], { d: dz }));
    { const k = G.cyl([X(IU), J + RH, z0 + 6], [X(IU), J + RH, z1 - 6], 5.2, 5.2, 9); const i = k.index.array; for (let q = 0; q < i.length; q += 3) { const w = i[q + 1]; i[q + 1] = i[q + 2]; i[q + 2] = w; } k.deleteAttribute('normal'); ce.push(yumusat(k)); }   // iç kanal (yalnız kesitte görünür; çapı kestirim)
    for (const z of cz) {
      // enjektör kulpu: rayın altından iner, kökü genişler; altta tel mandal (0022/5 takımı)
      ce.push(yer(kati([[43.5, daire(0, IU, 7.6, 11)], [44.6, daire(0, IU, 8.7, 11)], [RH - 15, daire(0, IU, 8.7, 11)], [RH - 8, daire(0, IU, 11, 11)]], { ust: false }), z));
      bo.push(yer(boru([[-9.8, 8, 47], [-9.8, -7, 47], [-7, -11, 47], [7, -11, 47], [9.8, -7, 47], [9.8, 8, 47]], .8, 7, 3, .2), z));
    }
    // ayak: içi delik silindir, yassı yanaklı; rayı yandan saran ince eyerle kaynaklı
    const eyer = (s, k, w) => { const a = [-62, -34, -8, 20, 46].map(d => d * Math.PI / 180), dis = a.map((t, i) => [IU + k * Math.cos(t) * (RR + (i % 4 ? 3.8 : 1.4)), RH + Math.sin(t) * (RR + (i % 4 ? 3.8 : 1.4))]), ic = a.map(t => [IU + k * Math.cos(t) * (RR - 1.5), RH + Math.sin(t) * (RR - 1.5)]).reverse(), q = [...dis, ...ic], d = (a, c, t) => nokta(t, a, c); return kati([[s - w, q], [s + w, q]], { d }); };
    for (const [s, u, ark] of AY) for (let i = 0; i < 3; i++) { const z = cz[b ? i + ark : 2 + (1 - ark) - i], k = Math.sign(u - IU), dik = [[s - 6.6, u - k * 2], [s + 6.6, u - k * 2], [s + 6.6, IU + k * 9], [s - 6.6, IU + k * 9]], yan = daire(s, u, 7.4, 11);
      ce.push(yer(G.merge([kati([[AH, yan], [AT - 1.2, yan], [AT, daire(s, u, 6.3, 11)]]), kati([[RH - 12, dik], [RH + 5.5, dik]]), eyer(s, k, 15)]), z)); bo.push(yer(G.merge([pul(s, u, AT - .1, 6.4, 1.1, 10), civata(s, u, AT + .9, 4.7, 5.6, 8)]), z)); }
    // giriş rekoru: arka uçta, dünya yukarısına bakar (banka içinde -u + h)
    { const y = [X(-.7071), .7071, 0], zr = z1 - 14, p = t => [X(IU - .7071 * t), J + RH + .7071 * t, zr]; bo.push(G.yon(G.lathe([[8.6, 9], [8.6, 13], [6.6, 15.5], [8.2, 16.4], [8.2, 26], [7.2, 27], [4.4, 27]], 11), p(0), y)); }
    // basınç algılayıcısı: ön uçta, kablosu geri dönüp ray üstündeki fişe gider (0022/4 askısıyla)
    { const e = [0, 0, -1], a = [X(IU), J + RH, z0]; pl.push(G.yon(G.lathe([[10.5, -.5], [12.6, 0], [12.6, 5], [11, 6], [12.2, 7], [12.2, 13], [9.4, 14.5], [9.4, 20], [0, 22]], 12), a, e));
      const f = UC.basinc(b), F = [X(f.u), J + f.h, f.z + 13]; pl.push(G.pipe([[X(IU), J + RH, z0 - 20], [X(IU + 3), J + RH + 3, z0 - 31], [X(IU + 10), J + RH + 14, z0 - 31], [X(f.u), J + f.h, z0 - 18], [F[0], F[1], F[2] - 14]], 2.1, 0, { seg: 13, rad: 5 }));
      pl.push(kati([[-16, kutu(0, 0, 6, 5, 1.6)], [-14, kutu(0, 0, 7.5, 6, 1.6)], [2, kutu(0, 0, 7.5, 6, 1.6)], [2.5, kutu(0, 0, 9, 7, 2)], [9.5, kutu(0, 0, 9, 7, 2)], [9.5, kutu(0, 0, 7.5, 5.5, 1.4)], [1, kutu(0, 0, 7.5, 5.5, 1.4)]], { d: (a, c, h) => [F[0] + a, F[1] + c, F[2] + h] })); bo.push(G.at(sande(12, 1.6, 9), F[0] - X(1), F[1] - 6.8, F[2] - 6), G.at(sande(1.6, 13, 9), F[0] - X(7), F[1] - 12.5, F[2] - 6)); }
    return { ce: G.merge(ce), pl: G.merge(pl), bo: G.merge(bo) };
  }

  const g = { b: bobin(), e: enjektor(), p: buji() };
  // dört silindire yerleştir: sol banka y çevresinde 180° döner
  function diz(b, geo, m) { const o = inst(geo, m, 4), q = new THREE.Matrix4(); CYL.filter(c => c.bank === b).forEach((c, i) => { q.makeRotationY(b ? Math.PI : 0).setPosition(0, 0, c.z); o.setMatrixAt(i, q); }); return o; }
  const bujiYer = along(g.p.me, plugBase(1), plugAxis(1), 0), serYer = along(g.p.se, plugBase(1), plugAxis(1), 0);
  return b => { const r = ray(b); return {
    bobin: [diz(b, g.b.pl, M.h.plastic), diz(b, g.b.me, M.h.celik)], enjektor: [diz(b, g.e.me, M.brushed), diz(b, g.e.pl, M.black), diz(b, g.e.sl, M.rubber)],
    buji: [diz(b, bujiYer, M.steel), diz(b, serYer, M.ceramic)], ray: [mesh(r.ce, M.h.celik), mesh(r.pl, M.h.plastic), mesh(r.bo, M.h.aluMach)] }; };
}
