// Döküm üretici: parça, yumuşak birleşen katılardan oluşan bir uzaklık alanı olarak tarif edilir; yüzeyi çıkarılır,
// üçgen sayısı düşürülür ve src/parts/veri/*.js dosyasına yazılır. Sayfa bu araca ihtiyaç duymaz, yalnız çıktısını yükler.
// Kurulum: boş bir klasörde `npm i meshoptimizer`, sonra NODE_PATH yerine --mo=<klasör>/node_modules/meshoptimizer/index.js
import fs from 'fs';
const { sqrt, abs, max, min, hypot, floor, ceil } = Math;
export const smin = (a, b, k) => { if (k <= 0) return min(a, b); const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * .25; };
export const smax = (a, b, k) => -smin(-a, -b, k);
// 2B işaretli uzaklık: çokgen (yönü önemsiz)
export const cokgen = p => (x, y) => { let d = 1e18, s = 1; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const ex = p[j][0] - p[i][0], ey = p[j][1] - p[i][1], wx = x - p[i][0], wy = y - p[i][1];
  let t = (wx * ex + wy * ey) / (ex * ex + ey * ey); t = t < 0 ? 0 : t > 1 ? 1 : t; const bx = wx - ex * t, by = wy - ey * t; d = min(d, bx * bx + by * by);
  const c1 = y >= p[i][1], c2 = y < p[j][1], c3 = ex * wy > ey * wx; if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s; } return s * sqrt(d); };
export const kutu2 = p => { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const [x, y] of p) { a = min(a, x); b = max(b, x); c = min(c, y); d = max(d, y); } return [a, b, c, d]; };
// 2B uzaklık + z aralığı: kenar yuvarlama e, döküm açısı t (tepeden aşağı genişler), köşe ofseti r. zt sayı ya da (x,y)=>z
export const kalip = ({ d2, box, z0, zt, r = 0, e = 1, t = .025 }) => { const f = typeof zt === 'function', pay = r + 12;
  return { box: [box[0] - pay, box[1] + pay, box[2] - pay, box[3] + pay], z: [z0 - 6, (f ? null : zt + 8)], col: (x, y) => { const d = d2(x, y) - r; if (d > 14) return null; const top = f ? zt(x, y) : zt;
    return z => { const a = d - (top - z) * t * (z < top ? 1 : 0) + e, b = max(z - top, z0 - z) + e; return min(max(a, b), 0) + hypot(max(a, 0), max(b, 0)) - e; }; } }; };
export const cok = (p, o) => kalip({ d2: cokgen(p), box: kutu2(p), ...o });
export const sil = (x0, y0, R, o) => kalip({ d2: (x, y) => hypot(x - x0, y - y0) - R, box: [x0 - R, x0 + R, y0 - R, y0 + R], ...o });
// kaburga: a->b, yarı kalınlık w, tepe z'si uçlarda za, zb
export const kab = (a, b, w, za, zb, o) => { const ex = b[0] - a[0], ey = b[1] - a[1], L = ex * ex + ey * ey, T = (x, y) => { const t = ((x - a[0]) * ex + (y - a[1]) * ey) / L; return t < 0 ? 0 : t > 1 ? 1 : t; };
  return kalip({ d2: (x, y) => { const t = T(x, y); return hypot(x - a[0] - ex * t, y - a[1] - ey * t) - w; }, box: kutu2([a, b]).map((v, i) => v + (i & 1 ? w : -w)), zt: (x, y) => za + (zb - za) * T(x, y), t: .045, e: min(1.6, w - .3), ...o }); };
// z ekseni etrafında profil [[r,z],...]
export const don = (x0, y0, pr, e = .8) => { const d = cokgen(pr), R = max(...pr.map(q => q[0])), Z = pr.map(q => q[1]); return { box: [x0 - R - 8, x0 + R + 8, y0 - R - 8, y0 + R + 8], z: [min(...Z) - 8, max(...Z) + 8], col: (x, y) => { const r = hypot(x - x0, y - y0); return z => { const q = d(r, z); return q + (q > -e ? 0 : 0); }; } }; };
// eğik silindir: a, b [x,y,z], yarıçap r
export const cubuk = (a, b, r, e = 1) => { const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], L = hypot(ux, uy, uz), n = [ux / L, uy / L, uz / L]; const q = [a, b];
  return { box: [min(a[0], b[0]) - r - 8, max(a[0], b[0]) + r + 8, min(a[1], b[1]) - r - 8, max(a[1], b[1]) + r + 8], z: [min(a[2], b[2]) - r - 8, max(a[2], b[2]) + r + 8], col: (x, y) => z => { const px = x - a[0], py = y - a[1], pz = z - a[2], h = px * n[0] + py * n[1] + pz * n[2];
    const rr = sqrt(max(0, px * px + py * py + pz * pz - h * h)), A = rr - r + e, B = max(-h, h - L) + e; return min(max(A, B), 0) + hypot(max(A, 0), max(B, 0)) - e; } }; };
// eğik kutu: merkez c, eksenler (birim) ax, ay, az, yarı boylar h
export const kutu3 = (c, ax, ay, az, h, e = 2) => { const R = hypot(...h) + 6; return { box: [c[0] - R, c[0] + R, c[1] - R, c[1] + R], z: [c[2] - R, c[2] + R], col: (x, y) => z => { const p = [x - c[0], y - c[1], z - c[2]], q = [ax, ay, az].map((a, i) => abs(p[0] * a[0] + p[1] * a[1] + p[2] * a[2]) - h[i] + e);
  return min(max(...q), 0) + hypot(max(q[0], 0), max(q[1], 0), max(q[2], 0)) - e; } }; };

export class Alan {
  constructor([x0, x1, y0, y1, z0, z1], h) { Object.assign(this, { x0, y0, z0, h, nx: ceil((x1 - x0) / h) + 1, ny: ceil((y1 - y0) / h) + 1, nz: ceil((z1 - z0) / h) + 1 }); this.f = new Float32Array(this.nx * this.ny * this.nz).fill(20); }
  gez(p, op) { const { x0, y0, z0, h, nx, ny, nz, f } = this, i0 = max(0, floor((p.box[0] - x0) / h)), i1 = min(nx - 1, ceil((p.box[1] - x0) / h)), j0 = max(0, floor((p.box[2] - y0) / h)), j1 = min(ny - 1, ceil((p.box[3] - y0) / h));
    const k0 = max(0, floor(((p.z?.[0] ?? -1e9) - z0) / h)), k1 = min(nz - 1, ceil(((p.z?.[1] ?? 1e9) - z0) / h));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const c = p.col(x0 + i * h, y0 + j * h); if (!c) continue; let o = (j * nx + i) * nz + k0; for (let k = k0; k <= k1; k++, o++) f[o] = op(f[o], c(z0 + k * h)); } return this; }
  ekle(p, k = 3) { return this.gez(p, (a, b) => smin(a, b, k)); }
  cikar(p, k = 1) { return this.gez(p, (a, b) => smax(a, -b, k)); }
  // aynı ızgaradaki ikinci alanla nokta nokta işlem: op(f, g, z)
  birlestir(g, op) { const { f, nz, z0, h } = this; for (let o = 0; o < f.length; o++) f[o] = op(f[o], g.f[o], z0 + o % nz * h); return this; }
  // "surface nets": hücre başına bir köşe, sonra alana izdüşüm
  yuzey() { const { x0, y0, z0, h, nx, ny, nz, f } = this, id = new Int32Array(f.length).fill(-1), P = [], I = [], sx = nz, sy = nx * nz;
    const C = [0, 1, sx, sx + 1, sy, sy + 1, sy + sx, sy + sx + 1], E = []; for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) if (!(a & b)) E.push([a, a | b]);
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) for (let k = 0; k < nz - 1; k++) { const o = (j * nx + i) * nz + k; let m = 0; for (let c = 0; c < 8; c++) if (f[o + C[c]] < 0) m |= 1 << c; if (!m || m === 255) continue;
      let X = 0, Y = 0, Z = 0, n = 0; for (const [a, b] of E) { const A = f[o + C[a]], B = f[o + C[b]]; if (A < 0 === B < 0) continue; const t = A / (A - B); X += (a >> 1 & 1) + t * ((b >> 1 & 1) - (a >> 1 & 1)); Y += (a >> 2) + t * ((b >> 2) - (a >> 2)); Z += (a & 1) + t * ((b & 1) - (a & 1)); n++; }
      id[o] = P.length / 3; P.push(x0 + (i + X / n) * h, y0 + (j + Y / n) * h, z0 + (k + Z / n) * h); }
    for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) for (let k = 1; k < nz - 1; k++) { const o = (j * nx + i) * nz + k, a = f[o] < 0;
      const q = (b, u, v) => { if (a === b) return; const A = id[o], B = id[o - u], C_ = id[o - u - v], D = id[o - v]; a ? I.push(A, B, C_, A, C_, D) : I.push(A, C_, B, A, D, C_); };
      q(f[o + sx] < 0, sy, 1); q(f[o + sy] < 0, 1, sx); q(f[o + 1] < 0, sx, sy); }
    const pos = new Float32Array(P), S = (x, y, z) => { const a = min(max((x - x0) / h, 0), nx - 1.001), b = min(max((y - y0) / h, 0), ny - 1.001), c = min(max((z - z0) / h, 0), nz - 1.001), i = a | 0, j = b | 0, k = c | 0, u = a - i, v = b - j, w = c - k, o = (j * nx + i) * nz + k;
      const L = q => f[q] * (1 - w) + f[q + 1] * w; return (L(o) * (1 - u) + L(o + sx) * u) * (1 - v) + (L(o + sy) * (1 - u) + L(o + sy + sx) * u) * v; };
    for (let n = 0; n < pos.length; n += 3) for (let it = 0; it < 4; it++) { let [x, y, z] = pos.subarray(n, n + 3); const d = S(x, y, z), s = h * .5, gx = (S(x + s, y, z) - S(x - s, y, z)) / h, gy = (S(x, y + s, z) - S(x, y - s, z)) / h, gz = (S(x, y, z + s) - S(x, y, z - s)) / h, g = gx * gx + gy * gy + gz * gz; if (g < .05 || abs(d) < 1e-3) break; const l = max(-.4 * h, min(.4 * h, d)) / g; pos[n] -= gx * l; pos[n + 1] -= gy * l; pos[n + 2] -= gz * l; }
    // dışarıdan (arka, yan, üst) görülmeyen köşeler: iç boşluk daha kaba bırakılır
    const YON = []; for (const [ex, n] of [[0, 1], [35, 6], [65, 8], [88, 10]]) for (let q = 0; q < n; q++) { const t = ex * Math.PI / 180, b = q / n * 2 * Math.PI; YON.push([Math.sin(t) * Math.cos(b), Math.sin(t) * Math.sin(b), Math.cos(t)]); }
    const giz = new Uint8Array(pos.length / 3); for (let n = 0; n < giz.length; n++) { let gor = false; for (const [ax, ay, az] of YON) { let ok = true; for (let t = 2.5 * h; ; t += 1.6 * h) { const x = pos[n * 3] + ax * t, y = pos[n * 3 + 1] + ay * t, z = pos[n * 3 + 2] + az * t; if (x < x0 || y < y0 || z < z0 || x > x0 + (nx - 1) * h || y > y0 + (ny - 1) * h || z > z0 + (nz - 1) * h) break; if (S(x, y, z) < 0) { ok = false; break; } } if (ok) { gor = true; break; } } giz[n] = gor ? 0 : 1; }
    const egim = (x, y, z) => { const s = h * .8, g = [S(x + s, y, z) - S(x - s, y, z), S(x, y + s, z) - S(x, y - s, z), S(x, y, z + s) - S(x, y, z - s)], l = hypot(...g) || 1; return g.map(v => v / l); };
    return { pos, idx: new Uint32Array(I), giz, egim, deger: S }; }
}
// Kenar çevirme: azaltmadan kalan iğne üçgenleri ve kaburga sırtını kesen kenarları düzeltir. Kenarın ortası gerçek yüzeye ne kadar yakınsa o kadar iyi.
function cevir(I, pos, S, egim) { const n = pos.length / 3, p = i => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], an = (a, b) => a < b ? a * n + b : b * n + a; let top = 0;
  const uc = (A, B, C) => { const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]], c = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = hypot(...c); if (l < 1e-4) return 9;
    const e = max(hypot(...u), hypot(...v), hypot(v[0] - u[0], v[1] - u[1], v[2] - u[2])), g = egim((A[0] + B[0] + C[0]) / 3, (A[1] + B[1] + C[1]) / 3, (A[2] + B[2] + C[2]) / 3), d = (c[0] * g[0] + c[1] * g[1] + c[2] * g[2]) / l; return d < .2 ? 9 : (1 - d) * .9 + .012 * min(12, e * e / l); };
  const kn = (A, B) => abs(S((A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2));
  for (let tur = 0; tur < 6; tur++) { const E = new Map(), kir = new Uint8Array(I.length / 3); let c = 0; for (let t = 0; t < I.length; t++) { const a = I[t], b = I[t % 3 === 2 ? t - 2 : t + 1], k = an(a, b), q = E.get(k); q ? q.push(t) : E.set(k, [t]); }
    for (const [k, L] of E) { if (L.length !== 2) continue; const [e, f] = L, t = e / 3 | 0, s = f / 3 | 0; if (kir[t] || kir[s]) continue; const a = I[e], b = I[e % 3 === 2 ? e - 2 : e + 1], cc = I[e % 3 === 0 ? e + 2 : e - 1], d = I[f % 3 === 0 ? f + 2 : f - 1]; if (I[f] !== b || cc === d || E.has(an(cc, d))) continue;
      const A = p(a), B = p(b), C = p(cc), D = p(d), eski = kn(A, B) + uc(A, B, C) + uc(B, A, D), yeni = kn(C, D) + uc(A, D, C) + uc(D, B, C); if (yeni > eski - .03) continue;
      I.set([a, d, cc], t * 3); I.set([d, b, cc], s * 3); kir[t] = kir[s] = 1; E.set(an(cc, d), []); c++; } top += c; if (!c) break; }
  console.log('çevrilen kenar', top); }
// Üçgen azaltma + alan ağırlıklı, kıvrım açılı normaller + nicemleme. Çıktı modülü: { P (Int16), N (Int8), I } base64
export async function yaz({ pos, idx, giz, egim, deger }, { hedef, hata = .25, kaba = 1.4, dosya, ad, mo, kivrim = 32, not, ek = {} }) {
  const { MeshoptSimplifier: Q } = await import(mo); await Q.ready; const box = max(...[0, 1, 2].map(a => { let l = 1e9, u = -1e9; for (let i = a; i < pos.length; i += 3) { l = min(l, pos[i]); u = max(u, pos[i]); } return u - l; }));
  const kilit = giz.map(v => v ? 0 : 1), sifir = new Float32Array(pos.length), [on] = Q.simplifyWithAttributes(idx, pos, 3, sifir, 3, [0, 0, 0], kilit, 3, kaba / box, []);
  const [yeni, err] = Q.simplify(on, pos, 3, hedef * 3, hata / box, []); cevir(yeni, pos, deger, egim); const T = yeni.length / 3, fn = new Float32Array(T * 3), al = new Float32Array(T), kom = new Map();
  for (let t = 0; t < T; t++) { const [a, b, c] = yeni.subarray(t * 3, t * 3 + 3), p = i => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], A = p(a), B = p(b), C = p(c), u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = hypot(...n) || 1; al[t] = l; for (let k = 0; k < 3; k++) fn[t * 3 + k] = n[k] / l; for (const i of [a, b, c]) { if (!kom.has(i)) kom.set(i, []); kom.get(i).push(t); } }
  // köşe çevresindeki yüzler, aralarındaki açı kıvrım sınırından küçükse aynı yumuşatma öbeğine girer (zincirleme)
  const ck = Math.cos(kivrim * Math.PI / 180), P = [], N = [], I = new Uint32Array(T * 3);
  for (const [i, L] of kom) { const ob = L.map((_, q) => q), bul = q => { while (ob[q] !== q) q = ob[q]; return q; };
    for (let q = 0; q < L.length; q++) for (let r = q + 1; r < L.length; r++) { const A = L[q] * 3, B = L[r] * 3; if (fn[A] * fn[B] + fn[A + 1] * fn[B + 1] + fn[A + 2] * fn[B + 2] > ck) ob[bul(q)] = bul(r); }
    const no = new Map(); L.forEach((t, q) => { const k = bul(q); if (!no.has(k)) no.set(k, [0, 0, 0]); const n = no.get(k); for (let a = 0; a < 3; a++) n[a] += fn[t * 3 + a] * al[t]; });
    const id = new Map(), al_ = egim(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); for (const [k, m] of no) { const l0 = hypot(...m) || 1, u = m.map(v => v / l0), n = u[0] * al_[0] + u[1] * al_[1] + u[2] * al_[2] > .93 ? al_ : u, l = 1; // keskin kenarda değilse alanın kendi eğimi: seyrek üçgende de pürüzsüz ışık
      id.set(k, P.length / 3); P.push(...[0, 1, 2].map(a => Math.round(pos[i * 3 + a] * 50))); N.push(...n.map(a => Math.round(a / l * 127))); }
    L.forEach((t, q) => { for (let k = 0; k < 3; k++) if (yeni[t * 3 + k] === i) I[t * 3 + k] = id.get(bul(q)); }); }
  const b64 = a => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64'), nv = P.length / 3; // sınırlar: |konum| < 655 mm
  fs.mkdirSync(dosya.replace(/[^/]+$/, ''), { recursive: true });
  fs.writeFileSync(dosya, `// ÜRETİLMİŞ DOSYA: tools/${ad}.mjs. Elle düzenleme. ${not}\nexport default { nv: ${nv}, P: '${b64(new Int16Array(P))}', N: '${b64(new Int8Array(N))}', I: '${b64(nv < 65536 ? new Uint16Array(I) : new Uint32Array(I))}', ...${JSON.stringify(ek)} };\n`);
  console.log(ad, 'ham üçgen', idx.length / 3, '-> iç yüz kaba', on.length / 3, '->', T, '(gizli köşeli', [...Array(T)].filter((_, t) => giz[yeni[t * 3]]).length + ')', 'köşe', nv, 'hata mm', (err * box).toFixed(3), 'dosya KB', (fs.statSync(dosya).size / 1024).toFixed(0)); }
