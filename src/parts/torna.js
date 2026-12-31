// Ortak yardımcılar: dökümü (veri/*.js) geometriye çevirme, z ekseni çevresinde torna, kama ve flanşlı inbus vida.
import * as THREE from 'three';
const TAU = Math.PI * 2, u8 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer;
const geo = (A, B) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(A, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(B, 3)); return g; };
// döküm -> [ham yüzler, frezeli yüzler]; frez(x, y, z) arkaya bakan (+z) üçgenin frezeli olup olmadığını söyler
export const dokum = (d, frez = () => false) => { const P = new Int16Array(u8(d.P)), N = new Int8Array(u8(d.N)), I = d.nv < 65536 ? new Uint16Array(u8(d.I)) : new Uint32Array(u8(d.I)), L = [[], []];
  for (let q = 0; q < I.length; q += 3) { const [a, b, c] = [I[q] * 3, I[q + 1] * 3, I[q + 2] * 3], ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], nz = ux * vy - uy * vx;
    const m = nz > .985 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, nz) && frez((P[a] + P[b] + P[c]) / 150, (P[a + 1] + P[b + 1] + P[c + 1]) / 150, (P[a + 2] + P[b + 2] + P[c + 2]) / 150); L[+m].push(a, b, c); }
  return L.map((l, f) => { const A = new Float32Array(l.length * 3), B = new Float32Array(l.length * 3); l.forEach((s, i) => { for (let k = 0; k < 3; k++) { A[i * 3 + k] = P[s + k] / 50; B[i * 3 + k] = f ? +(k === 2) : N[s + k] / 127; } }); return geo(A, B); }); };
// açık profil [[r, z], ...]: yüz, gidiş yönünün soluna bakar; kıvrım 38 dereceden azsa yumuşak
export const torna = (x0, y0, pr, n) => { const nn = pr.slice(1).map((q, i) => { const dr = q[0] - pr[i][0], dz = q[1] - pr[i][1], l = Math.hypot(dr, dz) || 1; return [dz / l, -dr / l]; }), A = [], B = [], or = (a, b) => { if (!a || !b) return a || b; if (a[0] * b[0] + a[1] * b[1] < .79) return null; const l = Math.hypot(a[0] + b[0], a[1] + b[1]); return [(a[0] + b[0]) / l, (a[1] + b[1]) / l]; };
  for (let i = 1; i < pr.length; i++) { const m = nn[i - 1], m0 = or(nn[i - 2], m) || m, m1 = or(m, nn[i]) || m, [r0, z0] = pr[i - 1], [r1, z1] = pr[i];
    for (let k = 0; k < n; k++) { const a = k / n * TAU, b = (k + 1) / n * TAU, K = (r, z, w, h) => { A.push(x0 + r * Math.cos(w), y0 + r * Math.sin(w), z); B.push(h[0] * Math.cos(w), h[0] * Math.sin(w), h[1]); };
      if (r0 > 0) { K(r0, z0, a, m0); K(r0, z0, b, m0); K(r1, z1, b, m1); } if (r1 > 0) { K(r0, z0, a, m0); K(r1, z1, b, m1); K(r1, z1, a, m1); } } }
  return geo(A, B); };
// kama kesiti: n diş, ri dip, ro tepe
export const kama = (ri, ro, n = 34, bos = 0) => Array.from({ length: n * 4 }, (_, i) => { const a = (Math.floor(i / 4) + [.14 - bos, .36 + bos, .64 - bos, .86 + bos][i % 4]) / n * TAU, r = i % 4 === 0 || i % 4 === 3 ? ri : ro; return [r * Math.cos(a), r * Math.sin(a)]; });
// flanşlı inbus vida: baş tabanı (0,0,0), +z'ye bakar
export const vida = (d, w = 0) => { const n = 12, A = [], B = [], h = d * .98, R = d * .82, H = (r, q, m) => Array.from({ length: m }, (_, i) => { const a = w + i / m * TAU; return [r * Math.cos(a), r * Math.sin(a), q]; });
  const it = (p, nr) => { A.push(...p); B.push(...nr); }, kus = (a, b, nr, nz, duz) => { const m = a.length; for (let i = 0; i < m; i++) { const k = (i + 1) % m, o = (i + .5) / m * TAU + w, N = q => { const g = duz ? o : Math.atan2(q[1], q[0]); return [nr * Math.cos(g), nr * Math.sin(g), nz]; }; for (const q of [a[i], a[k], b[k], a[i], b[k], b[i]]) it(q, N(q)); } };
  kus(H(d * 1.08, 0, n), H(d * 1.06, d * .14, n), 1, 0); kus(H(d * 1.06, d * .14, n), H(R, d * .26, n), .35, .94); kus(H(R, d * .26, n), H(R, h - .7, n), 1, 0); kus(H(R, h - .7, n), H(R - .8, h, n), .7, .7);
  const u = H(R - .8, h, n), v = H(d * .42, h, 6), t = H(d * .42, h - d * .45, 6), uz = [0, 0, 1]; for (let i = 0; i < 6; i++) { const k = (i + 1) % 6; for (const q of [u[i * 2], u[i * 2 + 1], v[i], u[i * 2 + 1], v[k], v[i], u[i * 2 + 1], u[(i * 2 + 2) % n], v[k]]) it(q, uz); } kus(v, t, -1, 0, true); for (let i = 1; i < 5; i++) for (const q of [t[0], t[i], t[i + 1]]) it(q, uz);
  return geo(A, B); };
