// Stüdyo aydınlatma, fotoğrafik softbox IBL, arka plan ve WebGL2 HDR post-processing hattı.
// AgXToneMapping + MSAA HDR RenderTarget + ClipAwareGTAOPass + seçici UnrealBloomPass + OutputPass + mikro-netlik/dither.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { CLIP } from './materials.js';

export const STUDIOS = {
  giallo: {
    ad: 'Giallo',
    toneMapping: THREE.ACESFilmicToneMapping,
    bgCenter: '#ffcb00',
    bgMid: '#e6ae00',
    bgEdge: '#b88000',
    exposure: 1.02,
    envIntensity: 0.72,
    sunColor: '#fff8ec',
    sunIntensity: 1.60,
    rimColor: '#cfe2ff',
    rimIntensity: 0.65,
    fillColor: '#fff0d8',
    fillIntensity: 0.20,
    hemiSky: '#fff9ed',
    hemiGround: '#8a6206',
    hemiIntensity: 0.32,
    shadowOpacity: 0.34,
    contactOpacity: 0.40,
    contactColor: '#261800',
    bloomStrength: 0.08,
    bloomThreshold: 1.85,
    bloomRadius: 0.32,
    aoIntensity: 0.58,
    sat: 1.12,
    contrast: 1.04,
    envFloor: [0.15, 0.11, 0.02],
    envMid: [0.22, 0.21, 0.16],
    envSky: [0.44, 0.44, 0.42],
    cutTone: 1,
  },
  showroom: {
    ad: 'Showroom',
    toneMapping: THREE.AgXToneMapping,
    bgCenter: '#252b36',
    bgMid: '#11151c',
    bgEdge: '#05070a',
    exposure: 1.02,
    envIntensity: 0.88,
    sunColor: '#fff5e4',
    sunIntensity: 1.90,
    rimColor: '#9fc8ff',
    rimIntensity: 1.35,
    fillColor: '#9ab6e0',
    fillIntensity: 0.24,
    hemiSky: '#adc4e4',
    hemiGround: '#0a0d12',
    hemiIntensity: 0.28,
    shadowOpacity: 0.62,
    contactOpacity: 0.72,
    contactColor: '#000000',
    bloomStrength: 0.18,
    bloomThreshold: 1.60,
    bloomRadius: 0.42,
    aoIntensity: 0.72,
    sat: 1.14,
    contrast: 1.07,
    envFloor: [0.02, 0.024, 0.032],
    envMid: [0.09, 0.105, 0.135],
    envSky: [0.22, 0.25, 0.32],
    cutTone: 1,
  },
  atolye: {
    ad: 'Atölye',
    toneMapping: THREE.AgXToneMapping,
    bgCenter: '#f5f7fa',
    bgMid: '#dfe5ed',
    bgEdge: '#b5c0ce',
    exposure: 0.94,
    envIntensity: 0.70,
    sunColor: '#ffffff',
    sunIntensity: 1.50,
    rimColor: '#d9e6ff',
    rimIntensity: 0.56,
    fillColor: '#e8eff7',
    fillIntensity: 0.22,
    hemiSky: '#ffffff',
    hemiGround: '#7d8796',
    hemiIntensity: 0.36,
    shadowOpacity: 0.28,
    contactOpacity: 0.34,
    contactColor: '#1a202c',
    bloomStrength: 0.05,
    bloomThreshold: 2.15,
    bloomRadius: 0.26,
    aoIntensity: 0.62,
    sat: 1.10,
    contrast: 1.04,
    envFloor: [0.14, 0.15, 0.17],
    envMid: [0.30, 0.32, 0.35],
    envSky: [0.56, 0.58, 0.62],
    cutTone: 1,
  },
};

export const QUALITIES = {
  ultra: { ad: 'Ultra', useComposer: true, aoScale: 0.75, aoSamples: 16, msaa: 4, shadowSize: 4096, maxDpr: 2.0, sharp: 0.18 },
  yuksek: { ad: 'Yüksek', useComposer: true, aoScale: 0.50, aoSamples: 12, msaa: 2, shadowSize: 2048, maxDpr: 1.5, sharp: 0.14 },
  performans: { ad: 'Performans', useComposer: false, aoScale: 0, aoSamples: 0, msaa: 0, shadowSize: 2048, maxDpr: 1.25, sharp: 0 },
};

// Dithered stüdyo radyal arka plan dokusu (AgX altında banding olmadan)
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

  // Hafif 8-bit gürültü dither
  const img = g.getImageData(0, 0, size, size);
  const d = img.data;
  let s = 15490;
  for (let i = 0; i < d.length; i += 4) {
    s = (s * 16807) % 2147483647;
    const n = ((s / 2147483647) - 0.5) * 2.2;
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

// Yumuşak kenarlı fotoğrafik softbox dokusu (çiğ kutu yansıması yerine pürüzsüz stüdyo geçişi)
function makeSoftboxTex(edgeSoft = 0.24) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const img = g.createImageData(128, 128);
  const d = img.data;
  const smooth = (a, b, x) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  for (let y = 0; y < 128; y++) {
    const v = Math.abs((y / 127) * 2 - 1);
    const fy = 1 - smooth(1 - edgeSoft, 1.0, v);
    for (let x = 0; x < 128; x++) {
      const u = Math.abs((x / 127) * 2 - 1);
      const fx = 1 - smooth(1 - edgeSoft, 1.0, u);
      const core = 0.85 + 0.15 * (1 - u * u) * (1 - v * v);
      const val = Math.round(Math.max(0, Math.min(1, fx * fy * core)) * 255);
      const i = (y * 128 + x) * 4;
      d[i] = d[i + 1] = d[i + 2] = val;
      d[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.LinearSRGBColorSpace;
  return tex;
}

// Otomotiv stüdyosu HDR PMREM ortam haritası
function buildStudioIBL(pmrem, preset, softTex) {
  const s = new THREE.Scene();

  // Dikey ortam kubbesi (kontrastlı karanlık/aydınlık denge)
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

  const panel = (x, y, z, w, h, col, intensity, black = false) => {
    const mat = black
      ? new THREE.MeshBasicMaterial({ color: '#050608', side: THREE.DoubleSide })
      : new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(intensity), map: softTex, side: THREE.DoubleSide });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    s.add(m);
  };

  // Ana tepe otomotiv şerit ışığı (karbon plenum & külbütör kapaklarında net hat)
  panel(0, 23, 0, 26, 7.5, '#ffffff', 4.4);
  panel(0, 22, 9, 22, 2.8, '#fff5e6', 2.9);
  // Ana sıcak softbox (sağ-ön yüksek)
  panel(22, 11, -13, 14, 16, '#fff4e0', 3.6);
  // Soğuk dolgu softbox (sol-ön)
  panel(-25, 9, -11, 10, 19, '#d6e7ff', 2.9);
  // Keskin kenar şeritleri (metalik egzoz & turbo kanatlarında parlak çizgi)
  panel(14, 7, 25, 18, 4.0, '#fff0d8', 3.2);
  panel(-16, 6, 23, 3.8, 15, '#d9e8ff', 3.0);
  panel(0, 5, -27, 24, 3.0, '#ffffff', 2.5);
  // Negatif dolgu (dark reflection) şeritleri -> metallerde yüksek kontrast ve derinlik
  panel(26, -1, 6, 10, 16, '#000', 1, true);
  panel(-26, -1, 4, 10, 16, '#000', 1, true);
  panel(0, -18, 0, 34, 34, '#000', 1, true);

  const rt = pmrem.fromScene(s, 0.012);
  s.traverse(o => {
    if (o.isMesh) {
      o.geometry.dispose();
      o.material.dispose();
    }
  });
  return rt.texture;
}

// Yerdeki yumuşak radyal temas gölgesi (contact shadow)
function makeContactShadowTex(colorHex) {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  const col = new THREE.Color(colorHex);
  const rgb = `${Math.round(col.r * 255)},${Math.round(col.g * 255)},${Math.round(col.b * 255)}`;
  const grad = g.createRadialGradient(256, 256, 18, 256, 256, 250);
  grad.addColorStop(0.0, `rgba(${rgb}, 0.92)`);
  grad.addColorStop(0.32, `rgba(${rgb}, 0.62)`);
  grad.addColorStop(0.62, `rgba(${rgb}, 0.24)`);
  grad.addColorStop(0.84, `rgba(${rgb}, 0.06)`);
  grad.addColorStop(1.0, `rgba(${rgb}, 0.0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 512);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Kesit ve şeffaf efekt uyumlu özel GTAOPass alt sınıfı
class ClipAwareGTAOPass extends GTAOPass {
  constructor(scene, camera, width, height) {
    super(scene, camera, width, height);
    this.aoScale = 0.75;
    this.clipMode = 'tam';
    this._noGtaoCache = [];
    this._clipToggleCache = [];
    this._normUnclipped = new THREE.MeshNormalMaterial({ blending: THREE.NoBlending, side: THREE.FrontSide });
    this._normClipped = new THREE.MeshNormalMaterial({ blending: THREE.NoBlending, side: THREE.DoubleSide, clippingPlanes: [CLIP] });
  }

  setSize(width, height) {
    super.setSize(
      Math.max(1, Math.round(width * this.aoScale)),
      Math.max(1, Math.round(height * this.aoScale))
    );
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

    // Kesit kipi: iki aşamalı kırpma-farkındalıklı derinlik/normal geçişi (hayalet AO yok!)
    renderer.getClearColor(this._originalClearColor);
    const originalClearAlpha = renderer.getClearAlpha();
    const originalAutoClear = renderer.autoClear;
    const clipped = [];
    const unclipped = [];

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

    // Aşama 1: kırpılmayan iç hareketli parçalar (piston, krank, biyel, supap)
    for (let i = 0; i < clipped.length; i++) clipped[i].visible = false;
    this.scene.overrideMaterial = this._normUnclipped;
    renderer.render(this.scene, this.camera);

    // Aşama 2: kırpılan gövde parçaları (derinlik tamponunu temizlemeden birleştir)
    for (let i = 0; i < clipped.length; i++) clipped[i].visible = true;
    for (let i = 0; i < unclipped.length; i++) unclipped[i].visible = false;
    this.scene.overrideMaterial = this._normClipped;
    renderer.render(this.scene, this.camera);

    // Durumu eksiksiz geri yükle
    for (let i = 0; i < unclipped.length; i++) unclipped[i].visible = true;
    this.scene.overrideMaterial = null;
    renderer.autoClear = originalAutoClear;
    renderer.setClearColor(this._originalClearColor);
    renderer.setClearAlpha(originalClearAlpha);
  }

  dispose() {
    super.dispose();
    this._normUnclipped.dispose();
    this._normClipped.dispose();
  }
}

// Mikro-netlik (sınırlandırılmış unsharp mask) + kontrast/doygunluk + 8-bit dither shader'ı
const ClarityDitherShader = {
  uniforms: {
    tDiffuse: { value: null },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uSharp: { value: 0.18 },
    uVignette: { value: 0.05 },
    uSat: { value: 1.24 },
    uContrast: { value: 1.07 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uSharp;
    uniform float uVignette;
    uniform float uSat;
    uniform float uContrast;
    varying vec2 vUv;
    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }
    void main() {
      vec2 px = 1.0 / max(uResolution, vec2(1.0));
      vec4 c = texture2D(tDiffuse, vUv);
      vec3 col = c.rgb;
      if (uSharp > 0.001) {
        vec3 n = texture2D(tDiffuse, vUv + vec2(0.0, px.y)).rgb;
        vec3 s = texture2D(tDiffuse, vUv - vec2(0.0, px.y)).rgb;
        vec3 e = texture2D(tDiffuse, vUv + vec2(px.x, 0.0)).rgb;
        vec3 w = texture2D(tDiffuse, vUv - vec2(px.x, 0.0)).rgb;
        vec3 blur = (n + s + e + w) * 0.25;
        vec3 detail = clamp(col - blur, vec3(-0.08), vec3(0.08));
        col = clamp(col + detail * uSharp, 0.0, 1.0);
      }
      // NaN/Inf koruması + AgX/ACES sonrası kontrollü kontrast ve Ferrari renk canlılığı
      if (!(col.r >= 0.0 && col.r < 60000.0)) col.r = 0.0;
      if (!(col.g >= 0.0 && col.g < 60000.0)) col.g = 0.0;
      if (!(col.b >= 0.0 && col.b < 60000.0)) col.b = 0.0;
      col = clamp((col - 0.5) * uContrast + 0.5, 0.0, 1.0);
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = clamp(mix(vec3(lum), col, uSat), 0.0, 1.0);
      if (uVignette > 0.001) {
        vec2 q = vUv - 0.5;
        float vig = 1.0 - dot(q, q) * uVignette * 2.2;
        col *= clamp(vig, 0.85, 1.0);
      }
      float dither = (hash12(gl_FragCoord.xy) - 0.5) / 255.0;
      gl_FragColor = vec4(clamp(col + dither, 0.0, 1.0), 1.0);
    }`,
};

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
  renderer.shadowMap.type = THREE.PCFShadowMap; // Three.js r185: PCFSoftShadowMap deprecated
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.5, 200);

  // Çoklu ışık düzeneği: Ana (gölgeli), soğuk rim/ayırma, dolgu ve gökyüzü-zemin yansıması
  const sun = new THREE.DirectionalLight('#fff8ec', 2.05);
  sun.position.set(9, 15.5, -8.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(QUALITIES[qualityId].shadowSize, QUALITIES[qualityId].shadowSize);
  Object.assign(sun.shadow.camera, { left: -8.2, right: 8.2, top: 8.2, bottom: -8.2, near: 2, far: 36 });
  sun.shadow.bias = -0.00028;
  sun.shadow.normalBias = 0.018;
  sun.shadow.radius = 3.2;
  scene.add(sun);

  const rim = new THREE.DirectionalLight('#cfe2ff', 0.92);
  rim.position.set(-10, 8.5, 11);
  scene.add(rim);

  const fill = new THREE.DirectionalLight('#fff0d8', 0.52);
  fill.position.set(-8, 4.5, -9);
  scene.add(fill);

  const hemi = new THREE.HemisphereLight('#fffaf0', '#b08312', 0.62);
  scene.add(hemi);

  // Çift katmanlı zemin gölgesi: yumuşak radyal temas gölgesi + gerçek dökülen gölge
  const floorGroup = new THREE.Group();
  floorGroup.name = 'studio-floor';
  floorGroup.userData.noGtao = true;

  const contactMat = new THREE.MeshBasicMaterial({
    transparent: true,
    depthWrite: false,
    opacity: STUDIOS[studioId].contactOpacity,
  });
  const contactMesh = new THREE.Mesh(new THREE.PlaneGeometry(13.5, 16.5), contactMat);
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
  const envCache = new Map();
  const bgCache = new Map();
  const contactCache = new Map();

  // WebGL2 MSAA HDR EffectComposer kurulumu
  let composer = null;
  let gtaoPass = null;
  let bloomPass = null;
  let outputPass = null;
  let clarityPass = null;
  let curW = 1, curH = 1, explodeAmt = 0;

  const effectiveDpr = () => {
    const q = QUALITIES[qualityId];
    return pixelRatio ? Math.min(pixelRatio, q.maxDpr) : Math.min(devicePixelRatio || 1, q.maxDpr);
  };

  function disposeComposer() {
    if (!composer) return;
    gtaoPass?.dispose?.();
    bloomPass?.dispose?.();
    outputPass?.dispose?.();
    clarityPass?.material?.dispose?.();
    composer.renderTarget1?.dispose?.();
    composer.renderTarget2?.dispose?.();
    composer = gtaoPass = bloomPass = outputPass = clarityPass = null;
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
    gtaoPass.output = GTAOPass.OUTPUT.Default;
    gtaoPass.blendIntensity = st.aoIntensity;
    gtaoPass.updateGtaoMaterial({
      radius: 0.48,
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
      samples: 12,
    });
    composer.addPass(gtaoPass);

    bloomPass = new UnrealBloomPass(
      new THREE.Vector2(curW, curH),
      st.bloomStrength,
      st.bloomRadius,
      st.bloomThreshold
    );
    // NaN/Inf güvenlik duvarı ve aşırı tek-piksel parlaklık sınırlayıcısı (beyaz yıldız patlamalarını ve şeffaflık hatasını önler)
    bloomPass.materialHighPassFilter.fragmentShader = bloomPass.materialHighPassFilter.fragmentShader.replace(
      'vec4 texel = texture2D( tDiffuse, vUv );',
      `vec4 texel = texture2D( tDiffuse, vUv );
      if (!(texel.r >= 0.0 && texel.r < 60000.0)) texel.r = 0.0;
      if (!(texel.g >= 0.0 && texel.g < 60000.0)) texel.g = 0.0;
      if (!(texel.b >= 0.0 && texel.b < 60000.0)) texel.b = 0.0;
      texel.rgb = min(texel.rgb, vec3(2.8));`
    );
    bloomPass.materialHighPassFilter.needsUpdate = true;
    composer.addPass(bloomPass);

    outputPass = new OutputPass();
    composer.addPass(outputPass);

    clarityPass = new ShaderPass(ClarityDitherShader);
    clarityPass.uniforms.uSharp.value = q.sharp;
    clarityPass.uniforms.uVignette.value = studioId === 'showroom' ? 0.16 : 0.05;
    clarityPass.uniforms.uSat.value = st.sat;
    clarityPass.uniforms.uContrast.value = st.contrast;
    composer.addPass(clarityPass);

    composer.setPixelRatio(dpr);
    composer.setSize(curW, curH);
    clarityPass.uniforms.uResolution.value.set(Math.max(1, Math.round(curW * dpr)), Math.max(1, Math.round(curH * dpr)));
  }

  function applyStudio(id) {
    studioId = STUDIOS[id] ? id : 'giallo';
    const p = STUDIOS[studioId];
    if (!envCache.has(studioId)) envCache.set(studioId, buildStudioIBL(pmrem, p, softTex));
    if (!bgCache.has(studioId)) bgCache.set(studioId, makeBackdropTex(p));
    if (!contactCache.has(studioId)) contactCache.set(studioId, makeContactShadowTex(p.contactColor));

    scene.environment = envCache.get(studioId);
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
    contactMat.opacity = p.contactOpacity * (1 - explodeAmt * 0.65);

    if (gtaoPass) gtaoPass.blendIntensity = p.aoIntensity;
    if (bloomPass) {
      bloomPass.strength = p.bloomStrength;
      bloomPass.threshold = p.bloomThreshold;
      bloomPass.radius = p.bloomRadius;
    }
    if (clarityPass) {
      clarityPass.uniforms.uVignette.value = studioId === 'showroom' ? 0.16 : 0.05;
      clarityPass.uniforms.uSat.value = p.sat;
      clarityPass.uniforms.uContrast.value = p.contrast;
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

  function resize(w, h) {
    if (!w || !h) return;
    curW = w;
    curH = h;
    const dpr = effectiveDpr();
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (composer) {
      composer.setPixelRatio(dpr);
      composer.setSize(w, h);
      clarityPass?.uniforms.uResolution.value.set(Math.max(1, Math.round(w * dpr)), Math.max(1, Math.round(h * dpr)));
    }
  }

  function setExplode(e) {
    explodeAmt = e;
    const p = STUDIOS[studioId];
    contactMat.opacity = p.contactOpacity * Math.max(0.15, 1 - e * 0.72);
    shadowMat.opacity = p.shadowOpacity * Math.max(0.45, 1 - e * 0.35);
  }

  function render(mode) {
    // Alt kamera açısında zemini gizle ki alt karter engelsiz görünsün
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
    resize,
    render,
    setShadowDirty: () => { renderer.shadowMap.needsUpdate = true; },
    get studio() { return studioId; },
    get quality() { return qualityId; },
    get isSoftware() { return isSoftware; },
    get maxAnisotropy() { return renderer.capabilities.getMaxAnisotropy(); },
  };
}
