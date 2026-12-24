# Uçuş fiziği denetimi (2026-12-08)

Gökyüzü'nün uçuş modelleri (sabit kanat: `src/flight/fixedwing*.js`, helikopter: `src/flight/helicopter*.js`; Rust ikizi
`rust/gokyuzu-fdm`) kamuya açık gerçek verilerle karşılaştırıldı. Tüm ölçümler başsız Node senaryolarıyla yapıldı:

| Kaynak | Ne ölçer |
|---|---|
| `node tests/fixedwing.test.mjs` | kalkış/iniş mesafeleri, VR/VLOF, tırmanma, seyir yakıtı, maks. Mach/IAS, stall hızları, yuvarlanma, g sınırları, hız freni, süzülme oranı, motor arızası |
| `node tests/helicopter.test.mjs` | hover gücü, IGE/OGE, güç kovası, Vh, VNE, HOGE tavanı, servis tavanı, otorotasyon, yakıt |
| `node tools/qa/flight-audit.mjs [out.json]` (bu denetimle eklendi) | tırmanma/servis tavanı (Ps), seviye dönüş oranı/yarıçapı, sürekli/anlık dönüş, enerji defteri, fren, yer etkisi, yan kayma, ağırlık etkisi, ters uçuş, savaş uçağı yakıt akışı |

Danışman (Fable) her bulguyu kodla ve fizikle doğruladı; sınıflar: **A** gerçek kod hatası, **B** veri/kalibrasyon hatası,
**C** eksik özellik ya da büyük model değişikliği (yalnız plan), **D** sorun değil.

## Özet

Model genel olarak iyi kalibre: kalkış/iniş mesafeleri, stall hızları, seyir yakıtı, süzülme oranları, g ve yuvarlanma
sınırları, helikopter hover/ileri uçuş/otorotasyon değerlerinin çoğu gerçek verilerin %10'u içinde; istisnalar tablolarda
(A320 FULL stall +%12, F-16 kalkış koşusu −%19, yolcu uçağı tırmanması +%30…50, UH-60 otorotasyon +%16). Temel fizik doğru: dönüş oranı
ve yarıçapı g·tanφ/V ile %0.4 içinde örtüşüyor, motor kesik süzülmede enerji defteri %0.4 içinde kapanıyor, stall hızı √m
ile ölçekleniyor, ters uçuş −1 g'de tutuluyor.

Bulunan gerçek hatalar (Aşama 2'de hepsi düzeltildi; 1, 2, 5 ve 6 JS + Rust kodu, 3 ve 4 yalnız uçak verisi; sonuçlar
"Düzeltme sonuçları" bölümünde):

1. **Yer etkisi formülü yanlış (A).** Muhtemelen McCormick'in `(16h/b)²` terimi `16(h/b)²` yazılmış; yer etkisi 2–4 kat
   güçlü (b/4 yükseklikte indüklenmiş sürükleme gerçekte %23 azalır, modelde %50). Uçak pist üstünde fazla "süzülüyordu". Yerine düzeltilmiş McCormick değil (PHAK'a göre çok zayıf)
   Hoerner-Borst formülü konacak.
2. **İtki tablosunun üstünde itki düşmüyordu (A).** Tablo savaş uçaklarında 18 km'de, yolcu uçaklarında 12,5 km'de bitiyor ve
   bunun üstünde itki sabit kalıyordu; F-16 70.000 ft'te bile dakikada 3.600 ft tırmanabiliyordu (gerçek tavan ≈ 50–60 bin ft).
3. **Art yakıcı yakıt tüketimi ≈ %35 düşük (B).** F-16 maks. AB'de 17 t/h yakıyordu, gerçek ≈ 25 t/h.
4. **737'nin yön kararlılığı zayıf (B).** Tam dümende 32° yan kayma (gerçek ≈ 15–20°) ve kanatçık uçağı tutamıyordu. Ayrıca
   dört uçakta da dümenin yatış momentinin (`Cldr`) işareti tersti.
5. **Yan kayma sürüklemesi β'ya doğrusal ve küçük açılarda çok büyük (B).** 1° yan kaymada CD0'ın %12'si kadar sürükleme.
6. **Kuyruk-önce temasında iniş kontrolü yok (A, Aşama 2'de bulundu).** Kuyruk önce değince ana tekerlerin inişi için ne
   touchdown olayı ne de sert iniş kontrolü çalışıyordu.

Büyük eksikler (plan, aşağıda): rüzgâr / türbülans / sıcaklık sapması hiç yok; yolcu uçaklarında tırmanma itkisi (CLB)
yok, kol tam ileride tüm tırmanış TOGA ile yapılıyor.

## Sabit kanat: gerçek verilerle karşılaştırma (düzeltmelerden önce)

Sapma = (sim − referans) / referans. Referans aralık olduğunda sapma yazılmadı.

### Airbus A320neo (65 t, CFM LEAP-1A26)

| Ölçüm | Sim | Referans | Sapma | Kaynak |
|---|---|---|---|---|
| Kalkış MTOW, 35 ft'e (×1.15) | 1.856 m | 1.900–2.100 m | −2 % | Airbus ACAP |
| VR / VLOF (MTOW) | 151 / 159 kt | ≈150 / 158 kt | +1 % | FCOM |
| Stall CONF 0 / 1+F / FULL (α maks.) | 158 / 134 / 124 kt | VS1g 148 / 125 / 111 kt | +7 / +7 / +12 % | FCOM (α maks. hızı VS1g'nin birkaç % üstünde olur; FULL'daki +%12 açık soru, C5) |
| Tırmanma 250 KIAS 3 km | 3.628 fpm (test) / Ps 5.212 fpm (22 Aralık 2026'da düzeltildi: 2.365 fpm) | ≈2.500–3.500 fpm | +30…+50 % | FCOM tırmanış; bkz. plan C2 |
| Tırmanma tavanı (300 fpm, 1,3 g buffet payı) | 40.000 ft | 39.800 ft | +0,5 % | EASA TCDS A.064 |
| Seyir M0.78 FL350 yakıt akışı | 2.108 kg/h | 2.100–2.400 kg/h | — | Airbus/CFM |
| Seyir L/D | 16,8 | 16–18 | — | |
| Maks. Mach FL350 | 0,829 | MMO 0,82 (+koruma) | +1 % | FCOM |
| Yuvarlanma oranı / maks. yatış | 14,9°/s / 66,9° | 15°/s / 67° | −1 % | normal law |
| Süzülme oranı (çift motor arızası) | 15,4:1 | 15,2:1 | +1 % | FCOM: yeşil noktada 2,5 NM/1000 ft |
| İniş: teker değişi → duruş | 663 m | 700–1.000 m | — | |
| Seviye dönüş 30°, 250 KIAS | 2,21°/s, r 3.837 m | 2,21°/s, 3.848 m | +0,3 % | g·tanφ/V |
| Enerji defteri (güç kesik 20 s) | −72,85 MJ | −72,76 MJ | +0,1 % | enerji korunumu |
| Maks. pedal freni 100 kt → dur | 425 m, 0,32 g | 0,35–0,45 g | — | kuru pist, antiskid |
| VS1g oranı 79 t / 65 t | 1,102 | √m: 1,102 | 0 % | L = W |

### Boeing 737-800 (65 t, CFM56-7B)

| Ölçüm | Sim | Referans | Sapma | Kaynak |
|---|---|---|---|---|
| Kalkış MTOW, 35 ft'e (×1.15) | 2.114 m | 2.300–2.600 m | −8 % | Boeing ACAP |
| VR / VLOF (MTOW) | 160 / 168 kt | ≈158 / 165 kt | +1 % | FCTM |
| Stall UP / 5 / 15 / 30 / 40 | 152 / 133 / 127 / 120 / 115 kt | 153 / 136 / 131 / 124 / 119 kt | −1…−3 % | Boeing VS1g tabloları |
| Tırmanma tavanı (300 fpm, 1,3 g) | 40.000 ft | 41.000 ft (sertifika) | −2 % | FAA TCDS A16WE |
| Seyir M0.785 FL350 yakıt akışı | 2.419 kg/h | 2.300–2.600 kg/h | — | |
| Maks. Mach FL350 | 0,846 | sürükleme artışı 0,84–0,86 | — | |
| Yuvarlanma 250 KIAS | 35°/s | 20–35°/s | — | |
| Hız freni ile alçalma 250 KIAS | 1.282 → 1.881 fpm | 1.700 → 2.300 fpm | −25 % (fark doğru) | FCTM |
| Süzülme oranı | 16,8:1 | ≈17:1 | −1 % | |
| İniş: teker değişi → duruş | 726 m | 800–1.200 m | — | |
| Seviye dönüş 30°, 250 KIAS | 2,14°/s | 2,15°/s | −0,4 % | g·tanφ/V |
| Enerji defteri | −73,56 MJ | −73,45 MJ | +0,1 % | |
| Maks. pedal freni 100 kt → dur | 387 m, 0,35 g | 0,35–0,45 g | — | |
| **Tam dümen yan kayması 160 KIAS, iniş konfig.** | **β 32°, uçak tutulamadı (başlık 85° döndü)** | ≈15–20° (tahmin) | **+60…+110 %** | danışman tahmini (statik Cn/Cl dengesi); düzeltmeden sonra ölçümle doğrulanacak |

### F-16C (12 t, F110-GE-129)

| Ölçüm | Sim | Referans | Sapma | Kaynak |
|---|---|---|---|---|
| Kalkış (maks. AB) yer koşusu | 365 m | 450–600 m | −19 % (alt sınıra göre) | T.O. 1F-16C-1 |
| VR / VLOF | 140 / 168 kt | ≈140 / 160–170 kt | — | |
| Ps SL 450 KIAS maks. AB | 56.196 fpm | ≈50.000 fpm | +12 % | EM verileri |
| Maks. Mach 12 km / SL | 2,11 / 1,21 | 2,05 / ≈1,2 | +3 % / +1 % | USAF |
| g sınırları | +8,5 / −3,06 | +9 / −3 | — | FLCS |
| Yuvarlanma 350 KIAS | 308°/s | 308°/s | 0 % | |
| Süzülme (motor kesik) | 8,8:1 @ 191 KIAS | 8–9:1 @ 200 KIAS | — | T.O. 1F-16 |
| **Servis tavanı (100 fpm, maks. AB)** | **bulunamadı: 70.000 ft'te hâlâ +3.656 fpm** | 50.000+ ft (aerodinamik ≈ 60 bin ft) | — | USAF fact sheet |
| Sürekli dönüş 5.000 ft, maks. AB | 17,4°/s (8,4 g, M0.8) | ≈18°/s (12 t) | −3 % | danışman tahmini (ölçeklenmiş EM verisi) |
| Anlık dönüş 330 KIAS | 19,0°/s (5,9 g, AoA 24°) | ≈19°/s (AoA 25° sınırı) | — (aynı CLmax akıl yürütmesi, döngüsel) | danışman tahmini; köşe hızı ≈400–440 KIAS |
| Statik yakıt akışı MIL | 6.290 kg/h | ≈5.760 kg/h | +9 % | 76,3 kN × SFC 0,74 |
| **Statik yakıt akışı maks. AB** | **16.997 kg/h** | **≈25.000 kg/h** | **−32 %** | 129 kN × SFC ≈1,9 |
| Ters uçuş 350 KIAS | ort. −1,12 g, AoA −4,9° | −1 g, negatif AoA | — | fizik |
| Maks. fren 100 kt → dur | 555 m, 0,24 g | 0,3–0,4 g | — | (Fable: artık kaldırma/rölanti itkisiyle makul) |

### F-22A (29,3 t, 2 × F119)

| Ölçüm | Sim | Referans | Sapma | Kaynak |
|---|---|---|---|---|
| Kalkış yer koşusu | 299 m | 300–450 m | — | |
| Maks. Mach 12 km / MIL (süper seyir) | 2,28 / 1,83 | 2,25 / 1,5–1,8 | +1 % / — | USAF |
| g / yuvarlanma | +8,8 / −3,04, 239°/s | +9 / −3, 240°/s | — | |
| **Servis tavanı** | **70.000 ft'te hâlâ +5.246 fpm** | ≈65.000 ft | — | USAF / Lockheed |
| Statik yakıt akışı MIL | 18.004 kg/h | ≈16.000–17.000 kg/h | +9 % | SFC ≈0,7 (tahmin) |
| **Statik yakıt akışı maks. AB** | **34.835 kg/h** | ≈52.000–60.000 kg/h | **−33…−42 %** | F119 verisi yayımlanmamış (tahmin) |
| Sürekli / anlık dönüş | 15,9°/s / 24,9°/s | kamuya açık veri yok | — | tam iç yakıtta F-16'dan biraz düşük: açıklık yüklemesi (W/b², ≈%31 yüksek) ve düşük açıklık oranı (2,36) |

### Yer etkisi (dört uçakta aynı formül)

| h/b | 0,1 | 0,25 | 0,5 | 1 |
|---|---|---|---|---|
| Model φ (indüklenmiş sürükleme çarpanı) | 0,14 | 0,50 | 0,80 | 0,94 |
| FAA PHAK / Wieselsberger | 0,52 | 0,77 | 0,93* | 0,99 |

\* PHAK yalnız 0,1 / 0,25 / 1 verir; 0,5 Wieselsberger formülünün geçerlilik aralığı (0,033–0,25) dışında.

## Helikopter: UH-60M (8,5 t, 2 × T700-GE-701D)

`tests/helicopter.test.mjs` tablosu; hepsi gerçek veriyle uyumlu, hata bulunmadı.

| Ölçüm | Sim | Referans | Kaynak |
|---|---|---|---|
| Hover OGE torku (SL ISA) | %70,6 (2.402 shp) | %65–75 (3.400 shp şanzıman) | TM 1-1520-237-10 |
| IGE (10 ft) / OGE güç oranı | 0,85 | ≈0,85 | Hayden yer etkisi |
| Min. güç (kova) | %39 @ 70 kt | ≈%40 @ 70–80 kt | |
| Vh (%100 tork) / maks. güçte | ≈155 kt / 166 kt | 159 kt (MCP) | Sikorsky |
| VNE dalışı | 196 kt, 183 kt'ta kanat stall'u | VNE 193 kt | |
| Dikey tırmanma (%100 tork) | 2.412 fpm | momentum teorisi | |
| HOGE tavanı 8,5 / 9,5 / 10 t | 4.300 / 3.000 / 2.500 m | ≈3.000 m (ağır) | TM |
| Servis tavanı 8,5 t | 6.100 m | 5.790 m | +5 % |
| Otorotasyon 80 kt | 2.322 fpm, NR %102 | ≈2.000 fpm, NR %91–110 | +16 % (aralık içinde sayılır) |
| Yakıt akışı 150 kt | 656 kg/h | 600–650 kg/h | +1 % |
| Hover pedal dönüşü | 45°/s | 60–90°/s'ye kadar | |

Fable: helikopter yer etkisi (Hayden + ileri hızla sönüm) ve jiroskopik terimler doğru.

## Fiziksel tutarlılık

| Konu | Sonuç |
|---|---|
| Enerji korunumu (güç kesik süzülme) | ΔE ile ∫(T−D)V dt dört uçakta %0,1–0,4 içinde eşit (alt adım ve dönme enerjisi farkı). ✔ |
| Dönüş fiziği | 30° yatışta dönüş oranı ve yarıçapı g·tanφ/V ile %0,4 içinde. ✔ |
| Yer sürtünmesi / fren | Yuvarlanma μ 0,015, fren μ 0,4–0,45 yalnız ana tekerlerde; 0,32–0,35 g yolcu uçağı, 0,24 g savaş uçağı. ✔ |
| Ağırlık | VS1g √m ile birebir; ağır uçak daha yavaş tırmanıyor (65 → 79 t: 5.212 → 4.058 fpm), kalkış mesafesi ≈ m² (×1,47). ✔ |
| Stall | Yuvarlak tepe, stall sonrası düz plaka, kanat düşmesi, burun aşağı moment; testlerde kapsanıyor. ✔ |
| Ters uçuş | F-16/F-22 −1,1…−1,2 g, AoA ≈ −5° ile irtifayı tutuyor. ✔ |
| Gövde dinamiği | Kaldırma bağıl rüzgâra dik, sürükleme −v yönünde, Euler jiroskopik terimleri doğru, yapay açısal sönüm (0,02 1/s, 50 s zaman sabiti) ihmal edilebilir. ✔ (Fable) |
| Yer etkisi | **Hatalı (A)**, bkz. düzeltme 1. |
| Yan kayma / dümen | **737 hatalı (B)**, bkz. düzeltme 4; yan kayma sürüklemesi **(B)**, bkz. düzeltme 5. A320'de FBW β sınırı 8° (gerçek tam pedal ≈15°): rüzgâr gelene kadar önemsiz. |
| Yüksek irtifa itkisi | **Hatalı (A)**, bkz. düzeltme 2. |
| Rüzgâr | Denetim anında yoktu (C); şimdi var: [ruzgar.md](ruzgar.md). |
| Yoğunluk irtifası | Yalnız geometrik irtifadan ISA; sıcak gün / soğuk gün yok (C). |

## Düzeltmeler (Aşama 2)

Kod düzeltmeleri JS ve Rust'ta aynı anda, ayrı commit'lerde; her birine önce eski kodda düşen bir test eklenir.

| # | Sınıf | Değişiklik | Dosyalar |
|---|---|---|---|
| 1 | A + B | Yer etkisi: `φ = k/(1+k)`, `k = 33·(h/b)^1.5` (Hoerner-Borst / Lan-Roskam; PHAK'a uyar: 0,51 / 0,80 / 0,92 / 0,97). `(h/b)^1.5` bit eşliği için `hb·√hb`. Yerdeki kaldırma artışı aynı kalsın diye `groundEffectLift` yolcu uçaklarında 0,10 → 0,13, savaş uçaklarında 0,08 → 0,14. | `fixedwing-aero.js`, `aero.rs`, `*/spec.js` |
| 2 | A | Tablonun üst irtifasının üstünde itki σ/σ_üst ile düşer (11–20 km izotermal katmanda σ oranı = δ oranı). Rölanti zaten σ ile ölçekleniyor; yakıt akışı itkiyle orantılı. | `fixedwing-engine.js`, `engine.rs` |
| 3 | B | AB artış SFC'si: F-16 `tsfcAB` 5,2e-5 → 0,9e-4 (toplam ≈1,9 lb/lbf/h, ≈25 t/h; 1,0e-4 aralığın üstüne çıktı); F-22 5,0e-5 → 1,2e-4 (tahmin). İsteğe bağlı: F-16 MIL `tsfc` 2,1e-5 → 1,95e-5 (F-22'de de aynı +%9 var; F119 verisi yayımlanmadığından dokunulmaz). | `f16/spec.js`, `f22/spec.js` |
| 4 | B | 737 `Cnb` 0,13 → 0,19, `Cndr` 0,07 → 0,065 → tam dümende β ≈ 20°. Ölçümde kanatçık yine yetmedi (%102): sebep `Cldr`'nin işaretiydi. Modelde dümen + burnu sağa çeviriyor, dikme CG'nin üstünde olduğu için sağ dümen sola yatırır; yani `Cldr` < 0 olmalı. Dört uçakta da işaret çevrildi (737/A320 −0,008, F-16 −0,012, F-22 −0,01). FBW yasaları `Cldr`'yi zaten yatış momenti tabanına katıp sönümlediği için A320/F-16/F-22'de görünür etki ≈ 0. | `*/spec.js` |
| 5 | B | Yan kayma sürüklemesi `0,15·|CYb|·|sin β|` → `0,9·|CYb|·sin²β` (≈10°'de aynı, 1°'de ≈10 kat küçük, β=0'da kırılma yok). | `fixedwing-aero.js`, `aero.rs` |
| 6 | A | Kuyruk-önce teması: touchdown olayı ve sert iniş kontrolleri "herhangi bir temas"ın kenarına bağlıydı. Kuyruk önce değince ana tekerlerin inişi hiç kontrol edilmiyordu: olay yok, batma hızı kontrolü yok. 18 m/s'de yere çarpan F-16 sağlam kalıyordu. Yeni `_wheelWas` / `wheel_was` bayrağı yalnız tekerlek temasının kenarını izliyor. Denetim sırasında bulundu. | `fixedwing.js`, `fixedwing.rs` |

Sonuçlar ve parite durumu: bkz. "Düzeltme sonuçları".

## Düzeltme sonuçları

Ölçüm: `node tools/qa/flight-audit.mjs` (denetim betiği JS iç alanlarını kullanır; Rust tarafı aşağıdaki parite koşusuyla
doğrulanır).

| Ölçüm | Önce | Sonra | Referans |
|---|---|---|---|
| Yer etkisi φ @ h/b 0,1 / 0,25 / 1 (dört uçak) | 0,14 / 0,50 / 0,94 | 0,51 / 0,80 / 0,97 | 0,52 / 0,77 / 0,99 (PHAK) |
| F-16 servis tavanı (100 fpm, maks. AB) | ölçülemedi (Ps tablonun üstünde artıyordu) | 61.900 ft | "50.000 ft üstü" (alt sınır; açık not) |
| F-22 servis tavanı | ölçülemedi | 63.700 ft | ≈65.000 ft (−%2) |
| F-16 maks. AB yakıt akışı (SL statik) | 17,0 t/h | 24,7 t/h (SFC 1,88) | ≈25–26,5 t/h |
| F-22 maks. AB yakıt akışı | 34,8 t/h | 57,6 t/h (SFC 1,80) | ≈60 t/h (tahmin) |
| 737 tam dümen, kanatlar düz, 160 KIAS flap 40 | β 32°, kanatçık yetmiyor | β 20,3°, kanatçık ort. %71 (maks. %81) | ≈15–20° (tahmin), kanatçık > dümen |
| Yan kayma ΔCD @ 1° / 10° | ≈0,0026 / ≈0,026 | 0,0003 / 0,025 | sin²β, β=0'da kırılma yok |
| Kuyruk-önce iniş: touchdown olayı / sert iniş kontrolü | 0 olay / yok | 1 olay / var | — |

Notlar:
- 737 tam dümende ilk 3 saniyede β ≈ 30°'ye çıkıp kanatçık doyuyor; bu, basamak dümen girdisinin aşmasıdır. Kararlı değer
  20°. Denetim satırı artık başlığı kanatçıkla tutmaya çalışmıyor (o döngü ıraksıyordu: Δbaşlık 45°). Bunun yerine kanatları
  düz tutup 10–20 s ortalamasını alıyor.
- A320 kanatlar düz yan kayma β 7,2° (FBW β sınırı); doğrudan yasadaki değerler C4'te.
- Yer etkisi düzeltmesinin yan etkileri:
  - F-22 `vlsFactor` 1,2 → 1,26 (VAPP ≈ 140 kt = vRef). Eski yastıkla saklanan pas kuyruk çarpmasına dönüşüyordu.
  - Yastık azaldığı için inişler biraz daha sert. Otomatik iniş ≈ −300 fpm ile değiyor, hedef `flareSink` 0,45 m/s (≈ −90 fpm).
    `flareHeight` / `flareTau` yeniden ayarı ayrı bir iş (otopilot dosyası Rust oturumunun alanında).
  - A320 "V1'de motor arızası, dümensiz" testi eskiden 89° başlık sapmasına dayanıyordu. O sapma uçağın aşırı yastıkla
    tırmanmasından geliyordu; yeni modelde uçak yerleşiyor. Test artık yan kaymaya dayanıyor (dümenliye göre > 3 kat, > 8°, burun
    ölü motora).
- F-16 servis tavanı 61.900 ft: resmi "50.000 ft üstü" bir alt sınır. Hafif, temiz F-16 için makul ama doğrulanmadı.
- Her düzeltmeye önce eski kodda düşen bir test eklendi (`tests/fixedwing.test.mjs` "physics audit regressions"). Son durum:
  277/277.

Parite ve kayıtlar:
- Native (`--features v8-arm64-fma`) 69/69 ve WASM 69/69 kayıt bit-eşit: fw 28, heli 9, assist 25, route 7. Fw kümesine yeni
  `ceiling` senaryosu eklendi (düzeltme 2).
- JS kayıtları her düzeltmede yeniden üretiliyor; değişen sabit kayıt yok.
- `tests/sim-worker.test.mjs` golden hash'leri yeniden kaydedildi, çünkü tüm sabit kanatlı uçuşlar değişti:
  - "Assist off": 8 sabit kanat koşusu (yer + hava);
  - "Assist on": a320neo yer, f16 hava;
  - rota uçuşu.
  Helikopter hash'leri aynı. Worker ve in-thread her durumda birbirine eşit.
- `npm test`, `npm run test:wasm` ve `cargo test` (gokyuzu-fdm, gokyuzu-parity) yeşil.
- Yeni plan maddesi (C6): yolcu uçaklarında kanatçık aeroelastik kaybı `1/(1+q/rollQref)` iniş hızında bile ≈ %30.
  `1/(1+(q/qref)²)` daha fiziksel, ama `Clda` bununla birlikte kalibre edildiği için yatış hızlarının iki uçakta yeniden
  ayarı gerekir. Uçuş spoiler'ları da yatış kontrolü olarak modellenmiyor.

## Açık kalan büyük model önerileri (C, plan)

**C1. Rüzgâr, türbülans, sıcaklık sapması.** **Yapıldı (claude/ruzgar):** bkz. [ruzgar.md](ruzgar.md). Uygulamada rüzgâr
model durumunda tutuluyor (`setWeather`), kesme FDM'de; otopilot yan rüzgâr düzeltmesi açık iş. İlk taslak (Fable):
- `world.windAt(x, y, z, out)` → kare başına 3 sayı adım girdisine (JS ve Rust FFI yapısına `wind_x/y/z`, `oat_dev`).
- `_airData` içinde `_vb` `vel − wind`'den kurulur: α/β/V/q/Mach/IAS havaya göre, yer teması / nav / yer hızı ataletsel
  `vel` ile kalır. Kuvvet kodu `_vb` üzerinden çözüldüğü için değişmez; rüzgâr 0 iken bit-aynı.
- Sınır tabaka `W(h) = Wref·(h/10)^(1/7)` dünyada hesaplanır, FDM'de değil.
- Türbülans sonra: Dryden birinci derece filtreler, model durumunda saklanan tamsayı xorshift PRNG ile, alt adım başına
  (deterministik, ayırmasız, Rust'ta aynı).
- OAT: `isa(h, dT)`: T += dT, p aynı, ρ = p/(R·T); motorda θ gerçek T'den + düz derecelendirme (flat rating).
- Rüzgâr gelince A320 `betaMax` 8 → ≈15 (38 kt yan rüzgârda decrab için β ≈ 16° gerekir).
- Etki alanı büyük: parite senaryoları, HUD (GS ve TAS ayrımı), otopilot LNAV rüzgâr düzeltmesi, rota ETA.

**C2. Yolcu uçaklarında tırmanma itkisi (CLB).** *(Kapandı: A320neo 22 Aralık, 737 23 Aralık 2026. İtki tabloları Mach 0,4'ten sonra
yayımlanmış tırmanma hızlarını tutuyor; ayrı CLB derecelendirmesi ve kol çentiği yok.)* Kol tam ileri = TOGA meşru, ama CLB derecelendirmesi yok: 65 t,
10.000 ft, 250 KIAS'ta sabit CAS tırmanışı ≈ 4.700 fpm (gerçek ≈ 2.500–3.000). Öneri: `engine.climbRating`
`{ alt: [0, 3000, 9000, 11000], y: [0.80, 0.82, 0.93, 1.0] }`; A/THR'nin CLB sınırı (otopilot `pMaxT`) ve bir CLB kol
çentiği olarak. Otopilot dosyası Rust oturumunun çalışma alanında; onunla koordineli yapılmalı.

**C3. Kanat yüksekliği.** Yer etkisi için kanat yüksekliği `aglCG + 0,6 × gearHeight` yolcu uçaklarında düşük (737'de
1,56 m; gerçek ortalama ≈ 2,5 m). Uçak başına `wingHeightFrac` önerisi. Düzeltme 1'in yeniden ayarı bunu dengelemiyor (yalnız yerdeki kaldırma artışını
koruyor; yerde indüklenmiş sürükleme azalması hâlâ fazla: 737'de 1,56 m'de φ ≈ 0,23, ≈2,6 m'de ≈ 0,39); ayrı düzeltme.

**C4. A320 doğrudan yasa tutarlılığı.** A320 de 737 ile aynı `Cnb 0,13 / Cndr 0,07` değerlerini taşıyor; normal yasada FBW
β sınırı bunu gizliyor. Alternatif/doğrudan yasada da gerçekçi yan kayma için 737 düzeltmesinin A320'ye uygulanması
düşünülmeli (yasa testleriyle birlikte).

**C5. A320 CONF FULL α maks. hızı.** VS1g'nin %12 üstünde (beklenen birkaç %). *(Sorun değil: ölçüm alpha floor devreye girerken kesiliyordu;
kapalıyken 119 kt, VS1g'nin 1,07 katı, öteki kademelerle aynı.)*

**C6. Kanatçık aeroelastik kaybı ve uçuş spoiler'ları.** Bkz. "Düzeltme sonuçları"; iki yolcu uçağında yatış hızı
yeniden kalibrasyonu gerektirir.

**Takip (küçük).** Otomatik iniş flare ayarı (≈ −300 fpm teması; hedef ≈ −90 fpm), Rust oturumuyla koordineli.

## Yeniden üretme

```bash
node tools/qa/flight-audit.mjs
node tests/fixedwing.test.mjs
node tests/helicopter.test.mjs
zsh parity.sh   # Rust eşliği: record.mjs / record-heli.mjs → gokyuzu-parity (native) + wasm-replay.mjs; bkz. rust/gokyuzu-parity
```
