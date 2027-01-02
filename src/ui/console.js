// Sürüş kumandaları: gaz, 8 ileri F1 DCT vites, devir, yük, zaman ölçeği, duraklatma, krank açısı, ses.
import { $, text, num } from './dom.js';
export function initConsole(app, audio) {
  const st = app.st, rpmr = $('#rpmr'), loadr = $('#loadr'), tsr = $('#tsr'), thr = $('#thr'), gas = $('#gas'), run = $('#run'), pause = $('#pause'), sound = $('#sound'), fill = $('#rpmfill');
  const gearEl = $('#gear'), speedEl = $('#speed'), gearDown = $('#gearDown'), gearUp = $('#gearUp'), gearMode = $('#gearMode');
  let held = false, dragRpm = false, scrub = false;

  const gasOn = () => { if (held) return; held = true; gas.classList.add('down'); if (!st.running) { st.running = true; syncRun(); } st.mode = st.gear === 0 ? 'free' : 'drive'; st.throttle = 1; };
  const gasOff = () => { if (!held) return; held = false; gas.classList.remove('down'); st.throttle = 0; };
  gas.addEventListener('pointerdown', e => { e.preventDefault(); gas.focus(); try { gas.setPointerCapture(e.pointerId); } catch { /* yoksay */ } gasOn(); });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) gas.addEventListener(ev, gasOff);
  gas.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); gasOn(); } });
  gas.addEventListener('keyup', e => { if (e.key === ' ' || e.key === 'Enter') gasOff(); });
  gas.addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('blur', gasOff);

  const dyno = () => { st.mode = 'dyno'; st.rpmTarget = +rpmr.value; st.throttle = loadr.value / 100; };
  rpmr.addEventListener('input', () => { dragRpm = true; dyno(); text($('#rpmv'), rpmr.value + ' d/d'); });
  rpmr.addEventListener('change', () => { dragRpm = false; });
  loadr.addEventListener('input', () => { if (st.mode !== 'dyno') rpmr.value = Math.round(st.rpm / 50) * 50; dyno(); text($('#loadv'), '%' + loadr.value); });

  const syncRun = () => text(run, st.running ? 'Durdur' : 'Çalıştır');
  run.addEventListener('click', () => { st.running = !st.running; if (st.running && st.mode !== 'dyno') st.throttle = 0; syncRun(); });

  let lastGear = -1, lastGearMode = '', lastEventId = st.shiftEventId, shiftFlashUntil = 0, lastShiftCls = false, lastBlockedCls = false, lastSpeed = -1;
  const syncGear = () => {
    if (st.gear !== lastGear) {
      lastGear = st.gear;
      text(gearEl, st.gear === 0 ? 'N' : String(st.gear));
      gearEl.classList.toggle('neutral', st.gear === 0);
      gearDown.disabled = st.gear <= 0;
      gearUp.disabled = st.gear >= 8;
    }
    if (st.gearMode !== lastGearMode) {
      lastGearMode = st.gearMode;
      const auto = st.gearMode === 'auto';
      gearMode.setAttribute('aria-pressed', auto);
      text(gearMode, auto ? 'Oto DCT' : 'Manuel');
    }
    if (st.shiftEventId !== lastEventId) {
      lastEventId = st.shiftEventId;
      shiftFlashUntil = performance.now() + 140;
    }
    const blocked = st.shiftBlocked > 0;
    if (blocked !== lastBlockedCls) {
      lastBlockedCls = blocked;
      gearEl.classList.toggle('blocked', blocked);
    }
    const shifting = !blocked && (st.shiftDir !== 0 || performance.now() < shiftFlashUntil);
    if (shifting !== lastShiftCls) {
      lastShiftCls = shifting;
      gearEl.classList.toggle('shift', shifting);
    }
    const spd = Math.round(st.speedKmh);
    if (spd !== lastSpeed) {
      lastSpeed = spd;
      text(speedEl, String(spd));
    }
  };
  gearUp.addEventListener('click', () => { st.shiftUp(); syncGear(); });
  gearDown.addEventListener('click', () => { st.shiftDown(); syncGear(); });
  gearMode.addEventListener('click', () => { st.setGearMode(st.gearMode === 'auto' ? 'manual' : 'auto'); syncGear(); });
  syncGear();

  const setTs = () => { st.timeScale = 2000 ** (tsr.value / 1000 - 1); const d = 1 / st.timeScale; text($('#tsv'), d < 1.02 ? 'gerçek hız' : `1/${num(d < 10 ? +d.toFixed(1) : Math.round(d), d < 10 && d % 1 > .05 ? 1 : 0)} hız`); };
  tsr.value = Math.round((1 + Math.log(1 / 120) / Math.log(2000)) * 1000); setTs(); tsr.addEventListener('input', setTs); st.timeScale = 1 / 120; text($('#tsv'), '1/120 hız');

  const setPause = p => { st.paused = p; pause.setAttribute('aria-pressed', p); text(pause, p ? 'Devam et' : 'Duraklat'); };
  pause.addEventListener('click', () => setPause(!st.paused));
  thr.addEventListener('input', () => { scrub = true; if (!st.paused) setPause(true); st.theta = +thr.value % 720; st.refresh(); app.syncParts(); text($('#thv'), thr.value + '°'); });
  thr.addEventListener('change', () => { scrub = false; });

  let busy = false;
  sound.addEventListener('click', async () => {
    if (busy) return;
    busy = true;
    if (!audio.ready && !audio.enabled) text(sound, 'Ses yükleniyor…');
    const on = await audio.toggle();
    busy = false;
    sound.setAttribute('aria-pressed', on);
    text(sound, on === null ? 'Ses yok' : on ? 'Ses açık' : 'Ses kapalı');
    if (on === null) sound.disabled = true;
    document.querySelectorAll('[data-audio]').forEach(b => b.setAttribute('aria-pressed', b.dataset.audio === audio.mode));
  });

  let lastBarScale = -1, lastHot = null;
  return {
    togglePause: () => setPause(!st.paused), setPause, syncGear,
    frame() {
      const s = Math.min(1, st.rpm / 8000);
      if (Math.abs(s - lastBarScale) >= 0.0005) {
        lastBarScale = s;
        fill.style.transform = `scaleX(${s})`;
      }
      const hot = st.rpm > 7500;
      if (hot !== lastHot) {
        lastHot = hot;
        fill.classList.toggle('hot', hot);
      }
      syncGear();
    },
    update() {
      const r = String(Math.round(st.rpm / 10) * 10); text($('#rpm'), r);
      const live = st.mode !== 'dyno';
      if (live && !dragRpm) rpmr.value = st.rpm;
      text($('#rpmv'), (live ? r : rpmr.value) + ' d/d');
      const l = live ? Math.round(st.load * 100) : +loadr.value;
      if (live) loadr.value = l;
      text($('#loadv'), '%' + l);
      if (!scrub) thr.value = Math.round(st.theta);
      text($('#thv'), Math.round(st.theta) + '°');
    },
  };
}
