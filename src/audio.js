// Ferrari SF90 Stradale (F154 FA) — Faz Kilitli Çift Bankalı Gerçek Kayıt + Fiziksel Dalga Kılavuzu (v4)
// Varsayılan kip ('gercek'): CC BY 3.0 gerçek Ferrari SF90 kayıtlarından konuşma/ortam gürültüsü temizlenmiş,
// tam ateşleme çevrimine hizalanmış, makro-zarfı dengelenmiş ve temel fazı (f4) sıfırlanmış çift banka
// (yük/WOT bankası + sakin/motor freni bankası) -> AudioWorklet (SF90RealEngine) içinde faz kilitli
// granüler döngü kırıcı + doğal çift egzoz ucu stereosu + sabit fiziksel Inconel formantları +
// kuru overrun patlamaları + ateşlemeye kilitli devir kesici + aerodinamik turbo.
// Yedek/karşılaştırma kipi ('dsp'): sabit fiziksel formantlı, pembe türbülanslı v4 fiziksel sentez (SF90PhysicsDSP).
// Lisans ve kaynak bildirimi: assets/audio/ATTRIBUTION.md ve vendor/licenses/audio-CC-BY-3.0-LICENSE.txt

import { S, CYL } from './spec.js';

// ---------- AudioWorklet 1: Faz Kilitli Çift Bankalı Gerçek SF90 Motoru (sıfır closure) ----------
class SF90RealEngine {
  constructor(sr, opts) {
    this.sr = sr;
    this.invSr = 1 / sr;
    opts = opts || {};
    this.redline = opts.redline || 8000;
    this.idleRpm = opts.idle || 900;
    this.cyls = opts.cyls || [];
    this.nCyl = this.cyls.length || 8;

    // İki ayrı akustik banka (aynı ana ateşleme integratörüne faz kilitli)
    const rawZones = Array.isArray(opts.zones) ? opts.zones : [];
    const byId = {};
    for (let i = 0; i < rawZones.length; i++) {
      const z = rawZones[i];
      if (z && z.data && z.data.length > 16 && z.cycles > 0) byId[z.id] = z;
    }
    const pick = ids => {
      const out = [];
      for (let i = 0; i < ids.length; i++) if (byId[ids[i]]) out.push(byId[ids[i]]);
      out.sort((a, b) => a.baseRpm - b.baseRpm);
      return out;
    };
    this.onZones = pick(['idle', 'low', 'low2', 'mid0', 'high1', 'high2']);
    this.offZones = pick(['idle', 'low', 'mid1', 'mid2', 'high1', 'high2']);
    this.hasReal = this.onZones.length > 0;
    if (!this.offZones.length) this.offZones = this.onZones;

    this.nOn = this.onZones.length;
    this.nOff = this.offZones.length;
    this.onW = new Float32Array(Math.max(1, this.nOn));
    this.offW = new Float32Array(Math.max(1, this.nOff));
    this.onShiftAL = new Int32Array(Math.max(1, this.nOn));
    this.onShiftBL = new Int32Array(Math.max(1, this.nOn));
    this.onShiftAR = new Int32Array(Math.max(1, this.nOn));
    this.onShiftBR = new Int32Array(Math.max(1, this.nOn));
    this.offShiftAL = new Int32Array(Math.max(1, this.nOff));
    this.offShiftBL = new Int32Array(Math.max(1, this.nOff));
    this.offShiftAR = new Int32Array(Math.max(1, this.nOff));
    this.offShiftBR = new Int32Array(Math.max(1, this.nOff));

    // Hedef ve yumuşatılmış motor durumları
    this.rpm = 0; this.load = 0; this.throttle = 0; this.boost = 0; this.turboRpm = 0;
    this.running = 0; this.limiter = 0; this.startDuck = 1;
    this.exhaustFacing = 0.5; this.closeness = 0.55; this.cutaway = 0; this.pan = 0;

    this.tRpm = 0; this.tLoad = 0; this.tThrottle = 0; this.tBoost = 0; this.tTurboRpm = 0;
    this.tRunning = 0; this.tLimiter = 0; this.tStartDuck = 1;
    this.tExhaustFacing = 0.5; this.tCloseness = 0.55; this.tCutaway = 0; this.tPan = 0;

    // Ana ateşleme çevrim integratörü ve granüler faz-kilitli çift yuva
    this.fireCycles = 0;
    this.grainCyc = 0;
    this.grainPhase = 0;
    this.grainRate = 2.35;
    this.slotBReset = false;
    this.theta = 0;
    this.jit = 0;
    this.jitTarget = 0;
    this.jitHold = 0;
    this.seed = 0x5f90fa1e;

    // Dinamik olay zarfları
    this.prevRunning = 0;
    this.prevThrottle = 0;
    this.prevLoad = 0;
    this.stabEnv = 0;
    this.overrunEnv = 0;
    this.crackleCool = 0;
    this.coastEnv = 0;
    this.shutEnv = 0;
    this.shutPh = 0;
    this.divEnv = 0;
    this.divPh = 0;
    this.divCool = 0;

    // Ateşlemeye kilitli ECU devir kesici
    this.limCut = 0;
    this.limEnv = 1;
    this.limSeq = 0;

    // Kuru Inconel overrun pop/crackle rezonatörleri (sol/sağ ayrı)
    this.popEnv = new Float32Array(2);
    this.popPh = new Float32Array(2);
    this.popFreq = new Float32Array([145, 165]);
    this.popCrackEnv = new Float32Array(2);
    this.popCrackRate = new Float32Array([38, 42]);
    this.popDecRate = new Float32Array([52, 58]);
    this.crkL0 = 0; this.crkB0 = 0;
    this.crkL1 = 0; this.crkB1 = 0;
    this.crk2L0 = 0; this.crk2B0 = 0;
    this.crk2L1 = 0; this.crk2B1 = 0;

    // 8 silindir GDI enjeksiyon mikro çıtırtısı (sadece rölanti/düşük devir)
    this.prevPsi = new Float32Array(8);
    this.sinceFire = new Float32Array(8).fill(720);
    this.gdiEnv = new Float32Array(8);
    this.gdiPh = new Float32Array(8);
    this.cylGain = new Float32Array([1.04, 0.93, 1.07, 0.95, 0.97, 1.05, 0.92, 1.01]);

    // Pembe gürültü durumları (Paul Kellet hafif 3-bant yaklaşım)
    this.pk0a = 0; this.pk0b = 0; this.pk0c = 0;
    this.pk1a = 0; this.pk1b = 0; this.pk1c = 0;

    // Sabit fiziksel egzoz ve emme gövde formantları (SVF, kanal başına)
    this.f1L0 = 0; this.f1B0 = 0; this.f1L1 = 0; this.f1B1 = 0; // 108 Hz göğüs/hacim
    this.f2L0 = 0; this.f2B0 = 0; this.f2L1 = 0; this.f2B1 = 0; // 285 Hz kolektör boğazı
    this.f3L0 = 0; this.f3B0 = 0; this.f3L1 = 0; this.f3B1 = 0; // 760 Hz İtalyan gövde
    this.f4L0 = 0; this.f4B0 = 0; this.f4L1 = 0; this.f4B1 = 0; // 1540 Hz Inconel hırlama
    this.f5L0 = 0; this.f5B0 = 0; this.f5L1 = 0; this.f5B1 = 0; // 3050 Hz üst devir çığlık

    // Off-throttle vakumlu motor freni rezonansı
    this.offLp0 = 0; this.offLp1 = 0;
    this.vacL0 = 0; this.vacB0 = 0; this.vacL1 = 0; this.vacB1 = 0;

    // Aktif egzoz baypas valfi (2 kutuplu LPF, sol/sağ)
    this.vLp0a = 0; this.vLp0b = 0;
    this.vLp1a = 0; this.vLp1b = 0;

    // Karbon emme plenumu, stereo çift IHI turbo, diverter, DC blocker
    this.inL0 = 0; this.inB0 = 0; this.inL1 = 0; this.inB1 = 0;
    this.tbpL0 = 0; this.tbpB0 = 0; this.tbpL1 = 0; this.tbpB1 = 0;
    this.tbp2L0 = 0; this.tbp2B0 = 0; this.tbp2L1 = 0; this.tbp2B1 = 0;
    this.divL0 = 0; this.divB0 = 0; this.divL1 = 0; this.divB1 = 0;
    this.dcX0 = 0; this.dcY0 = 0; this.dcX1 = 0; this.dcY1 = 0;
    this.impPh0 = 0; this.impPh1 = 0;
    this.mguPh = 0;
    this.shutLp = 0;
    this.chainLp = 0;

    this.randomizeSlots(0);
    this.randomizeSlots(1);
  }

  rnd() {
    let x = this.seed | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.seed = x;
    return (x >>> 0) * 4.656612875245797e-10 - 1;
  }

  rnd01() {
    return (this.rnd() + 1) * 0.5;
  }

  fastTanh(x) {
    if (x > 3) return 1;
    if (x < -3) return -1;
    const x2 = x * x;
    return x * (27 + x2) / (27 + 9 * x2);
  }

  randomizeSlots(slot) {
    if (slot === 0) {
      for (let i = 0; i < this.nOn; i++) {
        const c = this.onZones[i].cycles;
        this.onShiftAL[i] = Math.floor(this.rnd01() * c);
        this.onShiftAR[i] = Math.floor(this.rnd01() * c);
      }
      for (let i = 0; i < this.nOff; i++) {
        const c = this.offZones[i].cycles;
        this.offShiftAL[i] = Math.floor(this.rnd01() * c);
        this.offShiftAR[i] = Math.floor(this.rnd01() * c);
      }
    } else {
      for (let i = 0; i < this.nOn; i++) {
        const c = this.onZones[i].cycles;
        this.onShiftBL[i] = Math.floor(this.rnd01() * c);
        this.onShiftBR[i] = Math.floor(this.rnd01() * c);
      }
      for (let i = 0; i < this.nOff; i++) {
        const c = this.offZones[i].cycles;
        this.offShiftBL[i] = Math.floor(this.rnd01() * c);
        this.offShiftBR[i] = Math.floor(this.rnd01() * c);
      }
    }
  }

  readCubic(z, cycInt, frac) {
    const c = z.cycles;
    let ci = cycInt % c;
    if (ci < 0) ci += c;
    const pos = (ci + frac) * z.spc;
    const n = z.length;
    const i1 = pos | 0;
    const t = pos - i1;
    const d = z.data;
    let i0 = i1 - 1; if (i0 < 0) i0 += n;
    let i2 = i1 + 1; if (i2 >= n) i2 -= n;
    let i3 = i1 + 2; if (i3 >= n) i3 -= n;
    const p0 = d[i0], p1 = d[i1], p2 = d[i2], p3 = d[i3];
    const c0 = p1;
    const c1 = 0.5 * (p2 - p0);
    const c2 = p0 - 2.5 * p1 + 2.0 * p2 - 0.5 * p3;
    const c3 = 0.5 * (p3 - p0) + 1.5 * (p1 - p2);
    return ((c3 * t + c2) * t + c1) * t + c0;
  }

  computeWeights(zones, weights, logR, effRpm) {
    const nz = zones.length;
    weights.fill(0);
    if (nz === 0) return;
    if (nz === 1 || effRpm <= zones[0].baseRpm) {
      weights[0] = 1;
      return;
    }
    if (effRpm >= zones[nz - 1].baseRpm) {
      weights[nz - 1] = 1;
      return;
    }
    for (let i = 0; i < nz - 1; i++) {
      const a = zones[i], b = zones[i + 1];
      if (effRpm >= a.baseRpm && effRpm <= b.baseRpm) {
        const u = (logR - a.logRpm) / Math.max(1e-5, b.logRpm - a.logRpm);
        const s = u * u * (3 - 2 * u); // yumuşak hermite log geçişi
        weights[i] = Math.cos(s * 1.5707963267948966);
        weights[i + 1] = Math.sin(s * 1.5707963267948966);
        return;
      }
    }
  }

  triggerPop(side, strength, rpmNorm) {
    const s = side ? 1 : 0;
    const amp = Math.min(0.95, Math.max(0.25, strength));
    this.popEnv[s] = Math.min(1.0, Math.max(this.popEnv[s], amp));
    this.popPh[s] = 0;
    this.popFreq[s] = 122 + this.rnd01() * 58 + rpmNorm * 22;
    this.popDecRate[s] = 42 + this.rnd01() * 28; // ~15-24 ms sıkı basınç darbesi
    this.popCrackEnv[s] = Math.min(1.0, Math.max(this.popCrackEnv[s], amp * (0.78 + this.rnd01() * 0.25)));
    this.popCrackRate[s] = 28 + this.rnd01() * 28; // ~18-36 ms kuru metalik çıtırtı
  }

  setState(m) {
    this.tRpm = Math.max(0, Math.min(10000, m.rpm || 0));
    this.tLoad = Math.max(0, Math.min(1, m.load || 0));
    this.tThrottle = Math.max(0, Math.min(1, m.throttle || 0));
    this.tBoost = Math.max(0, Math.min(2, m.boost || 0));
    this.tTurboRpm = Math.max(0, Math.min(200000, m.turboRpm || 0));
    this.tRunning = m.running ? 1 : 0;
    this.tLimiter = m.limiter ? 1 : 0;
    if (m.startDuck !== undefined) this.tStartDuck = Math.max(0, Math.min(1, m.startDuck));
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
      this.stabEnv = Math.min(1.0, this.stabEnv + dThr * 1.45);
    }
    if (this.tRunning && this.tRpm > 2400 && dThr < -0.14 && this.tThrottle < 0.09) {
      this.overrunEnv = Math.min(1.0, this.overrunEnv + Math.min(1, (-dThr) * 1.25));
      this.triggerPop(this.rnd() > 0 ? 1 : 0, 0.42 + 0.34 * Math.min(1, (this.tRpm - 2000) / 5500), Math.min(1, this.tRpm / this.redline));
      this.crackleCool = 0.045 + this.rnd01() * 0.075;
    }
    if ((this.prevLoad - this.tLoad) > 0.09 && this.tBoost > 0.45 && this.divCool <= 0) {
      this.divEnv = Math.min(1.0, (this.tBoost / 1.35) * 0.92);
      this.divPh = 0;
      this.divCool = 0.38;
    }
    this.prevThrottle = this.tThrottle;
    this.prevLoad = this.tLoad;
  }

  render(L, R, len) {
    const sr = this.sr;
    const invSr = this.invSr;
    const redline = this.redline;
    const pi = 3.141592653589793;
    const pi2 = 6.283185307179586;
    const smoothF = 1 - Math.exp(-invSr / 0.015);
    const smoothS = 1 - Math.exp(-invSr / 0.048);
    const smoothLim = 1 - Math.exp(-invSr / 0.0028);
    const smoothDuck = 1 - Math.exp(-invSr / 0.022);
    const clampF = f => Math.min(sr * 0.22, f);

    // Sabit fiziksel Ferrari F154 egzoz gövde formantları (devirle ötmez!)
    const f1F = 2 * Math.sin(pi * clampF(108) * invSr);
    const f2F = 2 * Math.sin(pi * clampF(285) * invSr);
    const f3F = 2 * Math.sin(pi * clampF(760) * invSr);
    const f4F = 2 * Math.sin(pi * clampF(1540) * invSr);
    const f5F = 2 * Math.sin(pi * clampF(3050) * invSr);
    const vacF = 2 * Math.sin(pi * clampF(165) * invSr);
    const offLpC = 1 - Math.exp(-pi2 * 1700 * invSr);
    const crkF = 2 * Math.sin(pi * clampF(1680) * invSr);
    const crk2F = 2 * Math.sin(pi * clampF(2780) * invSr);
    const inF = 2 * Math.sin(pi * clampF(240 + 130 * this.throttle) * invSr);

    // Stereo çift IHI turbo aerodinamik bantları (yumuşak basınçlı hava akışı)
    const tbFreq0 = clampF(2450 + Math.min(1, this.turboRpm / 190000) * 3200);
    const tbFreq1 = clampF(tbFreq0 * 1.03);
    const tbpF0 = 2 * Math.sin(pi * tbFreq0 * invSr);
    const tbpF1 = 2 * Math.sin(pi * tbFreq1 * invSr);
    const tbp2F0 = 2 * Math.sin(pi * clampF(tbFreq0 * 0.56) * invSr);
    const tbp2F1 = 2 * Math.sin(pi * clampF(tbFreq1 * 0.56) * invSr);
    const boostNormB = Math.min(1.2, this.boost / 1.35);
    const divF0 = 2 * Math.sin(pi * clampF(1850 + boostNormB * 880) * invSr);
    const divF1 = 2 * Math.sin(pi * clampF(2140 + boostNormB * 960) * invSr);

    // Blok-bazlı log-RPM bölge ağırlıkları
    const effRpmB = Math.max(480, this.rpm);
    const logRB = Math.log(effRpmB);
    this.computeWeights(this.onZones, this.onW, logRB, effRpmB);
    this.computeWeights(this.offZones, this.offW, logRB, effRpmB);

    for (let i = 0; i < len; i++) {
      this.rpm += (this.tRpm - this.rpm) * smoothF;
      this.load += (this.tLoad - this.load) * smoothF;
      this.throttle += (this.tThrottle - this.throttle) * smoothF;
      this.boost += (this.tBoost - this.boost) * smoothS;
      this.turboRpm += (this.tTurboRpm - this.turboRpm) * smoothS;
      this.running += (this.tRunning - this.running) * smoothF;
      this.limiter = this.tLimiter;
      this.startDuck += (this.tStartDuck - this.startDuck) * smoothDuck;
      this.exhaustFacing += (this.tExhaustFacing - this.exhaustFacing) * smoothS;
      this.closeness += (this.tCloseness - this.closeness) * smoothS;
      this.cutaway += (this.tCutaway - this.cutaway) * smoothS;
      this.pan += (this.tPan - this.pan) * smoothS;

      if (this.stabEnv > 0.0004) this.stabEnv *= 1 - invSr * 6.5;
      else this.stabEnv = 0;
      if (this.divCool > 0) this.divCool -= invSr;
      if (this.crackleCool > 0) this.crackleCool -= invSr;

      const rpm = this.rpm;
      const alive = rpm < 25 ? 0 : (rpm > 240 ? 1 : rpm / 240);
      if (alive <= 0.0004 && this.shutEnv <= 0.001) {
        L[i] = 0; R[i] = 0;
        continue;
      }

      const rpmNorm = Math.min(1.06, rpm / redline);
      const effLoad = Math.min(1, this.load + this.stabEnv * 0.24);
      const effThr = Math.min(1, this.throttle + this.stabEnv * 0.28);
      const boostNorm = Math.min(1.2, this.boost / 1.35);
      const rough = Math.max(0, Math.min(1, 1 - (rpm - 750) / 1300));
      const hiRpmLift = rpm > 4600 ? Math.min(1, (rpm - 4600) / 3000) : 0;

      // Düşük hızlı organik rölanti/yanma düzensizliği (±%1.6 rölanti, ±%0.15 yüksek devir)
      if (--this.jitHold <= 0) {
        this.jitHold = Math.floor(sr * (0.045 + this.rnd01() * 0.055));
        this.jitTarget = this.rnd();
      }
      this.jit += (this.jitTarget - this.jit) * invSr * 11;
      const jitAmp = 0.0015 + 0.0145 * rough;
      const instRpm = rpm * (1 + this.jit * jitAmp);

      // Ana ateşleme çevrim integratörü
      const dCyc = (instRpm * 0.06666666666666667) * invSr;
      this.fireCycles += dCyc;
      if (this.fireCycles >= 1.0) {
        this.fireCycles -= 1.0;
        this.grainCyc = (this.grainCyc + 1) | 0;
        if (this.grainCyc >= 1000000) this.grainCyc = 0;

        // Ateşlemeye kilitli düzensiz ve yırtıcı ECU devir kesici
        if (this.limiter > 0.5 && this.running > 0.5) {
          this.limSeq = (this.limSeq + 1) | 0;
          const prevCut = this.limCut;
          const r = this.rnd01();
          this.limCut = (r < 0.48 || (this.limSeq % 7 === 0)) ? 1 : 0;
          // Yakıt yeniden ateşlendiğinde kuru, şaklayan Inconel patlaması
          if (prevCut && !this.limCut && this.rnd01() < 0.62) {
            this.triggerPop(this.rnd() > 0 ? 1 : 0, 0.52 + this.rnd01() * 0.34, rpmNorm);
          }
        } else {
          this.limCut = 0;
        }
      }
      const limTarget = (this.limiter > 0.5 && this.limCut) ? 0.18 : 1.0;
      this.limEnv += (limTarget - this.limEnv) * smoothLim;

      // Faz kilitli granüler çift yuva penceresi (sıfır genlikte integer çevrim kaydırma)
      this.grainPhase += this.grainRate * invSr;
      if (this.grainPhase >= 1.0) {
        this.grainPhase -= 1.0;
        this.slotBReset = false;
        this.grainRate = 2.05 + this.rnd01() * 0.65;
        this.randomizeSlots(0);
      } else if (!this.slotBReset && this.grainPhase >= 0.5) {
        this.slotBReset = true;
        this.randomizeSlots(1);
      }
      const wA = 0.5 - 0.5 * Math.cos(pi2 * this.grainPhase);
      const wB = 1.0 - wA;
      const frac = this.fireCycles;
      const gc = this.grainCyc;

      // Pembe gürültü üretimi (sol ve sağ ayrık)
      const wn0 = this.rnd(), wn1 = this.rnd();
      this.pk0a = 0.997 * this.pk0a + wn0 * 0.029;
      this.pk0b = 0.985 * this.pk0b + wn0 * 0.032;
      this.pk0c = 0.950 * this.pk0c + wn0 * 0.048;
      const pink0 = (this.pk0a + this.pk0b + this.pk0c + wn0 * 0.18) * 1.45;
      this.pk1a = 0.997 * this.pk1a + wn1 * 0.029;
      this.pk1b = 0.985 * this.pk1b + wn1 * 0.032;
      this.pk1c = 0.950 * this.pk1c + wn1 * 0.048;
      const pink1 = (this.pk1a + this.pk1b + this.pk1c + wn1 * 0.18) * 1.45;

      // İki bankadan faz-kilitli çift egzoz ucu örneklemesi
      let onL = 0, onR = 0, offL = 0, offR = 0;
      if (this.hasReal) {
        for (let zi = 0; zi < this.nOn; zi++) {
          const w = this.onW[zi];
          if (w < 0.002) continue;
          const z = this.onZones[zi];
          const halfC = z.cycles >> 1;
          const lS = wA * this.readCubic(z, gc + this.onShiftAL[zi], frac) +
                     wB * this.readCubic(z, gc + this.onShiftBL[zi], frac);
          const rS = wA * this.readCubic(z, gc + halfC + this.onShiftAR[zi], frac) +
                     wB * this.readCubic(z, gc + halfC + this.onShiftBR[zi], frac);
          onL += lS * w;
          onR += rS * w;
        }
        for (let zi = 0; zi < this.nOff; zi++) {
          const w = this.offW[zi];
          if (w < 0.002) continue;
          const z = this.offZones[zi];
          const halfC = z.cycles >> 1;
          const lS = wA * this.readCubic(z, gc + this.offShiftAL[zi], frac) +
                     wB * this.readCubic(z, gc + this.offShiftBL[zi], frac);
          const rS = wA * this.readCubic(z, gc + halfC + this.offShiftAR[zi], frac) +
                     wB * this.readCubic(z, gc + halfC + this.offShiftBR[zi], frac);
          offL += lS * w;
          offR += rS * w;
        }
      } else {
        // Birim testler için WAV olmadan güvenli çoklu harmonik geri dönüş
        const ph = pi2 * frac;
        const base = Math.sin(ph) * 0.45 + Math.sin(ph * 2) * 0.30 + Math.sin(ph * 3) * 0.16;
        onL = base + pink0 * 0.08 * (0.3 + effLoad);
        onR = Math.sin(ph + 0.04) * 0.45 + Math.sin(ph * 2) * 0.30 + Math.sin(ph * 3) * 0.16 + pink1 * 0.08 * (0.3 + effLoad);
        offL = Math.sin(ph) * 0.32 + Math.sin(ph * 2) * 0.14;
        offR = Math.sin(ph + 0.04) * 0.32 + Math.sin(ph * 2) * 0.14;
      }

      // Off-throttle vakumlu motor freni tınısı (1.7 kHz LPF + 165 Hz oyuk göğüs rezonansı)
      const coastT = (this.running > 0.5 && this.throttle < 0.09 && rpm > 1800) ? Math.min(1, (rpm - 1800) / 3600) : 0;
      this.coastEnv += (coastT - this.coastEnv) * invSr * 5.0;
      this.offLp0 += (offL - this.offLp0) * offLpC;
      this.offLp1 += (offR - this.offLp1) * offLpC;
      this.vacL0 += vacF * this.vacB0;
      this.vacB0 += vacF * (this.offLp0 - this.vacL0 - 0.68 * this.vacB0);
      this.vacL1 += vacF * this.vacB1;
      this.vacB1 += vacF * (this.offLp1 - this.vacL1 - 0.68 * this.vacB1);
      const offColL = this.offLp0 * 0.84 + this.vacB0 * (0.28 + 0.28 * this.coastEnv);
      const offColR = this.offLp1 * 0.84 + this.vacB1 * (0.28 + 0.28 * this.coastEnv);

      // Yük bazlı smoothstep banka çapraz geçişi (sakin sürüş/decel <-> WOT yırtıcılığı)
      const lmU = Math.max(0, Math.min(1, (effLoad - 0.06) / 0.66));
      const loadMix = lmU * lmU * (3 - 2 * lmU);
      const coreL = offColL + (onL - offColL) * loadMix;
      const coreR = offColR + (onR - offColR) * loadMix;

      // Perspektif katsayıları
      const frontAmt = 1 - this.exhaustFacing;
      const mechView = (0.36 + 0.64 * this.closeness) * (0.52 + 0.48 * frontAmt + 0.58 * this.cutaway);
      const exhView = (0.68 + 0.32 * this.exhaustFacing) * (0.72 + 0.28 * this.closeness);

      // Asimetrik şok dalgası doygunluğu (yüksek devirde gerçek dalga şeklinden doğal armonik ateş)
      const valveOpen = Math.max(0, Math.min(1, (rpmNorm - 0.18) * 1.55 + (effLoad - 0.24) * 1.10));
      const drive = 0.94 + 0.78 * effLoad + 0.54 * hiRpmLift * (0.4 + 0.6 * effLoad);
      const asym = 0.16 * effLoad;
      const satL = this.fastTanh((coreL + asym * (coreL * coreL - 0.04)) * drive);
      const satR = this.fastTanh((coreR + asym * (coreR * coreR - 0.04)) * drive);

      // Paralel sabit fiziksel Ferrari F154 egzoz gövde formantları
      this.f1L0 += f1F * this.f1B0; this.f1B0 += f1F * (satL - this.f1L0 - 0.90 * this.f1B0);
      this.f1L1 += f1F * this.f1B1; this.f1B1 += f1F * (satR - this.f1L1 - 0.90 * this.f1B1);
      this.f2L0 += f2F * this.f2B0; this.f2B0 += f2F * (satL - this.f2L0 - 0.80 * this.f2B0);
      this.f2L1 += f2F * this.f2B1; this.f2B1 += f2F * (satR - this.f2L1 - 0.80 * this.f2B1);
      this.f3L0 += f3F * this.f3B0; this.f3B0 += f3F * (satL - this.f3L0 - 0.69 * this.f3B0);
      this.f3L1 += f3F * this.f3B1; this.f3B1 += f3F * (satR - this.f3L1 - 0.69 * this.f3B1);
      this.f4L0 += f4F * this.f4B0; this.f4B0 += f4F * (satL - this.f4L0 - 0.66 * this.f4B0);
      this.f4L1 += f4F * this.f4B1; this.f4B1 += f4F * (satR - this.f4L1 - 0.66 * this.f4B1);
      this.f5L0 += f5F * this.f5B0; this.f5B0 += f5F * (satL - this.f5L0 - 0.71 * this.f5B0);
      this.f5L1 += f5F * this.f5B1; this.f5B1 += f5F * (satR - this.f5L1 - 0.71 * this.f5B1);

      const gChest = 0.22 + 0.14 * (1 - rpmNorm) + 0.10 * effLoad;
      const gThroat = 0.16 + 0.12 * effLoad;
      const gBody = 0.10 + 0.12 * valveOpen;
      const gInconel = (0.06 + 0.30 * valveOpen * effLoad) * (0.75 + 0.25 * this.exhaustFacing);
      const gScream = 0.28 * hiRpmLift * (0.35 + 0.65 * effLoad) * valveOpen;

      let exhL = satL * 0.84 + this.f1B0 * gChest + this.f2B0 * gThroat + this.f3B0 * gBody + this.f4B0 * gInconel + this.f5B0 * gScream;
      let exhR = satR * 0.84 + this.f1B1 * gChest + this.f2B1 * gThroat + this.f3B1 * gBody + this.f4B1 * gInconel + this.f5B1 * gScream;

      // Aktif egzoz baypas valfi (2 kutuplu LPF: rölantide 2.0 kHz -> WOT'ta 13.0 kHz)
      const distLp = 1 - (1 - this.closeness) * 0.30;
      const viewLp = (0.78 + 0.24 * this.exhaustFacing) * distLp;
      const lpHz = Math.min(sr * 0.42, Math.max(950, (2000 + 11000 * Math.pow(valveOpen, 0.82)) * viewLp));
      const lpC = 1 - Math.exp(-pi2 * lpHz * invSr);
      this.vLp0a += (exhL - this.vLp0a) * lpC; this.vLp0b += (this.vLp0a - this.vLp0b) * lpC;
      this.vLp1a += (exhR - this.vLp1a) * lpC; this.vLp1b += (this.vLp1a - this.vLp1b) * lpC;

      const exhGain = (0.74 + 0.44 * effLoad + 0.22 * rpmNorm) * (this.running > 0.5 ? 1 : 0.36) * exhView * this.limEnv * this.startDuck * alive;
      exhL = this.vLp0b * exhGain;
      exhR = this.vLp1b * exhGain;

      // Kuru çift-bant Inconel overrun pop & burble (sadece keskin gaz bırakma sonrası)
      if (this.overrunEnv > 0.008) {
        this.overrunEnv *= 1 - invSr * 0.90; // ~1.1 s sönüm
        if (this.throttle < 0.09 && rpm > 2150 && this.running > 0.5 && this.crackleCool <= 0) {
          if (this.rnd01() < 0.011 * this.overrunEnv * (0.48 + 0.78 * rpmNorm)) {
            this.triggerPop(this.rnd() > 0 ? 1 : 0, 0.38 + this.rnd01() * 0.58, rpmNorm);
            this.crackleCool = 0.036 + this.rnd01() * 0.11;
          }
        }
      } else {
        this.overrunEnv = 0;
      }

      let popL = 0, popR = 0;
      if (this.popEnv[0] > 0.002 || this.popCrackEnv[0] > 0.002) {
        this.popPh[0] += pi2 * this.popFreq[0] * invSr;
        const thump0 = Math.sin(this.popPh[0]) * this.popEnv[0];
        this.crkL0 += crkF * this.crkB0;
        this.crkB0 += crkF * (pink0 - this.crkL0 - 0.48 * this.crkB0);
        this.crk2L0 += crk2F * this.crk2B0;
        this.crk2B0 += crk2F * (pink0 - this.crk2L0 - 0.44 * this.crk2B0);
        const raw0 = (thump0 * 0.19 + (this.crkB0 * 0.30 + this.crk2B0 * 0.24) * this.popCrackEnv[0]) * exhView;
        popL = Math.max(-0.36, Math.min(0.36, raw0));
        this.popEnv[0] *= 1 - invSr * this.popDecRate[0];
        this.popCrackEnv[0] *= 1 - invSr * this.popCrackRate[0];
      }
      if (this.popEnv[1] > 0.002 || this.popCrackEnv[1] > 0.002) {
        this.popPh[1] += pi2 * this.popFreq[1] * invSr;
        const thump1 = Math.sin(this.popPh[1]) * this.popEnv[1];
        this.crkL1 += crkF * this.crkB1;
        this.crkB1 += crkF * (pink1 - this.crkL1 - 0.48 * this.crkB1);
        this.crk2L1 += crk2F * this.crk2B1;
        this.crk2B1 += crk2F * (pink1 - this.crk2L1 - 0.44 * this.crk2B1);
        const raw1 = (thump1 * 0.19 + (this.crkB1 * 0.30 + this.crk2B1 * 0.24) * this.popCrackEnv[1]) * exhView;
        popR = Math.max(-0.36, Math.min(0.36, raw1));
        this.popEnv[1] *= 1 - invSr * this.popDecRate[1];
        this.popCrackEnv[1] *= 1 - invSr * this.popCrackRate[1];
      }

      // 350-bar Bosch GDI enjeksiyon mikro çıtırtısı + zincir nefesi (temiz rölantide yakın-mikrofon canlılığı)
      const dTheta = instRpm * 6 * invSr;
      let theta = this.theta + dTheta;
      if (theta >= 720) theta -= 720;
      this.theta = theta;
      let gdiSum = 0;
      if (rpm < 2800 && this.running > 0.15) {
        for (let c = 0; c < this.nCyl; c++) {
          const cyl = this.cyls[c];
          let psi = theta - cyl.fire;
          if (psi < 0) psi += 720;
          this.sinceFire[c] += dTheta;
          if (this.prevPsi[c] > 600 && psi < 120 && this.sinceFire[c] > 360) {
            this.sinceFire[c] = 0;
            this.gdiEnv[c] = (0.58 + 0.42 * effLoad) * this.cylGain[c];
            this.gdiPh[c] = 0;
          }
          this.prevPsi[c] = psi;
          if (this.gdiEnv[c] > 0.004) {
            this.gdiPh[c] += pi2 * (2750 + c * 210 + this.jit * 45) * invSr;
            gdiSum += (Math.sin(this.gdiPh[c]) + 0.35 * Math.sin(this.gdiPh[c] * 1.87)) * this.gdiEnv[c];
            this.gdiEnv[c] *= 1 - invSr * 2600; // <2 ms kuru çıtırtı
          }
        }
      }
      const gdiFade = Math.max(0, 1 - (rpm - 900) / 1900);
      this.chainLp += (pink0 - this.chainLp) * 0.14;
      const mechSig = (gdiSum * 0.025 * gdiFade + this.chainLp * 0.014 * gdiFade) * mechView * this.running * this.startDuck;

      // Karbon emme plenumu yutkunması (gaz tepkisi / WOT / ön bakış)
      const firePulse = Math.sin(pi2 * frac);
      const inSrc0 = firePulse * 0.48 + pink0 * 0.52;
      const inSrc1 = Math.sin(pi2 * frac + 0.09) * 0.48 + pink1 * 0.52;
      this.inL0 += inF * this.inB0; this.inB0 += inF * (inSrc0 - this.inL0 - 0.58 * this.inB0);
      this.inL1 += inF * this.inB1; this.inB1 += inF * (inSrc1 - this.inL1 - 0.58 * this.inB1);
      const inGain = (0.042 * effThr + 0.092 * this.stabEnv) * (0.45 + 0.55 * rpmNorm) * (0.58 + 0.42 * frontAmt) * this.running * this.startDuck;

      // Çift IHI turbo: saf aerodinamik basınçlı hava akışı (tiz sinüs düdüğü yok!)
      const bPow = boostNorm * Math.sqrt(Math.max(0, boostNorm)) * boostNorm * 0.85; // ~boost^1.8
      const tbA = Math.min(0.052, 0.036 * bPow * alive);
      this.tbpL0 += tbpF0 * this.tbpB0; this.tbpB0 += tbpF0 * (pink0 - this.tbpL0 - 0.22 * this.tbpB0);
      this.tbpL1 += tbpF1 * this.tbpB1; this.tbpB1 += tbpF1 * (pink1 - this.tbpL1 - 0.22 * this.tbpB1);
      this.tbp2L0 += tbp2F0 * this.tbp2B0; this.tbp2B0 += tbp2F0 * (pink0 - this.tbp2L0 - 0.34 * this.tbp2B0);
      this.tbp2L1 += tbp2F1 * this.tbp2B1; this.tbp2B1 += tbp2F1 * (pink1 - this.tbp2L1 - 0.34 * this.tbp2B1);
      // Çok hafif, neredeyse fısıltı düzeyinde pervane hava izi
      this.impPh0 += pi2 * tbFreq0 * (1 + 0.008 * pink0) * invSr;
      if (this.impPh0 > pi2) this.impPh0 -= pi2;
      this.impPh1 += pi2 * tbFreq1 * (1 + 0.008 * pink1) * invSr;
      if (this.impPh1 > pi2) this.impPh1 -= pi2;
      const tbHint = 0.0018 * bPow * alive;
      const turboL = (this.tbpB0 * 0.72 + this.tbp2B0 * 0.45) * tbA + Math.sin(this.impPh0) * tbHint;
      const turboR = (this.tbpB1 * 0.72 + this.tbp2B1 * 0.45) * tbA + Math.sin(this.impPh1) * tbHint;

      // Diverter / kompresör dalgalanması (pssh-tu-tu — sadece yüksek boost'ta keskin bırakışta)
      let divL = 0, divR = 0;
      if (this.divEnv > 0.003) {
        this.divL0 += divF0 * this.divB0; this.divB0 += divF0 * (pink0 - this.divL0 - 0.36 * this.divB0);
        this.divL1 += divF1 * this.divB1; this.divB1 += divF1 * (pink1 - this.divL1 - 0.36 * this.divB1);
        this.divPh += pi2 * 19.5 * invSr;
        const flutter = 0.52 + 0.48 * Math.sin(this.divPh);
        const dg = this.divEnv * flutter * 0.16;
        divL = this.divB0 * dg;
        divR = this.divB1 * dg;
        this.divEnv *= 1 - invSr * 6.4;
      }

      // YASA MGU-K ultra-ince eksenel akılı elektrik torku uğultusu
      const mguFreq = 210 + rpm * 0.22;
      this.mguPh += pi2 * mguFreq * invSr;
      if (this.mguPh > pi2) this.mguPh -= pi2;
      const mguSig = Math.sin(this.mguPh) * 0.0035 * this.running * (0.25 + 0.75 * effLoad) * Math.min(1, rpm / 1800) * (0.65 + 0.35 * this.cutaway);

      // Motor kapatma sönümlemesi (2-3 yumuşak kompresyon vuruntusu)
      let shutSig = 0;
      if (this.shutEnv > 0.004) {
        this.shutLp += (pink0 - this.shutLp) * 0.05;
        this.shutPh += pi2 * Math.max(7.5, rpm * 0.066) * invSr;
        const chug = Math.max(0, Math.sin(this.shutPh));
        shutSig = (chug * chug * 0.12 + this.shutLp * 0.06) * this.shutEnv;
        this.shutEnv *= 1 - invSr * 2.1;
      }

      const common = mechSig + mguSig + shutSig;
      const panL = Math.min(1.12, Math.max(0.72, 1 - this.pan));
      const panR = Math.min(1.12, Math.max(0.72, 1 + this.pan));
      const mixL = (exhL + popL + this.inB0 * inGain + turboL + divL + common) * panL;
      const mixR = (exhR + popR + this.inB1 * inGain + turboR + divR + common) * panR;

      // Hafif DC blocker + yumuşak güvenlik sınırlayıcısı
      const outL = mixL - this.dcX0 + 0.996 * this.dcY0; this.dcX0 = mixL; this.dcY0 = outL;
      const outR = mixR - this.dcX1 + 0.996 * this.dcY1; this.dcX1 = mixR; this.dcY1 = outR;
      L[i] = this.fastTanh(outL * 1.05) * 0.86;
      R[i] = this.fastTanh(outR * 1.05) * 0.86;
    }
  }
}

// ---------- AudioWorklet 2: Sabit Formantlı Fiziksel Dalga Kılavuzu v4 (yedek/karşılaştırma kipi) ----------
class SF90PhysicsDSP {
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
    this.cyls = opts.cyls || [];
    this.nCyl = this.cyls.length || 8;

    this.theta = 0; this.rpm = 0; this.load = 0; this.throttle = 0; this.boost = 0;
    this.turboRpm = 0; this.vvtE = 0; this.vvtI = 0; this.pEvo = 2.8;
    this.running = 0; this.limiter = 0;
    this.exhaustFacing = 0.5; this.closeness = 0.55; this.cutaway = 0; this.pan = 0;

    this.tRpm = 0; this.tLoad = 0; this.tThrottle = 0; this.tBoost = 0; this.tTurboRpm = 0;
    this.tVvtE = 0; this.tVvtI = 0; this.tPEvo = 2.8; this.tRunning = 0; this.tLimiter = 0;
    this.tExhaustFacing = 0.5; this.tCloseness = 0.55; this.tCutaway = 0; this.tPan = 0;

    this.prevRunning = 0; this.prevThrottle = 0; this.prevLoad = 0;
    this.startFlare = 0; this.stabEnv = 0; this.shutEnv = 0; this.shutPh = 0;
    this.overrunEnergy = 0; this.popCooldown = 0; this.coastEnv = 0;
    this.diverterEnv = 0; this.diverterCool = 0; this.diverterPh = 0;
    this.limCounter = 0; this.limEnv = 1;
    this.jit = 0; this.jitTarget = 0; this.jitHold = 0;
    this.seed = 0x154fa94;
    this.cExhSmooth = 540;

    this.cylEnergy = new Float32Array(8).fill(1);
    this.cylJitter = new Float32Array(8);
    this.cylCut = new Uint8Array(8);
    this.sinceFire = new Float32Array(8).fill(720);
    this.cylGain = new Float32Array([1.06, 0.92, 1.08, 0.94, 0.95, 1.06, 0.92, 1.02]);
    this.prevPsi = new Float32Array(8);
    for (let c = 0; c < this.nCyl; c++) {
      this.prevPsi[c] = ((0 - this.cyls[c].fire) % 720 + 720) % 720;
    }
    this.prevMdot = new Float32Array(8);
    this.dmdotLp = new Float32Array(8);
    this.prevInMdot = new Float32Array(8);
    this.gdiEnv = new Float32Array(8);
    this.gdiPh = new Float32Array(8);

    // Ön-ayrılmış kesirli gecikme dizileri (sıfır GC)
    this.rMask = 255;
    this.rBufs = Array.from({ length: 8 }, () => new Float32Array(256));
    this.runnerLens = new Float32Array([0.50, 0.535, 0.515, 0.55, 0.52, 0.555, 0.505, 0.54]);
    this.rDelays = new Float32Array(8);
    this.rIdx = 0;

    this.tMask = 511;
    this.tBuf0 = new Float32Array(512);
    this.tBuf1 = new Float32Array(512);
    this.tIdx = 0;

    // Pembe gürültü ve gaz türbülans durumları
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
    this.outDcX0 = 0; this.outDcY0 = 0;
    this.outDcX1 = 0; this.outDcY1 = 0;

    // SABİT fiziksel Ferrari F154 egzoz gövde formantları (kazoo chirp yok!)
    this.f1L0 = 0; this.f1B0 = 0; this.f1L1 = 0; this.f1B1 = 0; // 108 Hz
    this.f2L0 = 0; this.f2B0 = 0; this.f2L1 = 0; this.f2B1 = 0; // 275 Hz
    this.f3L0 = 0; this.f3B0 = 0; this.f3L1 = 0; this.f3B1 = 0; // 690 Hz
    this.f4L0 = 0; this.f4B0 = 0; this.f4L1 = 0; this.f4B1 = 0; // 1520 Hz
    this.f5L0 = 0; this.f5B0 = 0; this.f5L1 = 0; this.f5B1 = 0; // 2950 Hz
    this.inL0 = 0; this.inB0 = 0; this.inL1 = 0; this.inB1 = 0;
    this.blkL = 0; this.blkB = 0;

    this.popEnv = new Float32Array(2);
    this.popPh = new Float32Array(2);
    this.popFreq = new Float32Array([140, 162]);
    this.popCrackEnv = new Float32Array(2);
    this.popCrackRate = new Float32Array([36, 40]);
    this.popDecRate = new Float32Array([48, 54]);
    this.popB = new Float32Array(2);
    this.popS = new Float32Array(2);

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

  rnd01() {
    return (this.rnd() + 1) * 0.5;
  }

  fastTanh(x) {
    if (x > 3) return 1;
    if (x < -3) return -1;
    const x2 = x * x;
    return x * (27 + x2) / (27 + 9 * x2);
  }

  triggerPop(side, strength, rpmNorm) {
    const s = side ? 1 : 0;
    const amp = Math.min(0.95, Math.max(0.25, strength));
    this.popEnv[s] = Math.min(1.0, Math.max(this.popEnv[s], amp));
    this.popPh[s] = 0;
    this.popFreq[s] = 120 + this.rnd01() * 55 + rpmNorm * 24;
    this.popDecRate[s] = 40 + this.rnd01() * 26;
    this.popCrackEnv[s] = Math.min(1.0, Math.max(this.popCrackEnv[s], amp * 0.85));
    this.popCrackRate[s] = 28 + this.rnd01() * 26;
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
      this.stabEnv = Math.min(1.0, this.stabEnv + dThr * 1.4);
    }
    if (this.tRunning && this.tRpm > 2400 && dThr < -0.14 && this.tThrottle < 0.09) {
      this.overrunEnergy = Math.min(1.0, this.overrunEnergy + Math.min(1, (-dThr) * 1.3));
      this.triggerPop(this.rnd() > 0 ? 1 : 0, 0.45 + 0.35 * Math.min(1, (this.tRpm - 2000) / 5500), Math.min(1, this.tRpm / this.redline));
    }
    if ((this.prevLoad - this.tLoad) > 0.085 && this.tBoost > 0.42 && this.diverterCool <= 0) {
      this.diverterEnv = Math.min(1.0, (this.tBoost / 1.35) * 0.90);
      this.diverterPh = 0;
      this.diverterCool = 0.38;
    }
    this.prevThrottle = this.tThrottle;
    this.prevLoad = this.tLoad;
  }

  render(L, R, len) {
    const sr = this.sr;
    const invSr = this.invSr;
    const redline = this.redline;
    const smoothFast = 1 - Math.exp(-invSr / 0.015);
    const smoothSlow = 1 - Math.exp(-invSr / 0.045);
    const rMask = this.rMask;
    const tMask = this.tMask;
    const rDelays = this.rDelays;
    const evoBase = this.evo, evcBase = this.evc, ivoBase = this.ivo, ivcBase = this.ivc;
    const pi = 3.141592653589793;
    const pi2 = 6.283185307179586;
    const deg2rad = 0.017453292519943295;

    const rpmRef = Math.max(60, this.rpm);
    const rpmNormB = Math.min(1.06, rpmRef / redline);
    const loadRef = Math.min(1, this.load + this.startFlare * 0.42);
    const thrRef = Math.min(1, this.throttle + this.startFlare * 0.35);
    const boostNormB = Math.min(1.2, this.boost / 1.35);

    const cExhTarget = 520 + 185 * (0.38 * rpmNormB + 0.62 * loadRef);
    this.cExhSmooth += (cExhTarget - this.cExhSmooth) * 0.25;
    const cExh = this.cExhSmooth;
    for (let c = 0; c < 8; c++) {
      let d = (this.runnerLens[c] / cExh) * sr;
      rDelays[c] = d < 8 ? 8 : (d > 240 ? 240 : d);
    }

    let tDel0 = (1.04 / (cExh * 0.78)) * sr;
    tDel0 = tDel0 < 14 ? 14 : (tDel0 > 480 ? 480 : tDel0);
    const tDel0I = tDel0 | 0, tDel0F = tDel0 - tDel0I;
    let tDel1 = (1.15 / (cExh * 0.78)) * sr;
    tDel1 = tDel1 < 14 ? 14 : (tDel1 > 480 ? 480 : tDel1);
    const tDel1I = tDel1 | 0, tDel1F = tDel1 - tDel1I;

    const clampF = f => Math.min(sr * 0.22, f);
    // Sabit fiziksel boru ve kolektör formantları
    const f1F = 2 * Math.sin(pi * clampF(108) * invSr);
    const f2F = 2 * Math.sin(pi * clampF(275) * invSr);
    const f3F = 2 * Math.sin(pi * clampF(690) * invSr);
    const f4F = 2 * Math.sin(pi * clampF(1520) * invSr);
    const f5F = 2 * Math.sin(pi * clampF(2950) * invSr);
    const vacF = 2 * Math.sin(pi * clampF(160) * invSr);
    const inF = 2 * Math.sin(pi * clampF(230 + 135 * thrRef) * invSr);
    const blkF = 2 * Math.sin(pi * clampF(620) * invSr);
    const popF = 2 * Math.sin(pi * clampF(1550) * invSr);
    const turboFreq0 = clampF(2400 + Math.min(1, this.turboRpm / 190000) * 3200);
    const turboFreq1 = clampF(turboFreq0 * 1.03);
    const tbpF0 = 2 * Math.sin(pi * turboFreq0 * invSr);
    const tbpF1 = 2 * Math.sin(pi * turboFreq1 * invSr);
    const divF = 2 * Math.sin(pi * clampF(1850 + boostNormB * 860) * invSr);

    const dLpC = 1 - Math.exp(-pi2 * (1450 + 2200 * rpmNormB + 650 * loadRef) * invSr);
    const gasC = 1 - Math.exp(-pi2 * (1200 + 2600 * rpmNormB + 850 * loadRef) * invSr);
    const plumeC = 1 - Math.exp(-pi2 * (260 + 180 * rpmNormB) * invSr);
    const turbCut = 1 - Math.exp(-pi2 * (580 + 1150 * rpmNormB) * invSr);
    const offLpC = 1 - Math.exp(-pi2 * 1650 * invSr);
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
      this.exhaustFacing += (this.tExhaustFacing - this.exhaustFacing) * smoothSlow;
      this.closeness += (this.tCloseness - this.closeness) * smoothSlow;
      this.cutaway += (this.tCutaway - this.cutaway) * smoothSlow;
      this.pan += (this.tPan - this.pan) * smoothSlow;

      if (this.startFlare > 0.0005) this.startFlare *= 1 - invSr * 2.4;
      else this.startFlare = 0;
      if (this.stabEnv > 0.0005) this.stabEnv *= 1 - invSr * 7.8;
      else this.stabEnv = 0;
      if (this.diverterCool > 0) this.diverterCool -= invSr;

      const rpm = this.rpm;
      const alive = rpm < 260 ? rpm / 260 : 1;
      if (alive < 0.0005 && this.shutEnv < 0.002) {
        L[i] = 0; R[i] = 0;
        continue;
      }

      const rpmNorm = Math.min(1.06, rpm / redline);
      const effLoad = Math.min(1, this.load + this.startFlare * 0.45 + this.stabEnv * 0.22);
      const effThr = Math.min(1, this.throttle + this.startFlare * 0.36 + this.stabEnv * 0.28);
      const boostNorm = Math.min(1.2, this.boost / 1.35);
      const valveOpen = Math.max(0, Math.min(1, (rpmNorm - 0.20) * 1.60 + (effLoad - 0.26) * 1.15));
      const rough = Math.max(0, Math.min(1, 1 - (rpm - 750) / 1400));
      const hiRpmLift = rpm > 4600 ? Math.min(1, (rpm - 4600) / 3000) : 0;

      if (--this.jitHold <= 0) {
        this.jitHold = Math.floor(sr * (0.04 + this.rnd01() * 0.05));
        this.jitTarget = this.rnd();
      }
      this.jit += (this.jitTarget - this.jit) * invSr * 12;
      const instRpm = rpm * (1 + this.jit * (0.004 + 0.032 * rough));
      const dTheta = instRpm * 6 * invSr;
      let theta = this.theta + dTheta;
      if (theta >= 720) theta -= 720;
      this.theta = theta;

      // Pembe gürültü (doğal gaz türbülansı için beyaz gürültü yerine)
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
      const plumeAc0 = (this.plumeLp0 - this.plumeHp0) * 3.0;
      this.plumeLp1 += (pink1 - this.plumeLp1) * plumeC;
      this.plumeHp1 += (this.plumeLp1 - this.plumeHp1) * 0.015;
      const plumeAc1 = (this.plumeLp1 - this.plumeHp1) * 3.0;

      // Düşük devirde daha yumuşak ve sıcak blowdown darbesi (sivrisinek/biçerdöver vızıltısı yok!)
      const blowRiseDeg = 9.5 - 3.6 * rpmNorm;
      const blowFallDeg = 32.0 - 9.0 * rpmNorm;
      const pNorm = Math.max(0.45, Math.min(2.4, (this.pEvo - 1.0) / 4.2));
      const pScale = (0.76 + 0.45 * pNorm + 0.46 * effLoad + 0.25 * boostNorm) * (0.20 + 0.80 * this.running);
      const evo = evoBase + this.vvtE * 0.35;
      const evc = evcBase + this.vvtE * 0.35;
      const ivo = ivoBase + this.vvtI * 0.35;
      const ivc = ivcBase + this.vvtI * 0.35;
      const invInSpan = 1 / Math.max(120, ivc - ivo);

      let sumB0 = 0, sumB1 = 0, inExc0 = 0, inExc1 = 0, mechSum = 0, combSum = 0;

      for (let c = 0; c < this.nCyl; c++) {
        const cyl = this.cyls[c];
        let psi = theta - cyl.fire + this.cylJitter[c];
        if (psi < 0) psi += 720; else if (psi >= 720) psi -= 720;

        this.sinceFire[c] += dTheta;
        if (this.prevPsi[c] > 600 && psi < 120 && this.sinceFire[c] > 360) {
          this.sinceFire[c] = 0;
          this.cylJitter[c] = this.rnd() * (0.5 + 2.4 * rough);
          this.cylEnergy[c] = 1 + this.rnd() * (0.05 + 0.14 * rough);
          if (this.running > 0.25 && rpm < 2900) {
            this.gdiEnv[c] = 0.65 + 0.35 * effLoad;
            this.gdiPh[c] = 0;
          }
          if (this.limiter && this.running > 0.5) {
            this.limCounter = (this.limCounter + 1) | 0;
            const prevCut = this.cylCut[c];
            const cut = (this.rnd01() < 0.48) || (this.limCounter % 7 === 0);
            this.cylCut[c] = cut ? 1 : 0;
            if (prevCut && !cut && this.rnd01() < 0.58) {
              this.triggerPop(cyl.bank, 0.48 + this.rnd01() * 0.34, rpmNorm);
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
          mechSum += (Math.sin(this.gdiPh[c]) + 0.38 * Math.sin(this.gdiPh[c] * 1.79)) * this.gdiEnv[c];
          this.gdiEnv[c] *= 1 - invSr * 2400;
        }

        let mdot = 0;
        if (psi >= evo && psi <= evc) {
          const dEvo = psi - evo;
          if (!this.cylCut[c] && this.running > 0.06) {
            const u = dEvo / blowRiseDeg;
            const blow = (1 - Math.exp(-u * u)) * Math.exp(-dEvo / blowFallDeg) * pScale * this.cylEnergy[c];
            const scavU = (dEvo - blowFallDeg * 1.75) / (blowFallDeg * 0.65);
            const scav = -0.22 * Math.exp(-scavU * scavU) * pScale * this.cylEnergy[c];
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
        // Blowdown modülasyonlu stokastik egzoz gazı türbülansı (gerçekçi hırıltı dokusu)
        const turb = gasN * posFlow * (0.42 + 0.52 * effLoad) * (0.42 + 0.58 * rpmNorm);
        const uAc = mdot * (1.28 - 0.12 * rpmNorm) + this.dmdotLp[c] * (0.42 + 0.52 * effLoad + 0.25 * hiRpmLift) + turb;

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

      const drv = 0.72 + 0.78 * effLoad + 0.28 * boostNorm;
      const dh0 = ac0 - this.prevHdr0; this.prevHdr0 = ac0;
      const dh1 = ac1 - this.prevHdr1; this.prevHdr1 = ac1;
      const hdr0 = this.fastTanh((ac0 + 0.28 * (0.3 + effLoad) * ac0 * dh0 + 0.16 * (ac0 * ac0 - 0.08)) * drv);
      const hdr1 = this.fastTanh((ac1 + 0.28 * (0.3 + effLoad) * ac1 * dh1 + 0.16 * (ac1 * ac1 - 0.08)) * drv);

      this.turbLp0 += (hdr0 - this.turbLp0) * turbCut;
      this.turbLp1 += (hdr1 - this.turbLp1) * turbCut;
      const post0 = this.turbLp0 * (1.05 - 0.28 * valveOpen) + hdr0 * (0.28 + 0.75 * valveOpen);
      const post1 = this.turbLp1 * (1.05 - 0.28 * valveOpen) + hdr1 * (0.28 + 0.75 * valveOpen);

      const x0 = post0 * 0.64 + post1 * 0.36;
      const x1 = post1 * 0.64 + post0 * 0.36;
      const ti0a = (this.tIdx - tDel0I) & tMask, ti0b = (ti0a - 1) & tMask;
      const td0 = this.tBuf0[ti0a] + (this.tBuf0[ti0b] - this.tBuf0[ti0a]) * tDel0F;
      const ti1a = (this.tIdx - tDel1I) & tMask, ti1b = (ti1a - 1) & tMask;
      const td1 = this.tBuf1[ti1a] + (this.tBuf1[ti1b] - this.tBuf1[ti1a]) * tDel1F;

      this.tailLp0 += (td0 - this.tailLp0) * 0.28;
      this.tailLp1 += (td1 - this.tailLp1) * 0.28;
      const tw0 = this.fastTanh(x0 - this.tailLp0 * 0.24);
      const tw1 = this.fastTanh(x1 - this.tailLp1 * 0.24);
      this.tBuf0[this.tIdx] = tw0;
      this.tBuf1[this.tIdx] = tw1;
      this.tIdx = (this.tIdx + 1) & tMask;

      const rad0 = tw0 * 0.72 + (tw0 - this.prevT0) * 0.55;
      const rad1 = tw1 * 0.72 + (tw1 - this.prevT1) * 0.55;
      this.prevT0 = tw0; this.prevT1 = tw1;

      // Off-load vakumlu motor freni tınısı vs on-load yırtıcılığı
      const coastT = (this.running > 0.5 && this.throttle < 0.09 && rpm > 1800) ? Math.min(1, (rpm - 1800) / 3600) : 0;
      this.coastEnv += (coastT - this.coastEnv) * invSr * 5.0;
      this.offLp0 += (rad0 - this.offLp0) * offLpC;
      this.offLp1 += (rad1 - this.offLp1) * offLpC;
      this.vacL0 += vacF * this.vacB0; this.vacB0 += vacF * (this.offLp0 - this.vacL0 - 0.65 * this.vacB0);
      this.vacL1 += vacF * this.vacB1; this.vacB1 += vacF * (this.offLp1 - this.vacL1 - 0.65 * this.vacB1);
      const loadMix = Math.max(0, Math.min(1, (effLoad - 0.08) / 0.60));
      const base0 = (this.offLp0 * 0.8 + this.vacB0 * 0.35) * (1 - loadMix) + rad0 * loadMix;
      const base1 = (this.offLp1 * 0.8 + this.vacB1 * 0.35) * (1 - loadMix) + rad1 * loadMix;

      // Sabit fiziksel egzoz formantları
      this.f1L0 += f1F * this.f1B0; this.f1B0 += f1F * (base0 - this.f1L0 - 0.85 * this.f1B0);
      this.f1L1 += f1F * this.f1B1; this.f1B1 += f1F * (base1 - this.f1L1 - 0.85 * this.f1B1);
      this.f2L0 += f2F * this.f2B0; this.f2B0 += f2F * (base0 - this.f2L0 - 0.78 * this.f2B0);
      this.f2L1 += f2F * this.f2B1; this.f2B1 += f2F * (base1 - this.f2L1 - 0.78 * this.f2B1);
      this.f3L0 += f3F * this.f3B0; this.f3B0 += f3F * (hdr0 - this.f3L0 - 0.66 * this.f3B0);
      this.f3L1 += f3F * this.f3B1; this.f3B1 += f3F * (hdr1 - this.f3L1 - 0.66 * this.f3B1);
      this.f4L0 += f4F * this.f4B0; this.f4B0 += f4F * (hdr0 - this.f4L0 - 0.64 * this.f4B0);
      this.f4L1 += f4F * this.f4B1; this.f4B1 += f4F * (hdr1 - this.f4L1 - 0.64 * this.f4B1);
      this.f5L0 += f5F * this.f5B0; this.f5B0 += f5F * (hdr0 - this.f5L0 - 0.68 * this.f5B0);
      this.f5L1 += f5F * this.f5B1; this.f5B1 += f5F * (hdr1 - this.f5L1 - 0.68 * this.f5B1);

      const htMix = (0.16 + 0.52 * valveOpen) * (0.38 + 0.62 * effLoad);
      const plumeGain = (0.06 + 0.20 * effLoad + 0.14 * rpmNorm) * (0.4 + 0.6 * effLoad);
      const exRaw0 = base0 * 0.80 + this.f1B0 * 0.62 + this.f2B0 * 0.38 + this.f3B0 * 0.16 + (this.f4B0 * 0.46 + this.f5B0 * 0.34 * hiRpmLift) * htMix + plumeAc0 * plumeGain;
      const exRaw1 = base1 * 0.80 + this.f1B1 * 0.62 + this.f2B1 * 0.38 + this.f3B1 * 0.16 + (this.f4B1 * 0.46 + this.f5B1 * 0.34 * hiRpmLift) * htMix + plumeAc1 * plumeGain;

      // Aktif egzoz baypas valfi alçak geçiren
      const lpHz = Math.min(sr * 0.42, Math.max(920, 1650 + 9600 * Math.pow(valveOpen, 0.85)));
      const lpC = 1 - Math.exp(-pi2 * lpHz * invSr);
      this.vLp0a += (exRaw0 - this.vLp0a) * lpC; this.vLp0b += (this.vLp0a - this.vLp0b) * lpC;
      this.vLp1a += (exRaw1 - this.vLp1a) * lpC; this.vLp1b += (this.vLp1a - this.vLp1b) * lpC;

      // Kuru overrun patlamaları (sıkı thump + metalik crack)
      if (this.overrunEnergy > 0.008) {
        this.overrunEnergy *= 1 - invSr * 0.94;
        this.popCooldown -= invSr;
        if (this.throttle < 0.09 && rpm > 2150 && this.running > 0.5 && this.popCooldown <= 0) {
          if (this.rnd01() < 0.011 * this.overrunEnergy * (0.48 + 0.78 * rpmNorm)) {
            this.triggerPop(this.rnd() > 0 ? 1 : 0, 0.40 + this.rnd01() * 0.56, rpmNorm);
            this.popCooldown = 0.038 + this.rnd01() * 0.11;
          }
        }
      }
      let popL = 0, popR = 0;
      for (let b = 0; b < 2; b++) {
        if (this.popEnv[b] > 0.002 || this.popCrackEnv[b] > 0.002) {
          const pn = b ? pink1 : pink0;
          this.popPh[b] += pi2 * this.popFreq[b] * invSr;
          const th = Math.sin(this.popPh[b]) * this.popEnv[b] * 0.18;
          this.popS[b] += popF * this.popB[b];
          this.popB[b] += popF * (pn - this.popS[b] - 0.45 * this.popB[b]);
          const sig = Math.max(-0.36, Math.min(0.36, th + this.popB[b] * this.popCrackEnv[b] * 0.42));
          if (b) popR = sig; else popL = sig;
          this.popEnv[b] *= 1 - invSr * this.popDecRate[b];
          this.popCrackEnv[b] *= 1 - invSr * this.popCrackRate[b];
        }
      }

      this.blkL += blkF * this.blkB; this.blkB += blkF * (combSum - this.blkL - 0.55 * this.blkB);
      const mechView = (0.48 + 0.52 * (1 - this.exhaustFacing) + 0.55 * this.cutaway) * (0.65 + 0.35 * this.closeness);
      const exhView = (0.66 + 0.34 * this.exhaustFacing) * (0.72 + 0.28 * this.closeness);
      const mechSig = (mechSum * 0.056 * Math.max(0, 1 - (rpm - 900) / 2000) + this.blkB * 0.056) * mechView * this.running;

      this.inL0 += inF * this.inB0; this.inB0 += inF * (inExc0 * 0.7 + pink0 * 0.3 - this.inL0 - 0.56 * this.inB0);
      this.inL1 += inF * this.inB1; this.inB1 += inF * (inExc1 * 0.7 + pink1 * 0.3 - this.inL1 - 0.56 * this.inB1);
      const inMix = (0.095 + 0.12 * this.stabEnv) * effThr * (0.45 + 0.55 * rpmNorm) * (0.65 + 0.35 * (1 - this.exhaustFacing));

      const bPow = boostNorm * Math.sqrt(Math.max(0, boostNorm)) * boostNorm * 0.85;
      this.tbpL0 += tbpF0 * this.tbpB0; this.tbpB0 += tbpF0 * (pink0 - this.tbpL0 - 0.22 * this.tbpB0);
      this.tbpL1 += tbpF1 * this.tbpB1; this.tbpB1 += tbpF1 * (pink1 - this.tbpL1 - 0.22 * this.tbpB1);
      const turboL = this.tbpB0 * 0.032 * bPow * alive;
      const turboR = this.tbpB1 * 0.032 * bPow * alive;

      let divSig = 0;
      if (this.diverterEnv > 0.003) {
        this.divL += divF * this.divB; this.divB += divF * (pink0 - this.divL - 0.36 * this.divB);
        this.diverterPh += pi2 * 20 * invSr;
        divSig = this.divB * this.diverterEnv * (0.58 + 0.42 * Math.sin(this.diverterPh)) * 0.16;
        this.diverterEnv *= 1 - invSr * 6.8;
      }

      const mguFreq = 210 + rpm * 0.22;
      this.mguPh += pi2 * mguFreq * invSr;
      if (this.mguPh > pi2) this.mguPh -= pi2;
      const mguSig = Math.sin(this.mguPh) * 0.0035 * this.running * (0.25 + 0.75 * effLoad) * Math.min(1, rpm / 1800);

      let shutSig = 0;
      if (this.shutEnv > 0.004) {
        this.shutPh += pi2 * Math.max(7.5, rpm * 0.066) * invSr;
        const cPulse = Math.max(0, Math.sin(this.shutPh));
        shutSig = cPulse * cPulse * 0.12 * this.shutEnv;
        this.shutEnv *= 1 - invSr * 2.1;
      }

      const gainStage = (0.76 - 0.20 * rpmNorm + 0.28 * effLoad) * exhView;
      const panL = Math.min(1.12, Math.max(0.72, 1 - this.pan));
      const panR = Math.min(1.12, Math.max(0.72, 1 + this.pan));
      const totL = (this.vLp0b * gainStage + popL + this.inB0 * inMix + mechSig + turboL + divSig + mguSig + shutSig) * Math.max(alive, this.shutEnv) * panL;
      const totR = (this.vLp1b * gainStage + popR + this.inB1 * inMix + mechSig + turboR + divSig + mguSig + shutSig) * Math.max(alive, this.shutEnv) * panR;

      const outL = totL - this.outDcX0 + 0.996 * this.outDcY0; this.outDcX0 = totL; this.outDcY0 = outL;
      const outR = totR - this.outDcX1 + 0.996 * this.outDcY1; this.outDcX1 = totR; this.outDcY1 = outR;

      L[i] = this.fastTanh(outL) * 0.84;
      R[i] = this.fastTanh(outR) * 0.84;
    }
  }
}

// ---------- Yükleme anı WAV temizleme, tam çevrim hizalama ve faz eşleme ----------
function applyBiquad(data, sr, type, freq, gainDb, Q = 0.7071) {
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
  } else if (type === 'lowpass') {
    const alpha = sinw / (2 * Q);
    b0 = (1 - cosw) / 2;
    b1 = 1 - cosw;
    b2 = (1 - cosw) / 2;
    a0 = 1 + alpha;
    a1 = -2 * cosw;
    a2 = 1 - alpha;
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
    x2 = x1; x1 = x0; y2 = y1; y1 = y0;
    data[i] = y0;
  }
}

// Ölçülen mikrofon/kayıt dengesine göre yumuşak Inconel tonal eşitleme
const ZONE_EQ = {
  low:   { ls: 1.5, hs: -2.0 },
  low2:  { ls: 0.5, hs: -0.5 },
  mid0:  { ls: 0.5, hs: 0.5 },
  mid1:  { ls: 1.2, hs: 0.5 },
  mid2:  { ls: 0.8, hs: 0.8 },
  high1: { ls: 1.8, hs: 0.0 },
  high2: { ls: 1.5, hs: -1.5 },
};

function prepareZoneData(buf, zoneMeta) {
  const sr = buf.sampleRate;
  const nRaw = buf.length;
  const raw = new Float32Array(nRaw);
  raw.set(buf.getChannelData(0));

  // 1) 24 Hz 1-kutuplu DC temizleyici
  const dcR = Math.exp((-2 * Math.PI * 24) / sr);
  let px = 0, py = 0;
  for (let i = 0; i < nRaw; i++) {
    const x = raw[i];
    const y = x - px + dcR * py;
    px = x; py = y;
    raw[i] = y;
  }

  // 2) Rölantide insan konuşması / sokak gürültüsünü temizle (>300 Hz 4. dereceden LPF + sıcak armonik dolgu)
  if (zoneMeta.id === 'idle') {
    applyBiquad(raw, sr, 'lowpass', 300, 0, 0.5411961);
    applyBiquad(raw, sr, 'lowpass', 300, 0, 1.3065630);
    let sq = 0;
    for (let i = 0; i < nRaw; i++) sq += raw[i] * raw[i];
    const r0 = Math.sqrt(sq / Math.max(1, nRaw));
    const g0 = r0 > 1e-4 ? 0.22 / r0 : 1;
    let m2 = 0;
    for (let i = 0; i < nRaw; i++) {
      const v = raw[i] * g0;
      raw[i] = v;
      m2 += v * v;
    }
    m2 /= Math.max(1, nRaw);
    for (let i = 0; i < nRaw; i++) {
      const x = raw[i];
      raw[i] = x + 0.14 * (x * x - m2) + 0.08 * x * x * x;
    }
    applyBiquad(raw, sr, 'lowpass', 900, 0, 0.7071);
  } else {
    const eq = ZONE_EQ[zoneMeta.id];
    if (eq) {
      applyBiquad(raw, sr, 'lowshelf', 190, eq.ls);
      applyBiquad(raw, sr, 'highshelf', 2400, eq.hs);
    }
  }

  // 3) Tam ateşleme çevrimi sayısına kırpma + periyodik kosinüs dikiş geçişi (low: 69.29 -> 69 tam çevrim!)
  const cycles = Math.max(8, Math.round((nRaw / sr) * zoneMeta.f4Hz));
  const N = Math.min(nRaw, Math.round((cycles / zoneMeta.f4Hz) * sr));
  const d = new Float32Array(N);
  d.set(raw.subarray(0, N));

  if (nRaw > N + 8) {
    const xf = Math.min(128, nRaw - N);
    for (let i = 0; i < xf; i++) {
      const w = 0.5 - 0.5 * Math.cos((i / xf) * Math.PI);
      d[i] = d[i] * w + raw[N + i] * (1 - w);
    }
  } else {
    const xf = Math.min(32, N >> 4);
    for (let i = 0; i < xf; i++) {
      const w = 0.5 - 0.5 * Math.cos((i / xf) * Math.PI);
      const a = d[i], b = d[N - xf + i];
      d[i] = a * w + b * (1 - w);
      d[N - xf + i] = b * (1 - w) + a * w;
    }
  }

  // 4) Dairesel makro-zarf dengeleme (~130 ms pencere -> yarım saniyelik tekrarlanan ses şişmesini yok eder)
  const win = Math.max(64, Math.min(N >> 1, Math.round(sr * 0.13)));
  const half = win >> 1;
  const pref = new Float64Array(N + win + 1);
  for (let i = 0; i < N + win; i++) {
    const v = d[i % N];
    pref[i + 1] = pref[i] + v * v;
  }
  const env = new Float32Array(N);
  let sumEnv = 0;
  for (let i = 0; i < N; i++) {
    const s = pref[i + win] - pref[i];
    const r = Math.sqrt(Math.max(0, s / win));
    env[i] = r;
    sumEnv += r;
  }
  const meanEnv = sumEnv / Math.max(1, N);
  if (meanEnv > 1e-5) {
    const invMean = 1 / meanEnv;
    for (let i = 0; i < N; i++) {
      // i = pencere başı, merkezleme için half kaydırılmış zarf kullan
      const ci = (i + N - half) % N;
      const eNorm = env[ci] * invMean;
      d[i] /= 0.30 + 0.70 * Math.max(0.25, Math.min(3.5, eNorm));
    }
  }

  // 5) Temel ateşleme harmonik fazını (f4) 0. örnekte tam 0.0 rad'a döndür (tüm bölgeler %100 aynı fazda!)
  const w4 = (2 * Math.PI * cycles) / N;
  let re = 0, im = 0;
  for (let i = 0; i < N; i++) {
    const ang = w4 * i;
    re += d[i] * Math.cos(ang);
    im -= d[i] * Math.sin(ang);
  }
  const ph = Math.atan2(im, re);
  const shift = ((Math.round((-ph / (2 * Math.PI)) * (N / cycles)) % N) + N) % N;
  const aligned = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    aligned[i] = d[(i + shift) % N];
  }

  // 6) Temiz RMS eşitleme (0.21) + güvenli tepe sınırı (<= 0.85)
  let sumSq = 0;
  for (let i = 0; i < N; i++) sumSq += aligned[i] * aligned[i];
  const rms = Math.sqrt(sumSq / Math.max(1, N));
  let gain = rms > 1e-4 ? Math.min(2.6, Math.max(0.35, 0.21 / rms)) : 1;
  let peak = 0;
  for (let i = 0; i < N; i++) {
    const av = Math.abs(aligned[i] * gain);
    if (av > peak) peak = av;
  }
  if (peak > 0.85) gain *= 0.85 / peak;
  for (let i = 0; i < N; i++) aligned[i] *= gain;

  return {
    id: zoneMeta.id,
    baseRpm: zoneMeta.baseRpm,
    logRpm: Math.log(zoneMeta.baseRpm),
    f4Hz: zoneMeta.f4Hz,
    cycles,
    length: N,
    spc: N / cycles,
    data: aligned,
  };
}

function prepareStartBuffer(ctx, buf) {
  const sr = buf.sampleRate;
  const n = buf.length;
  const out = ctx.createBuffer(1, n, sr);
  const d = out.getChannelData(0);
  d.set(buf.getChannelData(0));

  applyBiquad(d, sr, 'highpass', 26, 0, 0.7071);
  const fi = Math.min(n >> 2, Math.round(sr * 0.008));
  const fo = Math.min(n >> 2, Math.round(sr * 0.080));
  for (let i = 0; i < fi; i++) d[i] *= 0.5 - 0.5 * Math.cos((i / fi) * Math.PI);
  for (let i = 0; i < fo; i++) d[n - fo + i] *= 0.5 + 0.5 * Math.cos((i / fo) * Math.PI);

  let peak = 0;
  for (let i = 0; i < n; i++) {
    const av = Math.abs(d[i]);
    if (av > peak) peak = av;
  }
  if (peak > 0.82) {
    const g = 0.82 / peak;
    for (let i = 0; i < n; i++) d[i] *= g;
  }
  return out;
}

// Sıkı, kuru stüdyo erken yansıma IR'si (metalik çınlama yok, alt frekanslar sıkı)
function createAcousticIR(ctx, studio = 'giallo') {
  const sr = ctx.sampleRate;
  const dur = studio === 'showroom' ? 0.36 : studio === 'atolye' ? 0.24 : 0.28;
  const decay = studio === 'showroom' ? 12.5 : studio === 'atolye' ? 19.0 : 16.0;
  const len = Math.round(sr * dur);
  const buf = ctx.createBuffer(2, len, sr);
  let seed = studio === 'showroom' ? 772113 : studio === 'atolye' ? 334911 : 154908;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 1073741823.5) - 1;

  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    const pulsePeriod = Math.max(14, Math.round(sr * 0.0016));
    for (let pos = Math.round(sr * 0.011); pos < len - pulsePeriod; pos += pulsePeriod) {
      const offset = Math.floor(((rnd() + 1) * 0.5) * pulsePeriod);
      const t = (pos + offset) / sr;
      d[pos + offset] += (rnd() >= 0 ? 1 : -1) * Math.exp(-t * decay) * 0.24;
    }
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const c = 0.38 * Math.exp(-t * 5.2) + 0.07;
      lp += (d[i] - lp) * c;
      d[i] = lp;
    }
    const scale = studio === 'showroom' ? 1.15 : studio === 'atolye' ? 0.88 : 1.0;
    const taps = ch === 0
      ? [[0.0031, 0.34], [0.0064, -0.26], [0.0138, 0.20], [0.0235, -0.14]]
      : [[0.0036, 0.32], [0.0072, 0.24], [0.0156, -0.18], [0.0262, 0.13]];
    for (const [sec, g] of taps) {
      const idx = Math.round(sec * scale * sr);
      if (idx < len) d[idx] += g;
    }
  }
  return buf;
}

// Yumuşak çıkış tavan sınırlayıcısı (tepe değeri kesinlikle < 0.96, sert dijital kırpma yok)
function makeSafetyLimiterCurve(n = 1024) {
  const curve = new Float32Array(n);
  const k = 1.08;
  const norm = 0.96 / Math.tanh(k);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * k) * norm;
  }
  return curve;
}

// AudioWorklet kayıt yardımcısı (aynı isimle çoklu yüklemeyi önler, ScriptProcessor yedeği)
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

  let prefetchPromise = null;
  let cachedManifest = null;
  const cachedRaw = new Map();

  const paramCache = new WeakMap();
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const set = (p, v, tc = 0.03, eps = 0.0005) => {
    const prev = paramCache.get(p);
    if (prev !== undefined && Math.abs(v - prev) <= eps) return;
    paramCache.set(p, v);
    p.setTargetAtTime(v, ctx.currentTime, tc);
  };

  let hasPrev = false, prevRunning = true;
  let startTimer = -1;

  // Sadece temiz döngü bölgeleri ve marş dosyası indirilir (kırpılmış pop1/pop2 kullanılmaz)
  async function fetchAssets() {
    if (cachedManifest) return cachedManifest;
    if (!prefetchPromise) {
      prefetchPromise = (async () => {
        const manifestRes = await fetch('./assets/audio/manifest.json');
        if (!manifestRes.ok) throw new Error('Ses manifestosu yüklenemedi: ' + manifestRes.status);
        const manifest = await manifestRes.json();
        const files = manifest.loops.map(z => z.file);
        if (manifest.oneshots?.start) files.push(manifest.oneshots.start.file);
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

  function makeDspOpts(zones) {
    const opts = {
      redline: S.REDLINE,
      idle: S.IDLE,
      evo: S.VT.EVO,
      evc: S.VT.EVC,
      ivo: S.VT.IVO,
      ivc: S.VT.IVC,
      cyls: CYL.map(c => ({ bank: c.bank, fire: c.fire, n: c.n })),
    };
    if (zones) opts.zones = zones;
    return opts;
  }

  async function buildRealEngine(masterBus, makeGain) {
    const manifest = await fetchAssets();
    const decode = async file => {
      const raw = cachedRaw.get(file);
      if (raw) return ctx.decodeAudioData(raw.slice(0));
      const r = await fetch('./assets/audio/' + file);
      if (!r.ok) throw new Error('Ses dosyası yüklenemedi: ' + file);
      return ctx.decodeAudioData(await r.arrayBuffer());
    };

    const [loopRaw, startRaw] = await Promise.all([
      Promise.all(manifest.loops.map(z => decode(z.file))),
      manifest.oneshots?.start ? decode(manifest.oneshots.start.file) : Promise.resolve(null),
    ]);

    const zones = loopRaw.map((b, i) => prepareZoneData(b, manifest.loops[i]));
    const startBuf = startRaw ? prepareStartBuffer(ctx, startRaw) : null;
    const engine = await createWorkletOrFallback(ctx, SF90RealEngine, 'sf90-real-engine', makeDspOpts(zones));

    // Doğrudan temiz çift egzoz ucu stereosu (yapay allpass/Haas faz bozması yok!)
    const realBus = makeGain(mode === 'gercek' ? 1 : 0);
    engine.node.connect(realBus);
    realBus.connect(masterBus);

    real = { realBus, startBuf, engine };
    readyReal = true;
  }

  async function buildDspEngine(masterBus, makeGain) {
    const dspBus = makeGain(mode === 'dsp' ? 1 : 0);
    const engine = await createWorkletOrFallback(ctx, SF90PhysicsDSP, 'sf90-physics-v4', makeDspOpts());
    engine.node.connect(dspBus);
    dspBus.connect(masterBus);

    dsp = { dspBus, postState: engine.post, engineNode: engine.node };
    readyDsp = true;
  }

  async function build() {
    loading = true;
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC();
    ctx.resume().catch(() => {});

    const makeGain = v => { const g = ctx.createGain(); g.gain.value = v; return g; };
    const makeFilt = (type, f, q = 0.7, g = 0) => {
      const x = ctx.createBiquadFilter();
      x.type = type; x.frequency.value = f; x.Q.value = q; x.gain.value = g;
      return x;
    };

    const master = makeGain(0);
    const bus = makeGain(1.0);
    const dryGain = makeGain(0.92);
    const wetGain = makeGain(0.12);
    const wetHp = makeFilt('highpass', 220, 0.7);
    const conv = ctx.createConvolver();
    conv.buffer = createAcousticIR(ctx, lastStudio);

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -4.5;
    comp.knee.value = 8;
    comp.ratio.value = 4.0;
    comp.attack.value = 0.003;
    comp.release.value = 0.09;

    const safety = ctx.createWaveShaper();
    safety.curve = makeSafetyLimiterCurve();
    safety.oversample = '2x';

    bus.connect(dryGain).connect(master);
    bus.connect(wetHp).connect(conv).connect(wetGain).connect(master);
    master.connect(comp).connect(safety).connect(ctx.destination);
    n = { master, bus, dryGain, wetGain, conv };

    if (mode === 'gercek') {
      try {
        await buildRealEngine(bus, makeGain);
      } catch (e) {
        console.warn('Gerçek SF90 kayıtları yüklenemedi, fiziksel DSP kipine geçiliyor:', e);
        mode = 'dsp';
      }
    }
    if (!readyDsp && mode === 'dsp') {
      await buildDspEngine(bus, makeGain);
    }
    loading = false;
  }

  async function ensureModeBuilt(target) {
    if (!ctx || !n) return;
    const makeGain = v => { const g = ctx.createGain(); g.gain.value = v; return g; };
    if (target === 'gercek' && !readyReal) await buildRealEngine(n.bus, makeGain);
    else if (target === 'dsp' && !readyDsp) await buildDspEngine(n.bus, makeGain);
  }

  function applyStudioAcoustic(view) {
    if (!view || !n) return;
    const studio = view.studio || 'giallo';
    if (studio !== lastStudio) {
      lastStudio = studio;
      n.conv.buffer = createAcousticIR(ctx, studio);
    }
    const distNorm = clamp((view.distance - 4) / 28, 0, 1);
    const baseWet = studio === 'showroom' ? 0.14 : studio === 'atolye' ? 0.10 : 0.12;
    set(n.wetGain.gain, baseWet + distNorm * 0.04, 0.08, 0.002);
    set(n.dryGain.gain, 0.92 - distNorm * 0.06, 0.08, 0.002);
  }

  function updateReal(st, dt, view) {
    if (!real) return;
    const rpm = Math.max(0, st.rpm);
    const load = clamp(st.load, 0, 1);
    const thr = clamp(st.throttle, 0, 1);
    const exhFacing = view ? clamp(view.exhaustFacing, 0, 1) : 0.5;
    const closeness = view ? clamp(1 - (view.distance - 3) / 30, 0, 1) : 0.55;
    const cutaway = view && view.mode !== 'tam' ? 1 : 0;
    const pan = view ? clamp(view.pan, -0.28, 0.28) : 0;

    if (!hasPrev) {
      hasPrev = true;
      prevRunning = st.running;
    }

    // Gerçek marş kaydı çalarken canlı motor yatağını yumuşakça kısıp çapraz geçir
    if (st.running && !prevRunning && real.startBuf) {
      const src = ctx.createBufferSource();
      src.buffer = real.startBuf;
      const g = ctx.createGain();
      g.gain.value = 0.86;
      src.connect(g).connect(real.realBus);
      src.start();
      startTimer = 0;
    }
    prevRunning = st.running;

    let startDuck = 1.0;
    if (startTimer >= 0) {
      startTimer += dt;
      if (startTimer < 0.55) startDuck = 0.05;
      else if (startTimer < 1.55) {
        const u = (startTimer - 0.55) / 1.0;
        startDuck = 0.05 + 0.95 * Math.sin(u * Math.PI * 0.5);
      } else {
        startTimer = -1;
        startDuck = 1.0;
      }
    }

    real.engine.post({
      rpm,
      load,
      throttle: thr,
      boost: st.boost,
      turboRpm: st.turboRpm,
      running: st.running,
      limiter: st.limiter,
      startDuck,
      exhaustFacing: exhFacing,
      closeness,
      cutaway,
      pan,
    });
  }

  function updateDsp(st, view) {
    if (!dsp) return;
    const rpm = Math.max(0, st.rpm);
    const load = clamp(st.load, 0, 1);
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
  }

  return {
    get enabled() { return on; },
    get mode() { return mode; },
    get ready() { return mode === 'gercek' ? readyReal : readyDsp; },
    get loading() { return loading; },
    get sourceInfo() { return sourceInfo; },
    prefetch() {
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
          startTimer = -1;
          await ctx.resume();
          set(n.master.gain, 0.88, 0.07, 0.002);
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

// Doğrudan birim testi ve geriye dönük uyumluluk için dışa aktarılır
export { SF90RealEngine, SF90RealEngine as SF90HybridCompanion, SF90PhysicsDSP };
