# Ferrari SF90 Gerçek Ses Örnekleri — Lisans ve Kaynak Bildirimi

Bu klasördeki `.wav` dosyaları Wikimedia Commons üzerinden **Creative Commons Attribution 3.0 Unported (CC BY 3.0)** lisansıyla paylaşılan gerçek Ferrari SF90 kayıtlarından kesilerek ve fabrika çıkışı (stok) SF90 Stradale akustik spektrumuna göre işlenerek oluşturulmuştur.

- **Lisans:** [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)
- **Tam bildirim:** [`vendor/licenses/audio-CC-BY-3.0-LICENSE.txt`](../../vendor/licenses/audio-CC-BY-3.0-LICENSE.txt)

## Kaynaklar

1. **Hungarian Supercar Spotters (YouTube)** — *Ferrari SF90 Stradale Sound and Acceleration Driver: Carlos Sainz Jr.* (stok egzozlu SF90 Stradale)
   - Wikimedia Commons: <https://commons.wikimedia.org/wiki/File:Ferrari_SF90_-_engine_and_exhaust_sound_(YouTube_hxXRbb6VFZw).opus>
   - YouTube: <https://www.youtube.com/watch?v=hxXRbb6VFZw>
2. **NOVITEC (YouTube)** — *Novitec Ferrari SF90 Spider exhaust sound only* (aynı F154 FA 3990 cc motor, Novitec egzoz — yalnızca CC BY 3.0 kaynaklı üst devir ham motor uyarımı için kullanılmış, minimum-fazlı stok SF90 egzoz/GPF transfer filtresiyle fabrika tınısına eşitlenmiştir)
   - Wikimedia Commons: <https://commons.wikimedia.org/wiki/File:Ferrari_SF90_Spider_with_Novitec_exhaust_-_engine_and_exhaust_sound_(YouTube_ZdG3MnSECDY).opus>
   - YouTube: <https://www.youtube.com/watch?v=ZdG3MnSECDY>

## Dosya Tablosu

| Dosya | Banka / Tür | Taban Devir | Çevrim | Kaynak | Zaman Aralığı | Yazar |
|---|---|---:|---:|---|---|---|
| `sf90_start.wav` | Tekil (Marş) | İlk ateşleme | — | `sf90_stock` | 3.60–5.56 s | Hungarian Supercar Spotters |
| `sf90_idle.wav` | Ortak (Rölanti) | 888 d/d | 164 | `sf90_stock` | 55.85–58.85 s | Hungarian Supercar Spotters |
| `sf90_on_1800.wav` | Tam gaz (`on`) | 1815 d/d | 118 | `sf90_novitec` | 123.55–124.60 s | NOVITEC |
| `sf90_on_2400.wav` | Tam gaz (`on`) | 2340 d/d | 230 | `sf90_novitec` | 18.68–20.25 s | NOVITEC |
| `sf90_on_3300.wav` | Tam gaz (`on`) | 3210 d/d | 494 | `sf90_novitec` | 133.95–136.32 s | NOVITEC |
| `sf90_on_4600.wav` | Tam gaz (`on`) | 4620 d/d | 600 | `sf90_novitec` | 48.18–50.12 s | NOVITEC |
| `sf90_on_5600.wav` | Tam gaz (`on`) | 5520 d/d | 486 | `sf90_novitec` | 2.68–4.10 s | NOVITEC |
| `sf90_on_6700.wav` | Tam gaz (`on`) | 6660 d/d | 650 | `sf90_novitec` | 27.84–29.38 s | NOVITEC |
| `sf90_off_2300.wav` | Sakin / Motor freni (`off`) | 2280 d/d | 262 | `sf90_novitec` | 18.68–20.45 s | NOVITEC |
| `sf90_off_3150.wav` | Sakin / Motor freni (`off`) | 3158 d/d | 570 | `sf90_novitec` | 113.30–116.10 s | NOVITEC |
| `sf90_off_4050.wav` | Sakin / Motor freni (`off`) | 4072 d/d | 1070 | `sf90_novitec` | 82.05–86.05 s | NOVITEC |
| `sf90_off_4800.wav` | Sakin / Motor freni (`off`) | 4635 d/d | 500 | `sf90_novitec` | 51.92–53.58 s | NOVITEC |
| `sf90_off_5500.wav` | Sakin / Motor freni (`off`) | 5490 d/d | 516 | `sf90_novitec` | 130.92–132.38 s | NOVITEC |

## Yapılan Değişiklikler

- 44,1 kHz mono 16-bit PCM WAV formatına dönüştürüldü; 28 Hz 4. dereceden Butterworth yüksek geçiren filtre ile rüzgar/alt-bas gürültüsü ve DC ofset temizlendi.
- Stok SF90 Stradale marşı (`3.60–5.56 s`) ve konuşmasız uzun rölantisi (`55.85–58.85 s`) doğal harmonik dokusu korunarak işlendi (yapay alçak geçiren boğma veya dalga bükme uygulanmadı).
- Üst devir CC BY 3.0 kesitleri Viterbi harmonik izleme + kübik spline zaman-eğrisiyle sabit devire hizalandı; çift sayıda tam ateşleme çevrimine (`f4` ve banka yarım sırası `0,5·f4` tam uyumlu) eşit güçlü kosinüs geçişiyle kesintisiz bağlandı.
- Novitec egzoz kaynaklı dar bantlı tiz tırmalama ve gövde çukuru, gerçek fabrika çıkışı SF90 Stradale referans ölçümlerinden türetilen 1-oktav yumuşatılmış minimum-fazlı dairesel spektral zarf filtresiyle fabrika egzoz + GPF tınısına eşitlendi.
- Tüm döngülerin temel ateşleme fazı (`f4`) 0. örnekte 0 rad'a hizalandı, yavaş makro-zarf dalgalanmaları dengelendi ve tepe değerleri -1,3 dBFS altında sınırlandı.
