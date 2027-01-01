// Yanma alevi, iç silindir yanma ışığı ve gaz akışı parçacıkları. Her şey mm uzayında (app.root).
import * as THREE from 'three';
import { S, CYL } from './spec.js';
import { K } from './kin.js';
import { CLIP } from './materials.js';

const TOP = 228.5, FR = 43;

function flameMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, clipping: true,
    uniforms: { uI: { value: 0 }, uHot: { value: 0 }, uStage: { value: 0 }, uTime: { value: 0 } },
    vertexShader: `#include <clipping_planes_pars_vertex>
      varying vec3 vP; varying vec3 vN; varying vec3 vE; varying vec2 vUv;
      void main(){
        vP = position;
        vUv = uv;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vE = -mvPosition.xyz;
        gl_Position = projectionMatrix * mvPosition;
        #include <clipping_planes_vertex>
      }`,
    fragmentShader: `#include <clipping_planes_pars_fragment>
      uniform float uI, uHot, uStage, uTime;
      varying vec3 vP; varying vec3 vN; varying vec3 vE; varying vec2 vUv;
      void main(){
        #include <clipping_planes_fragment>
        float face = abs(dot(normalize(vN), normalize(vE)));
        float radial = pow(max(face, 0.001), 1.35);
        float axial = smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.86, vUv.y);
        // Çok katmanlı 3B türbülanslı yanma cephesi
        float n1 = sin(vP.x * 21.0 + uTime * 34.0) * sin(vP.z * 25.0 - uTime * 29.0);
        float n2 = sin(vP.y * 15.0 + uTime * 22.0 + n1 * 1.4);
        float n = 0.52 + 0.30 * n1 + 0.18 * n2;
        float topBias = smoothstep(0.0, 0.85, vUv.y);
        float core = pow(max(face, 0.001), 2.1) * uHot * (0.62 + 0.38 * topBias);

        // Çok aşamalı yanma rengi: kıvılcım mavi-beyaz -> altın-turuncu güç cephesi -> koyu kehribar egzoz közü
        vec3 sparkBlue = vec3(0.70, 1.25, 2.45);
        vec3 whiteCore = vec3(2.45, 2.30, 2.05);
        vec3 powerGold = vec3(2.05, 0.92, 0.15);
        vec3 powerOrange = vec3(1.50, 0.36, 0.025);
        vec3 afterglow = vec3(0.95, 0.18, 0.01);

        float earlyMask = 1.0 - smoothstep(0.0, 0.42, uStage);
        float lateMask = smoothstep(0.52, 1.0, uStage);
        vec3 flameCol = mix(powerOrange, powerGold, smoothstep(0.18, 0.86, radial * n));
        flameCol = mix(flameCol, afterglow, lateMask * 0.78);
        flameCol = mix(flameCol, sparkBlue, clamp(earlyMask * (0.38 + 0.62 * topBias) * 0.85, 0.0, 1.0));
        flameCol = mix(flameCol, whiteCore, pow(clamp(core, 0.0, 1.0), 2.2) * (0.85 - 0.55 * lateMask));

        float alpha = uI * (0.28 + 0.72 * radial) * (0.25 + 0.75 * axial) * clamp(0.72 + 0.38 * n, 0.35, 1.18);
        gl_FragColor = vec4(flameCol, alpha);
      }`,
  });
}

// Yumuşak çekirdekli ve parlayan halesi olan enerji küresi dokusu
function dotTexture(coreHex, haloHex) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0.0, '#ffffff');
  grad.addColorStop(0.28, coreHex);
  grad.addColorStop(0.62, haloHex);
  grad.addColorStop(1.0, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createFx(app) {
  const root = new THREE.Group();
  root.name = 'fx';
  root.userData.noGtao = true;
  app.root.add(root);
  const noRay = () => {};

  const flames = new THREE.Group();
  flames.userData.noGtao = true;
  root.add(flames);
  const geo = new THREE.CylinderGeometry(1, 1, 1, 32, 1);
  geo.translate(0, -0.5, 0);
  const banks = [0, 1].map(b => {
    const g = new THREE.Group();
    g.rotation.z = K.bankRot(b);
    g.userData.noGtao = true;
    flames.add(g);
    return g;
  });
  const fl = CYL.map(c => {
    const m = new THREE.Mesh(geo, flameMaterial());
    m.position.set(0, TOP, c.z);
    m.raycast = noRay;
    m.renderOrder = 4;
    m.visible = false;
    m.userData.noGtao = true;
    banks[c.bank].add(m);
    return m;
  });

  // Kesit ve röntgen kiplerinde silindir içi yanma ışığı (piston ve gömlekleri canlı aydınlatır)
  const bankLights = [0, 1].map(b => {
    const pt = new THREE.PointLight('#ff7b24', 0, 3.8, 2);
    pt.position.set(0, 195, 0);
    pt.userData.noGtao = true;
    pt.visible = false; // yalnız kesit ve röntgende: sönük de olsa görünür ışık her pikselde hesaplanır
    banks[b].add(pt);
    return pt;
  });

  // gaz akışı
  const flowRoot = new THREE.Group();
  flowRoot.userData.noGtao = true;
  root.add(flowRoot);
  const streams = [];
  if (app.flow) {
    const tex = {
      emme: dotTexture('#2e8bff', 'rgba(20,99,216,0.35)'),
      sarj: dotTexture('#6ad1ff', 'rgba(72,180,245,0.35)'),
      egzoz: dotTexture('#ff6a1f', 'rgba(240,68,12,0.40)'),
    };
    const add = (curve, kind, count, size, cyl = -1, rate = 1) => {
      if (!curve?.getPointAt) return;
      const lut = curve.getSpacedPoints(120), pos = new Float32Array(count * 3), g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const mat = new THREE.PointsMaterial({
        map: tex[kind], size, transparent: true, alphaTest: 0.02,
        depthWrite: false, depthTest: false, toneMapped: false,
      });
      const p = new THREE.Points(g, mat);
      p.raycast = noRay;
      p.frustumCulled = false;
      p.renderOrder = 6;
      p.userData.noGtao = true;
      flowRoot.add(p);
      streams.push({ p, size, lut, pos, count, cyl, kind, rate, katman: curve.katman, phase: Math.random() });
    };
    const f = app.flow;
    for (const c of [].concat(f.hava || [])) add(c, 'emme', 26, 0.14);
    for (const c of [].concat(f.sarj || [])) add(c, 'sarj', 30, 0.14);
    (f.emme || []).forEach((c, i) => add(c, 'emme', 9, 0.115, i, 1.6));
    (f.egzoz || []).forEach((c, i) => add(c, 'egzoz', 11, 0.125, i, 1.6));
    for (const c of [].concat(f.cikis || [])) add(c, 'egzoz', 20, 0.145);
  }

  let user = null, mode = '', t = 0, gorAlev = null, gorAkis = null;
  const api = {
    root,
    get flowOn() { return user ?? app.mode !== 'tam'; },
    setFlow(v) { user = v; },
    update(dt) {
      const st = app.st;
      t += st.paused ? 0 : dt;
      if (mode !== app.mode) {
        mode = app.mode;
        const planes = mode === 'kesit' ? [CLIP] : null;
        for (const m of fl) {
          m.material.clippingPlanes = planes;
          m.material.blending = mode === 'rontgen' ? THREE.NormalBlending : THREE.AdditiveBlending;
          m.material.needsUpdate = true;
        }
        for (const l of bankLights) l.visible = mode !== 'tam';
        for (const s of streams) {
          s.p.material.clippingPlanes = planes;
          s.p.material.needsUpdate = true;
        }
      }
      const still = app.explode < 0.02 && !app.isolated;
      const sealedFlames = mode === 'tam' && still && app.layers.govde?.visible !== false && app.layers.kafa?.visible !== false;
      flames.visible = still && !sealedFlames && app.layers.krank?.visible !== false;
      flowRoot.visible = still && api.flowOn;
      if (flames.visible !== gorAlev || flowRoot.visible !== gorAkis) { gorAlev = flames.visible; gorAkis = flowRoot.visible; app.invalidate(); } // dururken açılıp kapanınca da çizilsin

      const bankPeak = [0, 0];
      const bankZ = [0, 0];
      const bankW = [0, 0];
      const bankStage = [0, 0];

      if (flames.visible) {
        for (let i = 0; i < 8; i++) {
          const c = st.cyl[i], m = fl[i];
          const glow = c.psi < 150 ? Math.min(1, Math.max(0, (c.T - 900) / 1400)) * (1 - c.psi / 150) : 0;
          const k = st.running && st.rpm > 100 ? Math.min(1, Math.max(c.burn * 1.35, glow)) : 0;
          m.visible = k > 0.02;
          if (!m.visible) continue;
          const h = Math.max(4, TOP - (c.h + S.PISTON_CH));
          m.scale.set(FR, h, FR);
          // 0 = kıvılcım başlangıcı (<28°), 0.5 = güç cephesi (28..90°), 1 = egzoz közü (90..150°)
          const stage = c.psi > 350 ? 0.0 : Math.min(1, Math.max(0, (c.psi - 12) / 138));
          const u = m.material.uniforms;
          u.uI.value = Math.min(0.98, 0.28 + k * 0.85) * Math.min(1, k * 6);
          u.uHot.value = Math.min(1.08, c.burn * 1.55);
          u.uStage.value = stage;
          u.uTime.value = t + i;

          if (k > bankPeak[c.bank]) { bankPeak[c.bank] = k; bankStage[c.bank] = stage; }
          bankZ[c.bank] += c.z * k;
          bankW[c.bank] += k;
        }
      }

      const showGlowLight = flames.visible && mode !== 'tam' && st.running;
      for (let b = 0; b < 2; b++) {
        const lt = bankLights[b];
        if (showGlowLight && bankPeak[b] > 0.05) {
          lt.position.set(0, 196, bankW[b] > 0 ? bankZ[b] / bankW[b] : 0);
          lt.intensity = bankPeak[b] * 3.0;
          // Kıvılcım anında hafif soğuk-beyaz, güç zamanında turuncu-kehribar
          lt.color.setRGB(
            1.0,
            bankStage[b] < 0.25 ? 0.78 : 0.48,
            bankStage[b] < 0.25 ? 0.52 : 0.14
          );
        } else {
          lt.intensity = 0;
        }
      }

      if (flowRoot.visible) {
        const adv = st.paused ? 0 : Math.min(0.03, st.dTheta / 260), moving = st.rpm > 100;
        for (const s of streams) {
          let open = 1;
          if (s.cyl >= 0) {
            const c = st.cyl[s.cyl];
            open = s.kind === 'egzoz' ? c.liftE / S.VALVE.E.lift : c.liftI / S.VALVE.I.lift;
          }
          s.p.visible = moving && open > 0.02 && app.layers[s.katman]?.visible !== false;
          if (!s.p.visible) continue;
          s.p.material.size = s.size * 4.2 * app.camera.zoom;
          s.p.material.opacity = s.cyl >= 0 ? Math.min(1, open * 3) : 0.55 + 0.45 * st.load;
          s.phase = (s.phase + adv * s.rate * (s.cyl >= 0 ? 1 : 0.35 + 0.65 * st.load)) % 1;
          const n = s.lut.length - 1;
          for (let i = 0; i < s.count; i++) {
            const x = ((i / s.count + s.phase) % 1) * n, j = x | 0, a = s.lut[j], b = s.lut[j + 1] || a, f = x - j;
            s.pos[i * 3] = a.x + (b.x - a.x) * f;
            s.pos[i * 3 + 1] = a.y + (b.y - a.y) * f;
            s.pos[i * 3 + 2] = a.z + (b.z - a.z) * f;
          }
          s.p.geometry.attributes.position.needsUpdate = true;
        }
      }
    },
  };
  return api;
}
