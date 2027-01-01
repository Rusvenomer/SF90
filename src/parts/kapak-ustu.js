import { KULE, kuleYer } from './kapak.js';
import { tesisat } from './tesisat.js';
// Kırmızı kapağın üstündekiler. 1. iş: ateşleme bobini, yakıt rayı, enjektör, buji; 2. iş: yüksek basınç pompası, borusu, şapkası, VVT solenoidleri; 3. iş: kablo kanalı, tesisat ve hava valfleri tesisat.js'te.
// Kaynak: 0021 (bobin, buji), 0022 (ray, enjektör), 0030 (sol bankada takılı duran bobinler). Kapaktaki karşılıkları kapak.js `boslar`.
// Eksenler: u = + egzoz, h = v - 345 (birleşme düzleminden yukarı), s = bankaya dışarıdan bakınca sağa (sağ bankada -z, sol bankada +z), sıfırı silindir merkezi.
// Banka grubunda x = out*u, y = 345 + h, z = silindir z'si - out*s. İki bankanın parçası aynıdır, y çevresinde 180° döner.
//
// SONRAKİ İŞLER İÇİN UÇLAR (banka grubu; dünya x = out*(u + v)*0,7071, y = (v - u)*0,7071, v = 345 + h):
//  pompa: ray girişi, çelik rekorun ağzı UC.giris, boru oraya UC.girisYon yönünden iner (iki bankada da arka uç). Kule kapak.js KULE: V'ye 21° yatık.
//                Ray gövdesi u -1, h 90, çap 23; ayak cıvatalarının tepesi h 109.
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

  // ================= yüksek basınç pompası, şapkası, borusu (0023); yerel eksenler kapak.js KULE'de =================
  // Solenoid iki pompada da önde, soketi ve benzin girişi vadi yanında, çıkışı arkaya bakar: iki pompa birbirinin aynası.
  function pompa(b) {
    const Y = kuleYer(b), on = b ? -1 : 1, H0 = KULE.boy, ka = [Math.cos(KULE.bur), Math.sin(KULE.bur)], me = [], pl = [], bo = [], sp = [], sb = [];                         // on: motorun önü, yerel p yönünde
    const E = (o, n, up = [0, 0, 1]) => { const N = Math.hypot(...n), c = n.map(x => x / N), e = up[0] * c[0] + up[1] * c[1] + up[2] * c[2], y0 = up.map((x, i) => x - c[i] * e), yl = Math.hypot(...y0), y = y0.map(x => x / yl), x = [y[1] * c[2] - y[2] * c[1], y[2] * c[0] - y[0] * c[2], y[0] * c[1] - y[1] * c[0]]; return (a, d, h) => Y(...[0, 1, 2].map(i => o[i] + a * x[i] + d * y[i] + h * c[i])); };   // o'dan n yönüne bakan çalışma düzlemi
    const D = (a, c, t) => Y(a * ka[0] - c * ka[1], a * ka[1] + c * ka[0], t), tor = (pr, d, n = 14, o) => kati(pr.map(([r, h]) => [h, daire(0, 0, r, n)]), { d, ...o }), cy = (p, q, t) => (r => ({ x: r[0], y: r[1], z: r[2] }))(Y(p, q, t));
    // flanş: kulenin kulak hattı
    { const L = KULE.kulak, q = []; for (const k of [1, -1]) { for (let i = 0; i < 7; i++) { const w = (-.5 + i / 6) * Math.PI; q.push([k * (L + Math.cos(w) * 11), k * Math.sin(w) * 11]); } for (let i = 0; i < 5; i++) { const w = (.27 + i / 4 * .46) * Math.PI; q.push([k * Math.cos(w) * 25, k * Math.sin(w) * 25]); } }
      me.push(kati([[H0 + .2, icer(q, .4)], [H0 + 4.6, icer(q, .4)], [H0 + 5.4, icer(q, 1.2)]], { d: D }));
      for (const k of [-1, 1]) { const d = (a, c, t) => D(k * L + a, c, t), w = Array.from({ length: 12 }, (_, i) => i / 12 * SAAT); bo.push(tor([[7.6, H0 + 5.4], [7.6, H0 + 7]], d, 14, { alt: false })); const dis = daire(0, 0, 6.4, 12), alti = w.map(x => { const c = Math.cos((x % (SAAT / 6)) - SAAT / 12); return [Math.cos(x) * 3.1 / c, Math.sin(x) * 3.1 / c]; }); bo.push(kati([[H0 + 7, dis], [H0 + 14.2, dis], [H0 + 15, icer(dis, .8)], [H0 + 15, alti], [H0 + 11, alti]], { d, alt: false })); } }
    // boyun, yaylı alt uç, gövde ve bombeli tepe
    me.push(tor([[17.4, H0 - 9], [17.4, H0 + .2]], Y, 18, { ust: false }), tor([[13, H0 - 16], [16, H0 - 9]], Y, 14, { ust: false }));
    me.push(tor([[25, H0 + 5], [25, H0 + 8], [23.4, H0 + 9], [23.4, H0 + 31]], Y, 20, { alt: false, ust: false }), tor([[23.4, H0 + 29.6], [27.4, H0 + 30.2], [28, H0 + 31], [28, H0 + 44], [26.4, H0 + 46.4], [23.6, H0 + 47.6], [13, H0 + 49.6], [4, H0 + 50]], Y, 22, { alt: false }));
    // solenoid: yatay silindir, üçgene yakın kapak plakası, ortada göbek
    const SN = [on * .99, .13, 0], so = [0, 0, H0 + 18], sd = E(so, SN);
    me.push(tor([[13, 18], [13, 38.5], [12, 39.5]], sd, 16, { alt: false })); { const uc = []; for (let i = 0; i < 15; i++) { const w = i / 15 * SAAT, r = 13.4 + 1.8 * Math.cos(3 * w - Math.PI / 2); uc.push([Math.cos(w) * r, Math.sin(w) * r]); } me.push(kati([[39.4, uc], [42.6, uc], [43.2, icer(uc, .7)]], { d: sd, alt: false }), tor([[5.4, 43], [5.4, 45.4], [4.4, 46.2]], sd, 10, { alt: false })); for (let i = 0; i < 3; i++) { const w = i / 3 * SAAT + Math.PI / 6 * 5; me.push(kati([[43, daire(Math.cos(w) * 9.6, Math.sin(w) * 9.6, 1.5, 6)], [44, daire(Math.cos(w) * 9.6, Math.sin(w) * 9.6, 1.2, 6)]], { d: sd, alt: false })); } }
    // soketi: solenoidin yanından vadiye ve yukarı bakar; kalın bilezik, dört köşe ağız, tutma tırnağı
    { const c = E([on * 31, 4, H0 + 18], [on * .11, -.92, .37]), k = kutu(0, 0, 8.6, 6.4, 1.8, 1), i = icer(k, 1.3); pl.push(tor([[8, 9], [10.6, 10.5], [11, 12], [11, 19.5], [10.2, 20.6]], c, 14, { alt: false }), kati([[20, icer(k, .8)], [22, k], [50, k], [50, i], [36, i]], { d: c, alt: false }), kati([[34, kutu(0, 7.4, 3.2, 1.4)], [45, kutu(0, 7.8, 3.2, 1.2)]], { d: c, alt: false })); bo.push(...[-1, 1].map(z => kati([[36, kutu(z * 3, 0, .5, 1.3)], [46, kutu(z * 3, 0, .4, 1)]], { d: c, alt: false }))); }
    // benzin girişi (vadi yanı) ve yüksek basınç çıkışı (arka)
    me.push(tor([[8.4, 20], [8.4, 27], [7, 28.4], [7, 31], [5.2, 32], [5.2, 38], [4, 39]], E([0, 0, H0 + 20], b ? [.16, -.99, 0] : [.44, -.9, 0]), 12, { alt: false }));
    const cn = [-on * .99, -.12, 0], cd = E([0, 0, H0 + 17], cn); me.push(tor([[8, 20], [8, 27], [7, 28], [7, 34]], cd, 12, { alt: false }));

    // çelik boru: çıkıştan arkaya, vadi yanından dolanıp raya yukarıdan iner (0023/4, 5; son dirsek fotoğraftan)
    const g = UC.giris(b), out = b ? -1 : 1, R = t => [out * (g.u + UC.girisYon.u * t), J + g.h + UC.girisYon.h * t, g.z], O = t => Y(cn[0] * t, cn[1] * t, H0 + 17), W = (u, h, z) => [out * u, J + h, z], SOM = Array.from({ length: 12 }, (_, i) => i / 12 * SAAT);
    const yol = b ? [O(46), O(58), W(-99, 106, 122), W(-97, 108, 150), W(-84, 113, 170), W(-66, 122, g.z + 1), W(-52, 134, g.z + 1), R(31), R(20)]
      : [O(46), O(58), W(-99, 103, 40), W(-101, 92, 66), W(-100, 74, 92), W(-97, 65, 118), W(-93, 68, 146), W(-88, 84, 165), W(-79, 106, 168), W(-66, 126, 163), W(-52, 136, 157), R(31), R(20)];
    bo.push(G.pipe(yol, 4, 0, { seg: b ? 40 : 56, rad: 9, tension: .5 }));
    const somun = (d, h0, h1) => { const alti = r => SOM.map(w => { const c = Math.cos((w % (SAAT / 6)) - SAAT / 12); return [Math.cos(w) * r / c, Math.sin(w) * r / c]; }), yu = r => daire(0, 0, r, 12); bo.push(kati([[h0, yu(8.6)], [h0 + 1, alti(9.5)], [h1 - 1.4, alti(9.5)], [h1, yu(8.8)], [h1 + 1.4, yu(5.4)], [h1 + 5, yu(5.2)]], { d })); };
    somun(cd, 29, 46); { const w = Math.SQRT1_2; somun((a, c, h) => { const o = R(h); return [o[0] + out * a * w, o[1] + a * w, o[2] + c]; }, -7, 9); }
    // borunun kauçuklu kelepçesi (0023/6): sac kol kapağa iner
    { const [A, B] = b ? [W(-98, 107, 136), W(-95, 109, 156)] : [W(-97, 65, 118), W(-94.4, 67, 140)], o = A.map((x, i) => (x + B[i]) / 2), n = A.map((x, i) => B[i] - x), N = Math.hypot(...n), c = n.map(x => x / N), up = [0, 1, 0], y = up.map((x, i) => x - c[i] * c[1]), x = [y[1] * c[2] - y[2] * c[1], y[2] * c[0] - y[0] * c[2], y[0] * c[1] - y[1] * c[0]], d = (a, q, h) => [0, 1, 2].map(i => o[i] + a * x[i] + q * y[i] + h * c[i]);
      pl.push(kati([[-6, kutu(0, 0, 7.4, 7.4, 2, 1)], [6, kutu(0, 0, 7.4, 7.4, 2, 1)]], { d })); me.push(kati([[-5, [[-8.8, -8.8], [8.8, -8.8], [8.8, 8.8], [-8.8, 8.8]]], [5, [[-8.8, -8.8], [8.8, -8.8], [8.8, 8.8], [-8.8, 8.8]]]], { d, alt: false, ust: false })); 
      const T = W(-85, 48, 160 + (b ? S.BANK_OFFSET : -S.BANK_OFFSET)), a = d(0, -8.8, 0), v = [T[0] - a[0], T[1] + 1 - a[1], T[2] - a[2]], g = [v[2], 0, -v[0]], gl = Math.hypot(...g), gg = g.map(k => k / gl * 5.5), nn = [v[0], 0, v[2]].map(k => k / gl * 1.6);
      const ks = [a, [T[0] - v[0] * .3, T[1] + 1, T[2] - v[2] * .3]]; me.push(kati(ks.map((o, i) => [i, [[-1, 0], [1, 0], [1, 1], [-1, 1]]]), { d: (p, r, i) => [0, 1, 2].map(m => ks[i][m] + gg[m] * p + nn[m] * r + (m === 1 && i ? r * 1.6 : 0)) }));
      const f = r => daire(0, 0, r, 12), dp = (p, r, h) => [T[0] + p, T[1] + h, T[2] + r]; me.push(kati([[.1, f(7.8)], [1.7, f(7.8)]], { d: dp })); bo.push(kati([[1.7, f(5.4)], [7, f(5.4)], [7.6, f(4.8)], [7.6, f(2.7)], [5, f(2.7)]], { d: dp, alt: false })); }

    // ================= siyah şapka (0023/9, 10): üç ayaklı, vadi yanı açık kapüşon =================
    { const n = 34, FT = KULE.ayakT, US = 2.9, QE = 39, QV = 47, RT = t => t < 124 ? 1.05 - (t - 82) / 42 * .11 : 1, acik = t => Math.max(0, 112 - t) * .34;   // acik: çift ayaklı yüz aşağı doğru öne açılır
      const P = (w, r, t) => { const c = Math.cos(w), q = Math.sin(w), k = r / Math.pow(Math.abs(c / 51) ** US + Math.abs(q / (q > 0 ? QE : QV)) ** US, 1 / US); return [c * k - (c < 0 ? c * c * acik(t) : 0), q * k]; };
      // eteğin alt kenarı: vadi yanı açık, borunun çıktığı uçta yarık, egzoz yanı kulenin boynuna kadar iner (0023/9 iç yüzü)
      const alt = i => { const w = i / n * SAAT, c = Math.cos(w), q = Math.sin(w); return q < -.62 ? 122 : Math.abs(q + .02) < .3 && Math.sign(c) === -on ? 119 : q < -.3 ? 100 : 83; }, KT = [[1, 0], [1, .5], [.94, 124], [.88, 133], [.76, 140], [.56, 145.4], [.3, 148.2]], egri = (q, t) => q - (t > 112 ? (t - 112) * .16 : 0);
      const yz = (e, ters) => { const Q = [], hal = KT.map(([r, t], k) => Array.from({ length: n }, (_, i) => { const a = alt(i), T = k === 0 ? a : k === 1 ? a + (124 - a) * .5 : t - e * (r < .9 ? 1 : .3), [p, q] = P(i / n * SAAT, (k < 2 ? RT(T) : r) - e / 45, T); return Y(p, egri(q, T), T); })), u3 = (A, B, C) => ters ? Q.push(...A, ...C, ...B) : Q.push(...A, ...B, ...C); for (let k = 1; k < hal.length; k++) for (let i = 0; i < n; i++) { const j = (i + 1) % n; u3(hal[k - 1][i], hal[k][i], hal[k - 1][j]); u3(hal[k - 1][j], hal[k][i], hal[k][j]); } const T = Y(0, egri(0, 149 - e), 149 - e); for (let i = 0; i < n; i++) u3(hal[hal.length - 1][i], T, hal[hal.length - 1][(i + 1) % n]); return [Q, hal[0]]; };
      const [A, ka1] = yz(0, false), [B, kb1] = yz(3, true), Q = [...A, ...B]; for (let i = 0; i < n; i++) { const j = (i + 1) % n; Q.push(...ka1[i], ...ka1[j], ...kb1[i], ...ka1[j], ...kb1[j], ...kb1[i]); }
      sp.push(yumusat(geo(Q), .5));
      // ayaklar: kapüşonun yüzünden kesintisiz inen kalın dil, altta burçlu halka
      const yuzP = (q, t, k) => 51 * RT(t) * Math.pow(Math.max(.08, 1 - Math.abs(q / ((q > 0 ? QE : QV) * RT(t))) ** US), 1 / US) + (k < 0 ? acik(t) : 0);
      for (const [p, q] of KULE.ayak) { const k = Math.sign(p), q0 = Math.max(-17, Math.min(21, q)), dil = [[106, yuzP(q0, 106, k) - 1.2, q0, 14], [94, yuzP(q0, 94, k) + .8, q0, 13.4], [84, yuzP(q0, 84, k) + 1.4, q0 * .6 + q * .4, 12], [FT + 12, Math.abs(p) - 4, q, 10.4], [FT + 2, Math.abs(p) - .5, q, 9.6]], L = dil.map(([t, x, qq, g0]) => [[-g0, 1.8], [g0, 1.8], [g0, -3.4], [-g0, -3.4]].map(([a, c]) => Y(k * (x + c), qq + a, t))); sp.push(kati(L.map((l, i) => [i, [[-1, 1], [1, 1], [1, -1], [-1, -1]]]), { d: (a, c, i) => L[i][a < 0 ? (c > 0 ? 0 : 3) : (c > 0 ? 1 : 2)] }));
        const d = (a, c, t) => Y(p + a, q + c, t); sp.push(tor([[10.6, FT + .6], [10.6, FT + 6], [9.8, FT + 7]], d, 14)); sb.push(tor([[7.4, FT + 7], [7.4, FT + 8.6]], d, 12, { alt: false })); const dis = daire(0, 0, 6.2, 12), alti = SOM.map(w => { const c = Math.cos((w % (SAAT / 6)) - SAAT / 12); return [Math.cos(w) * 3 / c, Math.sin(w) * 3 / c]; }); sb.push(kati([[FT + 8.6, dis], [FT + 15.4, dis], [FT + 16, icer(dis, .7)], [FT + 16, alti], [FT + 12.4, alti]], { d, alt: false })); } }
    return { me: G.merge(me), pl: G.merge(pl), bo: G.merge(bo), sp: G.merge(sp), sb: G.merge(sb) };
  }

  // ================= VVT solenoidi (0012/2): çentikli sürgü, tek kulaklı flanş, sac gövde, siyah soket =================
  // yer ve eğim kapak.js'teki yuvalardan: ağız taban noktasından 17 mm yukarıda
  function vvt(b) {
    const out = K.out(b), off = b ? S.BANK_OFFSET : -S.BANK_OFFSET, me = [], pl = [], bo = [], ZW = z => 190 + off + (z - 190) * (249.4 - 190 - off) / 60;
    for (const [z, u, h, k] of [[216, -16, 44, -1], [214, 16, 38, 1]]) { const o = [out * u, J + h, ZW(z)], n = [0, .85, .53].map(x => x / Math.hypot(.85, .53)), y = [0, n[2], -n[1]], d = (a, c, t) => [o[0] + out * a, o[1] + c * y[1] + t * n[1], o[2] + c * y[2] + t * n[2]], T = (pr, m = 14, e) => kati(pr.map(([r, t]) => [t, daire(0, 0, r, m)]), { d, alt: false, ...e });
      me.push(T([[8.6, -22], [8.6, -19], [6.8, -18.6], [6.8, -16], [8.6, -15.6], [8.6, -10], [6.8, -9.6], [6.8, -7], [8.6, -6.6], [8.6, -1], [6.8, -.6], [6.8, 3], [10, 3.4], [10, 17.2]], 12, { alt: true, ust: false }));
      const kul = [...Array.from({ length: 11 }, (_, i) => { const w = (-.08 + i / 10 * .86) * SAAT; return [Math.cos(w) * 15 * 1, Math.sin(w) * 15]; }), ...Array.from({ length: 5 }, (_, i) => { const w = (-.42 + i / 4 * .4) * SAAT; return [k * 0 + 9 + Math.cos(w) * 6.6, -17 + Math.sin(w) * 6.6]; })]; me.push(kati([[17.1, kul], [19.6, kul]], { d }));
      me.push(T([[13, 19.5], [13, 46], [12, 47.4]], 16)); bo.push(kati([[19.6, daire(9.4, -17.6, 5.2, 10)], [21, daire(9.4, -17.6, 5.2, 10)], [21, daire(9.4, -17.6, 4.4, 10)], [26, daire(9.4, -17.6, 4.4, 10)], [26, daire(9.4, -17.6, 2.3, 10)], [23, daire(9.4, -17.6, 2.3, 10)]], { d, alt: false }));
      const q = kutu(0, 0, 10, 6.6, 2, 1), i = icer(q, 1.3); pl.push(T([[11, 47], [11, 50], [9.6, 51]], 14), kati([[50, icer(q, .6)], [52, q], [72, q], [72, i], [58, i]], { d, alt: false }), kati([[56, kutu(0, 7.4, 3.6, 1.4)], [68, kutu(0, 7.8, 3.6, 1.2)]], { d, alt: false })); bo.push(...[-1, 1].map(v => kati([[58, kutu(v * 3.4, 0, .5, 1.3)], [68, kutu(v * 3.4, 0, .4, 1)]], { d, alt: false }))); }
    return { me: G.merge(me), pl: G.merge(pl), bo: G.merge(bo) };
  }

  const g = { b: bobin(), e: enjektor(), p: buji() }, tes = tesisat({ THREE, S, K, G, M, mesh, UC, Y: { kati, icer, daire, kutu } });
  // dört silindire yerleştir: sol banka y çevresinde 180° döner
  function diz(b, geo, m) { const o = inst(geo, m, 4), q = new THREE.Matrix4(); CYL.filter(c => c.bank === b).forEach((c, i) => { q.makeRotationY(b ? Math.PI : 0).setPosition(0, 0, c.z); o.setMatrixAt(i, q); }); return o; }
  const bujiYer = along(g.p.me, plugBase(1), plugAxis(1), 0), serYer = along(g.p.se, plugBase(1), plugAxis(1), 0);
  return b => { const r = ray(b), q = pompa(b), v = vvt(b); return { ...tes(b),
    pompa: [mesh(q.me, M.h.celik), mesh(q.pl, M.h.plastic), mesh(q.bo, M.h.aluMach)], sapka: [mesh(q.sp, M.h.plastic), mesh(q.sb, M.h.aluMach)], vvt: [mesh(v.me, M.h.celik), mesh(v.pl, M.h.plastic), mesh(v.bo, M.h.aluMach)],
    bobin: [diz(b, g.b.pl, M.h.plastic), diz(b, g.b.me, M.h.celik)], enjektor: [diz(b, g.e.me, M.brushed), diz(b, g.e.pl, M.black), diz(b, g.e.sl, M.rubber)],
    buji: [diz(b, bujiYer, M.steel), diz(b, serYer, M.ceramic)], ray: [mesh(r.ce, M.h.celik), mesh(r.pl, M.h.plastic), mesh(r.bo, M.h.aluMach)] }; };
}
