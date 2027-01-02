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
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smoothstep = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
const smootherstep = u => { const t = clamp(u, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };

export function createSim() {
  const G = S.GEARBOX, NGEARS = G.GEARS.length;
  const ratioOf = g => (g >= 1 && g <= NGEARS ? G.GEARS[g - 1] * G.FINAL : 0);
  const wheelRpm = (v, g) => (g >= 1 ? v * 30 * ratioOf(g) / (Math.PI * G.TIRE_R) : 0);
  const speedForRpm = (rpm, g) => (g >= 1 ? rpm * Math.PI * G.TIRE_R / (30 * ratioOf(g)) : 0);
  const slipFloorOf = (g, thr) => g === 1
    ? S.IDLE + (1300 + 900 * thr) * smoothstep(0.03, 0.55, thr)
    : S.IDLE + (650 + 550 * thr) * smoothstep(0.05, 0.60, thr);
  const coupledRpm = (v, g, thr) => (g >= 1 ? Math.max(wheelRpm(v, g), slipFloorOf(g, thr)) : S.IDLE);

  const st = {
    theta: 0, rpm: 3000, rpmTarget: 3000, throttle: 0.7, mode: 'dyno', running: true, paused: false, timeScale: 1 / 120,
    load: 0.7, boost: 0.6, turboRpm: 60000, turboAngle: 0, torque: 0, power: 0, vvtI: 0, vvtE: 0,
    t: 0, dt: 0, dTheta: 0, cyc: null, limiter: false,
    // 8 ileri F1 DCT şanzıman durumu (AudioWorklet ve arayüz sözleşmesi)
    gear: 1, gearMode: 'auto', speedKmh: 0,
    shiftDir: 0, shiftProgress: 0, shiftCut: 0, shiftBlip: 0, shiftIntensity: 0,
    shiftEventId: 0, shiftFrom: 1, shiftTo: 1, shiftBlocked: 0,
    cyl: CYL.map(c => ({ ...c, psi: 0, alpha: 0, h: 0, p: 1, T: 300, V: 0, liftI: 0, liftE: 0, burn: 0, stroke: '' })),
  };

  let key = '', speedMs = 0, lastSpeedKmh = 0, lastMode = 'dyno';
  let shiftElapsed = 0, shiftDur = 0.068, shiftStartRpm = 3000, shiftThr = 0, shiftStartBoost = 0, shiftDeltaRpm = 0;
  let autoCooldown = 0, manualHold = 0, queuedGear = null;

  const clearShift = () => { st.shiftDir = 0; st.shiftProgress = 0; st.shiftCut = 0; st.shiftBlip = 0; };
  const syncExternalSpeed = () => {
    if (Math.abs(st.speedKmh - lastSpeedKmh) > 0.01) {
      speedMs = clamp(Number.isFinite(st.speedKmh) ? st.speedKmh : 0, 0, 355) / 3.6;
      lastSpeedKmh = speedMs * 3.6;
    }
  };

  function startShift(target, isManual) {
    const g = Math.round(clamp(Number(target), 0, NGEARS));
    if (!Number.isFinite(g) || g === st.gear) return false;
    if (!st.running) {
      st.gear = g; st.shiftFrom = g; st.shiftTo = g; clearShift(); queuedGear = null;
      return true;
    }
    syncExternalSpeed();
    const fromDyno = st.mode === 'dyno';
    let candSpeedMs = speedMs;
    if (fromDyno) {
      if (st.gear >= 1 && !(st.gear === 1 && st.rpm <= S.IDLE + 50)) {
        candSpeedMs = clamp(speedForRpm(st.rpm, st.gear), 0, 355 / 3.6);
      } else {
        candSpeedMs = 0;
      }
    }
    if (g >= 1 && (g < st.gear || st.gear === 0)) {
      const projectedRpm = wheelRpm(candSpeedMs, g);
      if (projectedRpm > S.REDLINE + 50) { st.shiftBlocked = 0.35; return false; }
    }
    if (st.shiftDir !== 0) {
      if (!isManual) return false;
      if (st.gearMode === 'auto') manualHold = 1.8;
      if (shiftElapsed < 0.020) return false;
      queuedGear = g;
      return true;
    }
    if (fromDyno) {
      speedMs = candSpeedMs;
      st.speedKmh = speedMs * 3.6; lastSpeedKmh = st.speedKmh;
      st.mode = g === 0 ? 'free' : 'drive';
      st.throttle = 0;
      lastMode = st.mode;
    }
    if (isManual && st.gearMode === 'auto') manualHold = 1.8;
    const from = st.gear;
    if (g === 0) {
      st.shiftFrom = from; st.shiftTo = 0; st.gear = 0; clearShift(); queuedGear = null;
      st.mode = 'free'; lastMode = 'free';
      return true;
    }
    if (st.mode !== 'drive') { st.mode = 'drive'; lastMode = 'drive'; }
    const dir = g > from ? 1 : -1;
    const thr = clamp(st.throttle, 0, 1);
    const estTarget = Math.min(S.REDLINE + 50, coupledRpm(speedMs, g, thr));
    st.shiftFrom = from; st.shiftTo = g; st.gear = g;
    st.shiftDir = dir; st.shiftProgress = 0; st.shiftCut = 0; st.shiftBlip = 0;
    st.shiftEventId += 1;
    shiftElapsed = 0; shiftStartRpm = st.rpm; shiftThr = thr; shiftStartBoost = st.boost;
    shiftDeltaRpm = Math.max(0, estTarget - shiftStartRpm);
    if (dir > 0) {
      if (from === 0) {
        shiftDur = 0.110;
        st.shiftIntensity = 0.12;
      } else {
        shiftDur = 0.095 - 0.027 * thr; // tam gaz ~68 ms, hafif gaz ~95 ms
        st.shiftIntensity = clamp(0.18 + 0.52 * thr + 0.30 * clamp((shiftStartRpm - 2500) / 5300, 0, 1), 0.15, 1);
      }
    } else {
      shiftDur = 0.125 + 0.020 * clamp(shiftDeltaRpm / 2500, 0, 1); // 125..145 ms
      st.shiftIntensity = clamp(0.20 + 0.55 * clamp(shiftDeltaRpm / 2200, 0, 1) + 0.25 * clamp((estTarget - 2500) / 5000, 0, 1), 0.18, 1);
    }
    return true;
  }

  st.shiftUp = () => {
    if (st.gear >= NGEARS) return false;
    if (st.gear === 0) {
      syncExternalSpeed();
      if (speedMs > 1) {
        let safe = NGEARS;
        for (let k = 1; k <= NGEARS; k++) {
          if (wheelRpm(speedMs, k) <= S.REDLINE - 400) { safe = k; break; }
        }
        return startShift(safe, true);
      }
    }
    return startShift(st.gear + 1, true);
  };
  st.shiftDown = () => (st.gear > 0 ? startShift(st.gear - 1, true) : false);
  st.setGear = g => startShift(g, true);
  st.setGearMode = m => { st.gearMode = m === 'manual' ? 'manual' : 'auto'; if (st.gearMode === 'auto') manualHold = 0; return st.gearMode; };

  st.step = dt => {                                        // dt: gerçek saniye
    dt = Math.max(0, Math.min(Number.isFinite(dt) ? dt : 0, 0.05));
    st.t += dt; st.dt = dt;
    if (st.shiftBlocked > 0) st.shiftBlocked = Math.max(0, st.shiftBlocked - dt);
    if (manualHold > 0) manualHold = Math.max(0, manualHold - dt);
    if (st.shiftDir === 0 && autoCooldown > 0) autoCooldown = Math.max(0, autoCooldown - dt);

    syncExternalSpeed();
    if (st.mode === 'drive' && lastMode !== 'drive') {
      if (st.gear === 0) st.mode = 'free';
      else if (lastMode === 'dyno' && speedMs < 0.15) {
        speedMs = (st.gear === 1 && st.rpm <= S.IDLE + 50) ? 0 : clamp(speedForRpm(st.rpm, st.gear), 0, 355 / 3.6);
      }
    }
    if (st.mode === 'drive' && st.gear === 0) st.mode = 'free';
    lastMode = st.mode;

    let shiftFinished = false;
    if (!st.running || st.mode !== 'drive') {
      if (st.shiftDir !== 0) clearShift();
      queuedGear = null;
    } else if (st.shiftDir !== 0) {
      shiftElapsed += dt;
      const u = clamp(shiftElapsed / Math.max(0.02, shiftDur), 0, 1);
      st.shiftProgress = u;
      if (st.shiftDir > 0) {
        const cp = (u - 0.06) / 0.40;
        st.shiftCut = (st.shiftFrom >= 1 && cp > 0 && cp < 1)
          ? Math.sin(Math.PI * cp) * clamp(0.2 + shiftThr * 0.8, 0, 1)
          : 0;
        st.shiftBlip = 0;
      } else {
        const bp = (u - 0.05) / 0.73;
        const blipScale = shiftDeltaRpm > 80 ? clamp(shiftDeltaRpm / 1600, 0.22, 1) : 0;
        st.shiftBlip = (bp > 0 && bp < 1) ? Math.pow(Math.sin(Math.PI * bp), 1.4) * blipScale : 0;
        st.shiftCut = 0;
      }
      if (u >= 1) shiftFinished = true;
    }

    const thr = st.running ? clamp(st.throttle, 0, 1) : 0;
    const cut = st.rpm > S.REDLINE;
    st.limiter = cut && thr > 0.05 && st.shiftDir === 0;
    const effThr = st.shiftDir > 0 ? thr * (1 - 0.85 * st.shiftCut) : st.shiftDir < 0 ? Math.max(thr, st.shiftBlip * 0.72) : thr;
    const loadTarget = cut ? 0 : Math.max(effThr, st.rpm < S.IDLE + 60 && st.running ? 0.12 : 0);
    st.load += (loadTarget - st.load) * Math.min(1, dt * (st.shiftDir !== 0 ? 32 : 14));
    const boostLoad = st.shiftDir > 0 && shiftThr > 0.4 ? Math.max(st.load, shiftThr * 0.65) : st.load;
    const bT = lerpTable(S.BOOST, st.rpm) * boostLoad ** 1.3;
    const bRate = st.shiftDir > 0 && st.shiftCut > 0.15 ? 11 : (bT > st.boost ? 2.6 : 6);
    st.boost += (bT - st.boost) * Math.min(1, dt * bRate);
    if (st.shiftDir > 0 && shiftThr > 0.5) {
      const floor = shiftStartBoost * (0.84 + 0.04 * shiftThr);
      if (st.boost < floor) st.boost = floor;
    }
    const full = lerpTable(S.TORQUE, st.rpm), fric = 14 + st.rpm * 0.0065;
    const bMax = Math.max(0.05, lerpTable(S.BOOST, st.rpm)), avail = (1 + Math.min(st.boost, bMax)) / (1 + bMax);
    st.torque = st.running ? (full + fric) * st.load * avail - fric : (st.rpm > 1 ? -fric : 0);

    if (!st.running) {
      st.rpm = Math.max(0, st.rpm - dt * (900 + st.rpm * 0.6));
      if (speedMs > 0) {
        const fRes = 0.5 * 1.225 * G.CDA * speedMs * speedMs + G.CRR * G.MASS * 9.81 + 1800;
        speedMs = Math.max(0, speedMs - fRes / G.MASS * dt);
      }
    } else if (st.mode === 'dyno') {
      st.rpm += (st.rpmTarget - st.rpm) * Math.min(1, dt * 4);
      speedMs = 0;
    } else if (st.mode === 'free') {
      st.rpm = Math.min(S.REDLINE + 60, Math.max(S.IDLE - 40, st.rpm + (st.torque - (st.rpm > S.IDLE ? 45 + st.rpm * 0.012 : -25)) / 0.62 * 9.549 * dt));
      if (speedMs > 0) {
        const fRes = 0.5 * 1.225 * G.CDA * speedMs * speedMs + G.CRR * G.MASS * 9.81;
        speedMs = Math.max(0, speedMs - fRes / G.MASS * dt);
      }
    } else {
      // 8 ileri F1 DCT + 162 kW hibrit çekiş boylamasına araç fiziği
      const rg = ratioOf(st.gear);
      const fDown = 0.793 * speedMs * speedMs;             // 250 km/s'te ~390 kg bastırma kuvveti
      const fGrip = 1.30 * (G.MASS * 9.81 + fDown);        // AWD lastik tutunma sınırı
      const ebFade = smoothstep(0.6, 2.8, speedMs);
      let fIce = st.torque >= 0 ? st.torque * rg * G.DRIVE_EFF / G.TIRE_R : st.torque * rg * ebFade / G.TIRE_R;
      if (st.shiftDir > 0 && shiftThr > 0.3) fIce = Math.max(fIce, full * shiftThr * 0.55 * rg * G.DRIVE_EFF / G.TIRE_R);
      if (st.shiftDir < 0 && thr < 0.25) fIce = Math.min(0, -fric * rg * ebFade / G.TIRE_R);
      const frontFrac = 1 - smoothstep(54, 62, speedMs);   // ön RAC-e motorları ~210 km/s'te ayrılır
      const highTaper = 1 - 0.65 * smoothstep(76, 96, speedMs);
      const pElecW = G.HYBRID_KW * 1000 * 0.65 * (0.52 + 0.48 * frontFrac) * highTaper * Math.pow(thr, 1.25);
      const fHyb = thr > 0.04 && !st.limiter && st.shiftDir >= 0 ? Math.min(6200 * thr, pElecW / Math.max(speedMs, 8.5)) : 0;
      const fDrive = fIce >= 0 ? Math.min(fIce + fHyb, fGrip) : fIce;
      const cdEff = G.CDA * (1 + 0.21 * smoothstep(54, 96, speedMs));
      const fAero = 0.5 * 1.225 * cdEff * speedMs * speedMs;
      const fRoll = speedMs > 0.01 ? G.CRR * (G.MASS * 9.81 + fDown) * (1 + 0.00012 * speedMs * speedMs) : 0;
      const fRegen = thr < 0.05 && speedMs > 0.02 ? (2400 + 18 * speedMs) * (1 - thr / 0.05) * smoothstep(0, 1.5, speedMs) : 0;
      const mEff = G.MASS * (1.07 + 0.022 * G.GEARS[st.gear - 1]);
      speedMs = clamp(speedMs + (fDrive - fAero - fRoll - fRegen) / mEff * dt, 0, 355 / 3.6);
      if (speedMs < 0.03 && thr < 0.03) speedMs = 0;

      if (st.shiftDir !== 0) {
        const targetRpm = Math.min(S.REDLINE + 50, coupledRpm(speedMs, st.shiftTo, thr));
        st.rpm = shiftStartRpm + (targetRpm - shiftStartRpm) * smootherstep(st.shiftProgress);
      } else {
        const wRpm = wheelRpm(speedMs, st.gear);
        const sFloor = slipFloorOf(st.gear, thr);
        const targetRpm = Math.min(S.REDLINE + 50, Math.max(wRpm, sFloor));
        if (wRpm < sFloor + 30) {
          const rate = targetRpm > st.rpm ? 10 : 9;
          st.rpm += (targetRpm - st.rpm) * (1 - Math.exp(-dt * rate));
        } else {
          const diff = targetRpm - st.rpm;
          st.rpm = Math.abs(diff) > 15 ? st.rpm + diff * (1 - Math.exp(-dt * 28)) : targetRpm;
        }
      }
    }

    if (shiftFinished) {
      clearShift();
      autoCooldown = 0.32;
      if (queuedGear !== null) {
        const next = queuedGear; queuedGear = null;
        startShift(next, true);
      }
    }

    if (st.running && st.mode === 'drive' && st.gearMode === 'auto' && st.shiftDir === 0 && autoCooldown <= 0 && manualHold <= 0) {
      const upRpm = thr > 0.85 ? 7850 : 3400 + 4450 * Math.pow(clamp(thr / 0.85, 0, 1), 1.15);
      const downRpm = 2650 + Math.max(0, st.gear - 2) * 90;
      if (st.gear >= 1 && st.gear < NGEARS && thr > 0.08 && st.rpm >= upRpm) {
        startShift(st.gear + 1, false);
      } else if (st.gear > 1 && thr > 0.85 && st.rpm < 3300 && wheelRpm(speedMs, st.gear - 1) <= 6800) {
        startShift(st.gear - 1, false);
      } else if (st.gear > 1 && thr < 0.25 && st.rpm <= downRpm && wheelRpm(speedMs, st.gear - 1) <= 6000) {
        startShift(st.gear - 1, false);
      }
    }

    st.rpm = clamp(Number.isFinite(st.rpm) ? st.rpm : S.IDLE, 0, S.REDLINE + 100);
    st.speedKmh = clamp(speedMs * 3.6, 0, 355);
    lastSpeedKmh = st.speedKmh;
    st.power = st.torque * st.rpm / 9549 * 1.35962;       // cv
    st.dTheta = st.paused ? 0 : st.rpm * 6 * dt * st.timeScale;
    st.theta = K.mod(st.theta + st.dTheta, 720);
    // motor durunca türbin de durur (eskiden 9500 d/d'de takılıp sahneyi boşuna çizdiriyordu)
    st.turboRpm += ((st.running ? 12000 : 0) + 148000 * Math.min(1, st.boost / 1.35) - st.turboRpm) * Math.min(1, dt * 3);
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
