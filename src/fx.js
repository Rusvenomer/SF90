// Yanma alevi ve gaz akışı parçacıkları. Her şey mm uzayında (app.root).
import * as THREE from 'three';
import { S, CYL } from './spec.js';
import { K } from './kin.js';
import { CLIP } from './materials.js';

const TOP = 228.5, FR = 43;
function flameMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, clipping: true,
    uniforms: { uI: { value: 0 }, uHot: { value: 0 }, uTime: { value: 0 } },
    vertexShader: `#include <clipping_planes_pars_vertex>
      varying vec3 vP; varying vec3 vN; varying vec3 vE;
      void main(){ vP=position; vec4 mvPosition=modelViewMatrix*vec4(position,1.); vN=normalize(normalMatrix*normal); vE=-mvPosition.xyz; gl_Position=projectionMatrix*mvPosition;
      #include <clipping_planes_vertex>
      }`,
    fragmentShader: `#include <clipping_planes_pars_fragment>
      uniform float uI, uHot, uTime; varying vec3 vP; varying vec3 vN; varying vec3 vE;
      void main(){
      #include <clipping_planes_fragment>
        float face=abs(dot(normalize(vN),normalize(vE)));
        float n=.5+.5*sin(vP.x*19.+uTime*31.)*sin(vP.z*23.-uTime*27.)*sin(vP.y*9.+uTime*17.);
        float core=pow(face,3.)*uHot;
        vec3 c=mix(vec3(1.,.28,.02),vec3(1.,.72,.2),face);
        c=mix(c,vec3(.55,.72,1.),core); c=mix(c,vec3(.95,.97,1.),core*core*core);
        gl_FragColor=vec4(c, uI*(.35+.65*face)*(.75+.35*n));
      }`,
  });
}
function dotTexture(color) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  g.beginPath(); g.arc(32, 32, 30, 0, 7); g.fillStyle = '#fff'; g.fill(); g.beginPath(); g.arc(32, 32, 24, 0, 7); g.fillStyle = color; g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function createFx(app) {
  const root = new THREE.Group(); root.name = 'fx'; app.root.add(root);
  const noRay = () => {};

  const flames = new THREE.Group(); root.add(flames);
  const geo = new THREE.CylinderGeometry(1, 1, 1, 32, 1); geo.translate(0, -.5, 0); // tavan y=0, aşağı doğru 1
  const banks = [0, 1].map(b => { const g = new THREE.Group(); g.rotation.z = K.bankRot(b); flames.add(g); return g; });
  const fl = CYL.map(c => { const m = new THREE.Mesh(geo, flameMaterial()); m.position.set(0, TOP, c.z); m.raycast = noRay; m.renderOrder = 4; m.visible = false; banks[c.bank].add(m); return m; });

  // gaz akışı
  const flowRoot = new THREE.Group(); root.add(flowRoot);
  const streams = [];
  if (app.flow) {
    const tex = { emme: dotTexture('#1463d8'), sarj: dotTexture('#48b4f5'), egzoz: dotTexture('#f0440c') };
    const add = (curve, kind, count, size, cyl = -1, rate = 1) => {
      if (!curve?.getPointAt) return;
      const lut = curve.getSpacedPoints(120), pos = new Float32Array(count * 3), g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const mat = new THREE.PointsMaterial({ map: tex[kind], size, transparent: true, alphaTest: .05, depthWrite: false, depthTest: false, toneMapped: false });
      const p = new THREE.Points(g, mat); p.raycast = noRay; p.frustumCulled = false; p.renderOrder = 6; flowRoot.add(p);
      streams.push({ p, size, lut, pos, count, cyl, kind, rate, phase: Math.random() });
    };
    const f = app.flow;
    for (const c of [].concat(f.hava || [])) add(c, 'emme', 26, .12);
    for (const c of [].concat(f.sarj || [])) add(c, 'sarj', 30, .12);
    (f.emme || []).forEach((c, i) => add(c, 'emme', 9, .1, i, 1.6));
    (f.egzoz || []).forEach((c, i) => add(c, 'egzoz', 11, .11, i, 1.6));
    for (const c of [].concat(f.cikis || [])) add(c, 'egzoz', 20, .13);
  }

  let user = null, mode = '', t = 0;
  const api = {
    root,
    get flowOn() { return user ?? app.mode !== 'tam'; },
    setFlow(v) { user = v; },
    update(dt) {
      const st = app.st; t += st.paused ? 0 : dt;
      if (mode !== app.mode) {
        mode = app.mode;
        const planes = mode === 'kesit' ? [CLIP] : null;
        for (const m of fl) { m.material.clippingPlanes = planes; m.material.blending = mode === 'rontgen' ? THREE.NormalBlending : THREE.AdditiveBlending; m.material.needsUpdate = true; }
        for (const s of streams) { s.p.material.clippingPlanes = planes; s.p.material.needsUpdate = true; }
      }
      const still = app.explode < .02 && !app.isolated;
      flames.visible = still && app.layers.krank?.visible !== false;
      flowRoot.visible = still && api.flowOn;
      if (flames.visible) for (let i = 0; i < 8; i++) {
        const c = st.cyl[i], m = fl[i];
        const glow = c.psi < 150 ? Math.min(1, Math.max(0, (c.T - 900) / 1400)) * (1 - c.psi / 150) : 0;
        const k = st.running && st.rpm > 100 ? Math.min(1, Math.max(c.burn * 1.3, glow)) : 0;
        m.visible = k > .02; if (!m.visible) continue;
        const h = Math.max(4, TOP - (c.h + S.PISTON_CH));
        m.scale.set(FR, h, FR);
        const u = m.material.uniforms; u.uI.value = Math.min(.95, .25 + k * .8) * Math.min(1, k * 6); u.uHot.value = Math.min(1, c.burn * 1.4); u.uTime.value = t + i;
      }
      if (flowRoot.visible) {
        const adv = st.paused ? 0 : Math.min(.03, st.dTheta / 260), moving = st.rpm > 100;
        for (const s of streams) {
          let open = 1;
          if (s.cyl >= 0) { const c = st.cyl[s.cyl]; open = s.kind === 'egzoz' ? c.liftE / S.VALVE.E.lift : c.liftI / S.VALVE.I.lift; }
          s.p.visible = moving && open > .02; if (!s.p.visible) continue;
          s.p.material.size = s.size * 4.2 * app.camera.zoom; // PointsMaterial görüş açısını ve yakınlaştırmayı hesaba katmaz
          s.p.material.opacity = s.cyl >= 0 ? Math.min(1, open * 3) : .55 + .45 * st.load;
          s.phase = (s.phase + adv * s.rate * (s.cyl >= 0 ? 1 : .35 + .65 * st.load)) % 1;
          const n = s.lut.length - 1;
          for (let i = 0; i < s.count; i++) {
            const x = ((i / s.count + s.phase) % 1) * n, j = x | 0, a = s.lut[j], b = s.lut[j + 1] || a, f = x - j;
            s.pos[i * 3] = a.x + (b.x - a.x) * f; s.pos[i * 3 + 1] = a.y + (b.y - a.y) * f; s.pos[i * 3 + 2] = a.z + (b.z - a.z) * f;
          }
          s.p.geometry.attributes.position.needsUpdate = true;
        }
      }
    },
  };
  return api;
}
