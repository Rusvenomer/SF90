// Ferrari SF90 Stradale (F154 FA 4.0L Flat-Plane Twin-Turbo V8 + MGU-K)
// Gerçek zamanlı fiziksel-akustik motor sesi sentezleyicisi (AudioWorklet + otomatik yedek).
// Mevcut src/audio.js dosyasının yerine doğrudan bırakılabilir (createAudio arayüzü birebir korunur).
//
// İnce ayar noktaları:
// - Üst devir F1/Ferrari çığlığı: htMix (0.36) ve n.wail.gain
// - Gaz bırakma patlamaları (overrun): overrun olasılık eşiği (0.018)
// - Çift turbo ıslığı seviyesi: n.turboWhistle.gain katsayısı (0.015)

import { S, CYL } from './spec.js';

// Worklet ve yedek yolun paylaştığı bağımsız DSP çekirdeği (dış kapsama bağımlılığı yoktur).
class SF90DSP {
  constructor(sr, opts) {
    this.sr = sr;
    this.invSr = 1 / sr;
    this.redline = opts.redline || 8000;
    this.idle = opts.idle || 900;
    this.cyls = opts.cyls || [];
    this.nCyl = this.cyls.length || 8;

    // Krank ve durum değişkenleri
    this.theta = 0;
    this.mguPhase = 0;
    this.rpm = 0;
    this.load = 0;
    this.throttle = 0;
    this.boost = 0;
    this.turboRpm = 0;
    this.vvtE = 0;
    this.running = 0;
    this.limiter = 0;

    // Ana iş parçacığından gelen hedefler
    this.tRpm = 0;
    this.tLoad = 0;
    this.tThrottle = 0;
    this.tBoost = 0;
    this.tTurboRpm = 0;
    this.tVvtE = 0;
    this.tRunning = 0;
    this.tLimiter = 0;

    this.prevRunning = 0;
    this.prevThrottle = 0;
    this.startFlare = 0;
    this.overrunEnergy = 0;
    this.popCooldown = 0;
    this.limCounter = 0;
    this.jit = 0;
    this.seed = 0x2f6e2b1;

    // 8 silindir egzoz boşalma (blowdown) durumları
    this.pTime = new Float32Array(8).fill(1);
    this.pDur = new Float32Array(8).fill(0.01);
    this.pRise = new Float32Array(8).fill(0.001);
    this.pAmp = new Float32Array(8);
    this.pTurb = new Float32Array(8);
    this.pJitter = new Float32Array(8);
    this.sinceFire = new Float32Array(8).fill(720); // son ateşlemeden beri krank açısı (çift tetiklemeyi önler)
    this.cylGain = new Float32Array([1.0, 0.94, 0.99, 1.05, 0.96, 1.03, 0.93, 1.01]);

    // Overrun (egzoz patlaması) durumları — sağ ve sol banka
    this.popEnv = new Float32Array(2);
    this.popPhase = new Float32Array(2);
    this.popFreq = new Float32Array(2);

    // Eşit uzunluklu Inconel manifold (header) ve egzoz (tailpipe) dalga kılavuzları
    this.hMask = 511;
    this.tMask = 1023;
    this.hBuf0 = new Float32Array(512);
    this.hBuf1 = new Float32Array(512);
    this.tBuf0 = new Float32Array(1024);
    this.tBuf1 = new Float32Array(1024);
    this.hIdx = 0;
    this.tIdx = 0;
    this.hDelay0 = Math.min(480, Math.max(12, Math.round(sr * 0.00204)));
    this.hDelay1 = Math.min(480, Math.max(12, Math.round(sr * 0.00219)));
    this.tDelay0 = Math.min(960, Math.max(24, Math.round(sr * 0.00422)));
    this.tDelay1 = Math.min(960, Math.max(24, Math.round(sr * 0.00441)));
    this.hLp0 = 0;
    this.hLp1 = 0;
    this.tLp0 = 0;
    this.tLp1 = 0;

    // Hot-tube rezonatör (Chamberlin SVF) ve gürültü/DC filtre durumları
    this.svfLow0 = 0; this.svfBand0 = 0;
    this.svfLow1 = 0; this.svfBand1 = 0;
    this.nLow0 = 0; this.nLow1 = 0;
    this.nMech = 0; this.nMechHp = 0;
    this.dcX0 = 0; this.dcY0 = 0;
    this.dcX1 = 0; this.dcY1 = 0;
  }

  setState(m) {
    this.tRpm = Math.max(0, Math.min(10000, m.rpm || 0));
    this.tLoad = Math.max(0, Math.min(1, m.load || 0));
    this.tThrottle = Math.max(0, Math.min(1, m.throttle || 0));
    this.tBoost = Math.max(0, Math.min(2, m.boost || 0));
    this.tTurboRpm = Math.max(0, Math.min(200000, m.turboRpm || 0));
    this.tVvtE = m.vvtE || 0;
    this.tRunning = m.running ? 1 : 0;
    this.tLimiter = m.limiter ? 1 : 0;

    // Çalıştırma anında kısa Ferrari marş kükremesi
    if (this.tRunning && !this.prevRunning) this.startFlare = 1.0;
    this.prevRunning = this.tRunning;

    // Yüksek devirde ani gaz bırakmada overrun enerjisi biriktir
    if (this.tRunning && this.tRpm > 2600 && (this.prevThrottle - this.tThrottle) > 0.08) {
      this.overrunEnergy = Math.min(1.0, this.overrunEnergy + (this.prevThrottle - this.tThrottle) * 1.35);
    }
    this.prevThrottle = this.tThrottle;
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
    const invSr = this.invSr;
    const redline = this.redline;
    const smoothFast = 1 - Math.exp(-invSr / 0.018);
    const smoothSlow = 1 - Math.exp(-invSr / 0.045);
    const hMask = this.hMask;
    const tMask = this.tMask;
    const pi2 = 6.283185307179586;

    for (let i = 0; i < len; i++) {
      // Parametreleri örnek bazlı yumuşat
      this.rpm += (this.tRpm - this.rpm) * smoothFast;
      this.load += (this.tLoad - this.load) * smoothFast;
      this.throttle += (this.tThrottle - this.throttle) * smoothFast;
      this.boost += (this.tBoost - this.boost) * smoothSlow;
      this.turboRpm += (this.tTurboRpm - this.turboRpm) * smoothSlow;
      this.vvtE += (this.tVvtE - this.vvtE) * smoothSlow;
      this.running += (this.tRunning - this.running) * smoothFast;
      this.limiter = this.tLimiter;

      const rpm = this.rpm;
      const alive = Math.min(1, rpm / 320);
      if (alive < 0.0005) {
        L[i] = 0;
        R[i] = 0;
        continue;
      }

      if (this.startFlare > 0.0005) this.startFlare *= 1 - invSr * 2.6;
      else this.startFlare = 0;

      const rpmNorm = Math.min(1.08, rpm / redline);
      const effLoad = Math.min(1, this.load + this.startFlare * 0.55);
      const boostNorm = Math.min(1.2, this.boost / 1.35);

      // Rölantide organik mikro devir dalgalanması ve ateşleme burulma darbesi
      const rough = Math.max(0, 1 - (rpm - 750) / 1400);
      this.jit += (this.rnd() - this.jit) * invSr * 18;
      const torsRipple = 1 + 0.018 * rough * Math.sin(this.theta * 0.06981317); // 4. derece burulma
      const instRpm = rpm * (1 + this.jit * 0.032 * rough) * torsRipple;

      // Krank açısını ilerlet (720° = 4 zamanlı tam çevrim)
      const prevTheta = this.theta;
      let theta = prevTheta + instRpm * 6 * invSr;
      if (theta >= 720) theta -= 720;
      this.theta = theta;

      const period = 15 / Math.max(250, rpm); // ardışık iki ateşleme arası süre (s)

      // 8 silindir ateşleme ve egzoz boşalma (EVO) tetiklemesi
      const dTheta = instRpm * 6 * invSr;
      for (let c = 0; c < this.nCyl; c++) {
        const cyl = this.cyls[c];
        this.sinceFire[c] += dTheta;
        let trig = cyl.fire + this.pJitter[c] + this.vvtE * 0.25;
        if (trig < 0) trig += 720;
        else if (trig >= 720) trig -= 720;

        const crossed = theta >= prevTheta
          ? (prevTheta <= trig && theta > trig)
          : (prevTheta <= trig || theta > trig);

        // Yeni sapma tetik açısını ileri atabilir; aynı çevrimde ikinci kez ateşleme
        if (crossed && this.sinceFire[c] > 360) {
          this.sinceFire[c] = 0;
          this.pJitter[c] = this.rnd() * (0.45 + 1.35 * rough);
          let cut = false;
          if (this.limiter && this.running > 0.5) {
            this.limCounter = (this.limCounter + 1) | 0;
            // İtalyan tarzı sert ama ritmik silindir kesme deseni
            cut = (this.limCounter % 3 !== 0) || (this.limCounter % 7 === 0);
            if (cut && this.rnd() > 0.55) {
              this.overrunEnergy = Math.min(1, this.overrunEnergy + 0.14);
            }
          }

          if (!cut) {
            const cycVar = 1 + this.rnd() * (0.045 + 0.065 * rough);
            const combAmp = this.running > 0.05
              ? (0.24 + 0.76 * effLoad) * (1 + 0.34 * boostNorm) * this.running
              : 0.14 * alive; // motor kapalıyken sadece sıkıştırma/pompalama sesi

            this.pTime[c] = 0;
            // Yük ve devir arttıkça basınç şoku cephesi keskinleşir (Ferrari yırtılma karakteri)
            const rise = Math.max(0.00014, Math.min(0.0023, period * (0.165 - 0.072 * effLoad)));
            this.pRise[c] = rise;
            this.pDur[c] = Math.min(0.030, rise * 13.5);
            this.pAmp[c] = this.cylGain[c] * cycVar * combAmp;
            this.pTurb[c] = (0.42 + 0.65 * effLoad) * (0.55 + 0.45 * rpmNorm) * combAmp;
          }
        }
      }

      // Gürültü kaynaklarını güncelle (egzoz gazı türbülansı + mekanik/GDI doku)
      const w0 = this.rnd();
      const w1 = this.rnd();
      this.nLow0 += (w0 - this.nLow0) * (0.14 + 0.24 * rpmNorm);
      this.nLow1 += (w1 - this.nLow1) * (0.14 + 0.24 * rpmNorm);
      this.nMech += (w0 - this.nMech) * 0.42;
      const mechNoise = this.nMech - this.nMechHp;
      this.nMechHp += mechNoise * 0.28;

      // Banka 0 (sağ: 1-3-4-2) ve Banka 1 (sol: 5-7-8-6) basınç darbelerini topla
      let bank0 = 0;
      let bank1 = 0;
      let mechTick = 0;

      for (let c = 0; c < this.nCyl; c++) {
        const t = this.pTime[c];
        const dur = this.pDur[c];
        if (t < dur) {
          const rise = this.pRise[c];
          const u = t / rise;
          // Alfa fonksiyonlu egzoz boşalma (blowdown) şok dalgası
          const blow = u * Math.exp(1 - u);
          // Egzoz portunda vakum/süpürme (scavenging) negatif çukuru
          const dScav = (u - 3.1) * 0.68;
          const scav = -0.34 * Math.exp(-dScav * dScav);
          // Silindir kapağı / supap açılışındaki yüksek basınçlı metalik çıtırtı
          const bank = this.cyls[c].bank;
          const snap = 0.22 * effLoad * Math.sin(pi2 * (930 + bank * 82) * t) * Math.exp(-t * 720);
          // Egzoz gazının darbe ile modüle edilmiş sıcak türbülans hışırtısı
          const gasNoise = (bank ? this.nLow1 : this.nLow0) * blow * this.pTurb[c];

          const val = this.pAmp[c] * (blow + scav + snap) + gasNoise * 0.85;
          if (bank) bank1 += val;
          else bank0 += val;

          // 350 bar GDI enjektör + parmak takipçili supap mekanik tıklaması (özellikle rölantide belirgin)
          if (t < 0.0012) {
            mechTick += Math.sin(pi2 * 3450 * t) * Math.exp(-t * 3200) * (0.35 + 0.65 * this.running);
          }
          this.pTime[c] = t + invSr;
        }
      }

      // Düz krank (180° flat-plane) faz-kilitli V8 harmonik takviyesi
      // Banka 0 ve Banka 1 90° krank fazı farklıdır -> 2. derecede zıt, 4/8/12. derecede güçlenir
      const phi = theta * 0.017453292519943295; // radyan (krank açısı)
      const hAmp = (0.14 + 0.34 * effLoad) * (0.32 + 0.68 * rpmNorm) * (0.25 + 0.75 * this.running);
      const wailWeight = Math.max(0, (rpmNorm - 0.32) / 0.68);
      const o1 = Math.sin(phi) * 0.10 * rough;
      const o2L = Math.sin(2 * phi) * (0.36 - 0.14 * rpmNorm);
      const o2R = Math.sin(2 * phi - 1.5707963) * (0.36 - 0.14 * rpmNorm);
      const o4 = Math.sin(4 * phi) * (0.58 + 0.18 * effLoad);
      const o6 = Math.sin(6 * phi + 0.4) * (0.16 + 0.20 * effLoad) * rpmNorm;
      const o8 = Math.sin(8 * phi + 0.2) * (0.22 + 0.38 * wailWeight) * (0.5 + 0.5 * effLoad);
      const o12 = Math.sin(12 * phi) * (0.10 + 0.34 * wailWeight * wailWeight) * effLoad;

      bank0 += (o1 + o2L + o4 + o6 + o8 + o12) * hAmp;
      bank1 += (o1 + o2R + o4 - o6 * 0.5 + o8 + o12) * hAmp;

      // Overrun / gaz kesmede egzoz patlamaları (crackle & burble)
      if (this.overrunEnergy > 0.005) {
        this.overrunEnergy *= 1 - invSr * 1.15;
        this.popCooldown -= invSr;
        const offGas = this.throttle < 0.12 && rpm > 2100 && this.running > 0.5;
        if (offGas && this.popCooldown <= 0) {
          if (Math.abs(this.rnd()) < 0.018 * this.overrunEnergy * (0.5 + rpmNorm)) {
            const side = this.rnd() > 0 ? 1 : 0;
            this.popEnv[side] = 0.75 + Math.abs(this.rnd()) * 0.9;
            this.popPhase[side] = 0;
            this.popFreq[side] = 145 + Math.abs(this.rnd()) * 170;
            this.popCooldown = 0.045 + Math.abs(this.rnd()) * 0.13;
          }
        }
      }
      for (let s = 0; s < 2; s++) {
        if (this.popEnv[s] > 0.002) {
          this.popPhase[s] += pi2 * this.popFreq[s] * invSr;
          const popSig = this.popEnv[s] * (Math.sin(this.popPhase[s]) * 0.7 + (s ? this.nLow1 : this.nLow0) * 1.25);
          if (s) bank1 += popSig * 1.15;
          else bank0 += popSig * 1.15;
          this.popEnv[s] *= 1 - invSr * 52;
        }
      }

      // Banka başı eşit uzunluklu Inconel manifold dalga kılavuzu + turbo türbin doygunluğu
      const drive = 0.85 + effLoad * 1.15 + boostNorm * 0.45;
      const hDel0 = this.hBuf0[(this.hIdx - this.hDelay0) & hMask];
      const hDel1 = this.hBuf1[(this.hIdx - this.hDelay1) & hMask];
      this.hLp0 += (hDel0 - this.hLp0) * 0.46;
      this.hLp1 += (hDel1 - this.hLp1) * 0.46;

      // Asimetrik akustik şok dikleşmesi (egzoz gazı non-lineerliği)
      const pre0 = (bank0 + this.hLp0 * 0.30) * drive;
      const pre1 = (bank1 + this.hLp1 * 0.30) * drive;
      const hdr0 = Math.tanh(pre0 + 0.12 * pre0 * pre0);
      const hdr1 = Math.tanh(pre1 + 0.12 * pre1 * pre1);
      this.hBuf0[this.hIdx] = hdr0;
      this.hBuf1[this.hIdx] = hdr1;
      this.hIdx = (this.hIdx + 1) & hMask;

      // X-Pipe çapraz birleşim + çift titanyum son susturucu / egzoz ucu rezonatörü
      const xIn0 = hdr0 * 0.64 + hdr1 * 0.36;
      const xIn1 = hdr1 * 0.64 + hdr0 * 0.36;
      const tDel0 = this.tBuf0[(this.tIdx - this.tDelay0) & tMask];
      const tDel1 = this.tBuf1[(this.tIdx - this.tDelay1) & tMask];
      this.tLp0 += (tDel0 - this.tLp0) * 0.40;
      this.tLp1 += (tDel1 - this.tLp1) * 0.40;
      const tail0 = Math.tanh(xIn0 + this.tLp0 * 0.24);
      const tail1 = Math.tanh(xIn1 + this.tLp1 * 0.24);
      this.tBuf0[this.tIdx] = tail0;
      this.tBuf1[this.tIdx] = tail1;
      this.tIdx = (this.tIdx + 1) & tMask;

      // SF90 "Hot-Tube" akustik rezonatör kanalı (3200+ d/d'de metalik Ferrari tınısını öne çıkarır)
      const htFreq = Math.min(this.sr * 0.18, 1220 + rpmNorm * 580);
      const htF = 2 * Math.sin(Math.PI * htFreq * invSr);
      const htQ = 0.42;
      this.svfLow0 += htF * this.svfBand0;
      const htH0 = hdr0 - this.svfLow0 - htQ * this.svfBand0;
      this.svfBand0 += htF * htH0;

      this.svfLow1 += htF * this.svfBand1;
      const htH1 = hdr1 - this.svfLow1 - htQ * this.svfBand1;
      this.svfBand1 += htF * htH1;

      const htMix = (0.08 + 0.36 * Math.max(0, rpmNorm - 0.28) * (0.4 + 0.6 * effLoad));

      // Mekanik zincir/supap vızıltısı + GDI tıklaması
      const mechLayer = (mechTick * 0.095 * (1 - 0.55 * rpmNorm)) + (mechNoise * 0.055 * rpmNorm);

      // SF90 Hibrit MGU-K elektrik motoru ince uğultusu (150 kW aksiyal akılı motor dokusu)
      const mguFreq = 160 + rpm * 0.235;
      this.mguPhase += pi2 * mguFreq * invSr;
      if (this.mguPhase > pi2) this.mguPhase -= pi2;
      const mguGain = 0.014 * this.running * (0.25 + 0.75 * effLoad) * Math.min(1, rpm / 1800);
      const mguSig = (Math.sin(this.mguPhase) + 0.35 * Math.sin(this.mguPhase * 2)) * mguGain;

      // Son stereo karışım + DC engelleyici
      const rawL = (tail0 + this.svfBand0 * htMix + mechLayer + mguSig) * alive;
      const rawR = (tail1 + this.svfBand1 * htMix + mechLayer + mguSig) * alive;

      const outL = rawL - this.dcX0 + 0.996 * this.dcY0;
      this.dcX0 = rawL; this.dcY0 = outL;
      const outR = rawR - this.dcX1 + 0.996 * this.dcY1;
      this.dcX1 = rawR; this.dcY1 = outR;

      L[i] = outL * 0.68;
      R[i] = outR * 0.68;
    }
  }
}

// Prosedürel stereo dış mekân / dyno odası erken yansıma yanıtı (harici dosya gerektirmez)
function createAcousticIR(ctx) {
  const sr = ctx.sampleRate;
  const len = Math.round(sr * 0.42);
  const buf = ctx.createBuffer(2, len, sr);
  let seed = 918273;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 1073741823.5) - 1;

  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      // Zemin/asfalt ve uzak duvar yansıma sönümü
      const env = Math.exp(-t * 11.5);
      lp += (rnd() - lp) * (0.35 * Math.exp(-t * 4) + 0.08);
      d[i] = lp * env * 0.32;
    }
    // Belirgin erken yansımalar (asfalt ve yan duvarlar)
    const taps = ch === 0
      ? [[0.0068, 0.55], [0.0145, -0.36], [0.0242, 0.25], [0.0390, 0.18]]
      : [[0.0074, 0.52], [0.0158, 0.34], [0.0265, -0.24], [0.0415, 0.17]];
    for (const [sec, g] of taps) {
      const idx = Math.round(sec * sr);
      if (idx < len) d[idx] += g;
    }
  }
  return buf;
}

export function createAudio() {
  let ctx = null, n = null, on = false, building = null;
  let prevLoad = 0, cool = 0;

  const set = (p, v, tc = 0.03) => p.setTargetAtTime(v, ctx.currentTime, tc);

  async function build() {
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC();
    // Safari/iPad: ses, dokunuş anında (ilk await'ten önce) açılmalı; yoksa askıda kalabilir
    ctx.resume().catch(() => {});

    const gain = v => { const g = ctx.createGain(); g.gain.value = v; return g; };
    const filt = (type, f, q = 0.7, g = 0) => {
      const x = ctx.createBiquadFilter();
      x.type = type; x.frequency.value = f; x.Q.value = q; x.gain.value = g;
      return x;
    };

    // Ana çıkış + şeffaf mastering kompresörü
    const master = gain(0);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -9;
    comp.knee.value = 14;
    comp.ratio.value = 4.5;
    comp.attack.value = 0.004;
    comp.release.value = 0.11;
    master.connect(comp).connect(ctx.destination);

    // Sabit fiziksel egzoz gövde formantları (devirle kaymayan gerçek boru/susturucu akustiği)
    const hp = filt('highpass', 38, 0.7);
    const subBody = filt('peaking', 112, 1.05, 4.5);   // Göğüs vuran alt egzoz dolgunluğu
    const midBark = filt('peaking', 345, 1.25, 3.0);   // Orta devir agresif hırıltı
    const mudCut = filt('peaking', 620, 1.3, -2.6);    // Yapay kutu/karton tınısı temizliği
    const rasp = filt('peaking', 1280, 1.5, 2.5);      // Inconel metalik yırtılma
    const wail = filt('peaking', 2650, 1.7, 1.0);      // 5000-8000 d/d Ferrari çığlığı
    const airLp = filt('lowpass', 3200, 0.75);
    const engGain = gain(0.75);

    hp.connect(subBody).connect(midBark).connect(mudCut).connect(rasp).connect(wail).connect(airLp).connect(engGain);

    // Kuru (direct) + Prosedürel mekân yankısı (early reflections)
    const dryGain = gain(0.88);
    const wetGain = gain(0.24);
    const wetHp = filt('highpass', 150, 0.7);
    const conv = ctx.createConvolver();
    conv.buffer = createAcousticIR(ctx);

    engGain.connect(dryGain).connect(master);
    engGain.connect(wetHp).connect(conv).connect(wetGain).connect(master);

    // Motor sentezleyici düğümü: Önce AudioWorklet dene, desteklenmezse ScriptProcessor yedeği kullan
    const opts = {
      redline: S.REDLINE,
      idle: S.IDLE,
      cyls: CYL.map(c => ({ bank: c.bank, fire: c.fire, n: c.n })),
    };

    let engineNode = null;
    let postState = () => {};

    if (ctx.audioWorklet && typeof Blob !== 'undefined') {
      try {
        const code = `${SF90DSP.toString()}
class SF90EngineProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.dsp = new SF90DSP(sampleRate, options.processorOptions || {});
    this.port.onmessage = e => this.dsp.setState(e.data);
  }
  process(inputs, outputs) {
    const out = outputs[0];
    if (out && out.length >= 2) this.dsp.render(out[0], out[1], out[0].length);
    return true;
  }
}
registerProcessor('sf90-engine-processor', SF90EngineProcessor);`;
        const blob = new Blob([code], { type: 'application/javascript' });
        const url = URL.createObjectURL(blob);
        try {
          await ctx.audioWorklet.addModule(url);
        } finally {
          URL.revokeObjectURL(url);
        }
        engineNode = new AudioWorkletNode(ctx, 'sf90-engine-processor', {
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
      const dsp = new SF90DSP(ctx.sampleRate, opts);
      const sp = ctx.createScriptProcessor(1024, 0, 2);
      sp.onaudioprocess = ev => {
        dsp.render(ev.outputBuffer.getChannelData(0), ev.outputBuffer.getChannelData(1), ev.outputBuffer.length);
      };
      engineNode = sp;
      postState = msg => dsp.setState(msg);
    }

    engineNode.connect(hp);

    // Beyaz gürültü tamponu (emme, çift turbo hava akışı ve tahliye/flutter için)
    const noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const nd = noiseBuf.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

    const makeNoise = (type, f, q, toConv = false) => {
      const s = ctx.createBufferSource();
      s.buffer = noiseBuf; s.loop = true;
      const flt = filt(type, f, q);
      const g = gain(0);
      s.connect(flt).connect(g).connect(master);
      if (toConv) g.connect(wetHp);
      s.start();
      return { f: flt, g };
    };

    // Çift IHI turbo pervane ıslığı (sağ/sol turbo arasında doğal mikro frekans farkı)
    const turboOsc1 = ctx.createOscillator();
    const turboOsc2 = ctx.createOscillator();
    turboOsc1.type = 'sine';
    turboOsc2.type = 'sine';
    const turboWhistle = gain(0);
    turboOsc1.connect(turboWhistle);
    turboOsc2.connect(turboWhistle);
    turboWhistle.connect(master);
    turboOsc1.start();
    turboOsc2.start();

    const turboAir = makeNoise('bandpass', 2800, 4.2, true);
    const intake = makeNoise('bandpass', 360, 1.5, false);

    // Gaz kesilince diverter / blow-off + 26 Hz hafif turbo flutter modülasyonu
    const gate = makeNoise('bandpass', 2150, 1.5, true);
    const flutterGate = gain(1);
    const flutterLfo = ctx.createOscillator();
    const flutterDepth = gain(0.32);
    flutterLfo.frequency.value = 26;
    flutterLfo.connect(flutterDepth).connect(flutterGate.gain);
    flutterLfo.start();
    gate.g.disconnect();
    gate.g.connect(flutterGate).connect(master);
    flutterGate.connect(wetHp);

    n = {
      master, subBody, midBark, rasp, wail, airLp, engGain,
      turboOsc1, turboOsc2, turboWhistle, turboAir, intake, gate,
      postState, engineNode,
    };
  }

  return {
    get enabled() { return on; },
    async toggle() { // yalnız kullanıcı etkileşimiyle çağrılır
      try {
        if (!ctx) {
          if (!building) building = build();
          await building;
        }
        on = !on;
        if (on) {
          await ctx.resume();
          set(n.master.gain, 0.72, 0.08);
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
      if (!on || !n) return;
      const rpm = Math.max(0, st.rpm);
      const load = st.load;
      const rpmNorm = Math.min(1, rpm / S.REDLINE);
      const alive = Math.min(1, rpm / 380);

      // DSP çekirdeğini mevcut simülasyon verileriyle besle
      n.postState({
        rpm,
        load,
        throttle: st.throttle,
        boost: st.boost,
        turboRpm: st.turboRpm,
        vvtE: st.vvtE,
        running: st.running,
        limiter: st.limiter,
      });

      // Sabit egzoz formantlarını yük ve devire göre dinamik aç/kapa
      set(n.subBody.gain, 3.2 + load * 3.8 + (1 - rpmNorm) * 1.4, 0.04);
      set(n.midBark.gain, 2.0 + load * 2.8, 0.04);
      set(n.rasp.gain, 1.2 + 7.2 * load * Math.pow(rpmNorm, 0.85), 0.035);
      set(n.wail.gain, Math.max(0, (rpmNorm - 0.36) * 1.65) * (2.5 + 5.5 * load), 0.04);
      set(n.airLp.frequency, 2100 + rpmNorm * 4200 + load * 3000, 0.035);
      set(n.engGain.gain, alive * (0.58 + 0.34 * load + 0.16 * rpmNorm), 0.03);

      // Çift turbo pervane ıslığı + basınçlı hava akışı
      const b = Math.max(0, st.boost) / 1.35;
      const tf = 1320 + st.turboRpm * 0.031;
      set(n.turboOsc1.frequency, tf, 0.05);
      set(n.turboOsc2.frequency, tf * 1.0075, 0.05); // iki bağımsız turbo arasında hafif faz kayması
      set(n.turboWhistle.gain, alive * 0.015 * b * b, 0.07);

      set(n.turboAir.f.frequency, 1750 + st.turboRpm * 0.034, 0.05);
      set(n.turboAir.g.gain, alive * 0.17 * b * b, 0.07);

      // Karbon emme manifoldu hava emiş kükremesi
      set(n.intake.f.frequency, 240 + rpmNorm * 560 + load * 160, 0.04);
      set(n.intake.g.gain, alive * 0.11 * load * (0.35 + 0.65 * rpmNorm), 0.04);

      // Yüksek basınçta gaz bırakıldığında diverter + flutter tahliyesi
      cool -= dt;
      if (prevLoad - load > 0.065 && st.boost > 0.38 && cool <= 0) {
        const g = n.gate.g.gain;
        const t = ctx.currentTime;
        const peak = 0.28 * Math.min(1.1, b);
        g.cancelScheduledValues(t);
        g.setValueAtTime(0, t);
        g.linearRampToValueAtTime(peak, t + 0.018);
        g.setTargetAtTime(0, t + 0.055, 0.095);
        set(n.gate.f.frequency, 1900 + b * 950, 0.02);
        cool = 0.42;
      }
      prevLoad = load;
    },
  };
}
