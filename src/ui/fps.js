// FPS göstergesi: varsayılan kapalı, Görünüş sekmesindeki kutu ya da ?fps=1 ile açılır. Yalnız gerçekten çizilen kareler sayılır.
import { $, text, num, store } from './dom.js';
import { kaliteAdi } from './view.js';
export function initFps(app, zorla) {
  const kutu = $('#fps'), dugme = $('#fpson');
  let acik = false, t0 = 0, k0 = 0;
  const ac = v => { acik = v; kutu.hidden = !v; dugme.checked = v; t0 = 0; };
  dugme.addEventListener('change', () => { ac(dugme.checked); store.set('sf90-fps', acik ? '1' : '0'); });
  ac(zorla ? zorla === '1' : store.get('sf90-fps') === '1');
  return {
    kare(now) {
      if (!acik) return;
      if (!t0) { t0 = now; k0 = app.kare; return; }
      const s = now - t0; if (s < 500) return;
      const n = app.kare - k0, kal = `${kaliteAdi(app)}${app.otoKalite ? ' (otomatik)' : ''}`; t0 = now; k0 = app.kare;
      text($('#fpsn'), String(Math.round(n * 1000 / s)));
      text($('#fpst'), (n ? `${num(s / n, 1)} ms, ${app.renderer.info.render.calls} çizim` : 'Duruyor, yeni kare gerekmiyor') + `\n${kal}`);
    },
  };
}
