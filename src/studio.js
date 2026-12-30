// Stüdyo görünümü: ışık/pozlama ön ayarları, softbox IBL, arka plan, temas gölgesi ve son renk katmanı.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

export const STUDIOS = {
  giallo: {
    ad: 'Giallo',
    toneMapping: THREE.ACESFilmicToneMapping,
    bgCenter: '#ffcb00',
    bgMid: '#e6ae00',
    bgEdge: '#b88000',
    exposure: 1.02,
    envIntensity: 0.74,
    sunColor: '#fff8ec',
    sunIntensity: 1.62,
    rimColor: '#cfe2ff',
    rimIntensity: 0.68,
    fillColor: '#fff0d8',
    fillIntensity: 0.22,
    hemiSky: '#fff9ed',
    hemiGround: '#8a6206',
    hemiIntensity: 0.30,
    shadowOpacity: 0.34,
    contactOpacity: 0.42,
    contactColor: '#241600',
    bloomStrength: 0.08,
    bloomThreshold: 1.88,
    bloomRadius: 0.34,
    aoIntensity: 0.58,
    vibrance: 0.14,
    sat: 1.06,
    contrast: 1.04,
    vignette: 0.05,
    envFloor: [0.14, 0.10, 0.02],
    envMid: [0.22, 0.21, 0.16],
    envSky: [0.46, 0.46, 0.44],
    cutTone: 1,
  },
  showroom: {
    ad: 'Showroom',
    toneMapping: THREE.AgXToneMapping,
    bgCenter: '#252b36',
    bgMid: '#11151c',
    bgEdge: '#05070a',
    exposure: 1.04,
    envIntensity: 0.92,
    sunColor: '#fff5e4',
    sunIntensity: 1.94,
    rimColor: '#96c4ff',
    rimIntensity: 1.42,
    fillColor: '#96b4e0',
    fillIntensity: 0.24,
    hemiSky: '#adc4e4',
    hemiGround: '#0a0d12',
    hemiIntensity: 0.26,
    shadowOpacity: 0.64,
    contactOpacity: 0.74,
    contactColor: '#000000',
    bloomStrength: 0.18,
    bloomThreshold: 1.68,
    bloomRadius: 0.44,
    aoIntensity: 0.70,
    vibrance: 0.16,
    sat: 1.08,
    contrast: 1.07,
    vignette: 0.16,
    envFloor: [0.015, 0.018, 0.026],
    envMid: [0.08, 0.095, 0.125],
    envSky: [0.20, 0.24, 0.32],
    cutTone: 1,
  },
  atolye: {
    ad: 'Atölye',
    toneMapping: THREE.AgXToneMapping,
    bgCenter: '#f5f7fa',
    bgMid: '#dfe5ed',
    bgEdge: '#b5c0ce',
    exposure: 0.95,
    envIntensity: 0.72,
    sunColor: '#ffffff',
    sunIntensity: 1.52,
    rimColor: '#d9e6ff',
    rimIntensity: 0.58,
    fillColor: '#e8eff7',
    fillIntensity: 0.24,
    hemiSky: '#ffffff',
    hemiGround: '#7d8796',
    hemiIntensity: 0.36,
    shadowOpacity: 0.28,
    contactOpacity: 0.36,
    contactColor: '#1a202c',
    bloomStrength: 0.05,
    bloomThreshold: 2.15,
    bloomRadius: 0.28,
    aoIntensity: 0.60,
    vibrance: 0.12,
    sat: 1.04,
    contrast: 1.04,
    vignette: 0.05,
    envFloor: [0.14, 0.15, 0.17],
    envMid: [0.30, 0.32, 0.35],
    envSky: [0.58, 0.60, 0.64],
    cutTone: 1,
  },
};

// Dithered stüdyo radyal arka plan dokusu (banding olmadan)
export function makeBackdropTex(preset) {
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const cx = size * 0.42;
  const cy = size * 0.44;
  const grad = g.createRadialGradient(cx, cy, size * 0.04, size * 0.5, size * 0.5, size * 0.80);
  grad.addColorStop(0.0, preset.bgCenter);
  grad.addColorStop(0.45, preset.bgMid);
  grad.addColorStop(1.0, preset.bgEdge);
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);

  const img = g.getImageData(0, 0, size, size);
  const d = img.data;
  let s = 15490;
  for (let i = 0; i < d.length; i += 4) {
    s = (s * 16807) % 2147483647;
    const n = ((s / 2147483647) - 0.5) * 2.4;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
  }
  g.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

// Sıcak merkezli, yumuşak kenarlı fotoğrafik softbox dokusu
export function makeSoftboxTex(edgeSoft = 0.28) {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  const smooth = (a, b, x) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  for (let y = 0; y < size; y++) {
    const v = Math.abs((y / (size - 1)) * 2 - 1);
    const fy = 1 - smooth(1 - edgeSoft, 1.0, v);
    for (let x = 0; x < size; x++) {
      const u = Math.abs((x / (size - 1)) * 2 - 1);
      const fx = 1 - smooth(1 - edgeSoft, 1.0, u);
      const core = 0.72 + 0.28 * Math.exp(-(u * u + v * v) * 2.4);
      const val = Math.round(Math.max(0, Math.min(1, fx * fy * core)) * 255);
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = val;
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.LinearSRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

// Keskin metalik cıvata/türbin parlamaları için dairesel parabolik vurgu spotu
export function makeSpotTex() {
  const size = 96;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = (y / (size - 1)) * 2 - 1;
    for (let x = 0; x < size; x++) {
      const u = (x / (size - 1)) * 2 - 1;
      const r2 = u * u + v * v;
      const val = r2 >= 1 ? 0 : Math.round(Math.pow(1 - r2, 1.6) * 255);
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = val;
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.LinearSRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

// Stüdyoya özel otomotiv HDR PMREM ortam haritası
export function buildStudioIBL(pmrem, studioId, preset, softTex, spotTex) {
  const s = new THREE.Scene();

  s.add(new THREE.Mesh(
    new THREE.SphereGeometry(42, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {
        cFloor: { value: new THREE.Vector3(...preset.envFloor) },
        cMid: { value: new THREE.Vector3(...preset.envMid) },
        cSky: { value: new THREE.Vector3(...preset.envSky) },
      },
      vertexShader: 'varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 cFloor, cMid, cSky; varying vec3 p;
        void main(){
          float y = p.y;
          vec3 c = mix(cFloor, cMid, smoothstep(-0.30, 0.22, y));
          c = mix(c, cSky, smoothstep(0.32, 0.98, y));
          gl_FragColor = vec4(c, 1.0);
        }`,
    })
  ));

  const panel = (x, y, z, w, h, col, intensity, black = false, tex = softTex) => {
    const mat = black
      ? new THREE.MeshBasicMaterial({ color: '#040507', side: THREE.DoubleSide })
      : new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(intensity), map: tex, side: THREE.DoubleSide });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    s.add(m);
  };

  if (studioId === 'showroom') {
    // Ferrari Atelier: yüksek kontrastlı ince tepe şeridi, elektrik mavisi kenar ve sıcak egzoz vurgusu
    panel(0, 24, -1, 28, 4.4, '#ffffff', 5.4);
    panel(0, 21, 10, 20, 2.0, '#cfe4ff', 3.4);
    panel(23, 12, -13, 12, 16, '#fff0d6', 3.8);
    panel(-24, 9, -11, 8.5, 18, '#b8d8ff', 3.2);
    panel(15, 6, 25, 18, 3.2, '#ffdfb5', 3.6);
    panel(-16, 7, 23, 3.2, 17, '#8bc2ff', 4.2);
    panel(0, 5, -27, 24, 2.5, '#e8f2ff', 2.8);
    panel(16, 14, 14, 6.5, 6.5, '#ffcca0', 4.0, false, spotTex);
    panel(-14, 16, -8, 5.5, 5.5, '#ffffff', 4.2, false, spotTex);
    // Derin negatif dolgu şeritleri
    panel(25, -1, 6, 14, 18, '#000', 1, true);
    panel(-25, -1, 4, 14, 18, '#000', 1, true);
    panel(0, -17, 0, 38, 38, '#000', 1, true);
  } else if (studioId === 'atolye') {
    // Teknik inceleme atölyesi: geniş nötr gün ışığı tavan bankı ve ikili yan softbox
    panel(0, 23, -3, 32, 11, '#ffffff', 3.8);
    panel(0, 22, 10, 28, 8, '#f4f8ff', 2.8);
    panel(24, 10, -8, 16, 16, '#ffffff', 3.0);
    panel(-24, 10, -8, 16, 16, '#eef4ff', 2.8);
    panel(14, 8, 25, 20, 5.5, '#fffdf8', 2.6);
    panel(-14, 8, 25, 20, 5.5, '#edf4ff', 2.5);
    panel(0, 6, -27, 26, 4.0, '#ffffff', 2.4);
    panel(12, 16, -12, 6, 6, '#ffffff', 3.4, false, spotTex);
    panel(26, -2, 6, 10, 14, '#000', 1, true);
    panel(-26, -2, 6, 10, 14, '#000', 1, true);
    panel(0, -18, 0, 34, 34, '#000', 1, true);
  } else {
    // Giallo: çift geniş otomotiv şerit ışığı + dengeli sıcak/soğuk kontrast
    panel(0, 23, -1, 27, 6.8, '#ffffff', 4.6);
    panel(0, 22, 9.5, 23, 2.8, '#fff5e6', 3.1);
    panel(22, 11, -13, 14, 16, '#fff4e0', 3.8);
    panel(-25, 9, -11, 10, 19, '#d6e7ff', 3.0);
    panel(14, 7, 25, 18, 3.8, '#fff0d8', 3.3);
    panel(-16, 6, 23, 3.6, 15, '#d9e8ff', 3.1);
    panel(0, 5, -27, 24, 2.8, '#ffffff', 2.6);
    panel(15, 15, -10, 6.0, 6.0, '#fff9eb', 4.2, false, spotTex);
    panel(-15, 13, 14, 5.5, 5.5, '#e8f1ff', 3.4, false, spotTex);
    panel(26, -1, 6, 11, 17, '#000', 1, true);
    panel(-26, -1, 4, 11, 17, '#000', 1, true);
    panel(0, -18, 0, 35, 35, '#000', 1, true);
  }

  const rt = pmrem.fromScene(s, 0.008);
  s.traverse(o => {
    if (o.isMesh) {
      o.geometry.dispose();
      o.material.dispose();
    }
  });
  return rt;
}

// Çok loblu eliptik motor izi temas gölgesi (kuru karter + çift turbo + arka egzoz)
export function makeContactShadowTex(colorHex) {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const col = new THREE.Color(colorHex);
  const rgb = `${Math.round(col.r * 255)},${Math.round(col.g * 255)},${Math.round(col.b * 255)}`;

  const drawLobe = (cx, cy, rx, ry, alpha) => {
    g.save();
    g.translate(cx, cy);
    g.scale(rx, ry);
    const grad = g.createRadialGradient(0, 0, 0.05, 0, 0, 1.0);
    grad.addColorStop(0.0, `rgba(${rgb}, ${alpha})`);
    grad.addColorStop(0.45, `rgba(${rgb}, ${alpha * 0.55})`);
    grad.addColorStop(0.78, `rgba(${rgb}, ${alpha * 0.16})`);
    grad.addColorStop(1.0, `rgba(${rgb}, 0.0)`);
    g.fillStyle = grad;
    g.beginPath();
    g.arc(0, 0, 1.0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  };

  // Ana blok / kuru karter yoğun çekirdeği
  drawLobe(256, 236, 136, 178, 0.86);
  // İki yandaki turbo ve manifold penumbrası
  drawLobe(148, 258, 92, 118, 0.44);
  drawLobe(364, 258, 92, 118, 0.44);
  // Arka MGU-K / katalizör yumuşak izi
  drawLobe(256, 355, 118, 102, 0.36);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Tek geçişli birleşik çıkış katmanı: Tone Mapping + sRGB + FidelityFX CAS + Vibrance + Contrast + IGN Dither
export class FinalPostPass extends Pass {
  constructor() {
    super();
    this.needsSwap = false;
    this.isOutputPass = true;
    this._toneMapping = null;
    this._outputColorSpace = null;
    this.uniforms = {
      tDiffuse: { value: null },
      toneMappingExposure: { value: 1.0 },
      uResolution: { value: new THREE.Vector2(1, 1) },
      uSharp: { value: 0.34 },
      uVignette: { value: 0.05 },
      uVibrance: { value: 0.14 },
      uSat: { value: 1.06 },
      uContrast: { value: 1.04 },
    };
    this.material = new THREE.RawShaderMaterial({
      name: 'FinalPostShader',
      uniforms: this.uniforms,
      vertexShader: `
        precision highp float;
        uniform mat4 modelViewMatrix;
        uniform mat4 projectionMatrix;
        attribute vec3 position;
        attribute vec2 uv;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        precision highp float;
        uniform sampler2D tDiffuse;
        uniform vec2 uResolution;
        uniform float uSharp;
        uniform float uVignette;
        uniform float uVibrance;
        uniform float uSat;
        uniform float uContrast;
        varying vec2 vUv;

        #include <tonemapping_pars_fragment>
        #include <colorspace_pars_fragment>

        vec3 safeHdr(vec3 v) {
          if (!(v.r >= 0.0 && v.r < 60000.0)) v.r = 0.0;
          if (!(v.g >= 0.0 && v.g < 60000.0)) v.g = 0.0;
          if (!(v.b >= 0.0 && v.b < 60000.0)) v.b = 0.0;
          return v;
        }

        vec3 tonemapSRGB(vec3 hdr) {
          vec3 c = safeHdr(hdr);
          #ifdef AGX_TONE_MAPPING
            c = AgXToneMapping(c);
          #elif defined(ACES_FILMIC_TONE_MAPPING)
            c = ACESFilmicToneMapping(c);
          #elif defined(NEUTRAL_TONE_MAPPING)
            c = NeutralToneMapping(c);
          #elif defined(CINEON_TONE_MAPPING)
            c = CineonToneMapping(c);
          #elif defined(REINHARD_TONE_MAPPING)
            c = ReinhardToneMapping(c);
          #elif defined(LINEAR_TONE_MAPPING)
            c = LinearToneMapping(c);
          #elif defined(CUSTOM_TONE_MAPPING)
            c = CustomToneMapping(c);
          #endif
          #ifdef SRGB_TRANSFER
            c = sRGBTransferOETF(vec4(clamp(c, 0.0, 1.0), 1.0)).rgb;
          #endif
          return clamp(c, 0.0, 1.0);
        }

        float ign(vec2 p) {
          return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
        }

        void main() {
          vec3 e = tonemapSRGB(texture2D(tDiffuse, vUv).rgb);
          vec3 col = e;

          // AMD FidelityFX CAS (halo yapmayan kontrast-uyarlı mikro-keskinleştirme)
          if (uSharp > 0.001) {
            vec2 px = 1.0 / max(uResolution, vec2(1.0));
            vec3 b = tonemapSRGB(texture2D(tDiffuse, vUv + vec2(0.0, -px.y)).rgb);
            vec3 d = tonemapSRGB(texture2D(tDiffuse, vUv + vec2(-px.x, 0.0)).rgb);
            vec3 f = tonemapSRGB(texture2D(tDiffuse, vUv + vec2(px.x, 0.0)).rgb);
            vec3 h = tonemapSRGB(texture2D(tDiffuse, vUv + vec2(0.0, px.y)).rgb);

            vec3 mnRGB = min(min(min(d, e), min(f, b)), h);
            vec3 mxRGB = max(max(max(d, e), max(f, b)), h);
            vec3 amp = clamp(min(mnRGB, 1.0 - mxRGB) / max(mxRGB, vec3(1e-4)), 0.0, 1.0);
            amp = sqrt(amp);
            float peak = -1.0 / mix(8.0, 5.0, clamp(uSharp, 0.0, 1.0));
            vec3 w = amp * peak;
            vec3 rcpW = 1.0 / (1.0 + 4.0 * w);
            col = clamp((b * w + d * w + f * w + h * w + e) * rcpW, 0.0, 1.0);
          }

          // Kontrollü filmik kontrast + algısal vibrance (aşırı doygunluk olmadan Ferrari renkleri)
          col = clamp((col - 0.5) * uContrast + 0.5, 0.0, 1.0);
          float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
          float maxC = max(col.r, max(col.g, col.b));
          float minC = min(col.r, min(col.g, col.b));
          float curSat = maxC - minC;
          float vibBoost = 1.0 + uVibrance * (1.0 - clamp(curSat * 1.4, 0.0, 1.0));
          col = clamp(mix(vec3(luma), col, uSat * vibBoost), 0.0, 1.0);

          if (uVignette > 0.001) {
            vec2 q = vUv - 0.5;
            float vig = 1.0 - dot(q, q) * uVignette * 2.2;
            col *= clamp(vig, 0.84, 1.0);
          }

          // Interleaved Gradient Noise üçgen-PDF 8-bit dither
          float r1 = ign(gl_FragCoord.xy);
          float r2 = ign(gl_FragCoord.xy + vec2(47.0, 17.0));
          float dither = (r1 + r2 - 1.0) / 255.0;
          gl_FragColor = vec4(clamp(col + dither, 0.0, 1.0), 1.0);
        }`,
      depthTest: false,
      depthWrite: false,
    });
    this._fsQuad = new FullScreenQuad(this.material);
  }

  render(renderer, writeBuffer, readBuffer) {
    this.uniforms.tDiffuse.value = readBuffer.texture;
    this.uniforms.toneMappingExposure.value = renderer.toneMappingExposure;

    if (this._outputColorSpace !== renderer.outputColorSpace || this._toneMapping !== renderer.toneMapping) {
      this._outputColorSpace = renderer.outputColorSpace;
      this._toneMapping = renderer.toneMapping;
      const defs = {};
      if (THREE.ColorManagement.getTransfer(this._outputColorSpace) === THREE.SRGBTransfer) defs.SRGB_TRANSFER = '';
      if (this._toneMapping === THREE.AgXToneMapping) defs.AGX_TONE_MAPPING = '';
      else if (this._toneMapping === THREE.ACESFilmicToneMapping) defs.ACES_FILMIC_TONE_MAPPING = '';
      else if (this._toneMapping === THREE.NeutralToneMapping) defs.NEUTRAL_TONE_MAPPING = '';
      else if (this._toneMapping === THREE.CineonToneMapping) defs.CINEON_TONE_MAPPING = '';
      else if (this._toneMapping === THREE.ReinhardToneMapping) defs.REINHARD_TONE_MAPPING = '';
      else if (this._toneMapping === THREE.LinearToneMapping) defs.LINEAR_TONE_MAPPING = '';
      else if (this._toneMapping === THREE.CustomToneMapping) defs.CUSTOM_TONE_MAPPING = '';
      this.material.defines = defs;
      this.material.needsUpdate = true;
    }

    if (this.renderToScreen) {
      renderer.setRenderTarget(null);
      this._fsQuad.render(renderer);
    } else {
      renderer.setRenderTarget(writeBuffer);
      this._fsQuad.render(renderer);
    }
  }

  dispose() {
    this.material.dispose();
    this._fsQuad.dispose();
  }
}
