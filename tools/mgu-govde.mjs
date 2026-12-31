// Elektrik motorunun gövdesi ve arka kapağı: node tools/mgu-govde.mjs --mo=<meshoptimizer/index.js> [--h=1]
// Kaynak: parça çizimi 0194. Kamerası arka kapağın (0006) delik yerleriyle çözüldü; çizim motorun arka yüzüne doğrultulup mm olarak okundu, payı ±4.
// Ön yüz çizimde görünmüyor: tahmin. Koordinat: model x, y; q = z - 390 (arka yüz q=0, ön yüz q=-72).
import { Alan, yaz, cok, sil, kab, don, cubuk, kutu3, kalip } from './dokum.mjs';
const arg = Object.fromEntries(process.argv.slice(2).map(a => a.replace('--', '').split('='))), H = +(arg.h ?? .8), A0 = 390, ON = 318, D = Math.PI / 180, z = q => A0 + q;
const kay = (L, d) => L.map(([x, y]) => [x + d, y + d]);      // q=0 düzleminde okunan nokta -> gerçek yeri (yüzeyi d kadar yukarıdaysa iki eksende de d kayar)
// --- ortak hatlar ---
// arka kapağın ve klemens kapağının oturduğu çukur
const CUKUR = [[-40, 141], [-20, 145.5], [0, 148], [30, 147], [51, 141.5], [57, 134], [66, 128], [74, 129], [81, 136], [83, 147], [86, 155], [91, 158], [99, 154], [107, 147], [108, 141], [104, 133], [106, 120], [109, 105], [118, 96], [126, 86], [134, 70], [136, 61], [142, 52], [147, 35], [149.5, 15], [150.5, 0], [149, -20], [142, -40], [131, -60], [112, -76], [104, -88], [102, -107], [80, -108], [70, -119], [-95, -119],
  [-101, -107], [-115, -95], [-128, -76], [-139, -56], [-147, -34], [-151, -14], [-162, -9], [-170, -2], [-172, 18], [-160, 48], [-144, 95], [-131, 98], [-133, 110], [-126, 121], [-119, 126], [-107, 123], [-90, 117], [-72, 125], [-58, 124], [-48, 130]];
const R = (x, y) => { const a = Math.atan2(y, x) / D; const s = (p, q, v) => { v = Math.min(1, Math.max(0, (v - p) / (q - p))); return v * v * (3 - 2 * v); }; return 181 + 7.5 * s(22, 40, a) * (1 - s(100, 125, a)); };
const dis2 = (g, y0) => ({ d2: (x, y) => { const p = Math.hypot(x, y) - R(x, y) + g, q = y0 - y, k = 12, h = Math.max(k - Math.abs(p - q), 0) / k; return Math.max(p, q) + h * h * k * .25; }, box: [-190, 190, y0, 190] });
export const DELIK = [[-48, 165], [-110, 134], [53, 167], [113, 134], [-117, -98], [168, -14], [117, -93], [-169, -20], [166, 39]], KULAK = [[-105, 163, -37.5], [182, 66, -49], [-188, -43, -49]];
const yay = (r, a0, a1, n) => Array.from({ length: n + 1 }, (_, i) => { const a = (a0 + (a1 - a0) * i / n) * D; return [r * Math.cos(a), r * Math.sin(a)]; });

// ================= GÖVDE =================
const g = new Alan([-212, 204, -126, 202, ON - 5, A0 + 6], H);
g.ekle(kalip({ ...dis2(0, -117), z0: ON, zt: z(0), e: 1.8, t: 0 }), 0);
g.cikar(kalip({ ...dis2(-4, -140), z0: z(-60), zt: z(-7), e: 2, t: 0 }), 0); g.ekle(kalip({ ...dis2(3, -114), z0: z(-66), zt: z(-3), e: 1, t: 0 }), 2);   // iki uçta flanş dudağı, arada 3 mm içeride duvar
// kulaklar: motoru arka kapağa bağlayan üç vida (0194/4)
for (const [x, y, q] of KULAK) { const r = Math.hypot(x, y), u = [x / r, y / r]; g.ekle(cok([[x - u[1] * 11 + u[0] * 2, y + u[0] * 11 + u[1] * 2], [x + u[1] * 11 + u[0] * 2, y - u[0] * 11 + u[1] * 2], [u[0] * 172 + u[1] * 24, u[1] * 172 - u[0] * 24], [u[0] * 172 - u[1] * 24, u[1] * 172 + u[0] * 24]], { z0: ON, zt: z(q), e: 1.4, t: .03 }), 4); g.ekle(sil(x, y, 11.5, { z0: ON, zt: z(q), e: 1.2, t: .02 }), 2); }
// klemens kutusu: dış yüzü eksenden 191 mm, yönü 140,5 derece
const N = [Math.cos(140.5 * D), Math.sin(140.5 * D), 0], T = [Math.sin(140.5 * D), -Math.cos(140.5 * D), 0], P = (d, s, zz) => [N[0] * d + T[0] * s, N[1] * d + T[1] * s, zz];
g.ekle(kutu3(P(163, -4, 367), N, T, [0, 0, 1], [27, 62, 21.5], 2.5), 4);
// sinyal kablosunun kutusu
g.ekle(kutu3([97, 149, 347], [.985, -.17, 0], [.17, .985, 0], [0, 0, 1], [18.5, 21, 27], 7), 3);
// iki yağ ağzı: üstte, baklava flanşlı; ikisi de krank ekseni boyunca yatar
export const AGIZ = [{ c: [-26, 357], v: [[-30, 374], [-15, 343]], p: [-9, 358] }, { c: [31, 355], v: [[42, 371], [21, 342]], p: [41, 341] }];
for (const { c } of AGIZ) { g.ekle(cubuk([c[0], 160, c[1]], [c[0], 182, c[1]], 23, 2), 5); }   // yalnız tabanları; flanşların kendisi mgu.js'te
for (const { c } of AGIZ) g.cikar(cubuk([c[0], 150, c[1]], [c[0], 200, c[1]], 8.6, .3), .8);
// arka yüzdeki çukur, içi ve ön ağız
g.cikar(cok(CUKUR, { z0: z(-14), zt: z(20), r: 0, e: 1.4, t: -.02 }), 1);
g.cikar(kalip({ ...dis2(48, -112), z0: ON + 9, zt: z(0), e: 1.5, t: 0 }), 0); g.cikar(sil(0, 0, 112, { z0: ON - 10, zt: z(0), e: .3, t: 0 }), 0);
// hafifletme cepleri (arka yüz), ön yüzden 12 mm et kalır
const CEP = [[[61, 146], [66, 153], [72, 157], [75, 152], [73, 138], [68, 133], [60, 141]], [[131, 90], [138, 94], [146, 103], [152, 102], [155, 95], [161, 78], [160, 73], [145, 67], [139, 71]], [[155, 13], [161, 16.5], [173, 17], [177, 12], [177, 0], [175, -4], [160, -5], [155, -3]],
  [[-97, 150], [-82, 157], [-76, 157], [-80, 146], [-81, 129], [-96, 127]], [[-167, -48], [-160, -43], [-152, -42], [-145, -52], [-135, -66], [-131, -77], [-133, -84], [-141, -90], [-151, -78], [-160, -63]], [[158, -34], [168, -32], [165, -46], [155, -66], [144, -80], [136, -76], [148, -58]]].slice(0, 5);
for (const p of CEP) g.cikar(cok(p, { z0: z(-34), zt: z(20), r: .4, e: 3, t: -.03 }), 1.2);
g.cikar(sil(130, 111, 12.4, { z0: z(-30), zt: z(20), e: 1, t: 0 }), 1); g.cikar(sil(-65, 143, 13, { z0: z(-30), zt: z(20), e: 1, t: 0 }), 1); g.cikar(sil(71, 167, 4.6, { z0: z(-16), zt: z(20), e: .3, t: 0 }), .8);
export const AGZ = [...DELIK.map(q => [...q, 6.2, 40]), [130, 111, 12.4, 28], [-65, 143, 13, 28], [71, 167, 4.6, 14]];   // delik ağızları: mgu.js'te torna halkasıyla yuvarlanır
for (const [x, y] of DELIK) g.cikar(sil(x, y, 6.2, { z0: ON - 10, zt: z(20), e: .3, t: 0 }), .8);
for (const [x, y] of KULAK) g.cikar(sil(x, y, 4.4, { z0: ON - 10, zt: z(0), e: .3, t: 0 }), .8);
// yan duvardaki algılayıcı cepleri (sağda, 0194)
g.cikar(kutu3([188 * Math.cos(33 * D), 188 * Math.sin(33 * D), 352], [Math.cos(33 * D), Math.sin(33 * D), 0], [-Math.sin(33 * D), Math.cos(33 * D), 0], [0, 0, 1], [9, 11, 10], 1), 1);
g.cikar(kutu3([188 * Math.cos(24 * D), 188 * Math.sin(24 * D), 334], [Math.cos(24 * D), Math.sin(24 * D), 0], [-Math.sin(24 * D), Math.cos(24 * D), 0], [0, 0, 1], [8, 5, 5], 1), .8);

// ================= ARKA KAPAK =================
const k = new Alan([-182, 160, -124, 172, z(-20), z(16)], H), RT = 9.6;
k.ekle(cok(CUKUR, { z0: z(-13.5), zt: z(-5.5), r: -.6, e: .7, t: 0 }), 0);
k.cikar(sil(0, 0, 400, { z0: z(-60), zt: z(-60) }), 0);
const alt = y0 => (x, y) => y0 - y;
// kalın halka (üstü q=9,6), ortada geniş disk (q=4), ikisinin arasında basamak
const kes = (d2, y0) => (x, y) => { const p = d2(x, y), q = y0 - y, h = Math.max(4 - Math.abs(p - q), 0) / 4; return Math.max(p, q) + h * h; };
k.ekle(kalip({ d2: kes((x, y) => Math.hypot(x, y) - 131, -116), box: [-134, 134, -118, 134], z0: z(-13), zt: z(RT), e: 1.2, t: .03 }), 2.5);
k.cikar(kalip({ d2: (x, y) => Math.hypot(x, y) - 103.6, box: [-104, 104, -104, 104], z0: z(3.9), zt: z(30), e: .5, t: -.03 }), 1);
k.ekle(don(0, 0, [[0, z(-13)], [0, z(5)], [30, z(5)], [33, z(6.6)], [38, z(6.6)], [41, z(5.6)], [45, z(3.6)], [61.4, z(2.9)], [62.4, z(3.6)], [100.5, z(4)], [104, z(3)], [104, z(-13)]]), 0);
const IY = 9.1, HC = [[[82, 58], [90, 63], [95, 66], [103, 58], [110, 42], [116, 20], [114, 14], [104, 17], [98, 15], [96, 22], [90, 42]], [[101, 7], [110, 6], [116, 9], [119, -5], [118, -25], [113, -48], [107, -57], [95, -52], [99, -30], [101, -10]], [[92, -56], [97, -61], [105, -62], [104, -70], [95, -84], [82, -95], [72, -90], [80, -75]], [[45, -106], [55, -98], [63, -94], [68, -97], [74, -104], [72, -110], [60, -115], [46, -113]],
  [[-3, 117], [20, 114], [45, 106], [53, 101], [48, 94], [47, 88], [30, 94], [5, 98], [-4, 99], [-6, 108]], [[58, 97], [66, 96], [80, 84], [90, 73], [88, 69], [82, 62], [70, 73], [52, 87]], [[-75, 98], [-50, 109], [-30, 114], [-12, 117], [-9, 114], [-13, 105], [-10, 100], [-35, 96], [-60, 85], [-68, 83]],
  [[-122, 38], [-105, 68], [-90, 85], [-80, 92], [-77, 88], [-70, 80], [-78, 73], [-95, 55], [-108, 35]], [[-129, 31], [-126, 33], [-120, 27], [-113, 28], [-116, 10], [-118, -10], [-119, -28], [-133, -32], [-136, -10], [-135, 10]], [[-134, -36], [-128, -39], [-121, -35], [-116, -42], [-108, -62], [-95, -85], [-97, -95], [-112, -88], [-122, -70], [-131, -50]], [[-92, -104], [-80, -99], [-70, -106], [-68, -112], [-80, -116], [-94, -112]]];
for (const p of HC) k.cikar(cok(kay(p, IY), { z0: z(-3), zt: z(30), r: -.5, e: 1.8, t: -.06 }), 1);
k.ekle(cubuk([92, -92, z(1)], [112, -72, z(1)], 8.5, 2), 4);                                                        // sağ alttaki yatık silindir (yağ boşaltma geçidi)
for (const [x, y] of [[116, 20], [-118, -24]]) k.ekle(sil(x, y, 5.6, { z0: z(-4), zt: z(RT + .6), e: .8 }), 3), k.cikar(sil(x, y, 2.4, { z0: z(2), zt: z(30), e: .3, t: 0 }), .6);
// vida kulakları
export const VIDA = [[-166, -5], [-115, 115], [-71, 117], [3, 140], [100, 145], [112, 88], [139, 27], [126, -52], [94, -98]];
for (const [x, y] of VIDA) k.ekle(sil(x, y, 8.5, { z0: z(-13), zt: z(-4), e: .6, t: .03 }), 1.5);
k.ekle(cok([[-164, 8], [-152, 42], [-126, 112], [-118, 121], [-108, 118], [-93, 112], [-110, 72], [-127, 44], [-140, 9], [-143, -4], [-153, -9]], { z0: z(-13), zt: z(-2.2), r: -.8, e: .8, t: .03 }), .8);   // klemens kapağı: ayrı sac gibi yükselir
// iç yüz: rotorun döndüğü boşluk ve rulman yuvası
k.cikar(kalip({ d2: kes((x, y) => Math.hypot(x, y) - 132, -112), box: [-134, 134, -114, 134], z0: z(-40), zt: z(-9.5), e: 1, t: 0 }), 0);
k.cikar(sil(0, 0, 101, { z0: z(-40), zt: z(30), e: .3, t: 0 }), 0);   // ortadaki disk ve rulman yuvası mgu.js'te torna: daha yuvarlak
// { z0: z(-40), zt: z(-.5), e: .4, t: 0 }), 0); k.cikar(sil(0, 0, 27.5, { z0: z(-40), zt: z(30), e: .5, t: 0 }), .8);

const mo = arg.mo, dosya = ad => new URL(`../src/parts/veri/${ad}.js`, import.meta.url).pathname;
await yaz(g.yuzey(), { hedef: +(arg.hedef1 ?? 20000), hata: +(arg.hata ?? .14), dosya: dosya('mgu-govde'), ad: 'mgu-govde', mo, not: 'Kaynak: çizim 0194.', ek: { agiz: AGIZ, kulak: KULAK, delik: AGZ } });
await yaz(k.yuzey(), { hedef: +(arg.hedef2 ?? 14000), hata: +(arg.hata ?? .14), dosya: dosya('mgu-kapak'), ad: 'mgu-govde', mo, not: 'Kaynak: çizim 0194.', ek: { vida: VIDA } });
