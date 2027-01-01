// Çizim hattı: sahne bir kez çok örnekli hedefe çizilir, derinliği de çözülür; gerisi tek örnekli tam ekran geçişlerdir.
//   1. sahne (MSAA) + derinlik   2. derinlikten normal (AO boyunda)   3. GTAO + gürültü giderme   4. parlama
//   5. birleştirme: AO + parlama + ton eşleme (10 bit)   6. keskinleştirme + renk + titreme -> ekran
// Performans kipi: sahne doğrudan 8 bit MSAA hedefe (tuvaldeki gibi ton eşlemeli) çizilir, sonra ekrana kopyalanır.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { GTAOShader, generateMagicSquareNoise } from 'three/addons/shaders/GTAOShader.js';
import { PoissonDenoiseShader, generatePdSamplePointInitializer } from 'three/addons/shaders/PoissonDenoiseShader.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js';

const VERT = `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const DUZ = { depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false };

const GUVENLI = `
vec3 sfGuvenli(vec3 v) { // NaN/Inf koruması
  if (!(v.r >= 0.0 && v.r < 60000.0)) v.r = 0.0;
  if (!(v.g >= 0.0 && v.g < 60000.0)) v.g = 0.0;
  if (!(v.b >= 0.0 && v.b < 60000.0)) v.b = 0.0;
  return v;
}`;
// Jimenez çok sıçramalı renkli AO (koyu köşelerde çamur yerine sıcak yansıma) + parlak ışığı koruma
const AO_UYGULA = `
uniform sampler2D tAO;
uniform float uAO; // 0: AO kapalı
vec3 sfAO(vec3 col, vec2 uv) {
  if (uAO <= 0.0) return col;
  float ao = clamp(texture2D(tAO, uv).r, 0.0, 1.0);
  vec3 albedoProxy = clamp(col / (1.0 + col), 0.0, 1.0);
  vec3 a = 2.0404 * albedoProxy - 0.3324, b = -4.7951 * albedoProxy + 0.6417, c = 2.7552 * albedoProxy + 0.6903;
  vec3 mbAO = max(vec3(ao), ((ao * a + b) * ao + c) * ao);
  float hdrProtect = 1.0 - smoothstep(0.95, 2.6, dot(col, vec3(0.2126, 0.7152, 0.0722)));
  return col * mix(vec3(1.0), mbAO, uAO * (0.22 + 0.78 * hdrProtect));
}`;

// Derinlikten normal: her eksende yüzeyi daha iyi süren komşu seçilir (kenarda komşu parçaya taşmaz). Derinlik AO pikselinin tam ortasına kaydırılır.
const NORMAL_FS = `
uniform highp sampler2D tDepth;
uniform mat4 uProjInv;
uniform vec2 uTam;
varying vec2 vUv;
float fd(ivec2 p) { return texelFetch(tDepth, clamp(p, ivec2(0), ivec2(uTam) - 1), 0).r; }
vec3 konum(vec2 uv, float d) { vec4 q = uProjInv * vec4(vec3(uv, d) * 2.0 - 1.0, 1.0); return q.xyz / q.w; }
void main() {
  ivec2 p = ivec2(vUv * uTam);
  float c0 = fd(p);
  gl_FragColor = vec4(0.5, 0.5, 1.0, 1.0); gl_FragDepth = 1.0;
  if (c0 >= 1.0) return;
  float l1 = fd(p - ivec2(1, 0)), l2 = fd(p - ivec2(2, 0)), r1 = fd(p + ivec2(1, 0)), r2 = fd(p + ivec2(2, 0));
  float b1 = fd(p - ivec2(0, 1)), b2 = fd(p - ivec2(0, 2)), t1 = fd(p + ivec2(0, 1)), t2 = fd(p + ivec2(0, 2));
  float gx = abs(2.0 * l1 - l2 - c0) < abs(2.0 * r1 - r2 - c0) ? c0 - l1 : r1 - c0;
  float gy = abs(2.0 * b1 - b2 - c0) < abs(2.0 * t1 - t2 - c0) ? c0 - b1 : t1 - c0;
  vec2 ipx = 1.0 / uTam, uv = (vec2(p) + 0.5) * ipx, k = vUv * uTam - vec2(p) - 0.5;
  vec3 o = konum(uv, c0), n = cross(konum(uv + vec2(ipx.x, 0.0), c0 + gx) - o, konum(uv + vec2(0.0, ipx.y), c0 + gy) - o);
  gl_FragColor = vec4(normalize(n) * 0.5 + 0.5, 1.0);
  gl_FragDepth = clamp(c0 + gx * k.x + gy * k.y, 0.0, 0.9999999);
}`;

// Yumuşak dizli parlaklık ayıklama (yarı çözünürlük); tek piksellik aşırı parlama kırpılır
const PARLAK_FS = `
uniform sampler2D tSahne;
uniform float uEsik;
varying vec2 vUv;
${GUVENLI}${AO_UYGULA}
void main() {
  vec3 t = min(sfAO(sfGuvenli(texture2D(tSahne, vUv).rgb), vUv), vec3(3.8));
  float luma = luminance(t), knee = 0.22, soft = clamp(luma - uEsik + knee, 0.0, 2.0 * knee);
  soft = (soft * soft) / (4.0 * knee + 1e-5);
  gl_FragColor = vec4(t * clamp(max(soft, luma - uEsik) / max(luma, 1e-5), 0.0, 1.0), 1.0);
}`;

const BIRLESIM_FS = `
uniform sampler2D tSahne;
uniform sampler2D tParlama;
uniform float uParlama;
varying vec2 vUv;
#include <tonemapping_pars_fragment>
${GUVENLI}${AO_UYGULA}
void main() {
  vec3 c = sfAO(sfGuvenli(texture2D(tSahne, vUv).rgb), vUv);
  if (uParlama > 0.0) c += texture2D(tParlama, vUv).rgb;
  c = sfGuvenli(c);
  #ifdef SF_TON
    c = SF_TON(c);
  #endif
  gl_FragColor = vec4(clamp(sRGBTransferOETF(vec4(clamp(c, 0.0, 1.0), 1.0)).rgb, 0.0, 1.0), 1.0);
}`;
const TON = {
  [THREE.AgXToneMapping]: 'AgXToneMapping', [THREE.ACESFilmicToneMapping]: 'ACESFilmicToneMapping', [THREE.NeutralToneMapping]: 'NeutralToneMapping',
  [THREE.CineonToneMapping]: 'CineonToneMapping', [THREE.ReinhardToneMapping]: 'ReinhardToneMapping', [THREE.LinearToneMapping]: 'LinearToneMapping',
};

// AMD FidelityFX CAS (halo yapmayan keskinleştirme) + kontrast, vibrance, vinyet + 8 bit titreme. Girdi zaten ton eşlemeli.
const SON_FS = `
uniform sampler2D tRenk;
uniform vec2 uTam;
uniform float uSharp, uVignette, uVibrance, uSat, uContrast;
varying vec2 vUv;
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), s = ivec2(uTam) - 1;
  vec3 e = texelFetch(tRenk, p, 0).rgb, col = e;
  if (uSharp > 0.001) {
    vec3 b = texelFetch(tRenk, clamp(p - ivec2(0, 1), ivec2(0), s), 0).rgb, d = texelFetch(tRenk, clamp(p - ivec2(1, 0), ivec2(0), s), 0).rgb;
    vec3 f = texelFetch(tRenk, clamp(p + ivec2(1, 0), ivec2(0), s), 0).rgb, h = texelFetch(tRenk, clamp(p + ivec2(0, 1), ivec2(0), s), 0).rgb;
    vec3 mn = min(min(min(d, e), min(f, b)), h), mx = max(max(max(d, e), max(f, b)), h);
    vec3 w = sqrt(clamp(min(mn, 1.0 - mx) / max(mx, vec3(1e-4)), 0.0, 1.0)) * (-1.0 / mix(8.0, 5.0, clamp(uSharp, 0.0, 1.0)));
    col = clamp((b * w + d * w + f * w + h * w + e) / (1.0 + 4.0 * w), 0.0, 1.0);
  }
  col = clamp((col - 0.5) * uContrast + 0.5, 0.0, 1.0);
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722)), doy = max(col.r, max(col.g, col.b)) - min(col.r, min(col.g, col.b));
  col = clamp(mix(vec3(luma), col, uSat * (1.0 + uVibrance * (1.0 - clamp(doy * 1.4, 0.0, 1.0)))), 0.0, 1.0);
  if (uVignette > 0.001) { vec2 q = vUv - 0.5; col *= clamp(1.0 - dot(q, q) * uVignette * 2.2, 0.84, 1.0); }
  gl_FragColor = vec4(clamp(col + (ign(gl_FragCoord.xy) + ign(gl_FragCoord.xy + vec2(47.0, 17.0)) - 1.0) / 255.0, 0.0, 1.0), 1.0);
}`;
const KOPYA_FS = `uniform sampler2D tRenk; void main() { gl_FragColor = texelFetch(tRenk, ivec2(gl_FragCoord.xy), 0); }`;

const v = x => ({ value: x });
const gec = (fragmentShader, uniforms, x = {}) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, ...DUZ, ...x });
const hedef = (w, h, x = {}) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, ...x });

function gurultu(n = 64) { // GTAOPass'in gürültü gidermede kullandığı doku
  const s = new SimplexNoise(), d = new Uint8Array(n * n * 4);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (let k = 0; k < 4; k++) d[(i * n + j) * 4 + k] = (s.noise(i + (k & 1) * n, j + (k >> 1) * n) * 0.5 + 0.5) * 255;
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat, THREE.UnsignedByteType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; return t;
}

export class CizimHatti {
  constructor(renderer, scene, camera, q) {
    Object.assign(this, { renderer, scene, camera, q, w: 1, h: 1 });
    this.quad = new FullScreenQuad(null);
    const samples = Math.min(q.msaa, renderer.capabilities.maxSamples || 0);
    if (!q.useComposer) {
      // isXRRenderTarget: three bu hedefe ekrana çizer gibi (ton eşleme + sRGB) yazar; biçim bu yüzden elle RGBA8
      this.rtSahne = new THREE.WebGLRenderTarget(1, 1, { type: THREE.UnsignedByteType, samples, resolveDepthBuffer: false, colorSpace: THREE.SRGBColorSpace, internalFormat: 'RGBA8' });
      this.rtSahne.isXRRenderTarget = true;
      this.mKopya = gec(KOPYA_FS, { tRenk: v(this.rtSahne.texture) });
      return;
    }
    this.rtSahne = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples, depthTexture: new THREE.DepthTexture(1, 1) });
    const derinlik = new THREE.DepthTexture(1, 1);
    this.rtNormal = hedef(1, 1, { depthBuffer: true, depthTexture: derinlik, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.rtAO = hedef(1, 1); this.rtPd = hedef(1, 1);
    this.rtRenk = hedef(1, 1, { type: 'UNSIGNED_INT_2_10_10_10_REV', internalFormat: 'RGB10_A2', minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });

    this.mNormal = gec(NORMAL_FS, { tDepth: v(this.rtSahne.depthTexture), uProjInv: v(new THREE.Matrix4()), uTam: v(new THREE.Vector2()) }, { depthTest: true, depthWrite: true, depthFunc: THREE.AlwaysDepth });
    this.doku = [generateMagicSquareNoise(), gurultu()];
    const ortak = (S, tNoise, D, U) => {
      const m = new THREE.ShaderMaterial({ defines: { ...S.defines, NORMAL_VECTOR_TYPE: 1, ...D }, uniforms: THREE.UniformsUtils.clone(S.uniforms), vertexShader: S.vertexShader, fragmentShader: S.fragmentShader, ...DUZ });
      for (const k in U) m.uniforms[k].value = U[k];
      m.uniforms.tNoise.value = tNoise; m.uniforms.tDepth.value = derinlik; m.uniforms.tNormal.value = this.rtNormal.texture; return m;
    };
    this.mAO = ortak(GTAOShader, this.doku[0], { SAMPLES: q.aoSamples, DEPTH_SWIZZLING: 'x', SCREEN_SPACE_RADIUS: 0, PERSPECTIVE_CAMERA: 1 },
      { radius: 0.46, distanceExponent: 1.75, thickness: 1.15, scale: 1.0, distanceFallOff: 0.9 });
    // kök içi eksiye düşmesin (NaN)
    this.mAO.fragmentShader = this.mAO.fragmentShader.replace('vec2 sinHorizons = sqrt(1. - cosHorizons * cosHorizons);',
      'cosHorizons = clamp(cosHorizons, -1.0, 1.0); vec2 sinHorizons = sqrt(max(vec2(0.0), 1.0 - cosHorizons * cosHorizons));');
    this.mPd = ortak(PoissonDenoiseShader, this.doku[1], { SAMPLES: q.pdSamples, SAMPLE_VECTORS: generatePdSamplePointInitializer(q.pdSamples, 2, 1) }, { lumaPhi: 10, depthPhi: 2.2, normalPhi: 3.2, radius: 4 });
    this.mPd.uniforms.tDiffuse.value = this.rtAO.texture;
    // three r185'teki bozuk 2x2 döndürme matrisi
    this.mPd.fragmentShader = this.mPd.fragmentShader.replace('mat2 rotationMatrix = mat2(noiseVec.x, -noiseVec.y, noiseVec.x, noiseVec.y);', 'mat2 rotationMatrix = mat2(noiseVec.y, -noiseVec.x, noiseVec.x, noiseVec.y);');

    this.parlama = new UnrealBloomPass(new THREE.Vector2(2, 2), 0, 0, 1); // yalnız bulanıklık zinciri kullanılır
    const ao = { tAO: v(this.rtPd.texture), uAO: v(0) };
    this.mParlak = gec(PARLAK_FS, { tSahne: v(this.rtSahne.texture), uEsik: v(1), ...ao });
    this.mBirlesim = gec(BIRLESIM_FS, { tSahne: v(this.rtSahne.texture), tParlama: v(this.parlama.renderTargetsHorizontal[0].texture), uParlama: v(0), toneMappingExposure: v(1), ...ao });
    this.mSon = gec(SON_FS, { tRenk: v(this.rtRenk.texture), uTam: v(new THREE.Vector2(1, 1)), uSharp: v(q.sharp), uVignette: v(0), uVibrance: v(0), uSat: v(1), uContrast: v(1) });
    this.uAO = ao.uAO; this.aoGuc = 0.6; this.aoKirli = true; this.imza = new Float32Array(20);
  }

  setStudio(p) {
    this.aoGuc = p.aoIntensity; this.p = p;
    if (this.mSon) { const u = this.mSon.uniforms; u.uVignette.value = p.vignette; u.uVibrance.value = p.vibrance; u.uSat.value = p.sat; u.uContrast.value = p.contrast; }
  }

  setSize(w, h) { // gerçek piksel
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h; this.rtSahne.setSize(w, h);
    if (!this.q.useComposer) return;
    const s = Math.min(this.q.aoScale, this.q.maxAoWidth / w), aw = Math.max(1, Math.round(w * s)), ah = Math.max(1, Math.round(h * s));
    for (const r of [this.rtNormal, this.rtAO, this.rtPd]) r.setSize(aw, ah);
    this.rtRenk.setSize(w, h); this.parlama.setSize(w, h);
    this.mNormal.uniforms.uTam.value.set(w, h); this.mSon.uniforms.uTam.value.set(w, h);
    this.mAO.uniforms.resolution.value.set(aw, ah); this.mPd.uniforms.resolution.value.set(aw, ah);
    this.aoKirli = true;
  }

  _kameraAyni() {
    const a = this.camera.matrixWorld.elements, b = this.camera.projectionMatrix.elements, s = this.imza; let ayni = true;
    for (let i = 0; i < 20; i++) { const x = i < 16 ? a[i] : b[i === 16 ? 0 : i === 17 ? 5 : i - 10]; if (Math.abs(x - s[i]) > 1e-5) ayni = false; s[i] = x; }
    return ayni;
  }

  _gec(m, rt) { this.quad.material = m; this.renderer.setRenderTarget(rt); this.quad.render(this.renderer); }

  _ao() {
    const r = this.renderer, c = this.camera;
    this.mNormal.uniforms.uProjInv.value.copy(c.projectionMatrixInverse);
    this._gec(this.mNormal, this.rtNormal);
    const u = this.mAO.uniforms; u.cameraNear.value = c.near; u.cameraFar.value = c.far; u.cameraProjectionMatrix.value.copy(c.projectionMatrix); u.cameraProjectionMatrixInverse.value.copy(c.projectionMatrixInverse); u.cameraWorldMatrix.value.copy(c.matrixWorld);
    this.mPd.uniforms.cameraProjectionMatrixInverse.value.copy(c.projectionMatrixInverse);
    for (const [m, rt] of [[this.mAO, this.rtAO], [this.mPd, this.rtPd]]) { r.setRenderTarget(rt); r.setClearColor(0xffffff, 1); r.clear(); this._gec(m, rt); }
    this.aoKirli = false;
  }

  _parla() {
    const b = this.parlama, p = this.p;
    this.mParlak.uniforms.uEsik.value = p.bloomThreshold; this._gec(this.mParlak, b.renderTargetBright);
    let g = b.renderTargetBright;
    for (let i = 0; i < b.nMips; i++) {
      const m = b.separableBlurMaterials[i], u = m.uniforms;
      u.colorTexture.value = g.texture; u.direction.value = UnrealBloomPass.BlurDirectionX; this._gec(m, b.renderTargetsHorizontal[i]);
      u.colorTexture.value = b.renderTargetsHorizontal[i].texture; u.direction.value = UnrealBloomPass.BlurDirectionY; g = b.renderTargetsVertical[i]; this._gec(m, g);
    }
    const u = b.compositeMaterial.uniforms; u.bloomStrength.value = p.bloomStrength; u.bloomRadius.value = p.bloomRadius; u.bloomTintColors.value = b.bloomTintColors;
    this._gec(b.compositeMaterial, b.renderTargetsHorizontal[0]);
  }

  render(aoAcik) {
    const r = this.renderer;
    r.setRenderTarget(this.rtSahne); r.render(this.scene, this.camera);
    const oto = r.autoClear; r.autoClear = false;
    if (!this.q.useComposer) this._gec(this.mKopya, null);
    else {
      const ayni = this._kameraAyni();
      this.uAO.value = aoAcik ? this.aoGuc : 0;
      if (!aoAcik) this.aoKirli = true;
      else if (this.aoKirli || !ayni) { const c = r.getClearColor(_renk), a = r.getClearAlpha(); this._ao(); r.setClearColor(c, a); }
      const parla = this.p.bloomStrength > 0.001; if (parla) this._parla();
      const m = this.mBirlesim; m.uniforms.uParlama.value = parla ? 1 : 0; m.uniforms.toneMappingExposure.value = r.toneMappingExposure;
      if (this.ton !== r.toneMapping) { this.ton = r.toneMapping; m.defines = TON[this.ton] ? { SF_TON: TON[this.ton] } : {}; m.needsUpdate = true; }
      this._gec(m, this.rtRenk);
      this._gec(this.mSon, null);
    }
    r.autoClear = oto;
  }

  dispose() {
    this.rtSahne.depthTexture?.dispose(); this.rtNormal?.depthTexture?.dispose();
    for (const k of ['rtSahne', 'rtNormal', 'rtAO', 'rtPd', 'rtRenk', 'mNormal', 'mAO', 'mPd', 'mParlak', 'mBirlesim', 'mSon', 'mKopya', 'parlama', 'quad']) this[k]?.dispose();
    this.doku?.forEach(t => t.dispose());
  }
}
const _renk = new THREE.Color();
