// Geometri yardımcıları. Hepsi mm cinsinden, KAPALI (su geçirmez) katı üretir; kesit görünümü buna dayanır.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Brush, Evaluator, SUBTRACTION, ADDITION, INTERSECTION } from 'three-bvh-csg';
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const clean = g => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); g.clearGroups(); g.morphAttributes = {}; return g; };
export const G = {
  // Kutu projeksiyonlu UV (1 UV = 100 mm): dokular ölçekli dursun diye
  boxUV(g) { g = clean(g); const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv, P = p.array, N = n.array, U = u.array, cnt = p.count;
    for (let i = 0; i < cnt; i += 3) { const j0 = i * 3, j1 = j0 + 3, j2 = j0 + 6;
      const a = Math.abs(N[j0]) + Math.abs(N[j1]) + Math.abs(N[j2]), b = Math.abs(N[j0 + 1]) + Math.abs(N[j1 + 1]) + Math.abs(N[j2 + 1]), c = Math.abs(N[j0 + 2]) + Math.abs(N[j1 + 2]) + Math.abs(N[j2 + 2]);
      const mode = a >= b && a >= c ? 0 : b >= c ? 1 : 2;
      for (let k = i; k < i + 3; k++) { const j = k * 3, uv = k * 2, x = P[j] * 0.01, y = P[j + 1] * 0.01, z = P[j + 2] * 0.01;
        if (mode === 0) { U[uv] = z; U[uv + 1] = y; } else if (mode === 1) { U[uv] = x; U[uv + 1] = z; } else { U[uv] = x; U[uv + 1] = y; } } }
    u.needsUpdate = true; return g; },
  // Aynı konum+normal+uv köşelerini birleştirip indeksli geometriye çevirir (tipik tablo: bellek 1/4)
  weld(g) { if (g.index || !g.attributes.normal || !g.attributes.uv) return g; const n = g.attributes.position.count, P = g.attributes.position.array, N = g.attributes.normal.array, U = g.attributes.uv.array; if (P.length !== n * 3 || N.length !== n * 3 || U.length !== n * 2) return g;
    let cap = 1; while (cap < n * 2) cap <<= 1; const mask = cap - 1, tab = new Int32Array(cap).fill(-1), idx = new Uint32Array(n), src = new Uint32Array(n), key = new Int32Array(n * 8); let m = 0;
    for (let i = 0; i < n; i++) { const i3 = i * 3, i2 = i * 2;
      const q0 = Math.round(P[i3] * 500), q1 = Math.round(P[i3 + 1] * 500), q2 = Math.round(P[i3 + 2] * 500);
      const q3 = Math.round(N[i3] * 200), q4 = Math.round(N[i3 + 1] * 200), q5 = Math.round(N[i3 + 2] * 200);
      const q6 = Math.round(U[i2] * 2000), q7 = Math.round(U[i2 + 1] * 2000);
      let h = Math.imul(q0, 0x9E3779B1) ^ (q0 >>> 15);
      h = Math.imul(h ^ q1, 0x9E3779B1) ^ (h >>> 15); h = Math.imul(h ^ q2, 0x9E3779B1) ^ (h >>> 15);
      h = Math.imul(h ^ q3, 0x9E3779B1) ^ (h >>> 15); h = Math.imul(h ^ q4, 0x9E3779B1) ^ (h >>> 15);
      h = Math.imul(h ^ q5, 0x9E3779B1) ^ (h >>> 15); h = Math.imul(h ^ q6, 0x9E3779B1) ^ (h >>> 15);
      h = (Math.imul(h ^ q7, 0x9E3779B1) ^ (h >>> 15)) & mask;
      for (;;) { const t = tab[h]; if (t < 0) { const o = m * 8; tab[h] = m; key[o] = q0; key[o + 1] = q1; key[o + 2] = q2; key[o + 3] = q3; key[o + 4] = q4; key[o + 5] = q5; key[o + 6] = q6; key[o + 7] = q7; src[m] = i; idx[i] = m++; break; }
        const o = t * 8; if (key[o] === q0 && key[o + 1] === q1 && key[o + 2] === q2 && key[o + 3] === q3 && key[o + 4] === q4 && key[o + 5] === q5 && key[o + 6] === q6 && key[o + 7] === q7) { idx[i] = t; break; }
        h = (h + 1) & mask; } }
    const p = new Float32Array(m * 3), q = new Float32Array(m * 3), u = new Float32Array(m * 2);
    for (let j = 0; j < m; j++) { const i = src[j], i3 = i * 3, j3 = j * 3, i2 = i * 2, j2 = j * 2; p[j3] = P[i3]; p[j3 + 1] = P[i3 + 1]; p[j3 + 2] = P[i3 + 2]; q[j3] = N[i3]; q[j3 + 1] = N[i3 + 1]; q[j3 + 2] = N[i3 + 2]; u[j2] = U[i2]; u[j2 + 1] = U[i2 + 1]; }
    const outIdx = new Uint32Array(n); let oi = 0;
    for (let i = 0; i < n; i += 3) { const a = idx[i], b = idx[i + 1], c = idx[i + 2]; if (a !== b && b !== c && a !== c) { outIdx[oi++] = a; outIdx[oi++] = b; outIdx[oi++] = c; } }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(q, 3)); g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); g.setIndex(new THREE.BufferAttribute(m < 65536 ? new Uint16Array(outIdx.subarray(0, oi)) : outIdx.slice(0, oi), 1)); g.setDrawRange(0, Infinity); return g; },
  merge(list) { const l = list.filter(Boolean).map(clean); return l.length === 1 ? l[0] : mergeGeometries(l, false); },
  at(g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { g.applyMatrix4(new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(1, 1, 1))); return g; },
  // Silindir, a'dan b'ye (Vector3 veya [x,y,z]); r2 verilirse konik
  cyl(a, b, r, r2 = r, seg = 32) { a = V(...(a.toArray ? a.toArray() : a)); b = V(...(b.toArray ? b.toArray() : b)); const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r2, r, d.length(), seg); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().normalize())); const m = a.add(b).multiplyScalar(.5); g.translate(m.x, m.y, m.z); return g; },
  // Delikli halka/boru, a->b
  ring(a, b, ro, ri, seg = 48) { a = V(...(a.toArray ? a.toArray() : a)); b = V(...(b.toArray ? b.toArray() : b)); const d = b.clone().sub(a), L = d.length(); const g = G.lathe([[ri, 0], [ro, 0], [ro, L], [ri, L]], seg, true); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize())); g.translate(a.x, a.y, a.z); return g; },
  // Y ekseni etrafında döndürme; pts [[r,y],...]. closed=true: profil kapalı çokgen (halka kesit). Sert kenarlar için düz normaller segment bazında üretilir. Profil yönü otomatik düzeltilir.
  lathe(pts, seg = 48, closed = false, phi0 = 0, phi = Math.PI * 2) { let p = pts.map(q => [Math.max(0, q[0]), q[1]]); if (closed) p.push(p[0]); let A = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; A += p[i][0] * q[1] - q[0] * p[i][1]; } if (A < 0) p = p.reverse();
    const out = []; for (let i = 0; i < p.length - 1; i++) { if (Math.hypot(p[i][0] - p[i + 1][0], p[i][1] - p[i + 1][1]) < 1e-6 || (p[i][0] === 0 && p[i + 1][0] === 0)) continue; out.push(new THREE.LatheGeometry([new THREE.Vector2(...p[i]), new THREE.Vector2(...p[i + 1])], seg, phi0, phi)); } return G.merge(out); },
  // 2B kontur [[x,y],...] veya THREE.Shape, z0..z1 arası ekstrüzyon. holes: [{x,y,r}] veya [[x,y],...] çokgen. bevel mm.
  extrude(shape, z0, z1, { holes = [], bevel = 0, seg = 24 } = {}) { const s = shape instanceof THREE.Shape ? shape : new THREE.Shape(shape.map(q => new THREE.Vector2(...q))); for (const h of holes) { const p = new THREE.Path(); if (Array.isArray(h)) p.setFromPoints(h.map(q => new THREE.Vector2(...q))); else p.absarc(h.x, h.y, h.r, 0, Math.PI * 2, true); s.holes.push(p); }
    const g = new THREE.ExtrudeGeometry(s, { depth: z1 - z0 - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: seg }); g.translate(0, 0, z0 + bevel); return g; },
  rbox(w, h, d, r = 3, seg = 2) { return new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2 - .01, h / 2 - .01, d / 2 - .01)); },
  // Et kalınlıklı boru: eğri + dış/iç yarıçap (sayı ya da t=>mm). UV.x = 0..1 akış boyunca (h.inconel ısı rengi bunu kullanır). ri=0 -> dolu çubuk.
  pipe(pts, ro, ri = 0, { seg = 48, rad = 20, tension = .5, closed = false } = {}) { const c = pts.getPointAt ? pts : new THREE.CatmullRomCurve3(pts.map(p => p.isVector3 ? p : V(...p)), closed, 'catmullrom', tension);
    const fo = typeof ro === 'function' ? ro : () => ro, fi = typeof ri === 'function' ? ri : () => ri, F = c.computeFrenetFrames(seg, closed), P = [], Nn = [], U = [], I = []; const hollow = fi(0) > 0, invSeg = 1 / seg, invRad = 1 / rad, tau = Math.PI * 2;
    const skin = (f, flip) => { const b = P.length / 3; for (let i = 0; i <= seg; i++) { const t = i * invSeg, o = c.getPointAt(t), r = f(t), n = F.normals[i], m = F.binormals[i], nx = n.x, ny = n.y, nz = n.z, mx = m.x, my = m.y, mz = m.z, ox = o.x, oy = o.y, oz = o.z;
      for (let j = 0; j <= rad; j++) { const fj = j * invRad, a = fj * tau, x = Math.cos(a), y = Math.sin(a), dx = nx * x + mx * y, dy = ny * x + my * y, dz = nz * x + mz * y; P.push(ox + dx * r, oy + dy * r, oz + dz * r); if (flip) Nn.push(-dx, -dy, -dz); else Nn.push(dx, dy, dz); U.push(t, fj); } }
      for (let i = 0; i < seg; i++) for (let j = 0; j < rad; j++) { const q = b + i * (rad + 1) + j, w = q + rad + 1; flip ? I.push(q, w, q + 1, w, w + 1, q + 1) : I.push(q, q + 1, w, w, q + 1, w + 1); } };
    skin(fo, false); if (hollow) skin(fi, true);
    if (!closed) for (const e of [0, 1]) { const i = e * seg, o = c.getPointAt(e), n = F.normals[i], m = F.binormals[i], tn = F.tangents[i].clone().multiplyScalar(e ? 1 : -1), b = P.length / 3; for (let j = 0; j <= rad; j++) for (const r of [fo(e), hollow ? fi(e) : 0]) { const a = j / rad * Math.PI * 2, x = Math.cos(a) * r, y = Math.sin(a) * r; P.push(o.x + n.x * x + m.x * y, o.y + n.y * x + m.y * y, o.z + n.z * x + m.z * y); Nn.push(tn.x, tn.y, tn.z); U.push(e, j / rad); }
      for (let j = 0; j < rad; j++) { const q = b + j * 2; e ? I.push(q, q + 2, q + 1, q + 1, q + 2, q + 3) : I.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); return g; },
  // Büyük boru: halkalar eğriliğe göre dağılır (dirsek sık, düz seyrek), iç yüz kaba. UV.x = yay boyu 0..1, UV.y çevre.
  boru(c, ro, ri, { seg = 64, rad = 20, icSeg = Math.round(seg * .4), icRad = 10, egri = 26 } = {}) {
    if (!c.getPointAt) c = new THREE.CatmullRomCurve3(c.map(p => p.isVector3 ? p : V(...p)), false, 'centripetal'); const NS = 240, T = [], cum = [0]; for (let i = 0; i <= NS; i++) T.push(c.getTangentAt(i / NS)); for (let i = 1; i <= NS; i++) cum.push(cum[i - 1] + 1 / NS + T[i].angleTo(T[i - 1]) / egri * 3);
    const dag = n => { const o = [0]; let j = 0; for (let i = 1; i < n; i++) { const h = cum[NS] * i / n; while (cum[j + 1] < h) j++; o.push((j + (h - cum[j]) / (cum[j + 1] - cum[j])) / NS); } o.push(1); return o; };
    const fo = typeof ro === 'function' ? ro : () => ro, fi = typeof ri === 'function' ? ri : () => ri, P = [], Nn = [], U = [], I = [];
    const cer = ts => { const q = new THREE.Quaternion(), out = []; let t0 = c.getTangentAt(0), n = Math.abs(t0.y) < .9 ? V(0, 1, 0) : V(1, 0, 0); n = n.sub(t0.clone().multiplyScalar(n.dot(t0))).normalize(); for (const t of ts) { const tg = c.getTangentAt(t); q.setFromUnitVectors(t0, tg); n = n.clone().applyQuaternion(q); n.sub(tg.clone().multiplyScalar(n.dot(tg))).normalize(); t0 = tg; out.push({ o: c.getPointAt(t), n, m: tg.clone().cross(n), tg, t }); } return out; };
    const deri = (ts, f, rd, ters) => { const F = cer(ts), b = P.length / 3; F.forEach(({ o, n, m, tg, t }, i) => { const r = f(t), dr = (f(Math.min(1, t + .004)) - f(Math.max(0, t - .004))) / (.008 * c.getLength()); for (let j = 0; j <= rd; j++) { const a = j / rd * Math.PI * 2, x = Math.cos(a), y = Math.sin(a), dx = n.x * x + m.x * y, dy = n.y * x + m.y * y, dz = n.z * x + m.z * y, k = ters ? -1 : 1, l = 1 / Math.hypot(1, dr); P.push(o.x + dx * r, o.y + dy * r, o.z + dz * r); Nn.push((dx - tg.x * dr) * k * l, (dy - tg.y * dr) * k * l, (dz - tg.z * dr) * k * l); U.push(t, j / rd); }
        if (i) for (let j = 0; j < rd; j++) { const q = b + (i - 1) * (rd + 1) + j, w = q + rd + 1; ters ? I.push(q, w, q + 1, w, w + 1, q + 1) : I.push(q, q + 1, w, w, q + 1, w + 1); } }); return F; };
    const F = deri(dag(seg), fo, rad, false); const L = fi(0) > 0; if (L) deri(dag(icSeg), fi, icRad, true);
    for (const e of [0, 1]) { const { o, n, m, tg } = F[e ? F.length - 1 : 0], b = P.length / 3, k = e ? 1 : -1; for (let j = 0; j <= rad; j++) { const a = j / rad * Math.PI * 2; for (const r of [fo(e), L ? fi(e) : 0]) { const x = Math.cos(a) * r, y = Math.sin(a) * r; P.push(o.x + n.x * x + m.x * y, o.y + n.y * x + m.y * y, o.z + n.z * x + m.z * y); Nn.push(tg.x * k, tg.y * k, tg.z * k); U.push(e, j / rad); } } for (let j = 0; j < rad; j++) { const q = b + j * 2; e ? I.push(q, q + 2, q + 1, q + 1, q + 2, q + 3) : I.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); return g; },
  // Yön dönüşümü: +Y -> dir, taban pos'ta
  yon(g, pos, dir) { const d = V(...(dir.toArray ? dir.toArray() : dir)).normalize(); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d)); const p = pos.toArray ? pos.toArray() : pos; g.translate(p[0], p[1], p[2]); return g; },
  // Cıvata: baş tabanı pos'ta, dir yönünde dışarı bakar. d = nominal çap. hex: pahlı altıgen baş + konik flanş; değilse inbus (gömme altıgen) baş.
  bolt(pos, dir, d = 8, { flange = true, hex = true, h = d * .8 } = {}) {
    const P = [], Nn = [], y0 = flange ? d * .16 : 0, n = hex ? 6 : 14, R = d * (hex ? .87 : .82), don = (d * 7.13 + (pos.x ?? pos[0]) * .37 + (pos.z ?? pos[2]) * .61) % 1.047; // her cıvata başka açıda sıkılmış durur
    const halka = (r, y, m, a0 = don) => Array.from({ length: m }, (_, i) => { const a = a0 + i / m * Math.PI * 2; return [Math.cos(a) * r, y, Math.sin(a) * r]; });
    // duz=false: çevresel yumuşak normal (silindirik yüz), duz=true: altıgen yüzey
    const kusak = (A, B, duz = false) => { const m = A.length, rA = Math.hypot(A[0][0], A[0][2]), rB = Math.hypot(B[0][0], B[0][2]), dy = B[0][1] - A[0][1], dr = rB - rA, l = Math.hypot(dy, dr) || 1, nr = dy / l, ny = -dr / l;
      for (let i = 0; i < m; i++) { const k = (i + 1) % m; P.push(...A[i], ...B[i], ...A[k], ...A[k], ...B[i], ...B[k]); const mid = [A[i][0] + A[k][0], A[i][2] + A[k][2]], f = q => { const x = duz ? mid[0] : q[0], z = duz ? mid[1] : q[2], r = Math.hypot(x, z) || 1; Nn.push(x / r * nr, ny, z / r * nr); }; f(A[i]); f(A[i]); f(A[k]); f(A[k]); f(A[i]); f(A[k]); } };
    const kapak = A => { for (let i = 1; i < A.length - 1; i++) { P.push(...A[0], ...A[i + 1], ...A[i]); Nn.push(0, 1, 0, 0, 1, 0, 0, 1, 0); } };
    if (flange) { const a = halka(d * 1.16, 0, 14), b = halka(d * 1.12, d * .07, 14), c = halka(d * .86, d * .20, 14); kusak(a, b); kusak(b, c); }
    const t = y0 + h, a = halka(R, 0, n), b = halka(R, t - d * .10, n), c = halka(R - d * .11, t, n); kusak(a, b, hex); kusak(b, c, hex);
    if (hex) { const e = halka(d * .42, t, 6), f = halka(d * .36, t - d * .05, 6); kusak(c, e, true); kusak(e, f, true); kapak(f); }
    else { const e = Array.from({ length: n }, (_, i) => { const q = don + i / n * Math.PI * 2, u = ((q - don) % (Math.PI / 3)) - Math.PI / 6, r = d * .40 / Math.cos(u); return [Math.cos(q) * r, t, Math.sin(q) * r]; }), f = e.map(([x, , z]) => [x, t - d * .42, z]); kusak(c, e); kusak(e, f, true); kapak(f); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3)); return G.yon(g, pos, dir); },
  // Döküm kaburga: dibi radyuslu, tepesi yuvarlak, uçları yüzeye gömülen profil. pts yüzey üstündeki çizgi, n yüzey normali.
  kab(pts, w, h, n, seg = 0) { const p = pts.map(q => q.isVector3 ? q : V(...q)), N0 = V(...(n.toArray ? n.toArray() : n)).normalize(); const c = p.length > 2 ? new THREE.CatmullRomCurve3(p, false, 'catmullrom', .35) : new THREE.LineCurve3(p[0], p[1]), L = c.getLength(), u = Math.min(.3, w * 1.5 / L), m = seg || (p.length > 2 ? p.length * 3 : 1);
    const ts = [0, u * .35, u]; for (let i = 1; i < m; i++) ts.push(u + (1 - 2 * u) * i / m); ts.push(1 - u, 1 - u * .35, 1);
    const K = [[-2.05, -.10], [-1.18, .10], [-.74, .48], [-.52, .88], [-.22, 1], [.22, 1], [.52, .88], [.74, .48], [1.18, .10], [2.05, -.10]], P = [], I = [];
    ts.forEach((t, i) => { const o = c.getPointAt(t), d = c.getTangentAt(t), s = d.clone().cross(N0).normalize(), e = Math.min(1, Math.min(t, 1 - t) / u), hh = h * (e < .2 ? -.12 : e < .9 ? .72 : 1), ww = w * (e < .2 ? .55 : e < .9 ? .86 : 1); for (const [a, b] of K) P.push(o.x + s.x * a * ww + N0.x * b * hh, o.y + s.y * a * ww + N0.y * b * hh, o.z + s.z * a * ww + N0.z * b * hh); if (i) for (let j = 0; j < K.length - 1; j++) { const q = (i - 1) * K.length + j, r = q + K.length; I.push(q, q + 1, r, q + 1, r + 1, r); } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return g; },
  // Radyus dipli bosaj: a tabanda, b tepede. Tepe pahlı ve düz.
  bos(a, b, r0, r1 = r0 * .9, f = Math.min(5, r0 * .5), seg = 16) { a = V(...(a.toArray ? a.toArray() : a)); b = V(...(b.toArray ? b.toArray() : b)); const d = b.clone().sub(a), L = d.length(), e = Math.min(1.2, r1 * .12), v = q => q.map(p => new THREE.Vector2(...p));
    const g = G.merge([new THREE.LatheGeometry(v([[r0 + f, -f * .1], [r0 + f * .5, f * .13], [r0 + f * .14, f * .5], [r0, f]]), seg), new THREE.LatheGeometry(v([[r0, f], [r1, L - e]]), seg), new THREE.LatheGeometry(v([[r1, L - e], [r1 - e, L]]), seg), new THREE.LatheGeometry(v([[r1 - e, L], [0, L]]), seg)]); return G.yon(g, a, d); },
  // TIG kaynak dikişi: p noktasında d ekseni çevresinde r yarıçaplı boğumlu halka (h.kaynak malzemesiyle, UV pul başına)
  kaynak(p, d, r, w = 3.4, seg = 28) { const P = [], U = [], I = [], K = [[-1, -.25], [-.62, .55], [0, .95], [.62, .55], [1, -.25]], n = Math.round(r * 1.9); for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2; K.forEach(([y, h], j) => { const R = r + h * w * .42; P.push(Math.cos(a) * R, y * w, Math.sin(a) * R); U.push(i / seg * n, j / 4); }); if (i) for (let j = 0; j < 4; j++) { const q = (i - 1) * 5 + j, k = q + 5; I.push(q, q + 1, k, q + 1, k + 1, k); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return G.yon(g, p, d); },
  // Çizgi boyunca kaynak dikişi (h.kaynak): noktalar mm
  dikis(pts, r = 1.8, closed = false, rad = 5) { const c = new THREE.CatmullRomCurve3(pts.map(q => q.isVector3 ? q : V(...q)), closed, 'catmullrom', .2), L = c.getLength(), g = G.pipe(c, r, 0, { seg: Math.max(4, Math.round(L / 9)), rad, closed }), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setX(i, u.getX(i) * Math.round(L / 2.3)); return g; },
  // Kıvrımlı kablo kılıfı (h.oluklu): halka adımı 3 mm
  kilif(pts, r = 5, { rad = 8, adim = 3, tension = .5 } = {}) { const c = new THREE.CatmullRomCurve3(pts.map(q => q.isVector3 ? q : V(...q)), false, 'catmullrom', tension), L = c.getLength(), g = G.pipe(c, r, 0, { seg: Math.max(3, Math.round(L / 13)), rad }), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setX(i, u.getX(i) * Math.round(L / adim)); return g; },
  // Z eksenli silindirik UV (merkez cx,cy; çevrede n karo; 1 UV = 100 mm boyuna; karo = oran UV)
  silUV(g, cx, cy, n, oran) { g = clean(g); const P = g.attributes.position.array, U = g.attributes.uv.array, k = n * oran; for (let i = 0; i < P.length / 3; i += 3) { let a0 = 0; for (let j = 0; j < 3; j++) { const q = i + j; let a = Math.atan2(P[q * 3 + 1] - cy, P[q * 3] - cx) / (Math.PI * 2); if (!j) a0 = a; else { if (a - a0 > .5) a -= 1; if (a - a0 < -.5) a += 1; } U[q * 2] = a * k; U[q * 2 + 1] = P[q * 3 + 2] * .01; } } return g; },
  // T-cıvatalı paslanmaz kelepçe: kenarı kıvrık bant, iki mafsal, vida ve somun. don = kilidin açısı.
  kelepce(p, d, r, w = 12, don = 0) { const t = 1.5, q = w / 2, l = [G.lathe([[r - .3, -q], [r + t, -q - .5], [r + t + .7, -q + .6], [r + t, -q + 1.6], [r + t, q - 1.6], [r + t + .7, q - .6], [r + t, q + .5], [r - .3, q]], 26, false)], R = r + t;
    for (const k of [-1, 1]) { l.push(G.cyl([k * 8.5, -q + .5, R + 3], [k * 8.5, q - .5, R + 3], 3.4, 3.4, 10)); l.push(G.at(G.rbox(5.5, w * .72, 5, 1, 1), k * 7.8, 0, R + .6)); }
    l.push(G.cyl([-19, 0, R + 3], [15, 0, R + 3], 1.9, 1.9, 8), G.bolt([14, 0, R + 3], [1, 0, 0], 5, { flange: false, h: 5 }), G.cyl([-13.5, 0, R + 3], [-9, 0, R + 3], 3.9, 3.9, 6)); const g = G.merge(l); g.rotateY(don); return G.yon(g, p, d); },
  // Atlas bölgesi düzlemi: bolge [x,y,w,h] piksel, W/H atlas boyu; veri=true: DataTexture (satır 0 üstte). z+ yönüne bakar, merkezde.
  yama(w, h, [x, y, bw, bh], W, H, veri = false) { const g = new THREE.PlaneGeometry(w, h), u = g.attributes.uv; for (let i = 0; i < 4; i++) { const v = (y + (1 - u.getY(i)) * bh) / H; u.setXY(i, (x + u.getX(i) * bw) / W, veri ? v : 1 - v); } return g; },
  // Düzlemi n normaline, "yukarı" yönü up olacak şekilde p noktasına yerleştirir
  yasla(g, p, n, up = [0, 1, 0]) { const z = V(...(n.toArray ? n.toArray() : n)).normalize(), x = V(...(up.toArray ? up.toArray() : up)).cross(z).normalize(), y = z.clone().cross(x), o = p.toArray ? p.toArray() : p; g.applyMatrix4(new THREE.Matrix4().makeBasis(x, y, z)); g.translate(o[0], o[1], o[2]); return g; },
  bolts(list, d = 8, o) { return G.merge(list.map(([p, n]) => G.bolt(p, n, d, o))); },
  spring(r, wire, h, turns, seg = 90) { const pts = []; for (let i = 0; i <= seg; i++) { const t = i / seg, a = t * turns * Math.PI * 2; pts.push(V(Math.cos(a) * r, t * h, Math.sin(a) * r)); } return G.pipe(pts, wire, 0, { seg, rad: 7 }); },
  // Dişli/zincir dişlisi konturu (z ekseni etrafında) -> extrude ile kullan
  gearShape(r, teeth, depth, bore = 0) { const s = new THREE.Shape(), n = teeth * 4; for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2, q = i % 4, R = q === 1 || q === 2 ? r : r - depth; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * R, Math.sin(a) * R); } if (bore) { const h = new THREE.Path(); h.absarc(0, 0, bore, 0, Math.PI * 2, true); s.holes.push(h); } return s; },
  // CSG (yavaş: modül başına ~15 işlemden fazlasını kullanma). a,b geometri; sonuç geometri
  sub: (a, b) => csg(a, b, SUBTRACTION), add: (a, b) => csg(a, b, ADDITION), and: (a, b) => csg(a, b, INTERSECTION),
  // Kabartma blok harf (yalnız "FERARI SF90V8-" harfleri), h yükseklik, d derinlik; z+ yönüne bakar, x boyunca ortalı
  text(str, h, d, gap = .16) { const L = GLYPH, out = []; let x = 0; for (const ch of str) { if (ch === ' ') { x += .45; continue; } const g = L[ch]; if (!g) throw new Error('harf yok: ' + ch); for (const poly of g.p) { const s = new THREE.Shape(poly.o.map(q => new THREE.Vector2((q[0] + x) * h, q[1] * h))); (poly.h || []).forEach(q => s.holes.push(new THREE.Path(q.map(r => new THREE.Vector2((r[0] + x) * h, r[1] * h))))); out.push(new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false })); } x += g.w + gap; } const g = G.merge(out); g.translate(-(x - gap) * h / 2, -h / 2, 0); return g; },
};
const ev = new Evaluator(); ev.attributes = ['position', 'normal', 'uv'];
function csg(a, b, op) { const A = new Brush(clean(a)), B = new Brush(clean(b)); A.updateMatrixWorld(); B.updateMatrixWorld(); const r = ev.evaluate(A, B, op); const g = r.geometry; g.clearGroups(); if (g.drawRange.count !== Infinity) { const n = g.drawRange.start + g.drawRange.count; for (const k of Object.keys(g.attributes)) { const t = g.attributes[k]; if (t.count > n) g.setAttribute(k, new THREE.BufferAttribute(t.array.slice(0, n * t.itemSize), t.itemSize)); } g.setDrawRange(0, Infinity); } return clean(g); }
const B = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], q = .19;
const GLYPH = { F: { w: .62, p: [{ o: [[0, 0], [q, 0], [q, .4], [.54, .4], [.54, .58], [q, .58], [q, .82], [.62, .82], [.62, 1], [0, 1]] }] }, E: { w: .62, p: [{ o: [[0, 0], [.62, 0], [.62, .18], [q, .18], [q, .41], [.56, .41], [.56, .59], [q, .59], [q, .82], [.62, .82], [.62, 1], [0, 1]] }] },
  R: { w: .7, p: [{ o: [[0, 0], [q, 0], [q, .36], [.3, .36], [.5, 0], [.72, 0], [.5, .4], [.66, .5], [.7, .68], [.66, .88], [.5, 1], [0, 1]], h: [[[q, .54], [q, .82], [.44, .82], [.5, .68], [.44, .54]]] }] }, A: { w: .76, p: [{ o: [[0, 0], [.2, 0], [.26, .2], [.5, .2], [.56, 0], [.76, 0], [.48, 1], [.28, 1]], h: [[[.31, .37], [.38, .66], [.45, .37]]] }] }, I: { w: q, p: [{ o: B(0, 0, q, 1) }] },
  S: { w: .64, p: [{ o: [[0, 0], [.56, 0], [.64, .1], [.64, .48], [.56, .58], [.19, .58], [.19, .82], [.62, .82], [.62, 1], [.08, 1], [0, .9], [0, .5], [.08, .4], [.45, .4], [.45, .18], [0, .18]] }] }, 9: { w: .64, p: [{ o: [[.04, 0], [.56, 0], [.64, .1], [.64, .9], [.56, 1], [.08, 1], [0, .9], [0, .48], [.08, .38], [.45, .38], [.45, .18], [.04, .18]], h: [[[.19, .56], [.19, .82], [.45, .82], [.45, .56]]] }] },
  0: { w: .64, p: [{ o: [[.08, 0], [.56, 0], [.64, .1], [.64, .9], [.56, 1], [.08, 1], [0, .9], [0, .1]], h: [[[.19, .18], [.19, .82], [.45, .82], [.45, .18]]] }] }, 8: { w: .64, p: [{ o: [[.08, 0], [.56, 0], [.64, .1], [.64, .9], [.56, 1], [.08, 1], [0, .9], [0, .1]], h: [[[.19, .18], [.19, .41], [.45, .41], [.45, .18]], [[.19, .59], [.19, .82], [.45, .82], [.45, .59]]] }] },
  V: { w: .76, p: [{ o: [[.28, 0], [.48, 0], [.76, 1], [.56, 1], [.38, .32], [.2, 1], [0, 1]] }] }, '-': { w: .4, p: [{ o: B(0, .4, .4, .58) }] } };
