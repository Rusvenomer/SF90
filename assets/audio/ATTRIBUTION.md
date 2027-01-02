# Ferrari SF90 Gerçek Ses Örnekleri (v3) — Lisans ve Kaynak Bildirimi

Bu klasördeki `.wav` dosyaları Wikimedia Commons üzerinden **Creative Commons Attribution 3.0 Unported (CC BY 3.0)** lisansıyla paylaşılan gerçek Ferrari SF90 kayıtlarından kesilerek ve fabrika çıkışı (stok) Ferrari SF90 Stradale (F154 FA + çift IHI turbo + çift GPF) akustik spektrumuna göre işlenerek oluşturulmuştur.

- **Lisans:** [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)
- **Tam bildirim:** [`vendor/licenses/audio-CC-BY-3.0-LICENSE.txt`](../../vendor/licenses/audio-CC-BY-3.0-LICENSE.txt)

## Ses Kaynakları (CC BY 3.0 Doğrulanmış)

1. **`sf90_stock` — Hungarian Supercar Spotters (YouTube)** — *Ferrari SF90 Stradale Sound and Acceleration Driver: Carlos Sainz Jr.* (%100 fabrika çıkışı stok egzozlu SF90 Stradale)
   - Wikimedia Commons: <https://commons.wikimedia.org/wiki/File:Ferrari_SF90_-_engine_and_exhaust_sound_(YouTube_hxXRbb6VFZw).opus>
   - YouTube: <https://www.youtube.com/watch?v=hxXRbb6VFZw>
   - Kullanıldığı varlıklar: `sf90_start.wav`, `sf90_idle.wav`, `sf90_on_1800.wav`, `sf90_off_1700.wav` (doğal stok tınısı korunmuş, spektral şekillendirme uygulanmamıştır).
2. **`sf90_novitec` — NOVITEC (YouTube)** — *Novitec Ferrari SF90 Spider exhaust sound only* (aynı Ferrari F154 FA 3990 cc düz-krank V8 motor; yalnızca CC BY 3.0 doğrulanan üst devir ve 8-DCT vites geçişi ham uyarımı için kullanılmış, minimum-fazlı stok SF90 + GPF spektral zarf transfer filtresiyle fabrika egzoz tınısına eşitlenmiştir)
   - Wikimedia Commons: <https://commons.wikimedia.org/wiki/File:Ferrari_SF90_Spider_with_Novitec_exhaust_-_engine_and_exhaust_sound_(YouTube_ZdG3MnSECDY).opus>
   - YouTube: <https://www.youtube.com/watch?v=ZdG3MnSECDY>

### Yalnızca Spektral Ölçüm Referansları (Ses Örneği Olarak Kullanılmamıştır)

Aşağıdaki Wikimedia Commons CC BY 3.0 kayıtları bu depoya ses dosyası olarak **eklenmemiştir**; yalnızca F154 + GPF spektral zarf kalibrasyon eğrisinin doğrulanmasında akustik ölçüm referansı olarak incelenmiştir:

- **Hungarian Supercar Spotters (YouTube)** — *Ferrari Roma* (stok F154 + GPF): <https://commons.wikimedia.org/wiki/File:Ferrari_Roma_-_engine_and_exhaust_sound_(YouTube_Rs9bRm4e3YE).opus>
- **FiExhaust (YouTube)** — *Ferrari F8 Tributo* (üst devir F154 harmonik dağılım kontrolü): <https://commons.wikimedia.org/wiki/File:Ferrari_F8_Tributo_-_engine_and_exhaust_sound_(YouTube_c-4R7yiua98).opus>

## Dosya Tablosu (v3 — 16 Döngü + 3 Tekil)

| Dosya | Banka / Tür | Taban Devir | `f4` (Hz) | Çevrim (`% 4 = 0`) | Süre (s) | Kaynak | Zaman Aralığı (s) | Yazar |
|---|---|---:|---:|---:|---:|---|---|---|
| `sf90_idle.wav` | Ortak (`both`) | 915 d/d | 61.00 | 140 | 2.2951 | `sf90_stock` | 40.70–43.45 | Hungarian Supercar Spotters |
| `sf90_on_1800.wav` | Tam gaz (`on`) | 1800 d/d | 120.00 | 96 | 0.8000 | `sf90_stock` | 6.46–7.42 | Hungarian Supercar Spotters |
| `sf90_on_2550.wav` | Tam gaz (`on`) | 2580 d/d | 172.00 | 268 | 1.5581 | `sf90_novitec` | 19.65–21.60 | NOVITEC |
| `sf90_on_3200.wav` | Tam gaz (`on`) | 3180 d/d | 212.00 | 304 | 1.4340 | `sf90_novitec` | 24.95–26.68 | NOVITEC |
| `sf90_on_4300.wav` | Tam gaz (`on`) | 4320 d/d | 288.00 | 284 | 0.9861 | `sf90_novitec` | 33.42–34.56 | NOVITEC |
| `sf90_on_5000.wav` | Tam gaz (`on`) | 5010 d/d | 334.00 | 476 | 1.4251 | `sf90_novitec` | 52.50–54.22 | NOVITEC |
| `sf90_on_5850.wav` | Tam gaz (`on`) | 5850 d/d | 390.00 | 296 | 0.7590 | `sf90_novitec` | 10.26–11.14 | NOVITEC |
| `sf90_on_6550.wav` | Tam gaz (`on`) | 6540 d/d | 436.00 | 296 | 0.6789 | `sf90_novitec` | 11.00–11.78 | NOVITEC |
| `sf90_on_7350.wav` | Tam gaz (`on`) | 7350 d/d | 490.00 | 540 | 1.1020 | `sf90_novitec` | 90.20–91.50 | NOVITEC |
| `sf90_off_1700.wav` | Sakin / Motor freni (`off`) | 1710 d/d | 114.00 | 92 | 0.8070 | `sf90_stock` | 7.26–8.24 | Hungarian Supercar Spotters |
| `sf90_off_2550.wav` | Sakin / Motor freni (`off`) | 2640 d/d | 176.00 | 192 | 1.0909 | `sf90_novitec` | 131.20–132.55 | NOVITEC |
| `sf90_off_3150.wav` | Sakin / Motor freni (`off`) | 3150 d/d | 210.00 | 256 | 1.2190 | `sf90_novitec` | 63.55–65.00 | NOVITEC |
| `sf90_off_4000.wav` | Sakin / Motor freni (`off`) | 3990 d/d | 266.00 | 300 | 1.1278 | `sf90_novitec` | 141.85–143.18 | NOVITEC |
| `sf90_off_4950.wav` | Sakin / Motor freni (`off`) | 4950 d/d | 330.00 | 388 | 1.1758 | `sf90_novitec` | 68.78–70.18 | NOVITEC |
| `sf90_off_5500.wav` | Sakin / Motor freni (`off`) | 5490 d/d | 366.00 | 348 | 0.9508 | `sf90_novitec` | 16.75–17.90 | NOVITEC |
| `sf90_off_6300.wav` | Sakin / Motor freni (`off`) | 6300 d/d | 420.00 | 272 | 0.6476 | `sf90_novitec` | 103.63–104.38 | NOVITEC |
| `sf90_start.wav` | Tekil (`start`) | İlk ateşleme | — | — | 1.8000 | `sf90_stock` | 3.74–5.54 | Hungarian Supercar Spotters |
| `sf90_shift_up.wav` | Tekil (`shiftUp`) | 5330 → 3230 d/d | — | — | 0.2700 | `sf90_novitec` | 54.24–54.51 | NOVITEC |
| `sf90_shift_down.wav` | Tekil (`shiftDown`) | 3715 → 4845 d/d | — | — | 0.2800 | `sf90_novitec` | 140.47–140.75 | NOVITEC |

## Yapılan Değişiklikler

- Tüm dosyalar 44,1 kHz mono 16-bit PCM WAV formatına dönüştürüldü; 28 Hz 4. dereceden sıfır-faz Butterworth yüksek geçiren filtre ile alt-bas/rüzgar gürültüsü ve DC ofset temizlendi.
- Gerçek fabrika çıkışı SF90 Stradale kapsamı marş (`sf90_start.wav`) ve yüksek HSNR'li rölanti (`sf90_idle.wav`) yanında doğrudan alt devir gaz (`sf90_on_1800.wav`) ve gaz kesme (`sf90_off_1700.wav`) döngülerine genişletildi; bu dört dosyada doğal stok SF90 tınısı korunarak yapay spektral şekillendirme uygulanmadı.
- Tüm döngü kesitleri iki aşamalı Viterbi harmonik izleme + dar bantlı Hilbert analitik-faz kilitlemeli kübik spline zaman-eğrisiyle sabit taban devire hizalandı (`drift <= %0,01`, çeyrek-döngü faz tutarlılığı `< 3°`).
- Her döngü 4'ün katı tam ateşleme çevrimine (`cycles % 4 == 0` — tam 720° 4-zamanlı motor çevrimi; `0,25·f4`, `0,5·f4`, `0,75·f4`, `f4` ve üst harmonikler tam dikişsiz) kosinüs bindirme-ekleme ile bağlandı ve 0. örnekte temel `f4` fazı kesirli dairesel kaydırmayla `0,00°`'a kilitlendi.
- `on` bankası `7350 d/d` (8000 d/d kırmızı çizgide yalnızca `1,088x` esneme) ve `off` bankası `6300 d/d` tavanına uzatıldı; ayrıca gerçek F154 8-DCT tam gaz vites büyütme (`sf90_shift_up.wav`) ve vites küçültme ara gazı (`sf90_shift_down.wav`) tekilleri eklendi.
- `sf90_novitec` kaynaklı kesitlere, gerçek stok SF90 Stradale ve stok F154+GPF ölçümlerinden türetilen 1-oktav yumuşatılmış minimum-fazlı dairesel spektral zarf transfer filtresi uygulanarak 2–6 kHz Novitec metalik tırmalaması giderildi ve komşu devir bölgeleri arasında pürüzsüz bir stok GPF tını merdiveni oluşturuldu.
- Dairesel makro-zarf dengelemesiyle döngü içi ses şiddeti kararlılığı `std(RMS_100ms) < 0,7 dB` altına indirildi, tüm döngüler `-13,00 dBFS` RMS seviyesine eşitlendi ve yumuşak tepe sınırlamayla tüm tepe değerleri `-1,89 dBFS` altında tutuldu.
