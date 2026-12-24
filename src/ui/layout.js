// Sekmeler, dar ekran çekmecesi ve motoru panellerin örtmediği alana oturtma.
import { $, $$, text, store } from './dom.js';
export function initLayout(getApp) {
  const narrow = matchMedia('(max-width: 820px)'), root = document.documentElement, body = document.body;
  const tabs = $$('#tabs button'), panel = $('#panel'), btn = $('#panelbtn'), cons = $('#console'), gauge = $('#gauge');
  let tab = 'gorunus', open = store.get('sf90-panel') !== '0';

  const show = t => { tab = t; for (const b of tabs) { const on = b.dataset.tab === t; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; $('#p-' + b.dataset.tab).hidden = !on; } };
  const setOpen = v => { open = v; body.classList.toggle('closed', !v); btn.setAttribute('aria-expanded', v); text(btn, v ? 'Paneli kapat' : 'Paneli aç'); fit(); };
  tabs.forEach((b, i) => {
    b.id = 'tab-' + b.dataset.tab; b.setAttribute('aria-controls', 'p-' + b.dataset.tab); $('#p-' + b.dataset.tab).setAttribute('aria-labelledby', b.id);
    b.addEventListener('click', () => { if (narrow.matches && open && tab === b.dataset.tab) setOpen(false); else { show(b.dataset.tab); if (!open) setOpen(true); else fit(); } });
    b.addEventListener('keydown', e => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!d) return; e.preventDefault(); let j = i; do j = (j + d + tabs.length) % tabs.length; while (!tabs[j].offsetParent); tabs[j].focus(); show(tabs[j].dataset.tab); });
  });
  btn.addEventListener('click', () => { setOpen(!open); store.set('sf90-panel', open ? '1' : '0'); });

  function arrange() {
    if (narrow.matches) { $('#p-surus').append(cons); body.append(gauge); $('.drive').insertBefore($('#pause'), $('#sound')); show('surus'); setOpen(true); }
    else { $('.crank').prepend($('#pause')); cons.prepend(gauge); body.insertBefore(cons, panel); show(tab === 'surus' ? 'gorunus' : tab); setOpen(store.get('sf90-panel') !== '0'); }
  }

  let lastKind = '';
  function fit() {
    const W = innerWidth, H = innerHeight, n = narrow.matches;
    const ch = n ? 0 : cons.offsetHeight, pw = !n && open ? panel.offsetWidth : 0, ph = n ? panel.offsetHeight : 0;
    root.style.setProperty('--ch', ch + 'px'); root.style.setProperty('--pw', pw + 'px'); root.style.setProperty('--ph', ph + 'px');
    const app = getApp(); if (!app) return;
    app.resize();
    const top = n ? 112 : 24, bottom = n ? ph : ch, freeW = W - pw, freeH = Math.max(160, H - top - bottom), cam = app.camera;
    // app.setView dikey ekranda uzaklığı en boy oranına göre zaten artırır; burada yalnız boş alana sığdırılır.
    const fitW = W / H < 1 ? .68 : freeW / H * .68;
    const fitH = freeH / (W / H < 1 ? W * 1.08 : H) * .92;
    cam.zoom = Math.max(.4, Math.min(1.05, fitW, fitH));
    cam.setViewOffset(W, H, pw / 2, H / 2 - (top + freeH / 2), W, H);
    const kind = (W / H < 1 ? 'p' : 'l') + Math.round(Math.min(1.4, W / H) * 5);
    if (lastKind && kind !== lastKind) app.setView(body.dataset.view || 'genel', false);
    lastKind = kind; app.render();
  }
  narrow.addEventListener('change', arrange);
  new ResizeObserver(() => fit()).observe(root);
  new ResizeObserver(() => fit()).observe(cons);
  arrange();
  return { fit, show: t => { show(t); setOpen(true); }, get tab() { return tab; } };
}
