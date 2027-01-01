// Sahne, katmanlar, kesit/röntgen/patlatma, iç hacim gizleme (occlusion),
// isteğe bağlı çizim (on-demand render), akustik kamera açısı ve stüdyo kontrolü.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { S, CYL } from './spec.js';
import { K } from './kin.js';
import { G } from './geo.js';
import { createMaterials, CLIP } from './materials.js';
import { createSim } from './sim.js';
import { createRenderSystem, STUDIOS, QUALITIES } from './render.js';
import { createUyum, ilkKademe, tahmin, KADEMELER } from './kalite.js';
import { createOnDerinlik } from './onderinlik.js';

export const LAYERS = {
  govde: 'Blok ve karter', kafa: 'Silindir kafaları', supap: 'Supap mekanizması',
  zamanlama: 'Zincir ve eksantrikler', krank: 'Krank, biyel, piston', emme: 'Emme',
  hava: 'Hava boruları, filtreler, intercooler',
  egzoz: 'Egzoz', turbo: 'Turbolar', yakit: 'Yakıt ve ateşleme',
  yag: 'Yağlama ve soğutma', hibrit: 'MGU-K (hibrit)', sanziman: 'Şanzıman',
};
const GIZLI = new Set(['hava']); // açılışta kapalı: bu parçalar gerçek çizimden değil ve motorun önünü kapatır
export const VIEWS = { // konum ve hedef, mm
  genel: { ad: 'Genel', p: [1330, 960, 1330], t: [20, 125, 150] },
  arka: { ad: 'Ön çapraz', p: [1080, 760, -1280], t: [0, 110, 0] },
  ust: { ad: 'Motor bölmesi', p: [0, 1150, 1010], t: [0, 200, 130] },
  on: { ad: 'Ön', p: [0, 200, -1500], t: [0, 120, 0] },
  yan: { ad: 'Yan', p: [1500, 160, 0], t: [0, 120, 20] },
  silindir: { ad: 'Silindir', p: [420, 560, -900], t: [90, 170, -100] },
  turbo: { ad: 'Turbo', p: [1260, 330, 660], t: [440, 110, 170] },
  alt: { ad: 'Alt', p: [700, -620, -700], t: [0, 0, 0] },
};
export const CUT_VIEWS = {
  enine: { p: [-330, 470, -1450], t: [0, 130, 0] },
  boyuna: { p: [1330, -330, -420], t: [120, 150, 10] },
};
const SC = 0.01; // mm -> dünya (dm)

// Tam ve kapalı görünümde dış gövdelerin tamamen örttüğü iç parçalar
const SEALED_OCCLUDERS = {
  krank: ['govde', 'kafa', 'zamanlama'],
  biyel: ['govde', 'kafa', 'zamanlama'],
  piston: ['govde', 'kafa', 'zamanlama'],
  gomlek: ['govde', 'kafa', 'zamanlama'],
  supap: ['kafa', 'zamanlama'],
  'supap-yuvasi': ['kafa', 'zamanlama'],
  kulbutor: ['kafa', 'zamanlama'],
  'eksantrik-egzoz': ['kafa', 'zamanlama'],
  'eksantrik-emme': ['kafa', 'zamanlama', 'yakit'], // ön üçlü kam yüksek basınç pompasını sürer
  buji: ['kafa', 'yakit'],
  zincir: ['govde', 'zamanlama'],
  zincirray: ['govde', 'zamanlama'],
  aradisli: ['govde', 'zamanlama'],
  krankdislisi: ['govde', 'zamanlama'],
  fazlayici: ['govde', 'zamanlama'],
};

export async function createApp(host, {
  mods = ['block', 'crank', 'timing', 'mgu', 'heads', 'air', 'vadi', 'egzoz'],
  onProgress = () => {},
  preserve = false,
  pixelRatio,
  studio = 'giallo',
  quality = 'auto',
} = {}) {
  const rsys = createRenderSystem(host, { preserve, pixelRatio, studio, quality });
  const { renderer, scene, camera } = rsys;

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 2;
  controls.maxDistance = 40;
  controls.zoomSpeed = 0.8;

  const M = createMaterials(rsys.maxAnisotropy);
  const st = createSim();
  st.exhaustHeat = 0.08;
  const root = new THREE.Group();
  root.scale.setScalar(SC);
  scene.add(root);

  const registry = [], updaters = [], handlers = {};
  const layers = Object.fromEntries(Object.entries(LAYERS).map(([id, ad]) => [id, { id, ad, visible: !GIZLI.has(id) }]));
  let explode = 0, hi = null, iso = null, tween = null, mode = 'tam', cut = { axis: 'enine', pos: 0.17 };
  let thermalOverride = null;
  let renderDirty = true;

  const app = {
    THREE, S, K, G, CYL, M, st, scene, camera, controls, renderer, root, registry, layers, updaters,
    views: VIEWS, cutViews: CUT_VIEWS, studios: STUDIOS, qualities: QUALITIES,
    get mode() { return mode; },
    get cut() { return cut; },
    get explode() { return explode; },
    get isolated() { return iso; },
    get studio() { return rsys.studio; },
    get quality() { return rsys.quality; },
    get otoKalite() { return rsys.otoKalite; },
    get olcek() { return rsys.dynamicScale; },
    get cihaz() { return rsys.cihaz; },
  };
  app.on = (e, f) => (handlers[e] ??= []).push(f);
  const emit = (e, d) => (handlers[e] || []).forEach(f => f(d));

  const ctx = {
    THREE, S, K, G, M, CYL, st, app,
    reg(obj, meta) {
      obj.userData.part = meta;
      registry.push({ ...meta, obj, base: obj.position.clone() });
      obj.traverse(o => { if (o.isMesh) { o.castShadow ??= true; o.castShadow = o.receiveShadow = !o.userData.noShadow; } });
      return obj;
    },
    mesh(g, m, o = {}) { const x = new THREE.Mesh(g, m); Object.assign(x, o); return x; },
  };

  // Tüm parça modüllerini paralel ön-yükle, ilerleme çubuğunu koruyarak sırayla kur
  const modPromises = mods.map(m => import(`./parts/${m}.js`));
  let done = 0;
  const errors = [];
  for (let i = 0; i < mods.length; i++) {
    const m = mods[i];
    onProgress(done / mods.length, m);
    await new Promise(r => setTimeout(r));
    try {
      const mod = await modPromises[i];
      const r = await mod.build(ctx);
      root.add(r.root);
      if (r.update) updaters.push(r.update);
    } catch (e) {
      errors.push(m + ': ' + e.message);
      console.error(m, e);
    }
    done++;
  }
  {
    const t = performance.now(), seen = new Set();
    let v0 = 0, v1 = 0;
    root.traverse(o => {
      if (o.isMesh && !seen.has(o.geometry)) {
        seen.add(o.geometry);
        v0 += o.geometry.attributes.position.count;
        G.weld(o.geometry);
        v1 += o.geometry.attributes.position.count;
      }
    });
    app.weld = { once: v0, sonra: v1, ms: Math.round(performance.now() - t) };
  }
  app.errors = errors;
  // Apple ve telefon kartları örtülen pikseli zaten eler; orada kurulmaz
  app.onDerinlik = rsys.cihaz.karolu ? null : createOnDerinlik(app);
  onProgress(1, '');

  const markDirty = () => { renderDirty = true; };
  app.invalidate = markDirty;
  const updateShadowSpread = () => {
    rsys.setShadowSpread(explode > 0.05 || layers.sanziman?.visible !== false);
  };

  const vis = () => {
    const sealed = mode === 'tam' && explode < 0.005 && !iso;
    let changed = false;
    for (let i = 0; i < registry.length; i++) {
      const r = registry[i];
      let show = iso ? r.id === iso : layers[r.layer]?.visible !== false;
      if (show && sealed) {
        const req = SEALED_OCCLUDERS[r.id];
        if (req) {
          let occluded = true;
          for (let j = 0; j < req.length; j++) {
            if (layers[req[j]]?.visible === false) { occluded = false; break; }
          }
          if (occluded) show = false;
        }
      }
      if (r.obj.visible !== show) {
        r.obj.visible = show;
        changed = true;
      }
    }
    if (changed) {
      rsys.markAoDirty();
      rsys.setShadowDirty();
      app.syncParts(true);
      markDirty();
    }
  };

  app.setLayer = (id, v) => {
    layers[id].visible = v;
    vis();
    updateShadowSpread();
    markDirty();
    emit('layers');
  };
  app.setIsolate = id => {
    iso = id;
    vis();
    updateShadowSpread();
    markDirty();
    emit('isolate', id);
  };
  app.setExplode = e => {
    explode = e;
    for (let i = 0; i < registry.length; i++) {
      const r = registry[i];
      const p = r.patla || [0, 0, 0];
      r.obj.position.set(r.base.x + p[0] * e, r.base.y + p[1] * e, r.base.z + p[2] * e);
    }
    vis();
    updateShadowSpread();
    rsys.setExplode(e);
    markDirty();
    emit('explode', e);
  };
  app.setCut = c => {
    cut = { ...cut, ...c };
    if (cut.axis === 'enine') {
      const z = -260 + cut.pos * 560;
      CLIP.normal.set(0, 0, 1);
      CLIP.constant = -z * SC;
    } else {
      const u = 110 - cut.pos * 220;
      CLIP.normal.set(-Math.SQRT1_2, Math.SQRT1_2, 0);
      CLIP.constant = u * SC;
    }
    M.syncClip();
    if (app.setMode) prune();
    rsys.markAoDirty();
    markDirty();
    emit('cut', cut);
  };
  app.setMode = m => {
    mode = m;
    M.setMode(m, STUDIOS[rsys.studio]?.cutTone || 1);
    vis();
    prune();
    rsys.markAoDirty();
    markDirty();
    emit('mode', m);
  };
  app.setStudio = id => {
    rsys.setStudio(id);
    if (mode === 'kesit') M.setMode('kesit', STUDIOS[rsys.studio]?.cutTone || 1);
    markDirty();
    emit('studio', rsys.studio);
  };
  app.setQuality = q => { // 'auto' ya da QUALITIES anahtarı; elle seçilen kaliteye uyum dokunmaz
    rsys.setQuality(q);
    uyum?.sifirla();
    markDirty();
    emit('quality', rsys.quality);
  };
  app.setThermalOverride = v => {
    thermalOverride = v;
    M.setThermal(v ?? st.exhaustHeat, 0);
    markDirty();
  };

  // Kesitte, kesilip atılan yarıda kalan dış parçaların (turbo çarkı, cıvata, kelepçe) havada asılı kalmasını önler
  const OUTER = new Set(['turbo', 'egzoz', 'emme', 'hava', 'yag', 'govde']);
  const bb = new THREE.Box3(), bc = new THREE.Vector3();
  function prune() {
    for (const r of registry) if (OUTER.has(r.layer)) r.obj.traverse(o => {
      if (!o.isMesh || o.userData.hi || o.material.userData?.housing) return;
      let v = true;
      if (mode === 'kesit') {
        o.updateWorldMatrix(true, false);
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        bb.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld).getCenter(bc);
        v = CLIP.distanceToPoint(bc) > -0.05;
      }
      if (o.userData.kesit !== v) { o.userData.kesit = v; o.visible = v; }
    });
  }
  app.setCut({});

  app.setView = (id, animate = true) => {
    const v = typeof id === 'string' ? VIEWS[id] || CUT_VIEWS[cut.axis] : id;
    const a = camera.aspect < 1 ? 1 / Math.max(0.45, camera.aspect) * 0.92 : 1;
    const t = new THREE.Vector3(...v.t).multiplyScalar(SC);
    const p = new THREE.Vector3(...v.p).sub(new THREE.Vector3(...v.t)).multiplyScalar(SC * a).add(t);
    if (!animate) {
      camera.position.copy(p);
      controls.target.copy(t);
      controls.update();
      tween = null;
    } else {
      tween = { p0: camera.position.clone(), t0: controls.target.clone(), p, t, k: 0 };
    }
    rsys.markAoDirty();
    markDirty();
    emit('view', id);
  };
  controls.addEventListener('start', () => { tween = null; markDirty(); });
  controls.addEventListener('change', markDirty);

  const hiMat = new THREE.MeshBasicMaterial({
    color: '#e4002b', transparent: true, opacity: 0.35, depthTest: true,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const hiG = [];
  app.highlight = id => {
    if (id === hi) return;
    hi = id;
    hiG.splice(0).forEach(m => m.removeFromParent());
    if (id) for (const r of registry) if (r.id === id) {
      const l = [];
      r.obj.traverse(o => { if (o.isMesh && !o.userData.hi) l.push(o); });
      l.forEach(o => {
        const h = o.isInstancedMesh ? new THREE.InstancedMesh(o.geometry, hiMat, o.count) : new THREE.Mesh(o.geometry, hiMat);
        if (o.isInstancedMesh) h.instanceMatrix = o.instanceMatrix;
        h.userData.hi = true;
        h.userData.noGtao = true;
        h.raycast = () => {};
        o.add(h);
        hiG.push(h);
      });
    }
    markDirty();
    emit('highlight', id);
  };

  const ray = new THREE.Raycaster(), pt = new THREE.Vector2();
  app.pick = (x, y) => {
    const r = renderer.domElement.getBoundingClientRect();
    pt.set((x - r.left) / r.width * 2 - 1, -(y - r.top) / r.height * 2 + 1);
    ray.setFromCamera(pt, camera);
    for (const h of ray.intersectObject(root, true)) {
      const mt = h.object.material;
      if (mt?.userData?.housing && (mode === 'rontgen' || (mode === 'kesit' && CLIP.distanceToPoint(h.point) < 0))) continue;
      let o = h.object, ok = true, part = null;
      while (o) {
        if (!o.visible) ok = false;
        if (!part && o.userData.part) part = o.userData.part;
        o = o.parent;
      }
      if (ok && part) return { part, point: h.point };
    }
    return null;
  };

  app.resize = () => {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    if (rsys.resize(w, h)) markDirty();
  };

  // Sıfır bellek ayırmalı 3B kamera akustik perspektif bilgisi
  const _camDir = new THREE.Vector3();
  const _acoustic = { distance: 18, exhaustFacing: 0.5, topFacing: 0.3, pan: 0, mode: 'tam', studio: 'giallo' };
  app.getAcousticView = () => {
    _camDir.subVectors(camera.position, controls.target);
    const dist = _camDir.length();
    if (dist > 1e-4) _camDir.divideScalar(dist);
    else _camDir.set(0, 0, 1);
    _acoustic.distance = Math.max(2, Math.min(40, dist));
    _acoustic.exhaustFacing = (_camDir.z + 1) * 0.5;
    _acoustic.topFacing = Math.max(0, _camDir.y);
    _acoustic.pan = Math.max(-0.28, Math.min(0.28, -_camDir.x * 0.28));
    _acoustic.mode = mode;
    _acoustic.studio = rsys.studio;
    return _acoustic;
  };

  const dirty = () => { rsys.setShadowDirty(); rsys.markAoDirty(); markDirty(); };
  ['layers', 'isolate', 'explode', 'cut', 'mode', 'studio', 'quality'].forEach(e => app.on(e, dirty));

  const _lastCamPos = new THREE.Vector3(Infinity, Infinity, Infinity);
  const _lastCamQuat = new THREE.Quaternion();
  const _lastTarget = new THREE.Vector3(Infinity, Infinity, Infinity);

  // Gölge haritası yalnız iç parçalar göründüğünde ve gerçekten yer değiştirdiklerinde yenilenir: çalışırken en çok 6 karede bir
  // ve en az 5° krank dönüşünde, hareket bitince son konum için bir kez daha.
  let golgeAci = NaN, golgeKare = 0, aoAci = NaN, oynuyor = false;
  const aciFark = a => Number.isNaN(a) ? 360 : Math.abs(((st.theta - a) % 720 + 1080) % 720 - 360);
  app.render = () => {
    let bekleyen = false;
    golgeKare++;
    if (mode !== 'tam' || explode > 0.01 || iso) {
      const g = aciFark(golgeAci);
      if (g > 0.01) {
        if (golgeKare > 5 && (g >= 5 || !oynuyor)) rsys.setShadowDirty();
        else bekleyen = !oynuyor;
      }
      if (aciFark(aoAci) > 0.01 && (mode === 'kesit' || golgeKare % 6 === 0 || !oynuyor)) { rsys.markAoDirty(); aoAci = st.theta; }
    }
    if (renderer.shadowMap.needsUpdate) { golgeAci = st.theta; golgeKare = 0; }
    rsys.render(mode);
    _lastCamPos.copy(camera.position);
    _lastCamQuat.copy(camera.quaternion);
    _lastTarget.copy(controls.target);
    cizilenIsi = thermalOverride ?? st.exhaustHeat;
    renderDirty = bekleyen;
    app.kare++;
  };
  app.kare = 0;
  let cizilenIsi = -1;

  // Kirli-kontrol (dirty-checked) kinematik senkronizasyon
  let lastTheta = NaN, lastTurbo = NaN, lastLoad = NaN, lastBoost = NaN, lastVvtI = NaN, lastVvtE = NaN;
  app.syncParts = (force = false) => {
    if (!force &&
        Math.abs(st.theta - lastTheta) < 1e-4 &&
        Math.abs(st.turboAngle - lastTurbo) < 1e-4 &&
        Math.abs(st.load - lastLoad) < 1e-3 &&
        Math.abs(st.boost - lastBoost) < 1e-3 &&
        Math.abs(st.vvtI - lastVvtI) < 1e-2 &&
        Math.abs(st.vvtE - lastVvtE) < 1e-2) {
      return false;
    }
    lastTheta = st.theta;
    lastTurbo = st.turboAngle;
    lastLoad = st.load;
    lastBoost = st.boost;
    lastVvtI = st.vvtI;
    lastVvtE = st.vvtE;
    for (let i = 0; i < updaters.length; i++) updaters[i](st, app);
    renderDirty = true;
    return true;
  };

  // Kalite: 'auto' seçiliyken açılışta ölçülür, sonra kare süresine göre yavaşça uyarlanır (kalite.js)
  const maxDpr = Object.fromEntries(Object.entries(QUALITIES).map(([k, q]) => [k, q.maxDpr]));
  const tah = (ms, i, j) => tahmin(ms, i, j, devicePixelRatio || 1, maxDpr);
  const kademeyeGit = j => { rsys.setKademe(j); markDirty(); emit('quality', rsys.quality); };
  let uyum = null;
  app.kaliteBul = () => {
    if (!rsys.otoKalite || rsys.isSoftware || pixelRatio) return null;
    if (rsys.kademe !== 1) rsys.setKademe(1);
    const L = [], t0 = performance.now(); // ilk kareler derleme ve ekran kartının uyanması; en iyisi alınır
    while (L.length < 3 || (L.length < 8 && performance.now() - t0 < 160)) L.push(rsys.sonda(mode));
    const ms = Math.min(...L), j = ilkKademe(ms, rsys.cihaz, tah);
    app.olcum = { ms: +ms.toFixed(1), kademe: j };
    uyum = createUyum({ kademe: () => rsys.kademe, git: kademeyeGit, sonda: () => rsys.sonda(mode), tah });
    kademeyeGit(j);
    return app.olcum;
  };

  let lastDidRender = true, sonDpr = devicePixelRatio;
  app.tick = dt => {
    if (rsys.otoKalite) uyum?.kare(dt * 1000, lastDidRender, mode);
    if (devicePixelRatio !== sonDpr) { sonDpr = devicePixelRatio; app.resize(); markDirty(); } // başka ekrana taşındı
    st.step(dt);

    // Canlı egzoz termal ışıması: yüksek devir + yükte Inconel manifold kızarır
    const rpmNorm = Math.max(0, (st.rpm - 3200) / (S.REDLINE - 3200));
    const targetHeat = st.running ? Math.min(1.12, Math.pow(rpmNorm, 1.35) * (0.28 + 0.92 * st.load)) : 0;
    const rate = targetHeat > st.exhaustHeat ? dt * 0.72 : dt * 0.28;
    if (!st.paused) {
      st.exhaustHeat += (targetHeat - st.exhaustHeat) * Math.min(1, rate);
    }
    const pulse = (st.running && !st.paused && st.exhaustHeat > 0.15)
      ? Math.sin(st.t * 17.3) * 0.65 + Math.sin(st.t * 29.7) * 0.35
      : 0;
    M.setThermal(thermalOverride ?? st.exhaustHeat, pulse);
    // soğurken de son çizilen ısıdan gözle ayrıldıkça çiz (donmuş kızıllık kalmasın)
    if (!st.paused && (Math.abs((thermalOverride ?? st.exhaustHeat) - cizilenIsi) > 0.004 || (st.exhaustHeat > 0.15 && st.running))) {
      renderDirty = true;
    }

    const moving = !st.paused && (st.running || st.rpm > 0.5 || st.turboRpm > 5);
    if (moving) renderDirty = true;
    oynuyor = moving;

    app.syncParts(false);

    if (tween) {
      tween.k = Math.min(1, tween.k + dt / 0.9);
      const e = 1 - (1 - tween.k) ** 3;
      camera.position.lerpVectors(tween.p0, tween.p, e);
      controls.target.lerpVectors(tween.t0, tween.t, e);
      if (tween.k >= 1) tween = null;
      renderDirty = true;
    }
    controls.update();

    if (camera.position.distanceToSquared(_lastCamPos) > 1e-6 ||
        controls.target.distanceToSquared(_lastTarget) > 1e-6 ||
        Math.abs(camera.quaternion.dot(_lastCamQuat)) < 0.999995) {
      renderDirty = true;
    }

    emit('tick', dt);
    app.onDerinlik?.bak();
    if (renderDirty) {
      app.render();
      lastDidRender = true;
    } else {
      lastDidRender = false;
    }
  };

  // boy değişince tuval silinir: aynı anda çiz ki boş kare görünmesin
  new ResizeObserver(() => { app.resize(); if (renderDirty) app.render(); }).observe(host);
  renderer.domElement.addEventListener('webglcontextrestored', () => { rsys.yenidenKur(); dirty(); });
  app.resize();
  app.setLayer('sanziman', false);
  app.setView('genel', false);
  vis();
  app.syncParts(true);
  return app;
}
