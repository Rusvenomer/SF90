import { KULE, kuleYer } from './kapak.js';
// Kapağın üstündeki kablo kanalı, motor tesisatı, gövde kolları (0039) ve sekonder hava valfleri, dirsekleri, hortumu (0025).
// Yer: iki çizime ayrı kamera oturtuldu, sol kapağın cıvataları ve bosları üzerinden (0039 payı ±8 px = ±7 mm, 0025 payı ±8 px = ±6 mm); betikler arac/kablo.
// Kanal eksenleri: z = banka ortasından (+ arka), u = + egzoz, h = birleşme düzleminden yukarı. Sol kanalın z ve u'su, sağ kanalın h'si doğrudan okunur; iki kanal birbirinin aynasıdır.
// Valf, dirsek ve hortum dünya ekseninde çizilir (x sağ, y yukarı, z arka), sonra banka eksenine döndürülür.
// Renk: iki çizimde de renk yok, fotoğrafta bu parçalar görünmüyor: kanal ve soket siyah plastik, dirsek döküm alüminyum kestirimdir.
const J = 345, TAU = Math.PI * 2, C = [-156, -52, 52, 156];

export function tesisat({ THREE, S, K, G, M, mesh, UC, Y: { kati, icer, daire, kutu } }) {
  const H = M.h, V = (...a) => new THREE.Vector3(...a), don = b => new THREE.Matrix4().makeRotationZ(-K.bankRot(b));
  // o noktasında n yönüne bakan yerel eksen: (a, c) kesit, t boyuna
  const eks = (o, n, up = [0, 0, 1]) => { const N = V(...n).normalize(), y = V(...up).addScaledVector(N, -V(...up).dot(N)).normalize(), x = y.clone().cross(N); return (a, c, t) => [0, 1, 2].map(i => o[i] + x.getComponent(i) * a + y.getComponent(i) * c + N.getComponent(i) * t); };
  const tor = (pr, d, n = 12, o) => kati(pr.map(([r, h]) => [h, daire(0, 0, r, n)]), { d, ...o });
  const kablo = (pts, r, seg, rad = 5, ten = .5) => G.pipe(pts, r, 0, { seg, rad, tension: ten });
  // flanşlı altıgen başlı cıvata, 32-40 üçgen
  const civ = (d, h, r = 5, b = 6) => { const a = q => daire(0, 0, q, 6); return G.merge([tor([[r * 1.45, h], [r * 1.45, h + 1.3], [r * .9, h + 1.7]], d, 8, { alt: false, ust: false }), kati([[h + 1.2, a(r)], [h + b - .6, a(r)], [h + b, a(r * .84)]], { d, alt: false })]); };

  // ================= kablo kanalı (0039/1) =================
  function kanal(b) {
    const out = K.out(b), off = b ? S.BANK_OFFSET : -S.BANK_OFFSET, P = (z, u, h) => [out * u, J + h, z + off], pl = [], ci = [];
    const boy = (kes, z, o) => kati(kes.map((q, i) => [i, q]), { d: (u, h, i) => P(z[i](u), u, h), ...o }), egik = (zv, ze) => u => zv + (ze - zv) * (u + 40) / 68;
    // orta oluk: üstü düz, egzoz yanına kırık; kırık çizgi arkaya doğru egzoza kayar, alt kenarda dudak
    const orta = (f, e, a = 0) => [[-33.8, 103], [-33.8, 106], [-31.8, 106.6], [-30.6, 121 - a], [-28.6, 123 - a], [f, 123 - a], [e - 1.4, 116 - a], [e, 106.6], [e + 2, 106], [e + 2, 103]];
    pl.push(boy([orta(-17, 25), orta(-15, 25.5), orta(16, 30), orta(17, 30)], [egik(-90, -62), egik(-76, -48), egik(80, 40), egik(94, 56)], { alt: false, ust: false }));
    // uç kapakları: orta oluğa geçen, 2-3 mm dışarıda duran kabuk; önde ve arkada
    const kap = (e = 0) => [[-41 + e, 102], [-41 + e, 106.5], [-39 + e, 107], [-37.4 + e, 124 - e], [-35 + e, 126.4 - e], [22 - e, 126.4 - e], [25.4 - e, 123.4 - e], [27.4 - e, 107], [29.4 - e, 106.5], [29.4 - e, 102]];
    pl.push(boy([kap(1.2), kap(), kap(), kap(1.2)], [egik(-146, -147), egik(-144.6, -145.6), egik(-77.4, -49.4), egik(-76, -48)]));
    pl.push(boy([kap(1.2), kap(), kap(), kap(1.2)], [egik(85, 41), egik(86.4, 42.4), egik(131.6, 151), egik(133, 152.4)]));
    // kapakların yarım damla kubbesi: önde öne, arkada arkaya açılır; kolun içinden geçen demete yer verir
    for (const [z0, z1, u0, u1] of [[-76, -145, -5, -9], [104, 146, -8, -3]]) { const n = 7, W = [[0, 1, .4], [.18, 9, 4], [.45, 16, 8], [.75, 20, 10.4], [1, 21, 11]]; pl.push(boy(W.map(([t, w, y]) => Array.from({ length: n + 1 }, (_, i) => { const a = Math.PI * i / n; return [u0 + (u1 - u0) * t + Math.cos(a) * w, 125.6 + Math.sin(a) * y]; })), W.map(([t]) => () => z0 + (z1 - z0) * t), { alt: false })); }
    // ön burun: kanaldan çıkıp V'ye ve aşağı dönen dirsek; ağzı lastik bilezikli
    { const q = [[[-146, -38, 103], [-146, -38, 118], [-146, -34, 122], [-146, 11, 122], [-146, 15, 118], [-146, 15, 103]],
        [[-164, -39, 101], [-164, -39, 115], [-165, -35, 120], [-160, 0, 121], [-160, 3, 117], [-160, 3, 103]],
        [[-166, -42, 97], [-166, -42, 111], [-168, -39, 118], [-199, -8, 119], [-203, -5, 114], [-203, -4, 100]],
        [[-168, -45, 92], [-168, -47, 105], [-171, -45, 114], [-208, -20, 115], [-213, -18, 109], [-213, -15, 95]],
        [[-170, -48, 86], [-170, -54, 96], [-173, -54, 104], [-206, -40, 106], [-211, -38, 100], [-211, -30, 84]],
        [[-171, -52, 78], [-171, -61, 84], [-174, -62, 89], [-203, -56, 90], [-207, -54, 86], [-207, -44, 74]]];
      const kose = [[0, 0], [0, 2], [1, 3], [3, 3], [4, 2], [4, 0]]; pl.push(kati(q.map((_, i) => [i, kose]), { d: (a, c, i) => P(...q[i][kose.findIndex(p => p[0] === a && p[1] === c)]) }));
      const o = P(-189, -53, 82), y = [out * -.62, -.78, 0]; pl.push(tor([[14.6, -3], [16.2, 1], [16.2, 4], [12.4, 9]], eks(o, y), 10, { alt: false })); }
    // arka çıkış: kubbenin ağzından gövde koluna
    pl.push(tor([[13.4, -8], [13.4, 6], [15, 6.4], [15, 10], [11.4, 14]], eks(P(152, 6, 116), [out * .45, -.1, .9]), 10, { alt: false }));
    // kenar dilleri (kapakları oluğa kilitleyen tırnaklar) ve kanalı tutan iki sac ayak + cıvatalar (0039/3, 4, 5)
    const dil = (z, u, h, w, k) => pl.push(kati([[h - 11, [[z - w, u], [z + w, u], [z + w, u + k * 2.6], [z - w, u + k * 2.6]]], [h, [[z - w, u], [z + w, u], [z + w, u + k * 3.4], [z - w, u + k * 3.4]]], [h + 1.6, [[z - w + 1, u], [z + w - 1, u], [z + w - 1, u + k * 1], [z - w + 1, u + k * 1]]]], { d: (z, u, h) => P(z, u, h), alt: false }));
    for (const [z, w] of [[-128, 9], [-94, 9], [98, 9], [122, 7]]) dil(z, -38.4, 119, w, -1); for (const [z, w] of [[-126, 9], [-72, 11], [66, 9], [128, 11]]) dil(z, 26, 119, w, 1); for (const z of [-34, 24]) dil(z, -31.4, 117, 7, -1);
    { const y = b ? 1 : -1, A = [[y * 34, 24, 104.6], [y * 34, 36, 104.6], [y * 37, 62, 60], [y * 50, 69, 36], [y * 52, 84.5, 35.6]], n = [[0, 1], [.5, .87], [.92, .4], [.4, .92], [0, 1]], w = [6, 6, 6, 6.5, 6.5], D = (z, u) => eks(P(z, u, 0), [0, 1, 0]);   // egzoz ayağı: iki bobinin arasından kapak cıvatasına iner
      ci.push(kati(A.map((_, i) => [i, [[-1, 0], [1, 0], [1, 1.8], [-1, 1.8]]]), { d: (a, c, i) => P(A[i][0] + a * w[i], A[i][1] + n[i][0] * c, A[i][2] + n[i][1] * c) }), civ(D(y * 52, 77), 37.4, 4.2, 5));
      // V yanındaki saplama ayak: kapağın boş bosundan kanalın dudağındaki kulağa (sol arkada boss şapka ayağının altında kaldığı için yok)
      for (const z of b ? [-129] : [-129, 79]) { const d = D(z, -44); ci.push(tor([[6, 40.6], [6, 50], [3.6, 51], [3.6, 102]], d, 6, { alt: false, ust: false }), civ(d, 105, 4.2, 5)); pl.push(kati([[101.6, kutu(z, -45, 7.5, 7, 3, 1)], [105, kutu(z, -45, 7.5, 7, 3, 1)]], { d: (z, u, h) => P(z, u, h) })); } }
    return { pl: G.merge(pl), ci: G.merge(ci) };
  }

  // ================= motor tesisatı: her parçaya inen kısa kollar ve fişler (0039/1) =================
  function demet(b) {
    const out = K.out(b), off = b ? S.BANK_OFFSET : -S.BANK_OFFSET, s = b ? 1 : -1, P = (z, u, h) => [out * u, J + h, z + off], ka = [], fi = [], sk = (z, u, h) => V(...P(z, u, h));
    // iki parçalı fiş: soketin içine giren gövde, dışta kaburgalı omuz, kilit dili, kablo boğazı
    const fis = (d, a, c, gir, boy, dilY = 1) => { const q = kutu(0, 0, a, c, Math.min(a, c) * .35, 1), g = icer(q, -1.7); fi.push(kati([[-gir, q], [.6, q], [.6, g], [boy * .62, g], [boy * .7, q], [boy, icer(q, 1.6)]], { d })); fi.push(kati([[-gir * .5, kutu(0, dilY * (c + 2.6), a * .45, 1.3)], [boy * .55, kutu(0, dilY * (c + 3), a * .45, 1.5)]], { d })); };
    C.forEach(c => {
      // ateşleme bobini: fiş soketin üstünden iner, kalın kol egzoz yanına kavis yapıp kanala döner
      const z = c + 40 * s; fis(eks(P(z, 30, 63), [0, 1, 0], [out, 0, 0]), 8.4, 5.6, 6, 17);
      const z1 = Math.max(-134, Math.min(140, z + 30)), k = z1 > z ? 1 : -1, y = z1 === z + 30 ? 0 : 1;
      ka.push(kablo([sk(z, 32, 76), sk(z + k * 1, 40, 84), sk(z + k * 5, 56, 86), sk(z + k * 15, 69, 83), sk(z + k * (y ? 26 : 25), 68, 88), sk(z1 + (y ? -k * 2 : 6), 46, 101), sk(z1, 22, 108)], 4.6, 11, 6));
      fi.push(tor([[6.4, 0], [6.4, 7], [5.2, 8]], eks(P(z + k * 1, 38, 82.5), [out * .8, .55, 0]), 7, { alt: false }));
      // enjektör: soketin yönünde (u 0,77 / h 0,64) fiş, ince kol
      const e = [out * .77, .64, 0], o = [out * 33.5, J + 59, c + off]; fis(eks(o, e), 6.9, 5.4, 7, 13);
      ka.push(kablo([sk(c, 41, 65), sk(c, 48, 72), sk(c - 2 * s, 53, 86), sk(c - 5 * s, 44, 99), sk(Math.max(-138, Math.min(144, c - 6 * s)), 22, 107)], 2.7, 7, 5));
    });
    // yüksek basınç pompasının solenoidi (soket yeri kapak-ustu.js pompa): fiş vadi yanında, kablo şapkanın önünden kanala
    { const Yk = kuleYer(b), on = b ? -1 : 1, A = Yk(on * 36, -40.5, KULE.boy + 18 + 18), B = Yk(on * 36.9, -47.9, KULE.boy + 39), n = B.map((x, i) => x - A[i]), d = eks(Yk(on * 36.5, -42, KULE.boy + 18 + 18.5), n), z0 = KULE.z(b) - 36, W = (z, u, h) => V(out * u, J + h, z), o = d(0, 0, 10); fis(d, 7.6, 5.4, 9, 15);
      ka.push(kablo([V(...o), W(o[2] - 9, o[0] * out - 1, o[1] - J), W(z0 - 32, -136, 104), W(z0 - 46, -112, 103), W(z0 - 48, -78, 105), W(z0 - 42, -50, 111), W(z0 - 36, -30, 113)], 2.9, 13, 5)); }
    // iki VVT solenoidi (yerleri kapak-ustu.js vvt): fişler arkaya ve yukarı bakar, kablo kanalın arka ağzına döner
    { const ZW = z => 190 + off + (z - 190) * (249.4 - 190 - off) / 60, l = Math.hypot(.74, .67), n = [0, .74 / l, .67 / l]; for (const [z, u, h, k] of [[216, -16, 44, -1], [214, 16, 38, 1]]) { const o = [out * u, J + h + n[1] * 72, ZW(z) + n[2] * 72], d = eks(o, n, [0, n[2], -n[1]]); fis(d, 8.5, 5.1, 8, 14);
        const e = d(0, 0, 12), q = d(0, 0, 24), W = (x, y, z) => V(x, y, z); ka.push(kablo([V(...e), V(...q), W(out * (u * .8 + 4), J + 130, e[2] - 12), W(out * (u * .3 + 6), J + 128, 205 + off + k * 4), W(out * (6 + k * 5), J + 117, 160 + off)], 2.9, 9, 5)); } }
    // ray basınç algılayıcısı: fişi kanalın ön yüzünden çıkar (soket arkaya bakar)
    { const f = UC.basinc(b), o = [out * f.u, J + f.h, f.z + 22.5]; fi.push(kati([[-6, kutu(0, 0, 6.9, 4.9, 1.4, 1)], [.6, kutu(0, 0, 6.9, 4.9, 1.4, 1)], [.6, kutu(0, 0, 8.6, 6.6, 2, 1)], [15, kutu(0, 0, 8.6, 6.6, 2, 1)]], { d: eks(o, [0, 0, 1], [0, 1, 0]), ust: false })); }
    // ön kol: burnun üstündeki lastik bilezikten çıkar, kapağın ön cıvatasının yanından inip eksantrik algılayıcısına gider (0039, sol)
    { const o = P(-176, -14, 119), n = [out * -.1, .8, -.6]; fi.push(tor([[8.4, -2], [8.4, 1.6], [5.4, 3], [5.4, 7]], eks(o, n), 9, { alt: false }));
      const uc = b ? [-196, 52, 40] : [-196, 52, 40]; ka.push(kablo([sk(-177, -14, 122), sk(-184, -13, 128), sk(-196, -4, 124), sk(-203, 14, 104), sk(-203, 34, 78), sk(-199, 48, 62), sk(uc[0], uc[1], uc[2] + 14)], 3.6, 12, 6)); }
    return { ka: G.merge(ka), fi: G.merge(fi) };
  }

  // ================= gövde kolları: kanaldan arabanın gövdesine çıkan kalın demet (0039), burada kısa kesildi =================
  function kol(b) {
    const out = K.out(b), off = b ? S.BANK_OFFSET : -S.BANK_OFFSET, D = don(b), ka = [], fi = [], W = (z, u, h) => { const v = V(out * u, J + h, z + off).applyMatrix4(D.clone().invert()); return [v.x, v.y, v.z]; }, x = b ? -1 : 1;
    // sol: kanalın arka ağzından egzoz yanına dolanır, sonra yükselir; sağ: V yanından yükselir
    const yol = b ? [W(150, 6, 116), W(170, 12, 116), W(196, 34, 108), W(214, 56, 104), W(229, 60, 118), W(236, 48, 142), W(240, 34, 172), W(248, 24, 206), W(262, 18, 236)] : [W(150, 6, 116), W(172, 5, 118), W(196, -10, 118), W(212, -28, 122), W(224, -38, 138), W(234, -42, 166), W(246, -42, 200), W(262, -42, 232)];
    ka.push(kablo(yol, 9.6, 18, 8));
    const e = yol[yol.length - 1], g = yol[yol.length - 2], n = e.map((q, i) => q - g[i]), d = eks(e, n), q = kutu(0, 0, 25, 14, 4, 1);   // uçtaki büyük soket (0039, iki kolun ucunda)
    fi.push(tor([[12, -26], [12, -12], [13.4, -10], [13.4, 4]], d, 9), kati([[2, icer(q, 3)], [5, q], [34, q], [35, icer(q, -2.4)], [44, icer(q, -2.4)], [44, icer(q, 1.6)], [38, icer(q, 1.6)]], { d }), kati([[8, kutu(0, 15.5, 16, 2.4)], [40, kutu(0, 17, 16, 2.4)]], { d }));
    // V'yi arkadan geçen bağ kolu: iki kanalı birleştirir; ortada yağ filtresinin altından geçer (çizimde 60 mm daha yukarıda)
    if (!b) ka.push(kablo([W(196, -10, 118), W(214, -34, 112), W(222, -72, 92), W(222, -108, 62), [150, 292, 214], [100, 246, 213], [45, 214, 213], [-45, 214, 213], [-100, 246, 213], [-150, 292, 214]], 6.2, 22, 6));
    else ka.push(kablo([[-150, 292, 214], W(204, -108, 62), W(200, -72, 92), W(192, -34, 112), W(176, -4, 116)], 6.2, 9, 6));
    const D2 = l => { const g = G.merge(l); g.applyMatrix4(D); return g; };
    return { ka: D2(ka), fi: D2(fi) };
  }

  // ================= sekonder hava valfi, dirseği, contaları, cıvataları (0025/1, 2, 3, 4, 5, 6) =================
  const VT = b => b ? [-247, 326, -299] : [112, 310, -300], VH = 46;                  // dirseğin üst flanşının ortası (dünya); boğazın yüksekliği
  function valf(b) {
    const x = b ? -1 : 1, T = VT(b), al = [], pl = [], ce = [], co = [], I = b ? 1 : -1, d = eks(T, [0, 1, 0], [0, 0, 1]);
    // baklava flanş: iki delik x ekseninde 52 mm aralıklı
    const bak = (R, r, L = 26, n = 5, m = 4) => { const q = []; for (const k of [1, -1]) { for (let i = 0; i < n; i++) { const w = (-.36 + .72 * i / (n - 1)) * Math.PI; q.push([k * (L + Math.cos(w) * r), k * Math.sin(w) * r]); } for (let i = 0; i < m; i++) { const w = (.34 + .32 * i / (m - 1)) * Math.PI; q.push([k * Math.cos(w) * R, k * Math.sin(w) * R]); } } return q; };
    const F = bak(17.5, 8.6); al.push(kati([[-9, icer(F, .8)], [-8.2, F], [-.8, F], [0, icer(F, .8)]], { d })); co.push(kati([[0, icer(F, -.8)], [1.1, icer(F, -.8)]], { d, alt: false, ust: false }));
    // dirsek borusu: iki kafada ayrı döküm (0025/1 sağ, 0025/2 sol)
    const yol = b ? [[-247, 319, -299], [-241, 300, -301], [-239, 262, -300], [-244, 224, -297], [-243, 202, -289], [-228, 193.5, -268]] : [[112, 303, -300], [112, 284, -302], [131, 244, -301], [170, 213, -298], [206, 197, -290], [228, 193.5, -268]];
    al.push(kablo(yol, t => t < .08 ? 13 - t * 20 : t > .78 ? 11.4 + (t - .78) * 12 : 11.4, 13, 10));
    // alt flanş: kafanın ön yüzündeki pabuca iki cıvata; delik hattı çizimde 30° eğik
    const ad = eks([x * 227.5, 193.5, -258], [0, 0, -1], [x * .52, -.86, 0]), aF = bak(18, 9, 25.8); al.push(kati([[0, aF], [9, aF], [10, icer(aF, 1)]], { d: ad })); co.push(kati([[-1.2, icer(aF, -.8)], [0, icer(aF, -.8)]], { d: ad, alt: false, ust: false })); al.push(kati([[-14, icer(aF, -1.6)], [-1.2, icer(aF, -1.2)]], { d: ad, alt: false }));
    for (const k of [1, -1]) { ce.push(civ((a, c, t) => ad(k * 25.8 + a, c, t), 10, 4.6, 7)); }
    // döküm üstündeki iki kör göbek ve kelepçe kulağı
    for (const [p, n, r, l] of b ? [[[-250, 228, -300], [.75, .1, -.65], 5.6, 15], [[-248, 210, -296], [.75, .1, -.65], 5.6, 15]] : [[[164, 222, -300], [.5, .3, -.8], 5.6, 14], [[186, 208, -297], [.5, .3, -.8], 5.6, 14]]) al.push(tor([[r, 0], [r, l - 1], [r - 1, l]], eks(p, n), 8, { alt: false }));
    { const k = b ? [[-250, 286, -308], [-.35, .2, -.9]] : [[128, 285, -298], [.2, -.1, -.95]], ed = eks(...k), a = daire(0, 0, 8.6, 9), i = daire(0, 0, 3.6, 9); al.push(kati([[-4, i], [-4, a], [4, a], [4, i], [-4, i]].map(([h, q]) => [h, q.map(([m, n]) => [m + (b ? -5 : 13), n])]), { d: ed, alt: false, ust: false })); }
    // valf gövdesi: baklava taban, kase, iki geniş bilezik, kubbeli tepe
    const g = (h, r) => [r, h + 1.1], N = 18; pl.push(kati([[1.1, F], [6, F], [6.8, icer(F, .8)]], { d, alt: false }), tor([g(5, 12.5), g(9, 16), g(20, 19)], d, N, { alt: false, ust: false }), tor([g(20, 19), g(23, 25), g(25.4, 26), g(29, 26), g(31.4, 24.6), g(32, 21)], d, N, { alt: false, ust: false }), tor([g(32, 20.6), g(45, 20.6), g(45, 23), g(56, 23)], d, N, { alt: false, ust: false }),
      tor([g(56, 26.5), g(57.4, 29), g(60.4, 29), g(62, 27.4), g(62.6, 23.4), g(67.6, 18), g(69.4, 13), g(70, 0.01)], d, N, { alt: false, ust: false }));
    for (const k of [1, -1]) { const e = (a, c, t) => d(k * 26 + a, c, t); pl.push(tor([[7, 6], [7, 16.5]], e, 8, { alt: false })); ce.push(civ(e, 16.6, 4, 5)); }
    for (const w of [.9, 2.3, 4.1, 5.4]) { const q = [Math.cos(w), Math.sin(w)]; pl.push(kati([[24, [[-1.1, 17], [1.1, 17], [1.1, 24.4], [-1.1, 24.4]]], [57, [[-1.1, 17], [1.1, 17], [1.1, 24.8], [-1.1, 24.8]]]], { d: (a, c, t) => d(q[0] * c - q[1] * a, q[1] * c + q[0] * a, t), alt: false, ust: false })); }
    pl.push(tor([[11.4, 16], [10.6, 26], [10.6, 38]], eks([T[0], T[1] + VH, T[2]], [I, 0, 0]), 12, { alt: false }));
    const D2 = l => { const g = G.merge(l); g.applyMatrix4(don(b)); return g; };
    return { al: D2(al), pl: D2(pl), ce: D2(ce), co: D2(co) };
  }

  // ================= sekonder hava hortumu (0025/7, 8, 10, 11, 12): sol banka grubunda =================
  function hortum() {
    const la = [], ce = [], pl = [], A = VT(0), B = VT(1), ya = A[1] + VH, yb = B[1] + VH, D = don(1);
    const te = [-82, 388, -304], uA = A[0] - 26, uB = B[0] + 26;
    la.push(kablo([[uA, ya, A[2]], [uA - 22, ya + 1, A[2]], [uA - 48, ya + 14, A[2] - 1], [uA - 80, 385, -303], [te[0] + 8, te[1], te[2]], [te[0] - 26, 387, -303], [-140, 383, -301], [uB + 26, yb + 2, B[2]], [uB, yb, B[2]]], t => (t < .1 || t > .9) ? 12.6 : 12, 24, 10));
    const yol = [[-84, 389, -306], [-106, 389, -318], [-140, 384, -334], [-176, 372, -345], [-216, 363, -350], [-268, 361, -348], [-304, 366, -326], [-316, 373, -290], [-316, 386, -215], [-316, 399, -140], [-315, 402, -75], [-315, 410, -25], [-315, 430, 60], [-315, 433, 105], [-315, 425, 160], [-315, 420, 196]];
    la.push(kablo(yol, 13, 36, 10));
    // boğumlu bağlantı bilezikleri, tel kelepçeler, arka uçtaki geçme rekor
    const e = new THREE.CatmullRomCurve3(yol.map(p => V(...p)), false, 'catmullrom', .5), yer = t => { const p = e.getPointAt(t), n = e.getTangentAt(t); return eks([p.x, p.y, p.z], [n.x, n.y, n.z], [0, 1, 0]); };
    la.push(tor([[13, -13], [15.4, -12], [15.4, -9], [13.6, -7.6], [15.4, -6], [15.4, -3], [13.6, -1.6], [15.4, 0], [15.4, 3], [13, 4]], yer(.075), 12, { alt: false, ust: false }));
    pl.push(tor([[14.4, -22], [15, -21], [15, 20], [14.4, 21]], yer(.655), 12, { alt: false, ust: false }), tor([[13, -16], [15, -15], [15, -10], [14, -9.4], [14, -7], [16.4, -6.4], [16.4, 6], [14.6, 7], [14.6, 9], [11.4, 9], [11.4, -4]], yer(1), 12, { alt: false }));
    for (const [o, n] of [[[uA - 5, ya, A[2]], [1, 0, 0]], [[uB + 5, yb, B[2]], [1, 0, 0]]]) ce.push(tor([[13.2, -4], [14, -4], [14, 4], [13.2, 4]], eks(o, n), 14, { alt: false, ust: false }));
    // akış algılayıcısı: yassı flanş üstünde siyah gövde ve soketi (0025/12)
    { const d = yer(.655), q = [[-9, 13], [9, 13], [9, 19], [-9, 19]]; pl.push(kati([[-19, q], [15, q]], { d }), kati([[19, kutu(0, 0, 8, 12, 3, 1)], [30, kutu(0, 0, 8, 12, 3, 1)]], { d: (a, c, t) => d(a, t, c), alt: false }), kati([[4, kutu(0, 29, 7, 5.6, 1.4, 1)], [30, kutu(0, 36, 7.4, 6, 1.4, 1)]], { d })); ce.push(civ((a, c, t) => d(a, t, c - 14.5), 19, 3.8, 5)); }
    // P kelepçe ve kapağın V yanındaki bosuna inen sac ayak (0025/8, 11; boy ve yer kestirim)
    { const d = yer(.86), o = d(0, 0, 0), Pw = (z, u, h) => { const v = V(-u, J + h, z + S.BANK_OFFSET).applyMatrix4(don(1).invert()); return [v.x, v.y, v.z]; }, zl = o[2] - S.BANK_OFFSET; la.push(tor([[14, -6.5], [15.6, -6.5], [15.6, 6.5], [14, 6.5]], d, 12, { alt: false, ust: false }));
      const u0 = -(o[0] + o[1]) * Math.SQRT1_2, h0 = (o[1] - o[0]) * Math.SQRT1_2 - J, A = [[zl, u0 + 1, h0 - 15], [zl, -86, h0 - 24], [106, -86, 44], [106, -87, 27.4], [106, -99, 25.6]], n = [[1, 0], [1, 0], [1, 0], [.7, .7], [0, 1]];
      ce.push(kati(A.map((_, i) => [i, [[-6, 0], [6, 0], [6, 1.8], [-6, 1.8]]]), { d: (a, c, i) => Pw(A[i][0] + a, A[i][1] + n[i][0] * c, A[i][2] + n[i][1] * c) }), civ((a, c, t) => Pw(106 + a, -92 + c, t), 27.6, 4.4, 6)); }
    const D2 = l => { const g = G.merge(l); g.applyMatrix4(D); return g; };
    return { la: D2(la), ce: D2(ce), pl: D2(pl) };
  }
  return b => { const k = kanal(b), d = demet(b), g = kol(b), v = valf(b), h = b ? hortum() : null; return {
    kanal: [mesh(k.pl, H.plastic), mesh(k.ci, H.celik)], demet: [mesh(d.ka, H.rubber), mesh(d.fi, H.black)], kol: [mesh(g.ka, H.rubber), mesh(g.fi, H.black)],
    valf: [mesh(v.al, H.alu), mesh(v.pl, H.black), mesh(v.ce, H.celik), mesh(v.co, H.aluDark)], hortum: h && [mesh(h.la, H.rubber), mesh(h.pl, H.black), mesh(h.ce, H.celik)] }; };
}
