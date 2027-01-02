// Motorun tek doğruluk kaynağı. Birim: mm, derece, bar, K. guven: 'resmi' | 'foto' | 'tahmin'
// Koordinat: Z = krank ekseni (+Z arka/volan, -Z ön), +Y yukarı, +X aracın sağı.
export const S = {
  BORE: 88, STROKE: 82, R: 41, CR: 9.5, NCYL: 8, REDLINE: 8000, IDLE: 900,          // resmi
  ROD: 143, PITCH: 104, BANK_OFFSET: 11,                                              // tahmin
  MAIN_D: 60, MAIN_W: 24, PIN_D: 50, PIN_W: 44, WEB_W: 18, ROD_W: 21, CW_R: 78,       // tahmin
  WRIST_D: 22, PISTON_CH: 30, PISTON_SKIRT: 20,                                       // tahmin
  DECK: 215, LINER_BOTTOM: 95, BLOCK_Z0: -250, BLOCK_Z1: 250,                         // tahmin
  HEAD_TOP: 345, HEAD_HALF: 92, COVER_TOP: 395,                                       // tahmin
  // Banka-yerel eksenler: u = dışa (egzoz) pozitif, v = silindir ekseni boyunca krank merkezinden uzaklık, z = dünya z
  VALVE: {
    I: { d: 34.5, u: -18.5, v: 225, dz: 18.5, tilt: -12, len: 105, stem: 6, lift: 10.0 },
    E: { d: 29.0, u: 20.5, v: 225, dz: 16.0, tilt: 13, len: 103, stem: 6, lift: 9.0 },
  },
  CAM: { I: { u: -62, v: 348 }, E: { u: 66, v: 345 }, baseR: 15, rollerR: 9, ratio: 1.6 },
  INJ: { u: -1, tilt: 0 }, PLUG: { u: 10, tilt: 14 },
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
  // 8 ileri Magna 8DCL900 F1 DCT: 315/30 ZR20 lastik, 162 kW hibrit destek ve >340 km/s resmi; oranlar, son dişli ve dirençler tahmin
  GEARBOX: {
    GEARS: [3.35, 2.34, 1.73, 1.33, 1.07, 0.885, 0.765, 0.700],
    FINAL: 4.33, TIRE_R: 0.354, MASS: 1670, CDA: 0.68, CRR: 0.013, DRIVE_EFF: 0.90, HYBRID_KW: 162,
  },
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
