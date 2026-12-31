// Ortak PBR malzeme kütüphanesi. M.h.* = gövde (kesit/röntgenden etkilenir), M.* = iç/hareketli parça.
// Her yüzey ailesi TEK bir RGBA doku kullanır: RG = yükseklik eğimi, B = pürüzlülük sapması, A = çukur kararması.
// Döküm/boya/plastik dokuları parçanın mm konumundan kutu izdüşümüyle örneklenir: UV'den bağımsız, her parçada gerçek ölçekte.
import * as THREE from 'three';
import { ALAN, ALAN_PARS, ALAN_UYGULA } from './hacim.js';

export const CLIP = new THREE.Plane(new THREE.Vector3(0, 0, -1), 1e6); // dünya uzayı (desimetre)

// Deterministik PRNG
const makeRng = seed => {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

// Dikişsiz (tileable) 2B değer gürültüsü -> ön hesaplanmış X/Y indisleriyle hızlı FBM
function tileValueNoise(w, h, cells, rng) {
  const grid = new Float32Array(cells * cells);
  for (let i = 0; i < grid.length; i++) grid[i] = rng();
  const x0a = new Int32Array(w);
  const x1a = new Int32Array(w);
  const wxa = new Float32Array(w);
  const invW = cells / w;
  for (let x = 0; x < w; x++) {
    const fx = x * invW;
    const xi = fx | 0;
    const t = fx - xi;
    x0a[x] = xi % cells;
    x1a[x] = (xi + 1) % cells;
    wxa[x] = t * t * t * (t * (t * 6 - 15) + 10);
  }
  const out = new Float32Array(w * h);
  const invH = cells / h;
  for (let y = 0; y < h; y++) {
    const fy = y * invH;
    const yi = fy | 0;
    const ty = fy - yi;
    const wy = ty * ty * ty * (ty * (ty * 6 - 15) + 10);
    const row0 = (yi % cells) * cells;
    const row1 = ((yi + 1) % cells) * cells;
    const off = y * w;
    for (let x = 0; x < w; x++) {
      const ix0 = x0a[x];
      const ix1 = x1a[x];
      const wx = wxa[x];
      const a = grid[row0 + ix0];
      const b = grid[row0 + ix1];
      const c = grid[row1 + ix0];
      const d = grid[row1 + ix1];
      const top = a + (b - a) * wx;
      const bot = c + (d - c) * wx;
      out[off + x] = top + (bot - top) * wy;
    }
  }
  return out;
}

// Silindir gömleği 45°/135° çapraz plato honlama deseni (Math.pow yerine hızlı çarpım)
function crossHatchField(w, h, seed) {
  const rng = makeRng(seed);
  const H = new Float32Array(w * h);
  const k = (Math.PI * 2 * 22);
  const invH = 1 / h;
  const invW = 1 / w;
  for (let y = 0; y < h; y++) {
    const v = y * invH;
    const off = y * w;
    for (let x = 0; x < w; x++) {
      const u = x * invW;
      const a = Math.sin((u + v) * k);
      const b = Math.sin((u - v) * k);
      const pa = a > 0 ? a : 0;
      const pb = b > 0 ? b : 0;
      const pa2 = pa * pa, pa4 = pa2 * pa2;
      const pb2 = pb * pb, pb4 = pb2 * pb2;
      const g = Math.max(pa4 * pa4 * pa4, pb4 * pb4 * pb4);
      const val = 0.72 - g * 0.52 + (rng() - 0.5) * 0.06;
      H[off + x] = val < 0 ? 0 : val > 1 ? 1 : val;
    }
  }
  return H;
}

// Periyodik kutu bulanıklığı (kayan toplam), iki geçiş = yumuşak çekirdek
function bulanik(A, w, h, r, T, O) {
  const k = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) { const o = y * w; let s = 0; for (let x = -r; x <= r; x++) s += A[o + ((x + w) % w)]; for (let x = 0; x < w; x++) { T[o + x] = s * k; s += A[o + ((x + r + 1) % w)] - A[o + ((x - r + w) % w)]; } }
  for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y <= r; y++) s += T[((y + h) % h) * w + x]; for (let y = 0; y < h; y++) { O[y * w + x] = s * k; s += T[((y + r + 1) % h) * w + x] - T[((y - r + h) % h) * w + x]; } }
  return O;
}
const sinir = v => v < 0 ? 0 : v > 255 ? 255 : v;
// H (mm yükseklik), B (0..1 pürüz sapması), A (0..1 çukur) -> paket doku. px = bir tekselin mm boyu; eğim ±0.5'e ölçeklenir.
function paketle(H, Bf, Af, w, h, px, aniso) {
  const d = new Uint8Array(w * h * 4), k = 127.5 / (2 * px * 0.5);
  for (let y = 0; y < h; y++) { const o = y * w, u = ((y - 1 + h) % h) * w, a = ((y + 1) % h) * w;
    for (let x = 0; x < w; x++) { const i = o + x, p = i * 4;
      d[p] = sinir(127.5 + (H[o + (x + 1) % w] - H[o + (x - 1 + w) % w]) * k + 0.5);
      d[p + 1] = sinir(127.5 + (H[a + x] - H[u + x]) * k + 0.5);
      d[p + 2] = sinir((Bf ? Bf[i] : 0.5) * 255 + 0.5); d[p + 3] = sinir((Af ? Af[i] : 1) * 255 + 0.5); } }
  const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true; return t;
}
const karis = (w, h, oct, seed) => { const r = makeRng(seed), O = new Float32Array(w * h); let s = 0; for (const [c, a] of oct) { const n = tileValueNoise(w, h, c, r); for (let i = 0; i < O.length; i++) O[i] += n[i] * a; s += a; } for (let i = 0; i < O.length; i++) O[i] /= s; return O; };
// geniş gürültüyü 0..1 aralığına yay
const yay = F => { let a = Infinity, b = -Infinity; for (const v of F) { if (v < a) a = v; if (v > b) b = v; } const k = 1 / (b - a || 1); for (let i = 0; i < F.length; i++) F[i] = (F[i] - a) * k; return F; };

// 1) Kum döküm: 0.3–1 mm tane, seyrek gaz gözeneği, geniş ton lekesi. Karo 56 mm.
function kumDokusu(aniso) {
  const w = 512, px = 56 / w, H = karis(w, w, [[56, .30], [112, .42], [224, .28]], 42), leke = yay(karis(w, w, [[5, .5], [11, .3], [23, .2]], 77)), A = new Float32Array(w * w), r = makeRng(9);
  for (let i = 0; i < H.length; i++) { const t = H[i]; A[i] = 0.80 + 0.20 * Math.min(1, Math.max(0, (t - .28) / .3)); H[i] = t * 0.34; }
  for (let q = 0; q < 210; q++) { const cx = r() * w, cy = r() * w, R = 1.3 + r() * r() * 4.2, d = .05 + .05 * r(); const n = Math.ceil(R + 1);
    for (let y = -n; y <= n; y++) for (let x = -n; x <= n; x++) { const u = Math.hypot(x, y) / R; if (u >= 1) continue; const i = ((cy + y + w | 0) % w) * w + ((cx + x + w | 0) % w), k = 1 - u * u; H[i] -= d * k; A[i] *= 1 - .45 * k; } }
  return paketle(H, leke, A, w, w, px, aniso);
}
// 2) Kırışık boya: fark-Gauss + tanh yinelemesiyle labirent sırtlar (gerçek kırışık boyanın deseni). Karo 26 mm, dalga ~0.9 mm.
function kirisikDokusu(aniso) {
  const w = 256, px = 26 / w, r = makeRng(154), n = w * w; let H = new Float32Array(n), a = new Float32Array(n), b = new Float32Array(n), T = new Float32Array(n), t2 = new Float32Array(n);
  for (let i = 0; i < n; i++) H[i] = r() - .5;
  for (let k = 0; k < 13; k++) { bulanik(H, w, w, 1, T, t2); bulanik(t2, w, w, 1, T, a); bulanik(H, w, w, 3, T, t2); bulanik(t2, w, w, 3, T, b); for (let i = 0; i < n; i++) H[i] = Math.tanh((a[i] - b[i]) * (k < 9 ? 9 : 4.2)); }
  bulanik(H, w, w, 1, T, a); const ince = tileValueNoise(w, w, 128, r), leke = yay(karis(w, w, [[4, .6], [9, .4]], 5)), A = new Float32Array(n), B = new Float32Array(n);
  for (let i = 0; i < n; i++) { const h = Math.max(0, Math.min(1, a[i] * .62 + .5)); A[i] = .42 + .58 * Math.min(1, h * 1.25); B[i] = .5 + (0.5 - h) * .55 + (leke[i] - .5) * .25; H[i] = h * .235 + ince[i] * .035; }
  return paketle(H, B, A, w, w, px, aniso);
}
// 3) İşlenmiş / çekilmiş metal: ince takım izi (yatay), seyrek kılcal çizik. Karo 50 mm.
function fircaDokusu(aniso) {
  const w = 512, px = 50 / w, r = makeRng(3141), H = new Float32Array(w * w), B = new Float32Array(w * w); const s1 = new Float32Array(w), s2 = new Float32Array(w); let q = 0;
  for (let y = 0; y < w; y++) { q = q * .55 + (r() - .5); s1[y] = q; s2[y] = r() - .5; } const g = tileValueNoise(w, w, 8, r), g2 = tileValueNoise(w, w, 16, r), leke = yay(karis(w, w, [[4, .5], [9, .3], [21, .2]], 31));
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const i = y * w + x, m = .45 + .55 * g[i]; H[i] = (s1[y] * .010 + s2[y] * .009 * g2[i]) * m; B[i] = .5 + s1[y] * .22 * m + (leke[i] - .5) * .55; }
  for (let k = 0; k < 90; k++) { let x = r() * w, y = r() * w; const an = r() * 6.283, L = 20 + r() * 130, d = .004 + .010 * r(); for (let t = 0; t < L; t++) { const i = ((y + Math.sin(an) * t + 4 * w | 0) % w) * w + ((x + Math.cos(an) * t + 4 * w | 0) % w); H[i] -= d; B[i] += .10; } }
  for (let i = 0; i < B.length; i++) B[i] = Math.max(0, Math.min(1, B[i]));
  return paketle(H, B, null, w, w, px, aniso);
}
// 4) 2x2 dimi karbon: her demet kendi yönünde silindirik eğim taşır, ışık döndükçe çözgü/atkı yer değiştirir. Karo = 8 demet.
function karbonDokusu(aniso) {
  const w = 512, C = 8, c = w / C, H = new Float32Array(w * w), B = new Float32Array(w * w), A = new Float32Array(w * w), r = makeRng(90154), px = 16 / w;
  const lif = Array.from({ length: c }, (_, i) => Math.sin(i / c * Math.PI * 2 * 9) * .5 + (r() - .5) * .8);
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const cx = x / c | 0, cy = y / c | 0, fx = x - cx * c, fy = y - cy * c, warp = ((cx + cy) & 3) < 2, i = y * w + x;
    const u = (warp ? fx : fy) / c, k = (warp ? cx + cy : cx + cy) & 3, v = ((warp ? fy : fx) / c + (warp ? (k + 1) % 2 : k % 2)) * .5; // demet eni / boyunca (iki göz)
    const en = Math.sin(u * Math.PI), boy = Math.sin(Math.min(1, Math.max(0, v)) * Math.PI), l = lif[(warp ? fx : fy) | 0];
    H[i] = Math.pow(en, .55) * .16 + boy * .20 + l * .004; const ara = Math.min(1, en * 3.2);
    A[i] = (warp ? .92 : .50) * (.45 + .55 * ara) * (.80 + .20 * boy) + l * .05; B[i] = warp ? .40 + l * .10 : .62 + l * .10; }
  return paketle(H, B, A, w, w, px, aniso);
}
// 5) Isı kalkanı: şaşırtmalı kubbe kabartma. Karo = 4x4 kubbe (UV ile, birim = 24 mm).
function kabartmaDokusu(aniso) {
  const w = 256, n = 4, c = w / n, H = new Float32Array(w * w), A = new Float32Array(w * w), px = 24 / w, leke = yay(karis(w, w, [[3, .6], [7, .4]], 12));
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { let e = 9; const gy = y / c; for (let oy = -1; oy <= 1; oy++) { const ry = Math.floor(gy) + oy, sh = ((ry % 2) + 2) % 2 * .5, dy = gy - ry - .5, gx = x / c - sh, rx = Math.floor(gx); for (let ox = -1; ox <= 1; ox++) e = Math.min(e, Math.hypot(gx - rx - ox - .5, dy)); }
    const i = y * w + x, t = Math.max(0, 1 - (e / .47) ** 2), d = t * t * (3 - 2 * t); H[i] = d * .62; A[i] = .74 + .26 * Math.min(1, d * 2.2 + .15); }
  return paketle(H, leke, A, w, w, px, aniso);
}
// 6) Silindir gömleği honlaması (UV ile)
function honDokusu(aniso) { const w = 256, H = crossHatchField(w, w, 8808), B = new Float32Array(w * w); for (let i = 0; i < H.length; i++) { B[i] = .5 + (.7 - H[i]) * .5; H[i] *= .035; } return paketle(H, B, null, w, w, 20 / w, aniso); }

// 7) TIG kaynak pulları: hilal biçimli üst üste boğumlar (u = pul)
function kaynakDokusu(aniso) { const w = 64, H = new Float32Array(w * w), A = new Float32Array(w * w), B = new Float32Array(w * w); for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const v = y / w * 2 - 1, f = (x / w + .28 * v * v) % 1, i = y * w + x; H[i] = Math.pow(1 - f, .7) * .55; A[i] = .62 + .38 * Math.min(1, (1 - f) * 2.2) * Math.min(1, f * 9 + .3); B[i] = .5; } return paketle(H, B, A, w, w, 2.2 / w, aniso); }
// Kıvrımlı kablo kılıfı (u = halka başına)
function olukDokusu(aniso) { const w = 32, H = new Float32Array(w * w), A = new Float32Array(w * w); for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const q = .5 - .5 * Math.cos((x + .5) / w * Math.PI * 2), i = y * w + x; H[i] = Math.pow(q, .6) * .75; A[i] = .35 + .65 * Math.min(1, q * 1.6); } return paketle(H, null, A, w, w, 3 / w, aniso); }
// Intercooler peteği: yassı boru sıraları arasında zikzak kanatçık. Karo 52 mm, 4 sıra, 16 dalga.
function petekDokusu(aniso) {
  const w = 512, px = 52 / w, H = new Float32Array(w * w), A = new Float32Array(w * w), B = new Float32Array(w * w), sira = w / 4, dal = w / 16;
  for (let y = 0; y < w; y++) { const sy = y % sira, tup = sira * .20, f = (sy - tup) / (sira - tup); for (let x = 0; x < w; x++) { const i = y * w + x; B[i] = .5;
    if (sy < tup) { const q = Math.sin((sy + .5) / tup * Math.PI); H[i] = .6 + q * .5; A[i] = .72 + .28 * q; }
    else { const zz = Math.abs(((x / dal + 8) % 1) * 2 - 1), e = Math.abs(zz - f) * dal * .5, e2 = Math.min(e, 99), cen = Math.min(1, Math.max(0, 1.5 - e2 / 1.9)), kivrim = Math.exp(-(e2 * e2) / 60) * .5, lo = ((sy / 5 | 0) & 1) * .12; H[i] = cen * .5; A[i] = Math.max(.12 + kivrim * .42 + lo * kivrim, cen); B[i] = .5 + cen * .2; } } }
  return paketle(H, B, A, w, w, px, aniso);
}
// 7b) Delikli sac: şaşırtmalı yuvarlak delikler, adım 6,5 mm, delik 3 mm (karo 26 mm; ölçü çizim 0019'dan gözle, tahmin)
function delikDokusu(aniso) {
  const w = 256, px = 26 / w, H = new Float32Array(w * w), A = new Float32Array(w * w), B = new Float32Array(w * w), a = w / 4, sy = w / 8 * 1.0;
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const s = Math.floor(y / sy), cy = (s + .5) * sy, cx = (Math.round((x - (s & 1) * a / 2) / a) * a) + (s & 1) * a / 2, r = Math.hypot(x - cx, (y - cy)) * px, k = Math.min(1, Math.max(0, (r - 1.15) / .28)), i = y * w + x; H[i] = k * .35; A[i] = .04 + .96 * k; B[i] = .5; }
  return paketle(H, B, A, w, w, px, aniso);
}
// 8) Döküm kabartma yazı atlası (512x512, 0.21 mm/px): kum tanesi üstüne kabarık harf. Kalıp tarihi saati dahil.
export const YAZI = { ad: [0, 0, 512, 104], hacim: [0, 104, 512, 66], parca: [0, 170, 512, 66], alasim: [0, 236, 330, 60], sira: [0, 296, 330, 56], saat: [336, 240, 168, 168], inc: [0, 352, 330, 56], no: [0, 408, 330, 56], ok: [336, 412, 168, 96], kisa: [0, 464, 330, 48] };
function yaziDokusu(aniso) {
  const w = 512, c = document.createElement('canvas'); c.width = c.height = w; const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#000'; g.fillRect(0, 0, w, w); g.fillStyle = g.strokeStyle = '#fff'; g.textBaseline = 'middle'; g.textAlign = 'center';
  const yaz = (t, [x, y, bw, bh], px, ag = 700) => { g.font = `${ag} ${px}px "Arial Narrow", "Helvetica Neue", Arial, sans-serif`; g.fillText(t, x + bw / 2, y + bh / 2 + px * .04, bw - 24); };
  yaz('F154 FA', YAZI.ad, 92, 800); yaz('90° V8   3990 cm³', YAZI.hacim, 50); yaz('670 031 456 / B', YAZI.parca, 50); yaz('G-AlSi7Mg T6', YAZI.alasim, 42); yaz('1-5-3-7-4-8-2-6', YAZI.sira, 40); yaz('INCONEL 625', YAZI.inc, 42); yaz('N° 0154 - 07', YAZI.no, 42); yaz('SX    DX', YAZI.kisa, 38);
  { const [x, y, b] = YAZI.saat, cx = x + b / 2, cy = y + b / 2; g.lineWidth = 7; g.beginPath(); g.arc(cx, cy, 72, 0, 7); g.stroke(); g.lineWidth = 4; g.beginPath(); g.arc(cx, cy, 30, 0, 7); g.stroke(); g.font = '700 22px Arial, sans-serif'; for (let i = 1; i <= 12; i++) { const a = i / 12 * Math.PI * 2 - Math.PI / 2; g.fillText(i, cx + Math.cos(a) * 51, cy + Math.sin(a) * 51); } g.beginPath(); g.moveTo(cx - 5, cy + 18); g.lineTo(cx + 5, cy + 18); g.lineTo(cx + 5, cy - 8); g.lineTo(cx + 13, cy - 8); g.lineTo(cx, cy - 24); g.lineTo(cx - 13, cy - 8); g.lineTo(cx - 5, cy - 8); g.fill(); }
  { const [x, y, bw, bh] = YAZI.ok, cy = y + bh / 2; g.beginPath(); g.moveTo(x + 14, cy - 12); g.lineTo(x + bw - 56, cy - 12); g.lineTo(x + bw - 56, cy - 34); g.lineTo(x + bw - 10, cy); g.lineTo(x + bw - 56, cy + 34); g.lineTo(x + bw - 56, cy + 12); g.lineTo(x + 14, cy + 12); g.fill(); }
  const d = g.getImageData(0, 0, w, w).data, H = new Float32Array(w * w), T = new Float32Array(w * w), O = new Float32Array(w * w), A = new Float32Array(w * w), n = karis(w, w, [[90, .4], [190, .6]], 421);
  for (let i = 0; i < H.length; i++) H[i] = d[i * 4] / 255; bulanik(H, w, w, 1, T, O); bulanik(O, w, w, 1, T, H); bulanik(H, w, w, 4, T, O);
  for (let i = 0; i < H.length; i++) { A[i] = Math.max(.35, Math.min(1, 1 - Math.max(0, O[i] - H[i]) * 1.1)); H[i] = H[i] * .62 + n[i] * .30; } return paketle(H, null, A, w, w, .21, aniso);
}
// 9) Etiket atlası (1024x512): plaka, barkod, yüksek voltaj uyarısı, sıkma torku notu
export const ETIKET = { W: 1024, H: 512, plaka: [0, 0, 640, 104], barkod: [0, 112, 300, 150], hv: [310, 112, 200, 150], kare: [520, 112, 150, 150], yakit: [680, 0, 340, 104], sicak: [680, 112, 340, 150], seri: [0, 270, 460, 90], boya: [470, 270, 60, 60], boyaY: [540, 270, 60, 60], konektor: [610, 270, 200, 60], siyah: [820, 270, 60, 60] };
function etiketDokusu(aniso) {
  const E = ETIKET, c = document.createElement('canvas'); c.width = E.W; c.height = E.H; const g = c.getContext('2d'), r = makeRng(2019); g.fillStyle = '#15171a'; g.fillRect(0, 0, E.W, E.H); g.textBaseline = 'middle';
  const kut = ([x, y, w, h], f, s, lw = 4) => { g.fillStyle = f; g.fillRect(x, y, w, h); if (s) { g.strokeStyle = s; g.lineWidth = lw; g.strokeRect(x + 7, y + 7, w - 14, h - 14); } }, yaz = (t, x, y, px, f, ag = 700, al = 'left', mw) => { g.font = `${ag} ${px}px "Helvetica Neue", Arial, sans-serif`; g.fillStyle = f; g.textAlign = al; g.fillText(t, x, y, mw); };
  kut(E.plaka, '#121315', '#c9ccd1', 3); yaz('SF90 STRADALE', 30, 40, 40, '#eef0f2', 700, 'left', 400); yaz('F154 FA', 612, 40, 40, '#f5c400', 700, 'right'); yaz('90° V8  ·  3990 cm³  ·  780 cv  ·  800 Nm', 30, 78, 22, '#b9bdc3', 500, 'left', 580);
  { const [x, y, w, h] = E.barkod; kut(E.barkod, '#f2f1ec'); let q = x + 16; while (q < x + w - 18) { const a = 2 + (r() * 3 | 0) * 2, b = 2 + (r() * 3 | 0) * 2; g.fillStyle = '#111'; g.fillRect(q, y + 14, a, 74); q += a + b; } yaz('F154FA  0007  2019', x + 16, y + 106, 20, '#111', 600); yaz('MARANELLO  ·  MODENA', x + 16, y + 132, 15, '#333', 500); }
  { const [x, y, w, h] = E.hv; kut(E.hv, '#f6b800', '#111', 5); const cx = x + 62, cy = y + 74; g.fillStyle = '#111'; g.beginPath(); g.moveTo(cx, cy - 48); g.lineTo(cx + 50, cy + 40); g.lineTo(cx - 50, cy + 40); g.fill(); g.fillStyle = '#f6b800'; g.beginPath(); g.moveTo(cx + 7, cy - 24); g.lineTo(cx - 14, cy + 9); g.lineTo(cx - 1, cy + 9); g.lineTo(cx - 8, cy + 33); g.lineTo(cx + 15, cy - 2); g.lineTo(cx + 2, cy - 2); g.fill(); yaz('HIGH', x + 118, y + 50, 25, '#111', 800); yaz('VOLTAGE', x + 118, y + 76, 17, '#111', 800); yaz('400 V DC', x + 118, y + 104, 16, '#111', 700); }
  { const [x, y, w] = E.kare; kut(E.kare, '#f2f1ec'); g.fillStyle = '#111'; const n = 18, k = (w - 24) / n; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i === 0 || j === n - 1 || (j === 0 ? i % 2 : i === n - 1 ? j % 2 : r() > .5)) g.fillRect(x + 12 + i * k, y + 12 + j * k, k + .5, k + .5); }
  kut(E.yakit, '#f2f1ec', '#c4121a', 5); yaz('350 bar', E.yakit[0] + 26, 40, 40, '#c4121a', 800); yaz('GDI  ·  DO NOT LOOSEN', E.yakit[0] + 26, 78, 21, '#222', 700, 'left', 290);
  kut(E.sicak, '#c4121a', '#fff', 4); yaz('HOT  /  CALDO', E.sicak[0] + 26, 160, 40, '#fff', 800, 'left', 290); yaz('T > 900 °C', E.sicak[0] + 26, 216, 32, '#fff', 600);
  kut(E.seri, '#c9cbce', '#4a4d52', 3); yaz('TWIN SCROLL', 24, 298, 28, '#1a1c1f', 800); yaz('P/N 670003942   S/N 07-1154', 24, 334, 20, '#1a1c1f', 600, 'left', 420);
  kut(E.boya, '#f2d21c'); kut(E.boyaY, '#2fae57'); kut(E.siyah, '#0c0d0e'); kut(E.konektor, '#23262a'); yaz('C-107  12V', E.konektor[0] + 14, 300, 26, '#d9dce0', 600);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; return t;
}

// Isı görmüş Inconel: port ağzında saman-mor-mavi oksit, boru boyunca şampanya-bronz, kaynak çevresinde ince halkalar (u = akış boyunca)
export const KAYNAK_U = [0.17, 0.36, 0.60, 0.83];
function inconelTonu(aniso) {
  const w = 1024, h = 64, d = new Uint8Array(w * h * 4), r = makeRng(15488), n1 = karis(w, h, [[8, .5], [16, .3], [64, .2]], 66), n2 = karis(w, h, [[4, .6], [32, .4]], 67);
  // oksit kalınlığı -> renk (sRGB): çıplak nikel, saman, altın, bakır-mor, menekşe, kobalt, açık çelik mavisi
  const R = [[178, 175, 170], [184, 174, 154], [188, 162, 122], [158, 116, 98], [114, 90, 116], [88, 100, 136], [124, 138, 156]];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, u = x / w; let q = 1.55 * Math.exp(-u * 11) + .55 + .30 * Math.sin(u * 5.2 + .6);
    for (const k of KAYNAK_U) { const e = Math.abs(u - k + (n2[i] - .5) * .012) / .022; q += 2.9 * Math.exp(-e * e * .9); }
    q += (n1[i] - .5) * 1.25; q = Math.max(0, Math.min(R.length - 1.001, q)); const j = q | 0, f = q - j, p = i * 4, s = .93 + .14 * n2[i];
    for (let c = 0; c < 3; c++) d[p + c] = sinir((R[j][c] + (R[j + 1][c] - R[j][c]) * f) * s); d[p + 3] = 255; }
  const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat); t.wrapS = THREE.ClampToEdgeWrapping; t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true; return t;
}

export function createMaterials(maxAniso = 8) {
  const an = Math.max(1, Math.min(8, maxAniso || 8));
  const D = { kum: kumDokusu(an), kirisik: kirisikDokusu(an), firca: fircaDokusu(an), karbon: karbonDokusu(an), kabartma: kabartmaDokusu(an), hon: honDokusu(an), kaynak: kaynakDokusu(an), yazi: yaziDokusu(an), petek: petekDokusu(an), delik: delikDokusu(an), oluk: olukDokusu(an) };
  const inconelMap = inconelTonu(an);
  // Detay tarifi: [doku, karo mm (kutu) | 'uv' tekrar, normal gücü, pürüz genliği, çukur gücü, geniş ton lekesi, geniş pürüz lekesi]
  const KUM = [D.kum, 46, .34, .08, .62, .10, .08], KUM_INCE = [D.kum, 30, .24, .07, .5, .07, .08], FIRCA = [D.firca, 50, .85, .16, 0, .05, .10], POLI = [D.kum, 21, .34, .10, .25, .05, .10], KIR = [D.kirisik, 24, .95, .36, 1, .10, .08];

  // Yalnızca clearcoat gerektirenler MeshPhysicalMaterial; diğerleri Standard (ucuz)
  const P = (color, metalness, roughness, detay = null, x = {}) => {
    const { uv, ...o } = x, m = o.clearcoat !== undefined ? new THREE.MeshPhysicalMaterial({ color, metalness, roughness, ...o }) : new THREE.MeshStandardMaterial({ color, metalness, roughness, ...o });
    m.userData.detay = detay; m.userData.detayUV = uv || null; return m;
  };

  // ---------- İç ve hareketli parçalar ----------
  const M = {
    steel: P('#c3c6ca', 1, 0.27, FIRCA),
    steelDark: P('#74787e', 1, 0.38, FIRCA),
    polished: P('#e6e8ec', 1, 0.10),
    brushed: P('#c9ccd0', 1, 0.33, [D.firca, 50, 1.5, .22, 0, .05, .10]),
    crank: P('#8d9196', 1, 0.42, KUM_INCE),
    journal: P('#eceef1', 1, 0.09),
    rod: P('#a9a7a3', 1, 0.36, KUM_INCE),
    piston: P('#d6d8dc', 1, 0.30, FIRCA),
    pistonCrown: P('#8b867f', 0.92, 0.48, KUM_INCE),
    graphite: P('#26282b', 0.25, 0.56, POLI),
    ring: P('#52575f', 1, 0.24),
    alu: P('#b9bcbf', 1, 0.50, KUM),
    aluMach: P('#dcdfe3', 1, 0.26, FIRCA),
    bronze: P('#c48e47', 1, 0.30, FIRCA),
    brass: P('#cfa94f', 1, 0.28, FIRCA),
    copper: P('#cc7043', 1, 0.28, FIRCA),
    titanium: P('#a39d95', 1, 0.33, FIRCA),
    valveI: P('#c9ced4', 1, 0.20),
    valveE: P('#8f7f72', 1, 0.29),
    spring: P('#485b7e', 0.92, 0.30),
    chain: P('#7e776b', 1, 0.34, KUM_INCE),
    black: P('#17191b', 0.0, 0.46, POLI),
    rubber: P('#141517', 0.0, 0.74, POLI),
    plastic: P('#1c1e20', 0.0, 0.52, POLI),
    orange: P('#f4660c', 0.0, 0.38, POLI),
    ceramic: P('#f2efe8', 0.0, 0.22),
    bolt: P('#c2c3c4', 1, 0.27),
    boltBlack: P('#2b2d30', 0.75, 0.40),
    cinko: P('#b9ad86', 1, 0.33),
    gold: P('#e0ba56', 1, 0.24),
    magnet: P('#3a3f47', 1, 0.34, FIRCA),
  };

  // ---------- Gövde malzemeleri (kesit / röntgen destekli) ----------
  const H = {
    alu: P('#b4b7ba', 1, 0.53, KUM),
    aluDark: P('#85888c', 1, 0.52, KUM),
    aluMach: P('#dcdfe3', 1, 0.27, FIRCA),
    boru: P('#d3d6da', 1, 0.25, [D.firca, 'uv', .30, .10, 0, .04, .12], { uv: [2, 3] }),
    iron: P('#6b625a', 1, 0.60, [D.kum, 44, .60, .14, .8, .20, .14]),
    liner: P('#b4b7bb', 1, 0.24, [D.hon, 'uv', 1, .12, 0, 0, 0], { uv: [4.5, 4.5] }),
    red: P('#a50b11', 0.0, 0.42, KIR),
    blackCrackle: P('#212326', 0.0, 0.50, KIR),
    carbon: P('#34363a', 0.30, 0.42, [D.karbon, 'uv', .75, .30, 1, 0, 0], { uv: [6.25, 6.25], clearcoat: 1.0, clearcoatRoughness: 0.05 }),
    carbonMatt: P('#303236', 0.30, 0.48, [D.karbon, 'uv', .75, .30, 1, 0, 0], { uv: [6.25, 6.25], clearcoat: .35, clearcoatRoughness: 0.28 }),
    shield: P('#cfcdc7', 1, 0.33, [D.kabartma, 'uv', .85, .10, .9, .10, .16], { uv: [4.17, 4.17] }),
    inconel: P('#ffffff', 1, 0.27, [D.firca, 'uv', .20, .10, 0, .05, .14], { uv: [6, 2], map: inconelMap }),
    inconelPlain: P('#b3a48c', 1, 0.30, FIRCA),
    black: P('#191b1d', 0.0, 0.46, POLI),
    rubber: P('#141517', 0.0, 0.72, POLI),
    plastic: P('#1e2023', 0.0, 0.52, POLI),
  };

  Object.assign(H, {
    kaynak: P('#a8937a', 1, 0.34, [D.kaynak, 'uv', 1, .05, 1, 0, 0]),          // TIG dikişi
    celik: P('#a9abae', 1, 0.33, FIRCA),                                      // çinko kaplı çelik (cıvata, braket)
    tapa: P('#b3161c', 0.0, 0.34, POLI),                                      // nakliye tapası (açık hortum ağzı)
    oluklu: P('#1d1f22', 0.0, 0.48, [D.oluk, 'uv', 1, 0, 1, 0, 0]),           // kıvrımlı kablo kılıfı
    kaynakAlu: P('#c2c5c8', 1, 0.36, [D.kaynak, 'uv', 1, .05, .8, 0, 0]),
    saten: P('#b4b7bb', 1, 0.45, KUM_INCE),                                    // eloksallı saten alüminyum (yağ dolum kapağı, fotoğraf)
    delikli: P('#2b2d30', 0.0, 0.40, [D.delik, 'uv', .8, .05, 1, 0, .06], { uv: [100 / 26, 100 / 26] }),
    petek: P('#c4c7cb', 1, 0.46, [D.petek, 'uv', .9, .1, 1, 0, .06], { uv: [100 / 52, 100 / 52] }),
    toz: P('#1b1d21', 0.0, 0.40, [D.kum, 16, .22, .08, .2, .05, .08]),         // elektrostatik toz boya (sehpa)
    yazi: P('#b4b7ba', 1, 0.53, [D.yazi, 'uv', .95, 0, .8, 0, 0], { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }),
    etiket: P('#ffffff', 0.0, 0.42, null, { map: etiketDokusu(an), polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }),
  });

  // Canlı termal kızarma & kesit düzlemi uniform'ları
  const uHeat = { value: 0 };
  const uHeatPulse = { value: 0 };
  const uClipPlane = { value: new THREE.Vector4(CLIP.normal.x, CLIP.normal.y, CLIP.normal.z, CLIP.constant) };

  // Vokselde kullanılan ortalama renk (dokulu malzemede renk çarpanı beyazdır)
  H.inconel.userData.ort = new THREE.Color('#ab9672'); H.petek.userData.ort = new THREE.Color('#3c3f43'); H.etiket.userData.ort = new THREE.Color('#888888'); H.carbon.userData.ort = new THREE.Color('#101113'); H.carbonMatt.userData.ort = new THREE.Color('#111214');

  const yama = (m, k, govde) => {
    const hasHeat = govde && (k === 'inconel' || k === 'iron' || k === 'kaynak'), dt = m.userData.detay, tip = !dt ? 0 : dt[1] === 'uv' ? 2 : 1;
    if (govde) { m.userData.housing = true; m.userData.cut = { value: 0 }; }
    m.customProgramCacheKey = () => `sf90-v3-${govde ? 'g' : 'i'}${tip}${hasHeat ? k : ''}`;
    const uD = dt && { value: new THREE.Vector4(tip === 1 ? 1 / dt[1] : 1, dt[2], dt[3], dt[4]) }, uM = dt && { value: new THREE.Vector4(dt[5], dt[6], m.userData.detayUV?.[0] || 1, m.userData.detayUV?.[1] || 1) };
    m.userData.uDetay = uD; m.userData.uGenis = uM;

    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, ALAN); s.uniforms.uClipPlane = uClipPlane;
      if (govde) s.uniforms.uCut = m.userData.cut;
      if (dt) { s.uniforms.tDetay = { value: dt[0] }; s.uniforms.uDetay = uD; s.uniforms.uGenis = uM; }
      if (hasHeat) { s.uniforms.uHeat = uHeat; s.uniforms.uHeatPulse = uHeatPulse; }

      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>
varying vec3 vObjPos;
varying vec3 vWorldPosCut;
${tip === 1 ? 'varying vec3 vObjNor;' : ''}${tip === 2 ? 'varying vec2 vSfUv;' : ''}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
vObjPos = position;${tip === 1 ? ' vObjNor = normal;' : ''}${tip === 2 ? ' vSfUv = uv;' : ''}`)
        .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
vec4 sf90Wp = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  sf90Wp = instanceMatrix * sf90Wp;
#endif
vWorldPosCut = (modelMatrix * sf90Wp).xyz;`);

      let frag = s.fragmentShader.replace('#include <common>', `#include <common>
${govde ? 'uniform float uCut;' : ''}
uniform vec4 uClipPlane;
${hasHeat ? 'uniform float uHeat;\nuniform float uHeatPulse;' : ''}
varying vec3 vObjPos;
varying vec3 vWorldPosCut;
${dt ? 'uniform sampler2D tDetay;\nuniform vec4 uDetay, uGenis;' : ''}
${tip === 1 ? 'varying vec3 vObjNor;\nuniform mat3 normalMatrix;' : ''}${tip === 2 ? 'varying vec2 vSfUv;' : ''}
${ALAN_PARS}`);

      // --- yüzey detayı: tek dokudan renk çukuru + pürüzlülük + eğim ---
      if (tip) {
        frag = frag.replace('#include <map_fragment>', `#include <map_fragment>
${tip === 1 ? `vec3 sfA = abs(vObjNor), sfU = vec3(1.0, 0.0, 0.0), sfV = vec3(0.0, 1.0, 0.0);
if (sfA.x >= sfA.y && sfA.x >= sfA.z) sfU = vec3(0.0, 0.0, 1.0); else if (sfA.y >= sfA.z) sfV = vec3(0.0, 0.0, 1.0);
vec3 sfPx = dFdx(vObjPos) * uDetay.x, sfPy = dFdy(vObjPos) * uDetay.x;
vec2 sfP = vec2(dot(vObjPos, sfU), dot(vObjPos, sfV)) * uDetay.x, sfGx = vec2(dot(sfPx, sfU), dot(sfPx, sfV)), sfGy = vec2(dot(sfPy, sfU), dot(sfPy, sfV));` : `vec2 sfP = vSfUv * uGenis.zw, sfGx = dFdx(sfP), sfGy = dFdy(sfP);`}
vec4 sfD = textureGrad(tDetay, sfP, sfGx, sfGy);
float sfL = textureGrad(tDetay, sfP * 0.173 + 0.31, sfGx * 0.173, sfGy * 0.173).b - 0.5;
diffuseColor.rgb *= mix(1.0, sfD.a, uDetay.w) * (1.0 + sfL * uGenis.x * 2.0);`)
          .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = clamp(roughnessFactor + (sfD.b - 0.5) * uDetay.z + sfL * uGenis.y, 0.04, 1.0);`)
          .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{ vec2 sfE = (sfD.rg - 0.5) * uDetay.y;
${tip === 1 ? `#ifndef USE_INSTANCING
  normal = normalize(normalMatrix * (normalize(vObjNor) - sfU * sfE.x - sfV * sfE.y));
  #ifdef DOUBLE_SIDED
  normal *= faceDirection;
  #endif
#endif` : `vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition), q1p = cross(q1, normal), q0p = cross(normal, q0);
  vec3 tU = q1p * sfGx.x + q0p * sfGy.x, tV = q1p * sfGx.y + q0p * sfGy.y; float dm = max(dot(tU, tU), dot(tV, tV)), sc = dm == 0.0 ? 0.0 : faceDirection * inversesqrt(dm);
  normal = normalize(normal - tU * (sfE.x * sc) - tV * (sfE.y * sc));`}
}`);
      }
      frag = frag.replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>\n${ALAN_UYGULA}`);
      if (!govde) { s.fragmentShader = frag; return; }

      // Canlı kara cisim (blackbody) kızıl-kor Inconel / türbin salyangozu termal ışıması
      if (k === 'inconel' || k === 'kaynak') {
        frag = frag.replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
if (uHeat > 0.01) {
  float portCool = smoothstep(238.0, 294.0, abs(vObjPos.x));
  float maniMask = smoothstep(262.0, 212.0, vObjPos.z) * portCool;
  float collHot = smoothstep(265.0, 52.0, length(vObjPos - vec3(sign(vObjPos.x) * 355.0, 122.0, 180.0)));
  float mottle = 0.88 + 0.12 * sin(vObjPos.x * 0.055 + vObjPos.y * 0.04) * cos(vObjPos.z * 0.048);
  vec3 vn = normalize(vNormal + vec3(0.0, 0.0, 1e-5));
  vec3 vv = normalize(vViewPosition + vec3(0.0, 0.0, 1e-5));
  float coreFacing = 0.18 + 0.82 * pow(max(abs(dot(vn, vv)), 0.001), 1.38);
  float shimmer = 1.0 + uHeatPulse * 0.045;
  float t = clamp(uHeat * shimmer * maniMask * (0.38 + 0.76 * collHot) * coreFacing * mottle, 0.0, 1.0);
  diffuseColor.rgb *= mix(1.0, 0.20, smoothstep(0.10, 0.76, t));
  roughnessFactor = mix(roughnessFactor, 0.64, smoothstep(0.12, 0.82, t) * 0.80);
  vec3 cherry = vec3(0.34, 0.006, 0.0);
  vec3 crimsonOrange = vec3(0.80, 0.040, 0.0);
  vec3 molten = vec3(1.18, 0.170, 0.004);
  vec3 coreHot = vec3(1.55, 0.560, 0.060);
  vec3 heatCol = mix(cherry, crimsonOrange, smoothstep(0.16, 0.48, t));
  heatCol = mix(heatCol, molten, smoothstep(0.46, 0.76, t));
  heatCol = mix(heatCol, coreHot, smoothstep(0.76, 1.0, t));
  totalEmissiveRadiance += heatCol * pow(max(t, 0.001), 1.50);
}`
        );
      } else if (k === 'iron') {
        frag = frag.replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
if (uHeat > 0.02) {
  float turbMask = smoothstep(255.0, 300.0, abs(vObjPos.x)) * smoothstep(115.0, 155.0, vObjPos.z) * smoothstep(250.0, 215.0, vObjPos.z) * smoothstep(140.0, 80.0, vObjPos.y);
  vec3 vn = normalize(vNormal + vec3(0.0, 0.0, 1e-5));
  vec3 vv = normalize(vViewPosition + vec3(0.0, 0.0, 1e-5));
  float cf = 0.25 + 0.75 * pow(max(abs(dot(vn, vv)), 0.001), 1.25);
  float shimmer = 1.0 + uHeatPulse * 0.04;
  float t = clamp(uHeat * shimmer * turbMask * 0.88 * cf, 0.0, 1.0);
  diffuseColor.rgb *= mix(1.0, 0.25, smoothstep(0.12, 0.80, t));
  roughnessFactor = mix(roughnessFactor, 0.70, smoothstep(0.15, 0.85, t) * 0.65);
  vec3 cIron = mix(vec3(0.34, 0.003, 0.0), vec3(1.05, 0.10, 0.002), smoothstep(0.24, 0.96, t));
  totalEmissiveRadiance += cIron * pow(max(t, 0.001), 1.60);
}`
        );
      }

      // Müze kesit yüzeyi: yönlü ışıklandırmalı + anti-aliased 45° teknik tarama + işlenmiş kesit kenar vurgusu
      frag = frag.replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
// kesit yüzü düz boyanır: PBR hesabına hiç girmeden çık
if (uCut > 0.5 && !gl_FrontFacing) {
  vec2 hp = vWorldPosCut.xy * 26.0 + vWorldPosCut.z * 11.0;
  float wave = sin((hp.x + hp.y) * 3.14159265);
  float fw = max(0.08, fwidth(wave));
  float hatch = 1.0 - smoothstep(-fw, fw, wave - 0.66) * 0.24;
  float orient = 0.84 + 0.16 * clamp(dot(normalize(vNormal + vec3(0.0, 0.0, 1e-5)), normalize(vec3(0.5, 0.8, 0.3))), -1.0, 1.0);
  vec3 baseCut = uCut > 1.5 ? vec3(0.045, 0.048, 0.055) : vec3(0.36, 0.014, 0.022);
  float clipDist = abs(dot(vWorldPosCut, uClipPlane.xyz) + uClipPlane.w);
  float rimEdge = smoothstep(0.055, 0.0, clipDist);
  baseCut = mix(baseCut, baseCut * 1.45 + vec3(0.08, 0.06, 0.05), rimEdge * 0.75);
  gl_FragColor = vec4(baseCut * hatch * orient, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  return;
}`
      );
      s.fragmentShader = frag;
    };
  };
  for (const [k, m] of Object.entries(H)) { m.name = 'h.' + k; yama(m, k, true); }
  for (const [k, m] of Object.entries(M)) yama(m, k, false);

  M.h = H;
  const HARD = ['bolt', 'boltBlack', 'rubber'].map(k => M[k]);

  M.setMode = (mode, cutTone = 1) => {
    for (const m of HARD) {
      m.clippingPlanes = mode === 'kesit' ? [CLIP] : null;
      m.needsUpdate = true;
    }
    for (const m of Object.values(H)) {
      const cut = mode === 'kesit';
      const xr = mode === 'rontgen';
      m.clippingPlanes = cut ? [CLIP] : null;
      m.clipShadows = cut;
      m.side = cut ? THREE.DoubleSide : THREE.FrontSide;
      m.userData.cut.value = cut ? (m === H.toz ? 2 : cutTone) : 0; // sehpa kesiti kırmızı değil koyu
      m.transparent = xr;
      m.opacity = xr ? 0.10 : 1.0;
      m.depthWrite = !xr;
      m.needsUpdate = true;
    }
  };

  M.setThermal = (h, pulse = 0) => {
    uHeat.value = Math.max(0, Math.min(1.2, h || 0));
    uHeatPulse.value = pulse || 0;
  };

  M.syncClip = () => {
    uClipPlane.value.set(CLIP.normal.x, CLIP.normal.y, CLIP.normal.z, CLIP.constant);
  };

  for (const [k, m] of Object.entries(M)) if (m && m.isMaterial) m.name = k;
  return M;
}
