// SF90 motor sesi, ana iş parçacığı tarafı: bankayı indirir, çekirdeği (ses/motor.js) AudioWorklet'e kurar, odayı ve çıkış zincirini bağlar.
// Banka (assets/audio/sf90_tane.wav + tane.json) iki gerçek SF90 kaydından (CC BY 3.0) çıkarılan ateşleme kesitleridir; kaynak ve yapılan işlemler: assets/audio/ATTRIBUTION.md
import { S, CYL } from './spec.js';
import { SF90Motor } from './ses/motor.js';

const YER = { egzoz: 0, motor: 1, kabin: 2 };                                   // dinleme yeri
const DIZIN = './assets/audio/';

// Mekân yanıtı: yer yansıması + duvar yansımaları + üst frekansı daha hızlı sönen dağınık kuyruk (iki kanal ilintisiz)
const ODA = {
  giallo: { toh: 682034, t60: 0.55, boy: 0.75, kuyruk: 0.036, parlak: 5200, ilk: [[2.8, -.30], [8.2, .22], [11.3, -.17], [16.5, -.15], [25.1, .11], [33.3, .08]] },
  showroom: { toh: 151461, t60: 1.15, boy: 1.35, kuyruk: 0.036, parlak: 6800, ilk: [[2.7, .28], [14.1, .22], [19.6, -.17], [27.7, .15], [38.3, .12], [60.8, -.09]] },
  atolye: { toh: 80190, t60: 0.80, boy: 1.00, kuyruk: 0.038, parlak: 4200, ilk: [[2.5, .32], [9.3, .24], [14.3, -.19], [20.4, -.15], [33.6, -.12], [38.1, -.10]] },
};
function odaYaniti(ctx, ad) {
  const o = ODA[ad] || ODA.giallo, sr = ctx.sampleRate, n = Math.round(sr * o.boy), buf = ctx.createBuffer(2, n, sr); let t = o.toh;
  const r = () => ((t = (t * 16807) % 2147483647) / 1073741823.5) - 1;
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c), b0 = Math.round(sr * 0.012), k = -6.91 / (o.t60 * sr); let l1 = 0, l2 = 0, h = 0;
    for (let i = b0; i < n; i++) {
      const s = (i - b0) / sr, fc = Math.min(0.9, 6.283 * (900 + o.parlak * Math.exp(-s * 5.5)) / sr), ac = 1 - Math.exp(-s * 90);   // kuyruk koyulaşır
      l1 += (r() - l1) * fc; l2 += (l1 - l2) * fc; h += (l2 - h) * 0.018; d[i] = (l2 - h) * Math.exp(k * (i - b0)) * ac * o.kuyruk;
    }
    for (const [ms, g] of o.ilk) { const p = ms * (c ? 1.06 : 1) * sr / 1000, i = p | 0, f = p - i, gg = g * (c ? 0.9 : 1); d[i - 1] += gg * 0.2; d[i] += gg * (1 - f) * 0.7; d[i + 1] += gg * (f * 0.7 + 0.2); }
  }
  return buf;
}
// Son güvence: ±0,62'ye kadar dokunmaz, üstünü -1,5 dB'ye yumuşakça yaslar (eğri ±2 aralığını kapsar, önündeki kazanç 0,5)
function tavanEgrisi(n = 4097) { const c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 4 - 2, a = Math.abs(x); c[i] = Math.sign(x) * (a < 0.62 ? a : 0.62 + 0.22 * Math.tanh((a - 0.62) / 0.22)); } return c; }

async function cekirdekKur(ctx, sec, aktar) {
  if (ctx.audioWorklet && typeof AudioWorkletNode !== 'undefined') {
    try {
      const kod = `${SF90Motor.toString()}
registerProcessor('sf90-motor', class extends AudioWorkletProcessor {
  constructor(o) { super(); this.m = new ${SF90Motor.name}(sampleRate, o.processorOptions); this.port.onmessage = e => this.m.setState(e.data); }
  process(_, c) { const o = c[0]; this.m.render(o[0], o[1] || o[0], o[0].length); return true; }
});`;
      const url = URL.createObjectURL(new Blob([kod], { type: 'application/javascript' }));
      try { await ctx.audioWorklet.addModule(url); } finally { URL.revokeObjectURL(url); }
      const node = new AudioWorkletNode(ctx, 'sf90-motor', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2], processorOptions: sec });
      node.onprocessorerror = e => console.warn('ses çekirdeği durdu', e);
      return { node, ilet: m => node.port.postMessage(m) };
    } catch (e) { console.warn('AudioWorklet kurulamadı, ana iş parçacığında çalışacak:', e); }
  }
  const m = new SF90Motor(ctx.sampleRate, sec), sp = ctx.createScriptProcessor(1024, 0, 2);            // güvenli olmayan (http) adreslerde worklet yok
  sp.onaudioprocess = e => m.render(e.outputBuffer.getChannelData(0), e.outputBuffer.getChannelData(1), e.outputBuffer.length);
  return { node: sp, ilet: d => m.setState(d) };
}

export function createAudio() {
  let ctx = null, n = null, on = false, kuruluyor = null, loading = false, hazir = false, yer = 'egzoz', oda = 'giallo', cek = null, bilgi = null, indirme = null, dene = 0;
  const kis = (x, a, b) => Math.min(b, Math.max(a, x)), son = new WeakMap();
  const git = (p, v, tc = 0.05, eps = 0.0005) => { const o = son.get(p); if (o !== undefined && Math.abs(v - o) <= eps) return; son.set(p, v); p.setTargetAtTime(v, ctx.currentTime, tc); };

  const indir = () => indirme || (indirme = (async () => {
    const al = async (f, tur) => { const r = await fetch(DIZIN + f); if (!r.ok) throw new Error('Ses dosyası yüklenemedi: ' + f); return r[tur](); };
    const [json, wav] = await Promise.all([al('tane.json', 'json'), al('sf90_tane.wav', 'arrayBuffer')]); bilgi = json; return { json, wav };
  })().catch(e => { indirme = null; throw e; }));

  // iPhone/iPad: Web Audio normalde sessiz anahtarıyla susar. Ses kullanıcı isteğiyle açıldığında "medya" oturumuna geç (Safari 17+), eskisinde sessiz bir medya öğesi aynı işi görür.
  let sessiz = null;
  const medyaOturumu = ac => {
    try {
      if (navigator.audioSession) { navigator.audioSession.type = ac ? 'playback' : 'auto'; return; }
      if (!/iP(hone|ad|od)/.test(navigator.userAgent) && !(navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform))) return;
      if (ac && !sessiz) { const b = new Uint8Array(44 + 800), d = new DataView(b.buffer), y = (o, s) => [...s].forEach((c, i) => { b[o + i] = c.charCodeAt(0); }); y(0, 'RIFF'); d.setUint32(4, 836, true); y(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, 8000, true); d.setUint32(28, 8000, true); d.setUint16(32, 1, true); d.setUint16(34, 8, true); y(36, 'data'); d.setUint32(40, 800, true); b.fill(128, 44); sessiz = new Audio(URL.createObjectURL(new Blob([b], { type: 'audio/wav' }))); sessiz.loop = true; sessiz.setAttribute('playsinline', ''); }
      if (sessiz) { if (ac) sessiz.play().catch(() => {}); else sessiz.pause(); }
    } catch { /* desteklenmiyorsa sessiz anahtarı geçerli kalır */ }
  };

  async function kur() {
    loading = true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext; ctx = ctx || new AC({ latencyHint: 'interactive' }); ctx.resume().catch(() => {});       // kullanıcı dokunuşunun içinde
      const { json, wav } = await indir(), buf = await ctx.decodeAudioData(wav.slice(0)), veri = new Float32Array(buf.length); veri.set(buf.getChannelData(0));
      cek = await cekirdekKur(ctx, { veri, bolgeler: json.bolgeler, banka: [...CYL].sort((a, b) => a.fire - b.fire).map(c => c.bank), redline: S.REDLINE, idle: S.IDLE });
      const G = v => { const g = ctx.createGain(); g.gain.value = v; return g; };
      const ana = G(0), kuru = G(1), islak = G(0.35), hp = ctx.createBiquadFilter(), conv = ctx.createConvolver(), comp = ctx.createDynamicsCompressor(), tavan = ctx.createWaveShaper();
      hp.type = 'highpass'; hp.frequency.value = 240; hp.Q.value = 0.6; conv.normalize = false; conv.buffer = odaYaniti(ctx, oda);
      comp.threshold.value = -9; comp.knee.value = 9; comp.ratio.value = 2.4; comp.attack.value = 0.005; comp.release.value = 0.14;
      tavan.curve = tavanEgrisi(); tavan.oversample = '2x';
      cek.node.connect(kuru).connect(ana); cek.node.connect(hp).connect(conv).connect(islak).connect(ana); ana.connect(comp).connect(G(0.5)).connect(tavan).connect(ctx.destination);
      n = { ana, kuru, islak, conv }; hazir = true;
    } finally { loading = false; }
  }

  return {
    get enabled() { return on; }, get mode() { return yer; }, get ready() { return hazir; }, get loading() { return loading; }, get sourceInfo() { return bilgi; },
    modes: Object.keys(YER),
    prefetch: () => indir().catch(() => null),
    async setMode(y) { if (y in YER) yer = y; return yer; },
    async toggle() {
      try {
        if (!on) medyaOturumu(true);
        if (!hazir) { if (!kuruluyor) kuruluyor = kur().finally(() => { kuruluyor = null; }); await kuruluyor; }
        on = !on;
        if (on) { await ctx.resume(); git(n.ana.gain, 1.35, 0.09); }
        else { git(n.ana.gain, 0, 0.05); medyaOturumu(false); setTimeout(() => { if (!on && ctx.state === 'running') ctx.suspend(); }, 300); }
        return on;
      } catch (e) { console.warn('ses açılamadı', e); return null; }
    },
    suspend() { if (on && ctx) ctx.suspend().catch(() => {}); },
    resume() { if (on && ctx) ctx.resume().catch(() => {}); },
    update(st, dt, v) {
      if (!on || !hazir) return;
      if (ctx.state !== 'running') { if ((dene += dt) > 1.5) { dene = 0; ctx.resume().catch(() => {}); } return; }      // telefon araması, Siri vb. sonrası iOS "interrupted" durumunda bırakır
      const uzak = v ? kis((v.distance - 4) / 26, 0, 1) : 0.4, i = YER[yer];
      if (v && v.studio && v.studio !== oda && ODA[v.studio]) { oda = v.studio; n.conv.buffer = odaYaniti(ctx, oda); }
      git(n.islak.gain, i === 2 ? 0.10 : (0.30 + 0.34 * uzak), 0.1, 0.004); git(n.kuru.gain, i === 2 ? 1 : 1 - 0.18 * uzak, 0.1, 0.004);
      cek.ilet({
        rpm: st.rpm, load: st.load, throttle: st.running && !st.mars ? st.throttle : 0, boost: st.boost, turboRpm: st.turboRpm, running: st.running && !st.mars, mars: st.mars, limiter: st.limiter,
        arka: v ? v.exhaustFacing : 0.6, yakin: 1 - uzak, kesit: v && v.mode !== 'tam' ? 1 : 0, pan: v ? kis(v.pan, -0.28, 0.28) : 0, yer: i,
      });
    },
  };
}
