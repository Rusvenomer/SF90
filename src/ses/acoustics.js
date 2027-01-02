// Ferrari SF90 Stradale (F154 FA) — Yükleme Yardımcıları, Stüdyo IR ve AudioWorklet Köprüsü

export function applyBiquad(data, sr, type, freq, gainDb, Q = 0.7071) {
  if (Math.abs(gainDb) < 0.05 && (type === 'lowshelf' || type === 'highshelf' || type === 'peaking')) return;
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

// v3 manifest WAV'ları 4'ün katı çevrimli (720° 4-zamanlı), 0° faz-kilitli ve stok SF90+GPF profiline eşitlenmiş gelir.
// Burada DC temizliği, 4-zamanlı çevrim doğrulaması, sıfır-kaydırma koruması ve güvenli RMS/tepe dengesi uygulanır.
export function prepareZoneData(buf, zoneMeta) {
  const sr = buf.sampleRate;
  const nRaw = buf.length;
  const raw = new Float32Array(nRaw);
  raw.set(buf.getChannelData(0));

  // 1) 4-zamanlı tam ateşleme çevrimi (cycles % 4 == 0 -> 0.25*f4, 0.5*f4, 0.75*f4 ve f4 kesintisiz sarmalama)
  let cycles = zoneMeta.cycles > 0 ? zoneMeta.cycles : Math.max(8, Math.round((nRaw / sr) * zoneMeta.f4Hz));
  if (cycles >= 8 && (cycles & 3)) cycles -= (cycles & 3);
  else if (cycles > 4 && (cycles & 1)) cycles -= 1;
  const N = Math.min(nRaw, Math.round((cycles / zoneMeta.f4Hz) * sr));
  const isPreAligned = zoneMeta.cycles > 0 && (zoneMeta.cycles & 3) === 0 && nRaw === N;

  // 2) Sıfır-fazlı DC ofset temizliği (v3 dosyaları zaten 28 Hz 4. derece sıfır-faz HPF'lidir;
  // fallback ham kayıtlarda kuyruktan ön-ısıtmalı 24 Hz DC filtresi eklenir)
  let mean = 0;
  for (let i = 0; i < nRaw; i++) mean += raw[i];
  mean /= Math.max(1, nRaw);
  if (Math.abs(mean) > 1e-7) {
    for (let i = 0; i < nRaw; i++) raw[i] -= mean;
  }
  if (!isPreAligned) {
    const dcR = Math.exp((-2 * Math.PI * 24) / sr);
    let px = 0, py = 0;
    const warm = Math.min(nRaw, Math.round(sr * 0.05));
    for (let i = nRaw - warm; i < nRaw; i++) {
      const x = raw[i];
      py = x - px + dcR * py;
      px = x;
    }
    for (let i = 0; i < nRaw; i++) {
      const x = raw[i];
      const y = x - px + dcR * py;
      px = x; py = y;
      raw[i] = y;
    }
  }

  const d = new Float32Array(N);
  d.set(raw.subarray(0, N));

  if (nRaw > N + 8) {
    const xf = Math.min(128, nRaw - N);
    for (let i = 0; i < xf; i++) {
      const w = 0.5 - 0.5 * Math.cos((i / xf) * Math.PI);
      d[i] = d[i] * w + raw[N + i] * (1 - w);
    }
  } else if (!isPreAligned || Math.abs(d[0] - d[N - 1]) > 0.06) {
    const xf = Math.min(32, N >> 4);
    for (let i = 0; i < xf; i++) {
      const w = 0.5 - 0.5 * Math.cos((i / xf) * Math.PI);
      const a = d[i], b = d[N - xf + i];
      d[i] = a * w + b * (1 - w);
      d[N - xf + i] = b * (1 - w) + a * w;
    }
  }

  // 3) Temel ateşleme fazını (f4) 0. örnekte 0.0 rad'a kilitle (shift === 0 ise dikişe dokunma!)
  const w4 = (2 * Math.PI * cycles) / N;
  let re = 0, im = 0;
  for (let i = 0; i < N; i++) {
    const ang = w4 * i;
    re += d[i] * Math.cos(ang);
    im -= d[i] * Math.sin(ang);
  }
  const ph = Math.atan2(im, re);
  const shift = ((Math.round((-ph / (2 * Math.PI)) * (N / cycles)) % N) + N) % N;
  let aligned;
  if (shift !== 0) {
    aligned = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      aligned[i] = d[(i + shift) % N];
    }
  } else {
    aligned = d;
  }

  // 4) Temiz RMS eşitleme (0.22) + güvenli tepe sınırı (<= 0.86)
  let sumSq = 0;
  for (let i = 0; i < N; i++) sumSq += aligned[i] * aligned[i];
  const rms = Math.sqrt(sumSq / Math.max(1, N));
  let gain = rms > 1e-4 ? Math.min(2.4, Math.max(0.4, 0.22 / rms)) : 1;
  let peak = 0;
  for (let i = 0; i < N; i++) {
    const av = Math.abs(aligned[i] * gain);
    if (av > peak) peak = av;
  }
  if (peak > 0.86) gain *= 0.86 / peak;
  for (let i = 0; i < N; i++) aligned[i] *= gain;

  return {
    id: zoneMeta.id,
    bank: zoneMeta.bank || (zoneMeta.id === 'idle' ? 'both' : undefined),
    baseRpm: zoneMeta.baseRpm,
    logRpm: Math.log(zoneMeta.baseRpm),
    f4Hz: zoneMeta.f4Hz,
    cycles,
    length: N,
    spc: N / cycles,
    data: aligned,
  };
}

// Worklet içine aktarılacak tekil gerçek kayıtlar (marş, 8-DCT upshift, 8-DCT downshift)
export function prepareOneshotData(buf, fadeInSec = 0.004, fadeOutSec = 0.028, maxPeak = 0.86) {
  const sr = buf.sampleRate;
  const n = buf.length;
  const d = new Float32Array(n);
  d.set(buf.getChannelData(0));

  applyBiquad(d, sr, 'highpass', 26, 0, 0.7071);
  const fi = Math.min(n >> 2, Math.round(sr * fadeInSec));
  const fo = Math.min(n >> 2, Math.round(sr * fadeOutSec));
  for (let i = 0; i < fi; i++) d[i] *= 0.5 - 0.5 * Math.cos((i / fi) * Math.PI);
  for (let i = 0; i < fo; i++) d[n - fo + i] *= 0.5 + 0.5 * Math.cos((i / fo) * Math.PI);

  let peak = 0;
  for (let i = 0; i < n; i++) {
    const av = Math.abs(d[i]);
    if (av > peak) peak = av;
  }
  if (peak > maxPeak) {
    const g = maxPeak / peak;
    for (let i = 0; i < n; i++) d[i] *= g;
  }
  return d;
}

// Geriye dönük uyumlu stok SF90 marş hazırlayıcısı (Float32Array)
export function prepareStartData(buf) {
  return prepareOneshotData(buf, 0.006, 0.065, 0.84);
}

// Doğal, metalik çınlamasız stüdyo erken yansıma ve kısa hacim IR'si (giallo / showroom / atolye)
export function createAcousticIR(ctx, studio = 'giallo') {
  const sr = ctx.sampleRate;
  const dur = studio === 'showroom' ? 0.42 : studio === 'atolye' ? 0.25 : 0.30;
  const decay = studio === 'showroom' ? 10.5 : studio === 'atolye' ? 18.0 : 14.8;
  const len = Math.round(sr * dur);
  const buf = ctx.createBuffer(2, len, sr);
  let seed = studio === 'showroom' ? 772113 : studio === 'atolye' ? 334911 : 154908;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 1073741823.5) - 1;

  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    const pulsePeriod = Math.max(14, Math.round(sr * 0.0015));
    for (let pos = Math.round(sr * 0.010); pos < len - pulsePeriod; pos += pulsePeriod) {
      const offset = Math.floor(((rnd() + 1) * 0.5) * pulsePeriod);
      const t = (pos + offset) / sr;
      d[pos + offset] += (rnd() >= 0 ? 1 : -1) * Math.exp(-t * decay) * 0.24;
    }
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const c = 0.34 * Math.exp(-t * 5.6) + 0.06;
      lp += (d[i] - lp) * c;
      d[i] = lp;
    }
    const scale = studio === 'showroom' ? 1.20 : studio === 'atolye' ? 0.85 : 1.0;
    const taps = ch === 0
      ? [[0.0034, 0.34], [0.0071, -0.25], [0.0148, 0.20], [0.0245, -0.14]]
      : [[0.0040, 0.32], [0.0079, 0.23], [0.0164, -0.18], [0.0272, 0.13]];
    for (const [sec, g] of taps) {
      const idx = Math.round(sec * scale * sr);
      if (idx < len) d[idx] += g;
    }
  }
  return buf;
}

// Yumuşak çıkış tavan sınırlayıcısı (tepe değeri kesinlikle < 0.95, sert dijital kırpma yok)
export function makeSafetyLimiterCurve(n = 1024) {
  const curve = new Float32Array(n);
  const k = 1.06;
  const norm = 0.95 / Math.tanh(k);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * k) * norm;
  }
  return curve;
}

// AudioWorklet kayıt yardımcısı (aynı isimle çoklu yüklemeyi önler, ScriptProcessor yedeği)
export async function createWorkletOrFallback(ctx, cls, procName, opts) {
  if (ctx.audioWorklet && typeof Blob !== 'undefined') {
    try {
      const safeName = procName.replace(/[^a-zA-Z0-9_]/g, '_') + '_Processor';
      // `export class Foo` -> `class Foo` (Worklet global kapsamı için)
      const clsSrc = cls.toString().replace(/^export\s+/, '');
      const code = `${clsSrc}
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
