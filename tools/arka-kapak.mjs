// Arka kapak (zincir kapağı + volan yuvası): node tools/arka-kapak.mjs --mo=<meshoptimizer/index.js> [--h=1] [--hedef=24500]
// Kaynak: parça çizimi 0006 (dış yüz) ve 0007 (iç yüz). İki çizimin kamerası ayrı çözüldü, krank stroku 82 mm ile ölçeklendi; cıvata yerleri iki çizimde 1-3 mm içinde aynı.
// Çizim koordinatı: x aracın sağı, y yukarı, krank ekseni 0,0; derinlik q, volan flanşı q=0, blok yüzü q=-53. Modelde flanş z=318.
// Modeldeki zincir takımı gerçeğinden kalın (tahmin), bu yüzden kapağın blok tarafı 15 mm uzatıldı: blok yüzü z=250.
import { Alan, yaz, cok, sil, kab, don, cubuk, kutu3, kalip, cokgen, kutu2 } from './dokum.mjs';
import { S } from '../src/spec.js';
const arg = Object.fromEntries(process.argv.slice(2).map(a => a.replace('--', '').split('='))), H = +(arg.h ?? 1), r2 = Math.SQRT1_2, D = Math.PI / 180;
const F = 318, J = 250, ss = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
// Kollar: gerçek eksantrik aralığı 90 mm (u +45/-45), modelinki S.CAM. Kol, u yönünde modelin aralığına yumuşak geçişle açılır.
const kE = S.CAM.E.u / 45, kI = S.CAM.I.u / -45, W0 = ([x, y]) => { const s = x >= 0 ? 1 : -1, u = (s * x - y) * r2, v = (s * x + y) * r2, w = u > 0 ? ss(110, 215, v) : ss(185, 300, v), U = u * (1 + ((u > 0 ? kE : kI) - 1) * w), V = v + (S.CAM.I.v - 341) * ss(200, 320, v); return [s * (U + V) * r2, (V - U) * r2]; };
const B = (s, u, v) => [s * (u + v) * r2, (v - u) * r2]; // banka-yerel -> dünya (s=1 sağ)
// Kırmızı kapağın arka flanşı (kapak.js `yF`, çizim 0012): h = 90 (1 - |(u-12)/112|^2,6)^(1/2,6), h birleşme düzleminden. FL(t): t 0 egzoz ucu, 1 emme ucu; g içeri kaçıklık.
const FL = (t, g = 0) => { const a = Math.PI * Math.min(.9999, Math.max(.0001, t)), P = q => { const c = Math.cos(q), n = Math.sin(q), e = 2 / 2.6; return [12 + 112 * Math.sign(c) * Math.abs(c) ** e, 90 * Math.abs(n) ** e]; }, p = P(a), q0 = P(Math.max(1e-4, a - .01)), q1 = P(Math.min(Math.PI - 1e-4, a + .01)), dx = q1[0] - q0[0], dy = q1[1] - q0[1], l = Math.hypot(dx, dy); return [p[0] - dy / l * g, S.JOINT + p[1] + dx / l * g]; };
// Çevre cıvataları kırmızı kapağın dört kulağına otursun: çizimdeki yer -> (u, h). Aradaki noktalar yakınlıkla ağırlıklı kayar; hedefsiz olanlar yerinde kalır.
// Sol bankada çizim zaten 5 mm içinde tutuyor; sağda dış hat 12-15 mm dışarı gelir (0012'nin payı ±10).
const CAPA = [[[198, 334], -88, 60], [[260, 312], -31, 79.5], [[310, 262], 45, 77], [[334, 203], 100, 51], [[310, 161], 113, 14], [[-213, 337], -88, 60], [[-276, 315], -29, 79.5], [[-325, 267], 45, 77], [[-348, 206], 100, 51], [[-320, 163], 113, 14], [[146, 318]], [[249, 143]], [[-170, 310]], [[-264, 140]],
  // kolların altındaki ikişer cıvata: modelin zinciri kolu genişlettiği için kolun yeni kenarına taşındı (dünya yeri)
  [[190, 117], [221, 95.5]], [[170, 111], [200.5, 85]], [[-194, 129], [-221, 95.5]], [[-179, 115], [-200.5, 85]], [[-226, 207], [-219, 203]]]
  .map(([p, u, h]) => { const q = W0(p), T = u === undefined ? q : Array.isArray(u) ? u : B(Math.sign(p[0]), u, S.JOINT + h); return { p, d: [T[0] - q[0], T[1] - q[1]] }; });
const W = p => { const q = W0(p), s = Math.sign(p[0]); let n = (1 / 2500) ** 2, X = 0, Y = 0; for (const c of CAPA) { if (Math.sign(c.p[0]) !== s) continue; const w = 1 / ((p[0] - c.p[0]) ** 2 + (p[1] - c.p[1]) ** 2 + .01) ** 2; n += w; X += w * c.d[0]; Y += w * c.d[1]; } return [q[0] + X / n, q[1] + Y / n]; };
const a = new Alan([-398, 398, -132, 402, J - 4, 336], H), z = q => F + q;

// --- blok yüzündeki dudak ve cıvata bosajları (0007'de okunan yerler) ---
export const CIV = { sag: [[198, 334, -27], [146, 318, -22], [108, 277, -22], [66, 242, -22], [260, 312, -30], [310, 262, -31], [334, 203, -28], [310, 161, -25], [249, 143, -24], [190, 117, -22], [170, 111, -22]],
  sol: [[-213, 337, -34], [-170, 310, -34], [-118, 286, -34], [-75, 248, -34], [-276, 315, -36], [-325, 267, -36], [-348, 206, -34], [-320, 163, -34], [-264, 140, -34], [-194, 129, -32], [-179, 115, -32]],
  orta: [[29, 229, -24], [-31, 232, -24], [277, 298, -33, 7.6], [289, 151, -30, 7.6]], ic: [[128, 245, -22, 7.8], [134, 173, -20, 7.8], [201, 189, -16, 7.8], [-103, 221, -26, 7.8], [-68, 218, -26, 7.8], [-226, 207, -4, 7.8], [-157, 179, -21, 7.8], [-158, 259, -3, 7.8]],
  pompa: [[207, 38, -34], [243, 16, -34], [252, -11, -34], [253, -57, -34], [223, -91, -34], [165, -94, -34]] };
const flc = (s, g, t0, t1, n) => Array.from({ length: n + 1 }, (_, i) => B(s, ...FL(t0 + (t1 - t0) * i / n, g)));   // kırmızı flanşın hattı, dünya
const dis = [...[[170, 111], [190, 117], [249, 143]].map(W), B(1, 119, 334), ...flc(1, 2.3, .01, .93, 24), ...[[146, 318], [108, 277], [66, 242], [29, 231], [-31, 234], [-75, 248], [-118, 286], [-170, 310]].map(W), ...flc(-1, 2.3, .93, .01, 24), B(-1, 119, 334), ...[[-264, 140], [-194, 129], [-179, 115], [-150, 40], [-120, -70], [-95, -104], [95, -104], [150, -40], [165, 60]].map(W)];
a.ekle(cok(dis, { z0: J, zt: J + 11, r: 3.5, e: 1.6, t: .05 }), 0);
a.ekle(cok(dis, { z0: J, zt: J + 15, r: -5, e: 4, t: .22 }), 5);
// --- zincir muhafazası: her bankada, modelin zincir ve raylarının dışından geçen gövde ---
const muh = s => [...[[-50, 92], [-62, 170], [-88, 225], [-114, 285], [-124, 330], [-115, 366]].map(([u, v]) => B(s, u, v)), ...flc(s, 9, .86, .05, 18), ...[[110, 322], [92, 262], [70, 190], [60, 150], [58, 92]].map(([u, v]) => B(s, u, v))];
// gövdenin tepesi: web düz (z -25); kubbelerin dış yanında kubbe eteğinden cıvatalara doğru eğimle iner (0006)
const tepe = s => (x, y) => { const u = (s * x - y) * r2, v = (s * x + y) * r2, uc = Math.max(S.CAM.I.u, Math.min(S.CAM.E.u, u)), dh = Math.max(0, Math.hypot(u - uc, v - S.CAM.I.v) - 47), z0 = z(-25), z1 = Math.max(J + 13, z(s > 0 ? 12.5 : 3.5) - 25 - .5 * dh - .032 * dh * dh); return z0 + (z1 - z0) * ss(-8, 26, v - S.CAM.I.v); };
for (const s of [1, -1]) { a.ekle(cok(muh(s), { z0: J, zt: tepe(s), e: 5, t: .13 }), 7); a.ekle(sil(...B(s, S.CAM.I.u, S.CAM.I.v), 56, { z0: J, zt: tepe(s), e: 4, t: .05 }), 6); }
// gergi gövdeleri kapağın kenarına denk geliyor (modelin zinciri tahmin): buralarda kapak dışarı şişer, içi oyulur
const GER = [[234, 115, 13.5, 291, 295.5, 18], [-111, 235, 13, 278.5, 285, 17], [-24, 107, 13, 291.5, 296, 16.5], [-280, 147, 6.5, 276, 0, 0], [-139, 69, 7, 288.6, 0, 0], [-45, -15, 6.5, 288.2, 0, 0]];
for (const [x, y, , , zt, r] of GER) if (r) a.ekle(sil(x, y, r, { z0: J, zt, e: 3, t: .06 }), 8);
a.ekle(cok([[-150, 40], [-150, 120], [-90, 165], [90, 165], [150, 120], [150, 40], [120, -60], [80, -104], [-80, -104], [-120, -60]], { z0: J, zt: z(-28), r: 0, e: 2 }), 4);

// --- fazlayıcı kubbeleri: basamaklı, sağ bankada 9 mm daha geride (iki çizimde aynı) ---
for (const s of [1, -1]) { const C = z(s > 0 ? 12.5 : 3.5), I = B(s, S.CAM.I.u, S.CAM.I.v), E = B(s, S.CAM.E.u, S.CAM.E.v), g = s > 0 ? 0 : 0;
  a.ekle(kab(I, E, 34, C - 17, C - 17, { z0: J, e: 6, t: .06 }), 8); // iki kubbenin arasındaki boyun
  a.ekle(kab(I, B(s, -70, 372), 26, C - 20, C - 26, { z0: J, e: 7, t: .1 }), 8);
  for (const [p, R] of [[I, 50.5], [E, 48.5]]) a.ekle(don(p[0], p[1], [[0, C], [15.5, C], [17.6, C - .7], [19, C - 2.4], [20.6, C - 7.6], [23, C - 9.6], [26, C - 10.2], [29.5, C - 10.8], [31, C - 11.6], [40.5, C - 12.4], [43.8, C - 13.4], [46, C - 15.8], [R - 2.8, C - 21], [R - 1.2, C - 26], [R, 270], [R, J], [0, J]]), 5); }

function kubbeKes() { for (const s of [1, -1]) for (const c of ['I', 'E']) { const C = z(s > 0 ? 12.5 : 3.5), p = B(s, S.CAM[c].u, S.CAM[c].v), R = c === 'I' ? 50.5 : 48.5; a.cikar(sil(p[0], p[1], R - 3.4, { z0: C - 15.6, zt: F + 60, e: .3, t: 0 }), 0); } } // tepeler timing.js'te torna yüzeyi: daha yuvarlak, daha az üçgen

// --- volan yuvası: şanzıman flanşı, altı düz kesik ---
const cem = (R, y0, y1 = 999) => ({ d2: (x, y) => { const p = Math.max(Math.hypot(x, y) - R, y - y1), q = y0 - y; const k = 8, h = Math.max(k - Math.abs(p - q), 0) / k; return Math.max(p, q) + h * h * k * .25; }, box: [-R, R, y0, R] });
const flans = kalip({ ...cem(184.5, -119, 178), z0: z(-34), zt: F, e: 1.1, t: .02 });
a.ekle(kalip({ ...cem(166, -116), z0: J, zt: z(-10), e: 2, t: .05 }), 3);
a.ekle(flans, 6);
const kulak = [[-103, 160, 11], [-85, 162, 17], [84, 164.5, 17], [-170, 8, 18.6], [-117, -98, 14], [117, -93, 14], [182, 66, 12], [-188, -43, 9.5]];   // son dördü ve ilki cıvata kulağı, ötekiler saplama yuvasının çevresi
for (const [x, y, r] of kulak) a.ekle(sil(x, y, r, { z0: z(-44), zt: F, e: 1.1, t: .05 }), 6);
a.ekle(cok([[176, 74], [200, 60], [203, 9], [181, -6]], { z0: z(-34), zt: F, r: 3, e: 1.1 }), 4); // sağdaki üçgen uzantı
// yuvanın içi
a.cikar(kalip({ ...cem(152.8, -114), z0: z(-28), zt: F + 30, e: 1, t: -.03 }), 3);
a.ekle(don(0, 0, [[0, z(-19)], [55, z(-19)], [57.5, z(-20.5)], [60, z(-25)], [76, z(-26.5)], [90, 288], [90, 270], [0, 270]]), 4);
for (const x of [-117, 117]) a.ekle(sil(x, x < 0 ? -98 : -93, 14, { z0: 282, zt: F, e: 1.1, t: .02 }), 5); // alt köşelerdeki iki saplama bosu yuvanın içinde de sürer
// keçe çevresinden kenara giden kaburgalar: [r0, açı0, r1, açı1] çizimden
for (const [q0, a0, q1, a1] of [[54, 126, 152, 141], [53, 157, 153, 156], [58, 168, 154, 172], [57, 178, 154, 192], [66, 190, 153, 207], [60, 205, 140, 219], [58, 226, 132, 232], [56, 246, 116, 246], [54, 262, 108, 262], [55, 281, 107, 275], [52, 307, 112, 290], [57, 326, 122, 304], [60, 337, 136, 318], [62, 353, 150, 330], [64, 8, 153, 352], [66, 22, 153, 17], [69, 33, 153, 32], [69, 42, 120, 45], [64, 55, 108, 50], [62, 70, 90, 66]])
  a.ekle(kab([q0 * Math.cos(a0 * D), q0 * Math.sin(a0 * D)], [q1 * Math.cos(a1 * D), q1 * Math.sin(a1 * D)], 2.4, z(-19.5), z(-13), { z0: 280 }), 5);
a.ekle(cok([[-34, 126], [-12, 131], [13, 132], [43, 126], [68, 114], [87, 97], [66, 92], [44, 90], [3, 86], [-17, 96], [-33, 112]], { z0: 280, zt: z(-15), r: -1.5, e: 2.6 }), 3); // ara dişlinin muhafazası
const taban = [[-107, 53, 12], [-86, 13, 9.6], [-77, -25, 9.6], [-63, -56, 9], [-69, -94, 12], [-41, -94, 9], [36, -92, 9], [67, -92, 12], [85, 54, 12]], TZ = z(-27); // [x, y, yuva yarıçapı]: baş, bosun içindeki yuvada oturur
for (const [x, y, r] of taban) a.ekle(sil(x, y, r + 2.8, { z0: 278, zt: z(-19.5), e: 1.2 }), 4);
// flanştaki hafifletme cepleri (0006, flanş düzlemine doğrultuldu)
const CEP = [[[-109, 147], [-102, 150], [-96, 146.5], [-82, 144], [-79, 138], [-92, 128.5], [-99, 129], [-100, 136]], [[-70, 168], [-66, 171], [-60, 171], [-58, 160], [-53, 154], [-57, 147], [-66, 144.5], [-73, 149], [-72, 155]], [[-40, 172], [-36, 175], [-7, 175], [-3, 170], [-3, 162], [-7, 158.5], [-35, 155.5], [-39, 158]],
  [[2, 172], [6, 175], [37, 175], [42, 171], [42, 158], [37, 156], [6, 160], [2, 163]], [[55, 154], [60, 160], [66, 163.5], [69, 161], [70, 150], [66, 146], [56, 151]], [[77, 142], [80, 147], [90, 149.5], [101, 141], [103, 133], [97, 128], [90, 131], [79, 138]], [[110, 118], [114, 124], [126, 131], [139, 119], [139, 115], [130, 111], [122, 105], [116, 106]], [[137, 77], [140, 84], [155, 89.5], [160, 79], [157, 72], [146, 64], [142, 66]],
  [[153, 22], [155, 28], [172, 27.5], [176, 24], [178, -2], [175, -5], [158, -6], [155, -2]], [[145, -52], [152, -28], [158, -21], [170, -26], [171, -34], [161, -58], [156, -59]], [[125, -84], [128, -79], [142, -61], [147, -59], [157, -65], [155, -70], [140, -88], [132, -91], [126, -88]], [[180, 14], [184, 9], [197, 9], [199, 12], [197, 58], [190, 57], [181, 48]],
  [[-162, 80], [-156, 84], [-150, 80], [-140, 76], [-139, 71], [-147, 51], [-167, 57]], [[-173, 51], [-168, 53], [-150, 47], [-155, 23], [-161, 21], [-176, 26], [-177, 30]], [[-176, -34], [-172, -32], [-160, -28], [-157, -29], [-146, -61], [-148, -64], [-162, -68], [-166, -66]], [[-159, -73], [-157, -70], [-144, -65.5], [-141, -66], [-128, -86], [-130, -93], [-137, -97], [-148, -86]], [[-142, 114], [-125, 132], [-121, 131], [-118, 125], [-108, 120], [-108, 115], [-121, 102], [-125, 101], [-140, 109]]];
for (const p of CEP) a.cikar(cok(p, { z0: z(Math.abs(p[0][1] - 116) < 3 ? -19 : -27), zt: F + 20, r: .3, e: 2.4, t: -.03 }), .9);
// saplama yuvaları (büyük) ve küçük delikler
export const YUVA = [[-85, 162], [-139.5, 93], [84, 164.5], [138, 97], [-170, 8]];   // somun ve pul bunların dibinde (0006/14, 15)
export const DELIK = [[-105, 163, 3.8], [-188, -43, 4], [182, 66, 4.2], [-48, 165, 5], [-110, 134, 5.2], [53, 167, 5], [113, 134, 5.6], [-117, -98, 5.1], [168, -14, 5.2], [117, -93, 5.1], [-169, -20, 7.4], [166, 39, 7.4]];   // 3 kulak vidası, 7 uzun saplama (0006/6), 2 merkezleyen saplama (0006/12)
for (const [x, y] of YUVA) a.cikar(sil(x, y, 12.9, { z0: z(-22), zt: F + 20, e: 1, t: 0 }), .9);
for (const [x, y, r] of DELIK) a.cikar(sil(x, y, r, { z0: z(-20), zt: F + 20, e: .3, t: 0 }), .8);

// --- V içi: çukur ağ ve yelpaze kaburgalar (0006) ---
for (const [p, q, za, zb, w] of [[[-94, 176], [-109, 222], -9, -31, 2.7], [[-79, 178], [-77, 244], -9, -31, 2.7], [[-60, 176], [-74, 213], -9, -28, 2.5], [[-50, 178], [-31, 230], -9, -30, 2.7], [[-36, 178], [-4, 214], -10, -28, 2.6], [[45, 176], [58, 236], -9, -28, 2.7], [[78, 177], [64, 238], -9, -27, 2.7], [[84, 176], [106, 270], -8, -26, 2.9], [[122, 180], [124, 234], -17, -22, 2.8], [[94, 170], [124, 169], -10, -19, 3.2], [[127, 107], [216, 180], -12, -20, 2.6], [[148, 316], [136, 279], -23, -20, 2.8], [[106, 274], [96, 224], -24, -26, 2.6], [[-151, 306], [-159, 283], -26, -22, 2.8], [[-107, 280], [-113, 216], -33, -24, 2.8], [[-159, 283], [-168, 205], -21, -21, 2.8], [[-168, 205], [-133, 164], -21, -16, 2.8], [[-262, 187], [-219, 181], -22, -22, 2.4], [[-219, 181], [-193, 162], -22, -21.5, 2.4], [[-193, 162], [-168, 122], -21.5, -20, 2.4]])
  a.ekle(kab(W(p), W(q), w, z(za), z(zb), { z0: J + 6 }), 5);
a.ekle(cok([[-16, 224], [2, 228], [1, 210], [-17, 211]], { z0: J, zt: z(-20), r: 1, e: 1.2 }), 5); // köşeli bosaj
a.ekle(sil(8, 199, 8, { z0: J, zt: z(-17), e: 1 }), 5); a.ekle(sil(46, 238, 9.5, { z0: J, zt: z(-22), e: 1 }), 5);
for (const [x, y, q] of [[8, 199, -17], [46, 238, -22], [-8, 217, -20]]) a.cikar(sil(x, y, 4, { z0: z(q - 9), zt: F, e: .3, t: 0 }), .8);

// --- çevre bosajları ---
const ince = [];
for (const [ad, L] of Object.entries(CIV)) for (const [x, y, q, r = 10] of L) { const [X, Y] = W([x, y]); ince.push([X, Y, z(q), r, ad !== 'ic']); a.ekle(sil(X, Y, r, { z0: J, zt: z(q), e: .9, t: .012 }), 5); }
// havalandırma rekorunun bosajı (0006/16, yalnız sol banka) ve sağ üst köşe bloğu
const RK = W([-198, 317]); a.ekle(sil(RK[0], RK[1], 16, { z0: J, zt: z(-5), e: 1.2, t: .015 }), 6);
// sağ bankada 0. ile 4. cıvata arasında gövde geri çekilir: alçak, düz, delikli kulak (0006)
const KUL = [[-79, 60], [-77, 76], [-61, 92], [-38, 99], [-40, 76], [-50, 64], [-64, 56]].map(([u, h]) => B(1, u, S.JOINT + h)); a.cikar(cok(KUL, { z0: J + 15, zt: F + 20, r: 0, e: 2.5, t: -.12 }), 3); { const [x, y] = B(1, -61, S.JOINT + 77); a.cikar(sil(x, y, 3.6, { z0: J + 3, zt: F, e: .3, t: 0 }), .8); }
{ const [x, y] = W([-150, 296]); a.ekle(don(x, y, [[0, z(-37)], [7, z(-38)], [13, z(-41)], [17, z(-46)], [19, z(-54)], [19.5, J], [0, J]]), 6); } // sol bankada 12. ile 13. cıvata arasındaki yuvarlak kabartı

// --- yağ pompası zincirinin kapağı (sağ altta, aynı döküm) ---
a.ekle(cok([[176, 40], [207, 38], [243, 16], [252, -11], [253, -57], [223, -91], [165, -94], [120, -100], [140, 0]], { z0: J, zt: J + 13, r: 3.5, e: 1.6 }), 3);
a.ekle(sil(196, -30, 53, { z0: J, zt: z(-41), e: 5, t: .12 }), 6);
a.ekle(sil(194, -30, 17, { z0: J, zt: z(-27), e: 1.2 }), 5);
for (const [p, q, za, zb] of [[[178, -16], [238, -22], -18, -39], [[166, -58], [222, -82], -22, -39], [[190, 26], [197, -14], -24, -30], [[200, -44], [214, -74], -30, -39], [[172, 6], [186, -20], -14, -28]]) a.ekle(kab(p, q, 2.6, z(za), z(zb), { z0: J }), 5);
a.cikar(cok([[176, 6], [186, 14], [190, -2], [180, -12]], { z0: z(-37), zt: F + 30, r: 1, e: 2, t: -.05 }), 2);

const S_ID = 123; // modelin ara dişlisinin mili (timing.js: DI = 174 mm)
// --- delikler ve iç boşluk ---
for (const [X, Y, Z, r, civ] of ince) if (!civ) a.cikar(sil(X, Y, 4.2, { z0: Z - 9, zt: Z + 20, e: .3, t: 0 }), .8); // cıvatası olanların deliği başın altında kalır
for (const [x, y, r] of taban) a.cikar(sil(x, y, r, { z0: TZ, zt: F, e: .6, t: 0 }), .8);
a.cikar(sil(RK[0], RK[1], 10.5, { z0: z(-24), zt: F + 20, e: .5, t: 0 }), 1);
a.cikar(sil(194, -30, 9.5, { z0: z(-34), zt: F + 20, e: .5, t: 0 }), 1);
// iç boşluk ayrı alanda kurulur; dökümün her yerinde en az ET kalınlığında duvar bıraksın diye önce şişirilmiş hali eklenir, sonra kendisi oyulur
const ic = new Alan([-398, 398, -132, 402, J - 4, 336], H), ET = 4;
for (const s of [1, -1]) { const C = z(s > 0 ? 12.5 : 3.5), I = B(s, S.CAM.I.u, S.CAM.I.v), E = B(s, S.CAM.E.u, S.CAM.E.v);
  ic.ekle(cok(muh(s), { z0: J - 20, zt: (x, y) => tepe(s)(x, y) - 6, r: -5.5, e: 3, t: 0 }), 2);
  for (const p of [I, E]) ic.ekle(don(p[0], p[1], [[0, C - 5], [14, C - 5], [16, C - 15], [20, C - 16.4], [39, C - 17.6], [43, C - 21], [44.5, C - 27], [44.5, J - 9], [0, J - 9]]), 2);
  ic.ekle(sil(...I, 50.4, { z0: J - 20, zt: (x, y) => tepe(s)(x, y) - 6, e: 3, t: 0 }), 2);
  ic.ekle(sil(s * S_ID, S_ID, 12, { z0: J - 20, zt: 295.4, e: 2, t: 0 }), 1); }
for (const [x, y, r, zt] of GER) ic.ekle(sil(x, y, r, { z0: J - 20, zt, e: 2, t: 0 }), 1);
ic.ekle(cok([[-138, 40], [-138, 118], [-84, 158], [84, 158], [138, 118], [138, 40], [104, -56], [72, -94], [-72, -94], [-104, -56]], { z0: J - 20, zt: z(-33.5), r: 0, e: 3, t: 0 }), 2);
ic.ekle(cok([[-70, 172], [-66, 226], [70, 226], [70, 172]], { z0: J - 20, zt: J + 17, r: 0, e: 3, t: 0 }), 2);
ic.cikar(cok(KUL, { z0: J + 9.5, zt: F + 20, r: 5, e: 2.5, t: 0 }), 2);
a.birlestir(ic, (f, c, zz) => { const d = Math.max(c - ET, J - zz), h = Math.max(2 - Math.abs(f - d), 0) / 2, m = Math.min(f, d) - h * h * .5; return Math.max(m, -c, J - zz); }); // yumuşak birleşmeler blok yüzünün önüne taşmasın: orası düz
kubbeKes();
a.cikar(sil(0, 0, 51, { z0: J - 20, zt: F + 20, e: .5, t: 0 }), 1);
await yaz(a.yuzey(), { hedef: +(arg.hedef ?? 24500), hata: +(arg.hata ?? .5), kaba: +(arg.kaba ?? 1.4), dosya: new URL('../src/parts/veri/arka-kapak.js', import.meta.url).pathname, ad: 'arka-kapak', mo: arg.mo, ek: { civata: ince.filter(c => c[4]).map(c => c.slice(0, 4).map(v => +v.toFixed(1))), taban: taban.map(([x, y, r]) => [x, y, TZ, r]), ic: [...ince.filter(c => !c[4]).map(c => c.slice(0, 4).map(v => +v.toFixed(1))), [8, 199, z(-17), 8], [46, 238, z(-22), 9.5]], yuva: YUVA.map(p => [...p, z(-22)]), delik: DELIK, rekor: [RK[0], RK[1], z(-5)] }, not: 'Kaynak: çizim 0006 ve 0007.' });
