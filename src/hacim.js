// Hacimsel ışık alanı: motorun kaba (10 mm) 3B vokseli. Malzeme gölgelendiricisi buradan koni izleyerek
// (a) derin köşelere ışığın girmediğini, (b) metalin yanındaki parçayı (kırmızı kapak, siyah plenum) yansıttığını
// ve (c) komşudan seken rengi bulur. Yalnızca parça görünürlüğü değişince yeniden birleştirilir; kare başına CPU işi yok.
import * as THREE from 'three';
import { STUDIOS, temasGolgesiYaz } from './studio.js';

const VX = 10, MIN = [-600, -262, -470], N = [120, 76, 136]; // mm
const NX = N[0], NY = N[1], NZ = N[2], NT = NX * NY * NZ;
export const ALAN = {
  tAlan: { value: null },
  uAlanMin: { value: new THREE.Vector3(MIN[0] / 100, MIN[1] / 100, MIN[2] / 100) },
  uAlanInv: { value: new THREE.Vector3(100 / (NX * VX), 100 / (NY * VX), 100 / (NZ * VX)) },
  uAlanK: { value: new THREE.Vector4(0, VX / 100, 0, -2.6) },   // güç, voksel (dm), kesit etkin, zemin y
  uAlanIsik: { value: new THREE.Vector3(1, 1, 1) },              // yerel yansımanın stüdyo tonu
  uZeminG: { value: new THREE.Vector4(0, 0.75, 4.3, 5.2) },      // zemin gölgesi elipsi: merkez x,z, yarıçap x,z (dm)
};
{ // ilk kareye kadar boş alan
  const t = new THREE.Data3DTexture(new Uint8Array(4), 1, 1, 1); t.needsUpdate = true; ALAN.tAlan.value = t;
}

// Bir kayıt parçasının üçgenlerini voksellere dağıtır: seyrek {i[], w[], r[], g[], b[]}
function parcaVoksel(obj, kok, buf) {
  const { W, R, Gc, B, dokunulan } = buf; let nd = 0;
  const m = new THREE.Matrix4(), inv = kok.matrixWorld.clone().invert(), im = new THREE.Matrix4(), e = m.elements;
  const esik = VX * VX * 0.55, iV = 1 / VX;
  obj.traverse(o => {
    if (!o.isMesh || o.userData.hi || !o.geometry?.attributes.position) return;
    const mat = Array.isArray(o.material) ? o.material[0] : o.material; if (!mat?.color) return;
    const c = mat.userData.ort || mat.color, cr = c.r, cg = c.g, cb = c.b;
    const P = o.geometry.attributes.position.array, I = o.geometry.index?.array, n = I ? I.length : P.length / 3;
    const adet = o.isInstancedMesh ? o.count : 1;
    for (let q = 0; q < adet; q++) {
      m.multiplyMatrices(inv, o.matrixWorld); if (o.isInstancedMesh) { o.getMatrixAt(q, im); m.multiply(im); }
      const a0 = e[0], a1 = e[1], a2 = e[2], a4 = e[4], a5 = e[5], a6 = e[6], a8 = e[8], a9 = e[9], a10 = e[10], a12 = e[12], a13 = e[13], a14 = e[14];
      for (let i = 0; i < n; i += 3) {
        const i0 = (I ? I[i] : i) * 3, i1 = (I ? I[i + 1] : i + 1) * 3, i2 = (I ? I[i + 2] : i + 2) * 3;
        let x = P[i0], y = P[i0 + 1], z = P[i0 + 2]; const ax = a0 * x + a4 * y + a8 * z + a12, ay = a1 * x + a5 * y + a9 * z + a13, az = a2 * x + a6 * y + a10 * z + a14;
        x = P[i1]; y = P[i1 + 1]; z = P[i1 + 2]; const bx = a0 * x + a4 * y + a8 * z + a12 - ax, by = a1 * x + a5 * y + a9 * z + a13 - ay, bz = a2 * x + a6 * y + a10 * z + a14 - az;
        x = P[i2]; y = P[i2 + 1]; z = P[i2 + 2]; const cx = a0 * x + a4 * y + a8 * z + a12 - ax, cy = a1 * x + a5 * y + a9 * z + a13 - ay, cz = a2 * x + a6 * y + a10 * z + a14 - az;
        const nx = by * cz - bz * cy, ny = bz * cx - bx * cz, nz = bx * cy - by * cx, L = Math.sqrt(nx * nx + ny * ny + nz * nz); if (L < 1e-6) continue;
        const A = L * 0.5, k = A < esik ? 1 : Math.min(6000, Math.ceil(A / esik)), w = A / k, isik = 0.30 + 0.70 * (ny / L * 0.5 + 0.5);
        for (let s = 0; s < k; s++) {
          let u = 1 / 3, v = 1 / 3; if (k > 1) { u = (0.5 + s * 0.7548776662) % 1; v = (0.5 + s * 0.5698402910) % 1; if (u + v > 1) { u = 1 - u; v = 1 - v; } }
          const vx = ((ax + bx * u + cx * v - MIN[0]) * iV) | 0, vy = ((ay + by * u + cy * v - MIN[1]) * iV) | 0, vz = ((az + bz * u + cz * v - MIN[2]) * iV) | 0;
          if (vx < 1 || vy < 1 || vz < 1 || vx >= NX - 1 || vy >= NY - 1 || vz >= NZ - 1) continue;
          const j = vx + NX * (vy + NY * vz); if (W[j] === 0) dokunulan[nd++] = j;
          W[j] += w; const wl = w * isik; R[j] += wl * cr; Gc[j] += wl * cg; B[j] += wl * cb;
        }
      }
    }
  });
  const i = new Uint32Array(nd), d = new Float32Array(nd * 4);
  for (let q = 0; q < nd; q++) { const j = dokunulan[q]; i[q] = j; d[q * 4] = W[j]; d[q * 4 + 1] = R[j]; d[q * 4 + 2] = Gc[j]; d[q * 4 + 3] = B[j]; W[j] = R[j] = Gc[j] = B[j] = 0; }
  return { i, d };
}

export function hacimBagla(app) {
  let parcalar = null, imza = '', tex = null, veri = null, top = null, acik = true;
  const kur = () => {
    app.root.updateMatrixWorld(true);
    const buf = { W: new Float32Array(NT), R: new Float32Array(NT), Gc: new Float32Array(NT), B: new Float32Array(NT), dokunulan: new Uint32Array(NT) };
    parcalar = app.registry.map(r => { // patlamış konumda çağrılsa bile taban konumdan örnekle
      const p = r.obj.position.clone(); r.obj.position.copy(r.base); r.obj.updateMatrixWorld(true);
      const s = parcaVoksel(r.obj, app.root, buf); r.obj.position.copy(p); r.obj.updateMatrixWorld(true); return s;
    });
    veri = new Uint8Array(NT * 4); top = buf.W; top.fill(0);
    tex = new THREE.Data3DTexture(veri, NX, NY, NZ);
    tex.format = THREE.RGBAFormat; tex.type = THREE.UnsignedByteType; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = true; tex.unpackAlignment = 4; ALAN.tAlan.value = tex;
  };
  const birlestir = () => {
    const gor = app.registry.map(r => r.obj.visible ? 1 : 0), im = gor.join('');
    if (im === imza) return; imza = im;
    if (!parcalar) kur();
    const F = new Float32Array(NT * 4), iA = 1 / (VX * VX * 0.85);
    for (let p = 0; p < parcalar.length; p++) if (gor[p]) { const { i, d } = parcalar[p]; for (let q = 0, n = i.length; q < n; q++) { const j = i[q] * 4, k = q * 4; F[j] += d[k + 1]; F[j + 1] += d[k + 2]; F[j + 2] += d[k + 3]; F[j + 3] += d[k]; } }
    for (let j = 0; j < NT; j++) { const k = j * 4, w = F[k + 3]; if (w === 0) { veri[k] = veri[k + 1] = veri[k + 2] = veri[k + 3] = 0; continue; }
      const a = Math.min(1, w * iA), s = 255 * a / w; veri[k] = Math.min(255, F[k] * s); veri[k + 1] = Math.min(255, F[k + 1] * s); veri[k + 2] = Math.min(255, F[k + 2] * s); veri[k + 3] = 255 * a; }
    tex.needsUpdate = true;
    temasGolgesiYaz(veri, N, MIN, VX, ALAN.uAlanK.value.w * 100);
  };
  const guncelle = () => {
    const tam = app.mode !== 'rontgen' && acik;
    if (tam) birlestir();
    ALAN.uAlanK.value.x = tam ? Math.max(0, 1 - app.explode * 6) : 0;
    ALAN.uAlanK.value.z = app.mode === 'kesit' ? 1 : 0;
    const l = STUDIOS[app.studio]?.yerelIsik; if (l) ALAN.uAlanIsik.value.set(...l);
  };
  ['layers', 'isolate', 'mode', 'explode', 'studio'].forEach(e => app.on(e, guncelle));
  app.hacim = { get acik() { return acik; }, set acik(v) { acik = !!v; guncelle(); } };
}

// ---------- GLSL ----------
export const ALAN_PARS = `
uniform highp sampler3D tAlan;
uniform vec3 uAlanMin, uAlanInv, uAlanIsik;
uniform vec4 uAlanK, uZeminG;
vec4 sfVox(vec3 p, float lod) {
  vec4 c = textureLod(tAlan, (p - uAlanMin) * uAlanInv, lod);
  if (uAlanK.z > 0.5) c *= smoothstep(-0.02, 0.06, dot(p, uClipPlane.xyz) + uClipPlane.w);
  return c;
}
// ayna yönünde koni: rgb = komşu parçadan gelen ışık, a = ne kadarı örtülü
vec4 sfKoni(vec3 p, vec3 d, float rough) {
  vec4 acc = vec4(0.0); float v = uAlanK.y, t = v * 1.1;
  for (int i = 0; i < 5; i++) {
    float lod = log2(max(1.0, t * (0.42 + 0.75 * rough) / v));
    vec4 s = sfVox(p + d * t, lod);
    float a = clamp(s.a * (1.15 + lod * 0.95), 0.0, 1.0);
    acc += (1.0 - acc.a) * vec4(s.rgb * (a / max(s.a, 0.004)), a);
    t *= 1.85;
  }
  return acc;
}
float sfZemin(vec2 q, float k) { q = (q - uZeminG.xy) / uZeminG.zw; return 1.0 - k * exp(-dot(q, q) * 1.35); }
`;
export const ALAN_UYGULA = `
if (uAlanK.x > 0.001) {
  vec3 nW = inverseTransformDirection(geometryNormal, viewMatrix), rW = inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix);
  vec3 gN = inverseTransformDirection(nonPerturbedNormal, viewMatrix);
  vec3 p0 = vWorldPosCut + gN * uAlanK.y * 1.15;
  float v = uAlanK.y, kuv = uAlanK.x;
  // yakın + orta mesafe ortam örtülmesi ve komşudan seken renk
  vec4 y1 = sfVox(p0 + nW * v * 1.1, 1.0), y2 = sfVox(p0 + nW * v * 3.6, 2.1), y3 = sfVox(p0 + nW * v * 8.5, 3.2);
  float o1 = smoothstep(0.10, 0.75, y1.a), o2 = smoothstep(0.07, 0.62, y2.a), o3 = smoothstep(0.05, 0.50, y3.a);
  float ort = 1.0 - (1.0 - 0.50 * o1) * (1.0 - 0.52 * o2) * (1.0 - 0.45 * o3);
  vec3 seken = (y1.rgb / max(y1.a, 0.02) * o1 + y2.rgb / max(y2.a, 0.02) * o2 + y3.rgb / max(y3.a, 0.02) * o3) / 3.0 * uAlanIsik;
  float ao = 1.0 - ort * kuv;
  // zemine bakan yüzey: motorun kendi altı karanlıktır
  float alt = max(0.0, -nW.y);
  float zg = sfZemin(vWorldPosCut.xz, 0.62 * alt * kuv);
  vec4 kn = sfKoni(p0, rW, material.roughness);
  kn *= kuv;
  float yz = 1.0;
  if (rW.y < -0.02) { float tz = (uAlanK.w - vWorldPosCut.y) / rW.y; yz = sfZemin(vWorldPosCut.xz + rW.xz * min(tz, 14.0), 0.66 * kuv * smoothstep(-0.02, -0.22, rW.y)); }
  irradiance *= ao * zg;
  #if defined( RE_IndirectDiffuse )
  iblIrradiance = iblIrradiance * ao * zg + seken * (PI * 0.55 * kuv);
  #endif
  #if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
  float dip = mix(1.0, ao, 0.55);
  radiance = (radiance * yz * (1.0 - kn.a) + kn.rgb * uAlanIsik) * dip;
  #ifdef USE_CLEARCOAT
  clearcoatRadiance = (clearcoatRadiance * yz * (1.0 - kn.a) + kn.rgb * uAlanIsik) * dip;
  #endif
  #endif
  reflectedLight.directDiffuse *= mix(1.0, ao, 0.45);
  reflectedLight.directSpecular *= mix(1.0, ao, 0.45);
}
`;
