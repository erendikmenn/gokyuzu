# Windows’ta dağ ve kar deneyi

27 Aralık 2026 · İrtifa · WebGL2 · Yerel deneme

## Sonuç

San Francisco, Erciyes ve Kaçkar’da 26 kısa ölçümde toplam 47.047 kare işlendi. Ölçüm sırasında 50 ms üstü kare sayısı sıfırdı. En uzun kare 28,6 ms sürdü. Tarayıcıda veya ağ yanıtlarında hata kaydedilmedi. İlk açılış ve ısınma bu kare dağılımına dahil değil. 165 Hz sınırı dağ sahnesindeki ek maliyeti gizliyor.

### Erciyes’te ek maliyet

A ve B aynı 61ec82a0 sürümünde yalnızca terrainExp=alpine seçeneğiyle ayrıldı. Aynı kamera ve uçakla sırayla A, B, B ve A ölçüldü. Her pozda 10 saniyelik normal çizimden sonra tarayıcıya elle 32 kare çizdirildi. Üç tekrarın en hızlısını alan survey.mjs değerleri aşağıda. Son sütun iki B değerinin ortalaması ile iki A değerinin ortalaması arasındaki fark. Bu süreler CPU ve ekran kartının birlikte çalıştığı çizim maliyetini gösterir.

| Ekran kartı ve ayar | A₁ | B₂ | B₃ | A₄ | Ek süre / kare |
|---|---:|---:|---:|---:|---:|
| RTX 3060 Laptop · yüksek | 1,34 | 1,65 | 1,49 | 1,31 | +0,245 ms |
| Radeon dahili · düşük | 3,18 | 3,57 | 3,49 | 3,15 | +0,365 ms |

Her iki ayarda da normal çizimde p99 kare süresi 6,3 ms ve ortalama hız yaklaşık 165 FPS. Fark, eşit FPS altında da maliyetin arttığını gösteriyor. Bu ilk tur için hata payı hesaplanmadı.

### Bütün ölçümler

Aşağıdaki süreler milisaniye. P99, karelerin yüzde 99’unun altında kaldığı süre. San Francisco turları şehir sahnesinin korunduğunu kontrol ediyor. Normal Erciyes ve Kaçkar konumları ile tepeye yakın özel poz ayrı ölçümler. İlk üçlülerde sürüm başına tek geçiş vardır. Bu yüzden şehir FPS farkını dağ malzemesine bağlamak için veri yetersiz.

| Ayar | Sürüm | Sahne | FPS | %1 düşük | p99 | En uzun | >50 ms |
|---|---|---|---:|---:|---:|---:|---:|
| RTX | Taban | SF-1A | 159,08 | 74,83 | 11,1 | 17,4 | 0 |
| RTX | Taban | Erciyes-1A | 165,01 | 147,49 | 6,7 | 7,3 | 0 |
| RTX | Taban | Kaçkar-1A | 165,01 | 157,36 | 6,2 | 6,8 | 0 |
| RTX | 3a47deee | SF-1B | 162,04 | 83,59 | 10,2 | 14,7 | 0 |
| RTX | 3a47deee | Erciyes-1B | 165,01 | 157,98 | 6,3 | 6,5 | 0 |
| RTX | 3a47deee | Kaçkar-1B | 165 | 157,6 | 6,3 | 6,5 | 0 |
| RTX | 61ec82a0 | Zirve-1A | 165,01 | 156,25 | 6,3 | 7 | 0 |
| RTX | 61ec82a0 | Zirve-2B | 165,01 | 157,79 | 6,3 | 6,5 | 0 |
| RTX | 61ec82a0 | Zirve-3B | 165,01 | 157,99 | 6,3 | 6,5 | 0 |
| RTX | 61ec82a0 | Zirve-4A | 165,01 | 157,41 | 6,3 | 6,5 | 0 |
| RTX | 61ec82a0 | SF-1B | 162,51 | 83,68 | 10,1 | 18,2 | 0 |
| RTX | 61ec82a0 | Erciyes-1B | 165,01 | 157,36 | 6,3 | 6,8 | 0 |
| RTX | 61ec82a0 | Kaçkar-1B | 165,01 | 157,98 | 6,3 | 6,4 | 0 |
| Radeon | Taban | SF-1A | 120,19 | 63,26 | 12,3 | 27,9 | 0 |
| Radeon | Taban | Erciyes-1A | 164,67 | 121,21 | 7 | 28,6 | 0 |
| Radeon | Taban | Kaçkar-1A | 165 | 151,4 | 6,3 | 8,3 | 0 |
| Radeon | 3a47deee | SF-1B | 118,34 | 63,67 | 13,4 | 20,1 | 0 |
| Radeon | 3a47deee | Erciyes-1B | 165 | 138,22 | 7,1 | 8,1 | 0 |
| Radeon | 3a47deee | Kaçkar-1B | 164,81 | 132,8 | 7,1 | 11,5 | 0 |
| Radeon | 61ec82a0 | Zirve-1A | 165,01 | 157,85 | 6,3 | 6,6 | 0 |
| Radeon | 61ec82a0 | Zirve-2B | 165 | 156,97 | 6,3 | 6,5 | 0 |
| Radeon | 61ec82a0 | Zirve-3B | 165,01 | 157,26 | 6,3 | 6,6 | 0 |
| Radeon | 61ec82a0 | Zirve-4A | 165,01 | 156,54 | 6,3 | 6,8 | 0 |
| Radeon | 61ec82a0 | SF-1B | 118,39 | 77,09 | 11,2 | 19,2 | 0 |
| Radeon | 61ec82a0 | Erciyes-1B | 165 | 156,62 | 6,3 | 6,6 | 0 |
| Radeon | 61ec82a0 | Kaçkar-1B | 164,91 | 132,1 | 7 | 10,5 | 0 |

## Tekrar ve kapsam

Windows’ta etkileşimli masaüstünde Chrome, ANGLE D3D11, 1920 × 1080, piksel oranı 1, ayrı profiller ve yerel sunucu kullanıldı. A320neo takip kamerası kullanıldı. Ölçüm sonunda aktif adaptör ve donanım birleştirmesi doğrulandı. Kullanıcı hareketi algılanmadı. Aynı makinedeki iki ayar doğrudan birbirleriyle karşılaştırılmamalı.

- Standart üçlü için tools/perf/world-plan.mjs ile her iki profilde base ve alpine planlarını oluştur. Her pozun ölçümü 12 saniye. Taban 771aac46 oyun kodu ve ölçüm araçları güncellenmiş dfcd6ad3 paketidir.
- Zirve için TR-AIR-ERCIYES, x 568532, z 246943, hdg 45, alt 3730, hız 95, minimum bekleme 4000 ms, ölçüm 10000 ms, burst 32 ve gpu 0 kullan. Her iki koşulda fps=0, telemetry=0, clouds=0 ve look=cinema var. Yalnızca B pozlarında terrainExp=alpine aç.
- Bu koşular dünya haritası veya A350 içeren birleşik sürümü, WebGPU’yu, mobil cihazları, düşük bant genişliğini ve 16× uzun uçuşu ölçmüyor. Kalıcı açılış kararı için aynı sürümde tekrarlı eşli rotalar, soğuk önbellek, bellek ve yükleme gecikmesi ölçümleri gerekli.

[Arazi teknikleri ve deney planı](../research/world-scenery-2026-12-27.md)
