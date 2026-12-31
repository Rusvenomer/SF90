// Motorun tek doğruluk kaynağı. Birim: mm, derece, bar, K. guven: 'resmi' | 'cizim' | 'foto' | 'tahmin'
// Yalnız SF90 Stradale (F154 FA). 488/F8 (86,5 x 83) ve XX (FB) değerleri buraya girmez. Her ölçünün kaynağı ve payı: OLCU.
// Koordinat: Z = krank ekseni (+Z arka/volan, -Z ön), +Y yukarı, +X aracın sağı.
export const S = {
  BORE: 88, STROKE: 82, R: 41, CR: 9.5, NCYL: 8, REDLINE: 8000, IDLE: 900,          // resmi
  PITCH: 104,                                                                          // çizim 0004 + 0007 (bkz. OLCU)
  ROD: 143, BANK_OFFSET: 11,                                                          // tahmin
  MAIN_D: 60, MAIN_W: 24, PIN_D: 50, PIN_W: 44, WEB_W: 18, ROD_W: 21, CW_R: 78,       // tahmin
  WRIST_D: 22, PISTON_CH: 30, PISTON_SKIRT: 20,                                       // tahmin
  DECK: 215, LINER_BOTTOM: 95, BLOCK_Z0: -250, BLOCK_Z1: 250,                         // tahmin
  JOINT: 345,                                                                          // kafa-kapak birleşme düzlemi = eksantrik eksenleri (0012: yataklar ikiye bölünür); yüksekliği tahmin
  STUD_U: 47.5,                                                                       // çizim 0004: kafa saplamaları, silindir araları ve uçlar
  WELL_R: 21.5,                                                                       // çizim 0012: silindir başına tek merkez kuyu, dış yarıçap
  // Supap açı ve boyları tahmin; eksantrik eksenleri 0012'den, supaplar onlara uyduruldu.
  // Banka-yerel eksenler: u = dışa (egzoz) pozitif, v = silindir ekseni boyunca krank merkezinden uzaklık, z = dünya z
  VALVE: {
    I: { d: 34.5, u: -18.5, v: 225, dz: 18.5, tilt: -9, len: 101, stem: 6, lift: 10.0 },
    E: { d: 29.0, u: 20.5, v: 225, dz: 16.0, tilt: 7, len: 100.5, stem: 6, lift: 9.0 },
  },
  CAM: { I: { u: -57, v: 345 }, E: { u: 51, v: 345 }, baseR: 15, rollerR: 9, ratio: 1.6 },
  INJ: { u: -1, tilt: 0 }, PLUG: { u: 12, v: 228.5, tilt: 42 },
  PORT_I: { u: -82, v: 262, r: 22 }, PORT_E: { u: 82, v: 255, r: 19 },
  CHAIN_Z0: 250, CHAIN_Z1: 300, FLY_Z0: 305, FLY_Z1: 325, MGU_Z0: 330, MGU_Z1: 410, GEAR_Z0: 410,
  TURBO: { x: 345, y: 40, zComp: 85, zTurb: 185, wheelC: 33, wheelT: 30 },
  // Supap zamanlaması (derece, ateşleme ÜÖN'ünden itibaren 0..720) - tahmin
  VT: { EVO: 130, EVC: 375, IVO: 345, IVC: 590, exp: 1.7 },
  FIRE_ORDER: [1, 5, 3, 7, 4, 8, 2, 6],
  // Tork eğrisi: 6000 d/d 800 Nm ve 7500 d/d 780 cv resmi, ara noktalar tahmin
  TORQUE: [[900,180],[1500,330],[2000,480],[2500,610],[3000,700],[4000,765],[5000,790],[6000,800],[7000,763],[7500,730.4],[8000,665]],
  BOOST: [[900,0.02],[1500,0.18],[2000,0.45],[2500,0.8],[3000,1.05],[4000,1.25],[6000,1.35],[8000,1.3]],      // tahmin, bar (göreli)
  MGUK: { kW: 150, Nm: 266, kg: 10.7 }, SYSTEM_CV: 1000,
};
S.DISP = Math.PI / 4 * S.BORE ** 2 * S.STROKE * 8 / 1000;            // cc -> 3989.9
S.VD = S.DISP / 8; S.VC = S.VD / (S.CR - 1);
// throw 0..3 önden arkaya; sağ banka (1-4) x>0, sol banka (5-8) x<0. throw 1&4 aynı fazda, 2&3 180° ters (düz krank).
export const CYL = Array.from({ length: 8 }, (_, i) => {
  const n = i + 1, bank = i < 4 ? 0 : 1, th = i % 4, zThrow = (th - 1.5) * S.PITCH;
  return { n, i, bank, th, zThrow, z: zThrow + (bank ? 1 : -1) * S.BANK_OFFSET, fire: S.FIRE_ORDER.indexOf(n) * 90 };
});
export const THROW_PHASE = [0, 180, 180, 0];
export const lerpTable = (t, x) => {
  if (x <= t[0][0]) return t[0][1];
  for (let i = 1; i < t.length; i++) if (x <= t[i][0]) { const [a, b] = [t[i - 1], t[i]]; return b[1] - (b[1] - a[1]) * (b[0] - x) / (b[0] - a[0]); }
  return t[t.length - 1][1];
};
// Ölçü sicili: [ad, değer, güven, kaynak ve pay]. Birebir sekmesi bunu listeler. Yeni ölçü eklerken kaynağını buraya yaz.
export const OLCU = [
  ['Silindir çapı x strok', '88 x 82 mm', 'resmi', 'Ferrari; hacim 3990 cc bununla tutar'],
  ['Silindir aralığı', '104 mm', 'cizim', '0004: gömlek yuvası yarıçapının 2,286 katı; 0007: krank stroku 82 alınınca 92-105. Payı ±2'],
  ['Gömlek dış çapı / yakası', '91 / 102 mm', 'cizim', '0004: gömlek ağzı ile gövdesinin oranından. Payı ±1,5'],
  ['Kafa saplamaları', '±47,5 mm', 'cizim', '0004: güverte düzlemi doğrultularak okundu. Payı ±1,5'],
  ['Güverte su yarıkları', '34 x 13 / 34 x 9 mm', 'cizim', '0004: V tarafında 67, egzozda 60 mm dışta. Payı ±2'],
  ['Eksantrik ekseni, egzoz', '51 mm dışta', 'cizim', '0012: egzoz yatak yuvası. Payı ±4'],
  ['Eksantrik ekseni, emme', '57 mm içte', 'tahmin', '0012: yuva görünmüyor, kapak kenarından çıkarıldı'],
  ['Eksantrik yatakları', 'silindir merkezlerinde + arkada 1', 'cizim', '0012'],
  ['Kapak sırtları, birleşme düzleminden', '34 / 43 mm', 'cizim', '0012: egzoz / emme sırtı, kapağa oturtulan kameradan. Payı ±5'],
  ['Pompa kulesi', "V'ye 21° yatık, tepesi emme eksantriğinden 91,5 mm, delik çapı 35,6", 'cizim', '0012, 0021, 0023, 0027 birlikte oturtuldu. Payı ±2° / ±8 / ±1'],
  ['Yüksek basınç pompası', 'gövde çapı 47, tepe çapı 56, kulak delikleri 75 mm aralıklı', 'cizim', '0023: kulak aralığına oranla. Payı ±3; ağızların yönü ±15°'],
  ['Pompa şapkası', 'üç ayak, kulenin iki yanında 69 ile 84 mm', 'cizim', 'Ayak yerleri 0012 ve 0021 (±4), biçim 0023 (±6)'],
  ['Kapağın arka flanşı', '224 mm geniş, 90 mm yüksek', 'cizim', '0012: yarım daire dış hat. Payı ±10'],
  ['Bobin ayakları', '70 mm aralık; silindirden 2 ve 52 mm yana', 'cizim', '0030: sol bankada takılı duran bobinler, silindir aralığına göre; 0021 ile aynı çıktı. Payı ±5'],
  ['Bobin gövdesi', '43 x 61 x 28 mm', 'cizim', '0021 ve 0030. Payı ±4; kapaktan yüksekliği kestirim'],
  ['Yakıt rayı', 'çap 23, boy 373 mm, 6 ayak', 'cizim', '0022: silindir aralığına oranla. Payı ±2 / ±8'],
  ['Rayın birleşme düzleminden yüksekliği', '90 mm; ayak bosları 68 mm', 'cizim', '0021, 0022 ve 0030 yalnız bu yükseklikte birbirini tutuyor. Payı ±8'],
  ['Kablo kanalı', 'boy 360, genişlik 58-69, yan duvar 23 mm; kapaktan 103-126 mm yukarıda', 'cizim', '0039: sol kapağın cıvatalarına oturtulan kamera (çizimde ±8 px). Yan yeri ±7, yüksekliği ±12'],
  ['Kablo kolu', 'bobin kolu 11,6, enjektör kolu 5,6, gövde kolu 19 mm çap', 'cizim', '0039: bobin ve gövde kolu ölçüldü (±2); enjektör kolu kanalın altında, kestirim'],
  ['Sekonder hava valfi', 'bilezik çapı 58, boy 71 mm, delik aralığı 52 mm', 'cizim', '0025: iki kapaktan birlikte çözülen kamera. Payı ±4'],
  ['Sekonder hava dirseği', 'üst flanş kafadaki flanşın solda 133, sağda 117 mm üstünde', 'cizim', '0025: patlatma kaymaları (kafa boyunca 154 ve 149 mm) geri alındı. Payı ±6'],
  ['Sekonder hava hortumu', 'dış çap 26 mm', 'cizim', '0025. Payı ±2; motor üstündeki yüksekliği ±10'],
  ['Biyel boyu', '143 mm', 'tahmin', 'Forumda 137 geçiyor; 0008 ikisini ayıracak kadar kesin ölçülemedi'],
  ['Krank ekseni - güverte', '215 mm', 'tahmin', 'Biyel boyuna bağlı; 137 mm biyel ile 209 olurdu'],
  ['Kafa yüksekliği', '130 mm', 'tahmin', 'Çizimde ölçülemedi'],
  ['Buji eğimi', '42° egzoz yanına', 'tahmin', '0021: buji egzoz yanından girer. Buji ekseni ile bobin cıvataları arası çizimde 34° ölçüldü (payı ±3); kafa içi buna göre henüz düzeltilmedi'],
];
