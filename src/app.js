// Sahne, katmanlar, kesit/röntgen/patlatma, kamera. UI bu dosyanın döndürdüğü `app` nesnesini kullanır.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { S, CYL } from './spec.js'; import { K } from './kin.js'; import { G } from './geo.js'; import { createMaterials, CLIP } from './materials.js'; import { createSim } from './sim.js';
export const LAYERS = { govde: 'Blok ve karter', kafa: 'Silindir kafaları', supap: 'Supap mekanizması', zamanlama: 'Zincir ve eksantrikler', krank: 'Krank, biyel, piston', emme: 'Emme', egzoz: 'Egzoz', turbo: 'Turbolar', yakit: 'Yakıt ve ateşleme', yag: 'Yağlama ve soğutma', hibrit: 'MGU-K (hibrit)', sanziman: 'Şanzıman' };
export const VIEWS = { // konum ve hedef, mm
  genel: { ad: 'Genel', p: [1180, 900, 1180], t: [0, 120, 130] }, arka: { ad: 'Ön çapraz', p: [1080, 760, -1280], t: [0, 110, 0] }, ust: { ad: 'Motor bölmesi', p: [0, 1150, 1010], t: [0, 200, 130] },
  on: { ad: 'Ön', p: [0, 200, -1500], t: [0, 120, 0] }, yan: { ad: 'Yan', p: [1500, 160, 0], t: [0, 120, 20] }, silindir: { ad: 'Silindir', p: [420, 560, -900], t: [90, 170, -100] }, turbo: { ad: 'Turbo', p: [980, 210, 560], t: [330, 60, 130] }, alt: { ad: 'Alt', p: [700, -620, -700], t: [0, 0, 0] } };
export const CUT_VIEWS = { enine: { p: [-330, 470, -1450], t: [0, 130, 0] }, boyuna: { p: [1330, -330, -420], t: [120, 150, 10] } };
const SC = .01; // mm -> dünya (dm)
function studio(renderer) { // yumuşak kutu ışıklı stüdyo ortamı
  const s = new THREE.Scene(), box = (x, y, z, w, h, d, c, i) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  s.add(new THREE.Mesh(new THREE.SphereGeometry(40, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 p;void main(){float y=p.y;vec3 c=mix(vec3(.10,.09,.07),vec3(.30,.31,.33),smoothstep(-.25,.35,y));c=mix(c,vec3(.55,.56,.58),smoothstep(.4,1.,y));gl_FragColor=vec4(c,1.);}' })));
  box(0, 22, 0, 20, 9, .1, '#fff', 7); box(-24, 9, -10, 5, 18, .1, '#fff', 6); box(24, 10, -14, 4, 20, .1, '#eaf0ff', 6); box(10, 8, 26, 14, 5, .1, '#fff6e8', 5); box(-14, 5, 24, 3, 14, .1, '#fff', 5); box(0, 6, -28, 22, 3, .1, '#fff', 4);
  const g = new THREE.PMREMGenerator(renderer), t = g.fromScene(s, .015).texture; g.dispose(); return t;
}
export async function createApp(host, { mods = ['block', 'crank', 'timing', 'mgu', 'heads', 'air'], onProgress = () => {}, preserve = false, pixelRatio } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: preserve, powerPreference: 'high-performance' });
  renderer.setPixelRatio(pixelRatio || Math.min(devicePixelRatio, 2)); renderer.localClippingEnabled = true; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.type = THREE.PCFShadowMap; host.appendChild(renderer.domElement);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1, .5, 200); scene.environment = studio(renderer); scene.environmentIntensity = .95;
  const sun = new THREE.DirectionalLight('#fff', 1.6); sun.position.set(9, 16, -9); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 45 }); sun.shadow.bias = -.0004; sun.shadow.normalBias = .02; scene.add(sun);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: .3 })); floor.rotation.x = -Math.PI / 2; floor.position.y = -2.6; floor.receiveShadow = true; scene.add(floor);
  const controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true; controls.dampingFactor = .08; controls.minDistance = 2; controls.maxDistance = 40; controls.zoomSpeed = .8;
  const M = createMaterials(), st = createSim(), root = new THREE.Group(); root.scale.setScalar(SC); scene.add(root);
  const registry = [], updaters = [], handlers = {}, layers = Object.fromEntries(Object.entries(LAYERS).map(([id, ad]) => [id, { id, ad, visible: true }]));
  let explode = 0, hi = null, iso = null, tween = null, mode = 'tam', cut = { axis: 'enine', pos: .17 };
  const app = { THREE, S, K, G, CYL, M, st, scene, camera, controls, renderer, root, registry, layers, updaters, views: VIEWS, cutViews: CUT_VIEWS, get mode() { return mode; }, get cut() { return cut; }, get explode() { return explode; }, get isolated() { return iso; } };
  app.on = (e, f) => (handlers[e] ??= []).push(f); const emit = (e, d) => (handlers[e] || []).forEach(f => f(d));
  const ctx = { THREE, S, K, G, M, CYL, st, app,
    reg(obj, meta) { obj.userData.part = meta; registry.push({ ...meta, obj, base: obj.position.clone() }); obj.traverse(o => { if (o.isMesh) { o.castShadow ??= true; o.castShadow = o.receiveShadow = !o.userData.noShadow; } }); return obj; },
    mesh(g, m, o = {}) { const x = new THREE.Mesh(g, m); Object.assign(x, o); return x; } };
  let done = 0; const errors = [];
  for (const m of mods) { onProgress(done / mods.length, m); await new Promise(r => setTimeout(r)); try { const mod = await import(`./parts/${m}.js`); const r = await mod.build(ctx); root.add(r.root); if (r.update) updaters.push(r.update); } catch (e) { errors.push(m + ': ' + e.message); console.error(m, e); } done++; }
  { const t = performance.now(), seen = new Set(); let v0 = 0, v1 = 0; root.traverse(o => { if (o.isMesh && !seen.has(o.geometry)) { seen.add(o.geometry); v0 += o.geometry.attributes.position.count; G.weld(o.geometry); v1 += o.geometry.attributes.position.count; } }); app.weld = { once: v0, sonra: v1, ms: Math.round(performance.now() - t) }; }
  app.errors = errors; onProgress(1, '');
  const vis = () => registry.forEach(r => { r.obj.visible = iso ? r.id === iso : layers[r.layer]?.visible !== false; });
  app.setLayer = (id, v) => { layers[id].visible = v; vis(); emit('layers'); };
  app.setIsolate = id => { iso = id; vis(); emit('isolate', id); };
  app.setExplode = e => { explode = e; registry.forEach(r => { const p = r.patla || [0, 0, 0]; r.obj.position.set(r.base.x + p[0] * e, r.base.y + p[1] * e, r.base.z + p[2] * e); }); emit('explode', e); };
  app.setCut = c => { cut = { ...cut, ...c }; if (cut.axis === 'enine') { const z = -260 + cut.pos * 560; CLIP.normal.set(0, 0, 1); CLIP.constant = -z * SC; } else { const u = 110 - cut.pos * 220; CLIP.normal.set(-Math.SQRT1_2, Math.SQRT1_2, 0); CLIP.constant = u * SC; } if (app.setMode) prune(); emit('cut', cut); };
  app.setMode = m => { mode = m; M.setMode(m); prune(); emit('mode', m); };
  // Kesitte, kesilip atılan yarıda kalan dış parçaların (turbo çarkı, cıvata, kelepçe) havada asılı kalmasını önler
  const OUTER = new Set(['turbo', 'egzoz', 'emme', 'yag', 'govde']), bb = new THREE.Box3(), bc = new THREE.Vector3();
  function prune() { for (const r of registry) if (OUTER.has(r.layer)) r.obj.traverse(o => { if (!o.isMesh || o.userData.hi || o.material.userData?.housing) return; let v = true; if (mode === 'kesit') { o.updateWorldMatrix(true, false); if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); bb.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld).getCenter(bc); v = CLIP.distanceToPoint(bc) > -.05; } if (o.userData.kesit !== v) { o.userData.kesit = v; o.visible = v; } }); }
  app.setCut({});
  app.setView = (id, animate = true) => { const v = typeof id === 'string' ? VIEWS[id] || CUT_VIEWS[cut.axis] : id; const a = camera.aspect < 1 ? 1 / Math.max(.45, camera.aspect) * .92 : 1, t = new THREE.Vector3(...v.t).multiplyScalar(SC), p = new THREE.Vector3(...v.p).sub(new THREE.Vector3(...v.t)).multiplyScalar(SC * a).add(t); if (!animate) { camera.position.copy(p); controls.target.copy(t); controls.update(); tween = null; } else tween = { p0: camera.position.clone(), t0: controls.target.clone(), p, t, k: 0 }; emit('view', id); };
  controls.addEventListener('start', () => { tween = null; });
  const hiMat = new THREE.MeshBasicMaterial({ color: '#e4002b', transparent: true, opacity: .35, depthTest: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), hiG = [];
  app.highlight = id => { if (id === hi) return; hi = id; hiG.splice(0).forEach(m => m.removeFromParent()); if (id) for (const r of registry) if (r.id === id) { const l = []; r.obj.traverse(o => { if (o.isMesh && !o.userData.hi) l.push(o); }); l.forEach(o => { const h = o.isInstancedMesh ? new THREE.InstancedMesh(o.geometry, hiMat, o.count) : new THREE.Mesh(o.geometry, hiMat); if (o.isInstancedMesh) h.instanceMatrix = o.instanceMatrix; h.userData.hi = true; h.raycast = () => {}; o.add(h); hiG.push(h); }); } emit('highlight', id); };
  const ray = new THREE.Raycaster(), pt = new THREE.Vector2();
  app.pick = (x, y) => { const r = renderer.domElement.getBoundingClientRect(); pt.set((x - r.left) / r.width * 2 - 1, -(y - r.top) / r.height * 2 + 1); ray.setFromCamera(pt, camera);
    for (const h of ray.intersectObject(root, true)) { const mt = h.object.material; if (mt?.userData?.housing && (mode === 'rontgen' || (mode === 'kesit' && CLIP.distanceToPoint(h.point) < 0))) continue; let o = h.object, ok = true, part = null; while (o) { if (!o.visible) ok = false; if (!part && o.userData.part) part = o.userData.part; o = o.parent; } if (ok && part) return { part, point: h.point }; } return null; };
  app.resize = () => { const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); };
  let fr = 0; const dirty = () => { renderer.shadowMap.needsUpdate = true; }; ['layers', 'isolate', 'explode', 'cut', 'mode'].forEach(e => app.on(e, dirty));
  app.render = () => { if (fr++ % 6 === 0) dirty(); renderer.render(scene, camera); }; // gölge 6 karede bir: üçgen yükünü yarıya indirir
  app.syncParts = () => { for (const u of updaters) u(st, app); };
  let slow = 0, cnt = 0; // zayıf GPU'da çözünürlüğü kademeli düşürür
  const adapt = dt => { slow += dt; if (++cnt < 45) return; const pr = renderer.getPixelRatio(); if (slow / cnt > 1 / 28 && pr > 1) renderer.setPixelRatio(Math.max(1, pr * .75)); slow = cnt = 0; };
  app.tick = dt => { adapt(dt); st.step(dt); app.syncParts(); if (tween) { tween.k = Math.min(1, tween.k + dt / .9); const e = 1 - (1 - tween.k) ** 3; camera.position.lerpVectors(tween.p0, tween.p, e); controls.target.lerpVectors(tween.t0, tween.t, e); if (tween.k >= 1) tween = null; } controls.update(); emit('tick', dt); app.render(); };
  new ResizeObserver(app.resize).observe(host); app.resize(); app.setLayer('sanziman', false); app.setView('genel', false); app.syncParts();
  return app;
}
