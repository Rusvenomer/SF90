// Ferrari SF90 Stradale — Hibrit Gerçek Kayıt (CC BY 3.0) + Fiziksel-Akustik DSP Ses Motoru
// Varsayılan kip ('gercek'): Wikimedia Commons CC BY 3.0 lisanslı gerçek Ferrari SF90 kayıtlarından
// hazırlanmış 8 devir bölgeli kesintisiz WAV döngüleri + ilk ateşleme + overrun patlamaları +
// yük/valf dinamik filtrelemesi + hafif fiziksel çift IHI turbo/diverter/MGU-K eşlik katmanı.
// Yedek/karşılaştırma kipi ('dsp'): v2 fiziksel-akustik dalga kılavuzu sentezi (SF90PhysicsDSP).
// Lisans ve kaynak bildirimi: assets/audio/ATTRIBUTION.md ve vendor/licenses/audio-CC-BY-3.0-LICENSE.txt

import { S, CYL } from './spec.js';

// AudioWorklet ve ScriptProcessor yedeğinin paylaştığı bağımsız fiziksel DSP çekirdeği.
// Not: AudioWorklet Blob içine serileştirildiği için dış kapsama (closure) bağımlılığı yoktur.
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

    // Krank, zamanlama ve yumuşatılmış fiziksel durumlar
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

    // Ana iş parçacığından gelen hedefler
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

    // Geçiş ve dinamik olay durumları
    this.prevRunning = 0;
    this.prevThrottle = 0;
    this.prevLoad = 0;
    this.startFlare = 0;
    this.stabEnv = 0;
    this.overrunEnergy = 0;
    this.popCooldown = 0;
    this.diverterEnv = 0;
    this.diverterCool = 0;
    this.diverterPh = 0;
    this.limCounter = 0;
    this.jit = 0;
    this.seed = 0x154fa90;

    // 8 silindir termodinamik ve mekanik durum dizileri
    this.cylEnergy = new Float32Array(8).fill(1);
    this.cylJitter = new Float32Array(8);
    this.cylCut = new Uint8Array(8);
    this.sinceFire = new Float32Array(8).fill(720); // son ateşlemeden beri krank açısı (çift tetiklemeyi önler)
    // Gerçekçi silindir/banka nefes alma toleransları (organik düz krank dokusu)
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

    // 8 adet eşit uzunluklu Inconel birincil manifold borusu (~0.50-0.55 m)
    this.rMask = 255;
    this.rBufs = Array.from({ length: 8 }, () => new Float32Array(256));
    this.runnerLens = new Float32Array([0.50, 0.535, 0.515, 0.55, 0.52, 0.555, 0.505, 0.54]);
    this.rIdx = 0;

    // Arka susturucu sonrası çift egzoz ucu dalga kılavuzları (~1.04 m / 1.15 m)
    this.tMask = 511;
    this.tBuf0 = new Float32Array(512);
    this.tBuf1 = new Float32Array(512);
    this.tIdx = 0;

    // Aero-akustik türbülans ve düşük frekanslı egzoz gazı jeti durumları
    this.jetLp0 = 0; this.jetLp0b = 0; this.jetHp0 = 0;
    this.jetLp1 = 0; this.jetLp1b = 0; this.jetHp1 = 0;
    this.plumeLp0 = 0; this.plumeHp0 = 0;
    this.plumeLp1 = 0; this.plumeHp1 = 0;

    // Kollektör, turbo türbin, egzoz ucu ve viskotermal sönüm durumları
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

    // Gövde formantları, SF90 çift modlu Hot-Tube ve karbon emme plenumu SVF durumları
    this.mufL0 = 0; this.mufB0 = 0; this.mufL1 = 0; this.mufB1 = 0;
    this.midL0 = 0; this.midB0 = 0; this.midL1 = 0; this.midB1 = 0;
    this.ht1L0 = 0; this.ht1B0 = 0; this.ht1L1 = 0; this.ht1B1 = 0;
    this.ht2L0 = 0; this.ht2B0 = 0; this.ht2L1 = 0; this.ht2B1 = 0;
    this.inL0 = 0; this.inB0 = 0; this.inL1 = 0; this.inB1 = 0;

    // Manifold içi overrun/kesici patlama durumları (sağ & sol banka)
    this.popEnv = new Float32Array(2);
    this.popLp = new Float32Array(2);

    // Çift IHI turbo aero-ıslık (dar bant SVF gürültü + mikro FM pervane harmonisi) & diverter
    this.tbpL0 = 0; this.tbpB0 = 0;
    this.tbpL1 = 0; this.tbpB1 = 0;
    this.divL = 0; this.divB = 0;
    this.impPh0 = 0; this.impPh1 = 0;

    // MGU-K hibrit elektrik motoru fazı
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

    // Çalıştırma anında gerçek Ferrari marş kükremesi (cold/warm start flare)
    if (this.tRunning && !this.prevRunning) {
      this.startFlare = 1.0;
    }
    this.prevRunning = this.tRunning;

    // Ani gaz tepkisi (throttle stab) -> anında emme kelebeği ve egzoz ısırığı
    const dThr = this.tThrottle - this.prevThrottle;
    if (this.tRunning && dThr > 0.05) {
      this.stabEnv = Math.min(1.0, this.stabEnv + dThr * 1.45);
    }

    // Yüksek devirde ani gaz bırakma -> manifold overrun patlama enerjisi + turbo diverter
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

  render(L, R, len) {
    const sr = this.sr;
    const invSr = this.invSr;
    const redline = this.redline;
    const smoothFast = 1 - Math.exp(-invSr / 0.015);
    const smoothSlow = 1 - Math.exp(-invSr / 0.042);
    const rMask = this.rMask;
    const tMask = this.tMask;
    const evoBase = this.evo;
    const evcBase = this.evc;
    const ivoBase = this.ivo;
    const ivcBase = this.ivc;
    const pi = 3.141592653589793;
    const pi2 = 6.283185307179586;
    const deg2rad = 0.017453292519943295;

    // Blok başına bir kez güncellenen yavaş akustik parametreler (CPU dostu, sıfır çıtırtı)
    const rpmRef = Math.max(60, this.rpm);
    const rpmNormB = Math.min(1.06, rpmRef / redline);
    const loadRef = Math.min(1, this.load + this.startFlare * 0.45);
    const thrRef = Math.min(1, this.throttle + this.startFlare * 0.35);
    const boostNormB = Math.min(1.25, this.boost / 1.35);

    // Sıcak egzoz gazı ses hızı: rölantide ~510 m/s -> tam gaz kızgın Inconel ~700 m/s
    const cExh = 510 + 190 * (0.38 * rpmNormB + 0.62 * loadRef);
    const rDel0 = Math.min(240, Math.max(8, Math.round((this.runnerLens[0] / cExh) * sr)));
    const rDel1 = Math.min(240, Math.max(8, Math.round((this.runnerLens[1] / cExh) * sr)));
    const rDel2 = Math.min(240, Math.max(8, Math.round((this.runnerLens[2] / cExh) * sr)));
    const rDel3 = Math.min(240, Math.max(8, Math.round((this.runnerLens[3] / cExh) * sr)));
    const rDel4 = Math.min(240, Math.max(8, Math.round((this.runnerLens[4] / cExh) * sr)));
    const rDel5 = Math.min(240, Math.max(8, Math.round((this.runnerLens[5] / cExh) * sr)));
    const rDel6 = Math.min(240, Math.max(8, Math.round((this.runnerLens[6] / cExh) * sr)));
    const rDel7 = Math.min(240, Math.max(8, Math.round((this.runnerLens[7] / cExh) * sr)));
    const rDelays = [rDel0, rDel1, rDel2, rDel3, rDel4, rDel5, rDel6, rDel7];

    const tDel0 = Math.min(480, Math.max(14, Math.round((1.04 / (cExh * 0.78)) * sr)));
    const tDel1 = Math.min(480, Math.max(14, Math.round((1.15 / (cExh * 0.78)) * sr)));

    // Filtre katsayıları (örnekleme hızına tam uyarlı)
    const clampF = f => Math.min(sr * 0.22, f);
    const mufF = 2 * Math.sin(pi * clampF(98 + 48 * rpmNormB) * invSr);
    const midF = 2 * Math.sin(pi * clampF(380 + 220 * rpmNormB) * invSr);
    const ht1F = 2 * Math.sin(pi * clampF(1120 + 460 * rpmNormB) * invSr);
    const ht2F = 2 * Math.sin(pi * clampF(2200 + 860 * rpmNormB) * invSr);
    const inF = 2 * Math.sin(pi * clampF(230 + 220 * thrRef + 160 * rpmNormB) * invSr);

    const turboFreq0 = clampF(1450 + this.turboRpm * 0.026);
    const turboFreq1 = clampF(turboFreq0 * 1.012); // iki bağımsız IHI turbo arasında doğal mikro sapma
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
      // Örnek bazlı yumuşak durum takibi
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

      if (this.startFlare > 0.0005) this.startFlare *= 1 - invSr * 2.5;
      else this.startFlare = 0;
      if (this.stabEnv > 0.0005) this.stabEnv *= 1 - invSr * 8.5;
      else this.stabEnv = 0;
      if (this.diverterCool > 0) this.diverterCool -= invSr;

      const rpm = this.rpm;
      const alive = Math.min(1, rpm / 260);
      if (alive < 0.0005) {
        L[i] = 0;
        R[i] = 0;
        continue;
      }

      const rpmNorm = Math.min(1.06, rpm / redline);
      const effLoad = Math.min(1, this.load + this.startFlare * 0.50 + this.stabEnv * 0.22);
      const effThr = Math.min(1, this.throttle + this.startFlare * 0.38 + this.stabEnv * 0.30);
      const boostNorm = Math.min(1.25, this.boost / 1.35);

      // Ferrari aktif egzoz bypass valfi + wastegate geçişi
      const valveOpen = Math.max(0, Math.min(1, (rpmNorm - 0.24) * 1.80 + (effLoad - 0.34) * 1.15));

      // Rölantide organik mikro devir dalgalanması ve 4. derece krank burulma darbesi
      const rough = Math.max(0, 1 - (rpm - 750) / 1400);
      this.jit += (this.rnd() - this.jit) * invSr * 14;
      const instRpm = rpm * (1 + this.jit * 0.036 * rough + 0.018 * rough * Math.sin(this.theta * 0.06981317));

      // 720° 4 zamanlı krank açısını ilerlet
      const dTheta = instRpm * 6 * invSr;
      let theta = this.theta + dTheta;
      if (theta >= 720) theta -= 720;
      this.theta = theta;

      // Şekillendirilmiş aero-akustik türbülans ve düşük frekanslı egzoz gazı jeti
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

      // Termodinamik egzoz boşalma (choked blowdown) şekli
      const blowRiseDeg = 3.4 + 2.2 * rpmNorm;
      const blowFallDeg = 22.0 - 5.5 * rpmNorm;
      // Gerçek silindir basıncı (st.cyc.p[EVO]) + pürüzsüz rölanti/tam gaz kazanç dengesi
      const pNorm = Math.max(0.45, Math.min(2.6, (this.pEvo - 1.0) / 4.2));
      const pScale = (0.85 + 0.52 * pNorm + 0.48 * effLoad + 0.28 * boostNorm) * (0.18 + 0.82 * this.running);

      const evo = evoBase + this.vvtE * 0.35;
      const evc = evcBase + this.vvtE * 0.35;
      const ivo = ivoBase + this.vvtI * 0.35;
      const ivc = ivcBase + this.vvtI * 0.35;
      const inSpan = Math.max(120, ivc - ivo);

      let sumB0 = 0;
      let sumB1 = 0;
      let inExc0 = 0;
      let inExc1 = 0;
      let mechSum = 0;

      // --- 8 SİLİNDİR FİZİKSEL EGZOZ & EMME DÖNGÜSÜ ---
      for (let c = 0; c < this.nCyl; c++) {
        const cyl = this.cyls[c];
        let psi = theta - cyl.fire + this.cylJitter[c];
        if (psi < 0) psi += 720;
        else if (psi >= 720) psi -= 720;

        // Ateşleme ÜÖN geçişinde çevrim-arası yanma varyansı, GDI tıklaması ve kesici kontrolü
        // Yeni sapma psi'yi ÜÖN'ün gerisine atabilir; aynı çevrimde ikinci kez tetikleme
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
            // Sert ve ritmik Ferrari ateşleme kesme deseni
            const cut = (this.limCounter % 3 !== 0) || (this.limCounter % 7 === 0);
            this.cylCut[c] = cut ? 1 : 0;
            if (cut && Math.abs(this.rnd()) < 0.34) {
              this.popEnv[cyl.bank] = Math.min(1.05, this.popEnv[cyl.bank] + 0.56);
            }
          } else {
            this.cylCut[c] = 0;
          }
        }
        this.prevPsi[c] = psi;

        // 350 bar GDI direkt enjeksiyon ve parmak takipçili supap mekaniği (motor bloğundan doğrudan)
        if (this.gdiEnv[c] > 0.004) {
          this.gdiPh[c] += pi2 * (2650 + c * 215) * invSr;
          // Kısa sönümlü metalik darbe (sadece saf sinüs değil, keskin harmonik tıklama)
          const gSig = Math.sin(this.gdiPh[c]) + 0.45 * Math.sin(this.gdiPh[c] * 1.73);
          mechSum += gSig * this.gdiEnv[c];
          this.gdiEnv[c] *= 1 - invSr * 2100;
        }

        // Egzoz supabı ses hızında boşalma (blowdown) + süpürme (scavenging) + piston itişi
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
            // Ateşleme kesik veya motor stop ederken yalnızca soğuk hava pompalama darbesi
            const sp = Math.sin((psi - 180) * deg2rad);
            mdot = sp * Math.sqrt(sp) * 0.14 * this.cylGain[c];
          }
        }

        // Bant sınırlı monopol türevi d(mdot)/dt (gerçek basınç şoku cephesi ve tiz Ferrari harmonikleri)
        const rawD = (mdot - this.prevMdot[c]) * dtScale;
        this.prevMdot[c] = mdot;
        this.dmdotLp[c] += (rawD - this.dmdotLp[c]) * dLpC;

        // Anlık port akışıyla modüle edilen sıcak gaz jeti türbülansı (sentetik değil, nefesli yırtılma!)
        const bank = cyl.bank;
        const jetN = bank ? jetAc1 : jetAc0;
        const posFlow = mdot > 0 ? mdot : 0;
        const turb = jetN * Math.pow(posFlow, 0.85) * (0.26 + 0.44 * effLoad) * (0.45 + 0.55 * rpmNorm);

        const uAc = mdot * (1.20 - 0.18 * rpmNorm) + this.dmdotLp[c] * (0.85 + 0.65 * effLoad) + turb;

        // Silindire özgü eşit uzunluklu Inconel birincil manifold borusuna enjekte et
        const rb = this.rBufs[c];
        const delayed = rb[(this.rIdx - rDelays[c]) & rMask];
        const colRef = bank ? this.colRef1 : this.colRef0;
        rb[this.rIdx] = uAc - colRef * 0.16;

        if (bank) sumB1 += delayed;
        else sumB0 += delayed;

        // Emme supabı vakum akışı -> karbon emme manifoldu Helmholtz kükremesi
        let inM = 0;
        if (psi >= ivo && psi <= ivc) {
          const si = Math.sin(pi * (psi - ivo) / inSpan);
          inM = si * Math.pow(si, 0.35) * (0.22 + 0.78 * effThr);
        }
        const dIn = (inM - this.prevInMdot[c]) * dtScale * 0.42;
        this.prevInMdot[c] = inM;
        const inSig = -(dIn + inM * 0.35);
        if (bank) inExc1 += inSig;
        else inExc0 += inSig;
      }

      this.rIdx = (this.rIdx + 1) & rMask;

      // Overrun (yüksek devirde gaz kesince sıcak Inconel manifold içinde yanma patlamaları)
      if (this.overrunEnergy > 0.005) {
        this.overrunEnergy *= 1 - invSr * 1.25;
        this.popCooldown -= invSr;
        if (this.throttle < 0.11 && rpm > 2100 && this.running > 0.5 && this.popCooldown <= 0) {
          if (Math.abs(this.rnd()) < 0.022 * this.overrunEnergy * (0.45 + rpmNorm)) {
            const side = this.rnd() > 0 ? 1 : 0;
            this.popEnv[side] = Math.min(1.15, this.popEnv[side] + 0.55 + Math.abs(this.rnd()) * 0.55);
            this.popCooldown = 0.038 + Math.abs(this.rnd()) * 0.125;
          }
        }
      }
      for (let b = 0; b < 2; b++) {
        if (this.popEnv[b] > 0.002) {
          const wn = b ? jetAc1 : jetAc0;
          this.popLp[b] += (wn - this.popLp[b]) * 0.14;
          const popSig = this.popEnv[b] * (this.popLp[b] * 1.45 + wn * 0.50);
          if (b) sumB1 += popSig;
          else sumB0 += popSig;
          this.popEnv[b] *= 1 - invSr * 36;
        }
      }

      // Kollektör ortalama basıncını (DC) süz -> yalnızca akustik basınç dalgasını koru
      const ac0 = sumB0 - this.colDcX0 + 0.994 * this.colDcY0;
      this.colDcX0 = sumB0; this.colDcY0 = ac0;
      const ac1 = sumB1 - this.colDcX1 + 0.994 * this.colDcY1;
      this.colDcX1 = sumB1; this.colDcY1 = ac1;

      // 4-1 kollektör yansıma geri beslemesi
      this.colRef0 += (ac0 * 0.22 - this.colRef0) * 0.30;
      this.colRef1 += (ac1 * 0.22 - this.colRef1) * 0.30;

      // Kızgın Inconel boru içi doğrusal olmayan şok dikleşmesi (tam gazda metalik Ferrari yırtılması)
      const drv = 0.72 + 0.88 * effLoad + 0.32 * boostNorm;
      const dh0 = ac0 - this.prevHdr0; this.prevHdr0 = ac0;
      const dh1 = ac1 - this.prevHdr1; this.prevHdr1 = ac1;
      const pre0 = (ac0 + 0.52 * (0.35 + effLoad) * ac0 * dh0 + 0.26 * (ac0 * ac0 - 0.12)) * drv;
      const pre1 = (ac1 + 0.52 * (0.35 + effLoad) * ac1 * dh1 + 0.26 * (ac1 * ac1 - 0.12)) * drv;
      const hdr0 = Math.tanh(pre0);
      const hdr1 = Math.tanh(pre1);

      // Çift IHI Turbo türbin empedansı (sıcak/tok alt-orta) + Wastegate/Valf bypass yolu (parlak/yırtıcı)
      this.turbLp0 += (hdr0 - this.turbLp0) * turbCut;
      this.turbLp1 += (hdr1 - this.turbLp1) * turbCut;

      const post0 = this.turbLp0 * (1.08 - 0.30 * valveOpen) + hdr0 * (0.30 + 0.78 * valveOpen);
      const post1 = this.turbLp1 * (1.08 - 0.30 * valveOpen) + hdr1 * (0.30 + 0.78 * valveOpen);

      // Arka susturucu çapraz birleşimi (düz krank 4./8./12. derecelerin yapıcı toplanması)
      const x0 = post0 * 0.62 + post1 * 0.38;
      const x1 = post1 * 0.62 + post0 * 0.38;

      // Çift yüksek çıkışlı egzoz ucu dalga kılavuzu (açık uç ters fazlı alçak geçiren yansıma)
      const td0 = this.tBuf0[(this.tIdx - tDel0) & tMask];
      const td1 = this.tBuf1[(this.tIdx - tDel1) & tMask];
      this.tailLp0 += (td0 - this.tailLp0) * 0.28;
      this.tailLp1 += (td1 - this.tailLp1) * 0.28;
      const tw0 = Math.tanh(x0 - this.tailLp0 * 0.26);
      const tw1 = Math.tanh(x1 - this.tailLp1 * 0.26);
      this.tBuf0[this.tIdx] = tw0;
      this.tBuf1[this.tIdx] = tw1;
      this.tIdx = (this.tIdx + 1) & tMask;

      // Açık boru ucu akustik radyasyonu (gövde basıncı + zaman türevi darbe keskinliği)
      const rad0 = tw0 * 0.58 + (tw0 - this.prevT0) * 1.05;
      const rad1 = tw1 * 0.58 + (tw1 - this.prevT1) * 1.05;
      this.prevT0 = tw0; this.prevT1 = tw1;

      // Gövde formantları ve SF90 çift modlu "Hot-Tube" akustik rezonatör kanalı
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

      // Egzoz gazı çıkış jeti düşük-orta frekanslı rüzgar/göğüs kükremesi
      const plumeGain = (0.04 + 0.18 * effLoad + 0.15 * rpmNorm) * (0.35 + 0.65 * effLoad);
      const exRawL = rad0 + this.mufB0 * 0.45 + this.midB0 * 0.30 + (this.ht1B0 * 0.72 + this.ht2B0 * 0.58) * htMix + plumeAc0 * plumeGain;
      const exRawR = rad1 + this.mufB1 * 0.45 + this.midB1 * 0.30 + (this.ht1B1 * 0.72 + this.ht2B1 * 0.58) * htMix + plumeAc1 * plumeGain;

      // 2 kutuplu viskotermal boru/hava sönümlemesi (yapay cızırtıyı yok eder, 1.2-5 kHz ısırığını korur)
      this.viscLp0 += (exRawL - this.viscLp0) * viscC;
      this.viscLp0b += (this.viscLp0 - this.viscLp0b) * viscC;
      this.viscLp1 += (exRawR - this.viscLp1) * viscC;
      this.viscLp1b += (this.viscLp1 - this.viscLp1b) * viscC;

      // --- MOTOR BÖLMESİ KAYNAKLARI (Egzoz borusundan geçmeden doğrudan havaya yayılır) ---
      // 1) Karbon emme manifoldu Helmholtz kükremesi + gaz kelebeği ani açılış homurtusu
      this.inL0 += inF * this.inB0;
      this.inB0 += inF * (inExc0 - this.inL0 - 0.50 * this.inB0);
      this.inL1 += inF * this.inB1;
      this.inB1 += inF * (inExc1 - this.inL1 - 0.50 * this.inB1);
      const inMix = (0.13 + 0.14 * this.stabEnv) * effThr * (0.45 + 0.55 * rpmNorm);

      // 2) 350 bar GDI enjektör & parmak takipçili supap mekanik tıkırtısı (rölantide kuru Ferrari dokusu)
      const mechIdleGain = 0.085 * (1 - 0.72 * rpmNorm) * (0.25 + 0.75 * this.running);
      const mechSig = mechSum * mechIdleGain;

      // 3) Çift IHI Turbo aero-ıslık (dar bant türbülanslı hava akışı + mikro FM pervane, asla saf bip değil)
      const bSq = boostNorm * boostNorm;
      this.tbpL0 += tbpF0 * this.tbpB0;
      this.tbpB0 += tbpF0 * (w0 - this.tbpL0 - 0.065 * this.tbpB0);
      this.tbpL1 += tbpF1 * this.tbpB1;
      this.tbpB1 += tbpF1 * (w1 - this.tbpL1 - 0.065 * this.tbpB1);

      this.impPh0 += pi2 * turboFreq0 * (1 + 0.008 * jetAc0) * invSr;
      if (this.impPh0 > pi2) this.impPh0 -= pi2;
      this.impPh1 += pi2 * turboFreq1 * (1 + 0.008 * jetAc1) * invSr;
      if (this.impPh1 > pi2) this.impPh1 -= pi2;

      const turboAirGain = 0.042 * bSq;
      const turboToneGain = 0.011 * bSq * boostNorm;
      const turboL = (this.tbpB0 * turboAirGain + Math.sin(this.impPh0) * turboToneGain) * alive;
      const turboR = (this.tbpB1 * turboAirGain + Math.sin(this.impPh1) * turboToneGain) * alive;

      // 4) Gaz bırakmada elektronik diverter tahliyesi + hafif fabrika çıkışı kompresör dalgalanması
      let divSig = 0;
      if (this.diverterEnv > 0.003) {
        this.divL += divF * this.divB;
        this.divB += divF * (w0 - this.divL - 0.36 * this.divB);
        this.diverterPh += pi2 * 24 * invSr;
        const flutter = 0.68 + 0.32 * Math.sin(this.diverterPh);
        divSig = this.divB * this.diverterEnv * flutter * 0.24;
        this.diverterEnv *= 1 - invSr * 7.8;
      }

      // 5) SF90 Hibrit 150 kW MGU-K aksiyal akılı elektrik motoru ince uğultusu
      const mguFreq = 185 + rpm * 0.245;
      this.mguPh += pi2 * mguFreq * invSr;
      if (this.mguPh > pi2) this.mguPh -= pi2;
      const mguGain = 0.010 * this.running * (0.25 + 0.75 * effLoad) * Math.min(1, rpm / 1600);
      const mguSig = (Math.sin(this.mguPh) + 0.30 * Math.sin(this.mguPh * 2)) * mguGain;

      // Toplam stereo karışım + DC engelleyici + yumuşak koruma (asla sert kırpma yapmaz)
      const gainStage = 0.88 - 0.34 * rpmNorm + 0.26 * effLoad;
      const totL = (this.viscLp0b * gainStage + this.inB0 * inMix + mechSig + turboL + divSig + mguSig) * alive;
      const totR = (this.viscLp1b * gainStage + this.inB1 * inMix + mechSig + turboR + divSig + mguSig) * alive;

      const outL = totL - this.outDcX0 + 0.996 * this.outDcY0;
      this.outDcX0 = totL; this.outDcY0 = outL;
      const outR = totR - this.outDcX1 + 0.996 * this.outDcY1;
      this.outDcX1 = totR; this.outDcY1 = outR;

      L[i] = Math.tanh(outL) * 0.88;
      R[i] = Math.tanh(outR) * 0.88;
    }
  }
}

// Prosedürel stereo arka tampon / dyno odası erken yansıma yanıtı (harici dosya gerektirmez)
function createAcousticIR(ctx) {
  const sr = ctx.sampleRate;
  const len = Math.round(sr * 0.38);
  const buf = ctx.createBuffer(2, len, sr);
  let seed = 154908;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 1073741823.5) - 1;

  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      // Asfalt zemini + yan duvar + motor bölmesi doğal akustik sönümü
      const env = Math.exp(-t * 13.5);
      lp += (rnd() - lp) * (0.38 * Math.exp(-t * 5) + 0.06);
      d[i] = lp * env * 0.28;
    }
    // Gerçekçi erken yansıma gecikmeleri (asfalt ~3.5 ms, arka difüzör ~6.5 ms, yan duvarlar ~15-35 ms)
    const taps = ch === 0
      ? [[0.0034, 0.42], [0.0069, -0.34], [0.0148, 0.28], [0.0255, -0.20], [0.0385, 0.14]]
      : [[0.0037, 0.40], [0.0074, 0.32], [0.0161, -0.26], [0.0274, 0.19], [0.0412, -0.13]];
    for (const [sec, g] of taps) {
      const idx = Math.round(sec * sr);
      if (idx < len) d[idx] += g;
    }
  }
  return buf;
}

// Hafif yumuşak doygunluk eğrisi (tam gazda ekstra dolgunluk, asla sert kırpma yapmaz)
function makeSoftClipCurve(drive = 1.5, n = 1024) {
  const curve = new Float32Array(n);
  const norm = Math.tanh(drive);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * drive) / norm;
  }
  return curve;
}

// Döngülenebilir beyaz gürültü tamponu (turbo hava akışı ve diverter tahliyesi için)
function makeNoiseBuffer(ctx, sec = 2.0) {
  const len = Math.round(ctx.sampleRate * sec);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let s = 901542;
  for (let i = 0; i < len; i++) {
    s = (s * 16807) % 2147483647;
    d[i] = (s / 1073741823.5) - 1;
  }
  return buf;
}

export function createAudio() {
  let ctx = null, n = null, on = false, building = null, loading = false;
  let mode = 'gercek'; // 'gercek' | 'dsp'
  let readyReal = false, readyDsp = false;
  let sourceInfo = null;
  let real = null, dsp = null;

  // Dinamik olay durumları (gerçek kayıt kipi)
  let hasPrev = false, prevRunning = true, prevThrottle = 0.7, prevLoad = 0.7;
  let stabEnv = 0, popCooldown = 0, popQueue = [], divCooldown = 0, limPhase = 0;
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const set = (p, v, tc = 0.03) => p.setTargetAtTime(v, ctx.currentTime, tc);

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

  async function buildRealEngine(masterBus, makeGain, makeFilt) {
    const manifestRes = await fetch('./assets/audio/manifest.json');
    if (!manifestRes.ok) throw new Error('Ses manifestosu yüklenemedi: ' + manifestRes.status);
    const manifest = await manifestRes.json();
    sourceInfo = manifest;

    const decode = async file => {
      const r = await fetch('./assets/audio/' + file);
      if (!r.ok) throw new Error('Ses dosyası yüklenemedi: ' + file);
      const ab = await r.arrayBuffer();
      return ctx.decodeAudioData(ab);
    };

    const [loopBufs, startBuf, pop1Buf, pop2Buf] = await Promise.all([
      Promise.all(manifest.loops.map(z => decode(z.file))),
      manifest.oneshots?.start ? decode(manifest.oneshots.start.file) : Promise.resolve(null),
      manifest.oneshots?.pop1 ? decode(manifest.oneshots.pop1.file) : Promise.resolve(null),
      manifest.oneshots?.pop2 ? decode(manifest.oneshots.pop2.file) : Promise.resolve(null),
    ]);

    const realBus = makeGain(mode === 'gercek' ? 1 : 0);
    const sampleBus = makeGain(0.85);
    const fxBus = makeGain(0.88);
    const limGain = makeGain(1.0);

    // Aktif egzoz valfi ve yük şekillendirme zinciri
    const hp = makeFilt('highpass', 30, 0.7);
    const chest = makeFilt('peaking', 112, 0.92, 2.8);
    const boxCut = makeFilt('peaking', 490, 1.15, -1.8);
    const inconel = makeFilt('peaking', 1680, 1.25, 1.6);
    const valveLp = makeFilt('lowpass', 7200, 0.65);
    const sat = ctx.createWaveShaper();
    sat.curve = makeSoftClipCurve(1.38);
    sat.oversample = '2x';

    sampleBus.connect(limGain);
    fxBus.connect(limGain);
    limGain.connect(hp).connect(chest).connect(boxCut).connect(inconel).connect(valveLp).connect(sat);

    // Mikro Haas çift egzoz stereo genişletici (L 0 ms, R 0.85 ms + ince tamamlayıcı EQ)
    const merger = ctx.createChannelMerger(2);
    const lEq = makeFilt('lowshelf', 220, 0.7, 0.7);
    const rDelay = ctx.createDelay(0.02);
    rDelay.delayTime.value = 0.00085;
    const rEq = makeFilt('highshelf', 2400, 0.7, 0.7);
    sat.connect(lEq).connect(merger, 0, 0);
    sat.connect(rDelay).connect(rEq).connect(merger, 0, 1);
    merger.connect(realBus);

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

    // Hafif fiziksel eşlik katmanı: Çift IHI Turbo + Diverter + YASA MGU-K
    const noiseBuf = makeNoiseBuffer(ctx, 2.0);
    const tbSrc = ctx.createBufferSource();
    tbSrc.buffer = noiseBuf;
    tbSrc.loop = true;
    const tbBp = makeFilt('bandpass', 2600, 9.0);
    const tbGain = makeGain(0);
    tbSrc.connect(tbBp).connect(tbGain).connect(realBus);
    tbSrc.start();

    const tbOsc = ctx.createOscillator();
    tbOsc.type = 'sine';
    tbOsc.frequency.value = 2200;
    const tbOscGain = makeGain(0);
    tbOsc.connect(tbOscGain).connect(realBus);
    tbOsc.start();

    const divSrc = ctx.createBufferSource();
    divSrc.buffer = noiseBuf;
    divSrc.loop = true;
    const divBp = makeFilt('bandpass', 2200, 2.2);
    const divGain = makeGain(0);
    divSrc.connect(divBp).connect(divGain).connect(realBus);
    divSrc.start();

    const mguOsc = ctx.createOscillator();
    mguOsc.type = 'triangle';
    mguOsc.frequency.value = 500;
    const mguLp = makeFilt('lowpass', 1800, 0.7);
    const mguGain = makeGain(0);
    mguOsc.connect(mguLp).connect(mguGain).connect(realBus);
    mguOsc.start();

    realBus.connect(masterBus);

    real = {
      realBus, sampleBus, fxBus, limGain, chest, inconel, valveLp,
      zones, startBuf, pops: [pop1Buf, pop2Buf].filter(Boolean),
      tbBp, tbGain, tbOsc, tbOscGain, divBp, divGain, mguOsc, mguGain,
    };
    readyReal = true;
  }

  async function buildDspEngine(masterBus) {
    const opts = {
      redline: S.REDLINE,
      idle: S.IDLE,
      evo: S.VT.EVO,
      evc: S.VT.EVC,
      ivo: S.VT.IVO,
      ivc: S.VT.IVC,
      cyls: CYL.map(c => ({ bank: c.bank, fire: c.fire, n: c.n })),
    };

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

    let engineNode = null;
    let postState = () => {};

    if (ctx.audioWorklet && typeof Blob !== 'undefined') {
      try {
        const code = `${SF90PhysicsDSP.toString()}
class SF90PhysicsProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.dsp = new SF90PhysicsDSP(sampleRate, options.processorOptions || {});
    this.port.onmessage = e => this.dsp.setState(e.data);
  }
  process(inputs, outputs) {
    const out = outputs[0];
    if (out && out.length >= 2) this.dsp.render(out[0], out[1], out[0].length);
    return true;
  }
}
registerProcessor('sf90-physics-processor', SF90PhysicsProcessor);`;
        const blob = new Blob([code], { type: 'application/javascript' });
        const url = URL.createObjectURL(blob);
        try {
          await ctx.audioWorklet.addModule(url);
        } finally {
          URL.revokeObjectURL(url);
        }
        engineNode = new AudioWorkletNode(ctx, 'sf90-physics-processor', {
          numberOfInputs: 0,
          numberOfOutputs: 1,
          outputChannelCount: [2],
          processorOptions: opts,
        });
        postState = msg => engineNode.port.postMessage(msg);
      } catch (e) {
        console.warn('AudioWorklet kullanılamadı, yedek DSP moduna geçiliyor:', e);
      }
    }

    if (!engineNode) {
      const core = new SF90PhysicsDSP(ctx.sampleRate, opts);
      const sp = ctx.createScriptProcessor(1024, 0, 2);
      sp.onaudioprocess = ev => {
        core.render(ev.outputBuffer.getChannelData(0), ev.outputBuffer.getChannelData(1), ev.outputBuffer.length);
      };
      engineNode = sp;
      postState = msg => core.setState(msg);
    }

    engineNode.connect(hp);
    dsp = { dspBus, chest, inconel, postState, engineNode };
    readyDsp = true;
  }

  async function build() {
    loading = true;
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC();
    // Safari/iPad: ses, dokunuş anında (ilk await'ten önce) açılmalı; yoksa askıda kalabilir
    ctx.resume().catch(() => {});

    const makeGain = v => { const g = ctx.createGain(); g.gain.value = v; return g; };
    const makeFilt = (type, f, q = 0.7, g = 0) => {
      const x = ctx.createBiquadFilter();
      x.type = type; x.frequency.value = f; x.Q.value = q; x.gain.value = g;
      return x;
    };

    const master = makeGain(0);
    const bus = makeGain(1.0);
    const dryGain = makeGain(0.84);
    const wetGain = makeGain(0.22);
    const wetHp = makeFilt('highpass', 150, 0.7);
    const conv = ctx.createConvolver();
    conv.buffer = createAcousticIR(ctx);

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -7;
    comp.knee.value = 10;
    comp.ratio.value = 3.5;
    comp.attack.value = 0.005;
    comp.release.value = 0.11;

    bus.connect(dryGain).connect(master);
    bus.connect(wetHp).connect(conv).connect(wetGain).connect(master);
    master.connect(comp).connect(ctx.destination);
    n = { master, bus };

    // Önce gerçek SF90 kayıtlarını yükle; başarısız olursa DSP sentezine sessizce düş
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
    // Arka planda diğer kipi istemcide hazırla (kullanıcı anında A/B geçebilsin)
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

  function updateReal(st, dt) {
    if (!real) return;
    const rpm = Math.max(0, st.rpm);
    const alive = clamp(rpm / 240, 0, 1);
    const rpmNorm = clamp(rpm / S.REDLINE, 0, 1.04);
    const load = clamp(st.load, 0, 1);
    const thr = clamp(st.throttle, 0, 1);
    const boostNorm = clamp(st.boost / 1.35, 0, 1.2);

    if (!hasPrev) {
      hasPrev = true;
      prevRunning = st.running;
      prevThrottle = thr;
      prevLoad = load;
    }

    // Çalıştırma anında gerçek Ferrari ilk ateşleme / marş yükselmesi
    if (st.running && !prevRunning && real.startBuf) {
      triggerOneShot(real.startBuf, { gain: 0.72, rate: 1.0, pan: 0 });
    }
    prevRunning = st.running;

    // Ani gaz tepkisi ve gaz bırakma overrun patlamaları
    const dThr = thr - prevThrottle;
    if (st.running && dThr > 0.05) stabEnv = Math.min(1.0, stabEnv + dThr * 1.45);
    else stabEnv = Math.max(0, stabEnv - dt * 6.5);

    if (st.running && rpm > 2400 && dThr < -0.085 && real.pops.length) {
      const count = rpm > 4800 ? 3 : rpm > 3400 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        popQueue.push({
          wait: i * (0.065 + Math.random() * 0.11),
          gain: (0.28 + 0.34 * rpmNorm) * (1 - i * 0.22),
          rate: 0.88 + Math.random() * 0.28,
          pan: (i % 2 ? 0.35 : -0.35) * (0.4 + Math.random() * 0.6),
        });
      }
    }
    if (divCooldown > 0) divCooldown -= dt;
    if ((prevLoad - load) > 0.055 && boostNorm > 0.28 && divCooldown <= 0) {
      divCooldown = 0.38;
      const t = ctx.currentTime;
      real.divBp.frequency.setValueAtTime(2100 + boostNorm * 950, t);
      real.divGain.gain.cancelScheduledValues(t);
      real.divGain.gain.setValueAtTime(0.001, t);
      real.divGain.gain.linearRampToValueAtTime(0.085 * boostNorm, t + 0.025);
      real.divGain.gain.exponentialRampToValueAtTime(0.0005, t + 0.28);
    }
    prevThrottle = thr;
    prevLoad = load;

    // Sıradaki gerçek overrun patlamalarını tetikle
    popCooldown -= dt;
    if (popQueue.length && popCooldown <= 0 && st.running) {
      const remaining = [];
      for (const item of popQueue) {
        item.wait -= dt;
        if (item.wait <= 0) {
          const buf = real.pops[Math.floor(Math.random() * real.pops.length)];
          triggerOneShot(buf, { gain: item.gain, rate: item.rate, pan: item.pan });
          popCooldown = 0.04;
        } else {
          remaining.push(item);
        }
      }
      popQueue = remaining;
    } else if (!st.running) {
      popQueue.length = 0;
    }

    // Log-RPM uzayında eşit güçlü kosinüs çapraz geçiş (8 gerçek SF90 bölgesi)
    const zs = real.zones;
    const effRpm = Math.max(450, rpm);
    const logR = Math.log(effRpm);
    const weights = new Float32Array(zs.length);
    if (effRpm <= zs[0].baseRpm) {
      weights[0] = 1;
    } else if (effRpm >= zs[zs.length - 1].baseRpm) {
      weights[zs.length - 1] = 1;
    } else {
      for (let i = 0; i < zs.length - 1; i++) {
        if (effRpm >= zs[i].baseRpm && effRpm <= zs[i + 1].baseRpm) {
          const u = (logR - zs[i].logRpm) / (zs[i + 1].logRpm - zs[i].logRpm);
          weights[i] = Math.cos(u * Math.PI * 0.5);
          weights[i + 1] = Math.sin(u * Math.PI * 0.5);
          break;
        }
      }
    }

    for (let i = 0; i < zs.length; i++) {
      const z = zs[i];
      const rate = clamp(effRpm / z.baseRpm, 0.45, 2.15);
      set(z.src.playbackRate, rate, 0.025);
      set(z.gain.gain, weights[i] * alive, 0.032);
    }

    // Devir ve yüke göre aktif egzoz valfi + dolgunluk
    const effLoad = clamp(load + stabEnv * 0.28, 0, 1);
    const valveOpen = clamp((rpmNorm - 0.20) * 1.65 + (effLoad - 0.28) * 1.15, 0, 1);
    const sampleLevel = (0.48 + 0.44 * effLoad + 0.22 * rpmNorm) * (st.running ? 1 : 0.42) * alive;
    set(real.sampleBus.gain, sampleLevel, 0.035);
    set(real.valveLp.frequency, 1600 + 13200 * Math.pow(valveOpen, 0.85), 0.035);
    set(real.chest.gain, 2.0 + effLoad * 2.8 + (1 - rpmNorm) * 1.4, 0.04);
    set(real.inconel.gain, 0.4 + 4.0 * effLoad * Math.pow(rpmNorm, 0.75), 0.035);

    // Kesici (~8000 d/d): ritmik Ferrari ateşleme kesme modülasyonu + ara sıra patlama
    if (st.limiter && st.running) {
      limPhase += dt * 25;
      const cut = Math.sin(limPhase * Math.PI * 2) > 0.15 ? 0.14 : 1.08;
      set(real.limGain.gain, cut, 0.008);
      if (real.pops.length && Math.random() < dt * 7.5) {
        const buf = real.pops[Math.floor(Math.random() * real.pops.length)];
        triggerOneShot(buf, { gain: 0.42, rate: 0.96 + Math.random() * 0.2, pan: (Math.random() - 0.5) * 0.6 });
      }
    } else {
      limPhase = 0;
      set(real.limGain.gain, 1.0, 0.02);
    }

    // Çift IHI turbo ve YASA MGU-K hafif fiziksel eşlik katmanı
    const tbFreq = clamp(1500 + st.turboRpm * 0.025, 1400, 9000);
    const bSq = boostNorm * boostNorm;
    set(real.tbBp.frequency, tbFreq, 0.04);
    set(real.tbGain.gain, 0.038 * bSq * alive, 0.04);
    set(real.tbOsc.frequency, tbFreq * 1.01, 0.04);
    set(real.tbOscGain.gain, 0.008 * bSq * boostNorm * alive, 0.04);

    set(real.mguOsc.frequency, 185 + rpm * 0.245, 0.035);
    set(real.mguGain.gain, 0.011 * (st.running ? 1 : 0) * (0.25 + 0.75 * effLoad) * Math.min(1, rpm / 1600), 0.04);
  }

  function updateDsp(st) {
    if (!dsp) return;
    const rpm = Math.max(0, st.rpm);
    const load = st.load;
    const rpmNorm = Math.min(1, rpm / S.REDLINE);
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
    });
    set(dsp.chest.gain, 2.6 + load * 2.8 + (1 - rpmNorm) * 1.4, 0.04);
    set(dsp.inconel.gain, 0.8 + 4.4 * load * Math.pow(rpmNorm, 0.8), 0.04);
  }

  return {
    get enabled() { return on; },
    get mode() { return mode; },
    get ready() { return mode === 'gercek' ? readyReal : readyDsp; },
    get loading() { return loading; },
    get sourceInfo() { return sourceInfo; },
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
      if (real) set(real.realBus.gain, mode === 'gercek' ? 1 : 0, 0.06);
      if (dsp) set(dsp.dspBus.gain, mode === 'dsp' ? 1 : 0, 0.06);
      return mode;
    },
    async toggle() { // yalnız kullanıcı etkileşimiyle çağrılır
      try {
        if (!ctx) {
          if (!building) building = build();
          await building;
        }
        on = !on;
        if (on) {
          hasPrev = false;
          popQueue.length = 0;
          await ctx.resume();
          set(n.master.gain, 0.82, 0.07);
        } else {
          set(n.master.gain, 0, 0.045);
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
    update(st, dt) { // ses gerçek devirde; ağır çekimden bağımsız
      if (!on || !n || !ctx) return;
      if (mode === 'gercek' && readyReal) updateReal(st, dt);
      else if (readyDsp) updateDsp(st);
    },
  };
}
