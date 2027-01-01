// Stüdyo görünümü: ışık/pozlama ön ayarları, analitik softbox IBL, arka plan, gerçek izli temas gölgesi ve son renk katmanı.
import * as THREE from 'three';

// envZemin/envDuvar/envTavan: yansımadaki sonsuz fonun ışıması (lineer). yerelIsik: hacim alanındaki komşu parça yansımasının tonu.
export const STUDIOS = {
  giallo: {
    ad: 'Giallo',
    toneMapping: THREE.NeutralToneMapping,
    bgCenter: '#ffd514', bgMid: '#fbc200', bgEdge: '#c99000',
    exposure: 1.0, envIntensity: 0.92,
    sunColor: '#fff4e2', sunIntensity: 1.55,
    rimColor: '#e4edff', rimIntensity: 0.55,
    fillColor: '#fff0d8', fillIntensity: 0.25,
    hemiSky: '#fffaf0', hemiGround: '#a87400', hemiIntensity: 0.22,
    shadowOpacity: 0.30, contactOpacity: 0.78, contactColor: '#2b1500',
    bloomStrength: 0.07, bloomThreshold: 1.6, bloomRadius: 0.40,
    aoIntensity: 0.62, vibrance: 0.04, sat: 1.0, contrast: 1.02, vignette: 0.06,
    envZemin: [0.55, 0.375, 0.045], envDuvar: [0.50, 0.475, 0.41], envTavan: [0.15, 0.155, 0.165],
    yerelIsik: [0.95, 0.90, 0.80],
    cutTone: 1,
  },
  showroom: {
    ad: 'Showroom',
    toneMapping: THREE.AgXToneMapping,
    bgCenter: '#2a303b', bgMid: '#12161d', bgEdge: '#05070a',
    exposure: 1.12, envIntensity: 1.0,
    sunColor: '#fff2dd', sunIntensity: 2.0,
    rimColor: '#a8ceff', rimIntensity: 1.6,
    fillColor: '#96b4e0', fillIntensity: 0.22,
    hemiSky: '#adc4e4', hemiGround: '#0a0d12', hemiIntensity: 0.16,
    shadowOpacity: 0.60, contactOpacity: 0.90, contactColor: '#000000',
    bloomStrength: 0.16, bloomThreshold: 1.5, bloomRadius: 0.46,
    aoIntensity: 0.70, vibrance: 0.16, sat: 1.10, contrast: 1.10, vignette: 0.16,
    envZemin: [0.020, 0.024, 0.032], envDuvar: [0.085, 0.10, 0.135], envTavan: [0.045, 0.055, 0.075],
    yerelIsik: [0.42, 0.46, 0.54],
    cutTone: 1,
  },
  atolye: {
    ad: 'Atölye',
    toneMapping: THREE.NeutralToneMapping,
    bgCenter: '#f3f5f8', bgMid: '#dce2ea', bgEdge: '#adb8c6',
    exposure: 0.96, envIntensity: 0.90,
    sunColor: '#ffffff', sunIntensity: 1.45,
    rimColor: '#e4edff', rimIntensity: 0.55,
    fillColor: '#eef3fa', fillIntensity: 0.25,
    hemiSky: '#ffffff', hemiGround: '#8d97a6', hemiIntensity: 0.26,
    shadowOpacity: 0.24, contactOpacity: 0.66, contactColor: '#141a24',
    bloomStrength: 0.04, bloomThreshold: 1.8, bloomRadius: 0.30,
    aoIntensity: 0.62, vibrance: 0.06, sat: 1.02, contrast: 1.02, vignette: 0.05,
    envZemin: [0.44, 0.47, 0.51], envDuvar: [0.42, 0.44, 0.48], envTavan: [0.24, 0.25, 0.27],
    yerelIsik: [0.92, 0.94, 0.98],
    cutTone: 1,
  },
};

// Softbox listesi: [yön(x,y,z), yarım en, yarım boy, kenar yumuşaklığı, renk, şiddet, boyuna geçiş]. Birim: 1 = 45°.
// Boyuna geçiş, silindir üstündeki parlamanın bir uçtan sönmesini sağlar (düz beyaz şerit yerine fotoğraf ışığı).
const KUTULAR = {
  giallo: [
    [[0.10, 1.0, -0.10], 1.15, 0.50, 0.34, '#fffaf2', 3.3, 0.30],
    [[1.0, 0.62, 0.42], 0.46, 0.62, 0.30, '#fff3e0', 2.3, 0.45],
    [[-1.0, 0.50, -0.30], 0.36, 0.80, 0.26, '#e6efff', 2.0, 0.40],
    [[0.52, 0.30, -1.0], 0.62, 0.40, 0.28, '#fff6e8', 1.9, 0.50],
    [[-0.40, 0.34, 1.0], 0.70, 0.24, 0.20, '#f2f6ff', 1.9, 0.35],
    [[0.85, 0.10, 1.0], 0.10, 0.85, 0.09, '#ffffff', 2.4, 0.30],
    [[-0.95, 0.12, 0.85], 0.09, 0.80, 0.08, '#eef4ff', 2.0, 0.30],
  ],
  showroom: [
    [[0.05, 1.0, -0.05], 1.25, 0.15, 0.12, '#ffffff', 7.5, 0.20],
    [[0.10, 1.0, 0.62], 1.00, 0.07, 0.06, '#dcebff', 5.0, 0.20],
    [[1.0, 0.45, 0.30], 0.22, 0.75, 0.16, '#ffe9cb', 4.2, 0.55],
    [[-1.0, 0.40, -0.20], 0.20, 0.90, 0.14, '#a9d0ff', 4.6, 0.50],
    [[0.45, 0.20, -1.0], 0.75, 0.10, 0.09, '#fff0dc', 4.0, 0.30],
    [[-0.50, 0.25, 1.0], 0.12, 0.75, 0.10, '#9ccaff', 4.4, 0.40],
    [[0.80, 0.15, 1.0], 0.08, 0.80, 0.07, '#ffd9b0', 4.0, 0.40],
  ],
  atolye: [
    [[0.0, 1.0, -0.12], 1.35, 0.34, 0.20, '#ffffff', 3.2, 0.15],
    [[0.0, 1.0, 0.75], 1.25, 0.20, 0.14, '#f7faff', 2.6, 0.15],
    [[1.0, 0.45, 0.10], 0.60, 0.55, 0.26, '#ffffff', 1.9, 0.30],
    [[-1.0, 0.45, 0.10], 0.60, 0.55, 0.26, '#f1f6ff', 1.8, 0.30],
    [[0.30, 0.25, -1.0], 0.80, 0.34, 0.22, '#ffffff', 1.7, 0.30],
    [[-0.20, 0.28, 1.0], 0.80, 0.28, 0.20, '#ffffff', 1.7, 0.30],
  ],
};

// Titreşimli (bantsız) sonsuz fon: üstte hafif sönen duvar, ortada ışık havuzu
export function makeBackdropTex(preset) {
  const w = 512, h = 512, c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'), lin = x => new THREE.Color(x), A = lin(preset.bgCenter), B = lin(preset.bgMid), C = lin(preset.bgEdge), img = g.createImageData(w, h), d = img.data, q = new THREE.Color();
  let s = 15490; const yum = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = x / w - .47, v = y / h - .55, r = Math.hypot(u * 1.05, v * (v < 0 ? 1.0 : 1.22));
    q.copy(A).lerp(B, yum(0.02, .46, r)).lerp(C, yum(.34, .86, r) * .92); q.convertLinearToSRGB();
    const i = (y * w + x) * 4; s = (s * 16807) % 2147483647; const n = (s / 2147483647 - .5) * 2.2;
    d[i] = q.r * 255 + n; d[i + 1] = q.g * 255 + n; d[i + 2] = q.b * 255 + n; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false; return tex;
}

// Eski arayüz korunur (render.js bu iki dokuyu kurup buildStudioIBL'e verir); analitik gökkubbe bunlara ihtiyaç duymaz.
const birPiksel = () => { const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); t.needsUpdate = true; return t; };
export const makeSoftboxTex = birPiksel;
export const makeSpotTex = birPiksel;

// Stüdyo ortam haritası: fon renginde aydınlık zemin, orta tonlu duvar, geçişli softbox'lar. Metalin orta tonu buradan gelir.
export function buildStudioIBL(pmrem, studioId, preset) {
  const f = x => Number(x).toFixed(4), v3 = a => `vec3(${a.map(f).join(',')})`;
  const kutu = (KUTULAR[studioId] || KUTULAR.giallo).map(([n, w, h, s, c, k, gr]) => { const q = new THREE.Color(c); return `c += kutu(d, normalize(${v3(n)}), vec2(${f(w)},${f(h)}), ${f(s)}, ${v3([q.r * k, q.g * k, q.b * k])}, ${f(gr)});`; }).join('\n');
  const s = new THREE.Scene(), geo = new THREE.SphereGeometry(42, 48, 32);
  const mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 p;
      vec3 kutu(vec3 d, vec3 n, vec2 b, float s, vec3 col, float gr) {
        float k = dot(d, n); if (k < 0.05) return vec3(0.0);
        vec3 up = abs(n.y) > 0.9 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0), r = normalize(cross(up, n)), u = cross(n, r), q = d / k;
        vec2 a = vec2(dot(q, r), dot(q, u)), e = smoothstep(b + s * 0.5, b - s * 0.5, abs(a));
        return col * (e.x * e.y * (1.0 + gr * clamp(a.y / b.y, -1.0, 1.0)) * (1.0 - 0.22 * dot(a / b, a / b) * 0.5));
      }
      void main(){
        vec3 d = normalize(p);
        vec3 c = mix(${v3(preset.envZemin)}, ${v3(preset.envDuvar)}, smoothstep(-0.46, -0.08, d.y));
        c = mix(c, ${v3(preset.envTavan)}, smoothstep(0.12, 0.80, d.y));
        c *= mix(1.0, 0.72, smoothstep(-0.35, -1.0, d.y));
        ${kutu}
        gl_FragColor = vec4(c, 1.0);
      }` });
  s.add(new THREE.Mesh(geo, mat));
  const rt = pmrem.fromScene(s, 0.004);
  geo.dispose(); mat.dispose();
  return rt;
}

// ---------- Temas gölgesi: motorun gerçek izinden (hacim alanı) ----------
// Düzlem render.js'te 1400 x 1750 mm, merkez z = 85 mm. Hacim kurulana kadar boş durur.
const TW = 140, TH = 175, TX = -700, TZ = 85 - 875; let sonIz = null; const temasDokulari = [];
function izBoya(o) {
  const c = o.tuval, g = c.getContext('2d'), k = document.createElement('canvas'); k.width = TW; k.height = TH;
  const kg = k.getContext('2d'), im = kg.createImageData(TW, TH), q = o.renk;
  for (let i = 0; i < TW * TH; i++) { im.data[i * 4] = q[0]; im.data[i * 4 + 1] = q[1]; im.data[i * 4 + 2] = q[2]; im.data[i * 4 + 3] = sonIz ? sonIz[i] * 255 : 0; }
  kg.putImageData(im, 0, 0); g.clearRect(0, 0, c.width, c.height); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(k, 0, 0, c.width, c.height); o.tex.needsUpdate = true;
}
export function makeContactShadowTex(colorHex) {
  const c = document.createElement('canvas'); c.width = 280; c.height = 350; const col = new THREE.Color(colorHex).convertLinearToSRGB();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; const o = { tuval: c, tex, renk: [col.r * 255, col.g * 255, col.b * 255] };
  temasDokulari.push(o); izBoya(o); return tex;
}
// Zemin noktasının üstündeki voksel dilimleri: alçak dilim keskin ve koyu, yüksek dilim geniş ve soluk iz bırakır
export function temasGolgesiYaz(veri, [NX, NY, NZ], MIN, VX, zemin) {
  const acik = new Float32Array(TW * TH).fill(1), A = new Float32Array(TW * TH), T = new Float32Array(TW * TH);
  const dilim = [[0, 30], [30, 80], [80, 150], [150, 240], [240, 360], [360, 560]];
  for (const [h0, h1] of dilim) {
    A.fill(0); const y0 = Math.max(0, Math.floor((zemin + h0 - MIN[1]) / VX)), y1 = Math.min(NY, Math.ceil((zemin + h1 - MIN[1]) / VX)); if (y1 <= y0) continue;
    for (let z = 0; z < NZ; z++) for (let x = 0; x < NX; x++) { let m = 0; for (let y = y0; y < y1; y++) { const a = veri[(x + NX * (y + NY * z)) * 4 + 3]; if (a > m) m = a; }
      if (!m) continue; const tx = Math.round((MIN[0] + (x + .5) * VX - TX) / 10), tz = Math.round((MIN[2] + (z + .5) * VX - TZ) / 10); if (tx >= 0 && tz >= 0 && tx < TW && tz < TH) A[tz * TW + tx] = m / 255; }
    const hm = (h0 + h1) / 2, r = Math.max(1, Math.round(hm / 10 * .62)), g = 1 / (1 + (hm / 250) ** 2) * .86;
    for (let p = 0; p < 2; p++) for (const yatay of [1, 0]) { const n = yatay ? TW : TH, m = yatay ? TH : TW, ad = yatay ? 1 : TW, sr = yatay ? TW : 1, k = 1 / (2 * r + 1);
      for (let j = 0; j < m; j++) { let s = 0; const o = j * sr; for (let i = 0; i <= Math.min(r, n - 1); i++) s += A[o + i * ad]; for (let i = 0; i < n; i++) { T[o + i * ad] = s * k; if (i + r + 1 < n) s += A[o + (i + r + 1) * ad]; if (i - r >= 0) s -= A[o + (i - r) * ad]; } } A.set(T); }
    for (let i = 0; i < acik.length; i++) acik[i] *= 1 - g * Math.min(1, A[i]);
  }
  sonIz = acik.map((v, i) => { const x = i % TW, z = i / TW | 0, k = Math.min(1, Math.min(x, TW - 1 - x, z, TH - 1 - z) / 12); return Math.pow(1 - v, 1.15) * k; });
  temasDokulari.forEach(izBoya);
}
