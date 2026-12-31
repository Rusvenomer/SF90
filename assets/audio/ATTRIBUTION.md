# Ferrari SF90 motor sesi: kaynak ve lisans

`sf90_tane.wav`, Wikimedia Commons'ta **Creative Commons Attribution 3.0 Unported (CC BY 3.0)** ile paylaşılan iki gerçek Ferrari SF90 kaydından kesilip işlenmiştir.

- **Lisans:** [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), tam bildirim: [`vendor/licenses/audio-CC-BY-3.0-LICENSE.txt`](../../vendor/licenses/audio-CC-BY-3.0-LICENSE.txt)

## Kaynaklar

1. **Hungarian Supercar Spotters (YouTube)**, *Ferrari SF90 Stradale Sound and Acceleration Driver: Carlos Sainz Jr.*
   - Wikimedia Commons: <https://commons.wikimedia.org/wiki/File:Ferrari_SF90_-_engine_and_exhaust_sound_(YouTube_hxXRbb6VFZw).opus>
   - YouTube: <https://www.youtube.com/watch?v=hxXRbb6VFZw>
2. **NOVITEC (YouTube)**, *Novitec Ferrari SF90 Spider exhaust sound only*
   - Wikimedia Commons: <https://commons.wikimedia.org/wiki/File:Ferrari_SF90_Spider_with_Novitec_exhaust_-_engine_and_exhaust_sound_(YouTube_ZdG3MnSECDY).opus>
   - YouTube: <https://www.youtube.com/watch?v=ZdG3MnSECDY>

## Bölgeler (`tane.json` içinde konumlarıyla)

| Bölge | Devir | Kaynak | Kayıttaki aralık |
|---|---:|---|---|
| `idle` | 918 d/d | Hungarian Supercar Spotters | 40.70-42.65 s |
| `low` | 1818 d/d | NOVITEC | 123.75-124.50 s |
| `low2` | 2276 d/d | NOVITEC | 18.78-19.45 s |
| `mid0` | 2761 d/d | NOVITEC | 131.30-132.10 s |
| `mid1` | 3152 d/d | NOVITEC | 114.50-115.95 s |
| `mid2` | 4074 d/d | NOVITEC | 84.62-86.05 s |
| `high1` | 4621 d/d | NOVITEC | 52.00-53.12 s |
| `high2` | 5987 d/d | NOVITEC | 10.52-11.16 s |
| `v900`, `v1300`, `v7000`, `v8000` | 900, 1300, 7000, 8000 d/d | kayıt değil | yukarıdaki bölgelerden ölçülen değerlerle üretildi |

## Yapılan değişiklikler

- Her kesit, motor çevrimiyle eşzamanlı ortalama (harmonik) ve kalıntı (yanma düzensizliği, gaz gürültüsü) olarak ayrıldı.
- Harmonik fazları bölgeler arasında ortak bir eğriye getirildi; harmonik ve gürültü zarfı devirle düzgün değişen bir hedefe yaklaştırıldı, eksik harmonikler ölçülen ateşleme titremesiyle tamamlandı.
- Düzeyler eşitlendi, 44,1 kHz mono 16 bit WAV olarak tek dosyada birleştirildi.
- Çalma sırasında kesitler tek tek ateşlemeler olarak, sırası her seferinde değişerek kullanılır; süzgeç, doygunluk ve mekân yanıtı eklenir.
