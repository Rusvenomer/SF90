// Ferrari SF90 Stradale (F154 FA) — v6 Stok Egzoz, GPF & 8-DCT Faz-Kilitli Gerçek Motor Ses Sistemi
// Varsayılan kip ('gercek'): CC BY 3.0 gerçek Ferrari SF90 kayıtlarından fabrika çıkışı (stok) SF90 Stradale
// akustik profiline eşitlenmiş, 4-zamanlı faz-kilitli çift banka (915->7350 d/d WOT + 915->6300 d/d motor freni),
// AudioWorklet içi kesintisiz 1.80 s marş->rölanti geçişi, gerçek 8-DCT vites büyütme/küçültme tekilleri ve ECU rev-match,
// mekanik ECU devir kesici, doğal stok overrun patırtıları, gecikmeli çift IHI turbo diverter ve tam 3B kamera perspektifi.
// Karşılaştırma kipi ('dsp'): stok SF90 + 8-DCT tınılı fiziksel dalga kılavuzu sentezi (SF90PhysicsDSP).
// Lisans ve kaynak bildirimi: assets/audio/ATTRIBUTION.md ve vendor/licenses/audio-CC-BY-3.0-LICENSE.txt

import { S, CYL } from './spec.js';
import { SF90RealEngine } from './ses/realEngine.js';
import { SF90PhysicsDSP } from './ses/physicsDsp.js';
import {
  prepareZoneData,
  prepareOneshotData,
  prepareStartData,
  createAcousticIR,
  makeSafetyLimiterCurve,
  createWorkletOrFallback,
} from './ses/acoustics.js';

export function createAudio() {
  let ctx = null, n = null, on = false, building = null, loading = false;
  let buildingReal = null, buildingDsp = null;
  let syncReal = false, syncDsp = false;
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

  // Tembel (lazy) indirme: sayfa açılışını ağırlaştırmadan ses dosyalarını belleğe alır
  async function fetchAssets() {
    if (cachedManifest) return cachedManifest;
    if (!prefetchPromise) {
      prefetchPromise = (async () => {
        const manifestRes = await fetch('./assets/audio/manifest.json');
        if (!manifestRes.ok) throw new Error('Ses manifestosu yüklenemedi: ' + manifestRes.status);
        const manifest = await manifestRes.json();
        const files = manifest.loops.map(z => z.file);
        if (manifest.oneshots) {
          for (const key of ['start', 'shiftUp', 'shiftDown']) {
            if (manifest.oneshots[key]?.file) files.push(manifest.oneshots[key].file);
          }
        }
        await Promise.all(files.map(async f => {
          const r = await fetch('./assets/audio/' + f);
          if (!r.ok) throw new Error('Ses dosyası yüklenemedi: ' + f);
          cachedRaw.set(f, await r.arrayBuffer());
        }));
        cachedManifest = manifest;
        sourceInfo = manifest;
        return manifest;
      })().catch(e => {
        prefetchPromise = null;
        throw e;
      });
    }
    return prefetchPromise;
  }

  function makeDspOpts(zones, oneshots) {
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
    if (oneshots instanceof Float32Array) {
      opts.startData = oneshots;
    } else if (oneshots) {
      if (oneshots.startData) opts.startData = oneshots.startData;
      if (oneshots.shiftUpData) opts.shiftUpData = oneshots.shiftUpData;
      if (oneshots.shiftDownData) opts.shiftDownData = oneshots.shiftDownData;
    }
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

    const [loopRaw, startRaw, shiftUpRaw, shiftDownRaw] = await Promise.all([
      Promise.all(manifest.loops.map(z => decode(z.file))),
      manifest.oneshots?.start ? decode(manifest.oneshots.start.file) : Promise.resolve(null),
      manifest.oneshots?.shiftUp ? decode(manifest.oneshots.shiftUp.file) : Promise.resolve(null),
      manifest.oneshots?.shiftDown ? decode(manifest.oneshots.shiftDown.file) : Promise.resolve(null),
    ]);

    const zones = loopRaw.map((b, i) => prepareZoneData(b, manifest.loops[i]));
    const oneshots = {
      startData: startRaw ? prepareStartData(startRaw) : null,
      shiftUpData: shiftUpRaw ? prepareOneshotData(shiftUpRaw) : null,
      shiftDownData: shiftDownRaw ? prepareOneshotData(shiftDownRaw) : null,
    };
    const engine = await createWorkletOrFallback(ctx, SF90RealEngine, 'sf90-real-engine-v6', makeDspOpts(zones, oneshots));

    const realBus = makeGain(mode === 'gercek' ? 1 : 0);
    engine.node.connect(realBus);
    realBus.connect(masterBus);

    real = { realBus, engine };
    readyReal = true;
  }

  async function buildDspEngine(masterBus, makeGain) {
    const dspBus = makeGain(mode === 'dsp' ? 1 : 0);
    const engine = await createWorkletOrFallback(ctx, SF90PhysicsDSP, 'sf90-physics-v6', makeDspOpts());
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
    const wetGain = makeGain(0.11);
    const wetHp = makeFilt('highpass', 180, 0.7);
    const conv = ctx.createConvolver();
    conv.buffer = createAcousticIR(ctx, lastStudio);

    // Şeffaf tutkal sıkıştırıcı (kulaklık, laptop ve telefon hoparlöründe dinamik ve dolgun)
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -6.0;
    comp.knee.value = 10;
    comp.ratio.value = 3.2;
    comp.attack.value = 0.004;
    comp.release.value = 0.11;

    const safety = ctx.createWaveShaper();
    safety.curve = makeSafetyLimiterCurve();
    safety.oversample = '2x';

    bus.connect(dryGain).connect(master);
    bus.connect(wetHp).connect(conv).connect(wetGain).connect(master);
    master.connect(comp).connect(safety).connect(ctx.destination);
    n = { master, bus, dryGain, wetGain, conv };

    try {
      if (mode === 'gercek') {
        try {
          await ensureModeBuilt('gercek');
        } catch (e) {
          console.warn('Gerçek SF90 kayıtları yüklenemedi, fiziksel DSP kipine geçiliyor:', e);
          mode = 'dsp';
        }
      }
      if (!readyDsp && mode === 'dsp') {
        await ensureModeBuilt('dsp');
      }
    } finally {
      loading = false;
    }
  }

  async function ensureModeBuilt(target) {
    if (!ctx || !n) return;
    const makeGain = v => { const g = ctx.createGain(); g.gain.value = v; return g; };
    if (target === 'gercek' && !readyReal) {
      if (!buildingReal) {
        buildingReal = buildRealEngine(n.bus, makeGain).finally(() => { buildingReal = null; });
      }
      await buildingReal;
    } else if (target === 'dsp' && !readyDsp) {
      if (!buildingDsp) {
        buildingDsp = buildDspEngine(n.bus, makeGain).finally(() => { buildingDsp = null; });
      }
      await buildingDsp;
    }
  }

  function applyStudioAcoustic(view) {
    if (!view || !n) return;
    const studio = view.studio || 'giallo';
    if (studio !== lastStudio) {
      lastStudio = studio;
      n.conv.buffer = createAcousticIR(ctx, studio);
    }
    // Mesafe arttıkça erken yansıma/stüdyo oranı gerçekçi biçimde büyür
    const distNorm = clamp((view.distance - 4) / 28, 0, 1);
    const baseWet = studio === 'showroom' ? 0.15 : studio === 'atolye' ? 0.08 : 0.11;
    set(n.wetGain.gain, baseWet + distNorm * 0.22, 0.08, 0.002);
    set(n.dryGain.gain, 0.94 - distNorm * 0.16, 0.08, 0.002);
  }

  // Sıfır kare-başına çöp oluşturmayan sabit mesaj nesneleri
  const realMsg = {
    rpm: 0, load: 0, throttle: 0, boost: 0, turboRpm: 0,
    running: false, limiter: false,
    gear: 1, speedKmh: 0, shiftDir: 0, shiftProgress: 0,
    shiftCut: 0, shiftBlip: 0, shiftIntensity: 0, shiftEventId: 0, shiftFrom: 1, shiftTo: 1,
    exhaustFacing: 0.85, topFacing: 0.15, distance: 8.5, closeness: 0.8, cutaway: 0, pan: 0,
    sync: false,
  };
  const dspMsg = {
    rpm: 0, load: 0, throttle: 0, boost: 0, turboRpm: 0,
    vvtE: 0, vvtI: 0, pEvo: 2.8, running: false, limiter: false,
    gear: 1, speedKmh: 0, shiftDir: 0, shiftProgress: 0,
    shiftCut: 0, shiftBlip: 0, shiftIntensity: 0, shiftEventId: 0, shiftFrom: 1, shiftTo: 1,
    exhaustFacing: 0.85, topFacing: 0.15, distance: 8.5, closeness: 0.8, cutaway: 0, pan: 0,
    sync: false,
  };

  function updateReal(st, dt, view) {
    if (!real) return;
    const dist = view ? clamp(view.distance, 2, 40) : 8.5;
    realMsg.rpm = Math.max(0, st.rpm);
    realMsg.load = clamp(st.load, 0, 1);
    realMsg.throttle = clamp(st.throttle, 0, 1);
    realMsg.boost = st.boost;
    realMsg.turboRpm = st.turboRpm;
    realMsg.running = !!st.running;
    realMsg.limiter = !!st.limiter;
    realMsg.gear = st.gear | 0;
    realMsg.speedKmh = Number.isFinite(st.speedKmh) ? clamp(st.speedKmh, 0, 400) : 0;
    realMsg.shiftDir = st.shiftDir | 0;
    realMsg.shiftProgress = clamp(st.shiftProgress || 0, 0, 1);
    realMsg.shiftCut = clamp(st.shiftCut || 0, 0, 1);
    realMsg.shiftBlip = clamp(st.shiftBlip || 0, 0, 1);
    realMsg.shiftIntensity = clamp(st.shiftIntensity || 0, 0, 1);
    realMsg.shiftEventId = st.shiftEventId | 0;
    realMsg.shiftFrom = st.shiftFrom | 0;
    realMsg.shiftTo = st.shiftTo | 0;
    realMsg.exhaustFacing = view ? clamp(view.exhaustFacing, 0, 1) : 0.85;
    realMsg.topFacing = view ? clamp(view.topFacing ?? 0.15, 0, 1) : 0.15;
    realMsg.distance = dist;
    realMsg.closeness = clamp(1 - (dist - 3) / 30, 0, 1);
    realMsg.cutaway = view && view.mode !== 'tam' ? 1 : 0;
    realMsg.pan = view ? clamp(view.pan, -0.35, 0.35) : 0;
    realMsg.sync = syncReal;
    syncReal = false;
    real.engine.post(realMsg);
  }

  function updateDsp(st, view) {
    if (!dsp) return;
    const dist = view ? clamp(view.distance, 2, 40) : 8.5;
    const load = clamp(st.load, 0, 1);
    dspMsg.rpm = Math.max(0, st.rpm);
    dspMsg.load = load;
    dspMsg.throttle = clamp(st.throttle, 0, 1);
    dspMsg.boost = st.boost;
    dspMsg.turboRpm = st.turboRpm;
    dspMsg.vvtE = st.vvtE;
    dspMsg.vvtI = st.vvtI;
    dspMsg.pEvo = st.cyc && st.cyc.p ? st.cyc.p[S.VT.EVO] : (2.8 + 7.2 * load * (1 + 0.45 * st.boost));
    dspMsg.running = !!st.running;
    dspMsg.limiter = !!st.limiter;
    dspMsg.gear = st.gear | 0;
    dspMsg.speedKmh = Number.isFinite(st.speedKmh) ? clamp(st.speedKmh, 0, 400) : 0;
    dspMsg.shiftDir = st.shiftDir | 0;
    dspMsg.shiftProgress = clamp(st.shiftProgress || 0, 0, 1);
    dspMsg.shiftCut = clamp(st.shiftCut || 0, 0, 1);
    dspMsg.shiftBlip = clamp(st.shiftBlip || 0, 0, 1);
    dspMsg.shiftIntensity = clamp(st.shiftIntensity || 0, 0, 1);
    dspMsg.shiftEventId = st.shiftEventId | 0;
    dspMsg.shiftFrom = st.shiftFrom | 0;
    dspMsg.shiftTo = st.shiftTo | 0;
    dspMsg.exhaustFacing = view ? clamp(view.exhaustFacing, 0, 1) : 0.85;
    dspMsg.topFacing = view ? clamp(view.topFacing ?? 0.15, 0, 1) : 0.15;
    dspMsg.distance = dist;
    dspMsg.closeness = clamp(1 - (dist - 3) / 30, 0, 1);
    dspMsg.cutaway = view && view.mode !== 'tam' ? 1 : 0;
    dspMsg.pan = view ? clamp(view.pan, -0.35, 0.35) : 0;
    dspMsg.sync = syncDsp;
    syncDsp = false;
    dsp.postState(dspMsg);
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
      syncReal = true;
      syncDsp = true;
      if (real) set(real.realBus.gain, mode === 'gercek' ? 1 : 0, 0.06, 0.002);
      if (dsp) set(dsp.dspBus.gain, mode === 'dsp' ? 1 : 0, 0.06, 0.002);
      return mode;
    },
    async toggle() {
      try {
        if (!ctx) {
          if (!building) building = build().catch(e => { building = null; throw e; });
          await building;
        }
        on = !on;
        if (on) {
          syncReal = true;
          syncDsp = true;
          await ctx.resume();
          set(n.master.gain, 0.90, 0.06, 0.002);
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
