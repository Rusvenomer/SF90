// Ortak PBR malzeme kütüphanesi. M.h.* = gövde (kesit/röntgenden etkilenir), M.* = iç/hareketli parça.
// Hızlı typed-array prosedürel heightfield -> tangent-space normal, roughness ve cavity-albedo üretimi.
import * as THREE from 'three';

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

function fbmField(w, h, octaves, seed) {
  const rng = makeRng(seed);
  const out = new Float32Array(w * h);
  let sumW = 0;
  for (const [cells, amp] of octaves) {
    const n = tileValueNoise(w, h, cells, rng);
    for (let i = 0; i < out.length; i++) out[i] += n[i] * amp;
    sumW += amp;
  }
  const inv = 1 / (sumW || 1);
  for (let i = 0; i < out.length; i++) out[i] *= inv;
  return out;
}

function makeDataTex(data, w, h, srgb, rx, ry, maxAniso) {
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = maxAniso;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// Periyodik (dikişsiz) Sobel yükseklik -> tangent-space normal DataTexture
function heightToNormalTex(H, w, h, strength, rx, ry, maxAniso) {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const ym = ((y - 1 + h) % h) * w;
    const yc = y * w;
    const yp = ((y + 1) % h) * w;
    for (let x = 0; x < w; x++) {
      const xm = (x - 1 + w) % w;
      const xp = (x + 1) % w;
      const tl = H[ym + xm], t = H[ym + x], tr = H[ym + xp];
      const l = H[yc + xm], r = H[yc + xp];
      const bl = H[yp + xm], b = H[yp + x], br = H[yp + xp];
      const dx = ((tr + 2 * r + br) - (tl + 2 * l + bl)) * strength;
      const dy = ((bl + 2 * b + br) - (tl + 2 * t + tr)) * strength;
      const invL = 1 / Math.hypot(dx, dy, 1);
      const i = (yc + x) * 4;
      data[i] = Math.max(0, Math.min(255, Math.round((-dx * invL * 0.5 + 0.5) * 255)));
      data[i + 1] = Math.max(0, Math.min(255, Math.round((dy * invL * 0.5 + 0.5) * 255)));
      data[i + 2] = Math.max(0, Math.min(255, Math.round((invL * 0.5 + 0.5) * 255)));
      data[i + 3] = 255;
    }
  }
  return makeDataTex(data, w, h, false, rx, ry, maxAniso);
}

// Yükseklik -> roughness DataTexture (lineer uzay)
function heightToRoughTex(H, w, h, lo, hi, rx, ry, maxAniso, invert = false) {
  const data = new Uint8Array(w * h * 4);
  const span = hi - lo;
  for (let i = 0; i < w * h; i++) {
    const u = invert ? 1 - H[i] : H[i];
    const v = Math.max(0, Math.min(255, Math.round((lo + u * span) * 255)));
    const p = i * 4;
    data[p] = data[p + 1] = data[p + 2] = v;
    data[p + 3] = 255;
  }
  return makeDataTex(data, w, h, false, rx, ry, maxAniso);
}

// Hafif döküm çukur/ton varyasyonu (sRGB albedo çarpanı: 228..255)
function buildCastAlbedo(H, w, h, rx, ry, maxAniso) {
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const v = Math.max(218, Math.min(255, Math.round(224 + H[i] * 31)));
    const p = i * 4;
    data[p] = v;
    data[p + 1] = v;
    data[p + 2] = Math.min(255, v + 1);
    data[p + 3] = 255;
  }
  return makeDataTex(data, w, h, true, rx, ry, maxAniso);
}

function canvasTex(w, h, fn, srgb, rx, ry, maxAniso) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  fn(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = maxAniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Dikişsiz yönlü fırça / CNC torna çizgi dokusu
function brushedField(w, h, seed, horiz = true) {
  const rng = makeRng(seed);
  const H = new Float32Array(w * h);
  const fine = tileValueNoise(w, h, 32, rng);
  const len = horiz ? h : w;
  const bands = new Float32Array(len);
  let acc = 0.5;
  for (let i = 0; i < len; i++) {
    acc += (rng() - 0.5) * 0.28;
    if (acc < 0.14) acc = 0.14;
    else if (acc > 0.86) acc = 0.86;
    bands[i] = acc;
  }
  const tauInvW = (Math.PI * 2) / w;
  for (let y = 0; y < h; y++) {
    const off = y * w;
    for (let x = 0; x < w; x++) {
      const idx = off + x;
      const b = horiz ? bands[y] : bands[x];
      const wave = 0.5 + 0.5 * Math.sin((horiz ? x : y) * tauInvW * (3 + (idx & 3)));
      const v = b * 0.68 + fine[idx] * 0.20 + wave * 0.04 + rng() * 0.08;
      H[idx] = v < 0 ? 0 : v > 1 ? 1 : v;
    }
  }
  return H;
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

// 2x2 dimi (twill) karbon fiber dokusu — saf Uint8Array DataTexture (Canvas fillRect yok!)
function buildCarbonMaps(size, rx, ry, maxAniso, matte) {
  const albedo = new Uint8Array(size * size * 4);
  const H = new Float32Array(size * size);
  const R = new Float32Array(size * size);
  const cells = 16; // doku başına 4 tam 2x2 tekrar
  const cell = size / cells;
  const invCell = 1 / cell;
  const rng = makeRng(90154);

  // Örnek başına Math.sin/pow yerine 1D profil ön hesabı (hız + yüksek hassasiyet)
  const sinPI = new Float32Array(cell);
  const archProf = new Float32Array(cell);
  const fiberWave = new Float32Array(cell);
  const gapProf = new Float32Array(cell);
  for (let i = 0; i < cell; i++) {
    const t = i * invCell;
    const crown = Math.sin(t * Math.PI);
    sinPI[i] = crown;
    archProf[i] = 0.42 + 0.58 * Math.sin(t * Math.PI * 0.92 + 0.04 * Math.PI);
    fiberWave[i] = 0.5 + 0.5 * Math.sin(t * Math.PI * 2 * 7.0);
    gapProf[i] = Math.pow(crown, 0.34);
  }

  const rLo = matte ? 0.38 : 0.13;
  const rHi = matte ? 0.64 : 0.32;
  const rSpan = rHi - rLo;
  const wBase = matte ? 33 : 28;
  const wSpan = matte ? 38 : 48;
  const fBase = matte ? 16 : 11;
  const fSpan = matte ? 20 : 22;

  for (let y = 0; y < size; y++) {
    const cy = (y * invCell) | 0;
    const iy = y - cy * cell;
    const off = y * size;
    for (let x = 0; x < size; x++) {
      const cx = (x * invCell) | 0;
      const ix = x - cx * cell;
      const warp = (((cx + cy) & 3) < 2);
      const iu = warp ? ix : iy;
      const iv = warp ? iy : ix;

      const edgeGap = gapProf[iu];
      const arch = archProf[iv];
      const fibers = fiberWave[iu];
      // Şerit kesişimlerinde reçine boşluğu gölgelenmesi
      const crevice = 0.72 + 0.28 * edgeGap;
      const hVal = 0.14 + 0.76 * edgeGap * arch + 0.075 * fibers;
      const idx = off + x;
      H[idx] = hVal < 0 ? 0 : hVal > 1 ? 1 : hVal;

      const base = warp ? wBase : fBase;
      const span = warp ? wSpan : fSpan;
      const shade = Math.max(5, Math.min(112, Math.round(
        (base + span * edgeGap * arch + (fibers - 0.5) * 9.5 + (rng() - 0.5) * 2.2) * crevice
      )));
      const p = idx * 4;
      albedo[p] = shade;
      albedo[p + 1] = shade + 1;
      albedo[p + 2] = Math.min(122, shade + (warp ? 5 : 2));
      albedo[p + 3] = 255;

      R[idx] = rHi - edgeGap * rSpan * 0.88;
    }
  }

  return {
    map: makeDataTex(albedo, size, size, true, rx, ry, maxAniso),
    normalMap: heightToNormalTex(H, size, size, matte ? 1.65 : 1.25, rx, ry, maxAniso),
    roughnessMap: heightToRoughTex(R, size, size, 0, 1, rx, ry, maxAniso, false),
  };
}

// Kırışık (crackle/wrinkle) Ferrari külbütör boyası — domain-warped ridged FBM (hızlı ve keskin)
function buildWrinkleMaps(size, seed, rx, ry, maxAniso) {
  const nLen = size * size;
  const warpX = tileValueNoise(size, size, 24, makeRng(seed + 3));
  const warpY = tileValueNoise(size, size, 24, makeRng(seed + 11));
  const oct1 = tileValueNoise(size, size, 32, makeRng(seed + 19));
  const oct2 = tileValueNoise(size, size, 64, makeRng(seed + 31));
  const oct3 = tileValueNoise(size, size, 128, makeRng(seed + 47));
  const oct4 = tileValueNoise(size, size, 256, makeRng(seed + 67));
  const rng = makeRng(seed + 101);

  const H = new Float32Array(nLen);
  const redMap = new Uint8Array(nLen * 4);
  const blkMap = new Uint8Array(nLen * 4);
  const mask = size - 1;
  const warpAmt = size * 0.042;

  for (let y = 0; y < size; y++) {
    const off = y * size;
    for (let x = 0; x < size; x++) {
      const i = off + x;
      const wx = ((Math.round(x + (warpX[i] - 0.5) * warpAmt)) & mask);
      const wy = ((Math.round(y + (warpY[i] - 0.5) * warpAmt)) & mask);
      const wi = wy * size + wx;

      // Sırtlı (ridged) kırışık ağ dokusu
      const r1 = 1 - Math.abs(2 * oct1[wi] - 1);
      const r2 = 1 - Math.abs(2 * oct2[wi] - 1);
      const r3 = 1 - Math.abs(2 * oct3[wi] - 1);
      const ridge = r1 * r1 * 0.38 + r2 * r2 * 0.36 + r3 * r3 * 0.26;
      const grain = (oct4[i] - 0.5) * 0.24 + (rng() - 0.5) * 0.09;
      const h = Math.max(0, Math.min(1, ridge * 0.86 + 0.08 + grain));
      H[i] = h;

      // Kırmızı külbütör boyasında çukur kararması (derin bordo #76030a -> canlı Rosso #be0814)
      const p = i * 4;
      const t = 0.22 + 0.78 * h;
      redMap[p] = Math.round(118 + 72 * t);      // 118..190
      redMap[p + 1] = Math.round(3 + 6 * h * h); // 3..9
      redMap[p + 2] = Math.round(9 + 11 * t);    // 9..20
      redMap[p + 3] = 255;

      // Siyah kırışık yağ tankı boyası
      const bv = Math.round(18 + 20 * t);
      blkMap[p] = bv;
      blkMap[p + 1] = bv + 1;
      blkMap[p + 2] = bv + 3;
      blkMap[p + 3] = 255;
    }
  }

  return {
    redMap: makeDataTex(redMap, size, size, true, rx, ry, maxAniso),
    blkMap: makeDataTex(blkMap, size, size, true, rx, ry, maxAniso),
    normalMap: heightToNormalTex(H, size, size, 2.05, rx, ry, maxAniso),
    roughnessMap: heightToRoughTex(H, size, size, 0.34, 0.72, rx, ry, maxAniso, true),
  };
}

// Periyodik kabartmalı (staggered dimple) ısı kalkanı — saf matematik Float32Array
function buildDimpleField(size) {
  const H = new Float32Array(size * size);
  const cols = 8;
  const rows = 8;
  const dx = size / cols;
  const dy = size / rows;
  const invRad = 1 / (dx * 0.46);
  const invDx = 1 / dx;
  const invDy = 1 / dy;

  for (let y = 0; y < size; y++) {
    const gy = y * invDy;
    const ryBase = Math.floor(gy);
    const off = y * size;
    for (let x = 0; x < size; x++) {
      const gx = x * invDx;
      let best = 0;
      for (let oy = -1; oy <= 1; oy++) {
        const ry = ryBase + oy;
        const shift = (ry & 1) ? 0.5 : 0;
        const distY = (gy - (ry + 0.5)) * dy;
        const rxBase = Math.floor(gx - shift);
        for (let ox = -1; ox <= 1; ox++) {
          const rx = rxBase + ox;
          const distX = (gx - (rx + shift + 0.5)) * dx;
          const u = Math.hypot(distX, distY) * invRad;
          if (u < 1) {
            // Kubbeli metal kabartma profili
            const dome = (1 - u * u);
            const h = dome * dome * (1 + 0.35 * u * u);
            if (h > best) best = h;
          }
        }
      }
      H[off + x] = 0.20 + 0.80 * best;
    }
  }
  return H;
}

// Isı menekselenmeli (heat-tempered) Inconel egzoz renk ve yüzey haritası
function buildInconelMaps(maxAniso) {
  const w = 512, h = 128;
  const rng = makeRng(15488);
  const map = canvasTex(w, h, (g, W, H) => {
    const l = g.createLinearGradient(0, 0, W, 0);
    [
      ['#a87f56', 0.00], // port çıkışı sıcak bronz/saman
      ['#8a5984', 0.10], // mor-menekşe oksit
      ['#456092', 0.21], // kobalt ısı mavisi
      ['#6e657a', 0.30], // geçiş menekşe-gri
      ['#9f8669', 0.43], // sıcak şampanya
      ['#b49670', 0.62], // altın-bronz inconel
      ['#927d6f', 0.80], // koyu bronz
      ['#7f7976', 1.00], // uç paslanmaz-gri
    ].forEach(([c, s]) => l.addColorStop(s, c));
    g.fillStyle = l;
    g.fillRect(0, 0, W, H);
    // İnce boru hadde çizgileri
    for (let i = 0; i < 180; i++) {
      g.fillStyle = rng() > 0.5 ? 'rgba(255,246,232,0.05)' : 'rgba(18,14,24,0.06)';
      g.fillRect(0, rng() * H, W, 1 + rng() * 1.4);
    }
    // TIG kaynak oksit şeritleri ve mikro pul (ripple) dokusu
    for (const bx of [0.22, 0.55, 0.82]) {
      const px = bx * W;
      const wg = g.createLinearGradient(px - 12, 0, px + 12, 0);
      wg.addColorStop(0.0, 'rgba(60,40,80,0)');
      wg.addColorStop(0.38, 'rgba(64,88,162,0.26)');
      wg.addColorStop(0.50, 'rgba(215,180,130,0.20)');
      wg.addColorStop(0.62, 'rgba(155,90,68,0.24)');
      wg.addColorStop(1.0, 'rgba(60,40,80,0)');
      g.fillStyle = wg;
      g.fillRect(px - 12, 0, 24, H);
      for (let ry = 0; ry < H; ry += 6) {
        g.fillStyle = 'rgba(255,242,220,0.10)';
        g.beginPath();
        g.arc(px, ry + 3, 2.8, 0, Math.PI * 2);
        g.fill();
      }
    }
  }, true, 1, 1, maxAniso);

  const hf = brushedField(256, 256, 7731, true);
  const normalMap = heightToNormalTex(hf, 256, 256, 0.72, 3, 2, maxAniso);
  const roughnessMap = heightToRoughTex(hf, 256, 256, 0.20, 0.36, 3, 2, maxAniso, true);
  return { map, normalMap, roughnessMap };
}

export function createMaterials(maxAniso = 8) {
  const A = Math.max(1, Math.min(16, maxAniso || 8));

  // ---------- Yüksek çözünürlüklü dikişsiz PBR doku setleri ----------
  // 1) Kum döküm alüminyum / dökme demir + ince döküm albedo varyasyonu
  const castH = fbmField(512, 512, [[16, 0.22], [32, 0.28], [64, 0.30], [128, 0.26], [256, 0.18]], 42);
  const castAlbedo = buildCastAlbedo(castH, 512, 512, 3.2, 3.2, A);
  const castN = heightToNormalTex(castH, 512, 512, 1.38, 3.2, 3.2, A);
  const castR = heightToRoughTex(castH, 512, 512, 0.35, 0.55, 3.2, 3.2, A, true);
  const ironR = heightToRoughTex(castH, 512, 512, 0.48, 0.70, 3.2, 3.2, A, true);

  // 2) Kırışık (crackle) Rosso Corsa & siyah külbütör / yağ tankı boyası
  const crackle = buildWrinkleMaps(512, 154, 5.5, 5.5, A);

  // 3) 2x2 twill karbon fiber (parlak & mat)
  const carbonGloss = buildCarbonMaps(512, 6.5, 6.5, A, false);
  const carbonMatte = buildCarbonMaps(512, 7.0, 7.0, A, true);

  // 4) Kabartmalı alüminyum ısı kalkanı
  const dimpleH = buildDimpleField(512);
  const dimpleN = heightToNormalTex(dimpleH, 512, 512, 2.05, 4.2, 4.2, A);
  const dimpleR = heightToRoughTex(dimpleH, 512, 512, 0.22, 0.42, 4.2, 4.2, A, true);

  // 5) CNC / fırçalanmış metal
  const brushH = brushedField(512, 512, 3141, true);
  const brushN = heightToNormalTex(brushH, 512, 512, 0.52, 2.5, 2.5, A);
  const brushR = heightToRoughTex(brushH, 512, 512, 0.22, 0.40, 2.5, 2.5, A, true);

  // 6) Silindir gömleği 45°/135° honlama dokusu
  const honeH = crossHatchField(512, 512, 8808);
  const honeN = heightToNormalTex(honeH, 512, 512, 0.76, 4.5, 4.5, A);
  const honeR = heightToRoughTex(honeH, 512, 512, 0.19, 0.35, 4.5, 4.5, A, true);

  // 7) EPDM kauçuk & kalıplanmış teknik polimer mikro dokusu
  const polyH = fbmField(256, 256, [[32, 0.3], [64, 0.35], [128, 0.35]], 590);
  const polyN = heightToNormalTex(polyH, 256, 256, 0.52, 4, 4, A);
  const rubberR = heightToRoughTex(polyH, 256, 256, 0.74, 0.90, 4, 4, A, true);
  const plasticR = heightToRoughTex(polyH, 256, 256, 0.42, 0.62, 4, 4, A, true);

  // 8) Isı rengi almış Inconel egzoz
  const inconel = buildInconelMaps(A);

  // Yalnızca fiziksel ek özellik (clearcoat, iridescence, sheen, anisotropy) gerektirenlerde MeshPhysicalMaterial kullan
  const P = (color, metalness, roughness, x = {}) => {
    const isPhys = x.clearcoat !== undefined || x.iridescence !== undefined || x.sheen !== undefined || x.anisotropy !== undefined;
    return isPhys
      ? new THREE.MeshPhysicalMaterial({ color, metalness, roughness, ...x })
      : new THREE.MeshStandardMaterial({ color, metalness, roughness, ...x });
  };

  // ---------- İç ve hareketli parçalar ----------
  const M = {
    steel: P('#c4c8ce', 1, 0.25, { normalMap: brushN, normalScale: new THREE.Vector2(0.18, 0.18), roughnessMap: brushR }),
    steelDark: P('#686d74', 1, 0.35, { normalMap: brushN, normalScale: new THREE.Vector2(0.22, 0.22), roughnessMap: brushR }),
    polished: P('#e8ecf2', 1, 0.10, { envMapIntensity: 1.16 }),
    brushed: P('#c8cbd0', 1, 0.30, { normalMap: brushN, normalScale: new THREE.Vector2(0.45, 0.45), roughnessMap: brushR }),
    crank: P('#8f949a', 1, 0.31, { map: castAlbedo, normalMap: castN, normalScale: new THREE.Vector2(0.32, 0.32), roughnessMap: castR }),
    journal: P('#eff2f6', 1, 0.09, { envMapIntensity: 1.22 }),
    rod: P('#aba8a2', 1, 0.31, { normalMap: brushN, normalScale: new THREE.Vector2(0.28, 0.28), roughnessMap: brushR }),
    piston: P('#d8dade', 1, 0.26, { normalMap: brushN, normalScale: new THREE.Vector2(0.22, 0.22), roughnessMap: brushR }),
    pistonCrown: P('#8b867f', 0.92, 0.46, { normalMap: castN, normalScale: new THREE.Vector2(0.35, 0.35) }),
    graphite: P('#26282b', 0.25, 0.56, { normalMap: polyN, normalScale: new THREE.Vector2(0.2, 0.2) }),
    ring: P('#52575f', 1, 0.22, { envMapIntensity: 1.12 }),
    alu: P('#ccd0d4', 1, 0.41, { map: castAlbedo, normalMap: castN, normalScale: new THREE.Vector2(0.50, 0.50), roughnessMap: castR }),
    aluMach: P('#dfe3e8', 1, 0.23, { normalMap: brushN, normalScale: new THREE.Vector2(0.24, 0.24), roughnessMap: brushR }),
    bronze: P('#c48e47', 1, 0.26, { normalMap: brushN, normalScale: new THREE.Vector2(0.22, 0.22), roughnessMap: brushR }),
    brass: P('#d4ae54', 1, 0.24, { normalMap: brushN, normalScale: new THREE.Vector2(0.20, 0.20), roughnessMap: brushR }),
    copper: P('#cc6f3e', 1, 0.23, { clearcoat: 0.42, clearcoatRoughness: 0.16, normalMap: brushN, normalScale: new THREE.Vector2(0.18, 0.18) }),
    titanium: P('#969089', 1, 0.30, { iridescence: 0.34, iridescenceIOR: 1.4, iridescenceThicknessRange: [160, 380], normalMap: brushN, normalScale: new THREE.Vector2(0.24, 0.24) }),
    valveI: P('#c9ced4', 1, 0.20, { envMapIntensity: 1.12 }),
    valveE: P('#8f7f72', 1, 0.29, { iridescence: 0.18, iridescenceIOR: 1.4, iridescenceThicknessRange: [150, 320] }),
    spring: P('#485b7e', 0.92, 0.28),
    chain: P('#7e776b', 1, 0.30, { normalMap: castN, normalScale: new THREE.Vector2(0.2, 0.2) }),
    black: P('#141618', 0.12, 0.50, { normalMap: polyN, normalScale: new THREE.Vector2(0.22, 0.22), roughnessMap: plasticR }),
    rubber: P('#121315', 0.0, 0.86, { normalMap: polyN, normalScale: new THREE.Vector2(0.32, 0.32), roughnessMap: rubberR }),
    plastic: P('#1d1f22', 0.04, 0.58, { normalMap: polyN, normalScale: new THREE.Vector2(0.24, 0.24), roughnessMap: plasticR }),
    orange: P('#f4660c', 0.0, 0.36, { clearcoat: 0.46, clearcoatRoughness: 0.20, normalMap: polyN, normalScale: new THREE.Vector2(0.18, 0.18) }),
    ceramic: P('#f2efe8', 0.0, 0.24, { clearcoat: 0.48, clearcoatRoughness: 0.14 }),
    bolt: P('#b8bcc2', 1, 0.24, { envMapIntensity: 1.14 }),
    boltBlack: P('#272a2e', 0.85, 0.35),
    gold: P('#e0ba56', 1, 0.24, { envMapIntensity: 1.16 }),
    magnet: P('#3a3f47', 1, 0.32, { normalMap: brushN, normalScale: new THREE.Vector2(0.2, 0.2) }),
  };

  // ---------- Gövde malzemeleri (kesit / röntgen destekli) ----------
  const H = {
    alu: P('#c4c8cc', 1, 0.45, { map: castAlbedo, normalMap: castN, normalScale: new THREE.Vector2(0.70, 0.70), roughnessMap: castR, envMapIntensity: 1.02 }),
    aluDark: P('#8a8e93', 1, 0.50, { map: castAlbedo, normalMap: castN, normalScale: new THREE.Vector2(0.66, 0.66), roughnessMap: castR }),
    aluMach: P('#dde2e7', 1, 0.23, { normalMap: brushN, normalScale: new THREE.Vector2(0.24, 0.24), roughnessMap: brushR, envMapIntensity: 1.06 }),
    iron: P('#5a5652', 0.90, 0.62, { map: castAlbedo, normalMap: castN, normalScale: new THREE.Vector2(0.95, 0.95), roughnessMap: ironR }),
    liner: P('#adb1b6', 1, 0.21, { normalMap: honeN, normalScale: new THREE.Vector2(0.44, 0.44), roughnessMap: honeR, clearcoat: 0.25, clearcoatRoughness: 0.20 }),
    red: P('#ffffff', 0.02, 0.56, {
      map: crackle.redMap, normalMap: crackle.normalMap, normalScale: new THREE.Vector2(1.35, 1.35), roughnessMap: crackle.roughnessMap,
      clearcoat: 0.16, clearcoatRoughness: 0.38, sheen: 0.08, sheenRoughness: 0.62,
      sheenColor: new THREE.Color('#e02832'), envMapIntensity: 0.72,
    }),
    blackCrackle: P('#ffffff', 0.16, 0.56, {
      map: crackle.blkMap, normalMap: crackle.normalMap, normalScale: new THREE.Vector2(0.95, 0.95), roughnessMap: crackle.roughnessMap,
      clearcoat: 0.10, clearcoatRoughness: 0.48,
    }),
    carbon: P('#ffffff', 0.24, 0.28, {
      map: carbonGloss.map, normalMap: carbonGloss.normalMap, normalScale: new THREE.Vector2(0.76, 0.76),
      roughnessMap: carbonGloss.roughnessMap, clearcoat: 1.0, clearcoatRoughness: 0.045,
      envMapIntensity: 1.20,
    }),
    carbonMatt: P('#ffffff', 0.18, 0.50, {
      map: carbonMatte.map, normalMap: carbonMatte.normalMap, normalScale: new THREE.Vector2(0.90, 0.90),
      roughnessMap: carbonMatte.roughnessMap, clearcoat: 0.22, clearcoatRoughness: 0.34,
      envMapIntensity: 0.98,
    }),
    shield: P('#dcd9d0', 0.95, 0.25, {
      normalMap: dimpleN, normalScale: new THREE.Vector2(1.35, 1.35), roughnessMap: dimpleR,
      envMapIntensity: 1.12,
    }),
    inconel: P('#ffffff', 1, 0.28, {
      map: inconel.map, normalMap: inconel.normalMap, normalScale: new THREE.Vector2(0.40, 0.40),
      roughnessMap: inconel.roughnessMap, iridescence: 0.44, iridescenceIOR: 1.45,
      iridescenceThicknessRange: [180, 420], envMapIntensity: 1.18,
    }),
    inconelPlain: P('#a28e78', 1, 0.30, {
      normalMap: brushN, normalScale: new THREE.Vector2(0.30, 0.30), roughnessMap: brushR,
      iridescence: 0.28, iridescenceIOR: 1.42, iridescenceThicknessRange: [170, 360],
    }),
    black: P('#16181a', 0.12, 0.50, { normalMap: polyN, normalScale: new THREE.Vector2(0.24, 0.24), roughnessMap: plasticR }),
    rubber: P('#111214', 0.0, 0.85, { normalMap: polyN, normalScale: new THREE.Vector2(0.38, 0.38), roughnessMap: rubberR }),
    plastic: P('#1e2024', 0.04, 0.56, { normalMap: polyN, normalScale: new THREE.Vector2(0.26, 0.26), roughnessMap: plasticR }),
  };

  // Canlı termal kızarma & kesit düzlemi kenar vurgusu uniform'ları
  const uHeat = { value: 0 };
  const uHeatPulse = { value: 0 };
  const uClipPlane = { value: new THREE.Vector4(CLIP.normal.x, CLIP.normal.y, CLIP.normal.z, CLIP.constant) };

  for (const [k, m] of Object.entries(H)) {
    m.name = 'h.' + k;
    m.userData.housing = true;
    m.userData.cut = { value: 0 };
    const hasHeat = k === 'inconel' || k === 'iron';
    m.customProgramCacheKey = () => `sf90-housing-v2-${hasHeat ? k : 'std'}`;

    m.onBeforeCompile = s => {
      s.uniforms.uCut = m.userData.cut;
      s.uniforms.uClipPlane = uClipPlane;
      if (hasHeat) {
        s.uniforms.uHeat = uHeat;
        s.uniforms.uHeatPulse = uHeatPulse;
      }

      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vObjPos;\nvarying vec3 vWorldPosCut;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObjPos = position;')
        .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
vec4 sf90Wp = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  sf90Wp = instanceMatrix * sf90Wp;
#endif
vWorldPosCut = (modelMatrix * sf90Wp).xyz;`);

      let frag = s.fragmentShader.replace(
        '#include <common>',
        `#include <common>
uniform float uCut;
uniform vec4 uClipPlane;
${hasHeat ? 'uniform float uHeat;\nuniform float uHeatPulse;' : ''}
varying vec3 vObjPos;
varying vec3 vWorldPosCut;`
      );

      // Canlı kara cisim (blackbody) kızıl-kor Inconel / türbin salyangozu termal ışıması
      if (k === 'inconel') {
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
  vec3 cherry = vec3(0.58, 0.004, 0.0);
  vec3 crimsonOrange = vec3(1.55, 0.048, 0.001);
  vec3 molten = vec3(2.35, 0.16, 0.004);
  vec3 coreHot = vec3(3.45, 0.96, 0.09);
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
  vec3 cIron = mix(vec3(0.50, 0.003, 0.0), vec3(1.85, 0.10, 0.002), smoothstep(0.24, 0.96, t));
  totalEmissiveRadiance += cIron * pow(max(t, 0.001), 1.60);
}`
        );
      }

      // Müze kesit yüzeyi: yönlü ışıklandırmalı + anti-aliased 45° teknik tarama + işlenmiş kesit kenar vurgusu
      frag = frag.replace(
        '#include <opaque_fragment>',
        `#include <opaque_fragment>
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
}`
      );
      s.fragmentShader = frag;
    };
  }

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
      m.userData.cut.value = cut ? cutTone : 0;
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
