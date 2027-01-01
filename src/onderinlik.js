// Ön derinlik: durağan büyük parçaların konumları tek geometride birleştirilir ve renk yazmadan önce bir kez çizilir.
// Böylece pahalı malzeme gölgelendiricisi, başka parçanın arkasında kalan pikselde hiç çalışmaz (motor burada ortalama 2,7 kat üst üste).
// Eksik olması zararsızdır (görüntü aynı kalır, yalnız kazanç azalır): görünüş değişince hemen bırakılır, durulunca yeniden kurulur.
import * as THREE from 'three';
import { HAREKETLI } from './hacim.js';

const DURULMA = 350; // ms
const OYNAR = new Set([...HAREKETLI, 'sehpa', 'sehpa-kol']); // sehpa kameraya göre açılıp kapanıyor
const BUDANAN = new Set(['turbo', 'egzoz', 'emme', 'yag', 'govde']); // app.js prune(): kesit düzlemiyle tek tek gizlenebilir

export function createOnDerinlik(app) {
  const grup = new THREE.Group(); grup.name = 'on-derinlik'; grup.matrixAutoUpdate = false; app.scene.add(grup);
  let hareketli = null, son = performance.now(), gecerli = false;

  const at = () => { for (const m of grup.children) { m.geometry.dispose(); m.material.dispose(); } grup.clear(); };

  // Güncelleyicileri birkaç uç durumda çalıştırıp yerinden oynayan mesh'leri bulur (bir kez)
  function oynayanlar() {
    const st = app.st, K = ['theta', 'load', 'boost', 'vvtI', 'vvtE', 'turboAngle'], yedek = K.map(k => st[k]), hep = [], set = new Set();
    app.root.traverse(o => { if (o.isMesh) hep.push([o, null]); });
    const e = new THREE.Matrix4();
    for (const d of [yedek, [133, .9, .9, -20, 8, 77], [487, .2, .1, -5, 2, 211], [611, 1, 1.2, -28, 11, 300]]) {
      K.forEach((k, i) => { st[k] = d[i]; }); st.refresh(); app.syncParts(true); app.root.updateMatrixWorld(true);
      for (const h of hep) { if (!h[1]) h[1] = h[0].matrixWorld.clone(); else if (!set.has(h[0])) { e.copy(h[0].matrixWorld); if (e.elements.some((x, i) => Math.abs(x - h[1].elements[i]) > 1e-6)) set.add(h[0]); } }
    }
    K.forEach((k, i) => { st[k] = yedek[i]; }); st.refresh(); app.syncParts(true); app.root.updateMatrixWorld(true);
    for (const r of app.registry) if (OYNAR.has(r.id)) r.obj.traverse(o => set.add(o));
    return set;
  }

  function kur() {
    at(); gecerli = true;
    hareketli ??= oynayanlar();
    app.root.updateMatrixWorld(true);
    const kova = new Map(), c = new THREE.Vector3(), b = new THREE.Box3(), boy = new THREE.Vector3();
    const layer = new Map(); for (const r of app.registry) layer.set(r.obj, r.layer);
    const gez = (o, kat) => {
      if (!o.visible) return; kat = layer.get(o) ?? kat;
      const m = o.material;
      if (o.isMesh && !o.isInstancedMesh && !o.userData.hi && !hareketli.has(o) && !Array.isArray(m) && m.visible && m.userData && !m.transparent && !m.polygonOffset && !m.alphaTest && !m.alphaMap && o.geometry.index
        && !(app.mode === 'kesit' && BUDANAN.has(kat) && !m.userData.housing)) {
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        b.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld); b.getSize(boy); b.getCenter(c);
        const [x, y] = [boy.x, boy.y, boy.z].sort((p, q) => q - p);
        if (x * y > 0.16) { // en büyük yüzü 4 x 4 cm'den küçük olan parça bir şey örtmez
          const k = `${m.clippingPlanes?.length ? 'k' : ''}${m.side}|${c.x < 0}|${Math.round(c.z / 3)}`;
          kova.get(k)?.push(o) ?? kova.set(k, [o]);
        }
      }
      for (const q of o.children) gez(q, kat);
    };
    gez(app.root, '');
    let ucgen = 0;
    for (const L of kova.values()) {
      let nv = 0, ni = 0;
      const say = L.map(o => { const g = o.geometry, d = g.drawRange, n = Math.min(g.index.count, d.count); nv += g.attributes.position.count; ni += n; return n; });
      const P = new Float32Array(nv * 3), I = new Uint32Array(ni), v = new THREE.Vector3(); let a = 0, i = 0;
      L.forEach((o, q) => {
        const p = o.geometry.attributes.position, x = o.geometry.index.array, b0 = o.geometry.drawRange.start, n = say[q], ters = o.matrixWorld.determinant() < 0;
        for (let k = 0; k < p.count; k++) { v.fromBufferAttribute(p, k).applyMatrix4(o.matrixWorld); P[(a + k) * 3] = v.x; P[(a + k) * 3 + 1] = v.y; P[(a + k) * 3 + 2] = v.z; }
        for (let k = 0; k < n; k += 3) { I[i++] = a + x[b0 + k]; I[i++] = a + x[b0 + k + (ters ? 2 : 1)]; I[i++] = a + x[b0 + k + (ters ? 1 : 2)]; }
        a += p.count;
      });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(new THREE.BufferAttribute(I, 1)); ucgen += ni / 3;
      // polygonOffset: ayrı gölgelendiricilerin yuvarlama farkı asıl yüzeyi elemesin diye biraz geriye yazılır
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 4, side: L[0].material.side, clippingPlanes: L[0].material.clippingPlanes }));
      m.renderOrder = -1000; m.raycast = () => {}; m.matrixAutoUpdate = false; grup.add(m);
    }
    app.onDerinlik.bilgi = { mesh: grup.children.length, parca: [...kova.values()].reduce((n, L) => n + L.length, 0), ucgen };
  }

  const birak = () => { son = performance.now(); gecerli = false; if (grup.children.length) at(); };
  for (const e of ['layers', 'isolate', 'explode', 'mode']) app.on(e, birak);
  return { grup, kur, bilgi: null, at: birak, bak() { if (!gecerli && performance.now() - son > DURULMA) kur(); } };
}
