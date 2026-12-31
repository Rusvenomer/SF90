# Ferrari SF90 Gerçek Ses Örnekleri — Lisans ve Kaynak Bildirimi

Bu klasördeki `.wav` dosyaları Wikimedia Commons üzerinden **Creative Commons Attribution 3.0 Unported (CC BY 3.0)** lisansıyla paylaşılan gerçek Ferrari SF90 kayıtlarından kesilerek işlenmiştir.

- **Lisans:** [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)
- **Tam bildirim:** [`vendor/licenses/audio-CC-BY-3.0-LICENSE.txt`](../../vendor/licenses/audio-CC-BY-3.0-LICENSE.txt)

## Kaynaklar

1. **Hungarian Supercar Spotters (YouTube)** — *Ferrari SF90 Stradale Sound and Acceleration Driver: Carlos Sainz Jr.*
   - Wikimedia Commons: <https://commons.wikimedia.org/wiki/File:Ferrari_SF90_-_engine_and_exhaust_sound_(YouTube_hxXRbb6VFZw).opus>
   - YouTube: <https://www.youtube.com/watch?v=hxXRbb6VFZw>
2. **NOVITEC (YouTube)** — *Novitec Ferrari SF90 Spider exhaust sound only*
   - Wikimedia Commons: <https://commons.wikimedia.org/wiki/File:Ferrari_SF90_Spider_with_Novitec_exhaust_-_engine_and_exhaust_sound_(YouTube_ZdG3MnSECDY).opus>
   - YouTube: <https://www.youtube.com/watch?v=ZdG3MnSECDY>

## Dosya Tablosu

| Dosya | Tür | Taban Devir | Kaynak | Zaman Aralığı | Yazar |
|---|---|---:|---|---|---|
| `sf90_idle.wav` | Döngü | 918 d/d | `sf90_stock` | 40.70–42.65 s | Hungarian Supercar Spotters |
| `sf90_low.wav` | Döngü | 1818 d/d | `sf90_novitec` | 123.75–124.50 s | NOVITEC |
| `sf90_low2.wav` | Döngü | 2276 d/d | `sf90_novitec` | 18.78–19.45 s | NOVITEC |
| `sf90_mid0.wav` | Döngü | 2761 d/d | `sf90_novitec` | 131.30–132.10 s | NOVITEC |
| `sf90_mid1.wav` | Döngü | 3152 d/d | `sf90_novitec` | 114.50–115.95 s | NOVITEC |
| `sf90_mid2.wav` | Döngü | 4074 d/d | `sf90_novitec` | 84.62–86.05 s | NOVITEC |
| `sf90_high1.wav` | Döngü | 4621 d/d | `sf90_novitec` | 52.00–53.12 s | NOVITEC |
| `sf90_high2.wav` | Döngü | 5987 d/d | `sf90_novitec` | 10.52–11.16 s | NOVITEC |
| `sf90_start.wav` | Tekil | İlk ateşleme | `sf90_stock` | 3.65–5.55 s | Hungarian Supercar Spotters |
| `sf90_pop1.wav` | Tekil | Overrun | `sf90_novitec` | 65.58–66.24 s | NOVITEC |
| `sf90_pop2.wav` | Tekil | Overrun | `sf90_novitec` | 72.06–72.72 s | NOVITEC |

## Yapılan Değişiklikler

- 44.1 kHz mono 16-bit PCM WAV formatına dönüştürüldü.
- 28 Hz 4. dereceden Butterworth yüksek geçiren filtre ile rüzgar/sub-bass gürültüsü temizlendi, DC ofset sıfırlandı.
- Harmonik tarama (comb-filter) ile temiz ve sabit devirli aralıklar seçildi; hafif devir kayması olan kesitler kübik spline faz yeniden örnekleme ile sabit devire getirildi.
- Çapraz korelasyon faz eşlemeli, eşit güçlü kosinüs geçişli (equal-power overlap-add) ve doğal sıfır geçişine hizalanmış kesintisiz döngüler oluşturuldu.
- RMS seviyeleri dengelendi ve tepe değerleri -1.5 dBFS altında tutuldu.
