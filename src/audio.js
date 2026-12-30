// Ferrari SF90 Stradale — Hibrit Gerçek Kayıt (CC BY 3.0) + Eşlik Fiziksel Worklet + DSP v3 Motoru
// Varsayılan kip ('gercek'): CC BY 3.0 gerçek Ferrari SF90 kayıtlarından spektral dengelenmiş 8 devir
// bölgeli döngü + pürüzsüz marş geçişi + koşullanmış overrun patlamaları + gerçek zamanlı eşlik fiziksel
// katmanı (SF90HybridCompanion: düz krank harmonik köprü, emme homurtusu, GDI enjektör, çift IHI stereo
// turbo & diverter flutter, MGU-K, keskin Inconel crackle) + faz-tamamlayıcı mono-uyumlu stereo zincir
// + 3B kamera akustik perspektifi + stüdyoya göre velvet-noise erken yansıma IR.
// Yedek/karşılaştırma kipi ('dsp'): v3 kesirli gecikmeli fiziksel dalga kılavuzu sentezi (SF90PhysicsDSP).
// Lisans ve kaynak bildirimi: assets/audio/ATTRIBUTION.md ve vendor/licenses/audio-CC-BY-3.0-LICENSE.txt

import { S, CYL } from './spec.js';

// AudioWorklet: Gerçek SF90 kayıtlarına fiziksel eşlik katmanı (tamamen bağımsız sınıf, sıfır closure)
class SF90HybridCompanion {
  constructor(sr, opts) {
    this.sr = sr;
    this.invSr = 1 / sr;
    this.redline = opts.redline || 8000;
    this.cyls = opts.cyls || [];
    this.nCyl = this.cyls.length || 8;

    this.theta = 0;
    this.rpm = 0;
    this.load = 0;
    this.throttle = 0;
    this.boost = 0;
    this.turboRpm = 0;
    this.running = 0;
    this.limiter = 0;
    this.exhaustFacing = 0.5;
    this.closeness = 0.55;
    this.cutaway = 0;
    this.pan = 0;

    this.tRpm = 0;
    this.tLoad = 0;
    this.tThrottle = 0;
    this.tBoost = 0;
    this.tTurboRpm = 0;
    this.tRunning = 0;
    this.tLimiter = 0;
    this.tExhaustFacing = 0.5;
    this.tCloseness = 0.55;
    this.tCutaway = 0;
    this.tPan = 0;

    this.prevRunning = 0;
    this.prevThrottle = 0;
    this.prevLoad = 0;
    this.stabEnv = 0;
    this.overrunEnv = 0;
    this.coastEnv = 0;
    this.shutEnv = 0;
    this.shutPh = 0;
    this.divEnv = 0;
    this.divPh = 0;
    this.divCool = 0;
    this.crackleCool = 0;
    this.popEnv0 = 0; this.popEnv1 = 0;
    this.popLp0 = 0; this.popLp1 = 0;
    this.seed = 0x5f90c0de;
    this.jit = 0;

    this.prevPsi = new Float32Array(8);
    this.sinceFire = new Float32Array(8).fill(720);
    this.gdiEnv = new Float32Array(8);
    this.gdiPh = new Float32Array(8);
    this.cylGain = new Float32Array([1.05, 0.92, 1.07, 0.94, 0.96, 1.06, 0.93, 1.02]);

    this.f4Ph = 0;
    this.camWhirPh = 0;
    this.mguPh = 0;
    this.impPh0 = 0;
    this.impPh1 = 0;

    // SVF durumları (stereo çift turbo, diverter, emme bark, coasting hollow, crackle)
    this.tbpL0 = 0; this.tbpB0 = 0;
    this.tbpL1 = 0; this.tbpB1 = 0;
    this.divL0 = 0; this.divB0 = 0;
    this.divL1 = 0; this.divB1 = 0;
    this.inL0 = 0; this.inB0 = 0;
    this.inL1 = 0; this.inB1 = 0;
    this.brkL = 0; this.brkB = 0;
    this.crkL0 = 0; this.crkB0 = 0;
    this.crkL1 = 0; this.crkB1 = 0;
    this.shutLp = 0;
  }

  setState(m) {
    this.tRpm = Math.max(0, Math.min(10000, m.rpm || 0));
    this.tLoad = Math.max(0, Math.min(1, m.load || 0));
    this.tThrottle = Math.max(0, Math.min(1, m.throttle || 0));
    this.tBoost = Math.max(0, Math.min(2, m.boost || 0));
    this.tTurboRpm = Math.max(0, Math.min(200000, m.turboRpm || 0));
    this.tRunning = m.running ? 1 : 0;
    this.tLimiter = m.limiter ? 1 : 0;
    if (m.exhaustFacing !== undefined) this.tExhaustFacing = Math.max(0, Math.min(1, m.exhaustFacing));
    if (m.closeness !== undefined) this.tCloseness = Math.max(0, Math.min(1, m.closeness));
    if (m.cutaway !== undefined) this.tCutaway = Math.max(0, Math.min(1, m.cutaway));
    if (m.pan !== undefined) this.tPan = Math.max(-0.5, Math.min(0.5, m.pan));

    if (!this.tRunning && this.prevRunning) {
      this.shutEnv = 1.0;
      this.shutPh = 0;
    }
    this.prevRunning = this.tRunning;

    const dThr = this.tThrottle - this.prevThrottle;
    if (this.tRunning && dThr > 0.04) {
      this.stabEnv = Math.min(1.0, this.stabEnv + dThr * 1.55);
    }
    if (this.tRunning && this.tRpm > 1800 && dThr < -0.065) {
      this.overrunEnv = Math.min(1.0, this.overrunEnv + (-dThr) * 1.45);
    }
    if ((this.prevLoad - this.tLoad) > 0.05 && this.tBoost > 0.30 && this.divCool <= 0) {
      this.divEnv = Math.min(1.15, (this.tBoost / 1.35) * 1.08);
      this.divPh = 0;
      this.divCool = 0.34;
    }
    this.prevThrottle = this.tThrottle;
    this.prevLoad = this.tLoad;
  }

  rnd() {
    let x = this.seed | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.seed = x;
    return (x >>> 0) * 4.656612875245797e-10 - 1;
  }

  fastTanh(x) {
    if (x > 3) return 1;
    if (x < -3) return -1;
    const x2 = x * x;
    return x * (27 + x2) / (27 + 9 * x2);
  }

  render(L, R, len) {
    const invSr = this.invSr;
    const sr = this.sr;
    const redline = this.redline;
    const pi = 3.141592653589793;
    const pi2 = 6.283185307179586;
    const smoothF = 1 - Math.exp(-invSr / 0.016);
    const smoothS = 1 - Math.exp(-invSr / 0.045);

    const rpmRef = Math.max(80, this.rpm);
    const rpmNormB = Math.min(1.06, rpmRef / redline);
    const boostNormB = Math.min(1.25, this.boost / 1.35);
    const clampF = f => Math.min(sr * 0.22, f);

    const tbFreq0 = clampF(1480 + this.turboRpm * 0.0255);
    const tbFreq1 = clampF(tbFreq0 * 1.014);
    const tbpF0 = 2 * Math.sin(pi * tbFreq0 * invSr);
    const tbpF1 = 2 * Math.sin(pi * tbFreq1 * invSr);
    const divF0 = 2 * Math.sin(pi * clampF(1950 + boostNormB * 950) * invSr);
    const divF1 = 2 * Math.sin(pi * clampF(2280 + boostNormB * 1050) * invSr);
    const inF = 2 * Math.sin(pi * clampF(240 + 280 * this.throttle + 150 * rpmNormB) * invSr);
    const brkF = 2 * Math.sin(pi * clampF(310 + 180 * rpmNormB) * invSr);
    const crkF = 2 * Math.sin(pi * clampF(1850 + 1150 * rpmNormB) * invSr);

    for (let i = 0; i < len; i++) {
      this.rpm += (this.tRpm - this.rpm) * smoothF;
      this.load += (this.tLoad - this.load) * smoothF;
      this.throttle += (this.tThrottle - this.throttle) * smoothF;
      this.boost += (this.tBoost - this.boost) * smoothS;
      this.turboRpm += (this.tTurboRpm - this.turboRpm) * smoothS;
      this.running += (this.tRunning - this.running) * smoothF;
      this.limiter = this.tLimiter;
      this.exhaustFacing += (this.tExhaustFacing - this.exhaustFacing) * smoothS;
      this.closeness += (this.tCloseness - this.closeness) * smoothS;
      this.cutaway += (this.tCutaway - this.cutaway) * smoothS;
      this.pan += (this.tPan - this.pan) * smoothS;

      if (this.stabEnv > 0.0005) this.stabEnv *= 1 - invSr * 7.2;
      else this.stabEnv = 0;
      if (this.divCool > 0) this.divCool -= invSr;
      if (this.crackleCool > 0) this.crackleCool -= invSr;

      const rpm = this.rpm;
      const alive = rpm < 20 ? 0 : (rpm > 240 ? 1 : rpm / 240);
      if (alive <= 0.0005 && this.shutEnv <= 0.001) {
        L[i] = 0;
        R[i] = 0;
        continue;
      }

      const rpmNorm = Math.min(1.06, rpm / redline);
      const effLoad = Math.min(1, this.load + this.stabEnv * 0.28);
      const effThr = Math.min(1, this.throttle + this.stabEnv * 0.34);
      const boostNorm = Math.min(1.25, this.boost / 1.35);
      const rough = Math.max(0, 1 - (rpm - 750) / 1350);

      // Perspektif kazançları (ön/üst/kesitte mekanik & emme öne çıkar; arkada egzoz/turbo/crackle)
      const frontAmt = 1 - this.exhaustFacing;
      const mechView = (0.38 + 0.62 * this.closeness) * (0.55 + 0.45 * frontAmt + 0.55 * this.cutaway);
      const exhView = (0.45 + 0.55 * this.exhaustFacing) * (0.65 + 0.35 * this.closeness);

      this.jit += (this.rnd() - this.jit) * invSr * 16;
      const instRpm = rpm * (1 + this.jit * 0.025 * rough);
      const dTheta = instRpm * 6 * invSr;
      let theta = this.theta + dTheta;
      if (theta >= 720) theta -= 720;
      this.theta = theta;

      const w0 = this.rnd();
      const w1 = this.rnd();

      // 8 silindir GDI enjeksiyon tıklaması + parmak külbütör dokusu
      let gdiSum = 0;
      for (let c = 0; c < this.nCyl; c++) {
        const cyl = this.cyls[c];
        let psi = theta - cyl.fire;
        if (psi < 0) psi += 720;
        this.sinceFire[c] += dTheta;
        if (this.prevPsi[c] > 600 && psi < 120 && this.sinceFire[c] > 360) {
          this.sinceFire[c] = 0;
          if (this.running > 0.2) {
            this.gdiEnv[c] = (0.65 + 0.35 * effLoad) * this.cylGain[c];
            this.gdiPh[c] = 0;
          }
          if (this.limiter && this.running > 0.5 && Math.abs(this.rnd()) < 0.28) {
            if (cyl.bank) this.popEnv1 = Math.min(1.0, this.popEnv1 + 0.52);
            else this.popEnv0 = Math.min(1.0, this.popEnv0 + 0.52);
          }
        }
        this.prevPsi[c] = psi;
        if (this.gdiEnv[c] > 0.004) {
          this.gdiPh[c] += pi2 * (2850 + c * 230) * invSr;
          const s = Math.sin(this.gdiPh[c]) + 0.42 * Math.sin(this.gdiPh[c] * 1.79);
          gdiSum += s * this.gdiEnv[c];
          this.gdiEnv[c] *= 1 - invSr * 2400;
        }
      }
      const gdiGain = 0.036 * (1 - 0.68 * rpmNorm) * mechView * this.running;
      const gdiSig = gdiSum * gdiGain;

      // Düz krank harmonik köprü (950-1850 geçişi ve 5600-8000 redline çığlığında döngü tekrarını kırar)
      const f4 = rpm * 0.066666667;
      this.f4Ph += pi2 * f4 * (1 + 0.003 * this.jit) * invSr;
      if (this.f4Ph > pi2) this.f4Ph -= pi2;
      const lowGap = rpm > 900 && rpm < 1950 ? Math.sin(((rpm - 900) / 1050) * pi) : 0;
      const hiGlue = rpm > 5400 ? Math.min(1, (rpm - 5400) / 2200) : 0;
      const glueW = (lowGap * 0.038 + hiGlue * 0.088 * (0.45 + 0.55 * effLoad)) * this.running * exhView;
      const glueWave = (
        Math.sin(this.f4Ph) * 0.40 +
        Math.sin(this.f4Ph * 2) * 0.48 +
        Math.sin(this.f4Ph * 3) * 0.34 +
        Math.sin(this.f4Ph * 4) * 0.16
      ) * glueW;

      // Karbon emme plenumu Helmholtz homurtusu (gaz tepkisi ve tam gazda öne çıkar)
      const inSrc0 = Math.sin(this.f4Ph) * 0.55 + w0 * 0.45;
      const inSrc1 = Math.sin(this.f4Ph * 1.003) * 0.55 + w1 * 0.45;
      this.inL0 += inF * this.inB0;
      this.inB0 += inF * (inSrc0 - this.inL0 - 0.52 * this.inB0);
      this.inL1 += inF * this.inB1;
      this.inB1 += inF * (inSrc1 - this.inL1 - 0.52 * this.inB1);
      const inGain = (0.045 * effThr + 0.095 * this.stabEnv) * (0.45 + 0.55 * rpmNorm) * (0.65 + 0.35 * frontAmt) * this.running;

      // Gaz bırakmada vakumlu motor freni rezonansı + keskin Inconel overrun çıtırtıları
      const coastTarget = (this.running > 0.5 && this.throttle < 0.09 && rpm > 1800) ? Math.min(1, (rpm - 1800) / 3800) : 0;
      this.coastEnv += (coastTarget - this.coastEnv) * invSr * 5.0;
      this.brkL += brkF * this.brkB;
      this.brkB += brkF * (Math.sin(this.f4Ph) * 0.65 + w0 * 0.35 - this.brkL - 0.44 * this.brkB);
      const coastSig = this.brkB * this.coastEnv * 0.065 * exhView;

      if (this.overrunEnv > 0.006) {
        this.overrunEnv *= 1 - invSr * 1.35;
        if (this.throttle < 0.10 && rpm > 2000 && this.running > 0.5 && this.crackleCool <= 0) {
          if (Math.abs(this.rnd()) < 0.014 * this.overrunEnv * (0.5 + rpmNorm)) {
            const side = this.rnd() > 0 ? 1 : 0;
            const amp = 0.40 + Math.abs(this.rnd()) * 0.58;
            if (side) this.popEnv1 = Math.min(1.1, this.popEnv1 + amp);
            else this.popEnv0 = Math.min(1.1, this.popEnv0 + amp);
            this.crackleCool = 0.028 + Math.abs(this.rnd()) * 0.095;
          }
        }
      }
      let crk0 = 0, crk1 = 0;
      if (this.popEnv0 > 0.002) {
        this.crkL0 += crkF * this.crkB0;
        this.crkB0 += crkF * (w0 - this.crkL0 - 0.45 * this.crkB0);
        this.popLp0 += (w0 - this.popLp0) * 0.18;
        crk0 = this.popEnv0 * (this.popLp0 * 0.72 + this.crkB0 * 0.85) * 0.24 * exhView;
        this.popEnv0 *= 1 - invSr * 48;
      }
      if (this.popEnv1 > 0.002) {
        this.crkL1 += crkF * this.crkB1;
        this.crkB1 += crkF * (w1 - this.crkL1 - 0.45 * this.crkB1);
        this.popLp1 += (w1 - this.popLp1) * 0.18;
        crk1 = this.popEnv1 * (this.popLp1 * 0.72 + this.crkB1 * 0.85) * 0.24 * exhView;
        this.popEnv1 *= 1 - invSr * 48;
      }

      // Zamanlama zinciri & DOHC eksantrik ince mekanik uğultusu
      const camFreq = 260 + rpm * 0.145;
      this.camWhirPh += pi2 * camFreq * invSr;
      if (this.camWhirPh > pi2) this.camWhirPh -= pi2;
      const camSig = Math.sin(this.camWhirPh) * 0.006 * this.running * (0.25 + 0.75 * rpmNorm) * mechView;

      // Gerçek stereo çift IHI turbo aero-ıslık + mikro FM pervane harmonisi (ayrık L/R)
      const bSq = boostNorm * boostNorm;
      this.tbpL0 += tbpF0 * this.tbpB0;
      this.tbpB0 += tbpF0 * (w0 - this.tbpL0 - 0.07 * this.tbpB0);
      this.tbpL1 += tbpF1 * this.tbpB1;
      this.tbpB1 += tbpF1 * (w1 - this.tbpL1 - 0.07 * this.tbpB1);
      this.impPh0 += pi2 * tbFreq0 * (1 + 0.007 * w0) * invSr;
      if (this.impPh0 > pi2) this.impPh0 -= pi2;
      this.impPh1 += pi2 * tbFreq1 * (1 + 0.007 * w1) * invSr;
      if (this.impPh1 > pi2) this.impPh1 -= pi2;
      const tbAir = 0.044 * bSq * alive;
      const tbTone = 0.0075 * bSq * boostNorm * alive;
      const turboL = this.tbpB0 * tbAir + Math.sin(this.impPh0) * tbTone;
      const turboR = this.tbpB1 * tbAir + Math.sin(this.impPh1) * tbTone;

      // Çoklu darbeli kompresör dalgalanması (pssh-tu-tu diverter tahliyesi)
      let divL = 0, divR = 0;
      if (this.divEnv > 0.003) {
        this.divL0 += divF0 * this.divB0;
        this.divB0 += divF0 * (w0 - this.divL0 - 0.34 * this.divB0);
        this.divL1 += divF1 * this.divB1;
        this.divB1 += divF1 * (w1 - this.divL1 - 0.34 * this.divB1);
        this.divPh += pi2 * 21 * invSr;
        const flutter = 0.55 + 0.45 * Math.sin(this.divPh);
        const dg = this.divEnv * flutter * 0.22;
        divL = this.divB0 * dg;
        divR = this.divB1 * dg;
        this.divEnv *= 1 - invSr * 6.8;
      }

      // YASA MGU-K aksiyal akılı hibrit elektrik motoru
      const mguFreq = 185 + rpm * 0.245;
      this.mguPh += pi2 * mguFreq * invSr;
      if (this.mguPh > pi2) this.mguPh -= pi2;
      const mguGain = 0.010 * this.running * (0.25 + 0.75 * effLoad) * Math.min(1, rpm / 1500) * (0.7 + 0.3 * this.cutaway);
      const mguSig = (Math.sin(this.mguPh) + 0.28 * Math.sin(this.mguPh * 2)) * mguGain;

      // Motor kapatma sönümleme (kompresyon vuruntuları)
      let shutSig = 0;
      if (this.shutEnv > 0.004) {
        this.shutLp += (w0 - this.shutLp) * 0.06;
        const fS = Math.max(8, rpm * 0.066);
        this.shutPh += pi2 * fS * invSr;
        const chug = Math.max(0, Math.sin(this.shutPh));
        shutSig = (chug * chug * 0.14 + this.shutLp * 0.08) * this.shutEnv;
        this.shutEnv *= 1 - invSr * 1.9;
      }

      const common = gdiSig + glueWave + coastSig + camSig + mguSig + shutSig;
      const panL = Math.min(1.15, Math.max(0.65, 1 - this.pan));
      const panR = Math.min(1.15, Math.max(0.65, 1 + this.pan));
      L[i] = this.fastTanh((common + this.inB0 * inGain + crk0 + turboL + divL) * panL) * 0.78;
      R[i] = this.fastTanh((common + this.inB1 * inGain + crk1 + turboR + divR) * panR) * 0.78;
    }
  }
}

// AudioWorklet: v3 kesirli gecikmeli fiziksel-akustik dalga kılavuzu sentezi (yedek/karşılaştırma kipi)
class SF90PhysicsDSP {
  constructor(sr, opts) {
    this.sr = sr;
    this.invSr = 1 / sr;
    this.redline = opts.redline || 8000;
    this.idle = opts.idle || 900;
    this.evo = opts.evo ?? 130;
    this.evc = opts.evc ?? 375;
    this.ivo = opts.ivo ?? 345;
    this.ivc = opts.ivc ?? 590;
    this.cyls = opts.cyls || [];
    this.nCyl = this.cyls.length || 8;

    this.theta = 0;
    this.rpm = 0;
    this.load = 0;
    this.throttle = 0;
    this.boost = 0;
    this.turboRpm = 0;
    this.vvtE = 0;
    this.vvtI = 0;
    this.pEvo = 2.8;
    this.running = 0;
    this.limiter = 0;
    this.exhaustFacing = 0.5;
    this.closeness = 0.55;
    this.cutaway = 0;
    this.pan = 0;

    this.tRpm = 0;
    this.tLoad = 0;
    this.tThrottle = 0;
    this.tBoost = 0;
    this.tTurboRpm = 0;
    this.tVvtE = 0;
    this.tVvtI = 0;
    this.tPEvo = 2.8;
    this.tRunning = 0;
    this.tLimiter = 0;
    this.tExhaustFacing = 0.5;
    this.tCloseness = 0.55;
    this.tCutaway = 0;
    this.tPan = 0;

    this.prevRunning = 0;
    this.prevThrottle = 0;
    this.prevLoad = 0;
    this.startFlare = 0;
    this.stabEnv = 0;
    this.shutEnv = 0;
    this.shutPh = 0;
    this.overrunEnergy = 0;
    this.popCooldown = 0;
    this.diverterEnv = 0;
    this.diverterCool = 0;
    this.diverterPh = 0;
    this.limCounter = 0;
    this.jit = 0;
    this.seed = 0x154fa90;
    this.cExhSmooth = 530;

    this.cylEnergy = new Float32Array(8).fill(1);
    this.cylJitter = new Float32Array(8);
    this.cylCut = new Uint8Array(8);
    this.sinceFire = new Float32Array(8).fill(720);
    this.cylGain = new Float32Array([1.06, 0.91, 1.08, 0.94, 0.95, 1.07, 0.92, 1.02]);
    this.prevPsi = new Float32Array(8);
    for (let c = 0; c < this.nCyl; c++) {
      this.prevPsi[c] = ((0 - this.cyls[c].fire) % 720 + 720) % 720;
    }
    this.prevMdot = new Float32Array(8);
    this.dmdotLp = new Float32Array(8);
    this.prevInMdot = new Float32Array(8);
    this.gdiEnv = new Float32Array(8);
    this.gdiPh = new Float32Array(8);

    // Ön-ayrılmış kesirli gecikme dizisi (sıfır GC)
    this.rMask = 255;
    this.rBufs = Array.from({ length: 8 }, () => new Float32Array(256));
    this.runnerLens = new Float32Array([0.50, 0.535, 0.515, 0.55, 0.52, 0.555, 0.505, 0.54]);
    this.rDelays = new Float32Array(8);
    this.rIdx = 0;

    this.tMask = 511;
    this.tBuf0 = new Float32Array(512);
    this.tBuf1 = new Float32Array(512);
    this.tIdx = 0;

    this.jetLp0 = 0; this.jetLp0b = 0; this.jetHp0 = 0;
    this.jetLp1 = 0; this.jetLp1b = 0; this.jetHp1 = 0;
    this.plumeLp0 = 0; this.plumeHp0 = 0;
    this.plumeLp1 = 0; this.plumeHp1 = 0;

    this.colRef0 = 0; this.colRef1 = 0;
    this.colDcX0 = 0; this.colDcY0 = 0;
    this.colDcX1 = 0; this.colDcY1 = 0;
    this.turbLp0 = 0; this.turbLp1 = 0;
    this.tailLp0 = 0; this.tailLp1 = 0;
    this.prevT0 = 0; this.prevT1 = 0;
    this.prevHdr0 = 0; this.prevHdr1 = 0;
    this.viscLp0 = 0; this.viscLp0b = 0;
    this.viscLp1 = 0; this.viscLp1b = 0;
    this.outDcX0 = 0; this.outDcY0 = 0;
    this.outDcX1 = 0; this.outDcY1 = 0;

    this.mufL0 = 0; this.mufB0 = 0; this.mufL1 = 0; this.mufB1 = 0;
    this.midL0 = 0; this.midB0 = 0; this.midL1 = 0; this.midB1 = 0;
    this.ht1L0 = 0; this.ht1B0 = 0; this.ht1L1 = 0; this.ht1B1 = 0;
    this.ht2L0 = 0; this.ht2B0 = 0; this.ht2L1 = 0; this.ht2B1 = 0;
    this.inL0 = 0; this.inB0 = 0; this.inL1 = 0; this.inB1 = 0;
    this.blkL = 0; this.blkB = 0; // blok yanma radyasyon formantı (~720 Hz)

    this.popEnv = new Float32Array(2);
    this.popLp = new Float32Array(2);
    this.popB = new Float32Array(2);
    this.popS = new Float32Array(2);

    this.tbpL0 = 0; this.tbpB0 = 0;
    this.tbpL1 = 0; this.tbpB1 = 0;
    this.divL = 0; this.divB = 0;
    this.impPh0 = 0; this.impPh1 = 0;
    this.mguPh = 0;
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
    if (m.exhaustFacing !== undefined) this.tExhaustFacing = Math.max(0, Math.min(1, m.exhaustFacing));
    if (m.closeness !== undefined) this.tCloseness = Math.max(0, Math.min(1, m.closeness));
    if (m.cutaway !== undefined) this.tCutaway = Math.max(0, Math.min(1, m.cutaway));
    if (m.pan !== undefined) this.tPan = Math.max(-0.5, Math.min(0.5, m.pan));

    if (this.tRunning && !this.prevRunning) {
      this.startFlare = 1.0;
    } else if (!this.tRunning && this.prevRunning) {
      this.shutEnv = 1.0;
      this.shutPh = 0;
    }
    this.prevRunning = this.tRunning;

    const dThr = this.tThrottle - this.prevThrottle;
    if (this.tRunning && dThr > 0.05) {
      this.stabEnv = Math.min(1.0, this.stabEnv + dThr * 1.45);
    }
    if (this.tRunning && this.tRpm > 2400 && dThr < -0.07) {
      this.overrunEnergy = Math.min(1.0, this.overrunEnergy + (-dThr) * 1.45);
    }
    if ((this.prevLoad - this.tLoad) > 0.055 && this.tBoost > 0.34 && this.diverterCool <= 0) {
      this.diverterEnv = Math.min(1.15, (this.tBoost / 1.35) * 1.05);
      this.diverterPh = 0;
      this.diverterCool = 0.36;
    }

    this.prevThrottle = this.tThrottle;
    this.prevLoad = this.tLoad;
  }

  rnd() {
    let x = this.seed | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.seed = x;
    return (x >>> 0) * 4.656612875245797e-10 - 1;
  }

  fastTanh(x) {
    if (x > 3) return 1;
    if (x < -3) return -1;
    const x2 = x * x;
    return x * (27 + x2) / (27 + 9 * x2);
  }

  render(L, R, len) {
    const sr = this.sr;
    const invSr = this.invSr;
    const redline = this.redline;
    const smoothFast = 1 - Math.exp(-invSr / 0.015);
    const smoothSlow = 1 - Math.exp(-invSr / 0.042);
    const rMask = this.rMask;
    const tMask = this.tMask;
    const rDelays = this.rDelays;
    const evoBase = this.evo;
    const evcBase = this.evc;
    const ivoBase = this.ivo;
    const ivcBase = this.ivc;
    const pi = 3.141592653589793;
    const pi2 = 6.283185307179586;
    const deg2rad = 0.017453292519943295;

    const rpmRef = Math.max(60, this.rpm);
    const rpmNormB = Math.min(1.06, rpmRef / redline);
    const loadRef = Math.min(1, this.load + this.startFlare * 0.45);
    const thrRef = Math.min(1, this.throttle + this.startFlare * 0.35);
    const boostNormB = Math.min(1.25, this.boost / 1.35);

    // Yumuşatılmış egzoz ses hızı + kesirli gecikme (sıfır zipper gürültüsü!)
    const cExhTarget = 510 + 190 * (0.38 * rpmNormB + 0.62 * loadRef);
    this.cExhSmooth += (cExhTarget - this.cExhSmooth) * 0.25;
    const cExh = this.cExhSmooth;
    for (let c = 0; c < 8; c++) {
      let d = (this.runnerLens[c] / cExh) * sr;
      if (d < 8) d = 8;
      else if (d > 240) d = 240;
      rDelays[c] = d;
    }

    let tDel0 = (1.04 / (cExh * 0.78)) * sr;
    if (tDel0 < 14) tDel0 = 14; else if (tDel0 > 480) tDel0 = 480;
    const tDel0I = tDel0 | 0, tDel0F = tDel0 - tDel0I;
    let tDel1 = (1.15 / (cExh * 0.78)) * sr;
    if (tDel1 < 14) tDel1 = 14; else if (tDel1 > 480) tDel1 = 480;
    const tDel1I = tDel1 | 0, tDel1F = tDel1 - tDel1I;

    const clampF = f => Math.min(sr * 0.22, f);
    const mufF = 2 * Math.sin(pi * clampF(98 + 48 * rpmNormB) * invSr);
    const midF = 2 * Math.sin(pi * clampF(380 + 220 * rpmNormB) * invSr);
    const ht1F = 2 * Math.sin(pi * clampF(1120 + 460 * rpmNormB) * invSr);
    const ht2F = 2 * Math.sin(pi * clampF(2200 + 860 * rpmNormB) * invSr);
    const inF = 2 * Math.sin(pi * clampF(230 + 220 * thrRef + 160 * rpmNormB) * invSr);
    const blkF = 2 * Math.sin(pi * clampF(680 + 180 * rpmNormB) * invSr);
    const popF = 2 * Math.sin(pi * clampF(1500 + 900 * rpmNormB) * invSr);

    const turboFreq0 = clampF(1450 + this.turboRpm * 0.026);
    const turboFreq1 = clampF(turboFreq0 * 1.012);
    const tbpF0 = 2 * Math.sin(pi * turboFreq0 * invSr);
    const tbpF1 = 2 * Math.sin(pi * turboFreq1 * invSr);
    const divF = 2 * Math.sin(pi * clampF(1850 + boostNormB * 1050) * invSr);

    const viscC = 1 - Math.exp(-pi2 * (3400 + 2200 * rpmNormB + 900 * loadRef) * invSr);
    const jetC = 1 - Math.exp(-pi2 * (2100 + 1800 * rpmNormB + 750 * loadRef) * invSr);
    const dLpC = 1 - Math.exp(-pi2 * (3400 + 2400 * rpmNormB) * invSr);
    const plumeC = 1 - Math.exp(-pi2 * (260 + 220 * rpmNormB) * invSr);
    const turbCut = 1 - Math.exp(-pi2 * (640 + 980 * rpmNormB) * invSr);

    const dtScale = (48000 * invSr) * (13.0 / Math.pow(Math.max(700, rpmRef) / 1000, 0.92));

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
      this.exhaustFacing += (this.tExhaustFacing - this.exhaustFacing) * smoothSlow;
      this.closeness += (this.tCloseness - this.closeness) * smoothSlow;
      this.cutaway += (this.tCutaway - this.cutaway) * smoothSlow;
      this.pan += (this.tPan - this.pan) * smoothSlow;

      if (this.startFlare > 0.0005) this.startFlare *= 1 - invSr * 2.5;
      else this.startFlare = 0;
      if (this.stabEnv > 0.0005) this.stabEnv *= 1 - invSr * 8.5;
      else this.stabEnv = 0;
      if (this.diverterCool > 0) this.diverterCool -= invSr;

      const rpm = this.rpm;
      const alive = rpm < 260 ? rpm / 260 : 1;
      if (alive < 0.0005 && this.shutEnv < 0.002) {
        L[i] = 0;
        R[i] = 0;
        continue;
      }

      const rpmNorm = Math.min(1.06, rpm / redline);
      const effLoad = Math.min(1, this.load + this.startFlare * 0.50 + this.stabEnv * 0.22);
      const effThr = Math.min(1, this.throttle + this.startFlare * 0.38 + this.stabEnv * 0.30);
      const boostNorm = Math.min(1.25, this.boost / 1.35);
      const valveOpen = Math.max(0, Math.min(1, (rpmNorm - 0.24) * 1.80 + (effLoad - 0.34) * 1.15));

      const rough = Math.max(0, 1 - (rpm - 750) / 1400);
      this.jit += (this.rnd() - this.jit) * invSr * 14;
      const instRpm = rpm * (1 + this.jit * 0.036 * rough + 0.018 * rough * Math.sin(this.theta * 0.06981317));

      const dTheta = instRpm * 6 * invSr;
      let theta = this.theta + dTheta;
      if (theta >= 720) theta -= 720;
      this.theta = theta;

      const w0 = this.rnd();
      const w1 = this.rnd();
      this.jetLp0 += (w0 - this.jetLp0) * jetC;
      this.jetLp0b += (this.jetLp0 - this.jetLp0b) * jetC;
      this.jetHp0 += (this.jetLp0b - this.jetHp0) * 0.04;
      const jetAc0 = (this.jetLp0b - this.jetHp0) * 2.6;

      this.jetLp1 += (w1 - this.jetLp1) * jetC;
      this.jetLp1b += (this.jetLp1 - this.jetLp1b) * jetC;
      this.jetHp1 += (this.jetLp1b - this.jetHp1) * 0.04;
      const jetAc1 = (this.jetLp1b - this.jetHp1) * 2.6;

      this.plumeLp0 += (w0 - this.plumeLp0) * plumeC;
      this.plumeHp0 += (this.plumeLp0 - this.plumeHp0) * 0.01;
      const plumeAc0 = (this.plumeLp0 - this.plumeHp0) * 3.8;

      this.plumeLp1 += (w1 - this.plumeLp1) * plumeC;
      this.plumeHp1 += (this.plumeLp1 - this.plumeHp1) * 0.01;
      const plumeAc1 = (this.plumeLp1 - this.plumeHp1) * 3.8;

      const blowRiseDeg = 3.4 + 2.2 * rpmNorm;
      const blowFallDeg = 22.0 - 5.5 * rpmNorm;
      const pNorm = Math.max(0.45, Math.min(2.6, (this.pEvo - 1.0) / 4.2));
      const pScale = (0.85 + 0.52 * pNorm + 0.48 * effLoad + 0.28 * boostNorm) * (0.18 + 0.82 * this.running);

      const evo = evoBase + this.vvtE * 0.35;
      const evc = evcBase + this.vvtE * 0.35;
      const ivo = ivoBase + this.vvtI * 0.35;
      const ivc = ivcBase + this.vvtI * 0.35;
      const invInSpan = 1 / Math.max(120, ivc - ivo);

      let sumB0 = 0, sumB1 = 0, inExc0 = 0, inExc1 = 0, mechSum = 0, combSum = 0;

      for (let c = 0; c < this.nCyl; c++) {
        const cyl = this.cyls[c];
        let psi = theta - cyl.fire + this.cylJitter[c];
        if (psi < 0) psi += 720;
        else if (psi >= 720) psi -= 720;

        this.sinceFire[c] += dTheta;
        if (this.prevPsi[c] > 600 && psi < 120 && this.sinceFire[c] > 360) {
          this.sinceFire[c] = 0;
          this.cylJitter[c] = this.rnd() * (0.55 + 2.3 * rough);
          this.cylEnergy[c] = 1 + this.rnd() * (0.055 + 0.13 * rough);
          if (this.running > 0.25) {
            this.gdiEnv[c] = 0.75 + 0.35 * effLoad;
            this.gdiPh[c] = 0;
          }
          if (this.limiter && this.running > 0.5) {
            this.limCounter = (this.limCounter + 1) | 0;
            const cut = (this.limCounter % 3 !== 0) || (this.limCounter % 7 === 0);
            this.cylCut[c] = cut ? 1 : 0;
            if (cut && Math.abs(this.rnd()) < 0.36) {
              this.popEnv[cyl.bank] = Math.min(1.12, this.popEnv[cyl.bank] + 0.60);
            }
          } else {
            this.cylCut[c] = 0;
          }
        }
        this.prevPsi[c] = psi;

        if (psi < 45 && !this.cylCut[c] && this.running > 0.2) {
          const cb = psi / 45;
          combSum += (1 - cb) * (1 - cb) * effLoad * this.cylEnergy[c];
        }

        if (this.gdiEnv[c] > 0.004) {
          this.gdiPh[c] += pi2 * (2650 + c * 215) * invSr;
          mechSum += (Math.sin(this.gdiPh[c]) + 0.45 * Math.sin(this.gdiPh[c] * 1.73)) * this.gdiEnv[c];
          this.gdiEnv[c] *= 1 - invSr * 2100;
        }

        let mdot = 0;
        if (psi >= evo && psi <= evc) {
          const dEvo = psi - evo;
          if (!this.cylCut[c] && this.running > 0.06) {
            const u = dEvo / blowRiseDeg;
            const blow = (1 - Math.exp(-u * u)) * Math.exp(-dEvo / blowFallDeg) * pScale * this.cylEnergy[c];
            const scavU = (dEvo - blowFallDeg * 1.85) / (blowFallDeg * 0.65);
            const scav = -0.24 * Math.exp(-scavU * scavU) * pScale * this.cylEnergy[c];
            let pump = 0;
            if (psi >= 180 && psi <= 360) {
              const sp = Math.sin((psi - 180) * deg2rad);
              pump = sp * Math.sqrt(sp) * (0.24 + 0.14 * effLoad);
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
        const jetN = bank ? jetAc1 : jetAc0;
        const posFlow = mdot > 0 ? mdot : 0;
        // Hızlı cebirsel posFlow^0.85 yaklaşımı
        const pfShape = posFlow > 0 ? posFlow / (0.12 + posFlow) * (0.12 + posFlow) * (0.86 + 0.14 * Math.sqrt(posFlow)) : 0;
        const turb = jetN * pfShape * (0.26 + 0.44 * effLoad) * (0.45 + 0.55 * rpmNorm);

        const uAc = mdot * (1.20 - 0.18 * rpmNorm) + this.dmdotLp[c] * (0.85 + 0.65 * effLoad) + turb;

        // Lineer kesirli gecikme interpolasyonu
        const rb = this.rBufs[c];
        const d = rDelays[c];
        const di = d | 0;
        const df = d - di;
        const idx0 = (this.rIdx - di) & rMask;
        const idx1 = (idx0 - 1) & rMask;
        const delayed = rb[idx0] + (rb[idx1] - rb[idx0]) * df;

        const colRef = bank ? this.colRef1 : this.colRef0;
        rb[this.rIdx] = uAc - colRef * 0.16;

        if (bank) sumB1 += delayed;
        else sumB0 += delayed;

        let inM = 0;
        if (psi >= ivo && psi <= ivc) {
          const si = Math.sin(pi * (psi - ivo) * invInSpan);
          inM = si * Math.sqrt(Math.sqrt(si > 0 ? si : 0)) * (0.22 + 0.78 * effThr);
        }
        const dIn = (inM - this.prevInMdot[c]) * dtScale * 0.42;
        this.prevInMdot[c] = inM;
        const inSig = -(dIn + inM * 0.35);
        if (bank) inExc1 += inSig;
        else inExc0 += inSig;
      }

      this.rIdx = (this.rIdx + 1) & rMask;

      if (this.overrunEnergy > 0.005) {
        this.overrunEnergy *= 1 - invSr * 1.25;
        this.popCooldown -= invSr;
        if (this.throttle < 0.11 && rpm > 2100 && this.running > 0.5 && this.popCooldown <= 0) {
          if (Math.abs(this.rnd()) < 0.024 * this.overrunEnergy * (0.45 + rpmNorm)) {
            const side = this.rnd() > 0 ? 1 : 0;
            this.popEnv[side] = Math.min(1.18, this.popEnv[side] + 0.58 + Math.abs(this.rnd()) * 0.56);
            this.popCooldown = 0.036 + Math.abs(this.rnd()) * 0.115;
          }
        }
      }
      for (let b = 0; b < 2; b++) {
        if (this.popEnv[b] > 0.002) {
          const wn = b ? w1 : w0;
          this.popLp[b] += (wn - this.popLp[b]) * 0.14;
          this.popS[b] += popF * this.popB[b];
          this.popB[b] += popF * (wn - this.popS[b] - 0.48 * this.popB[b]);
          const popSig = this.popEnv[b] * (this.popLp[b] * 1.25 + this.popB[b] * 0.95);
          if (b) sumB1 += popSig;
          else sumB0 += popSig;
          this.popEnv[b] *= 1 - invSr * 40;
        }
      }

      const ac0 = sumB0 - this.colDcX0 + 0.994 * this.colDcY0;
      this.colDcX0 = sumB0; this.colDcY0 = ac0;
      const ac1 = sumB1 - this.colDcX1 + 0.994 * this.colDcY1;
      this.colDcX1 = sumB1; this.colDcY1 = ac1;

      this.colRef0 += (ac0 * 0.22 - this.colRef0) * 0.30;
      this.colRef1 += (ac1 * 0.22 - this.colRef1) * 0.30;

      const drv = 0.72 + 0.88 * effLoad + 0.32 * boostNorm;
      const dh0 = ac0 - this.prevHdr0; this.prevHdr0 = ac0;
      const dh1 = ac1 - this.prevHdr1; this.prevHdr1 = ac1;
      const hdr0 = this.fastTanh((ac0 + 0.52 * (0.35 + effLoad) * ac0 * dh0 + 0.26 * (ac0 * ac0 - 0.12)) * drv);
      const hdr1 = this.fastTanh((ac1 + 0.52 * (0.35 + effLoad) * ac1 * dh1 + 0.26 * (ac1 * ac1 - 0.12)) * drv);

      this.turbLp0 += (hdr0 - this.turbLp0) * turbCut;
      this.turbLp1 += (hdr1 - this.turbLp1) * turbCut;

      const post0 = this.turbLp0 * (1.08 - 0.30 * valveOpen) + hdr0 * (0.30 + 0.78 * valveOpen);
      const post1 = this.turbLp1 * (1.08 - 0.30 * valveOpen) + hdr1 * (0.30 + 0.78 * valveOpen);

      const x0 = post0 * 0.62 + post1 * 0.38;
      const x1 = post1 * 0.62 + post0 * 0.38;

      // Kesirli gecikmeli egzoz ucu dalga kılavuzu
      const ti0a = (this.tIdx - tDel0I) & tMask, ti0b = (ti0a - 1) & tMask;
      const td0 = this.tBuf0[ti0a] + (this.tBuf0[ti0b] - this.tBuf0[ti0a]) * tDel0F;
      const ti1a = (this.tIdx - tDel1I) & tMask, ti1b = (ti1a - 1) & tMask;
      const td1 = this.tBuf1[ti1a] + (this.tBuf1[ti1b] - this.tBuf1[ti1a]) * tDel1F;

      this.tailLp0 += (td0 - this.tailLp0) * 0.28;
      this.tailLp1 += (td1 - this.tailLp1) * 0.28;
      const tw0 = this.fastTanh(x0 - this.tailLp0 * 0.26);
      const tw1 = this.fastTanh(x1 - this.tailLp1 * 0.26);
      this.tBuf0[this.tIdx] = tw0;
      this.tBuf1[this.tIdx] = tw1;
      this.tIdx = (this.tIdx + 1) & tMask;

      const rad0 = tw0 * 0.58 + (tw0 - this.prevT0) * 1.05;
      const rad1 = tw1 * 0.58 + (tw1 - this.prevT1) * 1.05;
      this.prevT0 = tw0; this.prevT1 = tw1;

      this.mufL0 += mufF * this.mufB0;
      this.mufB0 += mufF * (tw0 - this.mufL0 - 0.65 * this.mufB0);
      this.mufL1 += mufF * this.mufB1;
      this.mufB1 += mufF * (tw1 - this.mufL1 - 0.65 * this.mufB1);

      this.midL0 += midF * this.midB0;
      this.midB0 += midF * (x0 - this.midL0 - 0.54 * this.midB0);
      this.midL1 += midF * this.midB1;
      this.midB1 += midF * (x1 - this.midL1 - 0.54 * this.midB1);

      this.ht1L0 += ht1F * this.ht1B0;
      this.ht1B0 += ht1F * (hdr0 - this.ht1L0 - 0.38 * this.ht1B0);
      this.ht1L1 += ht1F * this.ht1B1;
      this.ht1B1 += ht1F * (hdr1 - this.ht1L1 - 0.38 * this.ht1B1);

      this.ht2L0 += ht2F * this.ht2B0;
      this.ht2B0 += ht2F * (hdr0 - this.ht2L0 - 0.42 * this.ht2B0);
      this.ht2L1 += ht2F * this.ht2B1;
      this.ht2B1 += ht2F * (hdr1 - this.ht2L1 - 0.42 * this.ht2B1);

      const htMix = (0.14 + 0.58 * valveOpen) * (0.35 + 0.65 * effLoad);
      const plumeGain = (0.04 + 0.18 * effLoad + 0.15 * rpmNorm) * (0.35 + 0.65 * effLoad);
      const exRawL = rad0 + this.mufB0 * 0.45 + this.midB0 * 0.30 + (this.ht1B0 * 0.72 + this.ht2B0 * 0.58) * htMix + plumeAc0 * plumeGain;
      const exRawR = rad1 + this.mufB1 * 0.45 + this.midB1 * 0.30 + (this.ht1B1 * 0.72 + this.ht2B1 * 0.58) * htMix + plumeAc1 * plumeGain;

      this.viscLp0 += (exRawL - this.viscLp0) * viscC;
      this.viscLp0b += (this.viscLp0 - this.viscLp0b) * viscC;
      this.viscLp1 += (exRawR - this.viscLp1) * viscC;
      this.viscLp1b += (this.viscLp1 - this.viscLp1b) * viscC;

      // Motor bloğu yanma radyasyon formantı (kesit/ön bakışta belirginleşir)
      this.blkL += blkF * this.blkB;
      this.blkB += blkF * (combSum - this.blkL - 0.55 * this.blkB);
      const mechView = (0.5 + 0.5 * (1 - this.exhaustFacing) + 0.55 * this.cutaway) * (0.65 + 0.35 * this.closeness);
      const exhView = (0.62 + 0.38 * this.exhaustFacing) * (0.7 + 0.3 * this.closeness);

      this.inL0 += inF * this.inB0;
      this.inB0 += inF * (inExc0 - this.inL0 - 0.50 * this.inB0);
      this.inL1 += inF * this.inB1;
      this.inB1 += inF * (inExc1 - this.inL1 - 0.50 * this.inB1);
      const inMix = (0.13 + 0.14 * this.stabEnv) * effThr * (0.45 + 0.55 * rpmNorm) * (0.72 + 0.28 * (1 - this.exhaustFacing));

      const mechIdleGain = 0.088 * (1 - 0.70 * rpmNorm) * (0.25 + 0.75 * this.running) * mechView;
      const mechSig = mechSum * mechIdleGain + this.blkB * 0.065 * mechView;

      const bSq = boostNorm * boostNorm;
      this.tbpL0 += tbpF0 * this.tbpB0;
      this.tbpB0 += tbpF0 * (w0 - this.tbpL0 - 0.065 * this.tbpB0);
      this.tbpL1 += tbpF1 * this.tbpB1;
      this.tbpB1 += tbpF1 * (w1 - this.tbpL1 - 0.065 * this.tbpB1);
      this.impPh0 += pi2 * turboFreq0 * (1 + 0.008 * jetAc0) * invSr;
      if (this.impPh0 > pi2) this.impPh0 -= pi2;
      this.impPh1 += pi2 * turboFreq1 * (1 + 0.008 * jetAc1) * invSr;
      if (this.impPh1 > pi2) this.impPh1 -= pi2;
      const turboL = (this.tbpB0 * 0.042 * bSq + Math.sin(this.impPh0) * 0.011 * bSq * boostNorm) * alive;
      const turboR = (this.tbpB1 * 0.042 * bSq + Math.sin(this.impPh1) * 0.011 * bSq * boostNorm) * alive;

      let divSig = 0;
      if (this.diverterEnv > 0.003) {
        this.divL += divF * this.divB;
        this.divB += divF * (w0 - this.divL - 0.36 * this.divB);
        this.diverterPh += pi2 * 24 * invSr;
        divSig = this.divB * this.diverterEnv * (0.68 + 0.32 * Math.sin(this.diverterPh)) * 0.24;
        this.diverterEnv *= 1 - invSr * 7.8;
      }

      const mguFreq = 185 + rpm * 0.245;
      this.mguPh += pi2 * mguFreq * invSr;
      if (this.mguPh > pi2) this.mguPh -= pi2;
      const mguSig = (Math.sin(this.mguPh) + 0.30 * Math.sin(this.mguPh * 2)) * 0.010 * this.running * (0.25 + 0.75 * effLoad) * Math.min(1, rpm / 1600);

      let shutSig = 0;
      if (this.shutEnv > 0.004) {
        this.shutPh += pi2 * Math.max(8, rpm * 0.066) * invSr;
        const cPulse = Math.max(0, Math.sin(this.shutPh));
        shutSig = cPulse * cPulse * 0.14 * this.shutEnv;
        this.shutEnv *= 1 - invSr * 2.0;
      }

      const gainStage = (0.88 - 0.34 * rpmNorm + 0.26 * effLoad) * exhView;
      const panL = Math.min(1.15, Math.max(0.65, 1 - this.pan));
      const panR = Math.min(1.15, Math.max(0.65, 1 + this.pan));
      const totL = (this.viscLp0b * gainStage + this.inB0 * inMix + mechSig + turboL + divSig + mguSig + shutSig) * Math.max(alive, this.shutEnv) * panL;
      const totR = (this.viscLp1b * gainStage + this.inB1 * inMix + mechSig + turboR + divSig + mguSig + shutSig) * Math.max(alive, this.shutEnv) * panR;

      const outL = totL - this.outDcX0 + 0.996 * this.outDcY0;
      this.outDcX0 = totL; this.outDcY0 = outL;
      const outR = totR - this.outDcX1 + 0.996 * this.outDcY1;
      this.outDcX1 = totR; this.outDcY1 = outR;

      L[i] = this.fastTanh(outL) * 0.88;
      R[i] = this.fastTanh(outR) * 0.88;
    }
  }
}

// ---------- Tek seferlik WAV ön-koşullandırma (spektral dengeleme + RMS eşitleme + dikişsiz uçlar) ----------
function applyBiquad(data, sr, type, freq, gainDb, Q = 0.707) {
  if (Math.abs(gainDb) < 0.05 && (type === 'lowshelf' || type === 'highshelf')) return;
  const A = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * freq) / sr;
  const cosw = Math.cos(w0), sinw = Math.sin(w0);
  let b0 = 1, b1 = 0, b2 = 0, a0 = 1, a1 = 0, a2 = 0;

  if (type === 'lowshelf') {
    const alpha = sinw / 2 * Math.sqrt(2);
    const sqA = 2 * Math.sqrt(A) * alpha;
    b0 = A * ((A + 1) - (A - 1) * cosw + sqA);
    b1 = 2 * A * ((A - 1) - (A + 1) * cosw);
    b2 = A * ((A + 1) - (A - 1) * cosw - sqA);
    a0 = (A + 1) + (A - 1) * cosw + sqA;
    a1 = -2 * ((A - 1) + (A + 1) * cosw);
    a2 = (A + 1) + (A - 1) * cosw - sqA;
  } else if (type === 'highshelf') {
    const alpha = sinw / 2 * Math.sqrt(2);
    const sqA = 2 * Math.sqrt(A) * alpha;
    b0 = A * ((A + 1) + (A - 1) * cosw + sqA);
    b1 = -2 * A * ((A - 1) + (A + 1) * cosw);
    b2 = A * ((A + 1) + (A - 1) * cosw - sqA);
    a0 = (A + 1) - (A - 1) * cosw + sqA;
    a1 = 2 * ((A - 1) - (A + 1) * cosw);
    a2 = (A + 1) - (A - 1) * cosw - sqA;
  } else if (type === 'highpass') {
    const alpha = sinw / (2 * Q);
    b0 = (1 + cosw) / 2;
    b1 = -(1 + cosw);
    b2 = (1 + cosw) / 2;
    a0 = 1 + alpha;
    a1 = -2 * cosw;
    a2 = 1 - alpha;
  }
  const inv = 1 / a0;
  b0 *= inv; b1 *= inv; b2 *= inv; a1 *= inv; a2 *= inv;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < data.length; i++) {
    const x0 = data[i];
    const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x0;
    y2 = y1; y1 = y0;
    data[i] = y0;
  }
}

// Ölçülen mikrofon/egzoz farklarına göre 8 devir bölgesini tek doğal tını eğrisine oturtur
const ZONE_TILT = {
  idle:  { ls: -2.2, hs: 3.4, seamXf: 0 },
  low:   { ls: 1.8,  hs: -1.4, seamXf: 64 },
  low2:  { ls: 0.6,  hs: 0.8, seamXf: 32 },
  mid0:  { ls: -1.2, hs: 1.4, seamXf: 32 },
  mid1:  { ls: 2.0,  hs: 1.8, seamXf: 0 },
  mid2:  { ls: -0.6, hs: -0.8, seamXf: 32 },
  high1: { ls: 2.6,  hs: 1.2, seamXf: 64 },
  high2: { ls: 1.4,  hs: -1.6, seamXf: 48 },
};

function preconditionLoopBuffer(ctx, buf, zoneId) {
  const sr = buf.sampleRate;
  const n = buf.length;
  const out = ctx.createBuffer(1, n, sr);
  const d = out.getChannelData(0);
  d.set(buf.getChannelData(0));

  const tilt = ZONE_TILT[zoneId];
  if (tilt) {
    applyBiquad(d, sr, 'lowshelf', 190, tilt.ls);
    applyBiquad(d, sr, 'highshelf', 1750, tilt.hs);
  }

  // RMS dengeleme (bölgeler arası çapraz geçişte ses çukuru/patlaması yok)
  let sumSq = 0;
  for (let i = 0; i < n; i++) sumSq += d[i] * d[i];
  const rms = Math.sqrt(sumSq / Math.max(1, n));
  const targetRms = 0.205;
  const gain = rms > 1e-4 ? Math.min(2.2, Math.max(0.45, targetRms / rms)) : 1;
  let peak = 0;
  for (let i = 0; i < n; i++) {
    const v = d[i] * gain;
    d[i] = v;
    const av = v < 0 ? -v : v;
    if (av > peak) peak = av;
  }
  if (peak > 0.88) {
    const norm = 0.88 / peak;
    for (let i = 0; i < n; i++) d[i] *= norm;
  }

  // Yüksek eğim kırılması olan döngü dikişlerinde periyodik mikro-çapraz geçiş
  const xf = tilt?.seamXf || 0;
  if (xf > 0 && n > xf * 4) {
    const head = new Float32Array(xf);
    for (let i = 0; i < xf; i++) head[i] = d[i];
    for (let i = 0; i < xf; i++) {
      const t = i / xf;
      const w = 0.5 - 0.5 * Math.cos(t * Math.PI);
      d[i] = head[i] * w + d[n - xf + i] * (1 - w);
    }
    const tailFade = Math.min(xf, 32);
    for (let i = 0; i < tailFade; i++) {
      const t = (i + 1) / tailFade;
      const s = 0.5 - 0.5 * Math.cos(t * Math.PI);
      d[n - tailFade + i] = d[n - tailFade + i] * (1 - s) + d[i] * s;
    }
  }
  return out;
}

// Overrun patlama dosyalarını (pop1/pop2) temizler: 130 Hz HPF + 14 ms yumuşak giriş + 45 ms sönüm
function preconditionPopBuffer(ctx, buf) {
  const sr = buf.sampleRate;
  const n = buf.length;
  const out = ctx.createBuffer(1, n, sr);
  const d = out.getChannelData(0);
  d.set(buf.getChannelData(0));

  applyBiquad(d, sr, 'highpass', 130, 0, 0.707);
  const fadeIn = Math.min(n >> 2, Math.round(sr * 0.014));
  const fadeOut = Math.min(n >> 2, Math.round(sr * 0.045));
  for (let i = 0; i < fadeIn; i++) {
    const w = 0.5 - 0.5 * Math.cos((i / fadeIn) * Math.PI);
    d[i] *= w;
  }
  for (let i = 0; i < fadeOut; i++) {
    const w = 0.5 + 0.5 * Math.cos((i / fadeOut) * Math.PI);
    d[n - fadeOut + i] *= w;
  }

  let peak = 0;
  for (let i = 0; i < n; i++) {
    const av = d[i] < 0 ? -d[i] : d[i];
    if (av > peak) peak = av;
  }
  if (peak > 0.01) {
    const g = 0.80 / peak;
    for (let i = 0; i < n; i++) d[i] *= g;
  }
  return out;
}

// Velvet-noise tabanlı stüdyoya göre doğal erken yansıma ve yankı IR'si (metalik çınlama yok)
function createAcousticIR(ctx, studio = 'giallo') {
  const sr = ctx.sampleRate;
  const dur = studio === 'showroom' ? 0.52 : studio === 'atolye' ? 0.34 : 0.40;
  const decay = studio === 'showroom' ? 9.5 : studio === 'atolye' ? 15.5 : 13.0;
  const len = Math.round(sr * dur);
  const buf = ctx.createBuffer(2, len, sr);
  let seed = studio === 'showroom' ? 772113 : studio === 'atolye' ? 334911 : 154908;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 1073741823.5) - 1;

  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    const pulsePeriod = Math.max(12, Math.round(sr * 0.0014));
    // Seyrek velvet-noise difüz kuyruk
    for (let pos = Math.round(sr * 0.012); pos < len - pulsePeriod; pos += pulsePeriod) {
      const offset = Math.floor(((rnd() + 1) * 0.5) * pulsePeriod);
      const t = (pos + offset) / sr;
      const sgn = rnd() >= 0 ? 1 : -1;
      d[pos + offset] += sgn * Math.exp(-t * decay) * 0.32;
    }
    // Yumuşak hava emilimi (alçak geçiren)
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const c = 0.44 * Math.exp(-t * 4.5) + 0.08;
      lp += (d[i] - lp) * c;
      d[i] = lp;
    }
    // Fiziksel erken yansımalar (asfalt, difüzör, yan duvarlar)
    const scale = studio === 'showroom' ? 1.18 : studio === 'atolye' ? 0.90 : 1.0;
    const taps = ch === 0
      ? [[0.0033, 0.38], [0.0068, -0.30], [0.0145, 0.25], [0.0252, -0.18], [0.0390, 0.12]]
      : [[0.0038, 0.36], [0.0075, 0.28], [0.0163, -0.23], [0.0281, 0.17], [0.0424, -0.11]];
    for (const [sec, g] of taps) {
      const idx = Math.round(sec * scale * sr);
      if (idx < len) d[idx] += g;
    }
  }
  return buf;
}

function makeSoftClipCurve(drive = 1.5, n = 1024) {
  const curve = new Float32Array(n);
  const norm = Math.tanh(drive);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * drive) / norm;
  }
  return curve;
}

// AudioWorklet kayıt yardımcısı (aynı isimle birden fazla yüklemeyi önler)
async function createWorkletOrFallback(ctx, cls, procName, opts) {
  if (ctx.audioWorklet && typeof Blob !== 'undefined') {
    try {
      const safeName = procName.replace(/[^a-zA-Z0-9_]/g, '_') + '_Processor';
      const code = `${cls.toString()}
class ${safeName} extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.dsp = new ${cls.name}(sampleRate, options.processorOptions || {});
    this.port.onmessage = e => this.dsp.setState(e.data);
  }
  process(inputs, outputs) {
    const out = outputs[0];
    if (out && out.length >= 2) this.dsp.render(out[0], out[1], out[0].length);
    return true;
  }
}
registerProcessor('${procName}', ${safeName});`;
      const blob = new Blob([code], { type: 'application/javascript' });
      const url = URL.createObjectURL(blob);
      try {
        await ctx.audioWorklet.addModule(url);
      } finally {
        URL.revokeObjectURL(url);
      }
      const node = new AudioWorkletNode(ctx, procName, {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [2],
        processorOptions: opts,
      });
      return { node, post: msg => node.port.postMessage(msg) };
    } catch (e) {
      console.warn(`AudioWorklet (${procName}) kullanılamadı, yedek moda geçiliyor:`, e);
    }
  }
  const core = new cls(ctx.sampleRate, opts);
  const sp = ctx.createScriptProcessor(1024, 0, 2);
  sp.onaudioprocess = ev => {
    core.render(ev.outputBuffer.getChannelData(0), ev.outputBuffer.getChannelData(1), ev.outputBuffer.length);
  };
  return { node: sp, post: msg => core.setState(msg) };
}

export function createAudio() {
  let ctx = null, n = null, on = false, building = null, loading = false;
  let mode = 'gercek'; // 'gercek' | 'dsp'
  let readyReal = false, readyDsp = false;
  let sourceInfo = null;
  let real = null, dsp = null;
  let lastStudio = 'giallo';

  // Ön-bellekli ham WAV tamponları (AudioContext açılmadan indirilir)
  let prefetchPromise = null;
  let cachedManifest = null;
  const cachedRaw = new Map();

  // Kirli-kontrol (dirty-checked) AudioParam önbelleği
  const paramCache = new WeakMap();
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const set = (p, v, tc = 0.03, eps = 0.0005) => {
    const prev = paramCache.get(p);
    if (prev !== undefined && Math.abs(v - prev) <= eps) return;
    paramCache.set(p, v);
    p.setTargetAtTime(v, ctx.currentTime, tc);
  };

  // Dinamik olay durumları
  let hasPrev = false, prevRunning = true, prevThrottle = 0.7;
  let stabEnv = 0, popCooldown = 0, popQueue = [];
  let startTimer = -1; // -1 = aktif değil; 0..1.55s marş geçiş zamanlayıcısı
  let limTimer = 0, limCut = false;
  let zoneWeights = null;

  async function fetchAssets() {
    if (cachedManifest) return cachedManifest;
    if (!prefetchPromise) {
      prefetchPromise = (async () => {
        const manifestRes = await fetch('./assets/audio/manifest.json');
        if (!manifestRes.ok) throw new Error('Ses manifestosu yüklenemedi: ' + manifestRes.status);
        const manifest = await manifestRes.json();
        const files = manifest.loops.map(z => z.file);
        if (manifest.oneshots?.start) files.push(manifest.oneshots.start.file);
        if (manifest.oneshots?.pop1) files.push(manifest.oneshots.pop1.file);
        if (manifest.oneshots?.pop2) files.push(manifest.oneshots.pop2.file);
        await Promise.all(files.map(async f => {
          const r = await fetch('./assets/audio/' + f);
          if (!r.ok) throw new Error('Ses dosyası yüklenemedi: ' + f);
          cachedRaw.set(f, await r.arrayBuffer());
        }));
        cachedManifest = manifest;
        sourceInfo = manifest;
        return manifest;
      })();
    }
    return prefetchPromise;
  }

  function triggerOneShot(buf, { gain = 0.8, rate = 1.0, pan = 0, delay = 0 } = {}) {
    if (!ctx || !real || !buf) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = gain;
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      src.connect(g).connect(p).connect(real.fxBus);
    } else {
      src.connect(g).connect(real.fxBus);
    }
    src.start(ctx.currentTime + delay);
  }

  function makeDspOpts() {
    return {
      redline: S.REDLINE,
      idle: S.IDLE,
      evo: S.VT.EVO,
      evc: S.VT.EVC,
      ivo: S.VT.IVO,
      ivc: S.VT.IVC,
      cyls: CYL.map(c => ({ bank: c.bank, fire: c.fire, n: c.n })),
    };
  }

  async function buildRealEngine(masterBus, makeGain, makeFilt) {
    const manifest = await fetchAssets();
    const decode = async file => {
      const raw = cachedRaw.get(file);
      if (raw) {
        // decodeAudioData tamponu tüketir (detach), bu yüzden kopya ver
        return ctx.decodeAudioData(raw.slice(0));
      }
      const r = await fetch('./assets/audio/' + file);
      if (!r.ok) throw new Error('Ses dosyası yüklenemedi: ' + file);
      return ctx.decodeAudioData(await r.arrayBuffer());
    };

    const [loopRaw, startBuf, pop1Raw, pop2Raw, companion] = await Promise.all([
      Promise.all(manifest.loops.map(z => decode(z.file))),
      manifest.oneshots?.start ? decode(manifest.oneshots.start.file) : Promise.resolve(null),
      manifest.oneshots?.pop1 ? decode(manifest.oneshots.pop1.file) : Promise.resolve(null),
      manifest.oneshots?.pop2 ? decode(manifest.oneshots.pop2.file) : Promise.resolve(null),
      createWorkletOrFallback(ctx, SF90HybridCompanion, 'sf90-hybrid-companion', makeDspOpts()),
    ]);

    // Tek seferlik spektral dengeleme, RMS eşitleme ve pop temizleme
    const loopBufs = loopRaw.map((b, i) => preconditionLoopBuffer(ctx, b, manifest.loops[i].id));
    const pops = [pop1Raw, pop2Raw].filter(Boolean).map(b => preconditionPopBuffer(ctx, b));

    const realBus = makeGain(mode === 'gercek' ? 1 : 0);
    const sampleBus = makeGain(0.85);
    const fxBus = makeGain(0.88);
    const limGain = makeGain(1.0);
    const preSat = makeGain(1.0);
    const postSat = makeGain(0.95);

    // Aktif egzoz valfi ve yük şekillendirme zinciri
    const hp = makeFilt('highpass', 30, 0.7);
    const chest = makeFilt('peaking', 110, 0.90, 2.4);
    const boxCut = makeFilt('peaking', 460, 1.15, -1.8);
    const inconel = makeFilt('peaking', 1580, 1.25, 1.6);
    const valveLp = makeFilt('lowpass', 7600, 0.65);
    const sat = ctx.createWaveShaper();
    sat.curve = makeSoftClipCurve(1.42);
    sat.oversample = '2x';

    sampleBus.connect(limGain);
    fxBus.connect(limGain);
    limGain.connect(hp).connect(chest).connect(boxCut).connect(inconel).connect(valveLp).connect(preSat).connect(sat).connect(postSat);

    // Mono-uyumlu simetrik faz-tamamlayıcı stereo genişletici (Haas comb-notch hatası yok!)
    const merger = ctx.createChannelMerger(2);
    const lAp1 = makeFilt('allpass', 340, 0.72);
    const lAp2 = makeFilt('allpass', 1450, 0.72);
    const rAp1 = makeFilt('allpass', 520, 0.72);
    const rAp2 = makeFilt('allpass', 2100, 0.72);
    postSat.connect(lAp1).connect(lAp2).connect(merger, 0, 0);
    postSat.connect(rAp1).connect(rAp2).connect(merger, 0, 1);

    const outPan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (outPan) merger.connect(outPan).connect(realBus);
    else merger.connect(realBus);

    // Gerçek zamanlı fiziksel eşlik katmanını (turbo/GDI/emme/crackle/MGU-K/glue) gerçek bus'a bağla
    const compGain = makeGain(1.0);
    companion.node.connect(compGain).connect(realBus);

    // 8 devir bölgesi döngü kaynakları (sürekli senkron, sıfır tıklama)
    const zones = manifest.loops.map((z, idx) => {
      const src = ctx.createBufferSource();
      src.buffer = loopBufs[idx];
      src.loop = true;
      src.playbackRate.value = 1.0;
      const g = makeGain(idx === 0 ? 1 : 0);
      src.connect(g).connect(sampleBus);
      src.start();
      return { ...z, logRpm: Math.log(z.baseRpm), src, gain: g };
    });
    zoneWeights = new Float32Array(zones.length);

    realBus.connect(masterBus);

    real = {
      realBus, sampleBus, fxBus, limGain, preSat, postSat,
      chest, inconel, valveLp, outPan,
      zones, startBuf, pops,
      companion,
    };
    readyReal = true;
  }

  async function buildDspEngine(masterBus) {
    const dspBus = ctx.createGain();
    dspBus.gain.value = mode === 'dsp' ? 1 : 0;

    const filt = (type, f, q = 0.7, g = 0) => {
      const x = ctx.createBiquadFilter();
      x.type = type; x.frequency.value = f; x.Q.value = q; x.gain.value = g;
      return x;
    };
    const hp = filt('highpass', 34, 0.7);
    const chest = filt('peaking', 115, 0.95, 3.4);
    const boxCut = filt('peaking', 540, 1.2, -2.2);
    const inconel = filt('peaking', 1420, 1.35, 2.2);
    const airShelf = filt('highshelf', 4800, 0.7, -1.8);
    hp.connect(chest).connect(boxCut).connect(inconel).connect(airShelf).connect(dspBus);
    dspBus.connect(masterBus);

    const engine = await createWorkletOrFallback(ctx, SF90PhysicsDSP, 'sf90-physics-processor', makeDspOpts());
    engine.node.connect(hp);
    dsp = { dspBus, chest, inconel, postState: engine.post, engineNode: engine.node };
    readyDsp = true;
  }

  async function build() {
    loading = true;
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC();
    // Safari/iPad: ilk await'ten önce resume edilmeli
    ctx.resume().catch(() => {});

    const makeGain = v => { const g = ctx.createGain(); g.gain.value = v; return g; };
    const makeFilt = (type, f, q = 0.7, g = 0) => {
      const x = ctx.createBiquadFilter();
      x.type = type; x.frequency.value = f; x.Q.value = q; x.gain.value = g;
      return x;
    };

    const master = makeGain(0);
    const bus = makeGain(1.0);
    const dryGain = makeGain(0.86);
    const wetGain = makeGain(0.20);
    const wetHp = makeFilt('highpass', 160, 0.7);
    const conv = ctx.createConvolver();
    conv.buffer = createAcousticIR(ctx, lastStudio);

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -7.5;
    comp.knee.value = 10;
    comp.ratio.value = 3.2;
    comp.attack.value = 0.005;
    comp.release.value = 0.11;

    bus.connect(dryGain).connect(master);
    bus.connect(wetHp).connect(conv).connect(wetGain).connect(master);
    master.connect(comp).connect(ctx.destination);
    n = { master, bus, dryGain, wetGain, conv };

    if (mode === 'gercek') {
      try {
        await buildRealEngine(bus, makeGain, makeFilt);
      } catch (e) {
        console.warn('Gerçek SF90 kayıtları yüklenemedi, fiziksel DSP kipine geçiliyor:', e);
        mode = 'dsp';
      }
    }
    if (!readyDsp && mode === 'dsp') {
      await buildDspEngine(bus);
    }
    loading = false;
  }

  async function ensureModeBuilt(target) {
    if (!ctx || !n) return;
    const makeGain = v => { const g = ctx.createGain(); g.gain.value = v; return g; };
    const makeFilt = (type, f, q = 0.7, g = 0) => {
      const x = ctx.createBiquadFilter();
      x.type = type; x.frequency.value = f; x.Q.value = q; x.gain.value = g;
      return x;
    };
    if (target === 'gercek' && !readyReal) {
      await buildRealEngine(n.bus, makeGain, makeFilt);
    } else if (target === 'dsp' && !readyDsp) {
      await buildDspEngine(n.bus);
    }
  }

  function applyStudioAcoustic(view) {
    if (!view || !n) return;
    const studio = view.studio || 'giallo';
    if (studio !== lastStudio) {
      lastStudio = studio;
      n.conv.buffer = createAcousticIR(ctx, studio);
    }
    const distNorm = clamp((view.distance - 4) / 28, 0, 1);
    const baseWet = studio === 'showroom' ? 0.24 : studio === 'atolye' ? 0.14 : 0.18;
    set(n.wetGain.gain, baseWet + distNorm * 0.12, 0.08, 0.002);
    set(n.dryGain.gain, 0.90 - distNorm * 0.14, 0.08, 0.002);
  }

  function updateReal(st, dt, view) {
    if (!real) return;
    const rpm = Math.max(0, st.rpm);
    const alive = clamp(rpm / 240, 0, 1);
    const rpmNorm = clamp(rpm / S.REDLINE, 0, 1.04);
    const load = clamp(st.load, 0, 1);
    const thr = clamp(st.throttle, 0, 1);
    const exhFacing = view ? clamp(view.exhaustFacing, 0, 1) : 0.5;
    const closeness = view ? clamp(1 - (view.distance - 3) / 30, 0, 1) : 0.55;
    const cutaway = view && view.mode !== 'tam' ? 1 : 0;
    const pan = view ? clamp(view.pan, -0.28, 0.28) : 0;

    if (!hasPrev) {
      hasPrev = true;
      prevRunning = st.running;
      prevThrottle = thr;
    }

    // Marş / ilk ateşleme: gerçek start kaydı çalarken döngü yatağını yumuşakça kıs, sonra crossfade yap
    if (st.running && !prevRunning && real.startBuf) {
      triggerOneShot(real.startBuf, { gain: 0.88, rate: 1.0, pan: 0 });
      startTimer = 0;
    }
    prevRunning = st.running;

    let startDuck = 1.0;
    if (startTimer >= 0) {
      startTimer += dt;
      if (startTimer < 0.55) {
        startDuck = 0.06;
      } else if (startTimer < 1.55) {
        const u = (startTimer - 0.55) / 1.0;
        startDuck = 0.06 + 0.94 * Math.sin(u * Math.PI * 0.5);
      } else {
        startTimer = -1;
        startDuck = 1.0;
      }
    }

    // Ani gaz tepkisi ve gaz bırakma overrun patlamaları (pre-conditioned pop1/pop2)
    const dThr = thr - prevThrottle;
    if (st.running && dThr > 0.05) stabEnv = Math.min(1.0, stabEnv + dThr * 1.45);
    else stabEnv = Math.max(0, stabEnv - dt * 6.5);

    if (st.running && rpm > 2300 && dThr < -0.08 && real.pops.length) {
      const count = rpm > 4800 ? 3 : rpm > 3400 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        popQueue.push({
          wait: i * (0.065 + Math.random() * 0.12),
          gain: (0.28 + 0.34 * rpmNorm) * (1 - i * 0.22) * (0.72 + 0.28 * exhFacing),
          rate: 0.86 + Math.random() * 0.30,
          pan: (i % 2 ? 0.38 : -0.38) * (0.45 + Math.random() * 0.55),
        });
      }
    }
    prevThrottle = thr;

    popCooldown -= dt;
    if (popQueue.length && popCooldown <= 0 && st.running) {
      const remaining = [];
      for (const item of popQueue) {
        item.wait -= dt;
        if (item.wait <= 0) {
          const buf = real.pops[Math.floor(Math.random() * real.pops.length)];
          triggerOneShot(buf, { gain: item.gain, rate: item.rate, pan: item.pan });
          popCooldown = 0.045;
        } else {
          remaining.push(item);
        }
      }
      popQueue = remaining;
    } else if (!st.running) {
      popQueue.length = 0;
    }

    // Log-RPM uzayında eşit güçlü kosinüs çapraz geçiş (sıfır GC ön-ayrılmış weights)
    const zs = real.zones;
    const effRpm = Math.max(450, rpm);
    const logR = Math.log(effRpm);
    zoneWeights.fill(0);
    if (effRpm <= zs[0].baseRpm) {
      zoneWeights[0] = 1;
    } else if (effRpm >= zs[zs.length - 1].baseRpm) {
      zoneWeights[zs.length - 1] = 1;
    } else {
      for (let i = 0; i < zs.length - 1; i++) {
        if (effRpm >= zs[i].baseRpm && effRpm <= zs[i + 1].baseRpm) {
          const u = (logR - zs[i].logRpm) / (zs[i + 1].logRpm - zs[i].logRpm);
          zoneWeights[i] = Math.cos(u * Math.PI * 0.5);
          zoneWeights[i + 1] = Math.sin(u * Math.PI * 0.5);
          break;
        }
      }
    }

    for (let i = 0; i < zs.length; i++) {
      const z = zs[i];
      const rate = clamp(effRpm / z.baseRpm, 0.45, 2.15);
      set(z.src.playbackRate, rate, 0.025, 0.001);
      set(z.gain.gain, zoneWeights[i] * alive, 0.032, 0.002);
    }

    // Devir, yük ve 3B kamera perspektifine göre aktif egzoz valfi + doygunluk
    const effLoad = clamp(load + stabEnv * 0.28, 0, 1);
    const valveOpen = clamp((rpmNorm - 0.20) * 1.65 + (effLoad - 0.28) * 1.15, 0, 1);
    const exhGainBoost = 0.78 + 0.30 * exhFacing;
    const sampleLevel = (0.48 + 0.44 * effLoad + 0.20 * rpmNorm) * (st.running ? 1 : 0.38) * alive * startDuck * exhGainBoost;
    set(real.sampleBus.gain, sampleLevel, 0.035, 0.002);

    const distLp = 1 - (1 - closeness) * 0.34;
    const viewLpScale = (0.76 + 0.28 * exhFacing) * distLp;
    set(real.valveLp.frequency, clamp((1650 + 13200 * Math.pow(valveOpen, 0.85)) * viewLpScale, 900, 16500), 0.035, 18);
    set(real.chest.gain, 1.8 + effLoad * 2.6 + (1 - rpmNorm) * 1.3 + exhFacing * 1.1, 0.04, 0.04);
    set(real.inconel.gain, 0.4 + 3.8 * effLoad * Math.pow(rpmNorm, 0.75) + cutaway * 0.8, 0.035, 0.04);

    // Yük güdümlü yumuşak egzoz doygunluğu (WOT'ta yırtıcı harmonik ısırık, rölantide temiz)
    const drive = 0.85 + effLoad * 0.88 + rpmNorm * 0.22;
    set(real.preSat.gain, drive, 0.04, 0.005);
    set(real.postSat.gain, 1.02 / Math.pow(drive, 0.62), 0.04, 0.005);
    if (real.outPan) set(real.outPan.pan, pan, 0.05, 0.005);

    // Ateşleme sırasına kilitli düzensiz kesici (robotik 25 Hz sinüs yok!)
    if (st.limiter && st.running) {
      limTimer -= dt;
      if (limTimer <= 0) {
        limCut = !limCut;
        limTimer = limCut ? (0.018 + Math.random() * 0.016) : (0.022 + Math.random() * 0.020);
        if (limCut && real.pops.length && Math.random() < 0.45) {
          const buf = real.pops[Math.floor(Math.random() * real.pops.length)];
          triggerOneShot(buf, { gain: 0.38, rate: 0.96 + Math.random() * 0.22, pan: (Math.random() - 0.5) * 0.7 });
        }
      }
      set(real.limGain.gain, limCut ? 0.14 : 1.08, 0.006, 0.005);
    } else {
      limTimer = 0;
      limCut = false;
      set(real.limGain.gain, 1.0, 0.02, 0.005);
    }

    // Eşlik fiziksel worklet durumunu güncelle
    real.companion.post({
      rpm,
      load,
      throttle: thr,
      boost: st.boost,
      turboRpm: st.turboRpm,
      running: st.running,
      limiter: st.limiter,
      exhaustFacing: exhFacing,
      closeness,
      cutaway,
      pan,
    });
  }

  function updateDsp(st, view) {
    if (!dsp) return;
    const rpm = Math.max(0, st.rpm);
    const load = st.load;
    const rpmNorm = Math.min(1, rpm / S.REDLINE);
    const exhFacing = view ? clamp(view.exhaustFacing, 0, 1) : 0.5;
    const closeness = view ? clamp(1 - (view.distance - 3) / 30, 0, 1) : 0.55;
    const cutaway = view && view.mode !== 'tam' ? 1 : 0;
    const pan = view ? clamp(view.pan, -0.28, 0.28) : 0;
    const pEvo = st.cyc && st.cyc.p ? st.cyc.p[S.VT.EVO] : (2.8 + 7.2 * load * (1 + 0.45 * st.boost));

    dsp.postState({
      rpm,
      load,
      throttle: st.throttle,
      boost: st.boost,
      turboRpm: st.turboRpm,
      vvtE: st.vvtE,
      vvtI: st.vvtI,
      pEvo,
      running: st.running,
      limiter: st.limiter,
      exhaustFacing: exhFacing,
      closeness,
      cutaway,
      pan,
    });
    set(dsp.chest.gain, 2.6 + load * 2.8 + (1 - rpmNorm) * 1.4 + exhFacing * 0.8, 0.04, 0.04);
    set(dsp.inconel.gain, 0.8 + 4.4 * load * Math.pow(rpmNorm, 0.8) + cutaway * 0.7, 0.04, 0.04);
  }

  return {
    get enabled() { return on; },
    get mode() { return mode; },
    get ready() { return mode === 'gercek' ? readyReal : readyDsp; },
    get loading() { return loading; },
    get sourceInfo() { return sourceInfo; },
    prefetch() {
      // AudioContext oluşturmadan arka planda manifest + WAV'ları indir
      return fetchAssets().catch(() => null);
    },
    async setMode(next) {
      if (next !== 'gercek' && next !== 'dsp') return mode;
      mode = next;
      if (building) await building;
      if (!ctx || !n) return mode;
      try {
        await ensureModeBuilt(next);
      } catch (e) {
        console.warn('Ses kipi geçişi başarısız:', e);
        mode = readyReal ? 'gercek' : 'dsp';
      }
      if (real) set(real.realBus.gain, mode === 'gercek' ? 1 : 0, 0.06, 0.002);
      if (dsp) set(dsp.dspBus.gain, mode === 'dsp' ? 1 : 0, 0.06, 0.002);
      return mode;
    },
    async toggle() {
      try {
        if (!ctx) {
          if (!building) building = build();
          await building;
        }
        on = !on;
        if (on) {
          hasPrev = false;
          popQueue.length = 0;
          startTimer = -1;
          await ctx.resume();
          set(n.master.gain, 0.82, 0.07, 0.002);
        } else {
          set(n.master.gain, 0, 0.045, 0.002);
          setTimeout(() => { if (!on && ctx && ctx.state === 'running') ctx.suspend(); }, 220);
        }
        return on;
      } catch (e) {
        console.warn('ses açılamadı', e);
        return null;
      }
    },
    suspend() { if (on && ctx) ctx.suspend(); },
    resume() { if (on && ctx) ctx.resume(); },
    update(st, dt, view) {
      if (!on || !n || !ctx) return;
      applyStudioAcoustic(view);
      if (mode === 'gercek' && readyReal) updateReal(st, dt, view);
      else if (readyDsp) updateDsp(st, view);
    },
  };
}

// Doğrudan birim testi/doğrulama için dışa aktarılır (tarayıcı performansını etkilemez)
export { SF90HybridCompanion, SF90PhysicsDSP };
