// Hacimsel ışık alanı: motorun kaba (10 mm) 3B vokseli. Malzeme gölgelendiricisi buradan koni izleyerek
// (a) derin köşelere ışığın girmediğini, (b) metalin yanındaki parçayı (kırmızı kapak, siyah plenum) yansıttığını
// ve (c) komşudan seken rengi bulur. Yalnızca parça görünürlüğü değişince yeniden birleştirilir; kare başına CPU işi yok.
import * as THREE from 'three';
import { STUDIOS, temasGolgesiYaz } from './studio.js';

const VX = 10, MIN = [-720, -262, -470], N = [144, 76, 128]; // mm
const NX = N[0], NY = N[1], NZ = N[2], NT = NX * NY * NZ;
export const ALAN = {
  tAlan: { value: null },
  uAlanMin: { value: new THREE.Vector3(MIN[0] / 100, MIN[1] / 100, MIN[2] / 100) },
  uAlanInv: { value: new THREE.Vector3(100 / (NX * VX), 100 / (NY * VX), 100 / (NZ * VX)) },
  uAlanK: { value: new THREE.Vector4(0, VX / 100, 0, -2.6) },   // güç, voksel (dm), kesit etkin, zemin y
  uAlanIsik: { value: new THREE.Vector3(1, 1, 1) },              // yerel yansımanın stüdyo tonu
  uAlanN: { value: 4 },                                          // koni adımı (performans kipinde 2)
  uZeminG: { value: new THREE.Vector4(0, 0.75, 4.3, 5.2) },      // zemin gölgesi elipsi: merkez x,z, yarıçap x,z (dm)
};
{ // ilk kareye kadar boş alan
  const t = new THREE.Data3DTexture(new Uint8Array(4), 1, 1, 1); t.needsUpdate = true; ALAN.tAlan.value = t;
}

// Bir kayıt parçasının üçgenlerini voksellere dağıtır: seyrek {i[], w[], r[], g[], b[]}
function parcaVoksel(obj, kok, buf) {
  const { W, R, Gc, B, dokunulan } = buf; let nd = 0;
  const m = new THREE.Matrix4(), inv = kok.matrixWorld.clone().invert(), im = new THREE.Matrix4(), e = m.elements;
  const esik = VX * VX * 0.32, iV = 1 / VX;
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

// Kapalı motorda hiçbir yönden görünemeyen üçgenleri (kafa içi portlar, su ceketi, boru iç yüzleri, karter perdeleri...) ayıklar.
// Üçgenin önündeki boş vokselden 144 yöne ışın yürütülür; hiçbiri dışarı çıkmıyorsa o yüz kapalı motorda görünmez. İndeks sıralanır: önce görünenler.
// Tam görünümde yalnız ilk bölüm çizilir (drawRange), kesit/röntgen/patlatma/katman kapatmada tamamı. Ek çizim çağrısı yoktur.
function icYuzAyikla(app, veri) {
  const dol = new Uint8Array(NT), hal = new Uint8Array(NT); for (let j = 0; j < NT; j++) dol[j] = veri[j * 4 + 3] > 12 ? 1 : 0; // hal: 0 bilinmiyor, 1 görünür, 2 kapalı
  const ND = 144, YON = Array.from({ length: ND }, (_, i) => { const k = (i * 77) % ND, y = 1 - 2 * (k + .5) / ND, r = Math.sqrt(1 - y * y), a = k * 2.399963; return [Math.cos(a) * r, y, Math.sin(a) * r]; }), SY = NX, SZ = NX * NY;
  const cik = (x, y, z, dx, dy, dz) => { // 3B-DDA: dışarı çıkarsa true
    const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1, ux = Math.abs(1 / dx), uy = Math.abs(1 / dy), uz = Math.abs(1 / dz); let tx = ux * .5, ty = uy * .5, tz = uz * .5;
    for (;;) { if (tx < ty) { if (tx < tz) { x += sx; tx += ux; } else { z += sz; tz += uz; } } else if (ty < tz) { y += sy; ty += uy; } else { z += sz; tz += uz; }
      if (x < 0 || y < 0 || z < 0 || x >= NX || y >= NY || z >= NZ) return true; if (dol[x + SY * y + SZ * z]) return false; } };
  let son = 0; const hucre = j => { if (hal[j]) return hal[j] === 1; const x = j % NX, y = (j / NX | 0) % NY, z = j / SZ | 0; for (let k = 0; k < ND; k++) { const q = (k + son) % ND, d = YON[q]; if (cik(x, y, z, d[0], d[1], d[2])) { hal[j] = 1; son = q; return true; } } hal[j] = 2; return false; };
  // Süzgeç gibi seyrek kafesler vokselde dolu görünür ama içini göstermeye devam eder: ağızları açık say
  for (const [cx, cy, z0, z1, r] of app.seyrek || []) for (let z = z0; z <= z1; z += 5) for (let y = -r; y <= r; y += 5) for (let x = -r; x <= r; x += 5) if (x * x + y * y < r * r) dol[((cx + x - MIN[0]) / VX | 0) + SY * ((cy + y - MIN[1]) / VX | 0) + SZ * ((z - MIN[2]) / VX | 0)] = 0;
  for (const [x, y, z] of app.kuyu || []) dol[((x - MIN[0]) / VX | 0) + SY * ((y - MIN[1]) / VX | 0) + SZ * ((z - MIN[2]) / VX | 0)] = 0;
  // yüzeye yakın boş hücrelerin durumu ve "3 hücre yakınımda görünür boşluk var mı" maskesi (çoğu iç üçgen tek bakışta elenir)
  const yay3 = K => { let a = K, b = new Uint8Array(NT); for (const ad of [1, SY, SZ]) { for (let j = 3 * SZ; j < NT - 3 * SZ; j++) b[j] = a[j] | a[j - ad] | a[j + ad] | a[j - 2 * ad] | a[j + 2 * ad] | a[j - 3 * ad] | a[j + 3 * ad]; const t = a === K ? new Uint8Array(NT) : a; a = b; b = t; } return a; };
  const yakin = yay3(dol), lit = new Uint8Array(NT); for (let j = 0; j < NT; j++) if (yakin[j] && !dol[j] && hucre(j)) lit[j] = 1; const civar = yay3(lit);
  // Yüzey noktasının ÖNÜNDEKİ 25 mm içinde dışarıyı gören tek bir boş hücre varsa yüz görünür sayılır (dar aralıklar için temkinli)
  const KOM = []; for (let z = -3; z <= 3; z++) for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) { const l = Math.hypot(x, y, z); if (l > 0 && l < 2.75) KOM.push([x, y, z, l]); } KOM.sort((a, b) => a[3] - b[3]);
  const BOL = app.acikBolge || []; // [|x|0, |x|1, y0, y1, z0, z1]: burada hiçbir yüz ayıklanmaz
  const acik = (x, y, z, nx, ny, nz) => { for (const B of BOL) { const u = Math.abs(x); if (u > B[0] && u < B[1] && y > B[2] && y < B[3] && z > B[4] && z < B[5]) return true; } const px = (x + nx * 7 - MIN[0]) / VX, py = (y + ny * 7 - MIN[1]) / VX, pz = (z + nz * 7 - MIN[2]) / VX, vx = px | 0, vy = py | 0, vz = pz | 0; if (vx < 4 || vy < 4 || vz < 4 || vx >= NX - 4 || vy >= NY - 4 || vz >= NZ - 4) return true; const j = vx + SY * vy + SZ * vz; if (lit[j]) return true; if (!civar[j]) return false;
    const ox = vx + .5 - px, oy = vy + .5 - py, oz = vz + .5 - pz; for (let k = 0; k < KOM.length; k++) { const c = KOM[k], q = j + c[0] + SY * c[1] + SZ * c[2]; if (!lit[q]) continue; const dx = c[0] + ox, dy = c[1] + oy, dz = c[2] + oz; if (dx * nx + dy * ny + dz * nz > -.45) return true; } return false; };
  const inv = app.root.matrixWorld.clone().invert(), m = new THREE.Matrix4(), im = new THREE.Matrix4(), sonuc = [], gordu = new Set(); let top = 0, giz = 0;
  const doner = o => { for (let q = o; q; q = q.parent) if (q.userData.hareketli) return true; return false; };
  // külbütör kapağı hariç: tesisatın arkasındaki dar aralık yakından görülüyor, kazancı da küçük
  for (const r of app.registry) if (r.obj.visible && r.id !== 'kulbutor-kapagi') r.obj.traverse(o => { // app.js'in zaten gizlediği parçalara bakılmaz
    if (!o.isMesh || o.userData.hi || gordu.has(o.geometry)) return; gordu.add(o.geometry); const g = o.geometry, I = g.index?.array; if (!I) return;
    const P = g.attributes.position.array, adet = o.isInstancedMesh ? o.count : 1, toplu = o.isInstancedMesh || doner(o) || HAREKETLI.has(r.id), N = I.length, gor = toplu ? null : new Uint8Array(N / 3); let gv = 0;
    for (let q = 0; q < adet && !(toplu && gv); q++) { m.multiplyMatrices(inv, o.matrixWorld); if (o.isInstancedMesh) { o.getMatrixAt(q, im); m.multiply(im); } const e = m.elements;
      const kx = (x, y, z) => e[0] * x + e[4] * y + e[8] * z + e[12], ky = (x, y, z) => e[1] * x + e[5] * y + e[9] * z + e[13], kz = (x, y, z) => e[2] * x + e[6] * y + e[10] * z + e[14];
      for (let i = 0; i < N; i += 3) { const p = I[i] * 3, s = I[i + 1] * 3, t = I[i + 2] * 3, ax = kx(P[p], P[p + 1], P[p + 2]), ay = ky(P[p], P[p + 1], P[p + 2]), az = kz(P[p], P[p + 1], P[p + 2]), bx = kx(P[s], P[s + 1], P[s + 2]), by = ky(P[s], P[s + 1], P[s + 2]), bz = kz(P[s], P[s + 1], P[s + 2]), cx = kx(P[t], P[t + 1], P[t + 2]), cy = ky(P[t], P[t + 1], P[t + 2]), cz = kz(P[t], P[t + 1], P[t + 2]);
        const e1x = bx - ax, e1y = by - ay, e1z = bz - az, e2x = cx - ax, e2y = cy - ay, e2z = cz - az; let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x; const A = Math.hypot(nx, ny, nz); if (A < 1e-9) { nx = ny = nz = 0; } else { nx /= A; ny /= A; nz /= A; }
        let v = acik((ax + bx + cx) / 3, (ay + by + cy) / 3, (az + bz + cz) / 3, nx, ny, nz) || (A > 50 && (acik(ax, ay, az, nx, ny, nz) || acik(bx, by, bz, nx, ny, nz) || acik(cx, cy, cz, nx, ny, nz)));
        if (!v && A > 160) { const k = Math.min(300, Math.ceil(A / 160)); for (let w = 0; w < k && !v; w++) { let u = (.5 + w * .7548776662) % 1, h = (.5 + w * .5698402910) % 1; if (u + h > 1) { u = 1 - u; h = 1 - h; } v = acik(ax + e1x * u + e2x * h, ay + e1y * u + e2y * h, az + e1z * u + e2z * h, nx, ny, nz); } }
        if (v) { gv++; if (toplu) break; gor[i / 3] = 1; } } }
    top += N / 3 * adet; if (toplu) { if (!gv) { sonuc.push([g, 0, N]); giz += N / 3 * adet; } return; }
    if (gv * 3 >= N * .97) return; const Y = new I.constructor(N); let x = 0, y = gv * 3; for (let i = 0; i < N; i += 3) { if (gor[i / 3]) { Y[x++] = I[i]; Y[x++] = I[i + 1]; Y[x++] = I[i + 2]; } else { Y[y++] = I[i]; Y[y++] = I[i + 1]; Y[y++] = I[i + 2]; } }
    I.set(Y); g.index.needsUpdate = true; sonuc.push([g, gv * 3, N]); giz += N / 3 - gv; });
  return { sonuc, top, giz };
}
export const HAREKETLI = new Set(['mgurotor', 'mgumil', 'sanzimanvolani', 'damper', 'volan', 'krank', 'biyel', 'piston', 'zincir', 'wastegate', 'kulbutor', 'supap', 'eksantrik-emme', 'eksantrik-egzoz', 'aradisli', 'fazlayici', 'krankdislisi']);

export function hacimBagla(app) {
  let parcalar = null, imza = '', tex = null, veri = null, top = null, acik = true, ayik = null, kapali = null;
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
    ALAN.uAlanN.value = app.quality === 'performans' ? 2 : 4;
    // iç yüzler yalnız kapalı, tam ve bütün katmanları açık motorda atlanır
    const kap = app.mode === 'tam' && app.explode < 0.005 && !app.isolated && Object.values(app.layers).every(l => l.visible || l.id === 'sanziman' || l.id === 'hava');
    if (kap && !ayik && tam) { const t = performance.now(); ayik = icYuzAyikla(app, veri); app.icYuz = { toplam: ayik.top, gizli: ayik.giz, ms: Math.round(performance.now() - t) }; kapali = null; }
    if (ayik && kap !== kapali) { kapali = kap; for (const [g, a, n] of ayik.sonuc) g.setDrawRange(0, kap ? a : n); }
    const l = STUDIOS[app.studio]?.yerelIsik; if (l) ALAN.uAlanIsik.value.set(...l);
  };
  ['layers', 'isolate', 'mode', 'explode', 'studio', 'quality'].forEach(e => app.on(e, guncelle));
  app.hacim = { get acik() { return acik; }, set acik(v) { acik = !!v; guncelle(); } };
}

// ---------- GLSL ----------
export const ALAN_PARS = `
uniform highp sampler3D tAlan;
uniform vec3 uAlanMin, uAlanInv, uAlanIsik;
uniform vec4 uAlanK, uZeminG;
uniform int uAlanN;
vec4 sfVox(vec3 p, float lod) {
  vec4 c = textureLod(tAlan, (p - uAlanMin) * uAlanInv, lod);
  if (uAlanK.z > 0.5) c *= smoothstep(-0.02, 0.06, dot(p, uClipPlane.xyz) + uClipPlane.w);
  return c;
}
// ayna yönünde koni: rgb = komşu parçadan gelen ışık, a = ne kadarı örtülü
vec4 sfKoni(vec3 p, vec3 d, float rough) {
  vec4 acc = vec4(0.0); float v = uAlanK.y, t = v * 1.1;
  for (int i = 0; i < 4; i++) {
    if (i >= uAlanN || acc.a > 0.96) break;
    float lod = log2(max(1.0, t * (0.48 + 0.75 * rough) / v));
    vec4 s = sfVox(p + d * t, lod);
    float a = clamp(s.a * (1.15 + lod * 0.95), 0.0, 1.0);
    acc += (1.0 - acc.a) * vec4(s.rgb * (a / max(s.a, 0.004)), a);
    t *= 2.05;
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
  vec4 y1 = sfVox(p0 + nW * v * 1.1, 1.0), y2 = sfVox(p0 + nW * v * 3.6, 2.1), y3 = uAlanN > 2 ? sfVox(p0 + nW * v * 8.5, 3.2) : vec4(y2.rgb, y2.a * 0.7);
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
// alan kapalıyken (patlatma, röntgen) kapalı motordaki ortalama örtülmenin yerine sabit pay
float sfAcik = 1.0 - 0.27 * (1.0 - uAlanK.x);
irradiance *= sfAcik;
#if defined( RE_IndirectDiffuse )
iblIrradiance *= sfAcik;
#endif
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
radiance *= sfAcik;
#endif
`;
