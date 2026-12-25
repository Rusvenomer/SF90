// Ortak PBR malzeme kütüphanesi. M.h.* = gövde (kesit/röntgenden etkilenir), M.* = iç/hareketli parça.
// Yüksek çözünürlüklü prosedürel heightfield -> tangent-space normal map + roughness map üretimi.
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

// Dikişsiz (tileable) 2B değer gürültüsü -> FBM yükseklik alanı
function tileValueNoise(w, h, cells, rng) {
  const grid = new Float32Array(cells * cells);
  for (let i = 0; i < grid.length; i++) grid[i] = rng();
  const out = new Float32Array(w * h);
  const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
  for (let y = 0; y < h; y++) {
    const fy = (y / h) * cells;
    const y0 = Math.floor(fy) % cells;
    const y1 = (y0 + 1) % cells;
    const wy = fade(fy - Math.floor(fy));
    for (let x = 0; x < w; x++) {
      const fx = (x / w) * cells;
      const x0 = Math.floor(fx) % cells;
      const x1 = (x0 + 1) % cells;
      const wx = fade(fx - Math.floor(fx));
      const a = grid[y0 * cells + x0];
      const b = grid[y0 * cells + x1];
      const c = grid[y1 * cells + x0];
      const d = grid[y1 * cells + x1];
      const top = a + (b - a) * wx;
      const bot = c + (d - c) * wx;
      out[y * w + x] = top + (bot - top) * wy;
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

// Periyodik (dikişsiz) Sobel yükseklik -> tangent-space normal DataTexture
function heightToNormalTex(H, w, h, strength, rx, ry, maxAniso) {
  const data = new Uint8Array(w * h * 4);
  const at = (x, y) => H[((y + h) % h) * w + ((x + w) % w)];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = at(x - 1, y - 1), t = at(x, y - 1), tr = at(x + 1, y - 1);
      const l = at(x - 1, y), r = at(x + 1, y);
      const bl = at(x - 1, y + 1), b = at(x, y + 1), br = at(x + 1, y + 1);
      const dx = ((tr + 2 * r + br) - (tl + 2 * l + bl)) * strength;
      const dy = ((bl + 2 * b + br) - (tl + 2 * t + tr)) * strength;
      const invL = 1 / Math.hypot(dx, dy, 1);
      const i = (y * w + x) * 4;
      data[i] = Math.max(0, Math.min(255, Math.round((-dx * invL * 0.5 + 0.5) * 255)));
      data[i + 1] = Math.max(0, Math.min(255, Math.round((dy * invL * 0.5 + 0.5) * 255)));
      data[i + 2] = Math.max(0, Math.min(255, Math.round((invL * 0.5 + 0.5) * 255)));
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

// Yükseklik -> roughness DataTexture (lineer uzay; lo = yüksek tepe / pürüzsüz veya tam tersi)
function heightToRoughTex(H, w, h, lo, hi, rx, ry, maxAniso, invert = false) {
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const u = invert ? 1 - H[i] : H[i];
    const v = Math.max(0, Math.min(255, Math.round((lo + u * (hi - lo)) * 255)));
    const p = i * 4;
    data[p] = data[p + 1] = data[p + 2] = v;
    data[p + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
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

// Canvas yükseklik görüntüsünden Float32Array (0..1)
function canvasToHeight(w, h, fn) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  fn(g, w, h);
  const d = g.getImageData(0, 0, w, h).data;
  const H = new Float32Array(w * h);
  for (let i = 0; i < H.length; i++) H[i] = d[i * 4] / 255;
  return H;
}

// Dikişsiz yönlü fırça / torna çizgi dokusu
function brushedField(w, h, seed, horiz = true) {
  const rng = makeRng(seed);
  const H = new Float32Array(w * h);
  const fine = tileValueNoise(w, h, 32, rng);
  const bands = new Float32Array(horiz ? h : w);
  let acc = 0.5;
  for (let i = 0; i < bands.length; i++) {
    acc += (rng() - 0.5) * 0.28;
    acc = Math.max(0.15, Math.min(0.85, acc));
    bands[i] = acc;
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const b = horiz ? bands[y] : bands[x];
      const wave = 0.5 + 0.5 * Math.sin(((horiz ? x : y) / w) * Math.PI * 2 * (3 + (idx & 3)));
      H[idx] = Math.max(0, Math.min(1, b * 0.68 + fine[idx] * 0.20 + wave * 0.04 + rng() * 0.08));
    }
  }
  return H;
}

// Silindir gömleği 45°/135° çapraz plato honlama deseni
function crossHatchField(w, h, seed) {
  const rng = makeRng(seed);
  const H = new Float32Array(w * h);
  const n = 22;
  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const a = Math.sin((u + v) * Math.PI * 2 * n);
      const b = Math.sin((u - v) * Math.PI * 2 * n);
      const g1 = Math.pow(Math.max(0, a), 12);
      const g2 = Math.pow(Math.max(0, b), 12);
      const g = Math.max(g1, g2);
      H[y * w + x] = Math.max(0, Math.min(1, 0.72 - g * 0.52 + (rng() - 0.5) * 0.06));
    }
  }
  return H;
}

// 2x2 dimi (twill) karbon fiber dokusu: albedo, yükseklik ve roughness
function buildCarbonMaps(size, rx, ry, maxAniso, matte) {
  const albedo = document.createElement('canvas');
  albedo.width = albedo.height = size;
  const ag = albedo.getContext('2d');
  const H = new Float32Array(size * size);
  const R = new Float32Array(size * size);
  const cells = 16; // doku başına 4 tam 2x2 tekrar
  const cell = size / cells;
  const rng = makeRng(90154);

  for (let y = 0; y < size; y++) {
    const cy = Math.floor(y / cell);
    const ty = (y % cell) / cell;
    for (let x = 0; x < size; x++) {
      const cx = Math.floor(x / cell);
      const tx = (x % cell) / cell;
      const warp = (((cx + cy) % 4) + 4) % 4 < 2; // 2x2 twill dizilimi
      const u = warp ? tx : ty; // lif genişliği boyunca
      const v = warp ? ty : tx; // lif uzunluğu boyunca
      // Bombeli şerit profili + mikro lif çizgileri
      const crown = Math.sin(u * Math.PI);
      const arch = Math.sin(v * Math.PI * 0.92 + 0.04 * Math.PI);
      const fibers = 0.5 + 0.5 * Math.sin(u * Math.PI * 2 * 7.0);
      const edgeGap = Math.pow(crown, 0.35);
      const height = (0.18 + 0.72 * edgeGap * (0.45 + 0.55 * arch) + 0.07 * fibers);
      const idx = y * size + x;
      H[idx] = Math.max(0, Math.min(1, height));

      // Albedo: warp vs weft ışık yansıma kontrastı (gerçek karbon optik etkisi)
      const base = warp ? (matte ? 34 : 30) : (matte ? 18 : 13);
      const span = warp ? (matte ? 36 : 44) : (matte ? 18 : 20);
      const shade = Math.max(6, Math.min(105, Math.round(base + span * edgeGap * (0.55 + 0.45 * arch) + (fibers - 0.5) * 8 + (rng() - 0.5) * 2)));
      const blu = shade + (warp ? 4 : 2);
      ag.fillStyle = `rgb(${shade},${shade + 1},${blu})`;
      ag.fillRect(x, y, 1, 1);

      // Roughness: şerit sırtı daha pürüzsüz, oluk daha mat
      const rLo = matte ? 0.42 : 0.16;
      const rHi = matte ? 0.68 : 0.34;
      R[idx] = rHi - edgeGap * (rHi - rLo) * 0.85;
    }
  }

  const map = new THREE.CanvasTexture(albedo);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(rx, ry);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAniso;

  const normalMap = heightToNormalTex(H, size, size, matte ? 1.55 : 1.15, rx, ry, maxAniso);
  const roughnessMap = heightToRoughTex(R, size, size, 0, 1, rx, ry, maxAniso, false);
  return { map, normalMap, roughnessMap };
}

// Kırışık (crackle/wrinkle) Ferrari külbütör kapağı boyası yükseklik alanı
function buildWrinkleField(size, seed) {
  const rng = makeRng(seed);
  const base = fbmField(size, size, [[32, 0.45], [64, 0.35], [128, 0.25], [256, 0.15]], seed + 7);
  // Periyodik kıvrımlı ridge çizgileri ekle
  const H = canvasToHeight(size, size, (g, w, h) => {
    g.fillStyle = '#808080';
    g.fillRect(0, 0, w, h);
    g.lineCap = 'round';
    for (let i = 0; i < 4200; i++) {
      const x = rng() * w;
      const y = rng() * h;
      const r = 1.6 + rng() * 3.8;
      const a0 = rng() * Math.PI * 2;
      const da = 1.2 + rng() * 2.2;
      const bright = rng() > 0.45;
      g.strokeStyle = bright ? 'rgba(245,245,245,0.52)' : 'rgba(20,20,20,0.48)';
      g.lineWidth = 1.0 + rng() * 1.1;
      for (const ox of [0, x < r * 2 ? w : x > w - r * 2 ? -w : 0]) {
        for (const oy of [0, y < r * 2 ? h : y > h - r * 2 ? -h : 0]) {
          g.beginPath();
          g.arc(x + ox, y + oy, r, a0, a0 + da);
          g.stroke();
        }
      }
    }
  });
  for (let i = 0; i < H.length; i++) H[i] = Math.max(0, Math.min(1, H[i] * 0.65 + base[i] * 0.35));
  return H;
}

// Kabartmalı ısı kalkanı (staggered dimple) yükseklik alanı
function buildDimpleField(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = '#383838';
  g.fillRect(0, 0, size, size);
  const cols = 8;
  const rows = 8;
  const dx = size / cols;
  const dy = size / rows;
  const rad = dx * 0.46;
  for (let ry = -1; ry <= rows + 1; ry++) {
    for (let rx = -1; rx <= cols + 1; rx++) {
      const cx = (rx + (ry & 1 ? 0.5 : 0)) * dx;
      const cy = ry * dy;
      const grad = g.createRadialGradient(cx, cy, 1, cx, cy, rad);
      grad.addColorStop(0.0, '#ffffff');
      grad.addColorStop(0.42, '#dcdcdc');
      grad.addColorStop(0.76, '#6e6e6e');
      grad.addColorStop(1.0, '#383838');
      g.fillStyle = grad;
      g.beginPath();
      g.arc(cx, cy, rad, 0, Math.PI * 2);
      g.fill();
    }
  }
  const d = g.getImageData(0, 0, size, size).data;
  const H = new Float32Array(size * size);
  for (let i = 0; i < H.length; i++) H[i] = d[i * 4] / 255;
  return H;
}

// Isı menekselenmeli (heat-tempered) Inconel egzoz renk ve yüzey haritası
function buildInconelMaps(maxAniso) {
  const w = 512, h = 128;
  const rng = makeRng(15488);
  const map = canvasTex(w, h, (g, W, H) => {
    const l = g.createLinearGradient(0, 0, W, 0);
    [
      ['#9f7852', 0.00], // port çıkışı sıcak bronz/saman
      ['#85587f', 0.10], // mor-menekşe oksit
      ['#465d8b', 0.21], // ısı mavisi
      ['#6b6376', 0.30], // geçiş menekşe-gri
      ['#9a8266', 0.43], // sıcak şampanya
      ['#ad916e', 0.62], // altın-bronz inconel
      ['#8f7b6e', 0.80], // koyu bronz
      ['#7c7775', 1.00], // uç paslanmaz-gri
    ].forEach(([c, s]) => l.addColorStop(s, c));
    g.fillStyle = l;
    g.fillRect(0, 0, W, H);
    // İnce boru hadde çizgileri ve TIG kaynak oksit şeritleri
    for (let i = 0; i < 160; i++) {
      g.fillStyle = rng() > 0.5 ? 'rgba(255,245,230,0.045)' : 'rgba(20,15,25,0.055)';
      g.fillRect(0, rng() * H, W, 1 + rng() * 1.5);
    }
    for (const bx of [0.22, 0.55, 0.82]) {
      const px = bx * W;
      const wg = g.createLinearGradient(px - 10, 0, px + 10, 0);
      wg.addColorStop(0.0, 'rgba(60,40,80,0)');
      wg.addColorStop(0.45, 'rgba(72,92,155,0.22)');
      wg.addColorStop(0.55, 'rgba(155,95,70,0.20)');
      wg.addColorStop(1.0, 'rgba(60,40,80,0)');
      g.fillStyle = wg;
      g.fillRect(px - 10, 0, 20, H);
    }
  }, true, 1, 1, maxAniso);

  const hf = brushedField(256, 256, 7731, true);
  const normalMap = heightToNormalTex(hf, 256, 256, 0.65, 3, 2, maxAniso);
  const roughnessMap = heightToRoughTex(hf, 256, 256, 0.22, 0.38, 3, 2, maxAniso, true);
  return { map, normalMap, roughnessMap };
}

export function createMaterials(maxAniso = 8) {
  const A = Math.max(1, Math.min(16, maxAniso || 8));

  // ---------- Yüksek çözünürlüklü dikişsiz PBR doku setleri ----------
  // 1) Kum döküm alüminyum / dökme demir
  const castH = fbmField(512, 512, [[16, 0.22], [32, 0.28], [64, 0.30], [128, 0.26], [256, 0.18]], 42);
  const castN = heightToNormalTex(castH, 512, 512, 1.35, 3.2, 3.2, A);
  const castR = heightToRoughTex(castH, 512, 512, 0.36, 0.56, 3.2, 3.2, A, true);
  const ironR = heightToRoughTex(castH, 512, 512, 0.50, 0.72, 3.2, 3.2, A, true);

  // 2) Kırışık (crackle) Rosso Corsa & siyah külbütör / yağ tankı boyası
  const crackleH = buildWrinkleField(512, 154);
  const crackleN = heightToNormalTex(crackleH, 512, 512, 1.85, 5.5, 5.5, A);
  const crackleR = heightToRoughTex(crackleH, 512, 512, 0.36, 0.74, 5.5, 5.5, A, true);

  // 3) 2x2 twill karbon fiber (parlak & mat)
  const carbonGloss = buildCarbonMaps(512, 6.5, 6.5, A, false);
  const carbonMatte = buildCarbonMaps(512, 7.0, 7.0, A, true);

  // 4) Kabartmalı alüminyum ısı kalkanı
  const dimpleH = buildDimpleField(512);
  const dimpleN = heightToNormalTex(dimpleH, 512, 512, 2.0, 4.2, 4.2, A);
  const dimpleR = heightToRoughTex(dimpleH, 512, 512, 0.24, 0.44, 4.2, 4.2, A, true);

  // 5) CNC / fırçalanmış metal
  const brushH = brushedField(512, 512, 3141, true);
  const brushN = heightToNormalTex(brushH, 512, 512, 0.48, 2.5, 2.5, A);
  const brushR = heightToRoughTex(brushH, 512, 512, 0.24, 0.42, 2.5, 2.5, A, true);

  // 6) Silindir gömleği 45°/135° honlama dokusu
  const honeH = crossHatchField(512, 512, 8808);
  const honeN = heightToNormalTex(honeH, 512, 512, 0.72, 4.5, 4.5, A);
  const honeR = heightToRoughTex(honeH, 512, 512, 0.20, 0.36, 4.5, 4.5, A, true);

  // 7) EPDM kauçuk & kalıplanmış teknik polimer mikro dokusu
  const polyH = fbmField(256, 256, [[32, 0.3], [64, 0.35], [128, 0.35]], 590);
  const polyN = heightToNormalTex(polyH, 256, 256, 0.50, 4, 4, A);
  const rubberR = heightToRoughTex(polyH, 256, 256, 0.74, 0.90, 4, 4, A, true);
  const plasticR = heightToRoughTex(polyH, 256, 256, 0.44, 0.64, 4, 4, A, true);

  // 8) Isı rengi almış Inconel egzoz
  const inconel = buildInconelMaps(A);

  const P = (color, metalness, roughness, x = {}) =>
    new THREE.MeshPhysicalMaterial({ color, metalness, roughness, ...x });

  // ---------- İç ve hareketli parçalar ----------
  const M = {
    steel: P('#c4c8ce', 1, 0.26, { normalMap: brushN, normalScale: new THREE.Vector2(0.18, 0.18), roughnessMap: brushR }),
    steelDark: P('#686d74', 1, 0.36, { normalMap: brushN, normalScale: new THREE.Vector2(0.22, 0.22), roughnessMap: brushR }),
    polished: P('#e6eaef', 1, 0.11, { envMapIntensity: 1.15 }),
    brushed: P('#c8cbd0', 1, 0.31, { normalMap: brushN, normalScale: new THREE.Vector2(0.42, 0.42), roughnessMap: brushR }),
    crank: P('#8f949a', 1, 0.32, { normalMap: castN, normalScale: new THREE.Vector2(0.32, 0.32), roughnessMap: castR }),
    journal: P('#eceff3', 1, 0.09, { envMapIntensity: 1.2 }),
    rod: P('#aba8a2', 1, 0.32, { normalMap: brushN, normalScale: new THREE.Vector2(0.28, 0.28), roughnessMap: brushR }),
    piston: P('#d8dade', 1, 0.27, { normalMap: brushN, normalScale: new THREE.Vector2(0.22, 0.22), roughnessMap: brushR }),
    pistonCrown: P('#8b867f', 0.92, 0.48, { normalMap: castN, normalScale: new THREE.Vector2(0.35, 0.35) }),
    graphite: P('#26282b', 0.25, 0.56, { normalMap: polyN, normalScale: new THREE.Vector2(0.2, 0.2) }),
    ring: P('#52575f', 1, 0.22, { envMapIntensity: 1.1 }),
    alu: P('#ccd0d4', 1, 0.42, { normalMap: castN, normalScale: new THREE.Vector2(0.50, 0.50), roughnessMap: castR }),
    aluMach: P('#dde1e5', 1, 0.24, { normalMap: brushN, normalScale: new THREE.Vector2(0.22, 0.22), roughnessMap: brushR }),
    bronze: P('#c48e47', 1, 0.26, { normalMap: brushN, normalScale: new THREE.Vector2(0.22, 0.22), roughnessMap: brushR }),
    brass: P('#d4ae54', 1, 0.25, { normalMap: brushN, normalScale: new THREE.Vector2(0.20, 0.20), roughnessMap: brushR }),
    copper: P('#cc6f3e', 1, 0.24, { clearcoat: 0.40, clearcoatRoughness: 0.18, normalMap: brushN, normalScale: new THREE.Vector2(0.18, 0.18) }),
    titanium: P('#969089', 1, 0.32, { iridescence: 0.32, iridescenceIOR: 1.4, iridescenceThicknessRange: [160, 380], normalMap: brushN, normalScale: new THREE.Vector2(0.22, 0.22) }),
    valveI: P('#c9ced4', 1, 0.20, { envMapIntensity: 1.12 }),
    valveE: P('#8f7f72', 1, 0.30, { iridescence: 0.18, iridescenceIOR: 1.4, iridescenceThicknessRange: [150, 320] }),
    spring: P('#485b7e', 0.92, 0.28),
    chain: P('#7e776b', 1, 0.30, { normalMap: castN, normalScale: new THREE.Vector2(0.2, 0.2) }),
    black: P('#141618', 0.12, 0.50, { normalMap: polyN, normalScale: new THREE.Vector2(0.22, 0.22), roughnessMap: plasticR }),
    rubber: P('#121315', 0.0, 0.86, { normalMap: polyN, normalScale: new THREE.Vector2(0.32, 0.32), roughnessMap: rubberR }),
    plastic: P('#1d1f22', 0.04, 0.58, { normalMap: polyN, normalScale: new THREE.Vector2(0.24, 0.24), roughnessMap: plasticR }),
    orange: P('#f4660c', 0.0, 0.38, { clearcoat: 0.42, clearcoatRoughness: 0.22, normalMap: polyN, normalScale: new THREE.Vector2(0.18, 0.18) }),
    ceramic: P('#f2efe8', 0.0, 0.24, { clearcoat: 0.48, clearcoatRoughness: 0.14 }),
    bolt: P('#b6babf', 1, 0.26, { envMapIntensity: 1.1 }),
    boltBlack: P('#272a2e', 0.85, 0.36),
    gold: P('#e0ba56', 1, 0.25, { envMapIntensity: 1.15 }),
    magnet: P('#3a3f47', 1, 0.32, { normalMap: brushN, normalScale: new THREE.Vector2(0.2, 0.2) }),
  };

  // ---------- Gövde malzemeleri (kesit / röntgen destekli) ----------
  const H = {
    alu: P('#c4c8cc', 1, 0.46, { normalMap: castN, normalScale: new THREE.Vector2(0.68, 0.68), roughnessMap: castR, envMapIntensity: 1.0 }),
    aluDark: P('#8a8e93', 1, 0.52, { normalMap: castN, normalScale: new THREE.Vector2(0.65, 0.65), roughnessMap: castR }),
    aluMach: P('#dadfe4', 1, 0.25, { normalMap: brushN, normalScale: new THREE.Vector2(0.22, 0.22), roughnessMap: brushR, envMapIntensity: 1.06 }),
    iron: P('#5a5652', 0.90, 0.64, { normalMap: castN, normalScale: new THREE.Vector2(0.95, 0.95), roughnessMap: ironR }),
    liner: P('#adb1b6', 1, 0.22, { normalMap: honeN, normalScale: new THREE.Vector2(0.42, 0.42), roughnessMap: honeR }),
    red: P('#a8040e', 0.02, 0.58, {
      normalMap: crackleN, normalScale: new THREE.Vector2(1.25, 1.25), roughnessMap: crackleR,
      clearcoat: 0.14, clearcoatRoughness: 0.42, sheen: 0.05, sheenRoughness: 0.65,
      sheenColor: new THREE.Color('#d9212a'), envMapIntensity: 0.68,
    }),
    blackCrackle: P('#191b1e', 0.15, 0.58, {
      normalMap: crackleN, normalScale: new THREE.Vector2(0.90, 0.90), roughnessMap: crackleR,
      clearcoat: 0.08, clearcoatRoughness: 0.5,
    }),
    carbon: P('#ffffff', 0.22, 0.30, {
      map: carbonGloss.map, normalMap: carbonGloss.normalMap, normalScale: new THREE.Vector2(0.72, 0.72),
      roughnessMap: carbonGloss.roughnessMap, clearcoat: 1.0, clearcoatRoughness: 0.055,
      envMapIntensity: 1.18,
    }),
    carbonMatt: P('#ffffff', 0.18, 0.52, {
      map: carbonMatte.map, normalMap: carbonMatte.normalMap, normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: carbonMatte.roughnessMap, clearcoat: 0.20, clearcoatRoughness: 0.36,
      envMapIntensity: 0.95,
    }),
    shield: P('#dcd9d0', 0.95, 0.26, {
      normalMap: dimpleN, normalScale: new THREE.Vector2(1.30, 1.30), roughnessMap: dimpleR,
      envMapIntensity: 1.08,
    }),
    inconel: P('#ffffff', 1, 0.29, {
      map: inconel.map, normalMap: inconel.normalMap, normalScale: new THREE.Vector2(0.38, 0.38),
      roughnessMap: inconel.roughnessMap, iridescence: 0.42, iridescenceIOR: 1.45,
      iridescenceThicknessRange: [180, 420], envMapIntensity: 1.15,
    }),
    inconelPlain: P('#a28e78', 1, 0.31, {
      normalMap: brushN, normalScale: new THREE.Vector2(0.28, 0.28), roughnessMap: brushR,
      iridescence: 0.26, iridescenceIOR: 1.42, iridescenceThicknessRange: [170, 360],
    }),
    black: P('#16181a', 0.12, 0.50, { normalMap: polyN, normalScale: new THREE.Vector2(0.24, 0.24), roughnessMap: plasticR }),
    rubber: P('#111214', 0.0, 0.85, { normalMap: polyN, normalScale: new THREE.Vector2(0.38, 0.38), roughnessMap: rubberR }),
    plastic: P('#1e2024', 0.04, 0.56, { normalMap: polyN, normalScale: new THREE.Vector2(0.26, 0.26), roughnessMap: plasticR }),
  };

  // Canlı termal kızarma uniform'u (Inconel egzoz + turbo türbin gövdesi)
  const uHeat = { value: 0 };

  for (const [k, m] of Object.entries(H)) {
    m.name = 'h.' + k;
    m.userData.housing = true;
    m.userData.cut = { value: 0 };
    const hasHeat = k === 'inconel' || k === 'iron';
    m.customProgramCacheKey = () => `sf90-housing-${hasHeat ? k : 'std'}`;

    m.onBeforeCompile = s => {
      s.uniforms.uCut = m.userData.cut;
      if (hasHeat) s.uniforms.uHeat = uHeat;

      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vObjPos;\nvarying vec3 vWorldPosCut;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObjPos = position;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWorldPosCut = (modelMatrix * vec4(transformed, 1.0)).xyz;');

      let frag = s.fragmentShader.replace(
        '#include <common>',
        `#include <common>
uniform float uCut;
${hasHeat ? 'uniform float uHeat;' : ''}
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
  float coreFacing = 0.16 + 0.84 * pow(max(abs(dot(vn, vv)), 0.001), 1.45);
  float t = clamp(uHeat * maniMask * (0.36 + 0.78 * collHot) * coreFacing * mottle, 0.0, 1.0);
  diffuseColor.rgb *= mix(1.0, 0.22, smoothstep(0.10, 0.75, t));
  roughnessFactor = mix(roughnessFactor, 0.62, smoothstep(0.12, 0.82, t) * 0.78);
  vec3 cherry = vec3(0.55, 0.003, 0.0);
  vec3 molten = vec3(2.05, 0.095, 0.001);
  vec3 coreHot = vec3(3.40, 0.82, 0.035);
  vec3 heatCol = mix(cherry, molten, smoothstep(0.22, 0.74, t));
  heatCol = mix(heatCol, coreHot, smoothstep(0.74, 1.0, t));
  totalEmissiveRadiance += heatCol * pow(max(t, 0.001), 1.55);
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
  float t = clamp(uHeat * turbMask * 0.85 * cf, 0.0, 1.0);
  diffuseColor.rgb *= mix(1.0, 0.28, smoothstep(0.12, 0.80, t));
  roughnessFactor = mix(roughnessFactor, 0.68, smoothstep(0.15, 0.85, t) * 0.6);
  vec3 cIron = mix(vec3(0.48, 0.003, 0.0), vec3(1.65, 0.075, 0.001), smoothstep(0.25, 0.96, t));
  totalEmissiveRadiance += cIron * pow(max(t, 0.001), 1.65);
}`
        );
      }

      // Müze kesit yüzeyi: yönlü ışıklandırmalı + anti-aliased 45° teknik tarama deseni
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

  M.setThermal = h => {
    uHeat.value = Math.max(0, Math.min(1.2, h || 0));
  };

  for (const [k, m] of Object.entries(M)) if (m && m.isMaterial) m.name = k;
  return M;
}
