// Stüdyo aydınlatma, fotoğrafik softbox IBL, arka plan, gölge ve kalite kademeleri. Geçişler hat.js'te.
import * as THREE from 'three';
import { CizimHatti } from './hat.js';
import { cihazBilgisi, KADEMELER } from './kalite.js';
import { STUDIOS, makeBackdropTex, makeSoftboxTex, makeSpotTex, buildStudioIBL, makeContactShadowTex } from './studio.js';
export { STUDIOS };

export const QUALITIES = {
  ultra: { ad: 'Ultra', useComposer: true, aoScale: 0.72, maxAoWidth: 1440, aoSamples: 16, pdSamples: 10, msaa: 4, shadowSize: 4096, maxDpr: 2.0, sharp: 0.34 },
  yuksek: { ad: 'Yüksek', useComposer: true, aoScale: 0.55, maxAoWidth: 960, aoSamples: 12, pdSamples: 8, msaa: 2, shadowSize: 2048, maxDpr: 1.5, sharp: 0.28 },
  performans: { ad: 'Performans', useComposer: false, aoScale: 0, maxAoWidth: 0, aoSamples: 0, pdSamples: 0, msaa: 4, shadowSize: 2048, maxDpr: 1.25, sharp: 0 },
};

export function createRenderSystem(host, { preserve = false, pixelRatio, studio = 'giallo', quality = 'auto' } = {}) {
  let studioId = STUDIOS[studio] ? studio : 'giallo';

  // Kenar yumuşatma hat.js'teki çok örnekli hedefte yapılır; tuvalin kendisi yalnız son tam ekran geçişi alır
  const renderer = new THREE.WebGLRenderer({
    antialias: false,
    depth: false,
    alpha: false,
    preserveDrawingBuffer: preserve,
    powerPreference: 'high-performance',
  });
  const cihaz = cihazBilgisi(renderer);
  // 'auto': ölçüm yapılana kadar Yüksek (yazılım çiziminde Performans); gerçek kademeyi app.kaliteBul ve uyum seçer
  let otoKalite = !QUALITIES[quality], kademe = cihaz.yazilim ? 4 : 1;
  let qualityId = otoKalite ? KADEMELER[kademe].q : quality;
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
  shadowMat.depthWrite = false; // AO derinliği ana geçişten alınıyor; zemin AO'ya girmesin
  const shadowMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), shadowMat);
  // Yalnız gölge kamerasının zemindeki izi çizilir: dışında gölge zaten yoktur, boşuna saydam piksel işlenmez
  const zeminIzi = b => {
    const d = sun.position.clone().sub(sun.target.position), yatay = Math.hypot(d.x, d.z), t = (sun.target.position.y + 2.6) / d.y;
    const sag = new THREE.Vector3(d.z / yatay, 0, -d.x / yatay), ust = new THREE.Vector3(0, 1, 0);
    shadowMesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(sag, new THREE.Vector3().crossVectors(ust, sag), ust));
    shadowMesh.position.set(sun.target.position.x - d.x * t, -2.6, sun.target.position.z - d.z * t);
    shadowMesh.scale.set(b * 1.02, b * 1.02 * d.length() / d.y, 1);
  };
  zeminIzi(6.8);
  shadowMesh.receiveShadow = true;
  shadowMesh.userData.noGtao = true;
  shadowMesh.renderOrder = -1;
  floorGroup.add(shadowMesh);
  scene.add(floorGroup);

  let pmrem = new THREE.PMREMGenerator(renderer);
  const softTex = makeSoftboxTex(0.28);
  const spotTex = makeSpotTex();
  const envCache = new Map();
  const bgCache = new Map();
  const contactCache = new Map();

  let hat = null;
  let curW = 1, curH = 1, explodeAmt = 0, dynScale = 1.0, shadowWide = false;

  const effectiveDpr = () => {
    const q = QUALITIES[qualityId];
    const base = pixelRatio ? Math.min(pixelRatio, q.maxDpr) : Math.min(devicePixelRatio || 1, q.maxDpr);
    return Math.max(0.5, base * dynScale);
  };

  function hatKur() {
    hat?.dispose();
    hat = new CizimHatti(renderer, scene, camera, QUALITIES[qualityId]);
    hat.setStudio(STUDIOS[studioId]);
    syncSizes();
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

    hat?.setStudio(p);
    renderer.shadowMap.needsUpdate = true;
  }

  function applyQuality(qId, olcek = 1) {
    const q = QUALITIES[qId] ? qId : 'yuksek';
    dynScale = pixelRatio ? 1 : olcek;
    if (q === qualityId && hat) { syncSizes(); return; }
    qualityId = q;
    const boy = QUALITIES[q].shadowSize;
    if (sun.shadow.mapSize.x !== boy) {
      sun.shadow.map?.dispose?.();
      sun.shadow.map = null;
      sun.shadow.mapSize.set(boy, boy);
      renderer.shadowMap.needsUpdate = true;
    }
    hatKur();
  }

  // 'auto' kademesi: kalite + çözünürlük ölçeği
  function setKademe(i) {
    kademe = Math.max(0, Math.min(KADEMELER.length - 1, i));
    applyQuality(KADEMELER[kademe].q, KADEMELER[kademe].s);
  }

  function setQuality(q) {
    otoKalite = !QUALITIES[q];
    if (otoKalite) setKademe(kademe); else applyQuality(q);
  }

  // Aynı boya yeniden ayarlamak tuvali siler (bir kare boş görünür); gerçekten değiştiyse yapılır
  let boyImza = '';
  function syncSizes() {
    const dpr = effectiveDpr(), im = `${curW}x${curH}x${dpr}`;
    if (im !== boyImza) {
      boyImza = im;
      renderer.setPixelRatio(dpr);
      renderer.setSize(curW, curH);
      camera.aspect = curW / curH;
      camera.updateProjectionMatrix();
    }
    hat?.setSize(renderer.domElement.width, renderer.domElement.height);
  }

  function resize(w, h) {
    if (!w || !h) return false;
    const once = boyImza;
    curW = w;
    curH = h;
    syncSizes();
    return once !== boyImza;
  }

  function setShadowSpread(wide) {
    const w = !!wide;
    if (w === shadowWide) return;
    shadowWide = w;
    const b = w ? 9.2 : 6.8;
    Object.assign(sun.shadow.camera, { left: -b, right: b, top: b, bottom: -b });
    sun.shadow.camera.updateProjectionMatrix();
    zeminIzi(b);
    renderer.shadowMap.needsUpdate = true;
  }

  function setExplode(e) {
    explodeAmt = e;
    const p = STUDIOS[studioId];
    contactMat.opacity = p.contactOpacity * Math.max(0.15, 1 - e * 0.72);
    shadowMat.opacity = p.shadowOpacity * Math.max(0.45, 1 - e * 0.35);
    if (hat) hat.aoKirli = true;
  }

  function render(mode) {
    floorGroup.visible = camera.position.y > -2.0;

    renderer.info.autoReset = false; // sayaçlar karenin bütün geçişlerini toplasın
    renderer.info.reset();
    hat.render(mode !== 'rontgen');
  }

  // Bir karenin gerçek süresi (ms): önceki işler bitirilir, kare çizilir, ekran kartının bitirmesi beklenir
  const gl = renderer.getContext(), nokta = new Uint8Array(4);
  const bitir = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, nokta);
  function sonda(mode) {
    bitir();
    hat.aoKirli = true;
    const t = performance.now();
    render(mode);
    bitir();
    return performance.now() - t;
  }

  // Ekran bağlamı kaybolup geri gelince (telefonda arka plan, sürücü sıfırlaması) çizilmiş hedefler boştur
  function yenidenKur() {
    envCache.clear();
    pmrem = new THREE.PMREMGenerator(renderer);
    hat = null; boyImza = '';
    sun.shadow.map = null;
    applyStudio(studioId);
    hatKur();
  }

  function dispose() {
    hat?.dispose();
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
  hatKur();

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
    setQuality,
    setKademe,
    sonda,
    yenidenKur,
    setExplode,
    setShadowSpread,
    markAoDirty: () => { if (hat) hat.aoKirli = true; },
    resize,
    render,
    dispose,
    setShadowDirty: () => { renderer.shadowMap.needsUpdate = true; },
    get studio() { return studioId; },
    get quality() { return qualityId; },
    get dynamicScale() { return dynScale; },
    get otoKalite() { return otoKalite; },
    get kademe() { return kademe; },
    get cihaz() { return cihaz; },
    get isSoftware() { return cihaz.yazilim; },
    get maxAnisotropy() { return renderer.capabilities.getMaxAnisotropy(); },
  };
}
