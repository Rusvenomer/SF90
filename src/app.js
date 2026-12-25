// Sahne, katmanlar, kesit/röntgen/patlatma, stüdyo aydınlatma, termal durum ve kamera.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { S, CYL } from './spec.js';
import { K } from './kin.js';
import { G } from './geo.js';
import { createMaterials, CLIP } from './materials.js';
import { createSim } from './sim.js';
import { createRenderSystem, STUDIOS, QUALITIES } from './render.js';

export const LAYERS = {
  govde: 'Blok ve karter', kafa: 'Silindir kafaları', supap: 'Supap mekanizması',
  zamanlama: 'Zincir ve eksantrikler', krank: 'Krank, biyel, piston', emme: 'Emme',
  egzoz: 'Egzoz', turbo: 'Turbolar', yakit: 'Yakıt ve ateşleme',
  yag: 'Yağlama ve soğutma', hibrit: 'MGU-K (hibrit)', sanziman: 'Şanzıman',
};
export const VIEWS = { // konum ve hedef, mm
  genel: { ad: 'Genel', p: [1180, 900, 1180], t: [0, 120, 130] },
  arka: { ad: 'Ön çapraz', p: [1080, 760, -1280], t: [0, 110, 0] },
  ust: { ad: 'Motor bölmesi', p: [0, 1150, 1010], t: [0, 200, 130] },
  on: { ad: 'Ön', p: [0, 200, -1500], t: [0, 120, 0] },
  yan: { ad: 'Yan', p: [1500, 160, 0], t: [0, 120, 20] },
  silindir: { ad: 'Silindir', p: [420, 560, -900], t: [90, 170, -100] },
  turbo: { ad: 'Turbo', p: [980, 210, 560], t: [330, 60, 130] },
  alt: { ad: 'Alt', p: [700, -620, -700], t: [0, 0, 0] },
};
export const CUT_VIEWS = {
  enine: { p: [-330, 470, -1450], t: [0, 130, 0] },
  boyuna: { p: [1330, -330, -420], t: [120, 150, 10] },
};
const SC = 0.01; // mm -> dünya (dm)

export async function createApp(host, {
  mods = ['block', 'crank', 'timing', 'mgu', 'heads', 'air'],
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
  const layers = Object.fromEntries(Object.entries(LAYERS).map(([id, ad]) => [id, { id, ad, visible: true }]));
  let explode = 0, hi = null, iso = null, tween = null, mode = 'tam', cut = { axis: 'enine', pos: 0.17 };
  let thermalOverride = null;

  const app = {
    THREE, S, K, G, CYL, M, st, scene, camera, controls, renderer, root, registry, layers, updaters,
    views: VIEWS, cutViews: CUT_VIEWS, studios: STUDIOS, qualities: QUALITIES,
    get mode() { return mode; },
    get cut() { return cut; },
    get explode() { return explode; },
    get isolated() { return iso; },
    get studio() { return rsys.studio; },
    get quality() { return rsys.quality; },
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

  let done = 0;
  const errors = [];
  for (const m of mods) {
    onProgress(done / mods.length, m);
    await new Promise(r => setTimeout(r));
    try {
      const mod = await import(`./parts/${m}.js`);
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
  onProgress(1, '');

  const vis = () => registry.forEach(r => { r.obj.visible = iso ? r.id === iso : layers[r.layer]?.visible !== false; });
  app.setLayer = (id, v) => { layers[id].visible = v; vis(); emit('layers'); };
  app.setIsolate = id => { iso = id; vis(); emit('isolate', id); };
  app.setExplode = e => {
    explode = e;
    registry.forEach(r => {
      const p = r.patla || [0, 0, 0];
      r.obj.position.set(r.base.x + p[0] * e, r.base.y + p[1] * e, r.base.z + p[2] * e);
    });
    rsys.setExplode(e);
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
    if (app.setMode) prune();
    emit('cut', cut);
  };
  app.setMode = m => {
    mode = m;
    M.setMode(m, STUDIOS[rsys.studio]?.cutTone || 1);
    prune();
    emit('mode', m);
  };
  app.setStudio = id => {
    rsys.setStudio(id);
    if (mode === 'kesit') M.setMode('kesit', STUDIOS[rsys.studio]?.cutTone || 1);
    emit('studio', rsys.studio);
  };
  app.setQuality = q => {
    rsys.setQuality(q);
    emit('quality', rsys.quality);
  };
  app.setThermalOverride = v => {
    thermalOverride = v;
    M.setThermal(v ?? st.exhaustHeat);
  };

  // Kesitte, kesilip atılan yarıda kalan dış parçaların (turbo çarkı, cıvata, kelepçe) havada asılı kalmasını önler
  const OUTER = new Set(['turbo', 'egzoz', 'emme', 'yag', 'govde']);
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
    emit('view', id);
  };
  controls.addEventListener('start', () => { tween = null; });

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
    rsys.resize(w, h);
  };

  let fr = 0;
  const dirty = () => { rsys.setShadowDirty(); };
  ['layers', 'isolate', 'explode', 'cut', 'mode', 'studio', 'quality'].forEach(e => app.on(e, dirty));

  app.render = () => {
    if (!st.paused && st.running && (mode !== 'tam' || explode > 0.01) && (fr++ % 6 === 0)) dirty();
    rsys.render(mode);
  };
  app.syncParts = () => { for (const u of updaters) u(st, app); };

  let slow = 0, cnt = 0;
  const adapt = dt => {
    if (pixelRatio) return; // ekran görüntüsü veya sabit oran modunda dokunma
    slow += dt;
    if (++cnt < 60) return;
    const pr = renderer.getPixelRatio();
    if (slow / cnt > 1 / 24 && pr > 1) renderer.setPixelRatio(Math.max(1, pr * 0.8));
    slow = cnt = 0;
  };

  app.tick = dt => {
    adapt(dt);
    st.step(dt);

    // Canlı egzoz termal ışıması: yüksek devir + yükte Inconel manifold kızarır
    const rpmNorm = Math.max(0, (st.rpm - 3200) / (S.REDLINE - 3200));
    const targetHeat = st.running ? Math.min(1.12, Math.pow(rpmNorm, 1.35) * (0.28 + 0.92 * st.load)) : 0;
    const rate = targetHeat > st.exhaustHeat ? dt * 0.72 : dt * 0.28;
    st.exhaustHeat += (targetHeat - st.exhaustHeat) * Math.min(1, rate);
    M.setThermal(thermalOverride ?? st.exhaustHeat);

    app.syncParts();
    if (tween) {
      tween.k = Math.min(1, tween.k + dt / 0.9);
      const e = 1 - (1 - tween.k) ** 3;
      camera.position.lerpVectors(tween.p0, tween.p, e);
      controls.target.lerpVectors(tween.t0, tween.t, e);
      if (tween.k >= 1) tween = null;
    }
    controls.update();
    emit('tick', dt);
    app.render();
  };

  new ResizeObserver(app.resize).observe(host);
  app.resize();
  app.setLayer('sanziman', false);
  app.setView('genel', false);
  app.syncParts();
  return app;
}
