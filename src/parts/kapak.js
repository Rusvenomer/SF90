// Kırmızı külbütör kapağı (döküm). Kaynak: parça çizimi 0012 (sol kapak), sağ kapağın dizilişi 0027'deki ince çizgiler, renk FOTO.
// Yükseklikler 0012'ye oturtulan kameradan okundu (pay ±5 mm). Eksenler: z = sıra ortasından uzaklık (+ arka), u = + egzoz, h = birleşme düzleminden yukarı. mm.
// Kabuk bir yükseklik alanıdır; alan hataya göre üçgenlenir (düz yer seyrek, köşe sık). Boslar, kule ve kovanlar ayrı katıdır.
export const KAPAK = {
  SIRT: { E: 34, I: 43 }, TABAN: 24,                                                 // sırt tepeleri ve orta kanal (0012)
  CIVATA_E: [[-230, 75], [-98, 89], [-4, 90], [93, 91], [217, 83]],                  // kafa tarafında ölçüldü (0012)
  CIVATA_V: [[-236, -92], [-158, -85], [-104, -92], [-50, -87], [54, -87], [106, -92], [160, -85]],
};
// Yüksek basınç pompası kulesi: dört çizimden birlikte ölçüldü (0012 ve 0023 sol, 0021 ve 0027 sağ). Eksen emme eksantriğinden geçer, V'ye 21° yatıktır (±2).
// Yerel eksenler: p = banka boyunca (solda +z, sağda -z: sağ kapağınki 180° dönüktür), q = egzoz yönü, t = kule ekseni, sıfırı eksantrik ekseni.
export const KULE = { egim: 21 * Math.PI / 180, boy: 91.5, r: 17.8, kulak: 37.5, bur: 43 * Math.PI / 180, z: b => b ? 25.5 : -31.5, makara: 8,
  ayak: [[-84, -13], [-79, 27], [69, 26]], ayakT: 63 };                             // şapkanın üç ayağı (0012 ve 0021'de aynı eğimde duran boslar)
export const kuleYer = (b, J = 345, u0 = -57) => { const c = Math.cos(KULE.egim), e = Math.sin(KULE.egim), s = b ? 1 : -1, z = KULE.z(b); return (p, q, t) => [-s * (u0 + q * c - t * e), J + q * e + t * c, z + s * p]; };
export function kapakYap({ THREE, S, K, G }) {
  const J = S.JOINT, C = [-156, -52, 52, 156], TAU = Math.PI * 2;
  const yF = u => 90 * Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, Math.abs(u - 12) / 112), 2.6)), 1 / 2.6);   // arka flanşın dış hattı (h)
  const sm = (a, b, k) => { const d = Math.abs(a - b), m = a > b ? a : b; return d < k ? m + (k - d) * (k - d) / (4 * k) : m; };
  const st = (x, a, b) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const yak = z => z < -104 ? 0 : z < 0 ? 1 : z < 104 ? 2 : 3;
  const uE = z => 95 + 2.5 * Math.cos((z - 52) / 104 * TAU + Math.PI) * st(z, -215, -190) * (1 - st(z, 190, 215)) + 28 * st(z, 204, 238) - (z < -232 ? (z + 232) * (z + 232) * .03 : 0);   // egzoz kenarı: silindirde içeride, arada dışarıda
  const uV = z => -96 + 3.5 * Math.cos((z - 52) / 104 * TAU + Math.PI) - 6 * st(z, 215, 240);
  const sirt = (u, uc, R, h0) => { const d = Math.abs(u - uc) / R; return R <= 0 ? -30 : h0 + R * (d < .9 ? Math.sqrt(1 - d * d) : .436 - 2.3 * (d - .9)); };
  // yarıçaplar banka boyunca: yatak kuşağı (dar) - kam odası (geniş) - silindir arası (derin cep)
  const kad = (a, L, B, M) => B + (L - B) * st(a, 9.5, 15) + (M - L) * st(a, 30.5, 38);
  const rE = z => z < -186 ? 31 - 3 * st(z, -208, -213) - 3 * st(z, -231, -237) : z > 193 ? 30 : kad(Math.abs(z - C[yak(z)]), 32, 27.5, 20);
  const rI = z => z < -168 ? 45 - 9 * st(z, -180, -172) : z > 193 ? 39 : kad(Math.abs(z - C[yak(z)]), 41, 36, 22.5);

  // ---- kabuk alanı ----
  // boslar: [z, u, tepe h, yarıçap, cıvata?] ; s: 0027'ye göre sağ kapakta silindir başına desen 180° döner
  function boslar(b) {
    const s = b ? 1 : -1, L = [];
    C.forEach((c, i) => {
      L.push([c - 4 * s, 28.5, 39, 6.6, 1], [c, -28, 41, 6.6, 1], [c, 77, 29, 7.6, 1]);
      L.push([c - 2 * s, 44, 42, 7.2, 0], [c + 52 * s, 88, 35, 7.4, 0]);                                            // bobinin iki ayağı (0021, 0030; kapak-ustu.js)
      if (b ? i > 0 : i < 3) L.push([c - 47 * s, 19.5, 46, 7.2, 0, 68]); if (b ? i < 3 : i > 0) L.push([c + 22 * s, -25, 46, 7.2, 0, 68]);   // yakıt rayının altı ayağı: uzun boslar, tepe h 68 (0021, 0022, 0030 birlikte)
      if (i !== 1 && i !== 3) L.push([c + 27, -43, 42, 7, 0]);
      if (i === 0) L.push([c + 38, -68, 38, 6.6, 0]);
    });
    for (const z of b ? [-91, -14, 90] : [-117, -13, 91]) L.push([z, 92, 24, 7.2, 1]);   // CIVATA_E'nin orta üçü; bobin ayağının yanına 3-19 mm kaydırıldı
    for (const [z0, u] of KAPAK.CIVATA_V.slice(1)) { const k = z0 === (b ? -50 : 54), z = !b && k ? 44 : z0, y = k || z > 150; L.push([z, u, y ? 48 : 24, 6.8, k || !y ? 1 : 0]); }   // kulenin çift ayaklı yanındaki cıvata yüksek bosta (0012, 0021)
    L.push([-236, -90, 34, 8.2, 1], [-226, 74, 29, 8.2, 1], [-222, -14, 38, 7, 1], [-236, 28, 38, 7, 1], [203, -30, 41, 6, 1], [200, 6, 36, 6, 1]);
    const f = alan(b, 0, true); for (const q of L) q[2] = Math.max(q[2], f(q[0], q[1]) + 4);          // hiçbir bos kabuğa gömülmesin
    return L;
  }
  // kaburgalar: [z0,u0,h0, z1,u1,h1, yarı kalınlık]
  function kaburgalar(b) {
    const L = [];
    C.forEach((c, i) => { const m = c + 52; if (i === 3) return;
      L.push([m - 17, 38, 26, m + 1, 62, 25, 1.7], [m + 17, 38, 26, m - 1, 62, 25, 1.7], [m, 62, 25, m + (b ? -21 : 18), 80, 30, 2.4]);
      if (i !== 1) L.push([m - 17, -76, 30, m + 3, -44, 27, 1.8], [m + 17, -40, 30, m + 3, -44, 27, 1.8], [m - 16, -40, 30, m - 2, -30, 27, 1.8]); });
    L.push([-190, 20, 30, -232, 27, 34, 2.2], [196, 36, 34, 240, 40, 86, 2.6], [200, 74, 26, 240, 90, 70, 2.6], [196, -80, 34, 240, -78, 74, 2.6]);
    return L;
  }
  // t: iç yüz için içeri kaçıklık (0 = dış yüz)
  function alan(b, t, yalin = false) {
    const BS = t || yalin ? [] : boslar(b), KB = t || yalin ? [] : kaburgalar(b);
    return (z, u) => {
      const RE = rE(z), RI = rI(z), i = yak(z), dz = z - C[i], a = Math.abs(dz);
      let h = 8 - t * 2;                                                              // dip dudağı
      // orta kanal: silindir aralarında yassı, belirgin kenarlı sırt
      const w = a > 36 && Math.abs(z) < 192 ? 23 : 19;
      h = sm(h, KAPAK.TABAN + (a > 36 ? 1.5 : 0) - t - 1.7 * Math.max(0, Math.abs(u - 1) - w), 3);
      h = sm(h, sirt(u, S.CAM.E.u, RE - t, 2), 4); h = sm(h, sirt(u, S.CAM.I.u + 5 * st(z, -172, -180), RI - t, 2 + 2 * st(z, -172, -180)), 4);
      // arka: zincir kapağına açılan geniş yarım daire flanş
      if (z > 190) { const k = st(z, 192, 241); h = sm(h, 8 + (yF(u) - t - 8) * (k * .87 + (z > 240 ? .13 : 0)), 4); }
      // merkez kuyu çevresi: kovana yükselen yaka, içi delik
      const r = Math.hypot(dz, u - S.INJ.u); if (r < 34) { h = sm(h, 31 - t - Math.max(0, r - 21) * 1.5, 2.5); if (r < 17) h = -14; }
      if (!t && !yalin) {
        for (let k = 0; k < BS.length; k++) { const q = BS[k], x = z - q[0]; if (x > 19 || x < -19) continue; const y = u - q[1]; if (y > 19 || y < -19) continue; const d = Math.sqrt(x * x + y * y) - q[3] - .6; if (d < 13) h = sm(h, Math.min(q[2] - 5, q[2] - 5 - d * 2.2), 3); }
        for (let k = 0; k < KB.length; k++) { const q = KB[k], x = q[3] - q[0], y = q[4] - q[1]; const e = Math.max(0, Math.min(1, ((z - q[0]) * x + (u - q[1]) * y) / (x * x + y * y))), d = Math.hypot(z - q[0] - x * e, u - q[1] - y * e); if (d < 9) h = sm(h, q[2] + (q[5] - q[2]) * e - Math.max(0, d - q[6]) * 2.4, 3); }
        const e = Math.min(uE(z) - u, u - uV(z), z + 256 - 17 * st(u, 5, 88), 250 - z); if (e < 2.4) h -= (2.4 - e) * (2.4 - e) * .42;      // kenar yuvarlaması
      }
      return h;
    };
  }
  // hata güdümlü üçgenleme (RTIN): n = 2^k + 1
  function ucgenle(H, n, hata, AG) {
    const m = n - 1, E = new Float32Array(n * n), T = m * m * 2 - 2, P = T - m * m;
    const kose = (i, o) => { let id = i + 2, ax = 0, ay = 0, bx = 0, by = 0, cx = 0, cy = 0; if (id & 1) bx = by = cx = m; else ax = ay = cy = m; while ((id >>= 1) > 1) { const x = (ax + bx) >> 1, y = (ay + by) >> 1; if (id & 1) { bx = ax; by = ay; ax = cx; ay = cy; } else { ax = bx; ay = by; bx = cx; by = cy; } cx = x; cy = y; } o[0] = ax; o[1] = ay; o[2] = bx; o[3] = by; };
    const o = [0, 0, 0, 0];
    for (let i = T - 1; i >= 0; i--) { kose(i, o); const [ax, ay, bx, by] = o, x = (ax + bx) >> 1, y = (ay + by) >> 1, cx = x + y - ay, cy = y + ax - x, k = y * n + x; let e = Math.abs((H[ay * n + ax] + H[by * n + bx]) / 2 - H[k]) * AG[k]; if (e > E[k]) E[k] = e;
      if (i < P) { const l = ((ay + cy) >> 1) * n + ((ax + cx) >> 1), r = ((by + cy) >> 1) * n + ((bx + cx) >> 1); E[k] = Math.max(E[k], E[l], E[r]); } }
    const out = [], git = (ax, ay, bx, by, cx, cy) => { const x = (ax + bx) >> 1, y = (ay + by) >> 1; if (Math.abs(ax - cx) + Math.abs(ay - cy) > 1 && E[y * n + x] > hata) { git(cx, cy, ax, ay, x, y); git(bx, by, cx, cy, x, y); } else out.push(ay * n + ax, by * n + bx, cy * n + cx); };
    git(0, 0, m, m, m, 0); git(m, m, 0, 0, 0, m); return out;
  }

  // sadeleştirme: karesel hata + normal farkı ile kenar çökertme. Köşe yeri ve normali korunur, yalnız üçgen azalır; kilitli köşe yerinde kalır.
  function sade(P, N, I, kilit, hedef) {
    const n = P.length / 3, Q = new Float64Array(n * 10); let T = I.slice();
    const nrm = (a, b, c, o) => { const x1 = P[b] - P[a], y1 = P[b + 1] - P[a + 1], z1 = P[b + 2] - P[a + 2], x2 = P[c] - P[a], y2 = P[c + 1] - P[a + 1], z2 = P[c + 2] - P[a + 2]; o[0] = y1 * z2 - z1 * y2; o[1] = z1 * x2 - x1 * z2; o[2] = x1 * y2 - y1 * x2; const l = Math.hypot(o[0], o[1], o[2]) || 1; o[0] /= l; o[1] /= l; o[2] /= l; return l; }, o = [0, 0, 0], o2 = [0, 0, 0];
    for (let t = 0; t < T.length; t += 3) { const l = nrm(T[t] * 3, T[t + 1] * 3, T[t + 2] * 3, o), d = -(o[0] * P[T[t] * 3] + o[1] * P[T[t] * 3 + 1] + o[2] * P[T[t] * 3 + 2]), w = Math.min(4, l); for (let k = 0; k < 3; k++) { const q = T[t + k] * 10, [a, b, c] = o; [a * a, a * b, a * c, a * d, b * b, b * c, b * d, c * c, c * d, d * d].forEach((v, i) => Q[q + i] += v * w); } }
    const hata = (q, v) => { const x = P[v], y = P[v + 1], z = P[v + 2]; return Q[q] * x * x + 2 * Q[q + 1] * x * y + 2 * Q[q + 2] * x * z + 2 * Q[q + 3] * x + Q[q + 4] * y * y + 2 * Q[q + 5] * y * z + 2 * Q[q + 6] * y + Q[q + 7] * z * z + 2 * Q[q + 8] * z + Q[q + 9]; };
    for (let tur = 0, esik = .02; tur < 40 && T.length / 3 > hedef; tur++, esik *= 1.45) {
      const bas = new Int32Array(n + 1); for (const v of T) bas[v + 1]++; for (let i = 0; i < n; i++) bas[i + 1] += bas[i]; const dol = bas.slice(), kom = new Int32Array(T.length); for (let t = 0; t < T.length; t++) kom[dol[T[t]]++] = t / 3 | 0;
      const kirli = new Uint8Array(n); let kalan = T.length / 3;
      for (let u = 0; u < n && kalan > hedef; u++) { if (kilit[u] || kirli[u] || bas[u] === bas[u + 1]) continue; let en = esik, ev = -1;
        for (let i = bas[u]; i < bas[u + 1]; i++) for (let k = 0; k < 3; k++) { const v = T[kom[i] * 3 + k]; if (v === u || kirli[v]) continue; const a = u * 3, c = v * 3, dn = 1 - (N[a] * N[c] + N[a + 1] * N[c + 1] + N[a + 2] * N[c + 2]), l2 = (P[a] - P[c]) ** 2 + (P[a + 1] - P[c + 1]) ** 2 + (P[a + 2] - P[c + 2]) ** 2; const e = Math.max(0, hata(u * 10, c)) + Math.max(0, hata(v * 10, c)) + dn * l2 * 1.5 + l2 * 2e-4; if (e < en) { en = e; ev = v; } }
        if (ev < 0) continue; let ortak = 0, ok = true;
        for (let i = bas[u]; i < bas[u + 1] && ok; i++) { const t = kom[i] * 3, a = T[t], b = T[t + 1], c = T[t + 2]; if (a === ev || b === ev || c === ev) { ortak++; continue; } nrm(a * 3, b * 3, c * 3, o); const l = nrm((a === u ? ev : a) * 3, (b === u ? ev : b) * 3, (c === u ? ev : c) * 3, o2); if (l < 1e-3 || o[0] * o2[0] + o[1] * o2[1] + o[2] * o2[2] < .5) ok = false; }
        if (!ok || ortak !== 2) continue;
        for (let i = bas[u]; i < bas[u + 1]; i++) { const t = kom[i] * 3; for (let k = 0; k < 3; k++) { kirli[T[t + k]] = 1; if (T[t + k] === u) T[t + k] = ev; } } for (let i = 0; i < 10; i++) Q[ev * 10 + i] += Q[u * 10 + i]; kalan -= 2; }
      const Y = []; for (let t = 0; t < T.length; t += 3) if (T[t] !== T[t + 1] && T[t + 1] !== T[t + 2] && T[t] !== T[t + 2]) Y.push(T[t], T[t + 1], T[t + 2]); T = Y; }
    return T;
  }

  return function (b) {
    const out = K.out(b), X = u => out * u, off = b ? S.BANK_OFFSET : -S.BANK_OFFSET;
    // uçlar iki bankada aynı düzleme gelsin: zincir kapağı 250, kafa önü -245. Sağda ön bölüm bu yüzden 22 mm kısa (kafa dökümü kısa, bkz. FARK.md)
    const ZW = z => z > 190 ? 190 + off + (z - 190) * (249.4 - 190 - off) / 60 : z < -175 ? -175 + off + (z + 175) * (244.8 - 175 + off) / 81 : z + off;
    const W = (z, u, h) => [X(u), J + h, ZW(z)];
    const egik = u => 17 * st(u, 5, 88);                                                // ön kenar egzoz köşesinde geride (0012)
    // yüzey: ızgara örnekle, üçgenle, dünyaya taşı
    function yuz(t, n, hata, hedef) {
      const f = alan(b, t), H = new Float32Array(n * n), m = n - 1, zs = [], us = [];
      const zz = i => (t ? -251 : -256) + i / m * (t ? 501 : 506), uu = (z, j) => { const a = uV(z) + t, e = uE(z) - t; return a + (e - a) * j / m; };
      for (let i = 0; i < n; i++) zs.push(zz(i));
      const kay = zs.map(z => Math.max(0, 1 - (z + 256) / 46)), zu = (i, j) => { const u = uu(zs[i], j); return [zs[i] + egik(u) * kay[i], u]; };
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) H[i * n + j] = f(...zu(i, j));
      // hata yüzeye dik ölçülür: dik duvarlar boşuna bölünmesin; enjektör deliğinin çevresi sık kalsın
      const AG = new Float32Array(n * n), dzz = zs[1] - zs[0]; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const k = i * n + j, [z, u] = zu(i, j), r = Math.hypot(z - C[yak(z)], u - S.INJ.u), a = (H[Math.min(m, i + 1) * n + j] - H[Math.max(0, i - 1) * n + j]) / (2 * dzz), c = (H[i * n + Math.min(m, j + 1)] - H[i * n + Math.max(0, j - 1)]) / 370 * m; AG[k] = 1 / Math.sqrt(1 + a * a + c * c); if (r > 16 && r < 18.5) AG[k] = Math.max(AG[k], t ? .3 : .12); }
      const I = ucgenle(H, n, hata, AG), P = [], N = [], ic = k => { const [z, u] = zu(k / n | 0, k % n); return Math.hypot(z - C[yak(z)], u - S.INJ.u) < 17.2; };
      const dz = zs[1] - zs[0], nor = k => { const i = k / n | 0, j = k % n, i0 = Math.max(0, i - 1), i1 = Math.min(m, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(m, j + 1), du = (uE(zs[i]) - uV(zs[i])) / m, a = (H[i1 * n + j] - H[i0 * n + j]) / ((i1 - i0) * dz), c = (H[i * n + j1] - H[i * n + j0]) / ((j1 - j0) * du), l = 1 / Math.hypot(a, c, 1); return [-c * l * out, l, -a * l]; };
      const s = t ? -1 : 1;
      const no = new Int32Array(n * n).fill(-1), VP = [], VN = [], kl = [], VI = [], ek = k => { if (no[k] < 0) { no[k] = VP.length / 3; const i = k / n | 0, j = k % n; VP.push(...W(...zu(i, j), H[k])); VN.push(...nor(k).map(x => x * s)); kl.push(i === 0 || j === 0 || i === m || j === m ? 1 : 0); } return no[k]; };
      for (let q = 0; q < I.length; q += 3) { const T = [I[q], I[q + 1], I[q + 2]]; if (ic(T[0]) || ic(T[1]) || ic(T[2])) continue; const [A, B, D] = T.map(ek), ny = (VP[B * 3 + 2] - VP[A * 3 + 2]) * (VP[D * 3] - VP[A * 3]) - (VP[B * 3] - VP[A * 3]) * (VP[D * 3 + 2] - VP[A * 3 + 2]); ny * s > 0 ? VI.push(A, B, D) : VI.push(A, D, B); }
      { const say = new Map(); for (let q = 0; q < VI.length; q += 3) for (let k = 0; k < 3; k++) { const x = VI[q + k], y = VI[q + (k + 1) % 3], a = x < y ? x * 1e6 + y : y * 1e6 + x; say.set(a, (say.get(a) || 0) + 1); } for (const [a, c] of say) if (c === 1) { kl[a / 1e6 | 0] = 1; kl[a % 1e6] = 1; } }   // delik ve dış kenar sabit
      for (const k of sade(VP, VN, VI, kl, hedef)) { P.push(VP[k * 3], VP[k * 3 + 1], VP[k * 3 + 2]); N.push(VN[k * 3], VN[k * 3 + 1], VN[k * 3 + 2]); }
      // etek: kenar boyunca birleşme düzlemine iner. Üst kenarı üçgenlemenin kullandığı köşelerden geçer
      const kul = new Set(I), kenar = [[], [], [], []]; for (let k = 0; k < n; k++) [k, k * n + m, m * n + (m - k), (m - k) * n].forEach((q, e) => kul.has(q) && kenar[e].push(q));
      const cevre = kenar.map(e => e.map(k => W(...zu(k / n | 0, k % n), H[k])));
      // arka uç açık: zincir dişlileri kapağın içine girer; geriye yalnız frezeli flanş yüzü kalır
      const yuzey = [], fi = alan(b, 5); if (!t) { const z = zs[m], a = uV(z), w = uE(z) - a, e = Array.from({ length: 57 }, (_, k) => a + w * k / 56), ust = u => f(z, u), alt = u => Math.min(ust(u) - 1, u > uE(z) - 7 || u < uV(z) + 7 ? 0 : Math.max(0, fi(z, u) - 3));
        for (let k = 1; k < e.length; k++) { const [A, B] = [e[k - 1], e[k]].map(u => [W(z, u, ust(u)), W(z, u, alt(u))]); yuzey.push(...(out > 0 ? [A[1], B[1], A[0], A[0], B[1], B[0]] : [A[1], A[0], B[1], A[0], B[0], B[1]]).flat()); }
        // birleşme yüzü: etek altındaki frezeli çerçeve (aşağı bakar)
        const cer = (A, B, dA, dB) => { const q = [A, B, dA, dA, B, dB].map(p => [p[0], J + .05, p[2]]), ny = (q[1][2] - q[0][2]) * (q[2][0] - q[0][0]) - (q[1][0] - q[0][0]) * (q[2][2] - q[0][2]); yuzey.push(...(ny < 0 ? q : [q[0], q[2], q[1], q[3], q[5], q[4]]).flat()); };
        for (let i = 8; i <= m; i += 8) for (const j of [0, m]) { const p = zu(i - 8, j), q = zu(i, j), d = j ? -7.5 : 7.5; cer(W(...p, 0), W(...q, 0), W(p[0], p[1] + d, 0), W(q[0], q[1] + d, 0)); }
        for (let j = 16; j <= m; j += 16) { const p = zu(0, j - 16), q = zu(0, j); cer(W(...p, 0), W(...q, 0), W(p[0] + 8, p[1], 0), W(q[0] + 8, q[1], 0)); } }
      for (const e of [cevre[0], cevre[1], cevre[3]]) for (let k = 1; k < e.length; k++) { const A = e[k - 1], B = e[k], a = [A[0], J, A[2]], c = [B[0], J, B[2]]; let nx = (B[2] - A[2]), nz = -(B[0] - A[0]); const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l; const dis = nx * A[0] + nz * (A[2] - off) > 0 ? 1 : -1; nx *= dis * s; nz *= dis * s;
        const q = dis * s > 0 ? [a, A, c, c, A, B] : [a, c, A, c, B, A]; for (const v of q) { P.push(...v); N.push(nx, 0, nz); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); return { g, cevre, yuzey };
    }
    const dis = yuz(0, 513, .5, 19000), ic = yuz(5, 65, 2, 2200), red = [dis.g, ic.g], bolts = [], pul = [], koyu = [], sac = [];
    if (globalThis.SAY) globalThis.SAY.kabuk = [dis.g.attributes.position.count / 3, ic.g.attributes.position.count / 3];
    { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(dis.yuzey, 3)); g.computeVertexNormals(); pul.push(g); }
    // alt halka: iç ve dış etek arasını kapatan conta yüzü ve dışarı taşan siyah lastik hat
    const cizgi = dis.cevre.flat().map(p => [p[0], p[2]]), hat = cizgi.filter((p, i) => { const q = cizgi[(i + 1) % cizgi.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > .6; }).filter((p, i, l) => i % 3 === 0 || Math.abs(p[1]) > 225);
    const yer = (g, o, d) => G.yon(g, o, d);
    // dökümden yükselen bos: tepesi frezeli, ortası diş çekilmiş delik ya da cıvata
    for (const [z, u, h1, r, c, uz] of boslar(b)) { const p = W(z, u, 0), n = 12, h = uz || h1; if (uz) red.push(G.at(G.lathe([[r + 1.6, h1 - 17], [r + .5, h1 - 2], [r, h - 16]], n), p[0], J, p[2]));
      red.push(G.at(G.lathe(c ? [[r + .9, h - 17], [r, h - 1], [r - .8, h], [0, h]] : [[r + .9, h - 17], [r, h - 1], [r - .8, h], [3.1, h], [3.1, h - 7], [0, h - 7]], n), p[0], J, p[2]));
      if (c) { pul.push(G.at(G.cyl([0, h - .1, 0], [0, h + .7, 0], r - .5, r - .5, 16), p[0], J, p[2])); bolts.push(G.bolt([p[0], J + h + .7, p[2]], [0, 1, 0], 5.6, { h: 5 })); }
      else koyu.push(G.at(new THREE.CircleGeometry(3.05, 10).rotateX(-Math.PI / 2), p[0], J + h - 6.8, p[2])); }
    // enjektör kovanları: silindir merkezinde, boydan boya açık
    for (const c of C) { const p = W(c, S.INJ.u, 0); red.push(G.at(G.lathe([[15, -3], [20, -3], [20.6, 26], [20, 35], [18.8, 36], [16, 36], [15, 35]], 26, true), p[0], J, p[2])); }
    // yüksek basınç pompası kulesi: V'ye yatık, iki kulaklı flanş (0012, 0021, 0027)
    { const Y = kuleYer(b, J), H = KULE.boy, ka = [Math.cos(KULE.bur), Math.sin(KULE.bur)], L0 = KULE.kulak, D = (a, c, t) => Y(a * ka[0] - c * ka[1], a * ka[1] + c * ka[0], t);   // a: kulak yönü, c: ona dik
      // kesit: iki kulak yayı, arada hafif içbükey boyun, ortada delik çevresi (0021)
      const kont = (R, r, L) => { const q = [], bo = Math.max(r, R * .62); for (const k of [1, -1]) { const pt = (a, y) => q.push([k * a, k * y]); for (let i = 0; i < 8; i++) { const w = (-.5 + i / 7) * Math.PI; pt(L + Math.cos(w) * r, Math.sin(w) * r); } pt(R * .88 + (L - R * .88) * .42, r + (bo - r) * .55); for (let i = 0; i < 8; i++) { const w = (.22 + i / 7 * .56) * Math.PI; pt(Math.cos(w) * R, Math.sin(w) * R); } pt(-(R * .88 + (L - R * .88) * .42), r + (bo - r) * .55); } return q; };
      const kati = (kat, alt, ust) => { const P = [], m = kat[0].length, q3 = (...v) => P.push(...v.flat()); for (let k = 1; k < kat.length; k++) for (let i = 0; i < m; i++) { const j = (i + 1) % m, [A, B, c, d] = [kat[k - 1][i], kat[k - 1][j], kat[k][i], kat[k][j]]; q3(A, B, c); q3(B, d, c); }
        for (const [K0, ters] of [[alt && kat[0], 1], [ust && kat[kat.length - 1], 0]]) if (K0) for (let i = 1; i < m - 1; i++) ters ? q3(K0[0], K0[i + 1], K0[i]) : q3(K0[0], K0[i], K0[i + 1]);
        let vol = 0; const o = [0, 1, 2].map(i => kat.flat().reduce((t, v) => t + v[i], 0) / kat.flat().length); for (let i = 0; i < P.length; i += 9) { const v = k => [P[i + k] - o[0], P[i + k + 1] - o[1], P[i + k + 2] - o[2]], [x, y, z] = [v(0), v(3), v(6)]; vol += x[0] * (y[1] * z[2] - y[2] * z[1]) + x[1] * (y[2] * z[0] - y[0] * z[2]) + x[2] * (y[0] * z[1] - y[1] * z[0]); }
        if (vol < 0) for (let i = 0; i < P.length; i += 9) for (let k = 0; k < 3; k++) { const x = P[i + 3 + k]; P[i + 3 + k] = P[i + 6 + k]; P[i + 6 + k] = x; }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); return g; };
      const cem = (r, t) => kont(1, 1, 1).map(([a, c], i, l) => { const [x, y] = kont(25, 12, L0)[i], g = Math.hypot(x, y); return D(x / g * r, y / g * r, t); }), kk = (R, r, L, t) => kont(R, r, L).map(([a, c]) => D(a, c, t)), r0 = KULE.r;
      red.push(kati([cem(r0, 16), kk(35, 16, 20, 16), kk(30, 12, 24, 34), kk(25.5, 8.5, 31, 56), kk(24.5, 8.5, 34, 66), kk(25, 12, L0, 72.5), kk(25.4, 12.4, L0, 74), kk(25.4, 12.4, L0, H - 1.2), kk(24.4, 11.4, L0, H), cem(r0 + 1.2, H), cem(r0, H - 1.6), cem(r0, 16)], false, false));
      // kulakların altından tabana inen perdeler; egzoz yanında iki kıvrık kanat komşu yatak cıvatalarına iner, aralarında girinti kalır (0012, 0021)
      for (const k of [-1, 1]) red.push(kati([-1, 1].map(y => (k > 0 ? [[16, 4], [47, 4], [41, 26], [40, 50], [44, 70], [16, 73]] : [[16, 24], [38, 24], [38, 34], [39.5, 50], [44, 70], [16, 73]]).map(([a, t]) => D(k * a, y * (t < 10 ? 9 : 6.4 - t * .02), t))), true, true));
      for (const [k, yol] of [[-1, [[73, -22, 14, -12, 4], [60, -29, 21, -14, 6], [46, -41, 27, -16, 8], [32, -56, 30, -18, 10], [18, -64, 31, -20, 10]]], [1, [[73, 13, 31, 8, 12], [60, 14, 33, 8, 12], [46, 19, 34, 9, 12], [32, 29, 33, 12, 12], [18, 38, 31, 16, 12]]]]) red.push(kati(yol.map(([t, p, q, p1, q1]) => { const l = Math.hypot(p - p1, q - q1), x = (q - q1) / l * 2.6, y = -(p - p1) / l * 2.6; return [Y(p + x, q + y, t), Y(p - x, q - y, t), Y(p1 - x * 1.6, q1 - y * 1.6, t), Y(p1 + x * 1.6, q1 + y * 1.6, t)]; }), true, true));
      // yan ağızlı bos (0012/13 tapası)
      { const f = (ro, r) => Array.from({ length: 14 }, (_, i) => { const w = i / 14 * TAU; return D(Math.cos(w) * r, ro, H - 13 + Math.sin(w) * r); }); red.push(kati([f(16, 9), f(33, 7.4), f(35, 6.6)], false, true)); koyu.push(kati([f(35.1, 3.2), f(35.3, 3.2)], false, true)); }
      // flanş yüzündeki delikler ve hafifletme cepleri
      const ust = q => { const P = []; for (let i = 1; i < q.length - 1; i++) P.push(...D(...q[0], H + .15), ...D(...q[i], H + .15), ...D(...q[i + 1], H + .15)); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); const N = g.attributes.normal; if (N.getY(0) < 0) { const A = g.attributes.position.array; for (let i = 0; i < A.length; i += 9) for (let k = 0; k < 3; k++) { const x = A[i + 3 + k]; A[i + 3 + k] = A[i + 6 + k]; A[i + 6 + k] = x; } g.computeVertexNormals(); } return g; };
      for (const k of [-1, 1]) koyu.push(ust(Array.from({ length: 12 }, (_, i) => [k * L0 + Math.cos(i / 12 * TAU) * 3.4, Math.sin(i / 12 * TAU) * 3.4])), ust([[k * 25.5, 2.5 * k], [k * 30, 3 * k], [k * 27, 10 * k]]), ust(Array.from({ length: 8 }, (_, i) => [k * 28 + Math.cos(i / 8 * TAU) * 1.9, -k * 5.5 + Math.sin(i / 8 * TAU) * 1.9])));
      // şapkanın üç ayak bosu: kuleyle aynı eğimde
      for (const [p, q] of KULE.ayak) { const f = (r, t) => Array.from({ length: 14 }, (_, i) => { const w = i / 14 * TAU; return Y(p + Math.cos(w) * r, q + Math.sin(w) * r, t); }), T = KULE.ayakT; red.push(kati([f(12.5, T - 48), f(9.2, T - 14), f(8.6, T - .8), f(7.8, T), f(3.2, T), f(3.2, T - 7)], false, true)); koyu.push(kati([f(3.1, T - 6.9), f(3.1, T - 6.8)], false, true)); } }
    // eksantrik algılayıcı flanşları: egzoz sırtının iki ucunda, üçgen kulaklı
    for (const [z, k] of [[-205, 1], [207, -1]]) { const p = W(z, 73, 17), d = [X(.76), .6, -k * .25], sek = new THREE.Shape(); const pts = [[0, 0, 16.5], [k * 21, -6, 8]]; const hull = []; for (let i = 0; i < 48; i++) { const t = i / 48 * TAU; let e = null, eb = -1e9; for (const [x, y, r] of pts) { const v = x * Math.cos(t) + y * Math.sin(t) + r; if (v > eb) { eb = v; e = [x + r * Math.cos(t), y + r * Math.sin(t)]; } } hull.push(e); } sek.setFromPoints(hull.map(q => new THREE.Vector2(...q)));
      const g = G.extrude(sek, -16, 9, { holes: [{ x: 0, y: 0, r: 10.5 }], bevel: 1, seg: 12 }); red.push(G.yasla(g, p, d, [0, 1, 0]));
      koyu.push(G.yasla(new THREE.CircleGeometry(10.4, 20).translate(0, 0, 1), p, d, [0, 1, 0]), G.yasla(new THREE.CircleGeometry(2.6, 10).translate(k * 21, -6, 9.15), p, d, [0, 1, 0])); }
    // emme tarafı arka yuva ve üstündeki siyah kapakçık (0012/8, FOTO)
    { const p = W(219, -58, 0); red.push(G.at(G.lathe([[20, 20], [17.5, 50], [17, 56], [16, 57], [0, 57]], 28), p[0], J, p[2]));
      sac.push(G.at(G.lathe([[13.5, 57], [13.5, 61], [12, 62.5], [0, 62.5]], 24), p[0], J, p[2])); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + .5, x = p[0] + Math.cos(a) * 13, z = p[2] + Math.sin(a) * 13; sac.push(G.at(G.lathe([[5.4, 57], [5.4, 60.4], [4.6, 61.2], [0, 61.2]], 14), x, J, z)); } bolts.push(G.bolt([p[0] + Math.cos(.5) * 13, J + 61.2, p[2] + Math.sin(.5) * 13], [0, 1, 0], 4.4, { flange: false, hex: false }), G.bolt([p[0] - Math.cos(.5) * 13, J + 61.2, p[2] - Math.sin(.5) * 13], [0, 1, 0], 4.4, { flange: false, hex: false })); sac.push(G.at(G.rbox(4, 2.4, 17, 1, 1), p[0], J + 63, p[2]), G.at(G.rbox(17, 2.4, 4, 1, 1), p[0], J + 63, p[2])); }
    // emme sırtındaki frezeli göbekler
    for (const [z, u, h] of [[-150, -57, 47], [134, -57, 46]]) { const p = W(z, u, 0); red.push(G.at(G.lathe([[15, h - 14], [12.5, h - 2], [11.6, h], [5, h], [5, h - 4], [0, h - 4]], 24), p[0], J, p[2])); }
    // VVT solenoid yuvaları: arka flanşın önünde, 45° arkaya yatık iki ağız (solenoidlerin kendisi sonraki adımda)
    for (const [z, u, h] of [[216, -16, 44], [214, 16, 38]]) { const p = W(z, u, h), d = [0, .74, .67]; red.push(yer(G.lathe([[10, -14], [15, -14], [14, 16], [13.2, 17], [10.5, 17], [10, 16]], 28, true), p, d)); koyu.push(yer(new THREE.CircleGeometry(10.2, 20).rotateX(-Math.PI / 2), [p[0], p[1] + 7 * d[1], p[2] + 7 * d[2]], d)); }
    // arka flanşın dört kulağı: cıvata mile paralel, zincir kapağına girer
    for (const [u, h] of [[-88, 60], [45, 77], [100, 51], [113, 14]]) { const p = W(250, u, h), z1 = p[2] + .2; red.push(G.cyl([p[0], p[1], z1 - 24], [p[0], p[1], z1], 8.2, 8.6, 18)); pul.push(G.cyl([p[0], p[1], z1 - 24.7], [p[0], p[1], z1 - 24], 7, 7, 16)); bolts.push(G.bolt([p[0], p[1], z1 - 24.7], [0, 0, -1], 6, { h: 5 })); }
    { const l = []; for (let i = 0; i <= 26; i++) { const u = 12 - Math.cos(i / 26 * Math.PI) * 110; l.push(W(247, u, Math.max(6, yF(u)) - 1.5)); } red.push(G.kab(l, 2.6, 4, [0, 1, 0], 34));
      red.push(G.extrude([[90, -4], [122, -4], [123, 6], [90, 8]].map(([u, h]) => [X(u), J + h]), ZW(222), ZW(249.9))); }   // flanşın kafadan taşan dış ayağı
    // ön yüz: emme tamburunun D biçimli kapağı, egzoz tarafında kademeli burun
    { const z0 = ZW(-256), D = (R, uc, h0) => { const q = []; for (let i = 0; i <= 26; i++) { const t = i / 26 * Math.PI; q.push([X(uc + Math.cos(t) * R), J + h0 + Math.sin(t) * R]); } return q; };
      red.push(G.extrude(D(40, -52, 3), z0 - 3.2, z0 + 1, { bevel: .9 }), G.kab(D(30, -52, 6).map(([x, y]) => [x, y, z0 - 3]), 1.5, 2.6, [0, 0, -1], 26));
      for (const [u, h] of [[-52, 24], [-52, 12]]) red.push(G.kab([[X(u - 24), J + h, z0 - 3], [X(u + 24), J + h, z0 - 3]], 1.4, 2.4, [0, 0, -1])); }
    // conta çizgisi
    const cg = []; for (let i = 0; i < hat.length; i++) { const p = hat[i], q = hat[(i + 1) % hat.length]; const L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (L < .3 || (p[1] > 249 && q[1] > 249)) continue; const ex = (q[1] - p[1]) / L, ez = -(q[0] - p[0]) / L, k = ex * p[0] + ez * (p[1] - off) > 0 ? .7 : -.7, A = [p[0] + ex * k, p[1] + ez * k], B = [q[0] + ex * k, q[1] + ez * k], don = k > 0 ? [0, 1, 2] : [0, 2, 1];
      for (const T of [[[A[0], J - 1, A[1]], [A[0], J + 1, A[1]], [B[0], J - 1, B[1]]], [[B[0], J - 1, B[1]], [A[0], J + 1, A[1]], [B[0], J + 1, B[1]]], [[A[0], J + 1, A[1]], [p[0], J + 1.2, p[1]], [B[0], J + 1, B[1]]], [[B[0], J + 1, B[1]], [p[0], J + 1.2, p[1]], [q[0], J + 1.2, q[1]]]]) for (const v of don) cg.push(...T[v]); }
    const cgg = new THREE.BufferGeometry(); cgg.setAttribute('position', new THREE.Float32BufferAttribute(cg, 3)); cgg.computeVertexNormals();
    return { red: G.boxUV(G.merge(red)), bolts: G.merge(bolts), pul: G.merge(pul), koyu: G.merge([...koyu, ...sac]), conta: cgg };
  };
}
