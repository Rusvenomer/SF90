// Görünüş, kamera, katmanlar, parça listesi, parça bilgisi ve seçme.
import { $, $$, el, text } from './dom.js';
import { OLCU } from '../spec.js';
const GUVEN = { resmi: 'Yayınlanmış veri', cizim: 'Parça çiziminden', foto: 'Fotoğraftan', tahmin: 'Kestirim' };
export const kaliteAdi = app => app.qualities[app.quality].ad + (app.olcek < 1 ? `, %${Math.round(app.olcek * 100)} çözünürlük` : '');
export function initView(app, fx, audio) {
  // Birebir sekmesi: ölçü sicili (spec.js OLCU)
  for (const [ad, deger, g, kaynak] of OLCU) { const li = document.createElement('li'), b = document.createElement('b'); text(b, `${ad}: ${deger}`); li.append(b, ` (${GUVEN[g].toLocaleLowerCase('tr')}). ${kaynak}`); $('#olculer').append(li); }
  // görünüş kipi
  const flow = $('#flow');
  const syncMode = () => { for (const b of $$('#modes button')) b.setAttribute('aria-pressed', b.dataset.mode === app.mode); $('#cutbox').hidden = app.mode !== 'kesit'; fx.setFlow(null); flow.checked = fx.flowOn; };
  app.on('mode', syncMode);
  for (const b of $$('#modes button')) b.addEventListener('click', () => { const was = app.mode; app.setMode(b.dataset.mode); if (app.mode === 'kesit' && was !== 'kesit') cutCam(); else if (was === 'kesit' && app.mode !== 'kesit') go('genel'); });
  for (const b of $$('[data-axis]')) b.addEventListener('click', () => { app.setCut({ axis: b.dataset.axis, pos: b.dataset.axis === 'enine' ? .17 : .5 }); $('#cutr').value = app.cut.pos * 1000; $$('[data-axis]').forEach(x => x.setAttribute('aria-pressed', x === b)); cutCam(); });
  $('#cutr').addEventListener('input', e => app.setCut({ pos: e.target.value / 1000 }));
  flow.addEventListener('change', () => fx.setFlow(flow.checked));
  if (!app.flow) { flow.disabled = true; flow.parentElement.hidden = true; }
  $('#exr').addEventListener('input', e => { app.setExplode(e.target.value / 100); text($('#exv'), '%' + e.target.value); });

  // stüdyo, render kalitesi ve ses kaynağı
  const syncStudio = () => { document.documentElement.dataset.studio = app.studio; for (const b of $$('[data-studio]')) b.setAttribute('aria-pressed', b.dataset.studio === app.studio); };
  const syncQuality = () => { for (const b of $$('[data-quality]')) b.setAttribute('aria-pressed', b.dataset.quality === (app.otoKalite ? 'auto' : app.quality)); text($('#qnow'), app.otoKalite ? `Cihazına göre seçiliyor. Şu an: ${kaliteAdi(app)}.` : 'Elle seçtin; cihaz yavaşlasa da değişmez.'); };
  const syncAudio = () => { if (!audio) return; for (const b of $$('[data-audio]')) b.setAttribute('aria-pressed', b.dataset.audio === audio.mode); };
  for (const b of $$('[data-studio]')) b.addEventListener('click', () => { app.setStudio(b.dataset.studio); try { localStorage.setItem('sf90-studio', app.studio); } catch {} syncStudio(); });
  for (const b of $$('[data-quality]')) b.addEventListener('click', () => { app.setQuality(b.dataset.quality); try { localStorage.setItem('sf90-quality', b.dataset.quality); } catch {} syncQuality(); });
  for (const b of $$('[data-audio]')) b.addEventListener('click', async () => { if (!audio) return; await audio.setMode(b.dataset.audio); try { localStorage.setItem('sf90-audio', audio.mode); } catch {} syncAudio(); });
  app.on('studio', syncStudio);
  app.on('quality', syncQuality);
  syncStudio(); syncQuality(); syncAudio();

  // kamera
  const viewIds = Object.keys(app.views);
  viewIds.forEach((id, i) => { const b = el('button', { type: 'button' }, app.views[id].ad, el('kbd', { textContent: i + 1 })); b.setAttribute('aria-keyshortcuts', String(i + 1)); b.addEventListener('click', () => go(id)); $('#views').append(b); });
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let view = 'genel';
  function cutCam() { app.setView(app.cutViews[app.cut.axis], !reduced.matches); }
  const go = id => { view = id; app.setView(id, !reduced.matches); };

  // katmanlar
  for (const l of Object.values(app.layers)) {
    if (!app.registry.some(r => r.layer === l.id)) continue;
    const c = el('input', { type: 'checkbox', checked: l.visible }); c.addEventListener('change', () => app.setLayer(l.id, c.checked));
    app.on('layers', () => { c.checked = l.visible; });
    $('#layers').append(el('label', { className: 'check' }, c, l.ad));
  }

  // öndeki borular, filtreler ve intercooler: başta gizli, tek düğmeyle
  const hava = $('#hava'), syncHava = () => hava.setAttribute('aria-pressed', app.layers.hava.visible);
  hava.addEventListener('click', () => app.setLayer('hava', !app.layers.hava.visible));
  app.on('layers', syncHava); syncHava();

  // parça listesi
  const parts = new Map(); for (const r of app.registry) if (!parts.has(r.id)) parts.set(r.id, r);
  const fold = s => s.toLocaleLowerCase('tr-TR').replace(/[çğıöşü]/g, c => 'cgiosu'['çğıöşü'.indexOf(c)]);
  const items = [...parts.values()].sort((a, b) => a.ad.localeCompare(b.ad, 'tr')).map(p => {
    const b = el('button', { type: 'button', textContent: p.ad }), li = el('li', {}, b); b.addEventListener('click', () => select(p)); $('#parts').append(li); return { p, b, li, key: fold(p.ad) };
  });
  $('#q').addEventListener('input', e => { const q = fold(e.target.value.trim()); let n = 0; for (const it of items) { it.li.hidden = !it.key.includes(q); n += !it.li.hidden; } text($('#qnote'), n ? 'Modelde bir parçaya dokunarak da seçebilirsin.' : 'Bu adla parça yok. Daha kısa bir sözcük dene.'); });

  // bilgi kartı
  const card = $('#card'), iso = $('#ciso'), back = $('#isoback');
  let sel = null;
  const syncIso = () => { text(iso, sel && app.isolated === sel.id ? 'Tümünü göster' : 'Yalnız bunu göster'); back.hidden = !app.isolated || !card.hidden; };
  function select(p) {
    sel = p; card.hidden = !p; app.highlight(p && app.isolated !== p.id ? p.id : null);
    for (const it of items) it.b.setAttribute('aria-current', !!p && it.p.id === p.id);
    if (p) {
      if (app.isolated && app.isolated !== p.id) app.setIsolate(p.id);
      else if (app.layers[p.layer]?.visible === false) { app.setLayer(p.layer, true); }
      text($('#cname'), p.ad); text($('#cinfo'), p.bilgi || ''); const t = $('#ctag'); t.className = 'tag ' + p.guven; text(t, GUVEN[p.guven] || 'Kestirim');
    }
    syncIso();
  }
  iso.addEventListener('click', () => { const on = app.isolated !== sel.id; app.setIsolate(on ? sel.id : null); app.highlight(on ? null : sel.id); syncIso(); });
  $('#cclose').addEventListener('click', () => select(null));
  back.addEventListener('click', () => { app.setIsolate(null); syncIso(); });

  // tıklayarak ve üstüne gelerek seçme
  const canvas = app.renderer.domElement, tip = $('#tip'), mouse = matchMedia('(hover: hover) and (pointer: fine)');
  let down = null, last = 0, timer = 0, pointers = 0;
  canvas.addEventListener('pointerdown', e => { pointers++; down = pointers === 1 && e.button === 0 ? [e.clientX, e.clientY] : null; tip.hidden = true; });
  addEventListener('pointercancel', () => { pointers = 0; down = null; });
  addEventListener('pointerup', e => { pointers = Math.max(0, pointers - 1); if (e.target !== canvas || !down) return; const moved = Math.hypot(e.clientX - down[0], e.clientY - down[1]); down = null; if (moved < 7) select(app.pick(e.clientX, e.clientY)?.part || null); });
  const hover = (x, y) => { last = performance.now(); if (down) return; const p = app.pick(x, y)?.part; tip.hidden = !p; canvas.style.cursor = p ? 'pointer' : ''; if (p) { text(tip, p.ad); tip.style.left = Math.min(x + 14, innerWidth - tip.offsetWidth - 8) + 'px'; tip.style.top = y + 16 + 'px'; } };
  canvas.addEventListener('pointermove', e => { if (!mouse.matches || e.buttons || e.pointerType !== 'mouse') { tip.hidden = true; return; } clearTimeout(timer); const wait = 85 - (performance.now() - last); if (wait <= 0) hover(e.clientX, e.clientY); else timer = setTimeout(hover, wait, e.clientX, e.clientY); });
  canvas.addEventListener('pointerleave', () => { clearTimeout(timer); tip.hidden = true; });

  syncMode();
  return { select, go, viewIds, get view() { return view; }, syncFlow() { flow.checked = fx.flowOn; } };
}
