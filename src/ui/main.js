import { $ } from './dom.js';
import { initLayout } from './layout.js';
import { initConsole } from './console.js';
import { initView } from './view.js';
import { initCharts } from './charts.js';
import { initFps } from './fps.js';
import { createAudio } from '../audio.js';

const q = new URLSearchParams(location.search);
if (q.get('theme')) document.documentElement.dataset.theme = q.get('theme');
document.body.classList.add('booting');
let app = null;
const layout = initLayout(() => app);
const bar = $('#loadbar'), msg = $('#loadmsg');
const NAMES = { block: 'Blok ve karter', crank: 'Krank ve pistonlar', timing: 'Zincir ve supaplar', mgu: 'MGU-K ve volan', heads: 'Silindir kafaları', air: 'Turbolar ve emme' };

async function boot() {
  msg.textContent = 'Grafik kütüphanesi yükleniyor'; bar.value = .04;
  const [{ createApp }, { createFx }] = await Promise.all([import('../app.js'), import('../fx.js')]);
  bar.value = .12;
  const storeGet = k => { try { return localStorage.getItem(k); } catch { return null; } };
  const studio = q.get('studio') || storeGet('sf90-studio') || 'giallo';
  const quality = q.get('quality') || storeGet('sf90-quality') || (q.get('shot') ? 'ultra' : 'auto');
  const audioMode = q.get('audio') || storeGet('sf90-audio') || 'gercek';
  const opt = {
    studio,
    quality,
    onProgress: (f, m) => { bar.value = .12 + f * .86; msg.textContent = m ? `${NAMES[m] || m} kuruluyor` : 'Sahne hazırlanıyor'; },
  };
  if (q.get('mods')) opt.mods = q.get('mods').split(',');
  if (q.get('shot')) { opt.preserve = true; opt.pixelRatio = q.get('pr') ? +q.get('pr') : 1; }
  const a = await createApp($('#stage'), opt);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced) a.st.paused = true;
  const audio = createAudio(), fx = createFx(a);
  if (audioMode !== 'gercek') audio.setMode(audioMode);
  app = window.app = a;
  const consoleUI = initConsole(a, audio), view = initView(a, fx, audio), charts = initCharts(a);
  a.on('view', id => { document.body.dataset.view = typeof id === 'string' ? id : 'kesit'; });
  if (reduced) consoleUI.setPause(true);
  a.on('tick', dt => fx.update(dt)); // çizimden hemen önce: alev ve akış aynı karede
  layout.fit(); a.setView('genel', false); fx.update(0); a.render();
  a.kaliteBul();
  const fps = initFps(a, q.get('fps'));
  $('#loading').hidden = true; document.body.classList.remove('booting');
  if (a.errors.length) { const p = document.createElement('p'); p.className = 'warn'; p.setAttribute('role', 'status'); p.textContent = `Bazı parçalar yüklenemedi (${a.errors.map(e => NAMES[e.split(':')[0]] || e.split(':')[0]).join(', ')}). Sayfayı yenilemeyi dene.`; document.body.append(p); }

  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target, typing = t.matches?.('input[type=search], input[type=text], textarea') || t.isContentEditable;
    if (e.key === 'Escape') { view.select(null); return; }
    if (typing) return;
    if (e.key === ' ' && !t.closest?.('button, input, [role=button]')) { e.preventDefault(); consoleUI.togglePause(); }
    else if (/^[1-8]$/.test(e.key)) view.go(view.viewIds[e.key - 1]);
    else if (!e.repeat && (e.key === 'e' || e.key === 'E' || (e.key === 'ArrowUp' && !t.matches?.('input[type=range]')))) {
      if (e.key === 'ArrowUp') e.preventDefault();
      a.st.shiftUp(); consoleUI.syncGear();
    } else if (!e.repeat && (e.key === 'q' || e.key === 'Q' || (e.key === 'ArrowDown' && !t.matches?.('input[type=range]')))) {
      if (e.key === 'ArrowDown') e.preventDefault();
      a.st.shiftDown(); consoleUI.syncGear();
    } else if (!e.repeat && (e.key === 'g' || e.key === 'G')) {
      a.st.setGearMode(a.st.gearMode === 'auto' ? 'manual' : 'auto'); consoleUI.syncGear();
    }
  });

  // döngü
  let prev = 0, acc = 1, raf = 0, frames = 0;
  const loop = now => {
    raf = requestAnimationFrame(loop);
    const dt = prev ? Math.min(.05, (now - prev) / 1000) : .016; prev = now;
    a.tick(dt); fps.kare(now); consoleUI.frame(); charts.frame(); audio.update(a.st, dt, a.getAcousticView());
    if ((acc += dt) > .066) { acc = 0; consoleUI.update(); charts.update(); }
    if (++frames === 2) {
      window.READY = true;
      if (q.get('shot')) cancelAnimationFrame(raf);
      else setTimeout(() => audio.prefetch(), 1500);
    }
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; audio.suspend(); } else if (!raf) { prev = 0; a.invalidate(); raf = requestAnimationFrame(loop); audio.resume(); } });
  raf = requestAnimationFrame(loop);

  // geliştirme ve ekran görüntüsü parametreleri
  if (q.get('mode')) a.setMode(q.get('mode'));
  if (q.get('tab')) layout.show(q.get('tab'));
  if (q.get('part')) view.select(a.registry.find(r => r.id === q.get('part')) || a.registry[0]);
  if (q.get('theta')) { consoleUI.setPause(true); a.st.theta = +q.get('theta'); a.st.refresh(); }
}
boot().catch(e => { console.error(e); document.body.classList.add('failed'); $('#loadtitle').textContent = 'Motor açılamadı'; bar.hidden = true; msg.textContent = `Tarayıcında WebGL açık olmalı. Sayfayı yenileyip tekrar dene. Hata: ${e.message}`; });
