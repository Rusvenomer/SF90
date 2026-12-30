// Stüdyo aydınlatma, fotoğrafik softbox IBL, arka plan ve WebGL2 HDR post-processing hattı.
// Studio-differentiated IBL + multi-bounce renkli ClipAwareGTAOPass (kamera önbellekli) +
// soft-knee UnrealBloomPass + birleşik FinalPostPass (ToneMap + FidelityFX CAS + Vibrance + IGN dither).
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { CLIP } from './materials.js';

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

export const QUALITIES = {
  ultra: { ad: 'Ultra', useComposer: true, aoScale: 0.72, maxAoWidth: 1440, aoSamples: 16, pdSamples: 10, msaa: 4, shadowSize: 4096, maxDpr: 2.0, sharp: 0.34 },
  yuksek: { ad: 'Yüksek', useComposer: true, aoScale: 0.55, maxAoWidth: 960, aoSamples: 12, pdSamples: 8, msaa: 2, shadowSize: 2048, maxDpr: 1.5, sharp: 0.28 },
  performans: { ad: 'Performans', useComposer: false, aoScale: 0, maxAoWidth: 0, aoSamples: 0, pdSamples: 0, msaa: 0, shadowSize: 2048, maxDpr: 1.25, sharp: 0 },
};

// Dithered stüdyo radyal arka plan dokusu (banding olmadan)
function makeBackdropTex(preset) {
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
function makeSoftboxTex(edgeSoft = 0.28) {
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
function makeSpotTex() {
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
function buildStudioIBL(pmrem, studioId, preset, softTex, spotTex) {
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
function makeContactShadowTex(colorHex) {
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

// Çok sıçramalı (multi-bounce) renkli AO + HDR koruma + kamera önbellekli özel GTAOPass
class ClipAwareGTAOPass extends GTAOPass {
  constructor(scene, camera, width, height) {
    super(scene, camera, width, height);
    this.aoScale = 0.72;
    this.maxAoWidth = 1440;
    this.clipMode = 'tam';
    this._noGtaoCache = [];
    this._clipped = [];
    this._unclipped = [];
    this._aoDirty = true;
    this._aoCached = false;
    this._camSig = new Float32Array(20);
    this._normUnclipped = new THREE.MeshNormalMaterial({ blending: THREE.NoBlending, side: THREE.FrontSide });
    this._normClipped = new THREE.MeshNormalMaterial({ blending: THREE.NoBlending, side: THREE.DoubleSide, clippingPlanes: [CLIP] });

    // GTAO NaN koruması (cosHorizons sınır aşımında sqrt negatif değerini önler)
    this.gtaoMaterial.fragmentShader = this.gtaoMaterial.fragmentShader.replace(
      'vec2 sinHorizons = sqrt(1. - cosHorizons * cosHorizons);',
      'cosHorizons = clamp(cosHorizons, -1.0, 1.0); vec2 sinHorizons = sqrt(max(vec2(0.0), 1.0 - cosHorizons * cosHorizons));'
    );
    this.gtaoMaterial.needsUpdate = true;

    // Three.js r185 PoissonDenoiseShader içindeki bozuk 2x2 döndürme matrisi düzeltmesi
    this.pdMaterial.fragmentShader = this.pdMaterial.fragmentShader.replace(
      'mat2 rotationMatrix = mat2(noiseVec.x, -noiseVec.y, noiseVec.x, noiseVec.y);',
      'mat2 rotationMatrix = mat2(noiseVec.y, -noiseVec.x, noiseVec.x, noiseVec.y);'
    );
    this.pdMaterial.needsUpdate = true;

    // Tek geçişte Jimenez multi-bounce renkli AO + HDR emissive/parlama koruması
    this._compositeMaterial = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: null },
        tAO: { value: null },
        uIntensity: { value: 0.6 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform sampler2D tScene;
        uniform sampler2D tAO;
        uniform float uIntensity;
        varying vec2 vUv;
        void main() {
          vec4 sceneTex = texture2D(tScene, vUv);
          vec3 col = sceneTex.rgb;
          if (!(col.r >= 0.0 && col.r < 60000.0)) col.r = 0.0;
          if (!(col.g >= 0.0 && col.g < 60000.0)) col.g = 0.0;
          if (!(col.b >= 0.0 && col.b < 60000.0)) col.b = 0.0;
          float ao = clamp(texture2D(tAO, vUv).r, 0.0, 1.0);
          // Jimenez multi-bounce colored AO (koyu köşelerde çamur yerine sıcak yansıma)
          vec3 albedoProxy = clamp(col / (1.0 + col), 0.0, 1.0);
          vec3 a = 2.0404 * albedoProxy - 0.3324;
          vec3 b = -4.7951 * albedoProxy + 0.6417;
          vec3 c = 2.7552 * albedoProxy + 0.6903;
          vec3 mbAO = max(vec3(ao), ((ao * a + b) * ao + c) * ao);
          float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
          float hdrProtect = 1.0 - smoothstep(0.95, 2.6, luma);
          vec3 factor = mix(vec3(1.0), mbAO, uIntensity * (0.22 + 0.78 * hdrProtect));
          gl_FragColor = vec4(col * factor, sceneTex.a);
        }`,
      blending: THREE.NoBlending,
      depthTest: false,
      depthWrite: false,
    });
  }

  markDirty() {
    this._aoDirty = true;
  }

  setSize(width, height) {
    let w = Math.max(1, Math.round(width * this.aoScale));
    let h = Math.max(1, Math.round(height * this.aoScale));
    if (this.maxAoWidth > 0 && w > this.maxAoWidth) {
      const s = this.maxAoWidth / w;
      w = this.maxAoWidth;
      h = Math.max(1, Math.round(h * s));
    }
    super.setSize(w, h);
    this._aoDirty = true;
  }

  _checkCameraUnchanged() {
    const mw = this.camera.matrixWorld.elements;
    const pm = this.camera.projectionMatrix.elements;
    const sig = this._camSig;
    let same = true;
    for (let i = 0; i < 16; i++) {
      if (Math.abs(mw[i] - sig[i]) > 1e-5) { same = false; break; }
    }
    if (same) {
      if (Math.abs(pm[0] - sig[16]) > 1e-5 || Math.abs(pm[5] - sig[17]) > 1e-5 ||
          Math.abs(pm[8] - sig[18]) > 1e-5 || Math.abs(pm[9] - sig[19]) > 1e-5) {
        same = false;
      }
    }
    if (!same) {
      for (let i = 0; i < 16; i++) sig[i] = mw[i];
      sig[16] = pm[0]; sig[17] = pm[5]; sig[18] = pm[8]; sig[19] = pm[9];
    }
    return same;
  }

  _overrideVisibility() {
    const cache = this._visibilityCache;
    this._noGtaoCache.length = 0;

    const visit = obj => {
      if (!obj.visible) return;
      if (obj.userData?.noGtao) {
        obj.visible = false;
        this._noGtaoCache.push(obj);
        return;
      }
      if (obj.isPoints || obj.isLine || obj.isLine2) {
        obj.visible = false;
        cache.push(obj);
        return;
      }
      if (obj.isMesh && obj.material && obj.material.transparent && obj.material.opacity < 0.5) {
        obj.visible = false;
        this._noGtaoCache.push(obj);
        return;
      }
      const ch = obj.children;
      for (let i = 0; i < ch.length; i++) visit(ch[i]);
    };
    visit(this.scene);
  }

  _restoreVisibility() {
    super._restoreVisibility();
    for (let i = 0; i < this._noGtaoCache.length; i++) {
      this._noGtaoCache[i].visible = true;
    }
    this._noGtaoCache.length = 0;
  }

  _renderOverride(renderer, overrideMaterial, renderTarget, clearColor, clearAlpha) {
    if (this.clipMode !== 'kesit') {
      super._renderOverride(renderer, this._normUnclipped, renderTarget, clearColor, clearAlpha);
      return;
    }

    renderer.getClearColor(this._originalClearColor);
    const originalClearAlpha = renderer.getClearAlpha();
    const originalAutoClear = renderer.autoClear;
    const clipped = this._clipped;
    const unclipped = this._unclipped;
    clipped.length = 0;
    unclipped.length = 0;

    this.scene.traverseVisible(obj => {
      if (!obj.isMesh) return;
      const mat = obj.material;
      const hasClip = mat && Array.isArray(mat.clippingPlanes) && mat.clippingPlanes.length > 0;
      if (hasClip) clipped.push(obj);
      else unclipped.push(obj);
    });

    renderer.setRenderTarget(renderTarget);
    renderer.autoClear = false;
    renderer.setClearColor(clearColor ?? 0x7777ff);
    renderer.setClearAlpha(clearAlpha ?? 1.0);
    renderer.clear();

    for (let i = 0; i < clipped.length; i++) clipped[i].visible = false;
    this.scene.overrideMaterial = this._normUnclipped;
    renderer.render(this.scene, this.camera);

    for (let i = 0; i < clipped.length; i++) clipped[i].visible = true;
    for (let i = 0; i < unclipped.length; i++) unclipped[i].visible = false;
    this.scene.overrideMaterial = this._normClipped;
    renderer.render(this.scene, this.camera);

    for (let i = 0; i < unclipped.length; i++) unclipped[i].visible = true;
    this.scene.overrideMaterial = null;
    renderer.autoClear = originalAutoClear;
    renderer.setClearColor(this._originalClearColor);
    renderer.setClearAlpha(originalClearAlpha);
  }

  render(renderer, writeBuffer, readBuffer) {
    const camSame = this._checkCameraUnchanged();
    const needCompute = !this._aoCached || this._aoDirty || this.clipMode !== 'tam' || !camSame;

    if (needCompute) {
      if (this._renderGBuffer) {
        this._overrideVisibility();
        this._renderOverride(renderer, this.normalMaterial, this.normalRenderTarget, 0x7777ff, 1.0);
        this._restoreVisibility();
      }
      this.gtaoMaterial.uniforms.cameraNear.value = this.camera.near;
      this.gtaoMaterial.uniforms.cameraFar.value = this.camera.far;
      this.gtaoMaterial.uniforms.cameraProjectionMatrix.value.copy(this.camera.projectionMatrix);
      this.gtaoMaterial.uniforms.cameraProjectionMatrixInverse.value.copy(this.camera.projectionMatrixInverse);
      this.gtaoMaterial.uniforms.cameraWorldMatrix.value.copy(this.camera.matrixWorld);
      this._renderPass(renderer, this.gtaoMaterial, this.gtaoRenderTarget, 0xffffff, 1.0);

      this.pdMaterial.uniforms.cameraProjectionMatrixInverse.value.copy(this.camera.projectionMatrixInverse);
      this._renderPass(renderer, this.pdMaterial, this.pdRenderTarget, 0xffffff, 1.0);

      this._aoCached = true;
      this._aoDirty = false;
    }

    // Tek geçişli birleştirme (eski 2-pass copy+blend yerine)
    this._compositeMaterial.uniforms.tScene.value = readBuffer.texture;
    this._compositeMaterial.uniforms.tAO.value = this.pdRenderTarget.texture;
    this._compositeMaterial.uniforms.uIntensity.value = this.blendIntensity;
    this._renderPass(renderer, this._compositeMaterial, this.renderToScreen ? null : writeBuffer);
  }

  dispose() {
    super.dispose();
    this._normUnclipped.dispose();
    this._normClipped.dispose();
    this._compositeMaterial.dispose();
  }
}

// Tek geçişli birleşik çıkış katmanı: Tone Mapping + sRGB + FidelityFX CAS + Vibrance + Contrast + IGN Dither
class FinalPostPass extends Pass {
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

function detectSoftwareWebGL(renderer) {
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const info = (ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '') || gl.getParameter(gl.RENDERER) || '';
    return /swiftshader|llvmpipe|software|mesa offscreen|basic render/i.test(String(info));
  } catch {
    return false;
  }
}

export function createRenderSystem(host, { preserve = false, pixelRatio, studio = 'giallo', quality = 'auto' } = {}) {
  let studioId = STUDIOS[studio] ? studio : 'giallo';

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: preserve,
    powerPreference: 'high-performance',
  });
  const isSoftware = detectSoftwareWebGL(renderer);
  let qualityId = QUALITIES[quality] ? quality : (isSoftware ? 'performans' : 'ultra');
  renderer.localClippingEnabled = true;
  renderer.toneMapping = STUDIOS[studioId].toneMapping ?? THREE.AgXToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.5, 200);

  // Sıkılaştırılmış gölge frustumu (motor merkezine odaklı yüksek gölge teksel yoğunluğu)
  const sun = new THREE.DirectionalLight('#fff8ec', 1.62);
  sun.position.set(9, 15.5, -8.5);
  sun.target.position.set(0, 1.0, 1.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(QUALITIES[qualityId].shadowSize, QUALITIES[qualityId].shadowSize);
  Object.assign(sun.shadow.camera, { left: -6.8, right: 6.8, top: 6.8, bottom: -6.8, near: 4, far: 30 });
  sun.shadow.bias = -0.00022;
  sun.shadow.normalBias = 0.014;
  sun.shadow.radius = 2.6;
  scene.add(sun);
  scene.add(sun.target);

  const rim = new THREE.DirectionalLight('#cfe2ff', 0.68);
  rim.position.set(-10, 8.5, 11);
  scene.add(rim);

  const fill = new THREE.DirectionalLight('#fff0d8', 0.22);
  fill.position.set(-8, 4.5, -9);
  scene.add(fill);

  const hemi = new THREE.HemisphereLight('#fff9ed', '#8a6206', 0.30);
  scene.add(hemi);

  // Çift katmanlı zemin gölgesi: çok loblu motor izi + gerçek dökülen gölge
  const floorGroup = new THREE.Group();
  floorGroup.name = 'studio-floor';
  floorGroup.userData.noGtao = true;

  const contactMat = new THREE.MeshBasicMaterial({
    transparent: true,
    depthWrite: false,
    opacity: STUDIOS[studioId].contactOpacity,
  });
  const contactMesh = new THREE.Mesh(new THREE.PlaneGeometry(14.0, 17.5), contactMat);
  contactMesh.rotation.x = -Math.PI / 2;
  contactMesh.position.set(0, -2.59, 0.85);
  contactMesh.userData.noGtao = true;
  contactMesh.renderOrder = -2;
  floorGroup.add(contactMesh);

  const shadowMat = new THREE.ShadowMaterial({ opacity: STUDIOS[studioId].shadowOpacity });
  const shadowMesh = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), shadowMat);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = -2.6;
  shadowMesh.receiveShadow = true;
  shadowMesh.userData.noGtao = true;
  shadowMesh.renderOrder = -1;
  floorGroup.add(shadowMesh);
  scene.add(floorGroup);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const softTex = makeSoftboxTex(0.28);
  const spotTex = makeSpotTex();
  const envCache = new Map();
  const bgCache = new Map();
  const contactCache = new Map();

  let composer = null;
  let gtaoPass = null;
  let bloomPass = null;
  let finalPass = null;
  let curW = 1, curH = 1, explodeAmt = 0, dynScale = 1.0, shadowWide = false;

  const effectiveDpr = () => {
    const q = QUALITIES[qualityId];
    const base = pixelRatio ? Math.min(pixelRatio, q.maxDpr) : Math.min(devicePixelRatio || 1, q.maxDpr);
    return Math.max(0.65, base * dynScale);
  };

  function disposeComposer() {
    if (!composer) return;
    gtaoPass?.dispose?.();
    bloomPass?.dispose?.();
    finalPass?.dispose?.();
    composer.renderTarget1?.dispose?.();
    composer.renderTarget2?.dispose?.();
    composer = gtaoPass = bloomPass = finalPass = null;
  }

  function buildComposer() {
    disposeComposer();
    const q = QUALITIES[qualityId];
    const st = STUDIOS[studioId];
    const dpr = effectiveDpr();
    renderer.setPixelRatio(dpr);
    renderer.setSize(curW, curH, false);
    if (!q.useComposer) return;

    const maxSamples = renderer.capabilities.maxSamples || 0;
    const samples = Math.min(q.msaa, maxSamples);
    const rt = new THREE.WebGLRenderTarget(
      Math.max(1, curW),
      Math.max(1, curH),
      { type: THREE.HalfFloatType, samples }
    );
    composer = new EffectComposer(renderer, rt);
    composer.addPass(new RenderPass(scene, camera));

    gtaoPass = new ClipAwareGTAOPass(scene, camera, curW, curH);
    gtaoPass.aoScale = q.aoScale;
    gtaoPass.maxAoWidth = q.maxAoWidth;
    gtaoPass.blendIntensity = st.aoIntensity;
    gtaoPass.updateGtaoMaterial({
      radius: 0.46,
      distanceExponent: 1.75,
      thickness: 1.15,
      scale: 1.0,
      samples: q.aoSamples,
      distanceFallOff: 0.9,
      screenSpaceRadius: false,
    });
    gtaoPass.updatePdMaterial({
      lumaPhi: 10,
      depthPhi: 2.2,
      normalPhi: 3.2,
      radius: 4,
      radiusExponent: 1,
      rings: 2,
      samples: q.pdSamples,
    });
    composer.addPass(gtaoPass);

    bloomPass = new UnrealBloomPass(
      new THREE.Vector2(curW, curH),
      st.bloomStrength,
      st.bloomRadius,
      st.bloomThreshold
    );
    // Soft-knee kuadratik parlaklık ayıklama + NaN/Inf ve aşırı tek-piksel parlama koruması
    bloomPass.materialHighPassFilter.fragmentShader = bloomPass.materialHighPassFilter.fragmentShader.replace(
      /vec4 texel = texture2D\( tDiffuse, vUv \);[\s\S]*?gl_FragColor = mix\( outputColor, texel, alpha \);/,
      `vec4 texel = texture2D( tDiffuse, vUv );
      if (!(texel.r >= 0.0 && texel.r < 60000.0)) texel.r = 0.0;
      if (!(texel.g >= 0.0 && texel.g < 60000.0)) texel.g = 0.0;
      if (!(texel.b >= 0.0 && texel.b < 60000.0)) texel.b = 0.0;
      texel.rgb = min(texel.rgb, vec3(3.8));
      float luma = luminance(texel.rgb);
      float knee = 0.22;
      float soft = clamp(luma - luminosityThreshold + knee, 0.0, 2.0 * knee);
      soft = (soft * soft) / (4.0 * knee + 1e-5);
      float contrib = max(soft, luma - luminosityThreshold) / max(luma, 1e-5);
      gl_FragColor = vec4(texel.rgb * clamp(contrib, 0.0, 1.0), 1.0);`
    );
    bloomPass.materialHighPassFilter.needsUpdate = true;
    bloomPass.enabled = st.bloomStrength > 0.001;
    composer.addPass(bloomPass);

    finalPass = new FinalPostPass();
    finalPass.uniforms.uSharp.value = q.sharp;
    finalPass.uniforms.uVignette.value = st.vignette;
    finalPass.uniforms.uVibrance.value = st.vibrance;
    finalPass.uniforms.uSat.value = st.sat;
    finalPass.uniforms.uContrast.value = st.contrast;
    composer.addPass(finalPass);

    composer.setPixelRatio(dpr);
    composer.setSize(curW, curH);
    finalPass.uniforms.uResolution.value.set(Math.max(1, Math.round(curW * dpr)), Math.max(1, Math.round(curH * dpr)));
  }

  function applyStudio(id) {
    studioId = STUDIOS[id] ? id : 'giallo';
    const p = STUDIOS[studioId];
    if (!envCache.has(studioId)) envCache.set(studioId, buildStudioIBL(pmrem, studioId, p, softTex, spotTex));
    if (!bgCache.has(studioId)) bgCache.set(studioId, makeBackdropTex(p));
    if (!contactCache.has(studioId)) contactCache.set(studioId, makeContactShadowTex(p.contactColor));

    scene.environment = envCache.get(studioId).texture;
    scene.environmentIntensity = p.envIntensity;
    scene.background = bgCache.get(studioId);
    renderer.toneMapping = p.toneMapping ?? THREE.AgXToneMapping;
    renderer.toneMappingExposure = p.exposure;

    sun.color.set(p.sunColor);
    sun.intensity = p.sunIntensity;
    rim.color.set(p.rimColor);
    rim.intensity = p.rimIntensity;
    fill.color.set(p.fillColor);
    fill.intensity = p.fillIntensity;
    hemi.color.set(p.hemiSky);
    hemi.groundColor.set(p.hemiGround);
    hemi.intensity = p.hemiIntensity;

    shadowMat.opacity = p.shadowOpacity;
    contactMat.map = contactCache.get(studioId);
    contactMat.needsUpdate = true;
    contactMat.opacity = p.contactOpacity * Math.max(0.15, 1 - explodeAmt * 0.72);

    if (gtaoPass) {
      gtaoPass.blendIntensity = p.aoIntensity;
      gtaoPass.markDirty();
    }
    if (bloomPass) {
      bloomPass.strength = p.bloomStrength;
      bloomPass.threshold = p.bloomThreshold;
      bloomPass.radius = p.bloomRadius;
      bloomPass.enabled = p.bloomStrength > 0.001;
    }
    if (finalPass) {
      finalPass.uniforms.uVignette.value = p.vignette;
      finalPass.uniforms.uVibrance.value = p.vibrance;
      finalPass.uniforms.uSat.value = p.sat;
      finalPass.uniforms.uContrast.value = p.contrast;
    }
    renderer.shadowMap.needsUpdate = true;
  }

  function applyQuality(qId) {
    qualityId = QUALITIES[qId] ? qId : 'ultra';
    const q = QUALITIES[qualityId];
    if (sun.shadow.mapSize.x !== q.shadowSize) {
      sun.shadow.map?.dispose?.();
      sun.shadow.map = null;
      sun.shadow.mapSize.set(q.shadowSize, q.shadowSize);
    }
    buildComposer();
    renderer.shadowMap.needsUpdate = true;
  }

  function syncSizes() {
    if (!curW || !curH) return;
    const dpr = effectiveDpr();
    renderer.setPixelRatio(dpr);
    renderer.setSize(curW, curH);
    camera.aspect = curW / curH;
    camera.updateProjectionMatrix();
    if (composer) {
      composer.setPixelRatio(dpr);
      composer.setSize(curW, curH);
      finalPass?.uniforms.uResolution.value.set(Math.max(1, Math.round(curW * dpr)), Math.max(1, Math.round(curH * dpr)));
    }
  }

  function resize(w, h) {
    if (!w || !h) return;
    curW = w;
    curH = h;
    syncSizes();
  }

  function setDynamicScale(s) {
    const clamped = Math.max(0.65, Math.min(1.0, s));
    if (Math.abs(clamped - dynScale) < 0.01) return;
    dynScale = clamped;
    syncSizes();
  }

  function setShadowSpread(wide) {
    const w = !!wide;
    if (w === shadowWide) return;
    shadowWide = w;
    const b = w ? 9.2 : 6.8;
    Object.assign(sun.shadow.camera, { left: -b, right: b, top: b, bottom: -b });
    sun.shadow.camera.updateProjectionMatrix();
    renderer.shadowMap.needsUpdate = true;
  }

  function setExplode(e) {
    explodeAmt = e;
    const p = STUDIOS[studioId];
    contactMat.opacity = p.contactOpacity * Math.max(0.15, 1 - e * 0.72);
    shadowMat.opacity = p.shadowOpacity * Math.max(0.45, 1 - e * 0.35);
    gtaoPass?.markDirty();
  }

  function render(mode) {
    floorGroup.visible = camera.position.y > -2.0;

    if (composer && QUALITIES[qualityId].useComposer) {
      if (gtaoPass) {
        gtaoPass.enabled = mode !== 'rontgen';
        gtaoPass.clipMode = mode;
      }
      composer.render();
    } else {
      renderer.render(scene, camera);
    }
  }

  function dispose() {
    disposeComposer();
    softTex.dispose();
    spotTex.dispose();
    envCache.forEach(rt => rt.dispose());
    bgCache.forEach(t => t.dispose());
    contactCache.forEach(t => t.dispose());
    envCache.clear();
    bgCache.clear();
    contactCache.clear();
    pmrem.dispose();
    renderer.dispose();
  }

  applyStudio(studioId);
  applyQuality(qualityId);

  return {
    renderer,
    scene,
    camera,
    floorGroup,
    sun,
    rim,
    fill,
    hemi,
    setStudio: applyStudio,
    setQuality: applyQuality,
    setExplode,
    setDynamicScale,
    setShadowSpread,
    markAoDirty: () => { gtaoPass?.markDirty(); },
    resize,
    render,
    dispose,
    setShadowDirty: () => { renderer.shadowMap.needsUpdate = true; },
    get studio() { return studioId; },
    get quality() { return qualityId; },
    get dynamicScale() { return dynScale; },
    get isSoftware() { return isSoftware; },
    get maxAnisotropy() { return renderer.capabilities.getMaxAnisotropy(); },
  };
}
