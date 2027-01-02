// Ferrari SF90 Stradale (F154 FA) — v6 Stok Egzoz, GPF & 8-DCT Faz-Kilitli Gerçek Motor Çekirdeği (AudioWorklet)
// Sıfır closure, sıfır GC ayırma: doğrudan Blob AudioWorkletProcessor içinde çalışır.
// Özellikler:
//  - Örnek-hassasiyetli kesintisiz 1.80 s marş -> 1350->915 d/d rölanti çapraz geçişi
//  - 4-zamanlı (cycles % 4 == 0) %100 mono uyumlu stereo (stereoOff = 4) ve 4'ün katı döngü gezintisi
//  - Sıfır zipper/basamak için örnek-bazlı bölge ağırlık interpolasyonu + koherent çapraz geçiş kazanç telafisi
//  - 915->7350 d/d WOT + 915->6300 d/d motor freni v3 stok GPF çift banka (8000 d/d'de yalnızca 1.088x esneme)
//  - Gerçek F154 8-DCT vites büyütme (sf90_shift_up.wav + 2.2 ms anti-click ateşleme kesimi + sıcak GPF tokat + mekanik kavrama)
//  - Gerçek F154 8-DCT vites düşürme (sf90_shift_down.wav + ECU rev-match ara gazı + karbon emme yutkunması + yumuşak GPF overrun)
//  - Mekanik ateşleme kesintili ECU devir kesici, gecikmeli çift IHI turbo diverter ve tam 3B kamera perspektifi

export class SF90RealEngine {
  constructor(sr, opts) {
    this.sr = sr;
    this.invSr = 1 / sr;
    opts = opts || {};
    this.redline = opts.redline || 8000;
    this.idleRpm = opts.idle || 900;
    this.cyls = opts.cyls || [];
    this.nCyl = this.cyls.length || 8;

    // İki ayrı akustik banka (manifest.loops[].bank: 'both' | 'on' | 'off', geriye dönük id desteğiyle)
    const rawZones = Array.isArray(opts.zones) ? opts.zones : [];
    const onList = [];
    const offList = [];
    for (let i = 0; i < rawZones.length; i++) {
      const z = rawZones[i];
      if (!z || !z.data || z.data.length <= 16 || !(z.cycles > 0)) continue;
      // 4-zamanlı %100 mono uyumlu stereo ofset: 4 ateşleme çevrimi = tam 720° 4-zamanlı çevrim
      // (0.25*f4, 0.5*f4, 0.75*f4 [3. sıra], f4 ve tüm harmonikler mono toplamda tam eş-fazlı!)
      const stereoOff = z.cycles >= 12 ? 4 : (z.cycles >= 6 ? 2 : 0);
      const zone = {
        id: z.id,
        baseRpm: z.baseRpm,
        logRpm: z.logRpm || Math.log(Math.max(100, z.baseRpm)),
        f4Hz: z.f4Hz,
        cycles: z.cycles,
        length: z.length || z.data.length,
        spc: z.spc || ((z.length || z.data.length) / z.cycles),
        stereoOff,
        data: z.data,
      };
      if (z.bank === 'on') onList.push(zone);
      else if (z.bank === 'off') offList.push(zone);
      else if (z.bank === 'both' || z.id === 'idle') {
        onList.push(zone);
        offList.push(zone);
      } else {
        if (z.id === 'mid1' || z.id === 'mid2') offList.push(zone);
        else { onList.push(zone); if (z.id === 'low' || z.id === 'high1' || z.id === 'high2') offList.push(zone); }
      }
    }
    onList.sort((a, b) => a.baseRpm - b.baseRpm);
    offList.sort((a, b) => a.baseRpm - b.baseRpm);
    this.onZones = onList;
    this.offZones = offList.length ? offList : onList;
    this.hasReal = this.onZones.length > 0;

    // Gerçek stok SF90 marş (1.8000 s) ve 8-DCT vites tekilleri (Worklet içi örnek-hassasiyetli çalma)
    this.startData = (opts.startData && opts.startData.length > 64) ? opts.startData : null;
    this.startLen = this.startData ? this.startData.length : 0;
    this.startPos = -1;
    this.startElapsed = 0;
    this.startAbort = 0;
    this.flareRpm = 0;

    this.shiftUpData = (opts.shiftUpData && opts.shiftUpData.length > 64) ? opts.shiftUpData : null;
    this.shiftDownData = (opts.shiftDownData && opts.shiftDownData.length > 64) ? opts.shiftDownData : null;

    // 3 yuvalı sıfır-GC vites tekil çalıcı (hızlı arka arkaya kulakçık geçişlerinde sıfır kesilme/çıtırtı)
    this.svData = [null, null, null];
    this.svLen = new Int32Array(3);
    this.svPos = new Float64Array([-1, -1, -1]);
    this.svRate = new Float32Array([1, 1, 1]);
    this.svGain = new Float32Array(3);
    this.svDir = new Int8Array(3);
    this.svNext = 0;

    this.nOn = this.onZones.length;
    this.nOff = this.offZones.length;
    this.onW = new Float32Array(Math.max(1, this.nOn));
    this.prevOnW = new Float32Array(Math.max(1, this.nOn));
    this.offW = new Float32Array(Math.max(1, this.nOff));
    this.prevOffW = new Float32Array(Math.max(1, this.nOff));
    this.onPairCorr = new Float32Array(Math.max(1, this.nOn));
    this.offPairCorr = new Float32Array(Math.max(1, this.nOff));
    this.weightsInit = false;

    // Yavaş döngü gezintisi (yalnızca uzun sabit devirde tekrarı kırmak için, 0.31 Hz = ~3.2 s!)
    this.onOffA = new Int32Array(Math.max(1, this.nOn));
    this.onOffB = new Int32Array(Math.max(1, this.nOn));
    this.offOffA = new Int32Array(Math.max(1, this.nOff));
    this.offOffB = new Int32Array(Math.max(1, this.nOff));
    this.wanderPh = 0;
    this.wanderRate = 0.31;
    this.wanderBReady = false;

    // Hedef ve yumuşatılmış motor + 8-DCT şanzıman + 3B kamera durumları
    this.rpm = 0; this.load = 0; this.throttle = 0; this.boost = 0; this.turboRpm = 0;
    this.running = 0; this.limiter = 0;
    this.gear = 1; this.speedKmh = 0;
    this.shiftDir = 0; this.shiftProgress = 0; this.shiftCut = 0; this.shiftBlip = 0; this.shiftIntensity = 0;
    this.shiftFrom = 1; this.shiftTo = 1;
    this.exhaustFacing = 0.85; this.topFacing = 0.15; this.distance = 8.5;
    this.closeness = 0.80; this.cutaway = 0; this.pan = 0;

    this.tRpm = 0; this.tLoad = 0; this.tThrottle = 0; this.tBoost = 0; this.tTurboRpm = 0;
    this.tRunning = 0; this.tLimiter = 0;
    this.tGear = 1; this.tSpeedKmh = 0;
    this.tShiftDir = 0; this.tShiftProgress = 0; this.tShiftCut = 0; this.tShiftBlip = 0; this.tShiftIntensity = 0;
    this.tExhaustFacing = 0.85; this.tTopFacing = 0.15; this.tDistance = 8.5;
    this.tCloseness = 0.80; this.tCutaway = 0; this.tPan = 0;

    // 8-DCT vites geçiş zarfları ve anti-click yumuşatıcıları
    this.lastShiftEventId = 0;
    this.prevShiftDir = 0;
    this.shiftGuard = 0;
    this.shiftCutS = 0;
    this.shiftBlipS = 0;
    this.shiftThumpEnv = 0;
    this.shiftThumpEnvS = 0;
    this.shiftThumpPh = 0;
    this.shiftThumpFreq = 148;
    this.shiftThumpDecay = 38;
    this.shiftThumpL = 0; this.shiftThumpB = 0;
    this.shiftMechEnv = 0;
    this.shiftMechEnvS = 0;
    this.shiftMechPh = 0;
    this.shiftMechL = 0; this.shiftMechB = 0;
    this.downBurbleArm = 0;

    // Ana ateşleme çevrim integratörü ve yavaş organik rölanti nefeslenmesi
    this.fireCycles = 0;
    this.cycInt = 0;
    this.theta = 0;
    this.jit = 0;
    this.jitTarget = 0;
    this.jitHold = 0;
    this.seed = 0x5f90fa55;

    // Dinamik olay durumları
    this.hasInit = false;
    this.prevRunning = 0;
    this.prevThrottle = 0;
    this.prevLoad = 0;
    this.prevBoost = 0;
    this.peakBoostRecent = 0;
    this.stabEnv = 0;
    this.valveState = 0;
    this.coastEnv = 0;
    this.overrunEnv = 0;
    this.burbleCool = 0;
    this.burbleCluster = 0;
    this.shutEnv = 0;
    this.shutPh = 0;

    // Gecikmeli çift IHI turbo diverter / kompresör boşalması
    this.divDelay = 0;
    this.divPending = 0;
    this.divEnv = 0;
    this.divEnvS = 0;
    this.divPh = 0;
    this.divFreq = 18.5;
    this.divDecay = 4.4;
    this.divCool = 0;

    // Mekanik ateşleme kesintili ECU devir kesici (statik gürültüsüz!)
    this.limHold = 0;
    this.limState = 0; // 0: fire, 1: cut
    this.limCycLeft = 0;
    this.limEnv = 1;
    this.limPitch = 0;
    this.limBarkEnv = 0;
    this.limBarkEnvS = 0;
    this.limBarkPh = 0;

    // Yumuşak, doğal stok SF90 overrun egzoz patırtısı (sol/sağ ayrı, 95-620 Hz sıcak gövde)
    this.burbEnv = new Float32Array(2);
    this.burbEnvS = new Float32Array(2);
    this.burbPh = new Float32Array(2);
    this.burbFreq = new Float32Array([118, 132]);
    this.burbDecay = new Float32Array([23, 26]);
    this.burbPuffEnv = new Float32Array(2);
    this.burbPuffEnvS = new Float32Array(2);
    this.burbPuffDecay = new Float32Array([28, 32]);
    this.bpL0 = 0; this.bpB0 = 0; this.bpL1 = 0; this.bpB1 = 0;
    this.rushL0 = 0; this.rushB0 = 0; this.rushL1 = 0; this.rushB1 = 0;

    // 8 silindir 350-bar Bosch GDI + supap mekanizması (üst/ön yakın görünümde duyulur)
    this.prevPsi = new Float32Array(8);
    this.sinceFire = new Float32Array(8).fill(720);
    this.gdiEnv = new Float32Array(8);
    this.cylGain = new Float32Array([1.03, 0.94, 1.06, 0.95, 0.98, 1.05, 0.93, 1.01]);
    this.gdiBpL = 0; this.gdiBpB = 0;
    this.valvL = 0; this.valvB = 0;

    // Pembe gürültü üreteçleri (sol/sağ bağımsız Paul Kellet)
    this.pk0a = 0; this.pk0b = 0; this.pk0c = 0;
    this.pk1a = 0; this.pk1b = 0; this.pk1c = 0;

    // Sabit fiziksel stok SF90 egzoz gövde + vakum + GPF filtreleri (SVF, sol/sağ)
    this.chestL0 = 0; this.chestB0 = 0; this.chestL1 = 0; this.chestB1 = 0; // 126 Hz göğüs hacmi
    this.bodyL0 = 0; this.bodyB0 = 0; this.bodyL1 = 0; this.bodyB1 = 0;     // 340 Hz bariton gövde
    this.warmL0 = 0; this.warmB0 = 0; this.warmL1 = 0; this.warmB1 = 0;     // 840 Hz zengin orta harmonik
    this.vacL0 = 0; this.vacB0 = 0; this.vacL1 = 0; this.vacB1 = 0;         // 172 Hz motor freni vakumu
    this.offLp0 = 0; this.offLp1 = 0;

    // Aktif egzoz baypas valfi + GPF + mesafe hava emilimi 2 kutuplu LPF (sol/sağ)
    this.vLp0a = 0; this.vLp0b = 0;
    this.vLp1a = 0; this.vLp1b = 0;

    // Karbon emme plenumu, stereo çift IHI turbo, diverter, blok rezonansı, 31 Hz alt-bas HPF
    this.inL0 = 0; this.inB0 = 0; this.inL1 = 0; this.inB1 = 0;
    this.in2L0 = 0; this.in2B0 = 0; this.in2L1 = 0; this.in2B1 = 0;
    this.tbpL0 = 0; this.tbpB0 = 0; this.tbpL1 = 0; this.tbpB1 = 0;
    this.tbp2L0 = 0; this.tbp2B0 = 0; this.tbp2L1 = 0; this.tbp2B1 = 0;
    this.divL0 = 0; this.divB0 = 0; this.divL1 = 0; this.divB1 = 0;
    this.div2L0 = 0; this.div2B0 = 0; this.div2L1 = 0; this.div2B1 = 0;
    this.limBpL = 0; this.limBpB = 0;
    this.hpX0 = 0; this.hpY0 = 0; this.hpX1 = 0; this.hpY1 = 0;
    this.hp2X0 = 0; this.hp2Y0 = 0; this.hp2X1 = 0; this.hp2Y1 = 0;
    this.dcX0 = 0; this.dcY0 = 0; this.dcX1 = 0; this.dcY1 = 0;
    this.impPh0 = 0; this.impPh1 = 0;
    this.mguPh = 0;
    this.shutLp = 0;
    this.chainLp = 0;

    // Bitişik bölgeler arası faz koheransı ve 4-çevrim öz-koheransı (sıfır dB dalgalanma kalibrasyonu)
    this.initCoherence(this.onZones, this.onPairCorr);
    this.initCoherence(this.offZones, this.offPairCorr);

    this.pickWanderOffsets(0);
    this.pickWanderOffsets(1);
  }

  measureZoneCorr(a, b, offB) {
    let sa = 0, sb = 0, sab = 0;
    const steps = 32, pts = 24;
    const stepA = Math.max(4, Math.floor(a.cycles / steps) & ~3 || 4);
    const stepB = Math.max(4, Math.floor(b.cycles / steps) & ~3 || 4);
    for (let k = 0; k < steps; k++) {
      const cA = k * stepA;
      const cB = k * stepB + offB;
      for (let p = 0; p < pts; p++) {
        const frac = p / pts;
        const va = this.readCubic(a, cA, frac);
        const vb = this.readCubic(b, cB, frac);
        sa += va * va;
        sb += vb * vb;
        sab += va * vb;
      }
    }
    const denom = Math.sqrt(sa * sb);
    return denom > 1e-8 ? Math.max(0, Math.min(0.95, sab / denom)) : 0;
  }

  initCoherence(zones, pairCorr) {
    for (let i = 0; i < zones.length; i++) {
      const z = zones[i];
      if (z.selfCorr === undefined) {
        const shift = z.cycles >= 16 ? ((z.cycles >> 2) & ~3) : (z.cycles >= 8 ? 4 : 0);
        z.selfCorr = shift > 0 ? this.measureZoneCorr(z, z, shift) : 0.90;
      }
      if (i < zones.length - 1) {
        pairCorr[i] = this.measureZoneCorr(zones[i], zones[i + 1], 0);
      }
    }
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

  clampF(f) {
    const mx = this.sr * 0.22;
    return f > mx ? mx : f;
  }

  pickWanderOffsets(slot) {
    // 4-zamanlı ofset (cycles >= 8 ise 4'ün katı): 0.75*f4 (3. sıra) dahil tüm 4-zamanlı sıralar %100 eş-fazlı!
    for (let i = 0; i < this.nOn; i++) {
      const c = this.onZones[i].cycles;
      const off = c >= 8
        ? (Math.floor(this.rnd01() * (c >> 2)) << 2)
        : (Math.floor(this.rnd01() * Math.max(1, c >> 1)) << 1);
      if (slot === 0) this.onOffA[i] = off; else this.onOffB[i] = off;
    }
    for (let i = 0; i < this.nOff; i++) {
      const c = this.offZones[i].cycles;
      const off = c >= 8
        ? (Math.floor(this.rnd01() * (c >> 2)) << 2)
        : (Math.floor(this.rnd01() * Math.max(1, c >> 1)) << 1);
      if (slot === 0) this.offOffA[i] = off; else this.offOffB[i] = off;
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

  readOneshotCubic(d, n, pos) {
    const i1 = pos | 0;
    const t = pos - i1;
    const i0 = i1 > 0 ? i1 - 1 : 0;
    const i2 = i1 + 1 < n ? i1 + 1 : n - 1;
    const i3 = i1 + 2 < n ? i1 + 2 : n - 1;
    const p0 = d[i0], p1 = d[i1], p2 = d[i2], p3 = d[i3];
    const c0 = p1;
    const c1 = 0.5 * (p2 - p0);
    const c2 = p0 - 2.5 * p1 + 2.0 * p2 - 0.5 * p3;
    const c3 = 0.5 * (p3 - p0) + 1.5 * (p1 - p2);
    return ((c3 * t + c2) * t + c1) * t + c0;
  }

  triggerShiftSample(data, rate, gain, dir) {
    if (!data || data.length < 32) return;
    // Boş yuva varsa onu seç, yoksa sıradaki en eski yuvayı kullan
    let slot = -1;
    for (let k = 0; k < 3; k++) {
      if (this.svPos[k] < 0) { slot = k; break; }
    }
    if (slot < 0) {
      slot = this.svNext;
      this.svNext = (this.svNext + 1) % 3;
    }
    this.svData[slot] = data;
    this.svLen[slot] = data.length;
    this.svPos[slot] = 0;
    this.svRate[slot] = rate;
    this.svGain[slot] = gain;
    this.svDir[slot] = dir;
  }

  computeWeights(zones, pairCorr, weights, logR, effRpm) {
    const nz = zones.length;
    weights.fill(0);
    if (nz === 0) return;
    if (nz === 1 || effRpm <= zones[0].baseRpm) { weights[0] = 1; return; }
    if (effRpm >= zones[nz - 1].baseRpm) { weights[nz - 1] = 1; return; }
    const halfPi = 1.5707963267948966;
    for (let i = 0; i < nz - 1; i++) {
      const a = zones[i], b = zones[i + 1];
      if (effRpm >= a.baseRpm && effRpm <= b.baseRpm) {
        const u = (logR - a.logRpm) / Math.max(1e-5, b.logRpm - a.logRpm);
        const s = u * u * (3 - 2 * u);
        // Analitik koherent çapraz geçiş telafisi: RMS(wA*A + wB*B) = 1 (tüm bölgelerde ±0.5 dB altı düzlük!)
        const c0 = Math.cos(s * halfPi);
        const s0 = Math.sin(s * halfPi);
        const invNorm = 1 / Math.sqrt(1 + 2 * pairCorr[i] * c0 * s0);
        weights[i] = c0 * invNorm;
        weights[i + 1] = s0 * invNorm;
        return;
      }
    }
  }

  triggerBurble(side, strength, rpmNorm) {
    const s = side ? 1 : 0;
    const amp = Math.min(0.95, Math.max(0.24, strength));
    if (this.burbEnvS[s] < 0.005) this.burbPh[s] = 0;
    this.burbEnv[s] = Math.min(1.0, Math.max(this.burbEnv[s], amp));
    // Fabrika çıkışı GPF+turbo SF90: sıcak, tok, ahşap/göğüs tonlu 96-178 Hz egzoz patırtısı
    this.burbFreq[s] = 96 + this.rnd01() * 58 + rpmNorm * 26;
    this.burbDecay[s] = 18 + this.rnd01() * 14; // ~31-55 ms sıcak basınç sönümü
    this.burbPuffEnv[s] = Math.min(0.92, Math.max(this.burbPuffEnv[s], amp * (0.62 + this.rnd01() * 0.28)));
    this.burbPuffDecay[s] = 22 + this.rnd01() * 15; // ~27-45 ms yumuşak egzoz üflemesi
  }

  setState(m) {
    this.tRpm = Math.max(0, Math.min(10000, m.rpm || 0));
    this.tLoad = Math.max(0, Math.min(1, m.load || 0));
    this.tThrottle = Math.max(0, Math.min(1, m.throttle || 0));
    this.tBoost = Math.max(0, Math.min(2, m.boost || 0));
    this.tTurboRpm = Math.max(0, Math.min(200000, m.turboRpm || 0));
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
      this.startPos = -1;
      this.startElapsed = 0;
      this.startAbort = 0;
      this.flareRpm = 0;
      this.shutEnv = 0;
      this.shutLp = 0;
      this.svPos.fill(-1);
      this.shiftGuard = 0;
      this.downBurbleArm = 0;
      this.peakBoostRecent = this.tBoost;
      this.stabEnv = 0;
      this.overrunEnv = 0;
      this.burbleCool = 0;
      this.burbleCluster = 0;
      this.divDelay = 0;
      this.divPending = 0;
      this.divEnv = 0; this.divEnvS = 0;
      this.divL0 = 0; this.divB0 = 0; this.divL1 = 0; this.divB1 = 0;
      this.div2L0 = 0; this.div2B0 = 0; this.div2L1 = 0; this.div2B1 = 0;
      this.shiftThumpEnv = 0; this.shiftThumpEnvS = 0; this.shiftThumpL = 0; this.shiftThumpB = 0;
      this.shiftMechEnv = 0; this.shiftMechEnvS = 0; this.shiftMechL = 0; this.shiftMechB = 0;
      this.limBarkEnv = 0; this.limBarkEnvS = 0; this.limBpL = 0; this.limBpB = 0;
      this.limHold = 0; this.limState = 0; this.limCycLeft = 0; this.limEnv = 1;
      this.burbEnv[0] = 0; this.burbEnv[1] = 0;
      this.burbEnvS[0] = 0; this.burbEnvS[1] = 0;
      this.burbPuffEnv[0] = 0; this.burbPuffEnv[1] = 0;
      this.burbPuffEnvS[0] = 0; this.burbPuffEnvS[1] = 0;
      this.bpL0 = 0; this.bpB0 = 0; this.bpL1 = 0; this.bpB1 = 0;
      this.weightsInit = false;
      return;
    }

    // Marş tetikleme (motor kapalı -> açık geçişi): tek kesintisiz gerçek SF90 olayı (1.8000 s)!
    if (this.tRunning && !this.prevRunning) {
      this.shutEnv = 0;
      if (this.startData && this.rpm < 650 && this.tRpm < 650) {
        this.startPos = 0;
        this.startElapsed = 0;
        this.startAbort = 0;
        this.flareRpm = 1350;
      } else if (this.rpm < 650 && this.tRpm < 650) {
        this.flareRpm = 1480;
      }
    } else if (!this.tRunning && this.prevRunning) {
      this.startPos = -1;
      this.flareRpm = 0;
      this.shutEnv = 1.0;
      this.shutPh = 0;
    }
    this.prevRunning = this.tRunning;

    // 8-DCT Vites Geçişi Tetikleme (her yeni shiftEventId'de tek sefer)
    if (evId !== this.lastShiftEventId) {
      this.lastShiftEventId = evId;
      const dir = this.tShiftDir;
      const inten = this.tShiftIntensity;
      const refRpm = Math.max(this.rpm, this.tRpm);
      const refBoost = Math.max(this.boost, this.tBoost);
      if (dir !== 0) this.shiftGuard = 0.14;

      if (dir === 1 && this.tRunning) {
        if (this.shiftFrom >= 1) {
          // Gerçek F154 8-DCT upshift tekili (devre göre doğal perde + şiddete göre kazanç)
          if (this.shiftUpData) {
            const rate = Math.max(0.78, Math.min(1.24, refRpm / 5330));
            const gain = 0.36 + 0.56 * inten;
            this.triggerShiftSample(this.shiftUpData, rate, gain, 1);
          }
          // Sıcak GPF ateşleme-kesim egzoz basınç tokadı (~26 ms, 112-195 Hz)
          const rpmN = Math.min(1, refRpm / this.redline);
          if (this.shiftThumpEnvS < 0.005) this.shiftThumpPh = 0;
          this.shiftThumpEnv = Math.max(this.shiftThumpEnv, Math.min(1.0, 0.24 + 0.70 * inten));
          this.shiftThumpFreq = 112 + 58 * rpmN + this.rnd01() * 25;
          this.shiftThumpDecay = 35 + this.rnd01() * 8; // ~23-28 ms
          // Kısa mekanik çift-kavrama oturma tıklaması (~14 ms)
          if (this.shiftMechEnvS < 0.005) this.shiftMechPh = 0;
          this.shiftMechEnv = Math.max(this.shiftMechEnv, Math.min(1.0, 0.28 + 0.54 * inten));
          // WOT + yüksek boost upshift'te çok kısa, keskin turbo diverter nefesi (~90 ms)
          if (this.tThrottle > 0.72 && refBoost > 0.75 && this.divCool <= 0) {
            if (this.divEnvS < 0.005) this.divPh = 0;
            this.divEnv = Math.max(this.divEnv, Math.min(0.40, (refBoost / 1.35) * 0.34 * inten));
            this.divFreq = 22.5 + this.rnd01() * 5.0;
            this.divDecay = 11.2; // ~90 ms kısa nefes
            this.divCool = 0.24;
          }
        } else {
          // N -> 1: sadece zarif mekanik şanzıman kavrama oturması
          if (this.shiftMechEnvS < 0.005) this.shiftMechPh = 0;
          this.shiftMechEnv = Math.max(this.shiftMechEnv, 0.36);
        }
      } else if (dir === -1 && this.tRunning) {
        // Gerçek F154 8-DCT vites küçültme ara-gazı (ECU rev-match blip)
        if (inten > 0.12 && this.shiftDownData) {
          const rate = Math.max(0.78, Math.min(1.26, Math.max(refRpm, 2800) / 4350));
          const gain = 0.34 + 0.52 * inten;
          this.triggerShiftSample(this.shiftDownData, rate, gain, -1);
        }
        if (this.shiftMechEnvS < 0.005) this.shiftMechPh = 0;
        this.shiftMechEnv = Math.max(this.shiftMechEnv, Math.min(0.85, 0.24 + 0.44 * inten));
        if (this.tThrottle < 0.22 && inten > 0.25) {
          this.downBurbleArm = Math.min(0.75, 0.32 + 0.44 * inten);
        }
      }
    }

    // Downshift bitişinde motor frenine otururken 1-2 yumuşak stok GPF overrun patırtısı
    if (this.prevShiftDir === -1 && this.tShiftDir === 0) {
      if (this.downBurbleArm > 0.05 && this.tRunning && this.tThrottle < 0.16 && this.tRpm > 2150) {
        this.overrunEnv = Math.max(this.overrunEnv, this.downBurbleArm * 0.72);
        this.burbleCluster = 1 + (this.rnd01() < 0.55 ? 1 : 0);
        this.burbleCool = 0.06 + this.rnd01() * 0.08;
      }
      this.downBurbleArm = 0;
    }
    if (this.tShiftDir !== 0) this.shiftGuard = Math.max(this.shiftGuard, 0.09);
    this.prevShiftDir = this.tShiftDir;

    // Son yakın yüksek boost'u hatırla (gaz kesme sonrası diverter zamanlaması için)
    if (this.tBoost > this.peakBoostRecent) this.peakBoostRecent = this.tBoost;

    const dThr = this.tThrottle - this.prevThrottle;
    if (this.tRunning && dThr > 0.04) {
      this.stabEnv = Math.min(1.0, this.stabEnv + dThr * 1.35);
    }

    // Çift-tetik koruması: vites geçişi sırasında normal gaz-bırakma overrun kümesini yanlışlıkla tetikleme!
    if (this.tShiftDir === 0 && this.shiftGuard <= 0) {
      if (this.tRunning && this.tRpm > 2250 && dThr < -0.14 && this.tThrottle < 0.10) {
        const rpmFactor = Math.min(1, (this.tRpm - 1950) / 5000);
        const energy = Math.min(1, (-dThr) * (0.72 + 0.55 * rpmFactor));
        this.overrunEnv = Math.min(1.0, Math.max(this.overrunEnv, energy));
        this.burbleCool = 0.08 + this.rnd01() * 0.11; // ilk patırtı ~80-190 ms egzoz gecikmesiyle
        this.burbleCluster = 3 + Math.floor(this.rnd01() * 4);
        if (this.peakBoostRecent > 0.34 && this.divCool <= 0) {
          this.divPending = Math.min(1.0, (this.peakBoostRecent / 1.22) * 0.96);
          this.divDelay = 0.050 + this.rnd01() * 0.036; // ~50-86 ms gerçek manifold basınç tersleme gecikmesi
          this.divFreq = 16.0 + this.rnd01() * 6.0;
          this.divDecay = 4.4; // tam gaz bırakma ~225 ms Goodwood sönümü
          this.divCool = 0.44;
        }
      } else if ((this.prevLoad - this.tLoad) > 0.18 && this.peakBoostRecent > 0.44 && this.tThrottle < 0.15 && this.divCool <= 0) {
        this.divPending = Math.min(1.0, (this.peakBoostRecent / 1.22) * 0.86);
        this.divDelay = 0.055 + this.rnd01() * 0.030;
        this.divFreq = 16.5 + this.rnd01() * 5.0;
        this.divDecay = 4.4;
        this.divCool = 0.44;
      }
    }

    this.prevThrottle = this.tThrottle;
    this.prevLoad = this.tLoad;
    this.prevBoost = this.tBoost;
  }

  render(L, R, len) {
    const sr = this.sr;
    const invSr = this.invSr;
    const invLen = 1 / Math.max(1, len);
    const redline = this.redline;
    const pi = 3.141592653589793;
    const pi2 = 6.283185307179586;
    const halfPi = 1.5707963267948966;

    const smoothF = 1 - Math.exp(-invSr / 0.014);
    const smoothS = 1 - Math.exp(-invSr / 0.045);
    const smoothCam = 1 - Math.exp(-invSr / 0.055);
    const smoothLim = 1 - Math.exp(-invSr / 0.0013);  // 1.3 ms keskin mekanik ateşleme kesim kenarı
    const smoothAtt = 1 - Math.exp(-invSr / 0.0018);  // 1.8 ms anti-click geçici olay yumuşak atağı
    const smoothCut = 1 - Math.exp(-invSr / 0.0022);  // 2.2 ms anti-click 8-DCT ateşleme kesintisi
    const smoothBlip = 1 - Math.exp(-invSr / 0.0045); // 4.5 ms tepkili ECU rev-match ara gazı
    const hpC = Math.exp(-pi2 * 31 * invSr);          // 31 Hz 2. dereceden temiz alt-bas koruması
    const dcC = Math.exp(-pi2 * 16 * invSr);          // 16 Hz doygunluk sonrası DC temizleyici
    const dcG = 0.5 * (1 + dcC);

    // Sabit fiziksel stok SF90 egzoz gövde & GPF & 8-DCT filtre katsayıları (devirle ötmez!)
    const chestF = 2 * Math.sin(pi * this.clampF(126) * invSr);
    const bodyF = 2 * Math.sin(pi * this.clampF(340) * invSr);
    const warmF = 2 * Math.sin(pi * this.clampF(840) * invSr);
    const vacF = 2 * Math.sin(pi * this.clampF(172) * invSr);
    const offLpC = 1 - Math.exp(-pi2 * 1550 * invSr);
    const bpF = 2 * Math.sin(pi * this.clampF(450) * invSr);
    const rushF = 2 * Math.sin(pi * this.clampF(560) * invSr);
    const limBpF = 2 * Math.sin(pi * this.clampF(265) * invSr);
    const shiftThumpF = 2 * Math.sin(pi * this.clampF(152) * invSr);
    const shiftMechF = 2 * Math.sin(pi * this.clampF(1120) * invSr);

    // Karbon emme plenumu ve üst-V mekanik bantlar
    const inF = 2 * Math.sin(pi * this.clampF(215 + 150 * Math.min(1, this.throttle + this.shiftBlipS * 0.65)) * invSr);
    const in2F = 2 * Math.sin(pi * this.clampF(660 + 290 * Math.min(1, this.rpm / redline)) * invSr);
    const gdiF = 2 * Math.sin(pi * this.clampF(2850) * invSr);
    const valvF = 2 * Math.sin(pi * this.clampF(1700 + 1150 * Math.min(1, this.rpm / redline)) * invSr);

    // Çift IHI turbo aerodinamik kompresör akışı + diverter
    const tbNorm = Math.min(1, this.turboRpm / 185000);
    const tbFreq0 = this.clampF(2100 + tbNorm * 2950);
    const tbFreq1 = this.clampF(tbFreq0 * 1.035);
    const tbpF0 = 2 * Math.sin(pi * tbFreq0 * invSr);
    const tbpF1 = 2 * Math.sin(pi * tbFreq1 * invSr);
    const tbp2F0 = 2 * Math.sin(pi * this.clampF(tbFreq0 * 0.58) * invSr);
    const tbp2F1 = 2 * Math.sin(pi * this.clampF(tbFreq1 * 0.58) * invSr);
    const boostNormB = Math.min(1.2, this.boost / 1.35);
    const divF0 = 2 * Math.sin(pi * this.clampF(1520 + boostNormB * 740) * invSr);
    const divF1 = 2 * Math.sin(pi * this.clampF(1680 + boostNormB * 790) * invSr);
    const div2F0 = 2 * Math.sin(pi * this.clampF(2850 + boostNormB * 1050) * invSr);
    const div2F1 = 2 * Math.sin(pi * this.clampF(3120 + boostNormB * 1120) * invSr);

    // Önceki blok ağırlıklarını sakla ve blok-sonu öngörülü hedef ağırlıkları hesapla (sıfır basamak / sıfır zipper!)
    if (this.weightsInit) {
      this.prevOnW.set(this.onW);
      this.prevOffW.set(this.offW);
    }
    const blockAlpha = 1 - Math.exp(-(len * invSr) / 0.014);
    const endRpm = this.rpm + (this.tRpm - this.rpm) * blockAlpha;
    const blockEffRpm = Math.max(460, Math.max(endRpm, this.flareRpm));
    const logRB = Math.log(blockEffRpm);
    this.computeWeights(this.onZones, this.onPairCorr, this.onW, logRB, blockEffRpm);
    this.computeWeights(this.offZones, this.offPairCorr, this.offW, logRB, blockEffRpm);
    if (!this.weightsInit) {
      this.prevOnW.set(this.onW);
      this.prevOffW.set(this.offW);
      this.weightsInit = true;
    }

    for (let i = 0; i < len; i++) {
      this.rpm += (this.tRpm - this.rpm) * smoothF;
      this.load += (this.tLoad - this.load) * smoothF;
      this.throttle += (this.tThrottle - this.throttle) * smoothF;
      this.boost += (this.tBoost - this.boost) * smoothS;
      this.turboRpm += (this.tTurboRpm - this.turboRpm) * smoothS;
      this.running += (this.tRunning - this.running) * smoothF;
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
      this.exhaustFacing += (this.tExhaustFacing - this.exhaustFacing) * smoothCam;
      this.topFacing += (this.tTopFacing - this.topFacing) * smoothCam;
      this.distance += (this.tDistance - this.distance) * smoothCam;
      this.closeness += (this.tCloseness - this.closeness) * smoothCam;
      this.cutaway += (this.tCutaway - this.cutaway) * smoothCam;
      this.pan += (this.tPan - this.pan) * smoothCam;

      // Yakın boost tepe sönümü (diverter tetik hafızası)
      if (this.peakBoostRecent > this.boost) {
        this.peakBoostRecent -= invSr * 1.4;
        if (this.peakBoostRecent < this.boost) this.peakBoostRecent = this.boost;
      }

      if (this.stabEnv > 0.0004) this.stabEnv *= 1 - invSr * 6.2; else this.stabEnv = 0;
      if (this.divCool > 0) this.divCool -= invSr;
      if (this.burbleCool > 0) this.burbleCool -= invSr;
      if (this.shiftGuard > 0) this.shiftGuard -= invSr;

      // Gecikmeli turbo diverter tetiklemesi
      if (this.divDelay > 0) {
        this.divDelay -= invSr;
        if (this.divDelay <= 0 && this.divPending > 0.02) {
          if (this.divEnvS < 0.005) this.divPh = 0;
          this.divEnv = Math.max(this.divEnv, this.divPending);
          this.divPending = 0;
        }
      }

      // 1) Örnek-hassasiyetli kesintisiz 1.8000 s marş -> 1350 d/d kuyruk eşleşmesi -> 915 d/d rölantiye oturuş
      let startSig = 0;
      let bedDuck = 1.0;
      if (this.startPos >= 0 && this.startData) {
        this.startElapsed += invSr;
        // Kullanıcı marş sırasında gaza basarsa hızlı ve yumuşak devret
        if (this.throttle > 0.16 || this.tRpm > 1750) {
          this.startAbort = Math.min(1, this.startAbort + invSr * 10.0);
        }
        const idx = this.startPos | 0;
        if (idx < this.startLen - 1) {
          startSig = this.startData[idx] * (1 - this.startAbort);
          this.startPos++;
        } else {
          this.startPos = -1;
        }
        // v3 sf90_start.wav (1.8000 s): 0.00-0.96 s saf marş+ilk ateşleme, 0.96-1.74 s canlı motorla eşit-güçlü çapraz geçiş
        if (this.startElapsed < 0.96) {
          bedDuck = 0.0;
          this.flareRpm = 1350; // sf90_start.wav kuyruğu (f4≈90 Hz -> ~1350 d/d) ile birebir perde eşleşmesi!
        } else if (this.startElapsed < 1.74) {
          const u = (this.startElapsed - 0.96) / 0.78;
          const ang = u * halfPi;
          bedDuck = Math.sin(ang);
          startSig *= Math.cos(ang);
          this.flareRpm = 1350 - 170 * u;
        } else {
          this.startPos = -1;
        }
        if (this.startAbort > 0.001) {
          bedDuck = Math.max(bedDuck, this.startAbort);
          if (this.startAbort >= 0.999) this.startPos = -1;
        }
      }

      // Marş sonrası doğal fast-idle -> rölantiye (~915 d/d) süzülüş
      if (this.flareRpm > 0) {
        if (this.throttle > 0.14 || this.rpm > 1450) {
          this.flareRpm += (0 - this.flareRpm) * invSr * 7.5;
        } else if (this.startPos < 0) {
          const tgtIdle = Math.max(this.idleRpm, this.rpm);
          this.flareRpm += (tgtIdle - this.flareRpm) * invSr * 1.55;
          if (Math.abs(this.flareRpm - tgtIdle) < 4) this.flareRpm = 0;
        }
      }

      const effRpm = Math.max(this.rpm, this.flareRpm);
      const alive = effRpm < 25 ? 0 : (effRpm > 220 ? 1 : effRpm / 220);
      if (alive <= 0.0004 && this.shutEnv <= 0.001 && this.startPos < 0) {
        this.dcX0 = 0; this.dcY0 = 0; this.dcX1 = 0; this.dcY1 = 0;
        L[i] = 0; R[i] = 0;
        continue;
      }

      const rpmNorm = Math.min(1.06, effRpm / redline);
      const flareLoad = this.flareRpm > 960 ? Math.min(0.16, (this.flareRpm - 920) / 2200) : 0;
      // ECU rev-match ara gazı (shiftBlipS) yük, gaz ve aktif valfi organik biçimde besler!
      const effLoad = Math.min(1, this.load + this.stabEnv * 0.22 + flareLoad + this.shiftBlipS * 0.56);
      const effThr = Math.min(1, this.throttle + this.stabEnv * 0.26 + this.shiftBlipS * 0.66);
      const boostNorm = Math.min(1.2, this.boost / 1.35);
      const idleAmt = Math.max(0, Math.min(1, 1 - (effRpm - 840) / 1100));

      // Aktif egzoz baypas valfi dinamiği (yarı gaz vs tam gaz + downshift rev-match valf açılması)
      const valveRaw = Math.max(0, Math.min(1,
        (effThr - 0.20) * 1.50
        + Math.max(0, rpmNorm - 0.34) * 1.15 * (0.22 + 0.78 * effThr)
        + this.shiftBlipS * 0.55
      ));
      const valveRate = valveRaw > this.valveState ? 20.0 : 4.4;
      this.valveState += (valveRaw - this.valveState) * Math.min(1, invSr * valveRate);
      const valveOpen = this.valveState;

      // Mekanik ECU devir kesici (vites geçişi sırasında devre dışı)
      if ((this.limiter > 0.5 || (this.rpm > redline - 22 && this.throttle > 0.45 && this.shiftDir === 0)) && this.running > 0.5) {
        this.limHold = 0.13;
      } else if (this.limHold > 0) {
        this.limHold -= invSr;
      }
      const limActive = this.limHold > 0 && this.throttle > 0.25 && this.running > 0.5 && this.shiftDir === 0;

      // Organik yavaş devir nefeslenmesi (rölantide çok hafif ±%0.9, yüksek devirde ±%0.12)
      if (--this.jitHold <= 0) {
        this.jitHold = Math.floor(sr * (0.14 + this.rnd01() * 0.18));
        this.jitTarget = this.rnd();
      }
      this.jit += (this.jitTarget - this.jit) * invSr * 5.5;
      const jitAmp = 0.0012 + 0.0080 * idleAmt;
      const limPitchTarget = (limActive && this.limState === 1) ? -0.020 : 0;
      this.limPitch += (limPitchTarget - this.limPitch) * invSr * 44;
      const instRpm = effRpm * (1 + this.jit * jitAmp + this.limPitch);

      // Ana ateşleme çevrim integratörü (f4 = instRpm / 15)
      const dCyc = (instRpm * 0.06666666666666667) * invSr;
      this.fireCycles += dCyc;
      if (this.fireCycles >= 1.0) {
        this.fireCycles -= 1.0;
        this.cycInt += 1;

        // Ateşlemeye kilitli keskin mekanik ECU kesici sekansörü (~12.5-15 Hz "BRAP-PAP-PAP-PAP")
        if (limActive) {
          if (--this.limCycLeft <= 0) {
            const prevState = this.limState;
            this.limState = prevState ? 0 : 1;
            this.limCycLeft = this.limState
              ? (17 + Math.floor(this.rnd01() * 8))
              : (15 + Math.floor(this.rnd01() * 7));
            if (prevState === 1 && this.limState === 0) {
              if (this.limBarkEnvS < 0.005) this.limBarkPh = 0;
              this.limBarkEnv = Math.max(this.limBarkEnv, 0.82 + this.rnd01() * 0.18);
            }
          }
        } else {
          this.limState = 0;
          this.limCycLeft = 0;
        }
      }

      const limGainTarget = (limActive && this.limState === 1) ? 0.10 : 1.0;
      this.limEnv += (limGainTarget - this.limEnv) * smoothLim;

      // Çok yavaş döngü gezintisi (~3.2 s dönem, bölge öz-koheransına göre analitik telafili -> sıfır seviye dalgalanması!)
      this.wanderPh += this.wanderRate * invSr;
      if (this.wanderPh >= 1.0) {
        this.wanderPh -= 1.0;
        this.wanderBReady = false;
        this.wanderRate = 0.26 + this.rnd01() * 0.12;
        this.pickWanderOffsets(0);
      } else if (!this.wanderBReady && this.wanderPh >= 0.5) {
        this.wanderBReady = true;
        this.pickWanderOffsets(1);
      }
      const uW = this.wanderPh < 0.5 ? (this.wanderPh * 2.0) : (2.0 - this.wanderPh * 2.0);
      const wA0 = Math.sin(uW * halfPi);
      const wB0 = Math.cos(uW * halfPi);
      const wAB2 = 2 * wA0 * wB0;
      const frac = this.fireCycles;
      const gc = this.cycInt;
      const wt = (i + 1) * invLen;

      // Bağımsız sol/sağ pembe gürültü
      const wn0 = this.rnd(), wn1 = this.rnd();
      this.pk0a = 0.997 * this.pk0a + wn0 * 0.029;
      this.pk0b = 0.985 * this.pk0b + wn0 * 0.032;
      this.pk0c = 0.950 * this.pk0c + wn0 * 0.048;
      const pink0 = (this.pk0a + this.pk0b + this.pk0c + wn0 * 0.18) * 1.45;
      this.pk1a = 0.997 * this.pk1a + wn1 * 0.029;
      this.pk1b = 0.985 * this.pk1b + wn1 * 0.032;
      this.pk1c = 0.950 * this.pk1c + wn1 * 0.048;
      const pink1 = (this.pk1a + this.pk1b + this.pk1c + wn1 * 0.18) * 1.45;

      // 2) Örnek-bazlı ağırlık rampalı, 4-zamanlı faz-kilitli çift banka örneklemesi (%100 mono uyumlu!)
      let onL = 0, onR = 0, offL = 0, offR = 0;
      if (this.hasReal) {
        for (let zi = 0; zi < this.nOn; zi++) {
          const w0z = this.prevOnW[zi];
          const w = w0z + (this.onW[zi] - w0z) * wt;
          if (w < 0.001) continue;
          const z = this.onZones[zi];
          const wNorm = 1 / Math.sqrt(1 + z.selfCorr * wAB2);
          const wA = wA0 * wNorm;
          const wB = wB0 * wNorm;
          const cA = gc + this.onOffA[zi];
          const cB = gc + this.onOffB[zi];
          const stO = z.stereoOff;
          const lS = wA * this.readCubic(z, cA, frac) + wB * this.readCubic(z, cB, frac);
          const rS = wA * this.readCubic(z, cA + stO, frac) + wB * this.readCubic(z, cB + stO, frac);
          onL += lS * w;
          onR += rS * w;
        }
        for (let zi = 0; zi < this.nOff; zi++) {
          const w0z = this.prevOffW[zi];
          const w = w0z + (this.offW[zi] - w0z) * wt;
          if (w < 0.001) continue;
          const z = this.offZones[zi];
          const wNorm = 1 / Math.sqrt(1 + z.selfCorr * wAB2);
          const wA = wA0 * wNorm;
          const wB = wB0 * wNorm;
          const cA = gc + this.offOffA[zi];
          const cB = gc + this.offOffB[zi];
          const stO = z.stereoOff;
          const lS = wA * this.readCubic(z, cA, frac) + wB * this.readCubic(z, cB, frac);
          const rS = wA * this.readCubic(z, cA + stO, frac) + wB * this.readCubic(z, cB + stO, frac);
          offL += lS * w;
          offR += rS * w;
        }
      } else {
        const ph = pi2 * frac;
        const base = Math.sin(ph) * 0.45 + Math.sin(ph * 2) * 0.28 + Math.sin(ph * 3) * 0.14;
        onL = base + pink0 * 0.06; onR = base + pink1 * 0.06;
        offL = Math.sin(ph) * 0.32 + Math.sin(ph * 2) * 0.12; offR = offL;
      }

      // v3 off_6300 gerçek olarak mevcut -> 6150 d/d üstünde kapalı-valf bankasını faz-kilitli on_7350 tabanına pürüzsüz bağla
      if (effRpm > 6150) {
        const uHiOff = Math.min(1, (effRpm - 6150) / 1450);
        const sHi = uHiOff * uHiOff * (3 - 2 * uHiOff) * 0.78;
        offL += (onL - offL) * sHi;
        offR += (onR - offR) * sHi;
      }

      // 3) Vakumlu motor freni tınısı + egzoz gazı akış dokusu (rev-match ara gazı sırasında vakum yumuşakça çekilir)
      const blipSuppress = 1 - Math.min(1, this.shiftBlipS * 1.8);
      const coastT = (this.running > 0.5 && this.throttle < 0.09 && effRpm > 1650)
        ? Math.min(1, (effRpm - 1650) / 3400) * blipSuppress : 0;
      this.coastEnv += (coastT - this.coastEnv) * invSr * 5.8;
      this.offLp0 += (offL - this.offLp0) * offLpC;
      this.offLp1 += (offR - this.offLp1) * offLpC;
      this.vacL0 += vacF * this.vacB0;
      this.vacB0 += vacF * (this.offLp0 - this.vacL0 - 0.70 * this.vacB0);
      this.vacL1 += vacF * this.vacB1;
      this.vacB1 += vacF * (this.offLp1 - this.vacL1 - 0.70 * this.vacB1);
      this.rushL0 += rushF * this.rushB0;
      this.rushB0 += rushF * (pink0 - this.rushL0 - 0.55 * this.rushB0);
      this.rushL1 += rushF * this.rushB1;
      this.rushB1 += rushF * (pink1 - this.rushL1 - 0.55 * this.rushB1);
      const fireMod = 0.55 + 0.45 * Math.sin(pi2 * frac);
      const rushGain = this.coastEnv * (0.025 + 0.055 * rpmNorm) * fireMod;
      const vacBoost = 0.16 + 0.36 * this.coastEnv;
      const offColL = this.offLp0 * (0.88 - 0.14 * this.coastEnv) + this.vacB0 * vacBoost + this.rushB0 * rushGain;
      const offColR = this.offLp1 * (0.88 - 0.14 * this.coastEnv) + this.vacB1 * vacBoost + this.rushB1 * rushGain;

      // Yük + aktif valf bazlı banka geçişi (rölantide ikisi de aynı gerçek stok SF90 idle!)
      const bankU = Math.max(0, Math.min(1, 0.54 * effLoad + 0.46 * valveOpen));
      const bankMix = bankU * bankU * (3 - 2 * bankU);
      let coreL = offColL + (onL - offColL) * bankMix;
      let coreR = offColR + (onR - offColR) * bankMix;

      // Yüksek devirde mono/telefon toplamında tarak filtresini önleyen M/S faz kilidi
      const coreMid = 0.5 * (coreL + coreR);
      const coreSide = 0.5 * (coreL - coreR) * (0.76 - 0.52 * rpmNorm);
      coreL = coreMid + coreSide;
      coreR = coreMid - coreSide;

      // 4) Stok SF90 egzoz basınç doygunluğu + sabit fiziksel gövde koruması (v3 on_7350 -> 6900+ hafif destek)
      const hiStretch = effRpm > 6900 ? Math.min(1, (effRpm - 6900) / 1100) : 0;
      const drive = 0.90 + 0.42 * effLoad + 0.22 * valveOpen + 0.12 * hiStretch * effLoad;
      const asym = 0.08 * effLoad * (0.4 + 0.6 * valveOpen);
      const satL = this.fastTanh((coreL + asym * (coreL * coreL - 0.03)) * drive);
      const satR = this.fastTanh((coreR + asym * (coreR * coreR - 0.03)) * drive);

      // Sabit düşük-Q fiziksel gövde destekleri
      this.chestL0 += chestF * this.chestB0; this.chestB0 += chestF * (satL - this.chestL0 - 1.08 * this.chestB0);
      this.chestL1 += chestF * this.chestB1; this.chestB1 += chestF * (satR - this.chestL1 - 1.08 * this.chestB1);
      this.bodyL0 += bodyF * this.bodyB0; this.bodyB0 += bodyF * (satL - this.bodyL0 - 1.02 * this.bodyB0);
      this.bodyL1 += bodyF * this.bodyB1; this.bodyB1 += bodyF * (satR - this.bodyL1 - 1.02 * this.bodyB1);
      this.warmL0 += warmF * this.warmB0; this.warmB0 += warmF * (satL - this.warmL0 - 0.95 * this.warmB0);
      this.warmL1 += warmF * this.warmB1; this.warmB1 += warmF * (satR - this.warmL1 - 0.95 * this.warmB1);

      const gChest = 0.13 + 0.08 * idleAmt + 0.10 * hiStretch + 0.05 * effLoad;
      const gBody = 0.07 + 0.08 * effLoad + 0.08 * hiStretch;
      const gWarm = 0.06 + 0.14 * valveOpen * (0.35 + 0.65 * effLoad);

      // Kesici yeniden tutuşma mekanik tokadı (düşük-orta basınç darbesi, beyaz gürültüsüz!)
      let limBark = 0;
      if (this.limBarkEnv > 0.001 || this.limBarkEnvS > 0.001) {
        this.limBarkEnvS += (this.limBarkEnv - this.limBarkEnvS) * smoothAtt;
        this.limBarkPh += pi2 * 145 * invSr;
        this.limBpL += limBpF * this.limBpB;
        this.limBpB += limBpF * (pink0 * 0.42 + Math.sin(this.limBarkPh) * 0.58 - this.limBpL - 0.58 * this.limBpB);
        limBark = this.limBpB * this.limBarkEnvS * 0.48;
        this.limBarkEnv *= 1 - invSr * 68;
      } else {
        this.limBarkEnv = 0;
        this.limBarkEnvS = 0;
        this.limBpL = 0;
        this.limBpB = 0;
      }

      // 8-DCT gerçek vites tekilleri (kübik interpolasyon, 3 yuva, sıfır tıklama) + sıcak GPF upshift tokadı
      let shiftSampleSig = 0;
      for (let s = 0; s < 3; s++) {
        const p = this.svPos[s];
        if (p < 0) continue;
        const nS = this.svLen[s];
        if (p >= nS - 1) {
          this.svPos[s] = -1;
          continue;
        }
        // Emniyetli 2 ms yumuşak giriş rampası + kübik örnek okuma
        const att = p < 88 ? (p * 0.011363636363636364) : 1.0;
        shiftSampleSig += this.readOneshotCubic(this.svData[s], nS, p) * this.svGain[s] * att;
        this.svPos[s] = p + this.svRate[s];
      }

      let shiftThump = 0;
      if (this.shiftThumpEnv > 0.001 || this.shiftThumpEnvS > 0.001) {
        this.shiftThumpEnvS += (this.shiftThumpEnv - this.shiftThumpEnvS) * smoothAtt;
        this.shiftThumpFreq *= 1 - invSr * 3.8;
        this.shiftThumpPh += pi2 * Math.max(82, this.shiftThumpFreq) * invSr;
        const thSrc = Math.sin(this.shiftThumpPh) * 0.64 + pink0 * 0.36;
        this.shiftThumpL += shiftThumpF * this.shiftThumpB;
        this.shiftThumpB += shiftThumpF * (thSrc - this.shiftThumpL - 0.72 * this.shiftThumpB);
        shiftThump = this.shiftThumpB * this.shiftThumpEnvS * 0.34;
        this.shiftThumpEnv *= 1 - invSr * this.shiftThumpDecay;
      } else {
        this.shiftThumpEnv = 0;
        this.shiftThumpEnvS = 0;
        this.shiftThumpL = 0;
        this.shiftThumpB = 0;
      }

      // 5) 3B Kamera Perspektifi (exhaustFacing + topFacing + distance + cutaway)
      const distNorm = Math.max(0, Math.min(1, (this.distance - 4.0) / 30.0));
      const distAtten = 1.0 / (1.0 + distNorm * 1.90);
      const exhDir = 0.34 + 0.66 * this.exhaustFacing - 0.28 * this.topFacing;
      const exhGainView = Math.max(0.24, Math.min(1.08, exhDir));
      const topPresence = 0.18 + 0.82 * this.topFacing;
      const frontPresence = 0.18 + 0.82 * (1 - this.exhaustFacing);
      const bayPresence = Math.min(1.55, (0.32 + 0.68 * this.closeness) * (0.24 + 0.85 * this.topFacing + 0.52 * (1 - this.exhaustFacing) + 0.65 * this.cutaway));

      // Gerçekçi devir-yük ses seviyesi eğrisi (rölantiden 8000 d/d'ye gerçek tırmanış/kreşendo!)
      const rpmGain = 0.66 + 0.48 * Math.pow(rpmNorm, 0.85);
      const loadGain = 0.78 + 0.34 * effLoad + 0.14 * valveOpen;
      const runScale = this.running > 0.5 ? 1.0 : 0.35;

      // Pürüzsüz 8-DCT ateşleme kesintisi: asla 0'a sert kesme yok (min 0.45 + sıkıştırma hava akışı + gerçek tekil + GPF tokat!)
      const cutMul = 1.0 - 0.55 * this.shiftCutS;
      let exhL = (satL * 0.92 + this.chestB0 * gChest + this.bodyB0 * gBody + this.warmB0 * gWarm) * this.limEnv * cutMul + limBark;
      let exhR = (satR * 0.92 + this.chestB1 * gChest + this.bodyB1 * gBody + this.warmB1 * gWarm) * this.limEnv * cutMul + limBark;

      if (this.shiftCutS > 0.0005) {
        const cutAir = (Math.sin(pi2 * frac) * 0.042 + pink0 * 0.022) * this.shiftCutS;
        exhL += cutAir;
        exhR += cutAir;
      }

      // Kesici sırasında yanmasız sıkıştırma/pompalama hava izi (limEnv ile yumuşak harmanlı)
      if (limActive || this.limEnv < 0.995) {
        const cutAmt = Math.max(0, Math.min(1, (1.0 - this.limEnv) / 0.90));
        if (cutAmt > 0.0005) {
          const pump = (Math.sin(pi2 * frac) * 0.055 + pink0 * 0.022) * cutAmt;
          exhL += pump;
          exhR += pump;
        }
      }

      // Aktif egzoz baypas valfi + v3 stok GPF + kamera açı/mesafe hava emilimi (2 kutuplu LPF)
      const baseLp = 3600 + 10400 * Math.pow(valveOpen, 0.80) - 1350 * this.coastEnv;
      const angleLp = 0.44 + 0.56 * this.exhaustFacing - 0.22 * this.topFacing;
      const airLp = 1.0 - 0.52 * distNorm;
      const lpHz = Math.min(sr * 0.42, Math.max(850, baseLp * Math.max(0.36, angleLp) * airLp));
      const lpC = 1 - Math.exp(-pi2 * lpHz * invSr);

      // Marş ve 8-DCT vites egzoz katmanları da aynı egzoz + perspektif yolundan geçer!
      const shiftExh = (shiftSampleSig * 0.68 + shiftThump) * bedDuck * alive;
      const rawExhL = exhL * rpmGain * loadGain * runScale * bedDuck * alive + shiftExh + startSig * 1.12;
      const rawExhR = exhR * rpmGain * loadGain * runScale * bedDuck * alive + shiftExh + startSig * 1.12;

      this.vLp0a += (rawExhL - this.vLp0a) * lpC; this.vLp0b += (this.vLp0a - this.vLp0b) * lpC;
      this.vLp1a += (rawExhR - this.vLp1a) * lpC; this.vLp1b += (this.vLp1a - this.vLp1b) * lpC;

      const outExhL = this.vLp0b * exhGainView;
      const outExhR = this.vLp1b * exhGainView;

      // 6) Doğal, tekrarsız stok SF90 gaz kesme egzoz patırtıları (GPF yumuşaklığında!)
      if (this.overrunEnv > 0.01) {
        this.overrunEnv *= 1 - invSr * 0.62;
        if (this.throttle < 0.09 && effRpm > 1950 && this.running > 0.5 && this.shiftDir === 0 && this.burbleCool <= 0) {
          const prob = 0.012 * this.overrunEnv * (0.45 + 0.70 * rpmNorm);
          if (this.rnd01() < prob) {
            const amp = (0.34 + this.rnd01() * 0.48) * this.overrunEnv * (0.55 + 0.45 * rpmNorm);
            this.triggerBurble(this.rnd() > 0 ? 1 : 0, amp, rpmNorm);
            if (this.burbleCluster > 0 && this.rnd01() < 0.52) {
              this.burbleCluster--;
              this.burbleCool = 0.055 + this.rnd01() * 0.060;
            } else {
              this.burbleCool = 0.11 + this.rnd01() * 0.16;
            }
          }
        }
      } else {
        this.overrunEnv = 0;
      }

      let burbL = 0, burbR = 0;
      if (this.burbEnv[0] > 0.001 || this.burbEnvS[0] > 0.001 || this.burbPuffEnv[0] > 0.001 || this.burbPuffEnvS[0] > 0.001) {
        this.burbEnvS[0] += (this.burbEnv[0] - this.burbEnvS[0]) * smoothAtt;
        this.burbPuffEnvS[0] += (this.burbPuffEnv[0] - this.burbPuffEnvS[0]) * smoothAtt;
        this.burbFreq[0] *= 1 - invSr * 2.4;
        this.burbPh[0] += pi2 * Math.max(68, this.burbFreq[0]) * invSr;
        const th0 = Math.sin(this.burbPh[0]) * this.burbEnvS[0];
        this.bpL0 += bpF * this.bpB0;
        this.bpB0 += bpF * (pink0 - this.bpL0 - 0.60 * this.bpB0);
        const s0 = (th0 * 0.34 + this.bpB0 * this.burbPuffEnvS[0] * 0.28) * exhGainView;
        burbL += s0 * 0.74; burbR += s0 * 0.26;
        this.burbEnv[0] *= 1 - invSr * this.burbDecay[0];
        this.burbPuffEnv[0] *= 1 - invSr * this.burbPuffDecay[0];
      } else {
        this.burbEnv[0] = 0; this.burbEnvS[0] = 0;
        this.burbPuffEnv[0] = 0; this.burbPuffEnvS[0] = 0;
        this.bpL0 = 0; this.bpB0 = 0;
      }
      if (this.burbEnv[1] > 0.001 || this.burbEnvS[1] > 0.001 || this.burbPuffEnv[1] > 0.001 || this.burbPuffEnvS[1] > 0.001) {
        this.burbEnvS[1] += (this.burbEnv[1] - this.burbEnvS[1]) * smoothAtt;
        this.burbPuffEnvS[1] += (this.burbPuffEnv[1] - this.burbPuffEnvS[1]) * smoothAtt;
        this.burbFreq[1] *= 1 - invSr * 2.4;
        this.burbPh[1] += pi2 * Math.max(68, this.burbFreq[1]) * invSr;
        const th1 = Math.sin(this.burbPh[1]) * this.burbEnvS[1];
        this.bpL1 += bpF * this.bpB1;
        this.bpB1 += bpF * (pink1 - this.bpL1 - 0.60 * this.bpB1);
        const s1 = (th1 * 0.34 + this.bpB1 * this.burbPuffEnvS[1] * 0.28) * exhGainView;
        burbR += s1 * 0.74; burbL += s1 * 0.26;
        this.burbEnv[1] *= 1 - invSr * this.burbDecay[1];
        this.burbPuffEnv[1] *= 1 - invSr * this.burbPuffDecay[1];
      } else {
        this.burbEnv[1] = 0; this.burbEnvS[1] = 0;
        this.burbPuffEnv[1] = 0; this.burbPuffEnvS[1] = 0;
        this.bpL1 = 0; this.bpB1 = 0;
      }

      // 7) Karbon Emme Plenumu (gaz tepkisi, downshift rev-match yutkunması, üst & ön kamera görünümü)
      const fireP = Math.sin(pi2 * frac) * 0.55 + Math.sin(pi2 * frac * 2) * 0.25;
      const inSrc0 = fireP * 0.52 + pink0 * 0.48;
      const inSrc1 = fireP * 0.52 + pink1 * 0.48;
      this.inL0 += inF * this.inB0; this.inB0 += inF * (inSrc0 - this.inL0 - 0.60 * this.inB0);
      this.inL1 += inF * this.inB1; this.inB1 += inF * (inSrc1 - this.inL1 - 0.60 * this.inB1);
      this.in2L0 += in2F * this.in2B0; this.in2B0 += in2F * (inSrc0 - this.in2L0 - 0.70 * this.in2B0);
      this.in2L1 += in2F * this.in2B1; this.in2B1 += in2F * (inSrc1 - this.in2L1 - 0.70 * this.in2B1);
      const inView = 0.22 + 0.68 * frontPresence + 0.78 * topPresence + 0.45 * this.cutaway;
      const inGain = (0.056 * effThr + 0.125 * this.stabEnv + 0.135 * this.shiftBlipS) * (0.40 + 0.60 * rpmNorm) * inView * this.running * bedDuck * this.limEnv;
      const inL = (this.inB0 * 0.70 + this.in2B0 * 0.35) * inGain;
      const inR = (this.inB1 * 0.70 + this.in2B1 * 0.35) * inGain;

      // 8) Üst-V Çift IHI Turbo: aerodinamik basınçlı hava akışı + gerçekçi diverter boşalması
      const bPow = Math.pow(Math.max(0, boostNorm), 1.55);
      const turboView = 0.26 + 0.98 * topPresence + 0.38 * frontPresence + 0.50 * this.cutaway;
      const tbA = Math.min(0.135, 0.058 * bPow * alive * turboView);
      this.tbpL0 += tbpF0 * this.tbpB0; this.tbpB0 += tbpF0 * (pink0 - this.tbpL0 - 0.25 * this.tbpB0);
      this.tbpL1 += tbpF1 * this.tbpB1; this.tbpB1 += tbpF1 * (pink1 - this.tbpL1 - 0.25 * this.tbpB1);
      this.tbp2L0 += tbp2F0 * this.tbp2B0; this.tbp2B0 += tbp2F0 * (pink0 - this.tbp2L0 - 0.36 * this.tbp2B0);
      this.tbp2L1 += tbp2F1 * this.tbp2B1; this.tbp2B1 += tbp2F1 * (pink1 - this.tbp2L1 - 0.36 * this.tbp2B1);
      this.impPh0 += pi2 * tbFreq0 * (1 + 0.006 * pink0) * invSr; if (this.impPh0 > pi2) this.impPh0 -= pi2;
      this.impPh1 += pi2 * tbFreq1 * (1 + 0.006 * pink1) * invSr; if (this.impPh1 > pi2) this.impPh1 -= pi2;
      const tbHint = 0.0038 * bPow * alive * turboView;
      const turboL = (this.tbpB0 * 0.72 + this.tbp2B0 * 0.45) * tbA + Math.sin(this.impPh0) * tbHint;
      const turboR = (this.tbpB1 * 0.72 + this.tbp2B1 * 0.45) * tbA + Math.sin(this.impPh1) * tbHint;

      let divL = 0, divR = 0;
      if (this.divEnv > 0.001 || this.divEnvS > 0.001) {
        this.divEnvS += (this.divEnv - this.divEnvS) * smoothAtt;
        this.divL0 += divF0 * this.divB0; this.divB0 += divF0 * (pink0 - this.divL0 - 0.38 * this.divB0);
        this.divL1 += divF1 * this.divB1; this.divB1 += divF1 * (pink1 - this.divL1 - 0.38 * this.divB1);
        this.div2L0 += div2F0 * this.div2B0; this.div2B0 += div2F0 * (pink0 - this.div2L0 - 0.42 * this.div2B0);
        this.div2L1 += div2F1 * this.div2B1; this.div2B1 += div2F1 * (pink1 - this.div2L1 - 0.42 * this.div2B1);
        this.divPh += pi2 * this.divFreq * invSr;
        const sf = 0.5 + 0.5 * Math.sin(this.divPh);
        const flutter = 0.36 + 0.64 * sf * Math.sqrt(sf);
        const dg = this.divEnvS * flutter * 0.32 * (0.62 + 0.72 * topPresence + 0.28 * frontPresence);
        divL = (this.divB0 * 0.64 + this.div2B0 * 0.48) * dg;
        divR = (this.divB1 * 0.64 + this.div2B1 * 0.48) * dg;
        this.divEnv *= 1 - invSr * this.divDecay;
      } else {
        this.divEnv = 0;
        this.divEnvS = 0;
        this.divL0 = 0; this.divB0 = 0; this.divL1 = 0; this.divB1 = 0;
        this.div2L0 = 0; this.div2B0 = 0; this.div2L1 = 0; this.div2B1 = 0;
      }

      // 9) 350-bar Bosch GDI Enjektör + Supap/Zincir + 8-DCT Mekanik Kavrama Tıklaması
      const dTheta = instRpm * 6 * invSr;
      let theta = this.theta + dTheta;
      if (theta >= 720) theta -= 720;
      this.theta = theta;
      let gdiImp = 0;
      if (effRpm < 3800 && this.running > 0.15) {
        for (let c = 0; c < this.nCyl; c++) {
          const fire = c < this.cyls.length ? this.cyls[c].fire : c * 90;
          let psi = theta - fire;
          if (psi < 0) psi += 720;
          this.sinceFire[c] += dTheta;
          if (this.prevPsi[c] > 600 && psi < 120 && this.sinceFire[c] > 360) {
            this.sinceFire[c] = 0;
            this.gdiEnv[c] = (0.55 + 0.45 * effLoad) * this.cylGain[c];
          }
          this.prevPsi[c] = psi;
          if (this.gdiEnv[c] > 0.005) {
            gdiImp += this.gdiEnv[c] * (0.65 + 0.35 * wn0);
            this.gdiEnv[c] *= 1 - invSr * 3200;
          }
        }
      }
      this.gdiBpL += gdiF * this.gdiBpB;
      this.gdiBpB += gdiF * (gdiImp - this.gdiBpL - 0.55 * this.gdiBpB);
      const gdiFade = Math.max(0, 1 - (effRpm - 900) / 2800);
      this.chainLp += (pink0 - this.chainLp) * 0.16;
      this.valvL += valvF * this.valvB;
      this.valvB += valvF * ((this.chainLp * (0.55 + 0.45 * Math.abs(fireP))) - this.valvL - 0.65 * this.valvB);
      const mechSig = (this.gdiBpB * 0.062 * gdiFade + this.valvB * (0.024 + 0.032 * rpmNorm)) * bayPresence * this.running * bedDuck;

      // Mekanik 8-DCT çift-kavrama/dişli oturma tıklaması (~14 ms, yakın/kesit/üst kamerada daha belirgin)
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

      // YASA MGU-K ultra-ince eksenel akılı elektrik torku (özellikle kesit/üst görünümde)
      const mguFreq = 220 + effRpm * 0.21;
      this.mguPh += pi2 * mguFreq * invSr; if (this.mguPh > pi2) this.mguPh -= pi2;
      const mguSig = Math.sin(this.mguPh) * 0.0042 * this.running * (0.20 + 0.80 * effLoad) * Math.min(1, effRpm / 1600) * (0.25 + 0.75 * this.cutaway + 0.45 * this.topFacing);

      // Motor durdurma kompresyon vuruntusu
      let shutSig = 0;
      if (this.shutEnv > 0.001) {
        this.shutLp += (pink0 - this.shutLp) * 0.05;
        this.shutPh += pi2 * Math.max(7.0, effRpm * 0.064) * invSr;
        const chug = Math.max(0, Math.sin(this.shutPh));
        shutSig = (chug * chug * 0.12 + this.shutLp * 0.05) * this.shutEnv;
        this.shutEnv *= 1 - invSr * 2.2;
      } else {
        this.shutEnv = 0;
        this.shutLp = 0;
      }

      // 10) Mesafeye bağlı stereo genişlik + pan + 31 Hz alt-bas HPF
      const common = mechSig + shiftMech + mguSig + shutSig;
      let rawL = outExhL + burbL + inL + turboL + divL + common;
      let rawR = outExhR + burbR + inR + turboR + divR + common;

      const width = 1.0 - 0.75 * distNorm;
      const midS = 0.5 * (rawL + rawR);
      const sideS = 0.5 * (rawL - rawR) * width;
      const panL = Math.min(1.18, Math.max(0.66, 1 - this.pan * 1.20)) * distAtten;
      const panR = Math.min(1.18, Math.max(0.66, 1 + this.pan * 1.20)) * distAtten;
      const mixL = (midS + sideS) * panL;
      const mixR = (midS - sideS) * panR;

      // 2-kutuplu 31 Hz HPF (telefon/laptop hoparlöründe çamuru önler) + doygunluk + 16 Hz DC temizleyici
      const h1L = mixL - this.hpX0 + hpC * this.hpY0; this.hpX0 = mixL; this.hpY0 = h1L;
      const h2L = h1L - this.hp2X0 + hpC * this.hp2Y0; this.hp2X0 = h1L; this.hp2Y0 = h2L;
      const h1R = mixR - this.hpX1 + hpC * this.hpY1; this.hpX1 = mixR; this.hpY1 = h1R;
      const h2R = h1R - this.hp2X1 + hpC * this.hp2Y1; this.hp2X1 = h1R; this.hp2Y1 = h2R;

      const satOutL = this.fastTanh(h2L * 1.18) * 0.91;
      const satOutR = this.fastTanh(h2R * 1.18) * 0.91;
      const dcL = dcG * (satOutL - this.dcX0) + dcC * this.dcY0; this.dcX0 = satOutL; this.dcY0 = dcL;
      const dcR = dcG * (satOutR - this.dcX1) + dcC * this.dcY1; this.dcX1 = satOutR; this.dcY1 = dcR;
      L[i] = dcL;
      R[i] = dcR;
    }
  }
}
