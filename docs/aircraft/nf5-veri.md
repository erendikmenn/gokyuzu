# Northrop F-5A/B ve Canadair NF-5A/B: açık kaynaklı uçuş modeli verileri

Derleme tarihi: 2026-12-08. Tüm SI dönüşümleri bu dosyada yapıldı (1 ft = 0.3048 m, 1 lbf = 4.448 N, 1 lb = 0.4536 kg, 1 US gal = 3.785 L). "(hesap)" yazan değerler kaynakta yok, kaynak değerinden türetildi.
Kaynak kısaltmaları en altta. Bulunamayan değer "bulunamadı" diye yazıldı.

## 1. Boyutlar ve geometri (F-5A, aksi yazılmadıkça)

| Parametre | Değer (SI) | Orijinal | Kaynak |
|---|---|---|---|
| Kanat referans alanı | 15.79 m² | 170.00 ft² | [K1] s.2, [K2] Tablo; NF-5 için de 15.79 m² [K14] |
| Kanat açıklığı (temiz uç) | 7.696 m | 25.25 ft | [K1], [K2] |
| Açıklık (tip-tank dahil) | 7.78 m (Jane's) / 7.83 m (KLu NF-5) / 7.87 m (Türk Yıldızları yayını) | 25 ft 10 in / – / 25.8 ft | [K9], [K13], [K11] |
| Açıklık oranı (AR) | 3.75 | – | [K1], [K2] |
| Sivrilme oranı | 0.20 | – | [K1], [K2] |
| Ok açısı (%25 veter) | 24° | – | [K1], [K2] |
| MAC (referans) | 2.356 m | 7.73 ft | [K1], [K2]; [K7] ref. geometri c = 7.73 ft |
| Kök veteri | 3.420 m | 11.22 ft | [K2] |
| Uç veteri | 0.683 m | 2.24 ft | [K2] |
| Profil | NACA 65A004.8 (modifiye), açıklık boyunca sabit, %4.8 kalınlık; NACA (.65)50 orta hattı ile kamburluk, %1 hücum kenarı düşüklüğü gibi görünür; %82 veter gerisi düz çizgiler, 7° firar kenarı açısı | – | [K2] s.12 |
| Dihedral | 0° | – | [K1], [K2] |
| Geliş (incidence) açısı | 0° | – | [K1], [K2] |
| Toplam uzunluk F-5A | 14.38 m (14.376 m, [K1] Şekil 1) | 47 ft 2 in | [K1], [K9], [K5] |
| Toplam uzunluk F-5B | 14.12 m | 46 ft 4 in | [K6], [K9] |
| Uzunluk NF-5A / NF-5B | 14.36 m / 15.04 m | – | [K13] (KLu verisi; NF-5B değeri F-5B'den farklı, bkz. çelişkiler) |
| Yükseklik F-5A | 4.01 m | 13 ft 2 in | [K5], [K9] (Jane's metrik değeri "4.28 m" yazım hatası, bkz. not) |
| Yükseklik F-5B | 3.99 m | 13 ft 1 in | [K6], [K9] |
| Yükseklik NF-5 | 4.0 m (KLu) / 4.02 m (Türk Yıldızları) | – | [K13], [K11] |
| Yatay kuyruk toplam alan | 5.48 m² | 59 ft² | [K2] |
| Yatay kuyruk açık (exposed) alan | 3.07 m² | 33.03 ft² | [K2] |
| Yatay kuyruk AR (exposed) / sivrilme | 2.88 / 0.33 | – | [K2] |
| Yatay kuyruk ok (%25) | 25° | – | [K2] |
| Yatay kuyruk "cathedral" (anhedral) | 4° (aşağı) | – | [K2]; F-5E için -4° [K3] |
| Yatay kuyruk MAC (exposed) | 1.122 m | 3.68 ft | [K2] |
| Yatay kuyruk açıklığı | 4.28 m | 14 ft 1 in | [K9] |
| Yatay kuyruk profili | NACA 65A004 (modifiyesiz), tamamen hareketli | – | [K2] |
| Dikey kuyruk açık alan | 3.83 m² | 41.2 ft² | [K2] |
| Dikey kuyruk AR / sivrilme (exposed) | 1.22 / 0.25 | – | [K2] |
| Dikey kuyruk ok (%25) | 25° | – | [K2] |
| Dikey kuyruk MAC (exposed) | 1.990 m | 6.53 ft | [K2] |
| Dikey kuyruk profili | NACA 65A004 modifiye (%72 veter gerisi düz) | – | [K2] |
| Dümen alanı | F-5A için bulunamadı (F-5E: 0.60 m² / 6.42 ft²) | – | [K3] (F-5E) |
| İz (track) | 3.35 m | 11 ft 0 in | [K9] |
| Dingil açıklığı (wheelbase) F-5A | 4.67 m | 15 ft 4 in | [K9] |
| Dingil açıklığı F-5B | 5.94 m | 19 ft 6 in | [K9] |
| Ana tekerlek istasyonu (pitot ucundan) | 9.09 m (ağırlık merkezinin 0.69 m arkası) | – | [K28] çizimi, iki fotoğrafla doğrulandı (§1.1). Önceki 8.95 m ve 1.20 m, tek fotoğraftan okunmuştu |
| Ana tekerlek → lüle çıkışı (yatay) | 5.22 m | – | [K28] |
| Kuyruk sürtme açısı (amortisör statik) | 13.7° (lüle alt dudağı; stabilatör uçları 14.4°) | – | Model geometrisi (hesap). Yayımlanmış F-5A değeri bulunamadı |
| NF-5A uzatılabilir burun dikmesi | kalkışta gövde açısını +3° (KLu kaynağında 3.3°) artırır; NF-5B'de yok | – | [K12], [K13b], [K10] |

### 1.1 Üç görünüş (Three-view)

Modelin gövdesi ABD Hava Kuvvetleri'nin ölçülü F-5A üç görünüş çizimine göre kuruldu [K28]. Çizimde yazan ve aynen kullanılan ölçüler:

| Ölçü | inç | m |
|---|---:|---:|
| Toplam uzunluk (pitot dahil) | 563.32 | 14.308 |
| Dingil açıklığı | 184.49 | 4.686 |
| İz | 132.58 | 3.368 |
| Yükseklik | 158.10 | 4.016 |
| Kanopi tepesi | 100.5 | 2.553 |
| Hava alıkları üstünden genişlik | 70.42 | 1.789 |
| Kanat veter düzleminin yerden yüksekliği | 48.90 | 1.242 |
| Kök / uç veteri | 134.65 / 26.93 | 3.420 / 0.684 |
| Uç tanklar dahil açıklık | 310 | 7.874 |
| Stabilatör veterleri ve açıklığı | 80 / 20, 169.58 | 2.032 / 0.508, 4.307 |
| Dikey kuyruk uç veteri | 28 | 0.711 |

Hücum kenarı kanatta 32°, stabilatörde 32.75°. Stabilatör 4° aşağı eğimli, kanatta eğim ve geliş açısı yok. Yazılı ölçülerin arasındaki her şey çizimden metrik ızgarayla okundu (±2 cm). Sonra açık lisanslı altı fotoğrafın kameraları birlikte çözülerek denetlendi. İstasyon `s` pitot ucundan geriye, `z` yerden yukarıdır.

- **Ağırlık merkezi:** s 8.40 m, %18 MAC. NASA CR-2484 kalkışta %16.6, inişte %22 verir [K2]. Ana tekerlekler bunun 0.69 m arkasında.
- **Kokpit:** bakış noktası s 5.78 m. İki yan fotoğrafta (71-3046 ve 71-3049) koltuk başlığı 5.80–5.85 m'de, pilotun kaskı 5.64–5.72 m'de okunuyor. Nişangâh camının üst kenarı ön cama 1 cm kalıyor, kokpit bu yüzden daha öne alınamıyor.
- **Kokpitin içi:** açık gri gösterge panosu, siyah alt panolar, kanopi çerçevesinin iç yüzündeki cıvatalı yay, yan duvarın bölmeleri, hava çıkışı ve sağ duvardaki kanopi kolu ile beyaz "CAUTION" levhası Kanada yapımı CF-5'in üç açık lisanslı fotoğrafından (Borden 1–3) okundu. Aynı hattın uçağıdır; ölçüler fotoğraftan orantıyla alındı, ±2 cm. Sağdaki levha Borden 1'de okunuyor: kırmızı yazı kanopi kolunun 50 knot'un üstünde geriye çekilmemesini söylüyor, altında kapalı ve açık yönünü gösteren iki ok kutusu var; oyunda kısaltıldı. **Tahmin:** soldaki levha, kanopi rayındaki kancalar ve itme çubuğu, sağdaki tutamak, harita cebi, bağlantı kutusu, dirseklikler ve koltuğun arkasındaki duvar fotoğraflarda görülmüyor; tipin olağan donanımı olarak çizildi. **Tahmin:** Türk Yıldızları pilotunun kokpitte anti-g pantolonu, yelek, diz tahtası ve saat taşıdığı fotoğrafta görülmedi. Bu sınıftaki uçaklarda olağan donanım çizildi. Tulumun kırmızısı 71-3046'nın dış fotoğrafındandır.
- **Belirsizlik:** kapak ve panel çizgileri fotoğraftan okundu, yaklaşık ±3 cm. Tekerlek yuvalarının içi ve kapakların menteşe yerleri fotoğraflara göre tahmindir. Uzun burun kapağı ile gövdedeki iki ana kapak takım inince yeniden kapanır: uçarken takımı açık 2012 fotoğrafında ve inişteki 71-3049'da kapalılar. Park hâlindeki 71-3039'da hidrolik basınç olmadığı için sarkıyorlar. Kanopinin ardındaki fırlatma koltuğu aynı iki fotoğraftan kuruldu. Koltuğun tipi doğrulanmadı, yalnız görünen biçim (baş kutusu, iki kiriş, yandaki borular) çizildi.
- **Fotoğraftan okunan ayrıntılar:** bacak kapaklarının ana hattı açık lisanslı K-3020 karın fotoğrafından ve 71-3049'un inişinden (arka kenar menteşeye doğru geriye açılır, iç ön köşe kesik), uç tankın düz kesik kuyruğu 71-3046'dan (tank s 10.854 m'de biter), yardımcı hava alığı panjuru s 10.08–10.36 m, z 1.33–1.73 m olarak 71-3046 (kapalı) ile 71-3048 ve 71-3049'dan (inişte açık) okundu. "TÜRK HAVA KUVVETLERİ" ve "TURKISH AIR FORCE" yazıları kelime kelime yerleştirildi, s 11.50'deki iki tahliye yarığı fotoğraftaki gibi kelime aralığına gelir.

## 2. Kütle ve yakıt

| Parametre | F-5A | F-5B | NF-5A | NF-5B | Kaynak |
|---|---|---|---|---|---|
| Boş ağırlık | 3,667 kg (8,085 lb) | 3,792 kg (8,361 lb) (hesap) | 4,010 kg | 4,120 kg | [K5], [K6], [K9]; NF: [K13], [K14] |
| Muharebe ağırlığı | 5,206 kg (11,477 lb) | bulunamadı | – | – | [K5] |
| Brüt / temiz kalkış | 6,093 kg (13,433 lb) [K5]; temiz kalkış 5,897 kg (13,000 lb) [K8] | – | – | – | [K5], [K8] |
| Kalkış (2× Sidewinder) | 6,204 kg (13,677 lb) | 5,920 kg (13,051 lb) | – | – | [K9] |
| Azami kalkış | 9,379 kg (20,677 lb) | 9,299 kg (20,500 lb) | 9,990 kg (KLu) / 9,900 kg (diğer) | 8,260 kg | [K9], [K5]; [K13], [K14] |
| Türk Yıldızları yayımlanan ağırlık | – | – | 6,663 kg (14,689 lb) (gösteri konfigürasyonu, A/B ayrımı yok) | | [K11] |
| Azami iniş ağırlığı | 9,006 kg (19,857 lb) | – | – | – | [K9] |
| İç yakıt (kullanılabilir) | 2,207 L (583 US gal), iki entegre gövde tankı | aynı | bulunamadı (iç yakıt farkı kaynakta yok; fark dış yakıtta) | | [K5], [K6] |
| İç yakıt kütlesi | ≈1,710 kg (hesap: JP-4 ≈0.775 kg/L varsayımı) | | | | (hesap) |
| Tip-tank | 2 × 189 L (2 × 50 US gal) = 378.5 L | aynı | Türk Yıldızları'nda tip-tanklar duman sıvısı haznesine dönüştürüldü (yakıt sisteminden ayrıldı) | | [K5]; [K15], [K11] |
| Dış tanklar | 3 × 568 L (150 US gal); toplam yakıt 4,289 L (1,133 US gal) | | NF-5: 150 veya 275 US gal kanat altı tankları | | [K5]; [K12] |

Atalet momentleri (F-5A): Teper [K7] tablosunda 14 uçuş koşulu için Ix/Iy/Iz verilmiş, ancak NTRS OCR metni okunaksız; sayılar PDF görüntüsünden elle okunmalı. Karşılaştırma için F-5F (12,950 lb): Ix 6,295, Iy 74,208, Iz 78,468 kg·m² [K4] (F-5A için değil).

## 3. Motor

| Parametre | J85-GE-13 (F-5A/B) | J85-CAN-15 (CF-5/NF-5, Orenda lisansı) | Kaynak |
|---|---|---|---|
| Kuru (MIL) itki, SL statik | 12.10 kN (2,720 lbf) | 13.01 kN (2,925 lbf) | [K16] NASA TM X-2726; NF: [K11] |
| Art yakıcılı itki | 18.15 kN (4,080 lbf) | 19.13 kN (4,300 lbf) | [K16]; [K17], [K3b] |
| Hava debisi | 20 kg/s (44 lb/s) @ 16,500 rpm | bulunamadı | [K16] |
| Kompresör basınç oranı | 6.9 (8 kademe eksenel, 2 kademe türbin) | bulunamadı | [K16] |
| SFC kuru (MIL) | ≈1.03 kg/(daN·h) ≈ 1.01 lb/(lbf·h) [K18]; diğer kaynak 1.26 lb/(lbf·h) [K19] | bulunamadı | [K18], [K19] (çelişkili) |
| SFC art yakıcı | ≈2.22 kg/(daN·h) ≈ 2.26 lb/(lbf·h) [K18]; 2.22 [K19] | bulunamadı | [K18], [K19] |
| Değişken alanlı lüle | 12 yaprak, 3 hidrolik aktüatör; tek güç kolu | – | [K16] |
| Rölanti→MIL/AB ivmelenme süresi | bulunamadı | bulunamadı | – |

Not: [K18]/[K19] ikincil (ders notu / AIAA öğrenci raporu). Kuru SFC belirsiz: 1.0-1.26 aralığında.

## 4. Performans

| Parametre | Değer | Kaynak |
|---|---|---|
| Azami hız F-5A (36,000 ft / 10,973 m) | Mach 1.40 (925 mph, 1,489 km/h) | [K5], [K9], [K8] |
| Azami seviye uçuş F-5A (Northrop drag verisine göre) | Mach 1.35 | [K20] NASA TM 81237 |
| Azami hız F-5B | Mach 1.34 (885 mph) | [K6], [K9] |
| NF-5 azami hız | Mach 1.48 (KLu) / 710 kt (Türk Yıldızları; muhtemelen IAS dalış limiti) | [K13], [K11] |
| Azami dalış hızı | 710 KIAS (1,315 km/h), Mach 1.72 | [K9], [K20] |
| Ekonomik / tasarım seyir | Mach 0.87 (Jane's) / Mach 0.895 (tasarım & azami menzil seyri) | [K9], [K20] |
| Art yakıcısız azami seyir (36,000 ft) | Mach 0.96-0.97 | [K9], [K5] |
| SL tırmanma oranı | 28,700 ft/dk (146 m/s) [K9]; 28,600 [K8]; 30,400 [K5] | çelişkili |
| Servis tavanı | >50,000 ft (15,240 m) [K9]; 50,500 ft F-5A, 52,000 ft F-5B [K5][K6]; NF-5 14,500 m [K13] | |
| Tek motor servis tavanı | >34,000 ft (10,363 m) | [K9] |
| Stall (flaplar açık) | F-5A 147 mph (128 kt, 66 m/s); F-5B 138 mph (120 kt) | [K5], [K6] |
| Teker koyma hızı | 130 kt (67 m/s) | [K8] |
| NF-5 iniş hızı | 260 km/h (140 kt) | [K13] |
| Kalkış koşusu | F-5A 808 m (2,650 ft, 13,677 lb); F-5B 671 m (2,200 ft) | [K9], [K5] |
| İniş (50 ft'ten, paraşüt ile) | F-5A 1,189 m (3,900 ft); F-5B 3,800 ft | [K5], [K6] |
| g limitleri | +7.33 g (F-5A/B: yarım yakıt ağırlığında tasarım) / -3.0 g | +7.33: [K21] Northrop/Stuart; +7.33/-3.0: [K11] |
| Türk Yıldızları gösteri hızları / g | ≈160-550 kt; kol figürleri 5.5-6 g | [K11] |

### Oyundaki uçağın ölçülen değerleri

`node tests/fixedwing.test.mjs nf5` çıktısı (22 Aralık 2026, 6,0 t; stall 5,2 t). Uçuş modelinin katsayıları değişmedi, yalnız
tekerlek ve kuyruk noktaları §1.1'deki yerlerine alındı.

| Ölçüm | Oyunda | Yayımlanmış | Fark |
|---|---|---|---|
| Azami hız, 11 km, art yakıcı | Mach 1,39 | Mach 1,40 [K5][K9] | −%1 |
| Azami hız, 12 km, art yakıcısız | Mach 0,97 | Mach 0,96–0,97 [K5][K9] | 0 |
| Azami hız, deniz seviyesi | 679 KIAS | 710 KIAS sınır [K9][K11] | sınırın altında |
| En iyi tırmanma, deniz seviyesi | 26.925 ft/dk | 28.600–28.700 ft/dk [K8][K9]; 30.400 ft/dk [K5] | −%6; −%11 |
| Servis tavanı | 15.469 m | 14.500 m NF-5 [K13], 15.240–15.390 m F-5A [K9][K5] | +%6,7 (NF-5); +%0,5 – +%1,5 (F-5A) |
| Stall, flaplı | 130 kt | 128 kt [K5] | +%2 |
| g sınırları | +7,18 / −3,08 | +7,33 / −3,0 [K21][K11] | −%2 / +%3 |
| Kalkış koşusu, art yakıcı | 636 m | 808 m [K9]; NF-5'in ağırlığına ve itkisine çevrilince ≈717 m | −%21; çevrilmiş değere göre −%11 |
| İniş, paraşütsüz, frenle | 1.125 m (koşu) | 1.189 m (50 ft'ten, paraşütle) [K5] | doğrudan karşılaştırılamaz |
| Teker koyma hızı, elle iniş denemesi | 171 kt | 130 kt F-5A [K8], 140 kt NF-5 [K13] | +%22 – +%32; deneme pilotu hızlı yaklaşıyor, uçağın flaplı stall hızı 130 kt |
| Kuyruk değme açısı | 13,7° | bulunamadı; üç görünüşten hesap | – |

Kalkış koşusunun çevrimi: koşu ≈ ağırlık² / itki; 808 m × (6.000 / 6.204)² × (18,15 / 19,13) ≈ 717 m. Kalan farkın nedeni büyük
olasılıkla giriş kayıpları: motorun itkisi tezgâh değeridir, takılı motorunki için açık bir sayı bulunamadı.

### Aerodinamik katsayılar

| Katsayı | Değer | Kaynak |
|---|---|---|
| CL_alpha, Cm_alpha, Cm_q, Cm_δe, yanal türevler | F-5A için 14 uçuş koşulunda (M 0.2-1.25, SL-40,000 ft) tablo mevcut (rüzgâr tüneli + uçuş testi düzeltmeli; ref. S=170 ft², b=25.25 ft, c=7.73 ft); NTRS OCR'si okunaksız olduğu için sayı aktarılmadı | [K7] Teper, NASA CR-96008, Bölüm VI (asıl kaynak: Jex & Nakagawa, STI TM 239-4, 1964) |
| CD0 | Sayısal değer bulunamadı. Asıl kaynak: Ackerman & Warren, "F-5 Basic Aerodynamic Drag Data", Northrop NOR-64-2 (1964), kamuya açık kopyası bulunamadı. Vallone (2010) F-5 CD0'ını yaklaşık 0.02 (subsonik) → ≈0.04 (M≈1.1) olarak grafik üzerinde gösteriyor (sayısal tablo yok) | [K20], [K22] |
| CLmax | bulunamadı (wind-up turn CL-α kayıtları [K2] Şekil 11 vb.'de grafik olarak var) | [K2] |
| Yükseliş eğrisi, tampon (buffet) başlangıcı | [K1], [K2] ve 1/7 ölçekli model raporu [K23]'te grafik olarak | |

## 5. Kumanda yüzeyleri

| Yüzey | F-5A/B değeri | Kaynak / not |
|---|---|---|
| Yatay stabilizatör (tamamen hareketli) | Northrop yapı tanımı: +5° (burun yukarı) / -20° (burun aşağı) — işaret kuralı belirsiz; F-5A 1/7 model: -20° ile +10° arası | [K21]; [K23] (model, 5° adımlarla) |
| Yatay stabilizatör (karşılaştırma, F-5E) | 17° firar kenarı yukarı, 5.5° aşağı; F-5F 20° yukarı | [K3], [K4] (F-5A değil) |
| Aileron | F-5A için bulunamadı. F-5E: 35° yukarı / 25° aşağı (ilk test serisinde 18°/14°) | [K3] (F-5E) |
| Dümen | F-5A için bulunamadı. F-5E: ±30° | [K3] (F-5E) |
| Hücum kenarı (LE) flapı | %15 veter, yerleşik burulmalı; tam açık nominal 23° (kökte ölçülür), uçta daha az (OCR'de okunaksız) | [K2] |
| Firar kenarı (TE) flapı | tam açık 20° | [K2] |
| NF-5 manevra flapları | Elektrikli LE+TE flaplar bir kontrol kutusuyla senkronize; sağ gaz kolundaki başparmak düğmesiyle; anlık dönüş hızında ~%50 artış iddiası; tek ayarlı manevra flapı | [K10], [K21] (Whitford alıntısı) |
| Yardımcı hava alıkları (kanadın ardında, iki yanda panjur) | F-5E: Mach 0,4'te (255 ± 10 KIAS) kapanır, 0,375'te (235 ± 5 KIAS) açılır. F-5E'ye CF-5 ve NF-5'ten geçti; NF-5 için ayrı bir sayı bulunamadı. İtkiye katkısı (kapalı kalırsa ≈−%7) uçuş modelinde ayrıca yok | [K29] (F-5E), [K30] |
| Hava freni (speed brake) | F-5A için sapma/alan bulunamadı. F-5E: 45°, 0.57-0.60 m² | [K4] (F-5E) |
| Stabilite artırma (SAS) | F-5A: yunuslama ve sapma damperi, kazanç dinamik basınçla planlanmış (Kθ ≈0.2, Kψ ≈1.35 deg/deg/s okunuyor) | [K7] Şekil VI-2 (OCR, doğrulayın) |

## 6. Türk Yıldızları (134. Akrotim Filo, Konya)

| Konu | Bilgi | Kaynak |
|---|---|---|
| Kuruluş | 7 Kasım 1992; ilk gösteri 18 Haziran 1993 (Akıncı, 4 uçak) | [K11], [K15] |
| Gösteri uçak sayısı | 4 (1993) → 6 (1994) → 7 (1995) → 8 (30 Mart 2004'ten beri) | [K11], [K15], [K24] |
| Filo envanteri | 7 NF-5A 2000 (tek kişilik) + 6 NF-5B 2000 (çift kişilik) [K15]; 2011'de 10 NF-5A + 6 NF-5B [K25]; 2022'de 15 NF-5 [K26] | çelişkili, zamana göre değişiyor |
| Tip | Canadair NF-5A/B (eski KLu, 1989'da Türkiye'ye 60 uçak; 54 NF-5A + 6 NF-5B), 2010'dan itibaren NF-5 2000 modernizasyonu | [K10], [K14b], [K11] |
| Mürettebat | NF-5A tek, NF-5B iki kişi (tandem) | [K11] |
| Renk düzeni | kırmızı-beyaz (takım renkleri: kırmızı, beyaz, gri); yeni boya 2012/2013'te | [K15], [K25] |
| Duman sistemi | Kanat ucu tip-tankları yakıt sisteminden ayrıldı, hidrolik pompa eklendi; tanklardaki renkli sıvı (boya) egzoz bölgesine pompalanıyor, egzoz sıcaklığıyla duman oluşuyor; pilot lövyedeki top tetiğiyle çalıştırıyor | [K15] (tr/en Wikipedia; birincil kaynak: turkyildizlari.tsk.tr), [K11] |
| Duman renkleri | Kırmızı ve beyaz; aynı boru hattıyla her uçak kırmızı ya da beyaz verebiliyor | [K11], [K27] |
| Diğer değişiklikler (1993-94, Eskişehir 1. HİBM) | Toplar, chaff/flare sökülüp kaplandı; panel yeniden düzenlendi, aynalar artırıldı; 2000'de 3 eksenli video kayıt | [K15], [K11] |
| Kollar arası mesafe | ~1 m'ye kadar | [K11], [K26] |

## 7. Canadair NF-5 farkları (F-5A'ya göre)

- Motor: Orenda lisanslı J85-CAN-15, 4,300 lbf AB / 2,925 lbf kuru [K17], [K11].
- Geliştirilmiş hava girişleri, motor bölmesinde ek hava kapakları [K12].
- Güçlendirilmiş kanat yapısı ve manevra LE/TE flapları (NF-5'e özgü, CF-5'te yok) [K10].
- NF-5A'da iki konumlu (uzatılabilir) burun dikmesi, kalkışta ~+3° [K12], [K3b]; NF-5B'de yok [K12].
- Dış yakıt kapasitesi artırıldı (daha büyük dış tanklar, 275 US gal); iç yakıt farkı kaynaklarda yok [K10], [K12].
- Kuşa dayanıklı ön cam, kanca, Doppler navigasyon [K12], [K10].

## 8. Belirsizlikler ve çelişkiler

1. Azami hız: Mach 1.40 (Jane's/Baugher) ile Mach 1.35 (NASA TM 81237, Northrop verisine dayalı seviye uçuş) arasında fark var. NF-5 için Mach 1.48 (yalnız KLu kaynağı). Türk Yıldızları'nın "710 kt" değeri Jane's'teki 710 KIAS dalış limitiyle aynı. Büyük olasılıkla Vmax değil.
2. Tırmanma: 28,600 / 28,700 / 30,400 ft/dk. 30,400 değeri ikincil kaynaktan (Angelucci/Taylor).
3. J85-GE-13 kuru itki: 2,720 lbf (NASA TM X-2726, GE derecelendirmesi) ile 3,050 lbf (AAMA müzesi) farklı. NASA değerini kullanın. aviationsmilitaires.net'teki "4,850 lbf AB" yanlış görünüyor.
4. Kuru SFC: 1.01 ile 1.26 lb/(lbf·h). İki kaynak da ikincil.
5. Uç tank dahil açıklık: 7.78 / 7.83 / 7.87 m.
6. Jane's özetinde (yokochin.com) F-5A yüksekliği "4.28 m" yazılmış. Bu yazım hatası: 13 ft 2 in = 4.01 m. F-5B boş ağırlığı da "1,792 kg" diye hatalı (8,361 lb = 3,792 kg).
7. NF-5B uzunluğu 15.04 m (KLu), F-5B 14.12 m. Fark, burun probu/pitot dahil ölçümden kaynaklanıyor olabilir; doğrulanmadı.
8. NF-5A azami kalkış 9,990 / 9,900 kg; NF-5B 8,260 kg değeri F-5B'ye göre düşük ve şüpheli.
9. Stabilizatör sapması: Northrop/Stuart "+5° burun yukarı / -20° burun aşağı" diyor. Burada büyük olasılıkla firar kenarı işaretleri kastediliyor (yukarı kumanda için firar kenarı yukarı 20°), ama işaret kuralı açık değil. F-5E spin raporunda 17° firar kenarı yukarı / 5.5° aşağı.
10. Aileron, dümen ve hava freni için F-5A'ya özgü sapma değeri açık kaynakta bulunamadı. Tablodaki değerler F-5E'ye ait. T.O. 1F-5A-1 yalnız ücretli tarama olarak satılıyor (ücretsiz açık sürüm bulunamadı).
11. Türk Yıldızları envanteri yıla göre değişiyor (13 / 15 / 16 uçak).
12. "Gösteri sıvısı" bileşimi (boya ya da dizel/parafin bazlı) birincil kaynakta açık değil. Yalnızca "renkli boya/sıvı" deniyor.

13. Uzunluk: ölçülü çizim 14.308 m (46 ft 11.3 in) [K28], KLu verisi 14.36 m [K13], Jane's 14.38 m [K9]. Model çizimi izler.

## Kaynaklar

- [K1] Hwang, C.; Pi, W.S., "Transonic Buffet Behaviour of Northrop F-5A Aircraft", AGARD-R-624 / NASA-CR-140939, 1974, s.2 (kanat verisi, Şekil 1). https://ntrs.nasa.gov/api/citations/19750001982/downloads/19750001982.pdf
- [K2] Hwang, C.; Pi, W.S., "Investigation of Northrop F-5A Wing Buffet Intensity in Transonic Flight", NASA CR-2484, Kasım 1974, Bölüm 2.1 (kanat/kuyruk/profil/flap verisi). https://ntrs.nasa.gov/api/citations/19750004862/downloads/19750004862.pdf
- [K3] Scher, S.H.; White, W.L., "Spin-Tunnel Investigation of a 1/20-Scale Model of the Northrop F-5E Airplane", NASA TM SX-3556, 1977, Tablo I ve "Model" bölümü (F-5E kumanda sapmaları). https://ntrs.nasa.gov/api/citations/19980227417/downloads/19980227417.pdf
- [K3b] DCS F-5E-3 Flight Manual (Belsimtek), Bölüm 1 tarihçe (CF-5/NF-5, J85-CAN-15, iki konumlu burun dikmesi; ikincil). https://www.digitalcombatsimulator.com/upload/iblock/528/DCS%20F-5%D0%95-3%20Flight%20Manual_ENG.pdf
- [K4] Edwards, O.R., "Northrop F-5F Shark Nose Development", NASA CR-158936, 1978, Tablo 1-2 (F-5E/F geometri ve atalet). https://ntrs.nasa.gov/api/citations/19790001876/downloads/19790001876.pdf
- [K5] J. Baugher, "Northrop F-5A Freedom Fighter" (kaynakları: Angelucci & Bowers, *The American Fighter*; Taylor, *Jane's American Fighting Aircraft of the 20th Century*). https://www.joebaugher.com/usaf_fighters/f5_2.html (ayna: aircraftinformation.info)
- [K6] J. Baugher, "Northrop F-5B Freedom Fighter". https://www.aircraftinformation.info/JB_AIF/usaf_fighters/f5_3.html
- [K7] Teper, G.L., "Aircraft Stability and Control Data", NASA CR-96008 (STI), Nisan 1969, Bölüm VI F-5A. https://ntrs.nasa.gov/api/citations/19690022405/downloads/19690022405.pdf
- [K8] Butz, J.S., "F-5: Little Plane", *Air Force / Space Digest*, Aralık 1964, "Performance Summary" tablosu. https://www.airandspaceforces.com/PDF/MagazineArchive/Documents/1964/December%201964/1264F-5.pdf
- [K9] Jane's All the World's Aircraft F-5A/B girişinin özeti (yokochin.com yeniden yayını; birincil kaynak Jane's). http://yokochin.com/data/flight/f5.html
- [K10] J. Baugher, "Canadair NF-5 for the Netherlands". https://www.aircraftinformation.info/JB_AIF/usaf_fighters/f5_22.html
- [K11] European Airshows, "Turkish Stars", Türk Yıldızları'nın yayımladığı teknik verilere dayanıyor. https://www.europeanairshows.co.uk/performers/turkish-stars
- [K12] IPMS Nederland, "3. KLu Northrop NF-5". https://ipms.nl/artikelen/nedmil-luchtvaart/vliegtuigen-n/vliegtuigen-n-northrop-nf5/vliegtuigen-n-northrop-nf5-3
- [K13] IPMS Nederland, "INFO Northrop NF-5" (KLu verileri). https://ipms.nl/artikelen/nedmil-luchtvaart/vliegtuigen-n/vliegtuigen-n-northrop-nf5/vliegtuigen-n-northrop-nf5-info
- [K13b] Aircraftpedia, "Canadair NF-5B" (ikincil). https://aircraftpedia.co.uk/aircraft/canadair-nf-5b-freedom-fighter/
- [K14] K.W. Jonker, "Northrop NF-5". https://www.kw.jonkerweb.net/ (NF-5 makalesi)
- [K14b] Karo-aviation, "Service history of the NF-5 with the RNLAF". https://www.karo-aviation.nl/photo/RNLAF/pages/NF-5%20rnlaf.htm
- [K15] Vikipedi, "Türk Yıldızları" / Wikipedia, "Turkish Stars" (ikincil; birincil kaynak https://www.turkyildizlari.tsk.tr/ , JS ağırlıklı site, metin okunamadı). https://tr.wikipedia.org/wiki/T%C3%BCrk_Y%C4%B1ld%C4%B1zlar%C4%B1
- [K16] Diehl, L.A., "Measurement of Gaseous Emissions from an Afterburning Turbojet Engine at Simulated Altitude Conditions", NASA TM X-2726, 1973, "Apparatus" bölümü. https://ntrs.nasa.gov/api/citations/19730009194/downloads/19730009194.pdf
- [K17] Brisken, Howell, Ewing (GE), "J85 Rejuvenation Through Technology Insertion", DTIC ADP010433, Tablo 1. https://archive.org/stream/DTIC_ADP010433/DTIC_ADP010433_djvu.txt
- [K18] R. Jakubowski, "Gas Turbine Engines" ders notu, Rzeszów Teknik Üniv. (turbojet karşılaştırma tablosu). https://robert-jakubowski.v.prz.edu.pl/
- [K19] ITU BeEngine, AIAA 2015-16 Undergraduate Engine Design, Tablo 1.5. https://aiaa.org/wp-content/uploads/2024/12/2ndplaceundergradenginedesign.pdf
- [K20] Axelson, J.; Hill, G.C., "Comparisons of AEROX Computer Program Predictions of Lift and Induced Drag with Flight-Test Data", NASA TM 81237, 1981, F-5 bölümü ve Tablo 2. https://ntrs.nasa.gov/api/citations/19810021544/downloads/19810021544.pdf
- [K21] Stuart, W.G. (Northrop), "Northrop F-5 Case Study in Aircraft Design", AIAA Professional Study Series, 1978 (yapı tasarım kriterleri: 7.33 g; stabilizatör sapması; Whitford alıntısı). http://ciar.org/ttk/mbt/air/air.usa.f5.f5e.f-5e_case_study_in_aircraft_design.pdf
- [K22] Vallone, M., "Parameter Estimation of Fundamental Technical Aircraft Information Applied to Aircraft Performance", Cal Poly yüksek lisans tezi, 2010. https://digitalcommons.calpoly.edu/cgi/viewcontent.cgi?article=1401&context=theses
- [K23] Hwang, C.; Pi, W.S., "Investigation of steady and fluctuating pressures ... one-seventh scale model of the F-5A aircraft", NASA CR (NAS2-8734), 1978. https://ntrs.nasa.gov/citations/19790004833
- [K24] MigFlug, "Turkish Stars". https://migflug.com/display-teams/turkish-stars/
- [K25] Milavia, "Turkish Stars". https://www.milavia.net/airshows/display-teams/turkish-stars/
- [K26] Anadolu Ajansı, "Türk Yıldızları 30 yıldır gökyüzünü kırmızı beyaza boyuyor", 8 Temmuz 2022. https://mobil.aa.com.tr/tr/gundem/turk-yildizlari-30-yildir-gokyuzunu-kirmizi-beyaza-boyuyor/2632957
- [K27] aerobaticteams.net, "Turkish Stars report from BIAF 2009". https://aerobaticteams.net/en/resources/i281/Turkish-Stars-report-from-BIAF-2009.html
- [K28] USAF, "Northrop F-5A Freedom Fighter 3-view line drawing" (ölçülü üç görünüş, kamu malı), Wikimedia Commons. https://commons.wikimedia.org/wiki/File:Northrop_F-5A_Freedom_Fighter_3-view_line_drawing.png
- [K29] Belsimtek / Eagle Dynamics, "DCS F-5E-3 Flight Manual", §5.1 "Auxiliary intake doors" (gerçek uçağın el kitabına dayanan simülatör kitabı; ikincil kaynak). https://www.digitalcombatsimulator.com/upload/iblock/528/DCS%20F-5%D0%95-3%20Flight%20Manual_ENG.pdf
- [K30] J. Baugher, "Northrop F-5E Tiger II" (arka gövdedeki panjurların CF-5/NF-5'ten geldiği). https://www.aircraftinformation.info/JB_AIF/usaf_fighters/f5_25.html
