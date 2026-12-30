// SF90 motor sesi çekirdeği (v5): ateşleme eşzamanlı tane sentezi. AudioWorklet içinde çalışır; dışa bağımlılığı yoktur (sınıf metni worklet'e kopyalanır).
//
// Her ateşleme, bankadaki GERÇEK bir ateşlemenin kesitini (iki ateşleme aralığı uzunluğunda, Hann pencereli) kendi krank anında çalar:
//  - Kesit yeniden örneklenmez, yalnız aralığı değişir. Bu yüzden perde devirle yükselirken egzozun gövde rengi (Hz'de sabit) yerinde kalır.
//  - Her ateşlemede aynı silindirin BAŞKA bir çevrimi seçilir: döngü yok, tekrar yok, iki kopyanın üst üste binip süpürmesi yok.
//  - Bütün bölgelerin harmonik fazı bankada ortaktır; komşu bölgeler ateşleme ateşleme karışır, geçişte girişim olmaz.
//  - Tek tek ateşlemeler elimizde olduğu için devir kesici gerçekten ateşleme atlar, rölanti gerçekten tekler, marş gerçekten ilk yanmayla başlar.
// Üstüne emme, turbo, boşaltma valfi, mekanik ve egzoz patlaması katmanları biner.
export class SF90Motor {
  constructor(sr, o) {
    o = o || {};
    this.sr = sr; this.redline = o.redline || 8000; this.idle = o.idle || 900;
    this.veri = o.veri || new Float32Array(8);
    // bölge: f4 (Hz), bas (örnek), spf (ateşleme başına örnek), n (ateşleme sayısı)
    this.bol = (o.bolgeler || []).map(b => ({ rpm: b.rpm, lr: Math.log(b.rpm), bas: b.bas * sr, spf: sr / b.f4, cev: Math.floor((b.ates - 2) / 8), son: -1, son2: -1 })).filter(b => b.cev > 0);
    this.banka = (o.banka || [0, 1, 0, 1, 1, 0, 1, 0]);                          // ateşleme sırasındaki silindirlerin bankası
    this.tohum = 0x5f90fa1e; this.t = 0; this.B = 64;

    // hedefler (ana iş parçacığından) ve yumuşatılmış hâlleri
    this.h = { rpm: 0, load: 0, throttle: 0, boost: 0, turboRpm: 0, running: 0, limiter: 0, mars: 0, arka: 0.5, yakin: 0.55, kesit: 0, pan: 0, yer: 0 };
    this.rpmHam = 0; this.rpmEgim = 0; this.sonMsg = -1; this.aralik = sr / 60; this.ilk = true;
    this.rpm = 0; this.rpmAlt = 0; this.yuk = 0; this.gaz = 0; this.boost = 0; this.turbo = 0; this.canli = 0; this.arka = 0.5; this.yakin = 0.55; this.kesit = 0; this.pan = 0;
    this.yer = new Float32Array([1, 0, 0]);

    // krank / yanma
    this.faz = 0; this.sil = 0;
    this.silK = new Float32Array(8);                                              // silindirlerin yavaş gezen farkı
    this.gez1 = 0; this.gez2 = 0; this.gezH = 0; this.nefes = 0; this.nefesH = 0; this.gezSay = 0;
    this.stab = 0; this.kesT = 0; this.kes = 0; this.limDev = 0; this.asiri = 0; this.patSus = 0; this.sonGaz = 0; this.sonYuk = 0; this.toparla = 1; this.ilkGur = 0;
    this.kume = 0; this.valf = 0; this.valfFaz = 0; this.valfHiz = 22;

    // tane havuzu
    const N = this.N = 64;
    this.vBek = new Int32Array(N); this.vPoz = new Int32Array(N); this.vKal = new Int32Array(N); this.vW = new Float64Array(N); this.vDW = new Float64Array(N);
    this.vC = new Float32Array(N * 4); this.vL = new Float32Array(N); this.vR = new Float32Array(N); this.vAc = new Uint8Array(N); this.vUst = 0;
    this.pen = new Float32Array(2050); for (let i = 0; i < 2050; i++) this.pen[i] = 0.5 - 0.5 * Math.cos(Math.PI * Math.min(i, 2048) / 1024);
    this.gecik = Math.ceil(sr / 60 * 1.02);                                       // en uzun yarım pencere (900 d/d)

    this.xL = new Float32Array(this.B); this.xR = new Float32Array(this.B); this.pL = new Float32Array(this.B); this.pR = new Float32Array(this.B); this.mk = new Float32Array(this.B);
    this.z = new Float64Array(64);                                                // süzgeç durumları
    // yayıcı: egzoz borusu ve susturucu içi yansımalar darbeyi zamana yayar (tümgeçiren, tınıyı değiştirmez)
    this.yD = [0.00083, 0.00171, 0.00293].map(t => Math.round(t * sr)); this.yG = [0.46, 0.42, 0.36]; this.yBL = this.yD.map(d => new Float32Array(d)); this.yBR = this.yD.map(d => new Float32Array(d)); this.yI = [0, 0, 0];
    // patlamalar: 8'lik havuz
    this.pA = new Float32Array(8); this.pE = new Float32Array(8); this.pD = new Float32Array(8); this.pY = new Uint8Array(8); this.pB = new Int32Array(8); this.pU = 0;
    this.k0 = { sev: 0, lp: 0.5, dir: 0, sur: 1, emme: 0, tur: 0, dud: 0, mek: 0, valf: 0, mgu: 0 }; this.k1 = { ...this.k0 };
    this.fT0 = 0; this.fT1 = 0; this.fM = 0; this.enjE = 0; this.enjE2 = 0;
  }
  rnd() { let x = this.tohum | 0; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; this.tohum = x; return (x >>> 0) * 2.3283064365386963e-10; }   // 0..1
  nrm() { return (this.rnd() + this.rnd() + this.rnd() + this.rnd() - 2) * 1.7320508; }                                                       // ~N(0,1)
  tablo(x, X, Y) { let i = 0; const n = X.length; if (x <= X[0]) return Y[0]; if (x >= X[n - 1]) return Y[n - 1]; while (x > X[i + 1]) i++; return Y[i] + (Y[i + 1] - Y[i]) * (x - X[i]) / (X[i + 1] - X[i]); }

  setState(m) {
    const h = this.h, k = (v, a, b) => (v < a ? a : v > b ? b : v);
    const rpm = k(+m.rpm || 0, 0, 9500);
    if (this.ilk) { this.ilk = false; this.rpm = this.rpmHam = this.rpmAlt = rpm; this.yuk = +m.load || 0; this.canli = this.h.running = m.running ? 1 : 0; this.gaz = +m.throttle || 0; this.boost = +m.boost || 0; this.turbo = +m.turboRpm || 0; this.sonGaz = this.gaz; this.sonYuk = this.yuk; }
    // devir 60 Hz basamaklarla gelir: bir sonraki iletiye kadar doğrusal yürüt
    if (this.sonMsg >= 0) { const d = k(this.t - this.sonMsg, this.sr / 250, this.sr / 12); this.aralik += (d - this.aralik) * 0.2; }
    this.sonMsg = this.t; h.rpm = rpm; this.rpmEgim = (rpm - this.rpmHam) / (this.aralik * 1.1);
    h.load = k(+m.load || 0, 0, 1); h.throttle = k(+m.throttle || 0, 0, 1); h.boost = k(+m.boost || 0, 0, 2); h.turboRpm = k(+m.turboRpm || 0, 0, 2e5);
    const once = h.running; h.running = m.running ? 1 : 0; h.limiter = m.limiter ? 1 : 0; h.mars = m.mars ? 1 : 0;
    if (h.running && !once && !this.ilk) { this.toparla = rpm < 1500 ? 0 : 0.6; this.ilkGur = rpm < 1500 ? 1 : 0; }                        // ilk yanmalar düzensiz
    if (m.arka !== undefined) h.arka = k(m.arka, 0, 1); if (m.yakin !== undefined) h.yakin = k(m.yakin, 0, 1); if (m.kesit !== undefined) h.kesit = k(m.kesit, 0, 1); if (m.pan !== undefined) h.pan = k(m.pan, -0.5, 0.5); if (m.yer !== undefined) h.yer = m.yer | 0;
    const dg = h.throttle - this.sonGaz; this.sonGaz = h.throttle;
    if (h.running && dg > 0.03) this.stab = Math.min(1, this.stab + dg * 1.1);
    if (h.running && dg < -0.12 && h.throttle < 0.1 && rpm > 2600) { this.asiri = Math.min(1, this.asiri - dg * (0.35 + 0.65 * Math.min(1, (rpm - 2600) / 4200))); this.patSus = 0.05 + 0.10 * this.rnd(); }
    if (dg < -0.12 && h.throttle < 0.2 && this.boost > 0.35) { this.valf = Math.min(1, this.boost / 1.3); this.valfFaz = 0; this.valfHiz = 19 + 9 * this.rnd(); }
  }

  patla(yan, guc, sonum, bek) { const i = this.pU = (this.pU + 1) & 7; this.pA[i] = guc; this.pE[i] = 1; this.pD[i] = sonum; this.pY[i] = yan; this.pB[i] = bek | 0; }

  // bir ateşleme: s = blok içindeki örnek konumu (kesirli)
  atesle(s) {
    const j = this.sil; this.sil = (j + 1) & 7;
    const rpm = Math.max(40, this.rpm), sr = this.sr, B = this.bol, T = 15 * sr / rpm, yuk = this.yuk;
    // --- yanma var mı, ne kadar güçlü?
    let yan = 1, g = 1;
    const kaba = Math.max(0, Math.min(1, (2600 - rpm) / 1700)), motorlu = this.h.running && !this.h.mars && !this.kes;
    this.silK[j] += (this.nrm() * 1.0 - this.silK[j]) * 0.10;                      // ~10 çevrimde gezinen silindir farkı
    if (motorlu) {
      const cov = 0.018 + 0.075 * kaba + 0.06 * (1 - yuk) * (1 - kaba);
      g = 1 + cov * this.nrm() + (0.03 + 0.10 * kaba) * this.silK[j];
      if (kaba > 0.3 && this.rnd() < 0.012 * kaba) g *= 0.45;                       // rölantide ara sıra zayıf yanma
      if (this.toparla < 1) { g *= 0.55 + 0.45 * this.toparla + 0.55 * (1 - this.toparla) * this.rnd(); this.toparla = Math.min(1, this.toparla + 0.07); }
    } else { yan = 0; g = (0.10 + 0.05 * this.rnd()) * Math.min(1, rpm / 500 + 0.15); }     // yanmasız pompalama
    // --- gaz kesişte ve kesicide egzozda yanan yakıt
    if (this.h.running && this.asiri > 0.02 && this.gaz < 0.12 && rpm > 1700) {
      // yakıt cepleri küme küme yanar: kümede seri küçük çatırtılar, ara sıra bir tok patlama
      const dF = T / sr;
      if (this.kume <= 0) { if (this.patSus <= 0 && this.rnd() < 3.6 * dF * (0.35 + this.asiri)) { this.kume = 0.05 + 0.26 * this.rnd(); if (this.rnd() < 0.34 * this.asiri) this.patla(this.banka[j], (0.34 + 0.36 * this.rnd()) * (0.4 + 0.6 * this.asiri), 0.011 + 0.014 * this.rnd(), s); } }
      else { this.kume -= dF; if (this.rnd() < 34 * dF) { const u = this.rnd(); this.patla(this.banka[j], (0.05 + 0.26 * u * u) * (0.45 + 0.55 * this.asiri), 0.0025 + 0.006 * this.rnd(), s); } if (this.kume <= 0) this.patSus = 0.03 + 0.20 * this.rnd() * this.rnd(); }
    } else this.kume = 0;
    if (g < 0.004 || !B.length) return;
    // --- bölge: komşu iki bölgeden biri, uzaklığa göre olasılıkla (ton doğrusal, gürültü güçte karışır)
    const lr = Math.log(rpm); let a = 0; while (a < B.length - 2 && lr > B[a + 1].lr) a++;
    let u = B.length > 1 ? (lr - B[a].lr) / (B[a + 1].lr - B[a].lr) : 0; u = u < 0 ? 0 : u > 1 ? 1 : u; u = u * u * (3 - 2 * u);
    const z = this.rnd() < u ? B[a + 1] : B[a];
    let c = 0; for (let d = 0; d < 4; d++) { c = (this.rnd() * z.cev) | 0; if (c !== z.son && c !== z.son2) break; } z.son2 = z.son; z.son = c;
    const mer = z.bas + (8 * c + j + 1) * z.spf, yarim = z.spf;
    // boş ses yuvası
    let v = -1; for (let i = 0; i < this.N; i++) if (!this.vAc[i]) { v = i; break; }
    if (v < 0) return;
    const bas = s + this.gecik - yarim, ib = Math.floor(bas), src = mer - yarim - (bas - ib), i0 = Math.floor(src), f = src - i0;
    this.vAc[v] = 1; if (v >= this.vUst) this.vUst = v + 1;
    this.vBek[v] = ib; this.vPoz[v] = i0; this.vKal[v] = Math.floor(2 * yarim) - 1; this.vDW[v] = 1024 / yarim; this.vW[v] = 0;
    const C = this.vC, q = v * 4, f2 = f * f, f3 = f2 * f;                          // sabit kesirli kübik okuma katsayıları
    C[q] = -0.5 * f3 + f2 - 0.5 * f; C[q + 1] = 1.5 * f3 - 2.5 * f2 + 1; C[q + 2] = -1.5 * f3 + 2 * f2 + 0.5 * f; C[q + 3] = 0.5 * (f3 - f2);
    const gn = g * Math.pow(T > 3 * yarim ? 3 : T / yarim, 0.85), en = 0.09 + 0.09 * this.yakin, sol = this.banka[j] ? -1 : 1;
    this.vL[v] = gn * (1 + sol * en); this.vR[v] = gn * (1 - sol * en);
    this.enjE = Math.max(this.enjE, (0.55 + 0.45 * this.rnd()) * (yan ? 1 : 0.35)); this.enjY = sol;
  }

  render(L, R, len) { for (let o = 0; o < len; o += this.B) this.blok(L, R, o, Math.min(this.B, len - o)); }

  blok(L, R, o, n) {
    const sr = this.sr, h = this.h, dt = n / sr, us = tc => 1 - Math.exp(-dt / tc);
    // --- denetim hızı (~750 Hz)
    this.t += n;
    if (this.rpmEgim !== 0) { this.rpmHam += this.rpmEgim * n; if ((this.rpmEgim > 0) === (this.rpmHam >= h.rpm)) { this.rpmHam = h.rpm; this.rpmEgim = 0; } }
    this.rpmAlt += (this.rpmHam - this.rpmAlt) * us(0.007);
    this.yuk += (h.load - this.yuk) * us(0.022); this.gaz += (h.throttle - this.gaz) * us(0.018); this.boost += (h.boost - this.boost) * us(0.05); this.turbo += (h.turboRpm - this.turbo) * us(0.06);
    this.canli += (h.running - this.canli) * us(0.03); this.arka += (h.arka - this.arka) * us(0.12); this.yakin += (h.yakin - this.yakin) * us(0.12); this.kesit += (h.kesit - this.kesit) * us(0.12); this.pan += (h.pan - this.pan) * us(0.12);
    for (let i = 0; i < 3; i++) this.yer[i] += ((h.yer === i ? 1 : 0) - this.yer[i]) * us(0.12);
    this.stab *= 1 - dt * 5.5; this.ilkGur *= 1 - dt * 3.2; this.asiri *= 1 - dt * (this.gaz > 0.12 ? 9 : 0.75); if (this.patSus > 0) this.patSus -= dt; this.valf *= 1 - dt * 5.2;
    // devrin canlılığı: iki hızda gezinti (rölantide ±%1, üst devirde ±%0,12)
    if (--this.gezSay <= 0) { this.gezSay = 1 + ((0.03 + 0.09 * this.rnd()) / dt | 0); this.gezH = this.nrm(); this.nefesH = this.nrm(); }
    this.gez1 += (this.gezH - this.gez1) * us(0.05); this.gez2 += (this.gezH - this.gez2) * us(0.45); this.nefes += (this.nefesH - this.nefes) * us(0.22);
    const kb = Math.max(0, Math.min(1, (2400 - this.rpmAlt) / 1500)), gez = (0.0010 + 0.0065 * kb) * this.gez1 + (0.0008 + 0.0090 * kb) * this.gez2;
    // devir kesici: ~14 Hz'de ateşleme bloklarını atlar, devir de onunla salınır
    if (h.limiter && this.canli > 0.5) {
      this.kesT -= dt;
      if (this.kesT <= 0) { this.kes = this.kes ? 0 : 1; this.kesT = this.kes ? 0.030 + 0.022 * this.rnd() : 0.026 + 0.026 * this.rnd(); if (!this.kes) { this.toparla = Math.min(this.toparla, 0.75); if (this.rnd() < 0.55) this.patla(this.rnd() < 0.5 ? 0 : 1, 0.20 + 0.42 * this.rnd() * this.rnd(), 0.008 + 0.012 * this.rnd(), 0); } }
    } else { this.kes = 0; this.kesT = 0.004; }
    this.limDev += ((h.limiter ? (this.kes ? -0.011 : 0.004) : 0) - this.limDev) * us(0.035);
    const r0 = this.rpm, r1 = Math.max(0, this.rpmAlt * (1 + gez + this.limDev)); this.rpm = r1;

    // --- ateşleme zamanlaması
    const xL = this.xL, xR = this.xR; xL.fill(0); xR.fill(0);
    if (r1 > 12) {
      let fz = this.faz; const d0 = Math.max(r0, 12) / 15 / sr, dd = (r1 - Math.max(r0, 12)) / 15 / sr / n; let d = d0;
      for (let i = 0; i < n; i++) { d += dd; fz += d; if (fz >= 1) { fz -= 1; this.atesle(i - fz / d); } }
      this.faz = fz;
    }
    // --- taneleri karıştır
    const V = this.veri, pen = this.pen; let ust = 0;
    for (let v = 0; v < this.vUst; v++) {
      if (!this.vAc[v]) continue; ust = v + 1;
      let i = this.vBek[v]; if (i >= n) { this.vBek[v] = i - n; continue; } if (i < 0) i = 0;
      const q = v * 4, c0 = this.vC[q], c1 = this.vC[q + 1], c2 = this.vC[q + 2], c3 = this.vC[q + 3], gl = this.vL[v], gr = this.vR[v], dw = this.vDW[v];
      let w = this.vW[v], p = this.vPoz[v], kal = this.vKal[v]; const e = Math.min(n, i + kal); kal -= e - i;
      for (; i < e; i++, p++) { w += dw; const x = (V[p - 1] * c0 + V[p] * c1 + V[p + 1] * c2 + V[p + 2] * c3) * pen[w | 0]; xL[i] += x * gl; xR[i] += x * gr; }
      if (kal <= 0) this.vAc[v] = 0; else { this.vW[v] = w; this.vPoz[v] = p; this.vKal[v] = kal; this.vBek[v] = 0; }
    }
    this.vUst = ust;

    for (let k = 0; k < 3; k++) {
      const a = this.yBL[k], b = this.yBR[k], D = a.length, g = this.yG[k]; let q = this.yI[k];
      for (let i = 0; i < n; i++) { const dl = a[q], dr = b[q], vl = xL[i] + g * dl, vr = xR[i] + g * dr; a[q] = vl; b[q] = vr; xL[i] = dl - g * vl; xR[i] = dr - g * vr; if (++q >= D) q = 0; }
      this.yI[k] = q;
    }

    // --- katman düzeyleri (blok boyunca doğrusal yürür)
    const A = this.k0, D = this.k1; for (const k in A) A[k] = D[k];
    const rn = Math.min(1.05, this.rpm / 8000), y = this.yuk, y7 = Math.pow(y, 0.7), on = 1 - this.arka, dB = x => Math.pow(10, x / 20), Y0 = this.yer[0], Y1 = this.yer[1], Y2 = this.yer[2];
    const s0 = this.tablo(this.rpm, [300, 900, 2000, 4000, 6000, 8000], [-16, -12, -12.5, -12, -10, -8.5]), s1 = this.tablo(this.rpm, [300, 900, 2000, 3000, 4500, 6000, 8000], [-12, -5.5, -4.6, -3.8, -2.4, -1, 0]);
    D.sev = 1.55 * dB(s0 + (s1 - s0) * y7 + 0.55 * this.nefes + 1.6 * this.stab + 12 * this.ilkGur) * (0.80 + 0.20 * this.arka) * (0.78 + 0.22 * this.yakin) * (Y0 + 0.62 * Y1 + 0.80 * Y2);
    // egzoz baypas valfi: düşük yükte kapalı (sakin kayıtlardaki gibi ~480 Hz üstü 15 dB kısık, boğuk), yükte açılır ve bütün bağırma çıkar
    let ac = Math.max(0, Math.min(1, (y + 0.3 * this.stab - 0.10) / 0.68)); ac = ac * ac * (3 - 2 * ac);
    const kapali = this.tablo(this.rpm, [900, 1500, 2600, 4000, 8000], [0.62, 0.42, 0.24, 0.17, 0.20]) * (0.9 + 0.2 * this.arka);
    D.lp = Math.tan(Math.PI * Math.min(sr * 0.2, Math.max(430, this.rpm / 15 * 1.3) * (Y0 + 0.9 * Y1 + 0.42 * Y2)) / sr);
    D.dir = (kapali + (1 - kapali) * ac) * (Y0 * (0.86 + 0.2 * this.arka) + 0.55 * Y1 + 0.13 * Y2); D.sur = 0.9 + 1.1 * y * (0.4 + 0.6 * rn);
    const mo = this.canli * Math.min(1, this.rpm / 700), yk = (0.35 + 0.65 * this.yakin) * (0.6 + 0.4 * on + 0.35 * this.kesit);
    D.emme = mo * (0.125 * Math.pow(this.gaz, 0.8) * Math.pow(rn, 1.1) + 0.15 * this.stab * (0.35 + rn)) * (0.55 + 0.45 * on) * (Y0 + 2.6 * Y1 + 1.5 * Y2);
    const bn = Math.min(1.1, this.boost / 1.35); D.tur = mo * 0.020 * bn * bn * (0.45 + 0.55 * yk) * (0.6 * Y0 + 2.4 * Y1 + 0.4 * Y2);
    D.dud = 0.0050 * Math.max(0, Math.min(1, (this.turbo - 16000) / 90000)) * (0.25 + 0.75 * bn) * yk * (Y0 + 3.0 * Y1 + 0.6 * Y2);
    D.valf = 0.42 * this.valf * (0.5 + 0.5 * yk) * (Y0 + 1.8 * Y1 + 0.7 * Y2);
    D.mek = mo * 0.042 * yk * Math.max(0.05, 1 - rn * 2.4) * (Y0 + 3.0 * Y1 + 0.35 * Y2);
    D.mgu = 0.006 * (h.mars ? 1 : 0) * yk;
    const iN = 1 / n, Z = this.z, PI2 = 6.283185307179586, svf = f => 2 * Math.sin(Math.PI * Math.min(f, sr * 0.16) / sr);
    const eF = svf(330 + 260 * this.gaz + 160 * rn), eF2 = svf(980), tF = svf(2600 + 2600 * bn), tF2 = svf(4300 + 1100 * bn), vF = svf(1250 + 1500 * this.valf), mF = svf(3150), mF2 = svf(5400), pF = svf(1050), pF2 = svf(2900), pF3 = svf(170), kbF = svf(82), odF = svf(150);
    const f0 = this.turbo / 60 / sr, fmgu = (this.rpm * 0.4 + 40) / sr, enD = 1 - 900 / sr, enD2 = 1 - 2600 / sr, dc = 1 - 24 * PI2 / sr;
    const Pn = 1 - Math.min(0.5, Math.max(-0.5, this.pan)), Pr = 1 + Math.min(0.5, Math.max(-0.5, this.pan)), kabin = Y2, cam = 1 - Math.exp(-PI2 * 1500 / sr);
    // patlama uyarımı
    const pL = this.pL, pR = this.pR; pL.fill(0); pR.fill(0); let pv = 0;
    for (let i = 0; i < 8; i++) if (this.pA[i] > 0) {
      pv = 1; let k = this.pB[i]; if (k >= n) { this.pB[i] = k - n; continue; } this.pB[i] = 0;
      let e = this.pE[i]; const d = 1 - 1 / (this.pD[i] * sr), g = this.pA[i], a = this.pY[i] ? pR : pL, b = this.pY[i] ? pL : pR;
      if (e === 1) { a[k] += g * 9; b[k] += g * 3; } for (; k < n; k++) { const x = g * e * (this.rnd() - 0.5) * 2; a[k] += x; b[k] += x * 0.35; e *= d; } this.pE[i] = e; if (e < 0.003) this.pA[i] = 0;
    }
    if (pv) Z[50] = 1; else if (Z[50]) { Z[50] *= 0.94; if (Z[50] < 0.01) Z[50] = 0; }
    const patG = (0.62 + 0.38 * this.arka) * (Y0 + 0.5 * Y1 + 0.35 * Y2), firF = this.faz;
    let ph = firF - this.rpm / 15 / sr * n;
    for (let i = 0; i < n; i++) {
      const u = (i + 1) * iN, m = 1 - u; ph += this.rpm / 15 / sr;
      const sev = A.sev * m + D.sev * u, g = A.lp * m + D.lp * u, dir = A.dir * m + D.dir * u, sur = A.sur * m + D.sur * u;
      // egzoz: valften geçen (alçak geçiren) + valf açıldıkça eklenen üst kısım, sonra doygunluk (yükte sertleşen dalga)
      const a1 = 1 / (1 + g * (g + 1.55)), a2 = g * a1;
      let v0 = xL[i], v3 = v0 - Z[1], v1 = a1 * Z[0] + a2 * v3, v2 = Z[1] + a2 * Z[0] + g * a2 * v3; Z[0] = 2 * v1 - Z[0]; Z[1] = 2 * v2 - Z[1]; let l = v2 + dir * (v0 - v2);
      v0 = xR[i]; v3 = v0 - Z[3]; v1 = a1 * Z[2] + a2 * v3; v2 = Z[3] + a2 * Z[2] + g * a2 * v3; Z[2] = 2 * v1 - Z[2]; Z[3] = 2 * v2 - Z[3]; let r = v2 + dir * (v0 - v2);
      l = l * sur + 0.10 * y * l * l; r = r * sur + 0.10 * y * r * r;
      l = l > 3 ? 1 : l < -3 ? -1 : l * (27 + l * l) / (27 + 9 * l * l); r = r > 3 ? 1 : r < -3 ? -1 : r * (27 + r * r) / (27 + 9 * r * r);
      l *= sev / sur; r *= sev / sur;
      // ortak gürültü kaynakları
      const w0 = this.rnd() * 2 - 1, w1 = this.rnd() * 2 - 1; Z[4] += (w0 - Z[4]) * 0.10; Z[5] += (w1 - Z[5]) * 0.10;
      const nab = 0.72 + 0.28 * Math.cos(PI2 * ph);
      // emme: plenum uğultusu, ateşlemeyle nabız atar
      const eg = A.emme * m + D.emme * u; Z[6] += eF * Z[7]; Z[7] += eF * (Z[4] * 3.2 * nab - Z[6] - 0.8 * Z[7]); Z[8] += eF * Z[9]; Z[9] += eF * (Z[5] * 3.2 * nab - Z[8] - 0.8 * Z[9]); Z[10] += eF2 * Z[11]; Z[11] += eF2 * (Z[4] * nab - Z[10] - 1.1 * Z[11]);
      l += eg * (Z[7] + 0.7 * Z[11]); r += eg * (Z[9] + 0.7 * Z[11]);
      // turbo: hava hışırtısı + mil ıslığı (iki turbo, hafif farklı)
      const tg = A.tur * m + D.tur * u; Z[12] += tF * Z[13]; Z[13] += tF * (w0 - Z[12] - 0.9 * Z[13]); Z[14] += tF2 * Z[15]; Z[15] += tF2 * (w1 - Z[14] - 1.0 * Z[15]);
      const tl = tg * (0.55 * Z[13] + 0.30 * Z[15]), tr = tg * (0.38 * Z[13] - 0.40 * Z[15]);
      const dg = A.dud * m + D.dud * u; this.fT0 += f0 * (1 + 0.004 * Z[4]); this.fT1 += f0 * 1.013 * (1 + 0.004 * Z[5]); if (this.fT0 >= 1) this.fT0 -= 1; if (this.fT1 >= 1) this.fT1 -= 1;
      l += tl + dg * Math.sin(PI2 * this.fT0); r += tr + dg * Math.sin(PI2 * this.fT1);
      // boşaltma valfi: kesik kesik nefes
      const vg = A.valf * m + D.valf * u;
      if (vg > 1e-5) { this.valfFaz += this.valfHiz / sr; const fl = Math.max(0, Math.cos(PI2 * this.valfFaz)); Z[16] += vF * Z[17]; Z[17] += vF * (w0 - Z[16] - 0.7 * Z[17]); const vv = vg * (0.35 + 0.65 * fl * fl) * Z[17]; l += vv; r += vv * 0.8; }
      // mekanik: enjektör ve supap tıkırtısı + zincir
      const mg = A.mek * m + D.mek * u; this.enjE *= enD; this.enjE2 += (this.enjE - this.enjE2) * 0.35;
      Z[18] += mF * Z[19]; Z[19] += mF * (w1 * this.enjE2 - Z[18] - 0.5 * Z[19]); Z[20] += mF2 * Z[21]; Z[21] += mF2 * (w0 * this.enjE2 - Z[20] - 0.45 * Z[21]);
      const mm = mg * (Z[19] + 0.6 * Z[21] + 0.22 * Z[11]); l += mm * (this.enjY > 0 ? 1.15 : 0.85); r += mm * (this.enjY > 0 ? 0.85 : 1.15);
      // MGU-K
      const kg = A.mgu * m + D.mgu * u; this.fM += fmgu; if (this.fM >= 1) this.fM -= 1; const ms = kg * (Math.sin(PI2 * this.fM) + 0.4 * Math.sin(PI2 * 2 * this.fM)); l += ms; r += ms;
      // egzoz patlaması: tok basınç + metal çatırtı
      if (Z[50]) {
        const q0 = pL[i], q1 = pR[i];
        Z[22] += pF * Z[23]; Z[23] += pF * (q0 - Z[22] - 0.9 * Z[23]); Z[24] += pF2 * Z[25]; Z[25] += pF2 * (q0 - Z[24] - 0.8 * Z[25]); Z[26] += pF3 * Z[27]; Z[27] += pF3 * (q0 * 1.6 - Z[26] - 0.7 * Z[27]);
        Z[28] += pF * Z[29]; Z[29] += pF * (q1 - Z[28] - 0.9 * Z[29]); Z[30] += pF2 * Z[31]; Z[31] += pF2 * (q1 - Z[30] - 0.8 * Z[31]); Z[32] += pF3 * Z[33]; Z[33] += pF3 * (q1 * 1.6 - Z[32] - 0.7 * Z[33]);
        l += patG * (0.75 * Z[23] + 0.42 * Z[25] + 1.5 * Z[27] + 0.05 * q0); r += patG * (0.75 * Z[29] + 0.42 * Z[31] + 1.5 * Z[33] + 0.05 * q1);
      }
      // kabin: gövde uğultusu + cam ve yalıtımın kestiği tizler
      if (kabin > 0.002) { const mo2 = (l + r) * 0.5; Z[34] += kbF * Z[35]; Z[35] += kbF * (mo2 - Z[34] - 0.5 * Z[35]); Z[36] += odF * Z[37]; Z[37] += odF * (mo2 - Z[36] - 0.7 * Z[37]); const kk = kabin * (0.55 * Z[35] + 0.35 * Z[37]), wd = 1 - 0.55 * kabin; const mid = mo2, sd = (l - r) * 0.5 * wd; l = mid + sd + kk; r = mid - sd + kk; Z[38] += (l - Z[38]) * cam; Z[39] += (r - Z[39]) * cam; l += (Z[38] - l) * 0.8 * kabin; r += (Z[39] - r) * 0.8 * kabin; }
      l *= Pn; r *= Pr;
      const ol = l - Z[40] + dc * Z[41]; Z[40] = l; Z[41] = ol; const or = r - Z[42] + dc * Z[43]; Z[42] = r; Z[43] = or;
      L[o + i] = ol; R[o + i] = or;
    }
    for (let i = 0; i < 44; i++) if (Z[i] < 1e-20 && Z[i] > -1e-20) Z[i] = 0;       // denormal temizliği
  }
}
