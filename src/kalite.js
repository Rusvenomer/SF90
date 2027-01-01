// Cihaza göre kalite: açılışta ölçülen gerçek kare süresi + çalışırken yavaş uyum. Kart adı yalnız ipucudur, gizli olabilir.

// 'auto' basamakları: iyiden hafife. s = çözünürlük ölçeği
export const KADEMELER = [
  { q: 'ultra', s: 1 }, { q: 'yuksek', s: 1 }, { q: 'yuksek', s: 0.85 }, { q: 'yuksek', s: 0.72 }, { q: 'performans', s: 1 }, { q: 'performans', s: 0.8 },
];

export function cihazBilgisi(renderer) {
  let ad = '';
  try {
    const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
    ad = String((ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || '');
  } catch { /* ad gizli */ }
  const dokunmatik = (navigator.maxTouchPoints || 0) > 0 && matchMedia('(pointer: coarse)').matches;
  return {
    ad, dokunmatik,
    yazilim: /swiftshader|llvmpipe|software|mesa offscreen|basic render/i.test(ad),
    tumlesik: /intel(?!.*\barc\b.*\b[ab]\d{3})/i.test(ad) || /radeon(?!.*\b(rx \d{3,4}|pro)\b).*graphics|radeon\D*\d{3}m\b/i.test(ad),
    // Karo tabanlı kartlar (Apple, telefonlar) örtülen pikseli kendileri eler: ön derinlik geçişi onlara yalnız yük olur
    karolu: dokunmatik || /apple|mali|adreno|powervr/i.test(ad),
  };
}

// i basamağının j'ye göre beklenen süresi: dörtte biri sabit (köşe, işlemci), kalanı piksel sayısı x kalite payı
const PAY = { ultra: 1, yuksek: 0.72, performans: 0.45 };
export function tahmin(ms, i, j, dpr, maxDpr) {
  const y = k => { const { q, s } = KADEMELER[k]; return (Math.min(dpr, maxDpr[q]) * s) ** 2 * PAY[q]; };
  return ms * (0.25 + 0.75 * y(j) / y(i));
}

// Açılış: `ms`, 1. basamakta (Yüksek) ölçülen süre. Kare bütçesinin yarısından biraz fazlasına sığan en iyi basamak.
// Tümleşik kart ve dokunmatik cihaz Ultra'yı ancak çok bol payla alır (ısınma ve pil); açılışta Performans'a inilmez, gerekirse uyum indirir.
export function ilkKademe(ms, { tumlesik, dokunmatik }, tah) {
  if (tah(ms, 1, 0) < (tumlesik || dokunmatik ? 6 : 10.5)) return 0;
  for (let j = 1; j < 3; j++) if (tah(ms, 1, j) < 12) return j;
  return tah(ms, 1, 3) < 26 ? 3 : 4;
}

const PENCERE = 48, AGIR = 20.5, AKICI = 17.8, HEDEF = 13, CIKIS = 9.5;
// Çalışırken uyum. Kare aralığı (ms) ile karar ararız, sonda() ile (gerçek kare süresi) doğrularız:
//  - Yavaşsa ve yavaşlık bizim çizimimizdense basamak iner; o görünüşte bir üst basamak artık denenmez (salınım olmaz).
//  - Aralık uzun ama sonda kısaysa (pil tasarrufu 30 Hz, başka yük) kaliteye dokunulmaz: düşürmek bir şey kazandırmaz.
//  - Akıcıysa ara sıra sonda yapılır; bir üst basamak bol payla sığıyorsa tek basamak çıkılır, sığmıyorsa denemeler seyrelir.
export function createUyum({ kademe, git, sonda, tah, enIyi = 0 }) {
  let L = [], bekle = 60, agir = 0, iyi = 0, aralik = 5, mod = '';
  const tavan = new Map(), sinir = () => Math.max(enIyi, tavan.get(mod) || 0), son = KADEMELER.length - 1;
  const degis = j => { L = []; agir = iyi = 0; bekle = 24; git(j); };
  return {
    sifirla() { L = []; agir = iyi = 0; aralik = 5; bekle = 60; tavan.clear(); },
    kare(ms, cizildi, m) {
      if (m !== mod) { mod = m; L = []; agir = iyi = 0; bekle = 24; if (kademe() < sinir()) degis(sinir()); return; }
      if (!cizildi) { L = []; bekle = Math.max(bekle, 4); return; }
      if (bekle > 0) { bekle--; return; }
      if (L.push(ms) < PENCERE) return;
      const med = L.sort((a, b) => a - b)[PENCERE >> 1], i = kademe(); L = [];
      if (med > AGIR) {
        iyi = 0; if (++agir < 2 && med < 30) return;
        agir = 0; if (i >= son) return;
        const g = sonda(); bekle = 6; if (g < Math.min(HEDEF, med * 0.6)) return;
        let j = i + 1; while (j < son && tah(g, i, j) > HEDEF) j++;
        tavan.set(mod, i + 1); degis(j);
      } else {
        agir = 0; if (med > AKICI || i <= sinir() || ++iyi < aralik) return;
        iyi = 0; const g = sonda(); bekle = 6;
        if (tah(g, i, i - 1) < CIKIS) { aralik = 5; degis(i - 1); } else aralik = Math.min(80, aralik * 2);
      }
    },
  };
}
