// Motor durumu: çevrim termodinamiği (tek bölgeli Wiebe modeli) + devir dinamiği + turbo gecikmesi.
import { S, CYL, lerpTable } from './spec.js';
import { K } from './kin.js';
const N = 720;
export function cycle(load, rpm, boost) {                // load 0..1 -> silindir basıncı/sıcaklığı, 1° adım, psi=0 ateşleme ÜÖN
  const p = new Float32Array(N), T = new Float32Array(N), V = new Float32Array(N), burn = new Float32Array(N);
  const pMan = 0.24 + (0.76 + boost) * load, pEx = 1.05 + 0.75 * boost, Tin = 325, kc = 1.33, ke = 1.27;
  for (let i = 0; i < N; i++) V[i] = K.volume(i);
  const ivc = S.VT.IVC, dur = 48, adv = 8 + 14 * (1 - load), t0 = -adv, pI = pMan * 0.97;
  const Vi = V[ivc], mR = pI * Vi / Tin;                  // m*R, bar*cc/K
  const wb = d => d <= 0 ? 0 : 1 - Math.exp(-5 * Math.pow(d / dur, 3));
  const Q = 27.5 * mR * Tin;                             // etkin ısı girişi (bar*cc); 6000 d/d'de 800 Nm + sürtünme verecek şekilde kalibre
  let P = pI;
  p[ivc] = P;
  for (let d = ivc + 1; d <= 720 + S.VT.EVO; d++) {
    const i = d % N, j = (d - 1) % N, a = d - 720, k = a < 5 ? kc : ke, dq = Q * (wb(a - t0) - wb(a - 1 - t0));
    P = (P * V[j] - (k - 1) * P * (V[i] - V[j]) / 2 + (k - 1) * dq) / (V[i] + (k - 1) * (V[i] - V[j]) / 2);
    p[i] = P; T[i] = P * V[i] / mR; burn[i] = Math.min(1, dq / Q * 26);
  }
  T[ivc] = Tin;
  const pB = p[S.VT.EVO], TB = T[S.VT.EVO];
  for (let i = S.VT.EVO + 1; i < ivc; i++) {              // egzoz boşalması ve emme
    if (i <= S.VT.IVO) { const x = Math.exp(-(i - S.VT.EVO) / 28); p[i] = pEx + (pB - pEx) * x; T[i] = TB * (0.72 + 0.28 * x); }
    else { const x = Math.min(1, (i - S.VT.IVO) / 45); p[i] = p[S.VT.IVO] + (pI - p[S.VT.IVO]) * x; T[i] = T[S.VT.IVO] + (Tin - T[S.VT.IVO]) * x; }
  }
  let w = 0, pk = 0;
  for (let i = 0; i < N; i++) { w += (p[i] + p[(i + 1) % N]) / 2 * (V[(i + 1) % N] - V[i]); pk = Math.max(pk, p[i]); }
  return { p, T, V, burn, imep: w / S.VD, peak: pk, pMan };
}
const STROKES = ['İş', 'Egzoz', 'Emme', 'Sıkıştırma'];
export function createSim() {
  const st = { theta: 0, rpm: 3000, rpmTarget: 3000, throttle: 0.7, mode: 'dyno', running: true, paused: false, timeScale: 1 / 120, load: 0.7, boost: 0.6,
    turboRpm: 60000, turboAngle: 0, torque: 0, power: 0, vvtI: 0, vvtE: 0, t: 0, dt: 0, dTheta: 0, cyc: null, limiter: false,
    cyl: CYL.map(c => ({ ...c, psi: 0, alpha: 0, h: 0, p: 1, T: 300, V: 0, liftI: 0, liftE: 0, burn: 0, stroke: '' })) };
  // marsT: marşa basılalı geçen süre (sn; -1 = marş yok), isin: soğuk/ılık çalışma hızlı rölantisi (1 -> 0), kesik: devir kesici şu an yakıtı kesiyor mu
  st.mars = false; st.kesik = false; let marsT = -1, isin = 0, calisti = true, limT = 0, gezT = 0, gezH = 0, gez = 0, govde = 0, key = '';
  // Devir dinamiği küçük adımlarla: 60 Hz'de de 20 Hz'de de aynı ivme, aynı kesici ritmi
  const J = 0.40;                                          // kg·m²: krank + volan + MGU-K rotoru + debriyaj (serbest devirde 900 -> 8000 yaklaşık 0,9 sn)
  const adim = h => {
    if (st.running && !calisti && st.rpm < 1200) { marsT = 0; isin = 1; }   // "Çalıştır": MGU-K krankı çevirir, sonra ilk yanma (hâlâ dönüyorsa yalnız ateşleme geri gelir)
    if (!st.running) { marsT = -1; st.mars = false; }
    calisti = st.running;
    if (marsT >= 0) {
      marsT += h; st.mars = marsT < 0.42 && st.rpm < 700;
      if (marsT > 1.2) marsT = -1;
    }
    const yaniyor = st.running && !st.mars, istek = yaniyor ? st.throttle : 0;
    // gaz kelebeği: açılırken hızlı, kapanırken biraz daha yavaş
    govde += (istek - govde) * Math.min(1, h * (istek > govde ? 26 : 20));
    isin = Math.max(0, isin - h / 5.5);
    if (--gezT <= 0) { gezT = 60 + Math.random() * 160; gezH = Math.random() * 2 - 1; } gez += (gezH - gez) * h * 2.2;
    const bosta = S.IDLE + 330 * isin * isin + 14 * gez;   // rölanti hedefi: ilk çalışmada yüksek, sonra 900 çevresinde gezinir
    // devir kesici: 8000'de yakıtı keser, ~130 d/d düşünce geri verir
    if (st.rpm > S.REDLINE) st.kesik = true; else if (st.rpm < S.REDLINE - 130) st.kesik = false;
    if (st.kesik && istek > 0.05) limT = 0.14; else limT = Math.max(0, limT - h);
    st.limiter = limT > 0 && istek > 0.05;
    const ilk = marsT >= 0 && !st.mars ? 0.55 * Math.exp(-(marsT - 0.42) * 5) : 0;                        // ilk yanmalarda zengin karışım
    const tut = yaniyor && st.throttle < 0.05 ? Math.min(0.30, Math.max(0, 0.085 + (bosta - st.rpm) * 0.0011)) : 0;   // rölanti denetimi
    const yukH = st.kesik ? 0 : Math.min(1, Math.max(govde, tut) + ilk);
    st.load += (yukH - st.load) * Math.min(1, h * (st.kesik ? 60 : 24));
    const bT = lerpTable(S.BOOST, st.rpm) * st.load ** 1.3 * (st.mode === 'free' ? 0.55 : 1);             // yüksüz devirde turbo tam dolmaz
    st.boost += (bT - st.boost) * Math.min(1, h * (bT > st.boost ? 2.6 : 6));
    const full = lerpTable(S.TORQUE, st.rpm), fric = 14 + st.rpm * 0.0065, bMax = Math.max(0.05, lerpTable(S.BOOST, st.rpm)), avail = (1 + Math.min(st.boost, bMax)) / (1 + bMax);
    st.torque = yaniyor ? (full + fric) * st.load * avail - fric : (st.rpm > 1 ? -fric : 0);
    if (!st.running) st.rpm = Math.max(0, st.rpm - h * (520 + st.rpm * 1.05));                            // kontak kapalı: sıkıştırma direnci, son turda hızla durur
    else if (st.mars) st.rpm += (560 - st.rpm) * Math.min(1, h * 7);
    else if (st.mode === 'dyno') {                         // fren tezgâhı: hedefe gider ama gerçek bir motorun ivmesinden hızlı değil
      const v = (st.rpmTarget - st.rpm) * 5; st.rpm += Math.min(9500, Math.max(-5200, v)) * h;
    } else {
      const pompa = 32 + st.rpm * 0.0205 * (1 - 0.6 * govde);                                             // kapalı gazda emme vakumu motoru frenler
      st.rpm += (st.torque - (st.throttle < 0.05 && st.rpm < bosta + 40 ? 0 : pompa)) / J * 9.549 * h;
      if (st.throttle < 0.05 && st.rpm < bosta + 250) st.rpm += (bosta - st.rpm) * Math.min(1, h * (st.rpm < bosta ? 9 : 3.2));
      st.rpm = Math.min(S.REDLINE + 70, Math.max(0, st.rpm));
    }
  };
  st.step = dt => {                                        // dt: gerçek saniye
    dt = Math.min(dt, 0.05); st.t += dt; st.dt = dt;
    const k = Math.max(1, Math.ceil(dt / 0.004)); for (let i = 0; i < k; i++) adim(dt / k);
    st.power = st.torque * st.rpm / 9549 * 1.35962;       // cv
    st.dTheta = st.paused ? 0 : st.rpm * 6 * dt * st.timeScale;
    st.theta = K.mod(st.theta + st.dTheta, 720);
    st.turboRpm += (12000 + 148000 * Math.min(1, st.boost / 1.35) - st.turboRpm) * Math.min(1, dt * 3);
    if (!st.running) st.turboRpm *= 1 - Math.min(1, dt * 0.8);
    st.turboAngle = st.paused ? st.turboAngle : (st.turboAngle + st.turboRpm * 6 * dt * st.timeScale * 0.25) % 360;
    st.vvtI = -30 * st.load * Math.max(0, 1 - Math.abs(st.rpm - 3500) / 3500); st.vvtE = 12 * st.load * Math.max(0, 1 - Math.abs(st.rpm - 3000) / 3000);
    st.refresh();
  };
  st.refresh = () => {
    const ld = st.running ? Math.max(0.02, st.load) : 0.02, k = [ld.toFixed(2), st.boost.toFixed(2), Math.round(st.rpm / 200)].join();
    if (k !== key) { key = k; st.cyc = cycle(ld, st.rpm, st.boost); if (!st.running) st.cyc.burn.fill(0); }
    for (const c of st.cyl) {
      const psi = K.psi(c, st.theta), i = Math.floor(psi) % N;
      c.psi = psi; c.alpha = K.mod(psi, 360); c.h = K.pinH(c.alpha); c.p = st.cyc.p[i]; c.T = st.cyc.T[i]; c.V = st.cyc.V[i]; c.burn = st.cyc.burn[i];
      c.liftI = K.lift('I', psi, st.vvtI); c.liftE = K.lift('E', psi, st.vvtE); c.stroke = STROKES[Math.floor(psi / 180) % 4];
    }
  };
  st.refresh();
  return st;
}
