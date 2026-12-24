// Düz krank V8 sesi. Bir çevrimlik darbeleri içeren döngü tamponları devre göre playbackRate ile çalınır (AudioWorklet gerekmez).
import { S, CYL } from './spec.js';
const REFS = [1300, 3000, 6500];

function engineBuffer(ctx, ref) {
  const sr = ctx.sampleRate, cycle = 120 / ref, cycles = Math.max(4, Math.round(1.6 / cycle)), len = Math.round(cycles * cycle * sr);
  const buf = ctx.createBuffer(2, len, sr), L = buf.getChannelData(0), R = buf.getChannelData(1);
  let seed = ref; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const amp = [1, .9, .95, 1.06, .93, 1.04, .88, 1];
  const period = cycle / 8;
  for (let c = 0; c < cycles; c++) for (let k = 0; k < 8; k++) {
    const n = S.FIRE_ORDER[k], bank = CYL[n - 1].bank; // her bankada darbeler 180° aralıklı
    const t0 = Math.round((c * cycle + k * period + (rnd() - .5) * period * .04) * sr);
    const a = amp[n - 1] * (.93 + rnd() * .14), f1 = bank ? 132 : 118, f2 = bank ? 395 : 342, tau = Math.min(.011, period * 1.3), dur = Math.round(tau * 5 * sr);
    let lp = 0;
    for (let i = 0; i < dur; i++) {
      const t = i / sr, env = Math.exp(-t / tau) * Math.min(1, t / .0004);
      lp += (rnd() * 2 - 1 - lp) * .35;
      const v = a * env * (Math.sin(2 * Math.PI * f1 * t) + .55 * Math.sin(2 * Math.PI * f2 * t) + .3 * Math.sin(2 * Math.PI * 980 * t) * Math.exp(-t / .002) + lp * .9 * Math.exp(-t / .0035));
      const j = (t0 + i + len) % len;
      L[j] += v * (bank ? .6 : 1); R[j] += v * (bank ? 1 : .6);
    }
  }
  let peak = 0; for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  for (let i = 0; i < len; i++) { L[i] *= .9 / peak; R[i] *= .9 / peak; }
  return buf;
}

export function createAudio() {
  let ctx = null, n = null, on = false, prevLoad = 0, cool = 0, jit = 0;
  const set = (p, v, tc = .03) => p.setTargetAtTime(v, ctx.currentTime, tc);
  function build() {
    const AC = window.AudioContext || window.webkitAudioContext; ctx = new AC();
    const gain = v => { const g = ctx.createGain(); g.gain.value = v; return g; };
    const filt = (type, f, q = .7, g = 0) => { const x = ctx.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q; x.gain.value = g; return x; };
    const master = gain(0), comp = ctx.createDynamicsCompressor(); master.connect(comp).connect(ctx.destination);
    const drive = gain(.9), shaper = ctx.createWaveShaper(), curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; curve[i] = Math.tanh(2.2 * x) / Math.tanh(2.2); }
    shaper.curve = curve;
    const low = filt('lowpass', 1400, .8), body = filt('peaking', 180, 1, 5), rasp = filt('peaking', 1100, 1.2, 3), hp = filt('highpass', 45), eng = gain(.4);
    drive.connect(shaper).connect(hp).connect(body).connect(rasp).connect(low).connect(eng).connect(master);
    const loops = REFS.map(ref => { const s = ctx.createBufferSource(); s.buffer = engineBuffer(ctx, ref); s.loop = true; const g = gain(0); s.connect(g).connect(drive); return { ref, s, g }; });
    const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const hiss = (type, f, q) => { const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true; const flt = filt(type, f, q), g = gain(0); s.connect(flt).connect(g).connect(master); s.start(); return { f: flt, g }; };
    const osc = ctx.createOscillator(), whistle = gain(0); osc.type = 'sine'; osc.connect(whistle).connect(master); osc.start();
    const t = ctx.currentTime + .02; loops.forEach(l => l.s.start(t));
    n = { master, drive, low, rasp, eng, loops, osc, whistle, air: hiss('bandpass', 3000, 5), intake: hiss('lowpass', 500, .7), gate: hiss('bandpass', 2400, 1.1) };
  }
  return {
    get enabled() { return on; },
    async toggle() { // yalnız tıklamadan çağrılır
      try {
        if (!ctx) build();
        on = !on;
        if (on) { await ctx.resume(); set(n.master.gain, .55, .08); }
        else { set(n.master.gain, 0, .04); setTimeout(() => { if (!on) ctx.suspend(); }, 250); }
        return on;
      } catch (e) { console.warn('ses açılamadı', e); return null; }
    },
    suspend() { if (on) ctx.suspend(); },
    resume() { if (on) ctx.resume(); },
    update(st, dt) { // ses gerçek devirde; ağır çekimden bağımsız
      if (!on) return;
      const rpm = Math.max(60, st.rpm), load = st.load, alive = Math.min(1, st.rpm / 500);
      jit += ((Math.random() - .5) - jit * .5) * Math.min(1, dt * 12);
      const rough = Math.max(0, 1 - (rpm - 900) / 900), r = rpm * (1 + jit * .06 * Math.min(1, rough));
      const x = Math.log(Math.min(REFS[2], Math.max(REFS[0], rpm)));
      n.loops.forEach((l, i) => {
        set(l.s.playbackRate, r / l.ref, .025);
        const here = Math.log(l.ref), other = Math.log(REFS[x > here ? i + 1 : i - 1] ?? l.ref);
        const w = other === here ? 1 : Math.max(0, 1 - Math.abs(x - here) / Math.abs(other - here));
        set(l.g.gain, Math.sin(w * Math.PI / 2), .05);
      });
      set(n.drive.gain, .55 + load * .9);
      set(n.low.frequency, 500 + rpm * (.18 + .5 * load));
      set(n.rasp.gain, 1 + 8 * load * rpm / S.REDLINE);
      set(n.eng.gain, alive * (.28 + .42 * load + .2 * rpm / S.REDLINE) * (st.limiter && Math.random() < .5 ? .3 : 1), st.limiter ? .008 : .03);
      const tf = 700 + st.turboRpm * .03, b = Math.max(0, st.boost) / 1.35;
      set(n.osc.frequency, tf, .06); set(n.air.f.frequency, tf, .06);
      set(n.whistle.gain, alive * .022 * b * b, .08); set(n.air.g.gain, alive * .2 * b * b, .08);
      set(n.intake.g.gain, alive * .06 * load * rpm / S.REDLINE);
      cool -= dt;
      if (prevLoad - load > .06 && st.boost > .45 && cool <= 0) { // gaz kesilince wastegate üflemesi
        const g = n.gate.g.gain, t = ctx.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(0, t); g.linearRampToValueAtTime(.28 * Math.min(1, b), t + .02); g.setTargetAtTime(0, t + .06, .09); cool = .5;
      }
      prevLoad = load;
    },
  };
}
