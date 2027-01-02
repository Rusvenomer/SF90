// Ferrari SF90 Stradale (F154 FA) — v6 Stok Egzoz, GPF & 8-DCT Fiziksel Dalga Kılavuzu Sentezi ('dsp' kipi)
// Sıfır closure, sıfır GC ayırma: doğrudan AudioWorkletProcessor içinde çalışır.

export class SF90PhysicsDSP {
  constructor(sr, opts) {
    this.sr = sr;
    this.invSr = 1 / sr;
    opts = opts || {};
    this.redline = opts.redline || 8000;
    this.idle = opts.idle || 900;
    this.evo = opts.evo ?? 130;
    this.evc = opts.evc ?? 375;
    this.ivo = opts.ivo ?? 345;
    this.ivc = opts.ivc ?? 590;
    const rawCyls = Array.isArray(opts.cyls) && opts.cyls.length ? opts.cyls : null;
    this.cyls = new Array(8);
    for (let c = 0; c < 8; c++) {
      const src = rawCyls && rawCyls[c];
      this.cyls[c] = src
        ? { bank: src.bank | 0, fire: Number(src.fire) || c * 90, n: src.n || (c + 1) }
        : { bank: c < 4 ? 0 : 1, fire: c * 90, n: c + 1 };
    }
    this.nCyl = 8;

    this.theta = 0; this.rpm = 0; this.load = 0; this.throttle = 0; this.boost = 0;
    this.turboRpm = 0; this.vvtE = 0; this.vvtI = 0; this.pEvo = 2.8;
    this.running = 0; this.limiter = 0;
    this.gear = 1; this.speedKmh = 0;
    this.shiftDir = 0; this.shiftProgress = 0; this.shiftCut = 0; this.shiftBlip = 0; this.shiftIntensity = 0;
    this.shiftFrom = 1; this.shiftTo = 1;
    this.exhaustFacing = 0.85; this.topFacing = 0.15; this.distance = 8.5;
    this.closeness = 0.80; this.cutaway = 0; this.pan = 0;

    this.tRpm = 0; this.tLoad = 0; this.tThrottle = 0; this.tBoost = 0; this.tTurboRpm = 0;
    this.tVvtE = 0; this.tVvtI = 0; this.tPEvo = 2.8; this.tRunning = 0; this.tLimiter = 0;
    this.tGear = 1; this.tSpeedKmh = 0;
    this.tShiftDir = 0; this.tShiftProgress = 0; this.tShiftCut = 0; this.tShiftBlip = 0; this.tShiftIntensity = 0;
    this.tExhaustFacing = 0.85; this.tTopFacing = 0.15; this.tDistance = 8.5;
    this.tCloseness = 0.80; this.tCutaway = 0; this.tPan = 0;

    this.hasInit = false;
    this.prevRunning = 0; this.prevThrottle = 0; this.prevLoad = 0; this.prevBoost = 0;
    this.lastShiftEventId = 0; this.prevShiftDir = 0; this.shiftGuard = 0;
    this.shiftCutS = 0; this.shiftBlipS = 0;
    this.shiftThumpEnv = 0; this.shiftThumpEnvS = 0; this.shiftThumpPh = 0; this.shiftThumpFreq = 145; this.shiftThumpDecay = 38;
    this.shiftThumpL = 0; this.shiftThumpB = 0;
    this.shiftMechEnv = 0; this.shiftMechEnvS = 0; this.shiftMechPh = 0; this.shiftMechL = 0; this.shiftMechB = 0;
    this.downBurbleArm = 0;
    this.peakBoostRecent = 0;
    this.startFlare = 0; this.flareRpm = 0; this.stabEnv = 0; this.shutEnv = 0; this.shutPh = 0;
    this.overrunEnergy = 0; this.burbCooldown = 0; this.coastEnv = 0; this.valveState = 0;
    this.divDelay = 0; this.divPending = 0; this.diverterEnv = 0; this.diverterEnvS = 0; this.diverterCool = 0; this.diverterPh = 0;
    this.divDecay = 4.4;
    this.limHold = 0; this.limState = 0; this.limCounter = 0; this.limEnv = 1;
    this.jit = 0; this.jitTarget = 0; this.jitHold = 0;
    this.seed = 0x154fa95;
    this.cExhSmooth = 540;

    this.cylEnergy = new Float32Array(8).fill(1);
    this.cylJitter = new Float32Array(8);
    this.cylCut = new Uint8Array(8);
    this.sinceFire = new Float32Array(8).fill(720);
    this.cylGain = new Float32Array([1.05, 0.93, 1.07, 0.95, 0.96, 1.05, 0.93, 1.02]);
    this.prevPsi = new Float32Array(8);
    for (let c = 0; c < this.nCyl; c++) {
      this.prevPsi[c] = ((0 - this.cyls[c].fire) % 720 + 720) % 720;
    }
    this.prevMdot = new Float32Array(8);
    this.dmdotLp = new Float32Array(8);
    this.prevInMdot = new Float32Array(8);
    this.gdiEnv = new Float32Array(8);
    this.gdiBpL = 0; this.gdiBpB = 0;

    this.rMask = 255;
    this.rBufs = Array.from({ length: 8 }, () => new Float32Array(256));
    this.runnerLens = new Float32Array([0.50, 0.535, 0.515, 0.55, 0.52, 0.555, 0.505, 0.54]);
    this.rDelays = new Float32Array(8);
    this.rIdx = 0;

    this.tMask = 511;
    this.tBuf0 = new Float32Array(512);
    this.tBuf1 = new Float32Array(512);
    this.tIdx = 0;

    this.pk0a = 0; this.pk0b = 0; this.pk0c = 0;
    this.pk1a = 0; this.pk1b = 0; this.pk1c = 0;
    this.gasLp0 = 0; this.gasLp1 = 0;
    this.plumeLp0 = 0; this.plumeHp0 = 0;
    this.plumeLp1 = 0; this.plumeHp1 = 0;

    this.colRef0 = 0; this.colRef1 = 0;
    this.colDcX0 = 0; this.colDcY0 = 0;
    this.colDcX1 = 0; this.colDcY1 = 0;
    this.turbLp0 = 0; this.turbLp1 = 0;
    this.tailLp0 = 0; this.tailLp1 = 0;
    this.prevT0 = 0; this.prevT1 = 0;
    this.prevHdr0 = 0; this.prevHdr1 = 0;
    this.vLp0a = 0; this.vLp0b = 0;
    this.vLp1a = 0; this.vLp1b = 0;
    this.offLp0 = 0; this.offLp1 = 0;
    this.vacL0 = 0; this.vacB0 = 0; this.vacL1 = 0; this.vacB1 = 0;
    this.hpX0 = 0; this.hpY0 = 0; this.hpX1 = 0; this.hpY1 = 0;
    this.dcX0 = 0; this.dcY0 = 0; this.dcX1 = 0; this.dcY1 = 0;

    // Sabit fiziksel stok SF90 egzoz & GPF gövde formantları
    this.f1L0 = 0; this.f1B0 = 0; this.f1L1 = 0; this.f1B1 = 0; // 118 Hz göğüs
    this.f2L0 = 0; this.f2B0 = 0; this.f2L1 = 0; this.f2B1 = 0; // 310 Hz kolektör
    this.f3L0 = 0; this.f3B0 = 0; this.f3L1 = 0; this.f3B1 = 0; // 780 Hz zengin harmonik gövde
    this.f4L0 = 0; this.f4B0 = 0; this.f4L1 = 0; this.f4B1 = 0; // 1420 Hz sıcak üst-orta
    this.inL0 = 0; this.inB0 = 0; this.inL1 = 0; this.inB1 = 0;
    this.blkL = 0; this.blkB = 0;

    // Yumuşak stok overrun egzoz patırtısı (95-520 Hz)
    this.burbEnv = new Float32Array(2);
    this.burbEnvS = new Float32Array(2);
    this.burbPh = new Float32Array(2);
    this.burbFreq = new Float32Array([115, 130]);
    this.burbDec = new Float32Array([25, 28]);
    this.burbPuff = new Float32Array(2);
    this.burbPuffS = new Float32Array(2);
    this.burbS = new Float32Array(2);
    this.burbB = new Float32Array(2);

    this.tbpL0 = 0; this.tbpB0 = 0; this.tbpL1 = 0; this.tbpB1 = 0;
    this.divL = 0; this.divB = 0;
    this.mguPh = 0;
  }

  rnd() {
    let x = this.seed | 0;
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
    this.seed = x;
    return (x >>> 0) * 4.656612875245797e-10 - 1;
  }

  rnd01() { return (this.rnd() + 1) * 0.5; }

  fastTanh(x) {
    if (x > 3) return 1;
    if (x < -3) return -1;
    const x2 = x * x;
    return x * (27 + x2) / (27 + 9 * x2);
  }

  clampF(f) {
    const mx = this.sr * 0.22;
    return f > mx ? mx : f;
  }

  triggerBurble(side, strength, rpmNorm) {
    const s = side ? 1 : 0;
    const amp = Math.min(0.85, Math.max(0.20, strength));
    if (this.burbEnvS[s] < 0.005) this.burbPh[s] = 0;
    this.burbEnv[s] = Math.min(0.90, Math.max(this.burbEnv[s], amp));
    this.burbFreq[s] = 95 + this.rnd01() * 55 + rpmNorm * 22;
    this.burbDec[s] = 22 + this.rnd01() * 14;
    this.burbPuff[s] = Math.min(0.80, Math.max(this.burbPuff[s], amp * 0.65));
  }

  setState(m) {
    this.tRpm = Math.max(0, Math.min(10000, m.rpm || 0));
    this.tLoad = Math.max(0, Math.min(1, m.load || 0));
    this.tThrottle = Math.max(0, Math.min(1, m.throttle || 0));
    this.tBoost = Math.max(0, Math.min(2, m.boost || 0));
    this.tTurboRpm = Math.max(0, Math.min(200000, m.turboRpm || 0));
    this.tVvtE = m.vvtE || 0;
    this.tVvtI = m.vvtI || 0;
    this.tPEvo = Math.max(1.2, Math.min(18, m.pEvo || (2.8 + 7.2 * this.tLoad * (1 + 0.45 * this.tBoost))));
    this.tRunning = m.running ? 1 : 0;
    this.tLimiter = m.limiter ? 1 : 0;
    if (m.gear !== undefined) this.tGear = m.gear | 0;
    if (m.speedKmh !== undefined) this.tSpeedKmh = Math.max(0, Math.min(400, m.speedKmh || 0));
    if (m.shiftDir !== undefined) this.tShiftDir = m.shiftDir | 0;
    if (m.shiftProgress !== undefined) this.tShiftProgress = Math.max(0, Math.min(1, m.shiftProgress || 0));
    if (m.shiftCut !== undefined) this.tShiftCut = Math.max(0, Math.min(1, m.shiftCut || 0));
    if (m.shiftBlip !== undefined) this.tShiftBlip = Math.max(0, Math.min(1, m.shiftBlip || 0));
    if (m.shiftIntensity !== undefined) this.tShiftIntensity = Math.max(0, Math.min(1, m.shiftIntensity || 0));
    if (m.shiftFrom !== undefined) this.shiftFrom = m.shiftFrom | 0;
    if (m.shiftTo !== undefined) this.shiftTo = m.shiftTo | 0;
    if (m.exhaustFacing !== undefined) this.tExhaustFacing = Math.max(0, Math.min(1, m.exhaustFacing));
    if (m.topFacing !== undefined) this.tTopFacing = Math.max(0, Math.min(1, m.topFacing));
    if (m.distance !== undefined) this.tDistance = Math.max(2, Math.min(40, m.distance));
    if (m.closeness !== undefined) this.tCloseness = Math.max(0, Math.min(1, m.closeness));
    if (m.cutaway !== undefined) this.tCutaway = Math.max(0, Math.min(1, m.cutaway));
    if (m.pan !== undefined) this.tPan = Math.max(-0.5, Math.min(0.5, m.pan));

    const evId = m.shiftEventId !== undefined ? (m.shiftEventId | 0) : this.lastShiftEventId;

    if (!this.hasInit || m.sync) {
      this.hasInit = true;
      this.prevRunning = this.tRunning;
      this.prevThrottle = this.tThrottle;
      this.prevLoad = this.tLoad;
      this.prevBoost = this.tBoost;
      this.prevShiftDir = this.tShiftDir;
      this.lastShiftEventId = evId;
      this.rpm = this.tRpm;
      this.load = this.tLoad;
      this.throttle = this.tThrottle;
      this.boost = this.tBoost;
      this.turboRpm = this.tTurboRpm;
      this.vvtE = this.tVvtE;
      this.vvtI = this.tVvtI;
      this.pEvo = this.tPEvo;
      this.running = this.tRunning;
      this.limiter = this.tLimiter;
      this.gear = this.tGear;
      this.speedKmh = this.tSpeedKmh;
      this.shiftDir = this.tShiftDir;
      this.shiftProgress = this.tShiftProgress;
      this.shiftCut = this.tShiftCut;
      this.shiftCutS = this.tShiftCut;
      this.shiftBlip = this.tShiftBlip;
      this.shiftBlipS = this.tShiftBlip;
      this.shiftIntensity = this.tShiftIntensity;
      this.exhaustFacing = this.tExhaustFacing;
      this.topFacing = this.tTopFacing;
      this.distance = this.tDistance;
      this.closeness = this.tCloseness;
      this.cutaway = this.tCutaway;
      this.pan = this.tPan;
      // Bayat marş, durdurma ve geçici olay hayaletlerini temizle
      this.startFlare = 0;
      this.flareRpm = 0;
      this.shutEnv = 0;
      this.shiftGuard = 0;
      this.downBurbleArm = 0;
      this.peakBoostRecent = this.tBoost;
      this.stabEnv = 0;
      this.overrunEnergy = 0;
      this.burbCooldown = 0;
      this.divDelay = 0;
      this.divPending = 0;
      this.diverterEnv = 0; this.diverterEnvS = 0; this.divL = 0; this.divB = 0;
      this.shiftThumpEnv = 0; this.shiftThumpEnvS = 0; this.shiftThumpL = 0; this.shiftThumpB = 0;
      this.shiftMechEnv = 0; this.shiftMechEnvS = 0; this.shiftMechL = 0; this.shiftMechB = 0;
      this.limHold = 0; this.limState = 0; this.limCounter = 0; this.limEnv = 1;
      this.cylCut.fill(0);
      this.burbEnv[0] = 0; this.burbEnv[1] = 0;
      this.burbEnvS[0] = 0; this.burbEnvS[1] = 0;
      this.burbPuff[0] = 0; this.burbPuff[1] = 0;
      this.burbPuffS[0] = 0; this.burbPuffS[1] = 0;
      this.burbS[0] = 0; this.burbS[1] = 0;
      this.burbB[0] = 0; this.burbB[1] = 0;
      return;
    }

    if (this.tRunning && !this.prevRunning) {
      this.shutEnv = 0;
      if (this.rpm < 650 && this.tRpm < 650) {
        this.startFlare = 1.0;
        this.flareRpm = 1750;
      }
    } else if (!this.tRunning && this.prevRunning) {
      this.shutEnv = 1.0;
      this.shutPh = 0;
      this.flareRpm = 0;
    }
    this.prevRunning = this.tRunning;

    // 8-DCT vites geçişi olayları (upshift sıcak GPF tokadı + kavrama tıklaması, downshift rev-match + motor freni)
    if (evId !== this.lastShiftEventId) {
      this.lastShiftEventId = evId;
      const dir = this.tShiftDir;
      const inten = this.tShiftIntensity;
      const refRpm = Math.max(this.rpm, this.tRpm);
      const refBoost = Math.max(this.boost, this.tBoost);
      if (dir !== 0) this.shiftGuard = 0.14;

      if (dir === 1 && this.tRunning) {
        if (this.shiftFrom >= 1) {
          const rpmN = Math.min(1, refRpm / this.redline);
          if (this.shiftThumpEnvS < 0.005) this.shiftThumpPh = 0;
          this.shiftThumpEnv = Math.max(this.shiftThumpEnv, Math.min(1.0, 0.28 + 0.70 * inten));
          this.shiftThumpFreq = 112 + 58 * rpmN + this.rnd01() * 24;
          this.shiftThumpDecay = 35 + this.rnd01() * 8;
          if (this.shiftMechEnvS < 0.005) this.shiftMechPh = 0;
          this.shiftMechEnv = Math.max(this.shiftMechEnv, Math.min(1.0, 0.28 + 0.54 * inten));
          if (this.tThrottle > 0.72 && refBoost > 0.75 && this.diverterCool <= 0) {
            if (this.diverterEnvS < 0.005) this.diverterPh = 0;
            this.diverterEnv = Math.max(this.diverterEnv, Math.min(0.40, (refBoost / 1.35) * 0.34 * inten));
            this.divDecay = 11.2;
            this.diverterCool = 0.24;
          }
        } else {
          if (this.shiftMechEnvS < 0.005) this.shiftMechPh = 0;
          this.shiftMechEnv = Math.max(this.shiftMechEnv, 0.36);
        }
      } else if (dir === -1 && this.tRunning) {
        if (this.shiftMechEnvS < 0.005) this.shiftMechPh = 0;
        this.shiftMechEnv = Math.max(this.shiftMechEnv, Math.min(0.85, 0.24 + 0.44 * inten));
        if (this.tThrottle < 0.22 && inten > 0.25) {
          this.downBurbleArm = Math.min(0.75, 0.32 + 0.44 * inten);
        }
      }
    }

    if (this.prevShiftDir === -1 && this.tShiftDir === 0) {
      if (this.downBurbleArm > 0.05 && this.tRunning && this.tThrottle < 0.16 && this.tRpm > 2150) {
        this.overrunEnergy = Math.max(this.overrunEnergy, this.downBurbleArm * 0.72);
        this.burbCooldown = 0.06 + this.rnd01() * 0.08;
      }
      this.downBurbleArm = 0;
    }
    if (this.tShiftDir !== 0) this.shiftGuard = Math.max(this.shiftGuard, 0.09);
    this.prevShiftDir = this.tShiftDir;

    if (this.tBoost > this.peakBoostRecent) this.peakBoostRecent = this.tBoost;

    const dThr = this.tThrottle - this.prevThrottle;
    if (this.tRunning && dThr > 0.05) this.stabEnv = Math.min(1.0, this.stabEnv + dThr * 1.35);
    if (this.tShiftDir === 0 && this.shiftGuard <= 0) {
      if (this.tRunning && this.tRpm > 2350 && dThr < -0.14 && this.tThrottle < 0.09) {
        this.overrunEnergy = Math.min(1.0, this.overrunEnergy + Math.min(1, (-dThr) * 1.1));
        this.burbCooldown = 0.09 + this.rnd01() * 0.09;
        if (this.peakBoostRecent > 0.36 && this.diverterCool <= 0) {
          this.divPending = Math.min(1.0, (this.peakBoostRecent / 1.35) * 0.88);
          this.divDelay = 0.06 + this.rnd01() * 0.035;
          this.divDecay = 4.4;
          this.diverterCool = 0.45;
        }
      }
    }
    this.prevThrottle = this.tThrottle;
    this.prevLoad = this.tLoad;
    this.prevBoost = this.tBoost;
  }

  render(L, R, len) {
    const sr = this.sr;
    const invSr = this.invSr;
    const redline = this.redline;
    const smoothFast = 1 - Math.exp(-invSr / 0.015);
    const smoothSlow = 1 - Math.exp(-invSr / 0.048);
    const smoothAtt = 1 - Math.exp(-invSr / 0.0018);
    const smoothCut = 1 - Math.exp(-invSr / 0.0022);
    const smoothBlip = 1 - Math.exp(-invSr / 0.0045);
    const rMask = this.rMask;
    const tMask = this.tMask;
    const rDelays = this.rDelays;
    const evoBase = this.evo, evcBase = this.evc, ivoBase = this.ivo, ivcBase = this.ivc;
    const pi = 3.141592653589793;
    const pi2 = 6.283185307179586;
    const deg2rad = 0.017453292519943295;
    const hpC = Math.exp(-pi2 * 31 * invSr);
    const dcC = Math.exp(-pi2 * 16 * invSr);
    const dcG = 0.5 * (1 + dcC);

    const rpmRef = Math.max(60, Math.max(this.rpm, this.flareRpm));
    const rpmNormB = Math.min(1.06, rpmRef / redline);
    const loadRef = Math.min(1, this.load + this.startFlare * 0.38 + this.shiftBlipS * 0.56);
    const thrRef = Math.min(1, this.throttle + this.startFlare * 0.30 + this.shiftBlipS * 0.66);
    const boostNormB = Math.min(1.2, this.boost / 1.35);

    const cExhTarget = 520 + 185 * (0.38 * rpmNormB + 0.62 * loadRef);
    this.cExhSmooth += (cExhTarget - this.cExhSmooth) * 0.25;
    const cExh = this.cExhSmooth;
    for (let c = 0; c < 8; c++) {
      let d = (this.runnerLens[c] / cExh) * sr;
      rDelays[c] = d < 8 ? 8 : (d > 240 ? 240 : d);
    }

    let tDel0 = (1.04 / (cExh * 0.78)) * sr; tDel0 = Math.max(14, Math.min(480, tDel0));
    const tDel0I = tDel0 | 0, tDel0F = tDel0 - tDel0I;
    let tDel1 = (1.15 / (cExh * 0.78)) * sr; tDel1 = Math.max(14, Math.min(480, tDel1));
    const tDel1I = tDel1 | 0, tDel1F = tDel1 - tDel1I;

    const f1F = 2 * Math.sin(pi * this.clampF(118) * invSr);
    const f2F = 2 * Math.sin(pi * this.clampF(310) * invSr);
    const f3F = 2 * Math.sin(pi * this.clampF(780) * invSr);
    const f4F = 2 * Math.sin(pi * this.clampF(1420) * invSr);
    const vacF = 2 * Math.sin(pi * this.clampF(170) * invSr);
    const inF = 2 * Math.sin(pi * this.clampF(220 + 135 * thrRef) * invSr);
    const blkF = 2 * Math.sin(pi * this.clampF(600) * invSr);
    const burbF = 2 * Math.sin(pi * this.clampF(460) * invSr);
    const gdiF = 2 * Math.sin(pi * this.clampF(2850) * invSr);
    const shiftThumpF = 2 * Math.sin(pi * this.clampF(152) * invSr);
    const shiftMechF = 2 * Math.sin(pi * this.clampF(1120) * invSr);
    const turboFreq0 = this.clampF(2100 + Math.min(1, this.turboRpm / 185000) * 2900);
    const turboFreq1 = this.clampF(turboFreq0 * 1.03);
    const tbpF0 = 2 * Math.sin(pi * turboFreq0 * invSr);
    const tbpF1 = 2 * Math.sin(pi * turboFreq1 * invSr);
    const divF = 2 * Math.sin(pi * this.clampF(1580 + boostNormB * 740) * invSr);

    const dLpC = 1 - Math.exp(-pi2 * (1350 + 2050 * rpmNormB + 600 * loadRef) * invSr);
    const gasC = 1 - Math.exp(-pi2 * (1100 + 2300 * rpmNormB + 750 * loadRef) * invSr);
    const plumeC = 1 - Math.exp(-pi2 * (260 + 180 * rpmNormB) * invSr);
    const turbCut = 1 - Math.exp(-pi2 * (560 + 1080 * rpmNormB) * invSr);
    const offLpC = 1 - Math.exp(-pi2 * 1600 * invSr);
    const dtScale = (48000 * invSr) * (10.5 / Math.pow(Math.max(700, rpmRef) / 1000, 0.90));

    for (let i = 0; i < len; i++) {
      this.rpm += (this.tRpm - this.rpm) * smoothFast;
      this.load += (this.tLoad - this.load) * smoothFast;
      this.throttle += (this.tThrottle - this.throttle) * smoothFast;
      this.boost += (this.tBoost - this.boost) * smoothSlow;
      this.turboRpm += (this.tTurboRpm - this.turboRpm) * smoothSlow;
      this.vvtE += (this.tVvtE - this.vvtE) * smoothSlow;
      this.vvtI += (this.tVvtI - this.vvtI) * smoothSlow;
      this.pEvo += (this.tPEvo - this.pEvo) * smoothSlow;
      this.running += (this.tRunning - this.running) * smoothFast;
      this.limiter = this.tLimiter;
      this.gear = this.tGear;
      this.speedKmh = this.tSpeedKmh;
      this.shiftDir = this.tShiftDir;
      this.shiftProgress = this.tShiftProgress;
      this.shiftCut = this.tShiftCut;
      this.shiftBlip = this.tShiftBlip;
      this.shiftIntensity = this.tShiftIntensity;
      this.shiftCutS += (this.tShiftCut - this.shiftCutS) * smoothCut;
      this.shiftBlipS += (this.tShiftBlip - this.shiftBlipS) * smoothBlip;
      this.exhaustFacing += (this.tExhaustFacing - this.exhaustFacing) * smoothSlow;
      this.topFacing += (this.tTopFacing - this.topFacing) * smoothSlow;
      this.distance += (this.tDistance - this.distance) * smoothSlow;
      this.closeness += (this.tCloseness - this.closeness) * smoothSlow;
      this.cutaway += (this.tCutaway - this.cutaway) * smoothSlow;
      this.pan += (this.tPan - this.pan) * smoothSlow;

      if (this.peakBoostRecent > this.boost) {
        this.peakBoostRecent = Math.max(this.boost, this.peakBoostRecent - invSr * 1.4);
      }
      if (this.startFlare > 0.0005) this.startFlare *= 1 - invSr * 1.9; else this.startFlare = 0;
      if (this.flareRpm > 0) {
        const tgt = Math.max(this.idle, this.rpm);
        this.flareRpm += (tgt - this.flareRpm) * invSr * (this.throttle > 0.15 ? 7.0 : 1.7);
        if (Math.abs(this.flareRpm - tgt) < 5) this.flareRpm = 0;
      }
      if (this.stabEnv > 0.0005) this.stabEnv *= 1 - invSr * 7.2; else this.stabEnv = 0;
      if (this.diverterCool > 0) this.diverterCool -= invSr;
      if (this.shiftGuard > 0) this.shiftGuard -= invSr;
      if (this.divDelay > 0) {
        this.divDelay -= invSr;
        if (this.divDelay <= 0 && this.divPending > 0.02) {
          if (this.diverterEnvS < 0.005) this.diverterPh = 0;
          this.diverterEnv = Math.max(this.diverterEnv, this.divPending);
          this.divPending = 0;
        }
      }

      const rpm = Math.max(this.rpm, this.flareRpm);
      const alive = rpm < 240 ? rpm / 240 : 1;
      if (alive < 0.0005 && this.shutEnv < 0.002) {
        this.dcX0 = 0; this.dcY0 = 0; this.dcX1 = 0; this.dcY1 = 0;
        L[i] = 0; R[i] = 0; continue;
      }

      const rpmNorm = Math.min(1.06, rpm / redline);
      const effLoad = Math.min(1, this.load + this.startFlare * 0.40 + this.stabEnv * 0.22 + this.shiftBlipS * 0.56);
      const effThr = Math.min(1, this.throttle + this.startFlare * 0.30 + this.stabEnv * 0.26 + this.shiftBlipS * 0.66);
      const boostNorm = Math.min(1.2, this.boost / 1.35);
      const valveRaw = Math.max(0, Math.min(1,
        (effThr - 0.22) * 1.45
        + Math.max(0, rpmNorm - 0.34) * 1.15 * (0.25 + 0.75 * effThr)
        + this.shiftBlipS * 0.55
      ));
      this.valveState += (valveRaw - this.valveState) * Math.min(1, invSr * (valveRaw > this.valveState ? 19 : 6));
      const valveOpen = this.valveState;
      const rough = Math.max(0, Math.min(1, 1 - (rpm - 750) / 1400));

      if ((this.limiter > 0.5 || (this.rpm > redline - 22 && this.throttle > 0.45 && this.shiftDir === 0)) && this.running > 0.5) {
        this.limHold = 0.13;
      } else if (this.limHold > 0) this.limHold -= invSr;
      const limActive = this.limHold > 0 && this.throttle > 0.25 && this.running > 0.5 && this.shiftDir === 0;

      if (--this.jitHold <= 0) {
        this.jitHold = Math.floor(sr * (0.06 + this.rnd01() * 0.08));
        this.jitTarget = this.rnd();
      }
      this.jit += (this.jitTarget - this.jit) * invSr * 10;
      const instRpm = rpm * (1 + this.jit * (0.003 + 0.024 * rough));
      const dTheta = instRpm * 6 * invSr;
      let theta = this.theta + dTheta;
      if (theta >= 720) theta -= 720;
      this.theta = theta;

      const w0 = this.rnd(), w1 = this.rnd();
      this.pk0a = 0.997 * this.pk0a + w0 * 0.029;
      this.pk0b = 0.985 * this.pk0b + w0 * 0.032;
      this.pk0c = 0.950 * this.pk0c + w0 * 0.048;
      const pink0 = (this.pk0a + this.pk0b + this.pk0c + w0 * 0.18) * 1.45;
      this.pk1a = 0.997 * this.pk1a + w1 * 0.029;
      this.pk1b = 0.985 * this.pk1b + w1 * 0.032;
      this.pk1c = 0.950 * this.pk1c + w1 * 0.048;
      const pink1 = (this.pk1a + this.pk1b + this.pk1c + w1 * 0.18) * 1.45;

      this.gasLp0 += (pink0 - this.gasLp0) * gasC;
      this.gasLp1 += (pink1 - this.gasLp1) * gasC;
      this.plumeLp0 += (pink0 - this.plumeLp0) * plumeC;
      this.plumeHp0 += (this.plumeLp0 - this.plumeHp0) * 0.015;
      const plumeAc0 = (this.plumeLp0 - this.plumeHp0) * 2.8;
      this.plumeLp1 += (pink1 - this.plumeLp1) * plumeC;
      this.plumeHp1 += (this.plumeLp1 - this.plumeHp1) * 0.015;
      const plumeAc1 = (this.plumeLp1 - this.plumeHp1) * 2.8;

      const blowRiseDeg = 9.5 - 3.4 * rpmNorm;
      const blowFallDeg = 33.0 - 9.0 * rpmNorm;
      const pNorm = Math.max(0.45, Math.min(2.4, (this.pEvo - 1.0) / 4.2));
      const pScale = (0.76 + 0.44 * pNorm + 0.44 * effLoad + 0.24 * boostNorm) * (0.20 + 0.80 * this.running);
      const cutCombMul = 1.0 - 0.58 * this.shiftCutS; // 8-DCT upshift ateşleme zayıflatması (pompalama korunur!)
      const evo = evoBase + this.vvtE * 0.35;
      const evc = evcBase + this.vvtE * 0.35;
      const ivo = ivoBase + this.vvtI * 0.35;
      const ivc = ivcBase + this.vvtI * 0.35;
      const invInSpan = 1 / Math.max(120, ivc - ivo);

      let sumB0 = 0, sumB1 = 0, inExc0 = 0, inExc1 = 0, gdiImp = 0, combSum = 0;

      for (let c = 0; c < this.nCyl; c++) {
        const cyl = this.cyls[c];
        let psi = theta - cyl.fire + this.cylJitter[c];
        if (psi < 0) psi += 720; else if (psi >= 720) psi -= 720;

        this.sinceFire[c] += dTheta;
        if (this.prevPsi[c] > 600 && psi < 120 && this.sinceFire[c] > 360) {
          this.sinceFire[c] = 0;
          this.cylJitter[c] = this.rnd() * (0.4 + 2.2 * rough);
          this.cylEnergy[c] = 1 + this.rnd() * (0.04 + 0.12 * rough);
          if (this.running > 0.25 && rpm < 3400) this.gdiEnv[c] = 0.60 + 0.40 * effLoad;
          if (limActive) {
            if (--this.limCounter <= 0) {
              this.limState = this.limState ? 0 : 1;
              this.limCounter = this.limState ? (20 + Math.floor(this.rnd01() * 8)) : (16 + Math.floor(this.rnd01() * 8));
            }
            this.cylCut[c] = this.limState;
          } else {
            this.cylCut[c] = 0;
            this.limState = 0;
            this.limCounter = 0;
          }
        }
        this.prevPsi[c] = psi;

        if (psi < 45 && !this.cylCut[c] && this.running > 0.2) {
          const cb = psi / 45;
          combSum += (1 - cb) * (1 - cb) * effLoad * this.cylEnergy[c] * cutCombMul;
        }
        if (this.gdiEnv[c] > 0.005) {
          gdiImp += this.gdiEnv[c] * (0.65 + 0.35 * w0);
          this.gdiEnv[c] *= 1 - invSr * 3000;
        }

        let mdot = 0;
        if (psi >= evo && psi <= evc) {
          const dEvo = psi - evo;
          if (!this.cylCut[c] && this.running > 0.06) {
            const u = dEvo / blowRiseDeg;
            const blow = (1 - Math.exp(-u * u)) * Math.exp(-dEvo / blowFallDeg) * pScale * this.cylEnergy[c] * cutCombMul;
            const scavU = (dEvo - blowFallDeg * 1.75) / (blowFallDeg * 0.65);
            const scav = -0.22 * Math.exp(-scavU * scavU) * pScale * this.cylEnergy[c] * cutCombMul;
            let pump = 0;
            if (psi >= 180 && psi <= 360) {
              const sp = Math.sin((psi - 180) * deg2rad);
              pump = sp * Math.sqrt(sp) * (0.28 + 0.16 * effLoad);
            }
            mdot = (blow + scav + pump) * this.cylGain[c];
          } else if (psi >= 180 && psi <= 360) {
            const sp = Math.sin((psi - 180) * deg2rad);
            mdot = sp * Math.sqrt(sp) * 0.14 * this.cylGain[c];
          }
        }

        const rawD = (mdot - this.prevMdot[c]) * dtScale;
        this.prevMdot[c] = mdot;
        this.dmdotLp[c] += (rawD - this.dmdotLp[c]) * dLpC;

        const bank = cyl.bank;
        const gasN = bank ? this.gasLp1 : this.gasLp0;
        const posFlow = mdot > 0 ? mdot : 0;
        const turb = gasN * posFlow * (0.38 + 0.48 * effLoad) * (0.40 + 0.56 * rpmNorm);
        const uAc = mdot * (1.28 - 0.10 * rpmNorm) + this.dmdotLp[c] * (0.38 + 0.44 * effLoad) + turb;

        const rb = this.rBufs[c];
        const d = rDelays[c];
        const di = d | 0, df = d - di;
        const idx0 = (this.rIdx - di) & rMask, idx1 = (idx0 - 1) & rMask;
        const delayed = rb[idx0] + (rb[idx1] - rb[idx0]) * df;
        rb[this.rIdx] = uAc - (bank ? this.colRef1 : this.colRef0) * 0.14;
        if (bank) sumB1 += delayed; else sumB0 += delayed;

        let inM = 0;
        if (psi >= ivo && psi <= ivc) {
          const si = Math.sin(pi * (psi - ivo) * invInSpan);
          inM = si * Math.sqrt(Math.sqrt(si > 0 ? si : 0)) * (0.20 + 0.80 * effThr);
        }
        const dIn = (inM - this.prevInMdot[c]) * dtScale * 0.36;
        this.prevInMdot[c] = inM;
        const inSig = -(dIn + inM * 0.35);
        if (bank) inExc1 += inSig; else inExc0 += inSig;
      }
      this.rIdx = (this.rIdx + 1) & rMask;

      const ac0 = sumB0 - this.colDcX0 + 0.994 * this.colDcY0; this.colDcX0 = sumB0; this.colDcY0 = ac0;
      const ac1 = sumB1 - this.colDcX1 + 0.994 * this.colDcY1; this.colDcX1 = sumB1; this.colDcY1 = ac1;
      this.colRef0 += (ac0 * 0.20 - this.colRef0) * 0.28;
      this.colRef1 += (ac1 * 0.20 - this.colRef1) * 0.28;

      const drv = 0.72 + 0.68 * effLoad + 0.24 * boostNorm;
      const dh0 = ac0 - this.prevHdr0; this.prevHdr0 = ac0;
      const dh1 = ac1 - this.prevHdr1; this.prevHdr1 = ac1;
      const hdr0 = this.fastTanh((ac0 + 0.24 * (0.3 + effLoad) * ac0 * dh0 + 0.14 * (ac0 * ac0 - 0.08)) * drv);
      const hdr1 = this.fastTanh((ac1 + 0.24 * (0.3 + effLoad) * ac1 * dh1 + 0.14 * (ac1 * ac1 - 0.08)) * drv);

      this.turbLp0 += (hdr0 - this.turbLp0) * turbCut;
      this.turbLp1 += (hdr1 - this.turbLp1) * turbCut;
      const post0 = this.turbLp0 * (1.06 - 0.30 * valveOpen) + hdr0 * (0.26 + 0.72 * valveOpen);
      const post1 = this.turbLp1 * (1.06 - 0.30 * valveOpen) + hdr1 * (0.26 + 0.72 * valveOpen);

      const x0 = post0 * 0.64 + post1 * 0.36;
      const x1 = post1 * 0.64 + post0 * 0.36;
      const ti0a = (this.tIdx - tDel0I) & tMask, ti0b = (ti0a - 1) & tMask;
      const td0 = this.tBuf0[ti0a] + (this.tBuf0[ti0b] - this.tBuf0[ti0a]) * tDel0F;
      const ti1a = (this.tIdx - tDel1I) & tMask, ti1b = (ti1a - 1) & tMask;
      const td1 = this.tBuf1[ti1a] + (this.tBuf1[ti1b] - this.tBuf1[ti1a]) * tDel1F;

      this.tailLp0 += (td0 - this.tailLp0) * 0.28;
      this.tailLp1 += (td1 - this.tailLp1) * 0.28;
      const tw0 = this.fastTanh(x0 - this.tailLp0 * 0.22);
      const tw1 = this.fastTanh(x1 - this.tailLp1 * 0.22);
      this.tBuf0[this.tIdx] = tw0; this.tBuf1[this.tIdx] = tw1;
      this.tIdx = (this.tIdx + 1) & tMask;

      const rad0 = tw0 * 0.74 + (tw0 - this.prevT0) * 0.48;
      const rad1 = tw1 * 0.74 + (tw1 - this.prevT1) * 0.48;
      this.prevT0 = tw0; this.prevT1 = tw1;

      const blipSuppress = 1 - Math.min(1, this.shiftBlipS * 1.8);
      const coastT = (this.running > 0.5 && this.throttle < 0.09 && rpm > 1650) ? Math.min(1, (rpm - 1650) / 3400) * blipSuppress : 0;
      this.coastEnv += (coastT - this.coastEnv) * invSr * 5.0;
      this.offLp0 += (rad0 - this.offLp0) * offLpC;
      this.offLp1 += (rad1 - this.offLp1) * offLpC;
      this.vacL0 += vacF * this.vacB0; this.vacB0 += vacF * (this.offLp0 - this.vacL0 - 0.68 * this.vacB0);
      this.vacL1 += vacF * this.vacB1; this.vacB1 += vacF * (this.offLp1 - this.vacL1 - 0.68 * this.vacB1);
      const loadMix = Math.max(0, Math.min(1, 0.55 * effLoad + 0.45 * valveOpen));
      const base0 = (this.offLp0 * 0.82 + this.vacB0 * (0.24 + 0.26 * this.coastEnv)) * (1 - loadMix) + rad0 * loadMix;
      const base1 = (this.offLp1 * 0.82 + this.vacB1 * (0.24 + 0.26 * this.coastEnv)) * (1 - loadMix) + rad1 * loadMix;

      this.f1L0 += f1F * this.f1B0; this.f1B0 += f1F * (base0 - this.f1L0 - 0.92 * this.f1B0);
      this.f1L1 += f1F * this.f1B1; this.f1B1 += f1F * (base1 - this.f1L1 - 0.92 * this.f1B1);
      this.f2L0 += f2F * this.f2B0; this.f2B0 += f2F * (base0 - this.f2L0 - 0.85 * this.f2B0);
      this.f2L1 += f2F * this.f2B1; this.f2B1 += f2F * (base1 - this.f2L1 - 0.85 * this.f2B1);
      this.f3L0 += f3F * this.f3B0; this.f3B0 += f3F * (hdr0 - this.f3L0 - 0.78 * this.f3B0);
      this.f3L1 += f3F * this.f3B1; this.f3B1 += f3F * (hdr1 - this.f3L1 - 0.78 * this.f3B1);
      this.f4L0 += f4F * this.f4B0; this.f4B0 += f4F * (hdr0 - this.f4L0 - 0.78 * this.f4B0);
      this.f4L1 += f4F * this.f4B1; this.f4B1 += f4F * (hdr1 - this.f4L1 - 0.78 * this.f4B1);

      // Sıcak GPF 8-DCT upshift egzoz basınç tokadı
      let shiftThump = 0;
      if (this.shiftThumpEnv > 0.001 || this.shiftThumpEnvS > 0.001) {
        this.shiftThumpEnvS += (this.shiftThumpEnv - this.shiftThumpEnvS) * smoothAtt;
        this.shiftThumpFreq *= 1 - invSr * 3.8;
        this.shiftThumpPh += pi2 * Math.max(82, this.shiftThumpFreq) * invSr;
        const thSrc = Math.sin(this.shiftThumpPh) * 0.64 + pink0 * 0.36;
        this.shiftThumpL += shiftThumpF * this.shiftThumpB;
        this.shiftThumpB += shiftThumpF * (thSrc - this.shiftThumpL - 0.72 * this.shiftThumpB);
        shiftThump = this.shiftThumpB * this.shiftThumpEnvS * 0.44;
        this.shiftThumpEnv *= 1 - invSr * this.shiftThumpDecay;
      } else {
        this.shiftThumpEnv = 0;
        this.shiftThumpEnvS = 0;
        this.shiftThumpL = 0;
        this.shiftThumpB = 0;
      }

      const htMix = (0.18 + 0.48 * valveOpen) * (0.38 + 0.62 * effLoad);
      const plumeGain = (0.10 + 0.24 * effLoad + 0.16 * rpmNorm) * (0.45 + 0.55 * effLoad);
      const exRaw0 = base0 * 0.82 + this.f1B0 * 0.52 + this.f2B0 * 0.36 + this.f3B0 * 0.28 + this.f4B0 * 0.26 * htMix + plumeAc0 * plumeGain + shiftThump;
      const exRaw1 = base1 * 0.82 + this.f1B1 * 0.52 + this.f2B1 * 0.36 + this.f3B1 * 0.28 + this.f4B1 * 0.26 * htMix + plumeAc1 * plumeGain + shiftThump;

      const distNorm = Math.max(0, Math.min(1, (this.distance - 4.0) / 30.0));
      const distAtten = 1.0 / (1.0 + distNorm * 1.90);
      const exhView = Math.max(0.24, Math.min(1.08, 0.34 + 0.66 * this.exhaustFacing - 0.28 * this.topFacing));
      const topPresence = 0.18 + 0.82 * this.topFacing;
      const frontPresence = 0.18 + 0.82 * (1 - this.exhaustFacing);
      const bayPresence = Math.min(1.55, (0.32 + 0.68 * this.closeness) * (0.24 + 0.85 * this.topFacing + 0.52 * (1 - this.exhaustFacing) + 0.65 * this.cutaway));

      // Stok GPF yumuşak yüksek frekans sınırı + mesafe hava emilimi
      const lpHz = Math.min(sr * 0.40, Math.max(850, (2400 + 6200 * Math.pow(valveOpen, 0.78) - 850 * this.coastEnv) * Math.max(0.36, 0.44 + 0.56 * this.exhaustFacing - 0.22 * this.topFacing) * (1 - 0.52 * distNorm)));
      const lpC = 1 - Math.exp(-pi2 * lpHz * invSr);
      this.vLp0a += (exRaw0 - this.vLp0a) * lpC; this.vLp0b += (this.vLp0a - this.vLp0b) * lpC;
      this.vLp1a += (exRaw1 - this.vLp1a) * lpC; this.vLp1b += (this.vLp1a - this.vLp1b) * lpC;

      if (this.overrunEnergy > 0.01) {
        this.overrunEnergy *= 1 - invSr * 0.65;
        this.burbCooldown -= invSr;
        if (this.throttle < 0.09 && rpm > 1950 && this.running > 0.5 && this.shiftDir === 0 && this.burbCooldown <= 0) {
          if (this.rnd01() < 0.012 * this.overrunEnergy * (0.45 + 0.70 * rpmNorm)) {
            this.triggerBurble(this.rnd() > 0 ? 1 : 0, (0.34 + this.rnd01() * 0.46) * this.overrunEnergy, rpmNorm);
            this.burbCooldown = 0.075 + this.rnd01() * 0.14;
          }
        }
      }
      let burbL = 0, burbR = 0;
      for (let b = 0; b < 2; b++) {
        if (this.burbEnv[b] > 0.001 || this.burbEnvS[b] > 0.001 || this.burbPuff[b] > 0.001 || this.burbPuffS[b] > 0.001) {
          this.burbEnvS[b] += (this.burbEnv[b] - this.burbEnvS[b]) * smoothAtt;
          this.burbPuffS[b] += (this.burbPuff[b] - this.burbPuffS[b]) * smoothAtt;
          const pn = b ? pink1 : pink0;
          this.burbFreq[b] *= 1 - invSr * 2.4;
          this.burbPh[b] += pi2 * Math.max(68, this.burbFreq[b]) * invSr;
          const th = Math.sin(this.burbPh[b]) * this.burbEnvS[b] * 0.30;
          this.burbS[b] += burbF * this.burbB[b];
          this.burbB[b] += burbF * (pn - this.burbS[b] - 0.60 * this.burbB[b]);
          const sig = (th + this.burbB[b] * this.burbPuffS[b] * 0.24) * exhView;
          if (b) { burbR += sig * 0.74; burbL += sig * 0.26; } else { burbL += sig * 0.74; burbR += sig * 0.26; }
          this.burbEnv[b] *= 1 - invSr * this.burbDec[b];
          this.burbPuff[b] *= 1 - invSr * 26;
        } else {
          this.burbEnv[b] = 0; this.burbEnvS[b] = 0;
          this.burbPuff[b] = 0; this.burbPuffS[b] = 0;
          this.burbS[b] = 0; this.burbB[b] = 0;
        }
      }

      this.gdiBpL += gdiF * this.gdiBpB;
      this.gdiBpB += gdiF * (gdiImp - this.gdiBpL - 0.55 * this.gdiBpB);
      this.blkL += blkF * this.blkB; this.blkB += blkF * (combSum - this.blkL - 0.55 * this.blkB);
      let shiftMech = 0;
      if (this.shiftMechEnv > 0.001 || this.shiftMechEnvS > 0.001) {
        this.shiftMechEnvS += (this.shiftMechEnv - this.shiftMechEnvS) * smoothAtt;
        this.shiftMechPh += pi2 * 920 * invSr;
        const mSrc = Math.sin(this.shiftMechPh) * 0.42 + pink0 * 0.58;
        this.shiftMechL += shiftMechF * this.shiftMechB;
        this.shiftMechB += shiftMechF * (mSrc - this.shiftMechL - 0.54 * this.shiftMechB);
        shiftMech = this.shiftMechB * this.shiftMechEnvS * 0.095 * (0.28 + 0.72 * bayPresence) * alive;
        this.shiftMechEnv *= 1 - invSr * 72;
      } else {
        this.shiftMechEnv = 0;
        this.shiftMechEnvS = 0;
        this.shiftMechL = 0;
        this.shiftMechB = 0;
      }
      const mechSig = (this.gdiBpB * 0.055 * Math.max(0, 1 - (rpm - 900) / 2600) + this.blkB * 0.055) * bayPresence * this.running + shiftMech;

      this.inL0 += inF * this.inB0; this.inB0 += inF * (inExc0 * 0.7 + pink0 * 0.3 - this.inL0 - 0.58 * this.inB0);
      this.inL1 += inF * this.inB1; this.inB1 += inF * (inExc1 * 0.7 + pink1 * 0.3 - this.inL1 - 0.58 * this.inB1);
      const inMix = ((0.095 + 0.125 * this.stabEnv) * effThr + 0.135 * this.shiftBlipS) * (0.45 + 0.55 * rpmNorm) * (0.22 + 0.68 * frontPresence + 0.78 * topPresence + 0.40 * this.cutaway);

      const bPow = Math.pow(Math.max(0, boostNorm), 1.55);
      const turboView = 0.26 + 0.98 * topPresence + 0.38 * frontPresence + 0.50 * this.cutaway;
      this.tbpL0 += tbpF0 * this.tbpB0; this.tbpB0 += tbpF0 * (pink0 - this.tbpL0 - 0.25 * this.tbpB0);
      this.tbpL1 += tbpF1 * this.tbpB1; this.tbpB1 += tbpF1 * (pink1 - this.tbpL1 - 0.25 * this.tbpB1);
      const turboL = this.tbpB0 * 0.048 * bPow * alive * turboView;
      const turboR = this.tbpB1 * 0.048 * bPow * alive * turboView;

      let divSig = 0;
      if (this.diverterEnv > 0.001 || this.diverterEnvS > 0.001) {
        this.diverterEnvS += (this.diverterEnv - this.diverterEnvS) * smoothAtt;
        this.divL += divF * this.divB; this.divB += divF * (pink0 - this.divL - 0.36 * this.divB);
        this.diverterPh += pi2 * 18.0 * invSr;
        const sf = 0.5 + 0.5 * Math.sin(this.diverterPh);
        divSig = this.divB * this.diverterEnvS * (0.36 + 0.64 * sf * Math.sqrt(sf)) * 0.30 * (0.60 + 0.72 * topPresence);
        this.diverterEnv *= 1 - invSr * this.divDecay;
      } else {
        this.diverterEnv = 0;
        this.diverterEnvS = 0;
        this.divL = 0;
        this.divB = 0;
      }

      const mguFreq = 220 + rpm * 0.21;
      this.mguPh += pi2 * mguFreq * invSr; if (this.mguPh > pi2) this.mguPh -= pi2;
      const mguSig = Math.sin(this.mguPh) * 0.0042 * this.running * (0.20 + 0.80 * effLoad) * Math.min(1, rpm / 1600) * (0.25 + 0.75 * this.cutaway + 0.45 * this.topFacing);

      let shutSig = 0;
      if (this.shutEnv > 0.001) {
        this.shutPh += pi2 * Math.max(7.0, rpm * 0.064) * invSr;
        const cPulse = Math.max(0, Math.sin(this.shutPh));
        shutSig = cPulse * cPulse * 0.12 * this.shutEnv;
        this.shutEnv *= 1 - invSr * 2.2;
      } else {
        this.shutEnv = 0;
      }

      const gainStage = (0.76 - 0.10 * rpmNorm + 0.30 * effLoad) * exhView;
      const rawL = (this.vLp0b * gainStage + burbL + this.inB0 * inMix + mechSig + turboL + divSig + mguSig + shutSig) * Math.max(alive, this.shutEnv);
      const rawR = (this.vLp1b * gainStage + burbR + this.inB1 * inMix + mechSig + turboR + divSig + mguSig + shutSig) * Math.max(alive, this.shutEnv);

      const width = (1.0 - 0.75 * distNorm) * (0.78 - 0.42 * rpmNorm);
      const midS = 0.5 * (rawL + rawR), sideS = 0.5 * (rawL - rawR) * width;
      const panL = Math.min(1.18, Math.max(0.66, 1 - this.pan * 1.20)) * distAtten;
      const panR = Math.min(1.18, Math.max(0.66, 1 + this.pan * 1.20)) * distAtten;
      const totL = (midS + sideS) * panL;
      const totR = (midS - sideS) * panR;

      const outL = totL - this.hpX0 + hpC * this.hpY0; this.hpX0 = totL; this.hpY0 = outL;
      const outR = totR - this.hpX1 + hpC * this.hpY1; this.hpX1 = totR; this.hpY1 = outR;

      const satOutL = this.fastTanh(outL * 1.12) * 0.90;
      const satOutR = this.fastTanh(outR * 1.12) * 0.90;
      const dcL = dcG * (satOutL - this.dcX0) + dcC * this.dcY0; this.dcX0 = satOutL; this.dcY0 = dcL;
      const dcR = dcG * (satOutR - this.dcX1) + dcC * this.dcY1; this.dcX1 = satOutR; this.dcY1 = dcR;
      L[i] = dcL;
      R[i] = dcR;
    }
  }
}
