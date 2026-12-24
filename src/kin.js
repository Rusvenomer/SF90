// Kinematik. theta: krank açısı (derece, +Z etrafında pozitif). theta=0 -> silindir 1 ateşleme ÜÖN.
import { S, CYL } from './spec.js';
const D = Math.PI / 180, mod = (a, m) => ((a % m) + m) % m;
export const K = {
  D, mod,
  // Krank grubunun rotation.z değeri. rotation.z=0 iken throw 1/4 muyluları sağ banka ekseninde OLMAZ; muylular yerel +Y yönünde
  // modellenir (throw 1,4: +Y; throw 2,3: -Y) ve bu fonksiyon onları doğru yere çevirir.
  crankRot: th => (th - 45) * D,
  bankRot: b => (b ? 45 : -45) * D,        // banka grubunun rotation.z değeri; yerel +Y = silindir ekseni (v)
  out: b => (b ? -1 : 1),                    // yerel x = out(b) * u
  psi: (c, th) => mod(th - c.fire, 720),     // 0=ateşleme ÜÖN, 0-180 iş, 180-360 egzoz, 360-540 emme, 540-720 sıkıştırma
  pinH: a => { const s = S.R * Math.sin(a * D); return S.R * Math.cos(a * D) + Math.sqrt(S.ROD ** 2 - s * s); }, // piston pimi v'si
  crankpin: a => [-S.R * Math.sin(a * D), S.R * Math.cos(a * D)],   // banka-yerel (x,y) muylu merkezi
  rodRot: a => -Math.asin(S.R * Math.sin(a * D) / S.ROD),           // biyel rotation.z (biyel yerel +Y boyunca, orijin büyük baş)
  volume: a => S.VC + Math.PI / 4 * S.BORE ** 2 * (S.R + S.ROD - K.pinH(a)) / 1000, // cc
  lift(kind, psi, vvt = 0) {                 // mm; vvt>0 = geciktirme
    const [o, c, L] = kind === 'I' ? [S.VT.IVO, S.VT.IVC, S.VALVE.I.lift] : [S.VT.EVO, S.VT.EVC, S.VALVE.E.lift];
    const x = (mod(psi - vvt, 720) - o) / (c - o);
    return x <= 0 || x >= 1 ? 0 : L * Math.pow(Math.sin(Math.PI * x), S.VT.exp);
  },
  liftCenter: kind => (kind === 'I' ? S.VT.IVO + S.VT.IVC : S.VT.EVO + S.VT.EVC) / 2,
  camRot: (th, vvt = 0) => (th - vvt) / 2 * D,   // eksantrik grubunun rotation.z değeri (krankla aynı yön, yarı hız)
  // Kam yarıçapı profili: beta = burundan açısal uzaklık (derece, kam açısı)
  camRadius: (kind, beta) => S.CAM.baseR + K.lift(kind, K.liftCenter(kind) + 2 * beta) / S.CAM.ratio,
  // Kam burnunun, eksantrik grubu rotation.z=0 iken bakması gereken açı (radyan, yerel +X'ten CCW).
  // contact: kam merkezinden makaraya giden yönün açısı (radyan, banka-yerel, x=out*u dönüşümü yapılmış).
  lobeAngle: (c, kind, contact) => contact - (c.fire + K.liftCenter(kind)) / 2 * D,
  valveAxis: kind => { const t = S.VALVE[kind].tilt * D; return [Math.sin(t), Math.cos(t)]; }, // (u,v) birim, başdan sapa
};
export { CYL, S };
