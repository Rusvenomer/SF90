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
  // flanşlı altıgen başlı cıvata, 28 üçgen
  const civ = (d, h, r = 5, b = 6) => tor([[r * 1.5, h], [r, h + 1.8], [r * .96, h + b]], d, 6, { alt: false });

  // ================= kablo kanalı (0039/1) =================
  function kanal(b) {
    const out = K.out(b), off = b ? S.BANK_OFFSET : -S.BANK_OFFSET, P = (z, u, h) => [out * u, J + h, z + off], pl = [], ci = [];
    const boy = (kes, z, o) => kati(kes.map((q, i) => [i, q]), { d: (u, h, i) => P(z[i](u), u, h), ...o }), egik = (zv, ze) => u => zv + (ze - zv) * (u + 40) / 68;
    // orta oluk: üstü düz, egzoz yanına kırık; kırık çizgi arkaya doğru egzoza kayar, alt kenarda dudak
    const orta = (f, e, a = 0) => [[-33.8, 103], [-33.8, 106], [-31.8, 106.6], [-30.6, 121 - a], [-28.6, 123 - a], [f, 123 - a], [e - 1.4, 116 - a], [e, 106.6], [e + 2, 106], [e + 2, 103]];
    pl.push(boy([orta(-17, 25), orta(-15, 25.5), orta(16, 30), orta(17, 30)], [egik(-90, -62), egik(-76, -48), egik(80, 40), egik(94, 56)], { alt: false, ust: false }));
    // uç kapakları: orta oluğa geçen, 2-3 mm dışarıda duran kabuk; önde ve arkada
    const kap = (e = 0) => [[-41 + e, 102], [-41 + e, 106.5], [-39 + e, 107], [-37.4 + e, 124 - e], [-35 + e, 126.4 - e], [22 - e, 126.4 - e], [25.4 - e, 123.4 - e], [27.4 - e, 107], [29.4 - e, 106.5], [29.4 - e, 102]];
    pl.push(boy([kap(1.2), kap(), kap()], [egik(-146, -147), egik(-144.6, -145.6), egik(-76, -48)]));
    pl.push(boy([kap(), kap(), kap(1.2)], [egik(85, 41), egik(131.6, 151), egik(133, 152.4)]));
    // kapakların yarım damla kubbesi: önde öne, arkada arkaya açılır; kolun içinden geçen demete yer verir
    for (const [z0, z1, u0, u1] of [[-80, -145, -4, -6], [98, 148, -7, -4]]) { const n = 7, W = [[0, 9, .8], [.1, 17, 7], [.38, 24, 11.4], [1, 27, 13]]; pl.push(boy(W.map(([t, w, y]) => Array.from({ length: n + 1 }, (_, i) => { const a = Math.PI * i / n, c = Math.cos(a); return [u0 + (u1 - u0) * t + Math.sign(c) * Math.pow(Math.abs(c), .8) * w, 125.4 + Math.pow(Math.sin(a), .8) * y]; })), W.map(([t]) => () => z0 + (z1 - z0) * t), { alt: false })); }
    // kapakların oluk tarafındaki kilit pencereleri
    for (const [z, u] of [[-63, -4], [98, 10]]) pl.push(kati([[126, kutu(z, u, 7, 5)], [128.4, kutu(z, u, 6.4, 4.4)]], { d: (z, u, h) => P(z, u, h), alt: false }));
    // ön burun: kanaldan öne uzanıp rayın V yanından aşağı dönen köşeli dirsek; ağzı açık, içinden demet iner (0039, sağ kanalda tam görünür)
    { const kose = [[0, 0], [0, 2], [1, 3], [3, 3], [4, 2], [4, 0]], q = [
        [[-146, -37, 103], [-146, -37, 119], [-146, -34, 122.4], [-146, 11, 122.4], [-146, 14, 119], [-146, 14, 103]],
        [[-162, -39, 101], [-162, -39, 117], [-163, -36, 121.4], [-160, -1, 121.4], [-159, 2, 118], [-159, 2, 102]],
        [[-168, -42, 96], [-170, -42, 114], [-174, -39, 119.6], [-200, -9, 119], [-203, -6, 114], [-196, -8, 100]],
        [[-170, -44, 90], [-173, -45, 106], [-180, -42, 114], [-210, -14, 113], [-213, -12, 106], [-204, -12, 90]],
        [[-172, -46, 68], [-174, -49, 68], [-200, -49, 68], [-213, -34, 68], [-213, -15, 68], [-203, -13, 68]]];
      const N = q.length - 1, m = [0, 1, 2].map(k => q[N].reduce((t, p) => t + p[k] / 6, 0)), don = f => q[N].map(p => p.map((x, k) => k === 2 ? x : m[k] + (x - m[k]) * f));
      q.push(don(1.06).map(p => [p[0], p[1], 64]), don(.84).map(p => [p[0], p[1], 64]), don(.8).map(p => [p[0], p[1], 76]));
      pl.push(kati(q.map((_, i) => [i, kose]), { d: (a, c, i) => P(...q[i][kose.findIndex(p => p[0] === a && p[1] === c)]), alt: false })); }
    // arka çıkış: kubbenin ağzından gövde koluna
    pl.push(tor([[13.4, -6], [15, 8], [11.4, 13]], eks(P(152, 6, 116), [out * .45, -.1, .9]), 8, { alt: false }));
    // kenar dilleri (kapakları oluğa kilitleyen tırnaklar) ve kanalı tutan iki sac ayak + cıvatalar (0039/3, 4, 5)
    const dil = (z, u, h, w, k) => pl.push(kati([[h - 11, [[z - w, u], [z + w, u], [z + w, u + k * 2.8], [z - w, u + k * 2.8]]], [h + 1, [[z - w, u], [z + w, u], [z + w, u + k * 3.4], [z - w, u + k * 3.4]]]], { d: (z, u, h) => P(z, u, h), alt: false }));
    for (const [z, w] of [[-112, 11], [112, 10]]) dil(z, -38.4, 119, w, -1); for (const [z, w] of [[-126, 9], [-72, 11], [128, 11]]) dil(z, 26, 119, w, 1); for (const z of [-20]) dil(z, -31.4, 117, 7, -1);
    { const y = b ? 1 : -1, A = [[y * 34, 24, 104.6], [y * 34, 36, 104.6], [y * 37, 62, 60], [y * 50, 69, 36], [y * 52, 84.5, 35.6]], n = [[0, 1], [.5, .87], [.92, .4], [.4, .92], [0, 1]], w = [6, 6, 6, 6.5, 6.5], D = (z, u) => eks(P(z, u, 0), [0, 1, 0]);   // egzoz ayağı: iki bobinin arasından kapak cıvatasına iner
      ci.push(kati(A.map((_, i) => [i, [[-1, 0], [1, 0], [1, 1.8], [-1, 1.8]]]), { d: (a, c, i) => P(A[i][0] + a * w[i], A[i][1] + n[i][0] * c, A[i][2] + n[i][1] * c) }), civ(D(y * 52, 77), 37.4, 4.2, 5));
      // V yanındaki saplama ayak: kapağın boş bosundan kanalın dudağındaki kulağa (sol arkada boss şapka ayağının altında kaldığı için yok)
      for (const z of b ? [-129] : [-129, 79]) { const d = D(z, -44); ci.push(tor([[6, 40.6], [5.6, 50], [3.6, 50], [3.6, 102]], d, 5, { alt: false, ust: false }), tor([[5, 105], [4.8, 109]], d, 6, { alt: false })); pl.push(kati([[101.6, kutu(z, -45, 7.5, 7)], [105, kutu(z, -45, 7.5, 7)]], { d: (z, u, h) => P(z, u, h) })); } }
    return { pl: G.merge(pl), ci: G.merge(ci) };
  }

  // ================= motor tesisatı: her parçaya inen kısa kollar ve fişler (0039/1) =================
  const AL = 32;                                                                      // ön algılayıcının oturduğu kapak yüzü (h)
  function demet(b) {
    const out = K.out(b), off = b ? S.BANK_OFFSET : -S.BANK_OFFSET, s = b ? 1 : -1, P = (z, u, h) => [out * u, J + h, z + off], ka = [], fi = [], sk = (z, u, h) => V(...P(z, u, h));
    // iki parçalı fiş: soketin içine giren gövde, dışta kaburgalı omuz, kilit dili, kablo boğazı
    const fis = (d, a, c, boy, dil = true) => { const q = dil ? kutu(0, 0, a + 1.7, c + 1.7, Math.min(a, c) * .5, 1) : kutu(0, 0, a + 1.2, c + 1.2); fi.push(kati([[.4, q], [boy * .7, q], [boy, icer(q, 2.6)]], { d, alt: false })); if (dil) fi.push(kati([[-3, kutu(0, c + 2.8, a * .45, 1.5)], [boy * .55, kutu(0, c + 3.4, a * .45, 1.7)]], { d, alt: false })); };
    C.forEach(c => {
      // ateşleme bobini: fiş soketin üstünden iner, kalın kol egzoz yanına kavis yapıp kanala döner
      const z = c + 40 * s; fis(eks(P(z, 30, 63), [0, 1, 0], [out, 0, 0]), 8.4, 5.6, 17);
      const z1 = Math.max(-134, Math.min(138, z + 30)), k = z1 > z ? 1 : -1, w = Math.min(30, Math.abs(z1 - z));
      ka.push(kablo([sk(z, 30, 77), sk(z, 45, 86), sk(z + k * 5, 66, 86), sk(z + k * 17, 75, 85), sk(z + k * (9 + w * .7), 63, 93), sk(z1, 40, 104), sk(z1, 20, 109)], t => t < .1 ? 7.6 - t * 18 : 5.8, 9, 5, .75));
      // enjektör: soketin yönünde (u 0,77 / h 0,64) fiş, ince kol
      const e = [out * .77, .64, 0], o = [out * 33.5, J + 59, c + off]; fis(eks(o, e), 6.9, 5.4, 13, false);
      ka.push(kablo([sk(c, 41, 65), sk(c, 48, 72), sk(c - 2 * s, 53, 86), sk(c - 5 * s, 44, 99), sk(Math.max(-138, Math.min(144, c - 6 * s)), 22, 107)], 2.8, 4, 3));
    });
    // yüksek basınç pompasının solenoidi (soket yeri kapak-ustu.js pompa): fiş vadi yanında, kablo şapkanın önünden kanala
    { const Yk = kuleYer(b), on = b ? -1 : 1, A = Yk(on * 36, -40.5, KULE.boy + 18 + 18), B = Yk(on * 36.9, -47.9, KULE.boy + 39), n = B.map((x, i) => x - A[i]), d = eks(Yk(on * 36.5, -42, KULE.boy + 18 + 18.5), n), z0 = KULE.z(b) - 36, W = (z, u, h) => V(out * u, J + h, z), o = d(0, 0, 10); fis(d, 7.6, 5.4, 15);
      ka.push(kablo([V(...o), W(o[2] - 9, o[0] * out - 1, o[1] - J), W(z0 - 32, -136, 104), W(z0 - 46, -112, 103), W(z0 - 48, -78, 105), W(z0 - 42, -50, 111), W(z0 - 36, -30, 113)], 3, 9, 3)); }
    // iki VVT solenoidi (yerleri kapak-ustu.js vvt): fişler arkaya ve yukarı bakar, kablo kanalın arka ağzına döner
    { const ZW = z => 190 + off + (z - 190) * (249.4 - 190 - off) / 60, l = Math.hypot(.85, .53), n = [0, .85 / l, .53 / l]; for (const [z, u, h, k] of [[216, -16, 44, -1], [214, 16, 38, 1]]) { const o = [out * u, J + h + n[1] * 72, ZW(z) + n[2] * 72], d = eks(o, n, [0, n[2], -n[1]]); fis(d, 8.5, 5.1, 14);
        const e = d(0, 0, 12), q = d(0, 0, 24), W = (x, y, z) => V(x, y, z); ka.push(kablo([V(...e), V(...q), W(out * (u * .8 + 4), J + 130, e[2] - 12), W(out * (u * .3 + 6), J + 128, 205 + off + k * 4), W(out * (6 + k * 5), J + 117, 160 + off)], 3, 5, 3)); } }
    // ray basınç algılayıcısı: fişi kanalın ön yüzünden çıkar (soket arkaya bakar)
    { const f = UC.basinc(b), o = [out * f.u, J + f.h, f.z + 22.5]; fi.push(kati([[.4, kutu(0, 0, 8.6, 6.6, 2, 1)], [15, kutu(0, 0, 8.6, 6.6, 2, 1)]], { d: eks(o, [0, 0, 1], [0, 1, 0]), alt: false, ust: false })); }
    // ön kol: burnun üstündeki lastik bilezikten çıkar, kapağın ön cıvatasının yanından inip eksantrik algılayıcısına gider (0039, sol)
    if (b) { const o = P(-176, -14, 119), n = [out * -.1, .8, -.6]; fi.push(tor([[8.6, -2], [8, 2], [5, 6]], eks(o, n), 7, { alt: false }));
      // ucu kapağın önündeki eksantrik konum algılayıcısında: fotoğrafta arkada görünen siyah gövdeli, tek cıvatalı parça (buradaki yeri 0039'daki fişten, gövdesi kestirim)
      const d = eks(P(-200, 50, 0), [0, 1, 0]); fi.push(kati([[AL, kutu(0, 0, 9, 9, 5, 1)], [AL + 9, kutu(0, 0, 9, 9, 5, 1)]], { d, alt: false }), kati([[AL, kutu(0, 13, 6, 9, 4, 1)], [AL + 4, kutu(0, 13, 6, 9, 4, 1)]], { d, alt: false }), kati([[AL + 9, kutu(0, 0, 6.6, 6, 2, 1)], [AL + 24, kutu(0, 0, 6, 5.4, 2, 1)]], { d, alt: false }));
      ka.push(kablo([sk(-177, -14, 122), sk(-184, -13, 128), sk(-197, -3, 124), sk(-205, 16, 108), sk(-206, 36, 90), sk(-202, 48, 78), sk(-200, 50, AL + 21)], 3.6, 8, 4)); }
    // sağ burnun ağzından inen ince kol: kapağın önünden aşıp krank algılayıcısına iner (0039); fişin yeri kayışın dışına alındı, çizimde 40 mm daha içeride
    if (!b) { const D = don(0), w = (x, y, z) => V(x, y, z).applyMatrix4(D), o = w(150, 98, -256); ka.push(kablo([sk(-194, -31, 84), sk(-198, -32, 66), sk(-220, -36, 62), sk(-246, -40, 58), w(292, 268, -270), w(277, 214, -262), w(248, 166, -261), w(206, 128, -262), w(174, 110, -268), w(158, 102, -280), w(150, 99, -277)], 3.4, 12, 4));
      const d = eks([o.x, o.y, o.z], [0, 0, -1], w(0, 1, 0).toArray()); fi.push(kati([[-2, daire(0, 0, 9, 8)], [6, daire(0, 0, 9, 8)]], { d, alt: false }), kati([[6, kutu(0, 0, 6.4, 7.6, 2, 1)], [23, kutu(0, 0, 6, 7, 2, 1)]], { d, alt: false })); }
    return { ka: G.merge(ka), fi: G.merge(fi) };
  }

  // ================= gövde kolları: kanaldan arabanın gövdesine çıkan kalın demet (0039), burada kısa kesildi =================
  function kol(b) {
    const out = K.out(b), off = b ? S.BANK_OFFSET : -S.BANK_OFFSET, D = don(b), ka = [], fi = [], W = (z, u, h) => { const v = V(out * u, J + h, z + off).applyMatrix4(D.clone().invert()); return [v.x, v.y, v.z]; }, x = b ? -1 : 1;
    // kanalın arka ağzından çıkar, havalandırma ile VVT soketlerinin üstünden egzoz yanına geçer; ucundaki soket zincir kapağının düz üstüne (h 90) yatar. Arabada buradan gövdeye uzar.
    const yol = b ? [W(150, 6, 116), W(170, 12, 117), W(192, 28, 113), W(213, 42, 107.5), W(226, 46, 105.3), W(237, 46, 105)] : [W(150, 6, 116), W(170, 8, 118), W(192, 25, 114), W(213, 41, 107.5), W(226, 46, 105.3), W(237, 46, 105)];
    ka.push(kablo(yol, 9.6, 8, 6));
    const e = yol[yol.length - 1], ust = W(237, 46, 205).map((q, i) => q - e[i]), d = eks(e, [0, 0, 1], ust), q = kutu(0, 0, 25, 14);   // uçtaki büyük soket (0039, iki kolun ucunda)
    fi.push(tor([[12.4, -22], [13.4, 4]], d, 7, { alt: false, ust: false }), kati([[2, icer(q, 3)], [6, q], [44, icer(q, -1.6)], [44, icer(q, 2)], [37, icer(q, 2)]], { d }), kati([[8, kutu(0, 15.5, 16, 2.4)], [40, kutu(0, 17, 16, 2.4)]], { d }));
    // V'yi arkadan geçen bağ kolu: iki kanalı birleştirir; ortada eşanjörün üstünden, yağ filtresinin önünden geçer; plenumların arkasından dolanır (0039'daki yükseklik)
    if (!b) ka.push(kablo([W(196, -10, 118), W(214, -34, 112), W(222, -72, 92), W(222, -108, 62), [146, 294, 214], [112, 268, 212], [86, 256, 205], [72, 256, 184], [56, 265, 162], [34, 270, 153], [0, 271, 151], [-36, 269, 152], [-58, 265, 155], [-73, 254, 166], [-82, 245, 196], [-86, 246, 220], [-98, 256, 233], [-118, 276, 235], [-140, 300, 229]], 6.2, 30, 4));
    else ka.push(kablo([[-140, 300, 229], W(206, -110, 62), W(200, -72, 92), W(192, -34, 112), W(176, -4, 116)], 6.2, 6, 4));
    const D2 = l => { const g = G.merge(l); g.applyMatrix4(D); return g; };
    return { ka: D2(ka), fi: D2(fi) };
  }

  // ================= sekonder hava valfi, dirseği, contaları, cıvataları (0025/1, 2, 3, 4, 5, 6) =================
  const VT = b => b ? [-247, 326, -299] : [112, 310, -300], VH = 46;                  // dirseğin üst flanşının ortası (dünya); boğazın yüksekliği
  function valf(b) {
    const x = b ? -1 : 1, T = VT(b), al = [], pl = [], ce = [], co = [], I = b ? 1 : -1, d = eks(T, [0, 1, 0], [0, 0, 1]);
    // baklava flanş: iki delik x ekseninde 52 mm aralıklı
    const bak = (R, r, L = 26, n = 4, m = 3) => { const q = []; for (const k of [1, -1]) { for (let i = 0; i < n; i++) { const w = (-.36 + .72 * i / (n - 1)) * Math.PI; q.push([k * (L + Math.cos(w) * r), k * Math.sin(w) * r]); } for (let i = 0; i < m; i++) { const w = (.34 + .32 * i / (m - 1)) * Math.PI; q.push([k * Math.cos(w) * R, k * Math.sin(w) * R]); } } return q; };
    const F = bak(17.5, 8.6); al.push(kati([[-9, F], [0, F]], { d, ust: false })); co.push(kati([[0, icer(F, -.8)], [1.1, icer(F, -.8)]], { d, alt: false, ust: false }));
    // dirsek borusu: iki kafada ayrı döküm (0025/1 sağ, 0025/2 sol)
    const yol = b ? [[-247, 319, -299], [-241, 300, -301], [-239, 262, -300], [-244, 224, -297], [-243, 202, -289], [-228, 193.5, -268]] : [[112, 303, -300], [112, 284, -302], [131, 244, -301], [170, 213, -298], [206, 197, -290], [228, 193.5, -268]];
    al.push(kablo(yol, t => t < .08 ? 13 - t * 20 : t > .78 ? 11.4 + (t - .78) * 12 : 11.4, 8, 7));
    // alt flanş: kafanın ön yüzündeki pabuca iki cıvata; delik hattı çizimde 30° eğik
    const ad = eks([x * 227.5, 193.5, -258], [0, 0, -1], [x * .52, -.86, 0]), aF = bak(18, 9, 25.8); al.push(kati([[0, aF], [9.6, aF]], { d: ad, alt: false })); co.push(kati([[-1.2, icer(aF, -.8)], [0, icer(aF, -.8)]], { d: ad, alt: false, ust: false })); al.push(kati([[-14, icer(aF, -1.6)], [-1.2, icer(aF, -1.2)]], { d: ad, alt: false }));
    for (const k of [1, -1]) { ce.push(civ((a, c, t) => ad(k * 25.8 + a, c, t), 10, 4.6, 7)); }
    // dökümün yan ağı, iki kör göbeği ve kelepçe kulağı
    { const ag = b ? [[-237, 308], [-225, 296], [-222, 268], [-227, 238], [-233, 214], [-246, 212], [-240, 262], [-243, 300]] : [[110, 294], [150, 290], [166, 277], [205, 218], [198, 200], [168, 213], [131, 244], [112, 280]]; al.push(kati([[-305, ag], [-294, ag]], { d: (x, y, z) => [x, y, z] })); }
    for (const p of b ? [[-243, 229, -300], [-241, 209, -295]] : [[166, 230, -302], [188, 213, -299]]) al.push(tor([[5.8, 4], [5.8, 13.4], [3.6, 15.4]], eks(p, [.66, .05, -.75]), 6, { alt: false }));
    { const [o, n, kl] = b ? [[-259, 288, -304], [-.3, .12, -.95], [1, .2]] : [[153, 281, -306], [.2, -.1, -.97], [-1, -.3]], up = [kl[0], kl[1], 0], ed = eks(o, n, up), q = [...Array.from({ length: 6 }, (_, i) => { const w = (1 + i / 5) * Math.PI; return [Math.cos(w) * 9, Math.sin(w) * 9]; }), [10, 16], [-10, 16]]; al.push(kati([[-5, q], [5, q]], { d: ed })); al.push(tor([[5.8, 4.6], [3.8, 6.4], [3.6, 2]], ed, 6, { alt: false })); }
    // valf gövdesi: baklava taban, kase, iki geniş bilezik, kubbeli tepe
    const g = (h, r) => [r, h + 1.1], N = 12, ac = { alt: false, ust: false }; pl.push(kati([[1.1, F], [7, F]], { d, alt: false }), tor([g(5, 12.5), g(10, 16.5), g(20, 19.5)], d, N, ac), tor([g(20, 19.5), g(23.4, 25.6), g(30, 26), g(32, 20.6), g(45, 20.6), g(45, 23), g(56, 23)], d, N, ac),
      tor([g(56, 26), g(57.4, 29), g(60.6, 29), g(62.8, 23.8), g(68, 17.6), g(69.6, 11)], d, N, { alt: false }));
    for (const k of [1, -1]) { const e = (a, c, t) => d(k * 26 + a, c, t); pl.push(tor([[7, 6], [7, 16.5]], e, 6, { alt: false })); ce.push(tor([[4.6, 16.6], [4.4, 21.6]], e, 6, { alt: false })); }
    pl.push(tor([[11.6, 17], [10.6, 36]], eks([T[0], T[1] + VH, T[2]], [I, 0, 0]), 9, ac));
    const D2 = l => { const g = G.merge(l); g.applyMatrix4(don(b)); return g; };
    return { al: D2(al), pl: D2(pl), ce: D2(ce), co: D2(co) };
  }

  // ================= sekonder hava hortumu (0025/7, 8, 10, 11, 12): sol banka grubunda =================
  function hortum() {
    const la = [], ce = [], pl = [], A = VT(0), B = VT(1), ya = A[1] + VH, yb = B[1] + VH, D = don(1);
    const te = [-82, 388, -304], uA = A[0] - 26, uB = B[0] + 26;
    la.push(kablo([[uA, ya, A[2]], [uA - 22, ya + 1, A[2]], [uA - 48, ya + 14, A[2] - 1], [uA - 80, 385, -303], [te[0] + 8, te[1], te[2]], [te[0] - 26, 387, -303], [-140, 383, -301], [uB + 26, yb + 2, B[2]], [uB, yb, B[2]]], t => (t < .1 || t > .9) ? 12.6 : 12, 10, 7));
    const yol = [[-84, 389, -306], [-106, 389, -318], [-140, 384, -334], [-176, 372, -345], [-216, 363, -350], [-268, 361, -348], [-304, 366, -326], [-316, 373, -290], [-316, 386, -215], [-316, 399, -140], [-315, 402, -75], [-315, 410, -25], [-315, 430, 60], [-315, 433, 105], [-315, 425, 160], [-315, 420, 196]];
    la.push(kablo(yol, 13, 18, 7));
    // boğumlu bağlantı bilezikleri, tel kelepçeler, arka uçtaki geçme rekor
    const e = new THREE.CatmullRomCurve3(yol.map(p => V(...p)), false, 'catmullrom', .5), yer = t => { const p = e.getPointAt(t), n = e.getTangentAt(t); return eks([p.x, p.y, p.z], [n.x, n.y, n.z], [0, 1, 0]); };
    la.push(tor([[13, -11], [15.6, -8], [13.4, -5], [15.6, -2], [13, 1]], yer(.075), 8, { alt: false, ust: false }));
    pl.push(tor([[14.6, -22], [14.6, 21]], yer(.655), 8, { alt: false, ust: false }), tor([[14.8, -14], [14.8, -7], [16.6, -6], [16.6, 8], [12, 8], [11.6, -3]], yer(1), 8, { alt: false }));
    for (const [o, n] of [[[uA - 5, ya, A[2]], [1, 0, 0]], [[uB + 5, yb, B[2]], [1, 0, 0]]]) ce.push(tor([[13.6, -4], [13.6, 4]], eks(o, n), 9, { alt: false, ust: false }));
    // akış algılayıcısı: yassı flanş üstünde siyah gövde ve soketi (0025/12)
    { const d = yer(.655), q = [[-9, 13], [9, 13], [9, 19], [-9, 19]]; pl.push(kati([[-19, q], [15, q]], { d }), kati([[19, kutu(0, 0, 8, 12, 3, 1)], [30, kutu(0, 0, 8, 12, 3, 1)]], { d: (a, c, t) => d(a, t, c), alt: false }), kati([[4, kutu(0, 29, 7, 5.6, 1.4, 1)], [30, kutu(0, 36, 7.4, 6, 1.4, 1)]], { d })); ce.push(civ((a, c, t) => d(a, t, c - 14.5), 19, 3.8, 5)); }
    // P kelepçe ve kapağın V yanındaki bosuna inen sac ayak (0025/8, 11; boy ve yer kestirim)
    { const d = yer(.86), o = d(0, 0, 0), Pw = (z, u, h) => { const v = V(-u, J + h, z + S.BANK_OFFSET).applyMatrix4(don(1).invert()); return [v.x, v.y, v.z]; }, zl = o[2] - S.BANK_OFFSET; la.push(tor([[15, -6.5], [15, 6.5]], d, 9, { alt: false, ust: false }));
      const u0 = -(o[0] + o[1]) * Math.SQRT1_2, h0 = (o[1] - o[0]) * Math.SQRT1_2 - J, A = [[zl, u0 + 1, h0 - 15], [zl, -86, h0 - 24], [106, -86, 44], [106, -87, 27.4], [106, -99, 25.6]], n = [[1, 0], [1, 0], [1, 0], [.7, .7], [0, 1]];
      ce.push(kati(A.map((_, i) => [i, [[-6, 0], [6, 0], [6, 1.8], [-6, 1.8]]]), { d: (a, c, i) => Pw(A[i][0] + a, A[i][1] + n[i][0] * c, A[i][2] + n[i][1] * c) }), civ((a, c, t) => Pw(106 + a, -92 + c, t), 27.6, 4.4, 6)); }
    const D2 = l => { const g = G.merge(l); g.applyMatrix4(D); return g; };
    return { la: D2(la), ce: D2(ce), pl: D2(pl) };
  }
  return b => { const k = kanal(b), d = demet(b), g = kol(b), v = valf(b), h = b ? hortum() : null; return {
    kanal: [mesh(k.pl, H.plastic), mesh(k.ci, H.celik)], demet: [mesh(d.ka, H.rubber), mesh(d.fi, H.black)], kol: [mesh(g.ka, H.rubber), mesh(g.fi, H.black)],
    valf: [mesh(v.al, H.alu), mesh(v.pl, H.black), mesh(v.ce, H.celik), mesh(v.co, H.aluDark)], hortum: h && [mesh(h.la, H.rubber), mesh(h.pl, H.black), mesh(h.ce, H.celik)] }; };
}
