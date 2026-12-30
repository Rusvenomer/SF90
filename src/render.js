// Stüdyo aydınlatma, fotoğrafik softbox IBL, arka plan ve WebGL2 HDR post-processing hattı.
// Studio-differentiated IBL + multi-bounce renkli ClipAwareGTAOPass (kamera önbellekli) +
// soft-knee UnrealBloomPass + birleşik FinalPostPass (ToneMap + FidelityFX CAS + Vibrance + IGN dither).
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { CLIP } from './materials.js';
import { STUDIOS, makeBackdropTex, makeSoftboxTex, makeSpotTex, buildStudioIBL, makeContactShadowTex, FinalPostPass } from './studio.js';
export { STUDIOS };

export const QUALITIES = {
  ultra: { ad: 'Ultra', useComposer: true, aoScale: 0.72, maxAoWidth: 1440, aoSamples: 16, pdSamples: 10, msaa: 4, shadowSize: 4096, maxDpr: 2.0, sharp: 0.34 },
  yuksek: { ad: 'Yüksek', useComposer: true, aoScale: 0.55, maxAoWidth: 960, aoSamples: 12, pdSamples: 8, msaa: 2, shadowSize: 2048, maxDpr: 1.5, sharp: 0.28 },
  performans: { ad: 'Performans', useComposer: false, aoScale: 0, maxAoWidth: 0, aoSamples: 0, pdSamples: 0, msaa: 0, shadowSize: 2048, maxDpr: 1.25, sharp: 0 },
};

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
