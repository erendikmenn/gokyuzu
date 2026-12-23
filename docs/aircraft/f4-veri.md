# McDonnell Douglas F-4E 2020 Terminator (Türk Hava Kuvvetleri): açık kaynaklı uçuş modeli ve modelleme verileri

Derleme tarihi: 2026-12-22. Tüm SI dönüşümleri bu dosyada yapıldı (1 ft = 0.3048 m, 1 in = 25.4 mm, 1 lbf = 4.448 N, 1 lb = 0.4536 kg, 1 US gal = 3.785 L, 1 kt = 1.852 km/h, 1 slug·ft² = 1.3558 kg·m²). "(hesap)" yazan değerler kaynakta yok, kaynak değerinden türetildi. "(ölçüm)" yazanlar çizim veya fotoğraf üzerinde bu çalışmada ölçüldü. "(okuma)" yazanlar grafikten gözle okundu, ±%3 civarı hata taşır.
Kaynak kısaltmaları en altta. Bulunamayan değer "bulunamadı" diye yazıldı.

F-4E/2020 için yayımlanmış bir uçuş el kitabı yok. Uçuş verisi aynı gövde, kanat ve motorun slatlı F-4E el kitabından geliyor. Bu yüzden her satırda sürüm etiketi var:

- **[S]** slatlı F-4E, J79-GE-17 (T.O. 1F-4E-1, 1979). Türk uçağına en yakın kaynak.
- **[E0]** slatsız F-4E, %5 rüzgâr tüneli modeli (tam ölçek = ×20, hesap).
- **[DS]** F-4D gövdesi + slatlı kanat, rüzgâr tüneli modeli.
- **[C]** F-4C (kısa burun, hücum kenarı flabı). Türevler buradan.
- **[J]** F-4J (US Navy SAC, 1973). Yalnız karşılaştırma ve iniş takımı ölçüsü için.
- **[2020]** Türk F-4E/2020'ye özel.

## 1. Boyutlar ve geometri

| Parametre | Değer (SI) | Orijinal | Sürüm | Kaynak |
|---|---|---|---|---|
| Toplam uzunluk (pitot borusu dahil) | 19.20 m | 63 ft | [S] | [K1]; Eskişehir levhası 19.20 m [K9] |
| Uzunluk, radom ucundan kuyruğa (pitot hariç) | 18.39 m (hesap) | 36.20 in model | [E0] | [K2] Şekil 1a |
| Kanat açıklığı | 11.71 m | 38 ft 5 in | [S] | [K1]; [J] 38.4 ft [K5]; levhada 11.77 m [K9]; [C] 38.67 ft [K3] |
| Açıklık, kanatlar katlı | 8.41 m | 27 ft 7 in | [S] | [K1] |
| Yükseklik | 5.00 m | 16 ft 5 in | [S] | [K1]; levhada 5.02 m [K9]; [J] 15.8 ft [K5]; yüklü uçakta fotoğraftan 4.84 m (ölçüm, 10.1), model buna uyar |
| Kanopi üstü yüksekliği | 3.32 m | 10.9 ft | [J] | [K5] |
| Kanat referans alanı | 49.24 m² | 530 ft² | [E0][C][J] | [K2], [K3], [K5]; levhada 49.2 m² [K9] |
| MAC | 4.89 m | 16.04 ft | [C][J] | [K3], [K5]; [E0] 4.887 m (hesap) |
| Açıklık oranı / sivrilme | 2.82 / 0.167 | – | [DS] | [K4] |
| Ok açısı, %25 veter | 45° | – | [J][DS] | [K5], [K4] |
| Ok açısı, hücum kenarı iç / dış panel | 51.41° / 53.57° | – | [E0] | [K2] |
| Dihedral iç / dış panel | 0° / +12° | – | [J][E0] | [K5], [K2] |
| Kanat geliş açısı | +1° | – | [J] | [K5] |
| Profil kök / katlama / uç | NACA 0006.4-64 / 0004-64 / 0003-64 (hepsi değiştirilmiş) | – | [J][DS] | [K5], [K4] |
| Merkez hattı veteri / uç veteri | 7.16 m / 1.316 m (hesap) | 14.10 in / 2.59 in model | [E0] | [K2] |
| Hücum kenarı merkez hattında (radom ucundan) | 5.34 m (hesap) | 10.52 in model | [E0] | [K2] |
| Katlama çizgisi ve diş (dogtooth) istasyonu | y = ±4.064 m | BL 160 in | [J][E0] | [K5]; [K2] 8.00 in model |
| Dış panel hücum kenarı uzatması | veterin %10'u | – | [E0] | [K2] |
| Dış panel hücum kenarı katlamada (radom ucundan) | 10.13 m (hesap), slatlı kanatta ≈ 9.65 m (ölçüm) | 19.95 in model | [E0] / [2020] | [K2] / [K10] s.46 |
| Kanat ucu hücum kenarı (radom ucundan) | 12.61 m (hesap) | 24.82 in model | [E0] | [K2] |
| Kanat-gövde birleşimi | y = ±1.275 m (hesap) | 2.51 in model | [E0] | [K2] |
| Yatay kuyruk açıklığı | 5.00 m | 16.4 ft | [J] | [K5]; [E0] 2 × 2.499 m (hesap) |
| Yatay kuyruk anhedrali | −23.25° | – | [E0][DS] | [K2], [K4] |
| Yatay kuyruk hücum kenarı oku / %25 oku | 42.45° / 35.5° | – | [E0] / [DS] | [K2] / [K4] |
| Yatay kuyruk uç veteri | 0.544 m (hesap) | 1.07 in model | [E0] | [K2] |
| Yatay kuyruk tepe / kök firar / uç firar (radom ucundan) | 15.35 / 18.09 / 17.84 m (hesap); uç firarda **18.17 m kullanıldı** (ölçüm, 10.1) | 30.22 / 35.62 / 35.12 in | [E0] / [2020] | [K2]; 17.84, aynı tablonun hücum kenarı oku ve uç veteriyle çelişir (onlardan 18.18 m çıkar) |
| Yatay kuyruk profili | NACA 0003.7-64 → 0003-64 | – | [DS] | [K4] |
| Dikey kuyruk hücum kenarı oku / %25 oku | 64.63° / 58.3° | – | [E0] / [DS] | [K2] / [K4] |
| Dikey kuyruk kök / uç veteri, yükseklik | 5.258 / 1.199 / 1.946 m (hesap) | 10.35 / 2.36 / 3.83 in | [E0] | [K2] |
| Fin hücum kenarının gövdeyle birleştiği yer (radom ucundan) | 13.52 m (hesap) | 26.61 in model | [E0] | [K2] |
| Ağırlık merkezi modelde %33 MAC (radom ucundan) | 9.77 m (hesap) | 19.23 in model | [E0] | [K2] |
| %25 MAC istasyonu | FS 309.2 in; radom ucundan 9.38 m (hesap) | – | [C] / [E0] | [K3] / [K2] |
| İtki ekseni | WL 32.8 in, 5.25° burun yukarı | – | [C] | [K3] |
| Ön pilot gözü (%25 MAC'a göre) | 4.75 m ileride, WL 61.4 in = 1.56 m | FS 122.2 | [C] | [K3] (hesap) |
| Arka göz | 3.33 m ileride, WL 67.6 in = 1.72 m | FS 178.3 | [C] | [K3] (hesap) |

F-4E'nin uzun burnu kokpitin önüne eklendi. Göz noktaları %25 MAC'a göre verildiği için F-4E'de de geçerli: [F2]'de pilotların göz hizası %25 MAC'ın ≈ 4.80 m ve ≈ 3.28 m ilerisinde, yerden ≈ 3.07 m ve ≈ 3.22 m yüksekte ölçüldü (±0.1 m; 10.66 mm/piksel, radom ucu 25. piksel, %25 MAC 905. piksel, gözler 455 ve 597. piksel). **Yapımda ölçülen (22 Aralık 2026):** ön miğferin tepesi ön eşiğin 0.33–0.35 m, arka miğferinki 0.23 m üstünde ([F2], [F3]). Modelde göz ön için s 4.61, z 2.985, arka için s 6.08, z 3.180 m; daha yüksekte miğfer kanopiden çıkıyor, ön camın kemeri ufku kapatıyordu.

## 2. Kütle, yakıt, ağırlık merkezi

| Parametre | Değer (SI) | Orijinal | Sürüm | Kaynak |
|---|---|---|---|---|
| Boş ağırlık (2020) | 13 760 kg | – | [2020] | [K9] levha |
| İşletme ağırlığı Blok 35 / 41 / 50 | 14 288 / 14 515 / 14 969 kg | 31 500 / 32 000 / 33 000 lb | [S] | [K1] |
| + tam iç yakıt ve top mermisi, Blok 35 / 41 / 50 | 20 185 / 19 958 / 20 638 kg | 44 500 / 44 000 / 45 500 lb | [S] | [K1] |
| + merkez tankı (Blok 50) | 22 453 kg | 49 500 lb | [S] | [K1] |
| + iki kanat tankı (Blok 50) | 22 906 kg | 50 500 lb | [S] | [K1] |
| + üç tank (Blok 50) | 24 948 kg | 55 000 lb | [S] | [K1] |
| Azami yer / kalkış | 26 308 kg | 58 000 lb | [S] | [K1]; levhada azami 28 030 kg [K9] (çelişki 3) |
| Azami iniş | 20 865 kg | 46 000 lb | [S] | [K1] |
| Tipik ağırlık | 18 900 kg | – | [2020] | [K9] |
| Ağırlık merkezi sınırları | %22 (slat/flap açık %22.5) ile %36 MAC | – | [S] | [K1] |
| İç yakıt, kullanılabilir, Blok 41+ | 7 022 L / 5 469 kg | 1 855 gal / 12 058 lb JP-4 | [S] | [K1] Şekil 1-4 |
| İç yakıt, kullanılabilir, Blok 40'a kadar | 7 510 L / 5 850 kg | 1 984 gal / 12 896 lb | [S] | [K1]; levhada 7 160 L [K9] |
| İki kanat tankı | 2 801 L / 2 182 kg | 740 gal / 4 810 lb | [S] | [K1] |
| Merkez tankı | 2 271 L / 1 769 kg | 600 gal / 3 900 lb | [S] | [K1] |
| Kablolama yenilemesi | 20 km yeni kablo, −750 kg | – | [2020] | [K13] ikincil |
| Atalet Ix / Iy / Iz / Ixz, 17 656 kg | 33 897 / 165 662 / 189 488 / 2 952 kg·m² | 25 001 / 122 186 / 139 759 / 2 177 slug·ft² @ 38 924 lb, %28.9 MAC | [C] | [K3] |
| Atalet Ix / Iy / Iz / Ixz, 15 057 kg, yaklaşma | 32 090 / 159 309 / 181 304 / 2 135 kg·m² | 23 668 / 117 500 / 133 723 / 1 575 @ 33 196 lb | [C] | [K3] |

2020'ye giren uçaklar Peace Diamond I (73-10xx, 28 uçak), II (77-02xx/03xx, 21) ve VI (68-0xxx, 5) serileridir [K10]. 77-0296 için kaynak F-4E-65-MC yazar [K20]; bu yüzden yakıt satırı olarak Blok 41+ önerilir. 68-0xxx uçakların bloğu bulunamadı. Yakıtsız gövde şemasında hücre 1–7 var; yakıt ikmal ağzı 2 numaralı hücrenin kapağında [K1].

## 3. Motor: 2 × General Electric J79-GE-17

| Parametre | Değer (SI) | Orijinal | Sürüm | Kaynak |
|---|---|---|---|---|
| Kuru (MIL) itki, SLS | 52.8 kN | 11 870 lbf | [S] | [K1]; [K14] |
| Art yakıcılı (MAX) itki, SLS | 79.6 kN | 17 900 lbf | [S] | [K1]; [K14]; levhada J79-GE-17A 17 845 lbf = 79.4 kN [K9] |
| Kütle | ≈ 1 814 kg | ≈ 4 000 lb | [S] | [K1] |
| Yapı | 17 kademe kompresör, ilk 6 statoru değişken; 3 kademe türbin; 10 borulu yanma odası | – | [S] | [K1] |
| Rölanti | %65 devir | – | [S] | [K1] |
| Art yakıcı tutuşması | 3 s'ye kadar | – | [S] | [K1] |
| Art yakıcı tutuşunca devir düşüşü | %87'ye kadar, 12 s'de toparlanma sınırı | – | [S] | [K1] |
| Yerde gaz kolu ilerletme süreleri | boşta→MIL 6 s; %85→MIL 3 s; en az→en çok art yakıcı 3 s | – | [S] | [K1]. Bu, kolun hareket süresidir, motorun devirlenme süresi değil |
| Boşta→MIL devirlenme süresi | en iyi 5 s (motor girişi 10 °C), sıcak ve soğukta 8 s'ye kadar | T.O. 2J-J79-96-9 deney hücresi garanti eğrisi | J79-GE-17 | [K18] ikincil, çizelgeyi bakım teknisyeni foruma koymuş; -15 için 4.5 s. 1982'nin en iyi motorları ≈ 4 s [K15] |
| Lüle açıklığı | boşta ≈ 7/8, %80 devirde < 1/2, MIL'de < 1/4, art yakıcıda 5/8…tam açık | – | J79-GE-17 | [K18], [K16] ikincil |
| EGT | boşta 220–420 °C, art yakıcıda en çok 678 °C (15 °C hava) | – | J79-GE-17 | [K18] ikincil |
| Yakıt akışı | boşta 363–680 kg/h (motor başına); art yakıcıda toplam ≈ göstergenin 4 katı | 800–1 500 lb/h | – | [K16] ikincil |
| Art yakıcı itki artışı | J79'da neredeyse doğrusal | – | – | [K15] tartışma bölümü |
| Hava alığı | sabit ön rampa + 2 değişken rampa (öndeki delikli), değişken bypass, iniş takımı açıkken yardımcı hava kapakları açık | – | [S] | [K1] |

Özgül yakıt tüketimi ayrı bir tablo olarak bulunamadı; [K1] Ek A'da seyir çizelgeleri var, gerekirse oradan okunabilir.

## 4. Performans

| Parametre | Değer (SI) | Orijinal | Sürüm | Kaynak |
|---|---|---|---|---|
| Azami Mach, 4×AIM-7, 19 403 kg | M 2.04, ≈ 11 000 m | 42 777 lb, 36 000 ft | [S] | [K1] Şekil A9-77 (okuma) |
| + merkez tankı, 20 626 kg | M 1.87 | 45 472 lb | [S] | (okuma) |
| + iki kanat tankı, 20 992 kg | M 1.78 | 46 279 lb | [S] | (okuma) |
| + üç tank | M 1.50 | ≈ 48 900 lb | [S] | (okuma) |
| Deniz seviyesi azami, MAX / MIL | M 1.0–1.1 / M 0.95–0.98 | – | [S] | (okuma); [J] 760 kt MAX, 632 kt MIL [K5] |
| Süpersonik tavan | ≈ 15 850 m | ≈ 52 000 ft | [S] | (okuma); [J] 54 700 ft (500 fpm) [K5]; levhada 18 300 m [K9] |
| Tırmanma, deniz seviyesi, MAX, 18 778 kg | 209.6 m/s | 41 250 fpm @ 41 399 lb | [J] | [K5]; levhada 210 m/s [K9] |
| Tırmanma süresi, MAX, 21 243 kg | 6 096 m'ye 0.62 dk; 9 144 m'ye 1.10 dk | 20 000 / 30 000 ft @ 46 833 lb | [J] | [K5] |
| Sürekli dönüş, 19 403 kg, MAX, deniz seviyesi | 7.3 g, 14.8°/s, M 0.8 | – | [S] | [K1] Şekil A9-89 (okuma) |
| Aynı, 3 048 m | 5.9 g, 11.2°/s | 10 000 ft | [S] | (okuma) |
| Aynı, 6 096 m | 4.2 g, 8.5°/s | 20 000 ft | [S] | (okuma) |
| Aynı, 10 668 m | 2.3 g, 4.2°/s | 35 000 ft | [S] | (okuma) |
| Tam geri lövye, M 2 / 15 240 m; M 1.5 / 11 000 m | 3.5 g; 5 g | 50 000 ft; 36 000 ft | [S] | [K1] |
| Azami hız / menzil / feribot, levha | 2 370 km/h; 1 360 km tipik yük; 3 185 km | – | [2020] | [K9] |

### 4.1 Kalkış ve iniş

| Parametre | Değer (SI) | Orijinal | Sürüm | Kaynak |
|---|---|---|---|---|
| Burun tekeri kalkış / yerden kesilme, %33 MAC, MAX, 19 051 kg | 207 / 274 km/h | 112 / 148 KIAS @ 42 000 lb | [S] | [K1] Şekil A2-5 |
| 21 319 kg | 222 / 294 km/h | 120 / 159 @ 47 000 lb | [S] | aynı |
| 23 587 kg | 233 / 315 km/h | 126 / 170 @ 52 000 lb | [S] | aynı |
| 25 855 kg | 246 / 332 km/h | 133 / 179 @ 57 000 lb | [S] | aynı |
| %27 MAC'ta | burun tekeri 19 kt geç, yerden kesilme 14 kt geç (42 000 lb) | 131 / 162 | [S] | aynı |
| Kalkış yunuslaması | 10–12° | – | [S] | [K1] |
| Kalkış koşusu, 19 051 kg, rüzgârsız | 533 m; 50 ft engele 808 m (10 kt karşı rüzgârla koşu 457 m) | 1 750 ft; 2 650 ft; 1 500 ft | [S] | [K1] örnek |
| Kalkış koşusu, MAX, 21 243 kg | 759 m; 50 ft: 1 122 m | 2 490 / 3 680 ft | [J] | [K5] |
| İniş koşusu, 15 876 kg, ıslak, 10 kt karşı rüzgâr | paraşütlü 1 524 m; paraşütsüz 2 743 m; 50 ft'ten +579 m | 5 000 / 9 000 / +1 900 ft | [S] | [K1] örnek |
| İniş koşusu, 16 102 kg | 884 m; 50 ft'ten 1 466 m | 2 900 / 4 810 ft | [J] | [K5] |
| Kalkış / iniş mesafesi, levha | 1 370 m / 1 120 m | – | [2020] | [K9] |

### 4.2 Yaklaşma hızları (slat ve flap açık, takım açık, %31 MAC, 19.2 birim AOA) [S], [K1] Şekil A8-1

| Ağırlık | kg | 13 608 | 14 515 | 15 422 | 16 329 | 17 237 | 18 144 | 19 051 | 20 865 |
|---|---|---|---|---|---|---|---|---|---|
| | lb | 30 000 | 32 000 | 34 000 | 36 000 | 38 000 | 40 000 | 42 000 | 46 000 |
| Hız | KIAS | 136 | 140 | 144.5 | 149 | 153 | 157 | 160.5 | 168 |
| | km/h | 252 | 259 | 268 | 276 | 283 | 291 | 297 | 311 |

- Ağırlık merkezi %31'den öne her %1 için +0.5 kt [K1].
- 36 000 lb'de flapsız 19.2 birim ≈ 159 KIAS; flaplı 17 birim ≈ 159.5; flapsız 17 birim ≈ 171 KIAS (okuma).
- Süzülme 2.5–3°, ≈ 700 fpm (3.6 m/s); teker koyma ≈ 500 fpm (2.5 m/s). Normal inişte palye yapılmaz; 17 birimle yaklaşırken son anda 19.2 birime geçip hafif palye verilir. Flapsız turda en az 230 KIAS [K1].

### 4.3 Hücum açısı: birim ile derece

Gösterge "birim"dir, derece değildir. Kaynaklı tek bağ: 19 birim ↔ gövde hücum açısı 11.7°, 136 kt [C] [K3]. Heatblur el kitabı 1 birim ≈ 0.95° der [K16] (ikincil, sabit kayma bulunamadı).

| Olay | Birim | Sürüm | Kaynak |
|---|---|---|---|
| Seyir | 7.9 | [S] | [K1] |
| Slat açılır / kapanır | ≈ 11.5 / ≈ 10.5 | [S] | [K1] |
| Yaklaşma ("on speed") | 19.2 | [S] | [K1] |
| Pedal titretici | 22.3 | [S] | [K1] |
| Kanat sallanması | 27 | [S] | [K1] |
| Durma belirtisi | 30 | [S] | [K1] |
| Üst sınır, 35 000 ft üstü / altı | 25 / 30 | [S] | [K1] |

## 5. Zarf ve yapısal sınırlar [S], [K1] Şekil 5-5, 5-8, 5-9

| Parametre | Değer (SI) | Orijinal |
|---|---|---|
| Azami hız, 30 000 ft'e kadar / üstü | 1 389 / 1 315 km/h | 750 / 710 KCAS |
| İniş takımı | 463 km/h, 0…+2 g | 250 KIAS |
| Flap | 463 km/h, 0…+2 g; hava yükü tam açılmayı ≈ 210–220 KIAS altına bırakır | 250 KIAS |
| Slat | 1 111 km/h veya M 2.0; OUT seçiliyse 568–602 kt'ta kendiliğinden kapanır | 600 KIAS |
| Yakıt ikmal ağzı açma / açıkken | 593 / 741 km/h, M 0.85, −1.5…+3 g | 320 / 400 KIAS |
| Fren paraşütü | 370 km/h | 200 KIAS |
| Kanopi açık (yerde) | 111 km/h | 60 KIAS |
| Simetrik g, ≤ 17 010 kg, M ≤ 0.72 | +8.5 / −3.0 | 37 500 lb |
| Simetrik g, süpersonik, 17 010 kg | +6.5 | M ≥ 1.05 |
| Simetrik g, 19 051 kg / 21 772 kg, ses altı | ≈ +7.6 / ≈ +6.6 (okuma) | 42 000 / 48 000 lb |
| Yuvarlanmalı g | simetriğin ≈ %80'i (≈ 6.8 @ 37 500 lb) | – |
| Sıfır fazla itki tavanı, F-4C | ≈ 17 700 m; 36 000 ft'te M ≈ 2.24 | ≈ 58 000 ft [C] [K3] |

Önerilen oyun sınırı (hesap değil, tasarım kararı): nMax 7.5, nMin −3, Vmo 750 kt, Mmo 2.0. 2020'nin gövde takviyesinden sonra yayımlanmış yeni bir g sınırı bulunamadı.

## 6. Kararlılık ve kumanda türevleri

Kaynak NASA CR-2144 Bölüm IV [K3], F-4C, gövde/kararlılık eksenleri, 1/rad. Slatlı F-4E için yan türevleri de içeren bir tablo bulunamadı; ama taşıma, sürükleme ve yunuslama momenti NASA TN D-6921'de F-4E modeli için slatlı ve slatsız tablo halinde var (aşağıda). AD-904287 (slatlı F-4E uçuş testi) indirilmedi; özeti slatın dönüşü iyileştirdiğini, seyirde %4 (kapalı) ve %7 (açık) kayıp getirdiğini, 19 birimde yaklaşırken statik kararlılığı azalttığını söyler.

**Yaklaşma (136 kt, 33 196 lb, α 11.7°, stabilatör −9.1°):**
CL 0.915; CD 0.242; CLα 2.80; CDα 0.555; Cmα −0.098; Cmα̇ −0.95; Cmq −2.0; CLδs 0.24; Cmδs −0.322; CDδs −0.14; Cyβ −0.655; Cnβ 0.199; Clβ −0.156; Clp −0.272; Cnp −0.013; Clr 0.205; Cnr −0.320; Cyδa −0.0355; Cnδa −0.0041; Clδa 0.057; Cyδr 0.124; Cnδr −0.072; Clδr −0.0009.

**Temiz uçak, grafik okuması (±%5):**

| Türev | M 0.6 | M 0.8 SL | M 0.9 / 35k ft | M 1.2 / 35k | M 1.5 | M 1.8 | M 2.15 |
|---|---|---|---|---|---|---|---|
| CLα | 3.2 | 3.3 | 3.8 | 3.8 | 3.3 | 2.85 | 2.35 |
| Cmα | – | −0.27 | −0.40 | −0.84 | −0.86 | −0.78 | −0.62 |
| Cmq | – | −2.35 | −2.7 | −3.1 | −2.65 | −2.1 | −1.55 |
| Cmα̇ | – | −1.0…−1.3 | −1.0…−1.3 | −1.2 | −0.65 | −0.2 | +0.15 |
| Cmδs | – | −0.49 | −0.58 | −0.59 | −0.46 | −0.37 | −0.25 |
| Cnβ | 0.115 | 0.115 | 0.13 | 0.17 | 0.15 | 0.10 | 0.06 |
| Clβ | −0.09 (35k) | −0.035 | −0.075 | −0.03 | −0.02 | – | – |
| Clp | – | −0.18 | −0.22…−0.23 | −0.20 | – | – | −0.14 |
| Cnr | −0.24…−0.27 | −0.24…−0.27 | −0.24…−0.27 | −0.33 | −0.33 | −0.26 | −0.20 |
| Clδa | 0.045 (35k) | 0.028 | 0.042 | 0.026 | 0.017 | 0.013 | 0.006 |
| Cnδr | −0.075 | −0.057 | −0.063 | −0.043 | −0.030 | −0.020 | −0.012 |

Diğer: Cyβ −0.6…−0.8; Clr 0.05…0.09; CLδs 0.34…0.40. CDmin ≈ 0.0175 ses altı, ≈ 0.043 M 1.1, ≈ 0.037 M 2.15. CLmax ≈ 0.97 (M 0.2–0.3), ≈ 0.85 (M 0.5), slatsız temiz kanat [C]. Slatın etkisi 6.1'de.
Kuyruk alanı ile kanat alanı oranları [K4] model ölçüsünden: yatay kuyruk 399.1 cm², dikey açık alan 238.8 cm², model açıklığı 78.577 cm.

### 6.1 F-4E taşıma ve sürükleme eğrileri, slatsız ve slatlı [E0] [K2] Tablo II

%5 model, dört AIM-7 takılı, stabilatör 0°, moment merkezi %33 MAC, dengelenmemiş. Slatlı = dış slat S17o + orta slat S18m, ikisi de açık. Rakamlar OCR'dan alındı, her satır L/D sütunuyla sağlandı.

| α (°) | M 0.6 slatsız CL / CD / Cm | α (°) | M 0.6 slatlı CL / CD / Cm | α (°) | M 0.9 slatsız CL / CD / Cm | α (°) | M 0.9 slatlı CL / CD / Cm |
|---|---|---|---|---|---|---|---|
| 0.04 | 0.033 / 0.0242 / −0.039 | 0.05 | 0.029 / 0.0323 / – | −0.02 | 0.044 / 0.0288 / −0.047 | 0.01 | 0.044 / 0.0365 / −0.045 |
| 4.17 | 0.287 / 0.0342 / −0.048 | 4.13 | 0.278 / 0.0387 / −0.044 | 4.44 | 0.397 / 0.0501 / −0.078 | 4.47 | 0.389 / 0.0536 / −0.073 |
| 8.56 | 0.568 / 0.0811 / −0.060 | 8.49 | 0.552 / 0.0717 / −0.049 | 8.96 | 0.665 / 0.1211 / −0.082 | 9.07 | 0.708 / 0.1189 / −0.092 |
| 10.75 | 0.691 / 0.1228 / −0.063 | 10.70 | 0.693 / 0.1047 / −0.050 | 11.21 | 0.763 / 0.1675 / −0.087 | 11.42 | 0.842 / 0.1698 / −0.086 |
| 15.19 | 0.861 / 0.2269 / −0.061 | 15.23 | 0.929 / 0.2091 / −0.041 | 15.76 | 0.934 / 0.2908 / −0.104 | 15.97 | 1.012 / 0.2910 / −0.088 |
| 19.30 | 0.927 / 0.3314 / −0.063 | 19.35 | 1.011 / 0.3191 / −0.046 | 17.86 | 0.985 / 0.3522 / −0.117 | 19.13 | 1.086 / 0.3803 / −0.095 |
| 24.17 | 1.004 / 0.4683 / −0.109 | 24.18 | 1.103 / 0.4718 / −0.086 | – | – | – | – |

CLα, 0–6.4° arası: M 0.6'da 3.56 /rad, M 0.9'da 4.53 /rad (hesap). F-4C grafiklerinden okunan 3.2 ve 3.8'den yüksek; model katı, dengelenmemiş ve füzelidir. Oyun için [K3] eğimini, slatın farkı için bu tabloyu kullan: slat açıkken 15°'de CL ≈ +0.07…0.08, küçük açıda CD ≈ +0.008.

Davranış notları [K1]:
- 5–20 birim arası kumandalar normal; titreşim 17 birimden önce başlamaz, 28–30 birimde orta şiddete çıkar.
- 20 birimin üstünde dümen vermek uçağı aynı yöne yuvarlar (dihedral etkisi güçlü). 25 birimin üstünde dümen, kanatçıktan daha çok yuvarlar. En iyi teknik ikisini birlikte vermek.
- El kitabı aynı başlıkta hem kanatçığın ters sapma verdiğini hem de "ters sapma ihmal edilebilir, kanatçık 25 birime kadar etkili" der. Taranmış metinde alt başlık okunmuyor; ikincisinin slat açık hal olduğu yorumlandı. Oyunda slat açıkken ters sapmayı zayıf tut.
- Slat 20 birim üstünde açılmazsa uçak kontrolden çıkabilir. 30 birim üstünde, 28 000 ft'in üzerinde motor sönebilir.
- Kurtarma: yumuşakça 3–8 birime itmek.

## 7. Kumanda yüzeyleri ve hareket aralıkları

| Yüzey | Hareket | Yer / ölçü | Sürüm | Kaynak |
|---|---|---|---|---|
| Kanatçık | 1° yukarı, 30° aşağı | y 2.621–3.937 m, veter 0.955 / 0.874 m (hesap) | [S] / [E0] | [K1], [K4] / [K2] |
| Spoiler (kanat başına 2 parça) | 45° yukarı (tünelde 43–45°) | y 2.58–3.95 m, veter 0.406 / 0.315 m (hesap) | [S] / [E0] | [K1], [K4] / [K2] |
| Spoiler/kanatçık oranı | 1.87 | – | [C] | [K3] |
| Flap (firar kenarı) | 30° aşağı, tek açık konum | y 1.275–2.616 m, veter 1.052 / 0.955 m (hesap) | [S] / [E0] | [K1] s.1-24 / [K2] |
| Slat, iç | iki konumlu | y 2.41–4.06 m (hesap), hücum kenarının %13.5'i; açıkken yarık veterin %1–3'ü | [S] / [E0] | [K1] / [K2] Şekil 3b; [K4] Şekil 2c |
| Slat, dış | iki konumlu; model kesitinde açıkken slat veteri kanat veterine ≈ 35° burun aşağı (ölçüm), uçağın gerçek açısı bulunamadı | y 4.06–5.60 m (hesap), veterin %22'si; yarık %1–4 | [S] / [E0] | [K1] / [K2] Şekil 3a; [K4] Şekil 2d |
| Stabilatör | +7° / −21° (firar kenarı aşağı / yukarı) | tamamen hareketli, hücum kenarında slot | [DS] | [K4] |
| Dümen | ±30° | – | [DS] | [K4] |
| Kanatçık-dümen bağı (ARI) | 15° / 10° | – | – | [K16] ikincil |
| Sürat freni | iç kanat altında, önden menteşeli, aşağı ve öne açılır; açısı bulunamadı | iniş takımı yuvasının gerisi | [S] | [K1] |
| Kanat katlama | dış panel yukarı; menteşe üst yüzeyde | y ±4.064 m | [S] | [K1] |

Kalkışta anahtar OUT AND DOWN. NORM konumunda flap kapalı, slat hücum açısıyla kendisi çalışır; oyunda F-16'daki otomatik hücum kenarı mantığı kullanılabilir [K1].

## 8. İniş takımı, kanca, paraşüt

| Parametre | Değer (SI) | Orijinal | Sürüm | Kaynak |
|---|---|---|---|---|
| İz | 5.46 m | 17 ft 11 in | [S] | [K1]; [J] 17.9 ft [K5] |
| Dingil açıklığı | 7.10 m | 23.3 ft | [J] | [K5]; [C] çiziminden 6.9–7.0 m (ölçüm) |
| Ana dingil, %25 MAC'a göre | 1.36 m geride | – | [C] | [K3] çiziminden (ölçüm) |
| Burun dingili, %25 MAC'a göre | 5.6–5.7 m ileride | – | [C] | [K3] çiziminden (ölçüm) |
| Dingil açıklığı, sağlama | 7.10 m; aynı fotoğrafta yükseklik 4.91 m, radom ucu yerden 1.71 m, kanopi üstü 3.46 m | – | [2020] | 77-0296 yan fotoğrafı [F2] (ölçüm, 10.66 mm/piksel, radom–kuyruk 18.39 m'den) |
| Burun dingili, radom ucundan | 3.5–3.75 m | – | [2020] | [K10] s.25 ölçümü ve yukarıdaki satır |
| Zemindeki duruş | gövde referansı yere ≈ paralel (0° ± 0.5°) | – | [C] | [K3] (ölçüm) |
| Ana lastik | 762 × 292 mm (30×11.5-14.5, 26 kat), 1 689 kPa, 111 kN | 245 psi, 25 000 lb | F-4 USAF | [K6]; [K7] |
| Burun lastiği (çift) | ≈ 457 × 140–145 mm | 18×5.5 veya 18×5.7-8, 14 kat | F-4E | [K7]; [J] 18×5.7 [K5] |
| Burun dümeni | ±70° | – | [S] | [K1] |
| En küçük taksi dönüşü | 12.5 m (burun borusu payı) | 41 ft 1 in | [S] | [K1] |
| Ana takım | içe katlanır, katlanırken dikme kısalır | – | [S] | [K1] |
| Burun takımı | geriye katlanır, çift teker; öndeki kapak dikmeye bağlı, iniş ve taksi farı onun üstünde | – | [S] | [K1] |
| Tutma kancası | iniş ≈ 5 s, toplama ≈ 13 s | – | [S] | [K1] |
| Fren paraşütü | 4.88 m halkalı-yarıklı, kuyruk konisinde | 16 ft | [S] | [K1] |
| Dümenin etkin olduğu hız | ≈ 130 km/h | ≈ 70 kt | [S] | [K1] |

## 9. Havada yakıt ikmali

**Karar: Türk F-4E/2020 USAF tipi boom ağzını taşıyor ve bugün de kullanıyor.** AA görüntülerine dayanan 28 Haziran 2025 haberinde 101. Filo'nun KC-135R'si bir F-4E/2020'ye boom ile yakıt veriyor; pilot "yakıt kapağını" kendisi açıyor. Yanaşma 20 000 ft ve 650 km/h [K11], [K12]. Aynı düzen 1998 tarihli Türk F-4E fotoğrafında da açık halde görülüyor [K17].

| Parametre | Değer | Kaynak |
|---|---|---|
| Yer | sırt orta çizgisi, arka kokpitin gerisi, 2 numaralı yakıt hücresinin kapağı | [K1] |
| Boyuna istasyon | işaret artısı radom ucundan **8.6 m**, %25 MAC'ın 0.76 m ilerisi; açılan ön kenar 8.46 m, arka kenar 8.89 m (ölçüm, ±0.1 m) | [K10] s.46, 73-1053 tepe fotoğrafı, ölçek 12.06 mm/piksel açıklıktan, stabilatör kökü ile sağlaması 12.08 |
| Çelişen kaynak | ATP-56B "arka kanopinin 2.5 ft gerisi, burundan ≈ 25 ft" der; fotoğrafta mesafe 2.1 m ve 28 ft. Fotoğraf esas alındı | [K8] |
| Şekil | geniş kenarı önde (≈ 0.35 m), dar kenarı arkada (≈ 0.25 m), boy ≈ 0.43 m, beyaz dış çizgili, köşeleri kırık yamuk (ölçüm) | [K10] |
| Mekanizma | tek kapak-kutu; **arkadan menteşeli, ön kenarı kalkar**, dikdörtgen ağız öne bakar. Kayma yolu (slipway) yok, kapı çifti yok | [K17], [K8], [K1] |
| Önündeki işaret | boom operatörü için beyaz hizalama merdiveni (≈ 0.68 m) ve geriden okunan dört hane: 73-1053 → "1053", 73-1031 → "3031", 73-1023 → "3023" | [K10] |
| Işık | ağız içinde lamba, hücre 2 kapağında iki ikmal projektörü, hepsi ağız kalkınca yanar | [K1] |
| İkmal irtifası | üç tankla 25 000 ft önerilir | [K8] |

`PORTS` biçimi için öneri (ağırlık merkezi %29 MAC varsayımıyla, hesap): `f4: { port: [0, Y, -0.96], normal: [0, ~1, ~0.0], sag: S, doors: null }`. Y ve S gövde yüzeyi modellenince ölçülecek. Ağız kalkan kutu olduğu için ayrı düğüm: `ctl_refuel_port` (arka kenarda menteşe, +dönüş ön kenarı kaldırır). Boom ucu kalkmış ağza, sırt yüzeyinin ≈ 0.15–0.2 m üstüne gelir (kutu yüksekliği ölçülemedi, fotoğraftan tahmin).

## 10. Çizimler ve güvenilirlikleri

Hepsi `renders/ref/f4/drawings/` altında (git dışında). Ölçekler bu çalışmada ölçüldü.

| Dosya | Ne | Ölçek ve sapma | Güven |
|---|---|---|---|
| `kaboldy_F-4E_threeview.jpg` [F21] | Slatlı F-4E, slotlu stabilatör, panel çizgileri, yakıt ağzı, teker konumları. CC BY-SA 3.0 | 13.1–13.5 mm/piksel; açıklık, boy, dingil, iz, kuyruk ±%1.5; yükseklik %4 kısa | **Ana çizim.** Slatlı uçağa uyan tek dört görünüş. Resmî değil, hayran çizimi; ölçüyü tablo 1'den al |
| `nasa_tnd6921_fig1a_F-4E_threeview.png` | F-4E 5% model, slatsız, slotsuz | 27.98 piksel/inç model; boy, ağırlık merkezi, yarım açıklık tutarlı; üst görünüşte açıklık %1.4 büyük | **Ölçü kaynağı.** Rakamlar yazılı |
| `navair_00-110AF4-3_F-4J_threeview.png` | F-4J, ölçülü, yer çizgili | 14.7–14.9 piksel/ft, ±%1.5; kuyruk açıklığı yazılandan %6 büyük | Takım, yer çizgisi ve yükseklik için |
| `nasa_cr2144_fig_IV-2_F-4C_threeview.png` | F-4C, istasyonlu | ±%1.8; iz %5.6 dar, dingil %2–3 kısa | Göz noktası ve FS/WL için; burnu kısa, dış şekil için kullanma |
| `nasa_tmx62461_fig2*.png` | slat, dış slat, fin, stabilatör, Sparrow | rakamlar yazılı | Slatın ikinci teknik kaynağı |
| `nasa_tnd6921_fig1b…3d.png` | kanat, kuyruk, flap, kanatçık, spoiler; 3a dış slat, 3b iç slat | rakamlar yazılı | Kumanda yüzeyi ve slat sınırları |
| `to_general_arrangement.png`, `cockpit-to/*` | T.O. 1F-4E-1 yerleşim ve kokpit katlamaları | ölçeksiz | Parça adı ve yeri |

**Kesitli (gövde istasyon kesiti) özgür çizim bulunamadı.** Gövde kesitleri fotoğraftan çıkarılacak: ön görünüş [F5], [F6], [F26], üst görünüş [K10] s.46, yan görünüş [F2], arka biçim [F25] (yalnız biçim, ölçü değil), alt [F24]. En zor bölge hava alığı ile gövde arası ve motor lülelerinin arkasındaki kuyruk altı.

### 10.1 Biçimin fotoğraftan ölçülmesi (yapımın 1. adımı, 22 Aralık 2026)

**Yöntem.** Beş fotoğrafın kameraları ve uçağın 19 noktası birlikte çözüldü (`blender/aircraft/f4/camera_solve.py`; sonuç `camera.json`). Kullanılanlar: [F1], [F2], [F5], [F6] ve [K10] s.46 üst görünüşü (telifli, yalnız ölçüldü, hiçbir çıktıya girmez). Sabit tutulanlar yalnız yayımlanmış değerler: açıklık, tekerlek izi, simetri, düz sırt çizgisi. Nokta hatasının ortancası fotoğraf başına 0.7–1.8 piksel, yani uçakta 0.3–2 cm. Model bu kameralarla fotoğrafın üstüne çizilir: `overlay.py`, sayfalar `renders/aircraft/f4/overlay/`.

**Çözülen istasyonlar** (radom ucundan metre): ön cam dibi 3.15, ön cam yayı 4.17, rampa önü 4.67, fin–sırt birleşimi 13.54, fin tepesi 18.36, diş 9.73, kanat ucu firar 13.89, ana teker 10.80, burun tekeri 3.65. T.O. ve TN D-6921 ile fark: dingil açıklığı 7.15 m (yazılı 7.10; modelde 7.10), fin–sırt 13.54 (hesap 13.52), kanat ucu firar 13.89 (hesap 13.93), yatay kuyruk uç firar 18.17.

**Siluet sapması** (`overlay.py --measure`; ±15 cm içindeki en güçlü fotoğraf kenarına uzaklık, santimetre, işaretli ortanca / mutlak ortanca):

| Parça | [F1] | [F2] | [F5] | [F6] | üst görünüş |
|---|---|---|---|---|---|
| Gövde | −0.7 / 3.8 | −0.7 / 3.9 | −4.8 / 6.1 | −2.8 / 4.9 | 0.7 / 4.7 |
| Hava alığı | – | – | −1.5 / 2.9 | 0.8 / 2.1 | −5.4 / 10.0 |
| Kanat | 1.3 / 4.9 | – | −3.9 / 8.7 | −2.4 / 4.3 | −0.2 / 3.7 |
| Yatay kuyruk | −0.1 / 0.8 | 2.3 / 2.3 | −2.0 / 2.2 | – | −2.0 / 3.1 |
| Dikey kuyruk | −2.7 / 3.0 | −1.0 / 1.6 | −2.2 / 4.0 | – | – |
| Lüle | −0.7 / 1.2 | 0.6 / 2.3 | – | −2.5 / 2.5 | −1.0 / 4.6 |
| Tank ve pilonlar | 4.2 / 4.3 | −0.1 / 5.4 | 0.5 / 4.9 | 2.0 / 3.9 | 1.5 / 3.2 |

İşaretli ortanca 19.2 m boyun %0.3'ünü yalnız üst görünüşün hava alığında geçer. Bu ölçü yakın kenarı bulur, yanlış kenara da oturabilir; tek başına kanıt değildir, sayfaya gözle bakmak gerekir. Üst görünüşte yüksek noktalar (kanopi, sırt antenleri, hava alığı üstü) modele göre 0.1–0.2 m önde çıkar; o kamera kanat yüksekliğindeki noktalarla çözüldüğü için bu fark kameraya yazıldı, [F1] ve [F2] modeli doğruluyor.

**Bulgular.**
- **Duruş:** uçak yerde ≈ 0.57° burun yukarı durur; burun tekerinin alt noktası sırta paralel düzlemde 7 cm aşağıdadır.
- **Yükseklik:** fin tepesi yerden 4.84 m. T.O. 5.00 m yazar. Fotoğraflar tanklı ve yakıtlı uçakları gösterir, amortisörler basılıdır; model fotoğrafa uyar, 16 cm'lik fark bilerek bırakıldı.
- **Yatay kuyruk:** eğimi fotoğraflarda 23.25°'den dik görünür, çünkü yerde hücum kenarı yukarı sapmış durur (F1 5.9°, F2 8.5°, F5 9.0°, en iyi uyum). Yayımlanan 23.25° korundu.
- **Kanat gelişi:** iç panelde +1°, katlamadan dışarıda sıfır alındı; iki uç kenar [F1], [F2] ve [F6]'da aynı yükseklikte.
- **Hava alığı:** en geniş yarım genişlik 1.33–1.35 m ([F5], [F6]).
- **Kaboldy çizimiyle fark:** çizimde burun ve top kaportası ≈ 10 cm aşağıda, fin ≈ 15 cm yüksek, yatay kuyruk ucu ≈ 0.2 m geride ve dış panelin dişi kısa. Dört fotoğraf ve TN D-6921 bu noktalarda birbirini doğruluyor, çizim değil.
- **Kanatta küçük parçalar:** iç panel altında slat raylarının üç küçük kaportası (y ≈ 2.67, 3.15, 3.76 m), katlama çizgisinde ≈ 0.65 m boyunda ayakta duran levha [F1], [F5], [F6]; tank pilonu 9.97–11.94 m arasında, inceltilmiş; chaff kutuları iç pilonun iki yanında, 0.10–0.11 m kalın.

## 11. Kontrol listesi: Türk F-4E 2020'yi doğru gösteren şeyler

Öncelik: **A** = olmazsa F-4 değil, **B** = Türk 2020 değil, **C** = yakından bakınca fark edilir. Fotoğraf numaraları 15. bölümde.

### Gövde ve kanat biçimi

1. **[A] Kanat ucu yukarı, yatay kuyruk aşağı.** İç kanat düz (0°), katlama çizgisinden sonra +12°. Kuyruk −23.25°. Önden bakınca iki kırık açı da görünmeli. [F5], [F6]
2. **[A] Slatlı kanatta sivri diş.** Dış panelin hücum kenarı katlama çizgisinde ≈ 0.63 m öne çıkar, slatsız çizimlerdeki 0.30 m değil. [K10] s.46, [F21]
3. **[B] Kanat kökünde tekerlek şişkinliği.** Kanadın hem üstünde hem altında, gövdeye bitişik oval kabarıklık ("gear bumps") var; veterin ortasında, gövdeden y ≈ 2.2 m'ye kadar uzanır (ölçüm). Düz kanat yapma. [K2] Şekil 1b, [F21], [K10] s.46
4. **[A] Uzun burun, altta M61 topu.** Radomun altındaki silah gövdesi radomdan ayrı bir kütledir, ağzı yuvarlatılmış kare, önü radom ucundan epey geride biter. [F10], [F2], [F1]
5. **[A] Hava alığı ayrık rampalı.** Gövdeyle arasında boşluk olan geniş dik splitter plakası, arkasında delikli ikinci rampa, menteşe çizgisinde küçük siyah takozlar. Hava alığı dudağı yuvarlatılmış. [F7], [F1], [F5]
6. **[A] Kuyruk altı içeri çekilir.** Lüleler gövdenin altında kalır; kuyruk konisi lülelerin epey arkasına uzanır. Arkadan bakınca iki motor yuvası arasında, kancanın oturduğu keskin bir omurga var; yan yüzeyler içbükey kıvrılıp kuyruk konisine çıkar. Bu yüzey boyasız metaldir. [F25] yakından ve geniş açıyla çekilmiş: biçimi gösterir, ölçü alınmaz. [F25], [F3], [F2]
7. **[A] Kanopi iki parça, ayrı ayrı açılır.** Açıkken ≈ 50° arkaya yatar (fotoğraftan çözüldü, [F13]; [K10] s.25 ≈ 40° gösterir), arada sabit köprü ve üstünde küçük bir çıkıntı var. Çerçeveler kalın. [F11], [F8], [F1]
8. **[B] Stabilatör hücum kenarı slotlu.** Bütün açıklık boyunca siyah yarık. [K10] s.46, [F21], [F3]
9. **[C] Sırt dümdüz değildir.** Kokpitin arkasında hafif yükselir, fin dibinde alçalır. Burun, yerde ufka paralele yakın durur. [F2]
10. **[C] Finin dibinde üçgen soğutma ağzı**, finin hücum kenarında çatallı ram borusu, fin altında gövdeden arkaya uzanan ince mızrak (yakıt boşaltma borusu, [K1]). [F1], [F3]

### 2020'nin eklediği, çıkardığı

11. **[B] Sırtta büyük siyah trapez bıçak anten** (≈ 0.35 m, radom ucundan 10.98 m) ve önünde küçük siyah bıçak (10.08 m). Defence Turkey bunu "en belirgin dış fark" diye anar. [F1], [F2], [K10], [K12]
12. **[B] Fin tepesinde geriye bakan silindir gövdeli, koyu uçlu anten.** Fin başlığı kalın ve ayrı parçadır. Finin üst hücum kenarında koyu bir şerit var. [F1], [F3]
13. **[B] Kanat uçlarında siyah yuvarlak burunlu RWR başlığı.** ALQ-178(V)3'ün E/J bandı antenleri Amerikan kökenli uçaklarda kanat ucundadır. [F1], [F2], [K12], [K10] s.46
14. **[B] İç pilonların yanında chaff/flare kutuları.** Önden dikdörtgen kutu olarak görünür. T.O. her iç pilona iki ALE-40 yazar; 2020'deki tipin ALE-40 mı ALE-47 mi olduğu doğrulanamadı. [F5], [F6], [K1]
15. **[B] Burnu sivri, tamamen siyah parlak radom.** İçinde EL/M-2032 var; dış biçim APQ-120 radomundan ayırt edilemedi. [F1], [F11]
16. **[B] Hava alığı yanlarında uzun strake YOK.** Bazı yazılar olduğunu söyler, incelenen hiçbir 2020 fotoğrafında görülmedi. Bir modelci de aynı sonuca varmış [K19]. **Ekleme.** [F1], [F2], [K10] s.46
17. **[B] Ön sol Sparrow yuvasında silindir pod: Elta EL/L-8222 karıştırma podu.** Koyu zeytin yarım küre burun, krem gövde, arka altında ızgaralı kutu; gövdede "SERIAL NO 0294" yazılı örnek var [F9]. Çap ≈ 0.28 m, eksen y ≈ −0.49 m, yerden ≈ 1.2 m ([F6]'dan ölçüm); boy ≈ 2.6 m yalnız tahmin (arka ucu [F9]). İncelenen fotoğrafların bir bölümünde takılı, her uçakta değil; modelde ayrı düğüm. Yedi boyanın fotoğraflarının hiçbirinde takılı değil, boyalar onu gizler (`liveries.json`, `hide`). Bazı metinler EL/L-8225 yazar [K12]; fotoğraf altı yazıları ve yer tarifi 8222 der [K24]. **Düzeltme (22 Aralık 2026):** bu maddenin ilk hali [F1]'deki koyu yamuk lekeyi "sağda köşeli pod" sanmıştı; o, açık burun takımı kapağının dış yüzüne vuran ışıktır. [F6], [F9]
18. **[C] Finin iki yanında takviye parçası** olduğunu bir modelci söylüyor [K19]; fotoğrafta net seçilemedi. **Doğrulanmadan yapma.**

### İniş takımı

19. **[A] Burun ayağı çift tekerli ve uzun**, öne bakan makaslı, üstünde taksi farı. Önünde dikmeye bağlı eğik kapak, üstünde uçak numarasının son üç hanesi. [F17], [F18], [F11], [F5]
20. **[B] Burun yuvasının tek büyük kapağı sağ kenara menteşelidir**, takım açıkken aşağı sarkar, dışında küçük bir bıçak anten vardır. Yuvanın ve kapağın içi krem beyazdır; yuvanın iki yanında dörtgen egzoz panjurları dizilidir. [F22], [F23], [F2]
21. **[A] Ana ayaklar dışa açık, geniş izli**, tek büyük lastikli, içten çapraz büyük destekli. Kapak dikmeye bağlı iki parça, dıştaki kanat altına menteşeli. [F19], [F20], [F5]
22. **[B] Jantlar beyaz**, burun jantında kırmızı kayma çizgisi; ana jantın ortası koyu, kanatlı fren kapağı (müze uçağında paslı, uçan uçakta koyu gri). Lastik yanakları mat siyah. [F18], [F20], [F1]
23. **[C] Ana ayakların önünde aşağı sarkan yardımcı hava kapakları** takım açıkken açık durur. [F5], [F14]
24. **[C] Tutma kancası lülelerin arasında, kapalıyken kuyruk altında uzun açık gri çubuk.** Yanında kırmızı "TEHLİKE DURDURMA KANCASI". [F3], [F2]
25. **[C] Fren paraşütü**: kemik rengi halkalı-yarıklı, uzun ipli. Kapağı kuyruk konisinin ucunda, açıkken görünür. [F13], [F14]

### Boya ve yıpranma

26. **[B] İki gri, bulanık değil keskin sınır.** Üst ve arka gövde koyu mavi-gri, burun yanları, hava alığının ön bölümü, fin ve dış kanat panelleri açık gri. Geçiş hava alığının üstünde dik iner, kokpit yanında eğik gider. [F1], [F2], [F3]
27. **[B] Renk değerleri** (sRGB, 8×8 piksel ortancası, ölçüm):

| Yer | [F1] güneş, 2014 | [F2] kapalı hava, 2019 | [F3] güneş, 2024 | Önerilen taban rengi |
|---|---|---|---|---|
| Koyu gri gövde | 127,132,138 | 97,104,112 | 158,168,184 | **#6B747D** |
| Açık gri burun, hava alığı | 179,178,176 | 144,146,147 | 203,204,206 | **#A3A5A6** |
| Radom | 50,51,56 (parlama) | parlak | 68,73,92 | **#1E1F22**, pürüzlülük ≈ 0.35 |
| Dış tank | 46,47,50 | 67,69,71 | gölgede | **#3E4146** |
| Kuyruk metali | 89,82,75 | 108,102,98 | 146,134,118 | **#7A7167** ve koyu lekeler |
| Formasyon şeridi | 193,181,150 | 171,171,143 | 202,209,170 | **#C6C39B**, gece ışır |
| Kırmızı şerit ve kokart | bayrak 218,1,40 | 192,79,87 | 236,137,135 | **#D11A2A** |

Fotoğraflar arası pozlama farkı büyük. Önerilen taban rengi ölçümlerin ortasından seçildi, laboratuvar değeri değildir. Modelciler FS 36118 (koyu), FS 36270 (açık), FS 36320 (yama) kullanır, "Hill 2" düzeni [K20]. Koyu/açık doğrusal parlaklık oranı 0.43–0.64 ölçüldü; bu oranı koru.

28. **[B] Alt yüzey de koyudur.** Dış kanat panelinin altı [F24]'te daha açık görünüyor; panel 12° eğik olduğu için ışık etkisi olabilir, ayrı renk verme. Tanklar koyu gri, flap yan kenarları kırmızı. [F24], [F4]
29. **[B] Sürat freninin iç yüzü kırmızı**, üstünde sıra halinde yuvarlak hafifletme delikleri var; fotoğrafta yerde sarkık duruyor. Parçanın sürat freni olduğu yerinden yorumlandı. [F25] (2020 değil)
30. **[B] Çıplak metal arka gövde.** Lülenin üstü ve arkası kahverengi, gümüş ve siyah lekeli; stabilatörün iç yarısı iki tonlu metal, firar kenarı kökünde kahverengi yanık, dış yarısı mavi-gri. [F3], [F1], [K10] s.46
    Boyasız sac bölgeleri 77-0296'nın yan düzleme açılmış fotoğrafından ölçüldü (gövde ekseninde metre: s radom ucundan geriye, z yukarı; ölçüm ±2 cm): lülenin üstündeki basamaklı ısı sacı s 14.77–16.67, alt kenarı z 2.38, üst kenarı 2.52'den (öne) 2.84'e (arkaya); lüle dudağı s 14.11–14.77, z 2.375'in altı; kuyruk konisi s 16.67'den geriye, s 17.35'te sarı-yeşil conta. **Boyalı** kalanlar: paraşüt kapağı, yakıt boşaltma borusu ve sağdaki bakım kapağı. Stabilatörün ön kenarı boydan boya parlak metal. [F2], [F3]
31. **[C] Koyu gövdede dikey ve yatay dikdörtgen yama tonları** (yenilenen paneller açık veya koyu), dudaktan geriye akan is ve sıvı izleri. [F1], [F7]
32. **[C] Panel ve perçin.** Perçinler gövdede ince kesikli sıralar halinde görünür, hatlar silik. Uzaktan okunmayacak kadar hafif yap. Panel numaraları iki dilli değil, çift basılı: "12R 12R", "125R", "9R". [F7]

### İşaretler (yalnız `f4_livery_*.glb` içinde)

33. **[B] Kırmızı-beyaz kokart**, arka gövdenin iki yanında, **sol** dış kanadın üstünde ve **sağ** dış kanadın altında. Sağ üstte yok; sol altta görülen fotoğraf bulunamadı. [F1], [F2], [F24], [K10] s.46
34. **[B] Kırmızı motor çizgisi** iki kokartın içinden geçip sırttan dolanır. Slatların arkasında ince kırmızı çizgi var. [F1], [F2], [K10]
35. **[B] Finde Türk bayrağı, altında siyah seri numarası**, eğik formasyon şeridi; 111. Filo'da fin tepesinde "PANTERLER" ve finin arkasında gri panter. [F3], [F1]
36. **[B] Köpekbalığı ağzı ve göz**, burnun iki yanında, silah gövdesine taşar. 111. Filo'da standarttır. [F10], [F1], [F2]
37. **[C] Sol hava alığında beyaz Atatürk imzası**; sağda yıl rozeti olabilir. [F2], [F3], [F1] Sağ tarafta yok: [F27]
38. **[C] Türkçe uyarılar**: "TEHLİKE FIRLATICILI SANDALYE" üçgeni iki kokpit altında, "RESCUE / KURTAR" okları, "TEHLİKE DURDURMA KANCASI", altta "BURADAN TOPRAKLAYIN". [F8], [F9], [F3]
    Yerleri 77-0296'dan ölçüldü [F2], sağ yan 77-0288'den (aynı düzen, ölçüsüz): üçgenler s 4.25 / z 2.47 ve s 6.01 / z 2.83; RESCUE/KURTAR oku yalnız solda, s 4.13–4.64 / z 1.90 (77-0288'de ok yok); sağda küçük RESCUE/KURTAR yazısı; kanopi açma kolu çizgileri s 4.48 ve 4.72; "SİLAH" kutusu ve yakıt yazısı yalnız sol alıkta; alık yanındaki beyaz lamba s 6.755 / z 1.83; burun formasyon şeridi s 3.60–4.47 / z 1.735, orta şerit s 8.00–8.93 / z 2.29, her biri üç lambalı. Fotoğrafta okunamayan küçük levhalar oyunda yazı değil, kesik satır olarak durur.
39. **[C] Yakıt ağzı işareti** beyaz çerçeve, hizalama merdiveni ve dört hane (9. bölüm). [K10] s.46

### Phantom'da sık yapılan hatalar

40. Kanat ucunu düz bırakmak veya dihedrali kökten başlatmak. Kırılma yalnız y = ±4.064 m'de.
41. F-4C/J burnu kullanmak. E'nin burnu daha uzun, altında top var (F-4E 63 ft, F-4J 58.3 ft).
42. Kalın kanat. Kök %6.4, uç %3; kenarlar bıçak gibi ince görünmeli.
43. Hava alığını gövdeye bitişik yapmak. Boşluktan arka gövde görünür.
44. Lüleleri F-15 gibi yuvarlak ve aynı eksende koymak. F-4'te gövdenin altında, eğik kesikli dururlar; itki ekseni gövdeye 5.25° eğik [K3].
45. Yunan AUP uçaklarındaki hava alığı ve top altı antenlerini Türk uçağına koymak [K21].
46. Türk RF-4E veya "Şimşek" fotoğrafını 2020 sanmak. Sırttaki büyük siyah anten ve fin tepesi en kolay ayraç.

## 12. Ön kokpit düzeni (oyuncunun yeri)

2020'nin ön kokpitini gösteren **özgür lisanslı fotoğraf bulunamadı.** Düzen, Cem Doğut'un 605×403 piksellik fotoğrafından (tüm hakları saklı, yalnız bakıldı) [K22] çıkarıldı ve T.O. FO-9/FO-11 şemasıyla eşleştirildi [K1]. Yer sütunu fotoğrafın yüzdesidir (soldan x, üstten y). **Adı "?" olanlar tahmindir.** İki konsol fotoğrafta görünmüyor; onlar için T.O. FO-9 (`cockpit-to/to_front_cockpit_a.png`) esas alınacak, 2020'de değişmiş olabilir.

| # | Parça | Yer (x, y) | Ne gösterir / ne yapar | Güven |
|---|---|---|---|---|
| 1 | HUD camı ve gövdesi | 45–55, 10–25 | geniş açılı Kaiser/El-Op HUD: hız, irtifa, yön, silah bilgisi [K13], [K23] | yüksek |
| 2 | Üst kumanda paneli (UFC) | 44.5–55.5, 26–39 | 6 yuvarlak + 15 kare beyaz tuş, altta küçük düğme ve anahtarlar | orta |
| 3 | Yarıklı eğik siyah kutu | 44–56.5, 40–50 | eski radar göstergesinin yeri; işlevi bulunamadı (video kayıt olabilir) | düşük |
| 4 | **MFD** (tek, solda) | 36–44, 44.5–57.5 | yeşil tek renk; üstte 5, altta 5, yanlarda 6+6 tuş. Radar, seyrüsefer, silah, arka kokpit ekranının kopyası [K12], [K23] | yüksek |
| 5 | Durum ışıkları | 35–40.5, 61.5 | 5 amber/beyaz lamba (T.O. 42) | orta |
| 6 | MASTER ARM bölgesi | 41–43, 60–63 | kapaklı, taralı | orta |
| 7 | AOA göstergesi | 44.7, 60 | birim olarak hücum açısı (T.O. 41) | yüksek |
| 8 | Seçiciler, CHAN IND | 36–45, 64–72 | iki seçici, iki döner düğme, LED | orta |
| 9 | ADI | 50, 56.5 | T.O. 21 | yüksek |
| 10 | HSI | 50, 66.5 | T.O. 40 | yüksek |
| 11 | Yedek durum göstergesi | 56.8, 51.8 | T.O. 38, yukarı alınmış | orta |
| 12 | RWR (yuvarlak, yeşil) | 61.3, 51.8 | ALQ-178(V)3 tehdit halkası | orta |
| 13 | Altimetre / varyometre | 56, 58.5 / 56, 65.5 | T.O. 23 / 24 | yüksek |
| 14 | Motor sütunları (sol, sağ) | 59.8 ve 62.8; y 57.5 / 61.7 / 66.3 / 71.2 | T.O. sırasına göre yakıt akışı, devir, EGT, lüle ? | orta |
| 15 | Kanopi atma kolu (sarı) | 25, 60 | T.O. 8 | yüksek |
| 16 | İniş takımı kolu (kırmızı saydam topuz) | 27.5, 75 | T.O. 44 | yüksek |
| 17 | Acil fren kolu (sarı-siyah) | 31.5, 80 | T.O. 46 | yüksek |
| 18 | Kanca kolu (kırmızı-beyaz) | 69, 66.5 | T.O. 32 | yüksek |
| 19 | Uyarı lamba paneli | 70–78, 65–79 | 4 sütun ≈ 11 satır (T.O. 34) | yüksek |
| 20 | Orta kaide | 45–55, 79–93 | 4 yuvarlak, ivmeölçer (T.O. 47), top mermi sayacı (52), pnömatik (50) | orta |
| 21 | Lövye | önde | standart F-4 kabzası; HOTAS dendiği halde fotoğrafta farklı kabza seçilemedi | orta |
| 22 | Gaz kolları | sol konsol | çift, dışa yatırılınca art yakıcı [K1] | yüksek |
| 23 | Yan camlarda "SİGARA İÇME" etiketi, açık mavi-gri ve iri perçinli eşik | – | ayrıntı | yüksek |

Çelişki: Metinler MFD'yi "tam renkli" der [K12], fotoğrafta yeşil tek renk. Oyunda yeşil tek renk kullan.

**Oyun için ekranlar** (F-16 düzeni: `screen_*` düğümleri): `screen_hud: 'f4.hud'`, `screen_mfd_L: 'f4.mfd'`, `screen_rwr: 'f4.rwr'`, `screen_aoa` isteğe bağlı. `screen_ded` yok. Diğer kadranlar NF-5'teki gibi çizilmiş ibreli atlas parçası olur. MFD için `f16.mfd` çizeri yeşil paletle yeniden kullanılabilir.

**Ön cam göstergesinin ölçüsü.** Resim, cama pilotun gözünden derece derece yerleşir (`instruments.js` `hudView`, `cockpit_layout.py` `HUD_VIEW`): üst kenar burun ekseninin 1.2° üstünde, 16.9° yüksek, 19.27° geniş. Ölçek, uçuş yolu işaretinin 19.2 birimlik yaklaşma açısında (11.9°) hâlâ serbest kaldığı en büyük ölçektir. Gerçek göstergenin görüş alanı yayımlanmamış; bu değerler camın modeldeki boyundan gelir (tahmin). Denetim: `node tools/assets/f4/hud.mjs` göz ışınını her açıda camla kesiştirir, 0.2°'den büyük sapmada ve baş aşağı ekranda hata verir.

**Kokpitin yapısı (23 Aralık 2026'da yeniden kuruldu).** Biçim, renk ve yıpranma şu fotoğraflara bakılarak yapıldı (dokuya alınmadı, lisansları `ASSETS-LICENSE.md`): Estonya Havacılık Müzesi F-4C kokpitinin küp görüntüsü (oyunun kamera açısına çevrilip yan yana kondu), ABD Hava Kuvvetleri Müzesi F-4D, Oberschleißheim F-4E ve [K22]. Onlardan alınanlar:

- Lövye uzundur; başı düz bakışta gösterge panelinin alt sırasının önüne gelir ve HSI'nin alt yarısını örter. Eller bu yüzden kadrajdadır.
- Eşiklerin altında açık gri, iri cıvatalı ve delikli birer kiriş uzanır; ön uçlarında kırmızı "EMERGENCY CANOPY" ve "CANOPY UNLOCK" yazıları, altlarında kanopiyi taşıyan kollar vardır.
- Ön cam çerçevesi siyahtır: sık cıvata, kablo demeti, dipte üçgen takviye ve cıvatalı plaka.
- Siperlik deri kaplıdır ve panelin iki yanına iner. Yuvarlak göstergeler vidalı kare kutulardadır; cam kutunun içinde kalır.
- Yan plakalar (iniş takımı, uyarı lambaları) arkaya yatıktır, konsolların önünü kapatır.
- Koltuk (Mk H7), yana ve geriye bakınca: dikişli sırt minderi ve paraşüt çantası, omuz kayışları, iki yanda cıvatalı çerçeve, başlık kutusuna kelepçeli oluklu kirişler, roket boruları; arkada perçinli bölme. Parçaların varlığı T.O. şekil 1-47'dendir; ölçüleri, dikiş yerleri, başlığın yan örtüleri ve bölmenin kapağı tahmindir. Öne bakan yüzler gölgede kaldığı için açık boyanır.

Oyuna özgü olanlar: aynalardaki gökyüzü ve koltuk çizimdir (canlı yansıma değil). Koltuğun roket boruları gerçekte omuz hizasındadır; burada kolların içinden geçmesin diye 10 cm geriye alındı (dış modeldeki koltuk değişmedi). Pilotun başı nereye dönerse dönsün göremeyeceği yüzler (`cockpit.py` `unseen`, `trim`) ışığı keser ama dosyaya girmez.

Tahmin olanlar: bütün bu parçaların santimetre ölçüleri (dış gövdenin iç boşluğuna göre seçildi), konsol yüksekliği (eşiğin 24 cm altı), lövye ve gaz kolunun duruş yeri, konsol birimlerinin arka yarıdaki sırası, sağdaki sarmal kablo (F-4C'de var, 2020 fotoğrafında seçilemiyor).

## 13. Hazır modeller

Hiçbir model indirilmedi, yalnız herkese açık sayfa bilgisi ve küçük resimler görüldü. **F-4E 2020'nin hazır özgür modeli bulunamadı. Hiçbiri doğrudan kullanıma uygun değil; kendi betiğimizle yapılması önerilir.**

### CC0 / CC BY

| Model | Yazar | Lisans | Üçgen | Değerlendirme |
|---|---|---|---|---|
| [McDonnell Douglas F-4 Phantom II](https://sketchfab.com/3d-models/mcdonnell-douglas-f-4-phantom-ii-1ea38a66a59048529d27b24a570c5e07) | andertan | CC BY | 62 702 | en iyi görünen; ama kısa burunlu F-4C, kökeni yazmıyor |
| [F-4E Phantom ii](https://sketchfab.com/3d-models/f-4e-phantom-ii-f1a700d3b7bd4b18b2740d6843bf3bc2) | ilikeboeings.snk.123 | CC BY | 139 362 | "Made by me" diyor, dokusuz; biçim karşılaştırması için |
| [F4](https://sketchfab.com/3d-models/f4-f7d8189af9fb40db9b4968830aabe29e) | manilov.ap | CC BY | 40 472 | F-4E; oyun dokusu görünümlü, kökeni belirsiz. **Kullanma** |
| [Iranian F-4E](https://sketchfab.com/3d-models/iranian-f-4e-phantom-ii-a88cce6e98744ef090949ca03e5010b4) | 42manako | CC BY | 48 000 | "Model by PAV"; aynı hesapta oyundan sökülmüş modeller var. **Kullanma** |
| [F-4E Phantom base model](https://sketchfab.com/3d-models/4f61fd5f699643e4a128109be4b98916) | Novia556 | CC BY | 29 528 | düşük ayrıntı |
| [F-4 Phantom FGR.2 — RAF XV424](https://sketchfab.com/3d-models/74f889e45fa94c469afa5842ce39c78c) | mgg8 | CC0 | 144 770 | İngiliz sürümü (farklı motor ve gövde), yapay zekâ destekli |
| [F4 phantom ii](https://sketchfab.com/3d-models/97cbebec399543bbafa289f22aea0806) | dragon22blockbench | CC BY | 48 262 | F-4EJ tarzı, orta ayrıntı |
| [F-4 Phantom II](https://sketchfab.com/3d-models/5c0a5e02114b48538de49ce6d7b71029) | fgteec0 | CC BY | 109 466 | dokusuz |
| [McDonnell Douglas F-4 Phantom](https://sketchfab.com/3d-models/8df3f40dc8eb48bab208d86739ccd251) | kositsuwan | CC BY | 499 797 | yapay zekâ üretimi görünümlü, bu üçgen sayısı oyuna ağır |

### CC BY-SA

Uygun sonuç bulunamadı. War Thunder ve Wargame kökenli yüklemeler lisans etiketi ne derse desin elendi.

## 14. Yapım planı

**Kaynak betikler:** `blender/aircraft/f4/` altında `airframe.py`, `skin.py`, `textures.py`, `cockpit.py`, `exterior_detail.py`, `overlay.py` ve `liveries/*.py`. Yeniden kullanılacaklar: `nf5/geom.py` (loft, surface_piece, pchip, revolve), `nf5/bpyutil.py`, `nf5/skin.py` (atlas ve bake), `nf5/textures.py` (Texels, panel_lines, fasteners, `--livery`), `nf5/exterior_detail.py` (kuyu, kapak, kanopi), `blender/common/{livery_glb,brand,util}.py`, `f16_ck_layout/geom/art` (HUD ve MFD'li kokpit), `f16_pilot.py` (iki pilot).

**Sıra:** 1) [F21] üç görünüşünü tablo 1 ölçülerine göre `overlay.py`'ye oturt. 2) Gövde + hava alığı + rampa, sonra kanat (0° / +12°), kuyruklar. 3) Yakın bakışta [F1], [F2], [F5], [F6] ile üst üste kontrol. 4) Takım ve kuyular. 5) Doku. 6) Kokpit. 7) LOD ve telefon. 8) Livery.

**Dış düğümler** (`src/aircraft/nf5/model.js` sözleşmesi, menteşede köken, yerel +X dönme ekseni):

| Grup | Düğümler |
|---|---|
| Kumanda | `ctl_aileron_L/R` (yalnız aşağı 30°, yukarı 1°), `ctl_spoiler_L/R_1`, `ctl_spoiler_L/R_2` (45°), `ctl_flap_L/R` (30°), `ctl_slat_L/R_1` (iç), `ctl_slat_L/R_2` (dış), `ctl_stabilator_L/R` (+7/−21°), `ctl_rudder` (±30°), `ctl_speedbrake_L/R` |
| Takım | `gear_nose` (geriye), `gear_main_L/R` (içe, `retract_angle`), `gear_door_nose_fwd` (dikmede), `gear_door_nose_R` (tek büyük kapak), `gear_door_main_L/R_strut` (dikmede), `gear_door_main_L/R_wheel` (tekerleğin üstünde, kayan parçada), `gear_door_main_L/R_inner`, `gear_door_main_L/R_outer`, `wheel_nose` (çift tek düğüm), `wheel_main_L/R` |
| Özel | `canopy` (ön), `canopy_rear`, `ctl_hook`, `ctl_refuel_port` (arkadan menteşe), `ctl_aux_door_L/R`, `chute_door`, `chute` |
| Noktalar | `eye_pilot`, `eye_copilot`, `contact_nose`, `contact_main_L/R`, `engine_1/2`, `nozzle_1/2`, `smoke_L/R`, `light_nav_L/R`, `light_tail`, `light_strobe_top/bottom`, `light_landing_L/R`, `light_taxi` |
| Gövde | `pilot`, `pilot_rear`, `interior_lite`, `windscreen`, `windscreen_frame`, `canopy_glass` |

`nf5` sözleşmesinde olmayan düğümler (`ctl_slat_*_1/2` F-16'da yok ama CONTRACTS-SF §5.1'de var; `canopy_rear`, `ctl_refuel_port`, `chute*`, `ctl_hook`, `ctl_aux_door_*`) motor tarafında karşılık ister. Yapımdan önce sözleşmeyi yöneten ajana sorulmalı.

**Bütçe** (kaynak: dosyalardan ölçülen NF-5 ve F-16):

| Paket | NF-5 | F-16 | F-4 hedefi |
|---|---|---|---|
| Dış GLB | 98 930 üçgen, 4.87 MB | 111 468 üçgen, 4.99 MB | **≤ 125 000 üçgen, ≤ 5.5 MB** (sınır 10 MB) |
| Dış doku | renk 4096², normal 2048², ORM 1040² | 4096² / 4096² / 2048² | renk 4096², normal 4096², ORM 2048² |
| LOD | 25 704 üçgen, 0.57 MB | 36 860, 0.47 MB | ≤ 36 000 (sınır 40 000), renk 1024² |
| Kokpit | 32 928 üçgen, 1.61 MB | 34 000, 1.67 MB | ≤ 40 000, atlas 4096², ≤ 2 MB (sınır 12 MB) |
| Telefon dış / kokpit | 1.46 / 0.41 MB | 1.62 / 0.47 MB | ≤ 1.8 / ≤ 0.55 MB, dokular 1024² |
| Livery / telefon | 3.90 / 0.90 MB | 1.18 / 0.60 MB | ≤ 2.5 / ≤ 0.7 MB |

Fazla üçgen; iki kişilik kokpit, rampa, ayrık slat, iniş takımı ve lüle petalleri içindir. Tanklar ve pilonlar her zaman takılı değilse ayrı düğüm grubu olsun.

**Livery kuralı:** temel GLB'de yalnız genel işaretler (panel çizgisi, perçin, uyarı üçgeni, yürüme şeridi, formasyon şeridi) bulunur. Türk bayrağı, kokart, seri numarası, "PANTERLER", panter, köpekbalığı ağzı, Atatürk imzası, kırmızı motor çizgisi ve Türkçe yazılar **`f4_livery_*.glb`** içinde, `default: true` olarak gelir (F-16 ve NF-5'teki gibi; `skin` + `skin_lod`, `liveries.json` girdisi, ASSETS-LICENSE'ta "CC BY-NC dışında" bölümü). Önerilen uçak **77-0286**, 111. Filo, 2024: sol yanı [F3] ile tam belgeli, sağ yan düzeni [F1] ile. İkinci aday: 77-0303 "50. YIL" bayrak boyası, 2026 [F12].

**Kabul ölçüleri:** açıklık 11.71, boy 19.20 m ±%0.5, yükseklik 4.84 m (yüklü duruş, 10.1); dingil 7.10, iz 5.46 m ±2 cm; duruş 0.57° burun yukarı; lastik katlanırken kapaktan ve kanattan taşmaz; [F2] ve [F6] üst üste farkı ≤ %1.5.

## 15. Fotoğraf anahtarı

Dosyalar `renders/ref/f4/` altında (git dışında), tam liste ve bütün sayfa adresleri `renders/ref/f4/SOURCES.md` içinde.

| No | Ne | Yazar, lisans | Sayfa (commons.wikimedia.org/wiki/File:…) |
|---|---|---|---|
| F1 | 73-1046 sağ yan, 2014 | Alf van Beem, CC0 | `73-1046_(cn_4564)_McDonnell_Douglas_F-4E-2020_Terminator,_pic2.JPG` |
| F2 | 77-0296 sol yan, RIAT 2019 | wallycacsabre, CC BY 2.0 | `2019_Royal_International_Air_Tattoo_1P4A7481_(48382664702).jpg` |
| F3 | 77-0286 sol, kalkış, RIAT 2024 | Airwolfhound, CC BY-SA 2.0 | `Phantom_(54046936718).jpg` |
| F4 | 73-1023 iniş, alt ön, 2024 | Airwolfhound, CC BY-SA 2.0 | `Phantom_(54114355203).jpg` |
| F5 | 73-1023 tam ön, takside, 2024 | Airwolfhound, CC BY-SA 2.0 | `Phantom_(53899441371).jpg` |
| F6 | tam ön, yerde, Poggio Dart 2023 | USAF, kamu malı | `Exercise_Poggio_Dart_showcases_collective_readiness_of_NATO_alliance_(8166077).jpg` |
| F7 | hava alığı ve rampa yakın | USAF, kamu malı | aynı dizi `(8166111).jpg` |
| F8 | açık kanopi, kokpite biniş | USAF, kamu malı | aynı dizi `(8166079).jpg` |
| F9 | gövde altı panelleri | USAF, kamu malı | aynı dizi `(8166106).jpg` |
| F10 | burun ve top yakın | USAF, kamu malı | aynı dizi `(8166107).jpg` |
| F11 | 73-1046 sağ ön, Haziran 2026 | GerardvdSchaaf, CC BY 4.0 | `F-4E_Terminator_73-1046.jpg` |
| F12 | 77-0303 "50. YIL", Haziran 2026 | GerardvdSchaaf, CC BY 4.0 | `F-4E_Terminator_77-0303.jpg` |
| F13 | 77-0288, paraşüt açık, sol yan, 2019 | wallycacsabre, CC BY 2.0 | `2019_Royal_International_Air_Tattoo_1P4A7496-001_(48382661727).jpg` |
| F14 | 77-0288, paraşüt, ön, 2019 | wallycacsabre, CC BY 2.0 | `2019_Royal_International_Air_Tattoo_1P4A7490_(48382663507).jpg` |
| F15 | eski boyalı Türk F-4E, yakıt ağzı açık | SRA Gudrun Cook, kamu malı | `DF-ST-98-01611.jpg` |
| F16 | hizmet dışı F-4 arkadan, motor yuvaları ve kanca, 2017 (2020 değil, seri görünmüyor) | US Air Force, kamu malı | `Incirlik_Airmen_test_aircraft_recovery_capabilities_(33048694614).jpg` |
| F17 | burun takımı, sol arka (Kore F-4E) | Hunini, CC BY-SA 4.0 | `ROKAF_F-4E(80-514)_nose_landing_gear_left_rear_view_at_Jeju_Aerospace_Museum_June_6,_2014.jpg` |
| F18 | burun takımı, sağ | Hunini, CC BY-SA 4.0 | aynı dizi `…nose_landing_gear_right_side_view…` |
| F19 | sol ana takım, 80-514 | Hunini, CC BY-SA 4.0 | aynı dizi `…80-514)_left_main_landing_gear…_01.jpg` |
| F20 | sol ana takım, 80-858 | Hunini, CC BY-SA 4.0 | aynı dizi `…80-858)_left_main_landing_gear…_02.jpg` |
| F22 | burun yuvası içi | Hunini, CC BY-SA 4.0 | aynı dizi `…nose_landing_gear_bay…_04.jpg` (01–03 de var) |
| F23 | burun yuvası kapağı ve anten | Hunini, CC BY-SA 4.0 | aynı dizi `…nose_landing_gear_door_right_front_view…` |
| F24 | 73-1037 kalkışta, sağ alttan, 2014 | Tyler A. Mclain, US CENTCOM, kamu malı | https://www.dvidshub.net/image/1377827 |
| F25 | eğitim gövdesi tam arka, motorsuz, 2024 (2020 değil; aynı dizinin yan fotoğrafında seri 68-0346) | SrA Haiden Morris, USAF, kamu malı | https://www.dvidshub.net/image/8510571 |
| F26 | aynı eğitim gövdesi tam ön, alçaktan, 2024 (2020 değil) | SrA Haiden Morris, USAF, kamu malı | https://www.dvidshub.net/image/8510574 |
| F27 | sağ yan, kalkışta, 60. yıl kuyruğu, 2019: sağ tarafın boya düzeni, imza yok | SrA Joshua Joseph Magbanua, USAF, kamu malı | https://www.dvidshub.net/image/5509756 |
| F21 | F-4E dört görünüş çizimi | Kaboldy, CC BY-SA 3.0 | `McDonnell_Douglas_F-4E_Phantom_II_3-view.svg` |

## Belirsizlikler ve çelişkiler

1. **Kaynak uçak farkı:** uçuş verisi slatlı F-4E'den, türevler F-4C'den. 2020'nin 750 kg hafif olduğu söyleniyor, buna göre düzeltilmiş çizelge yok.
2. **İç yakıt:** T.O. 7 022 L (Blok 41+) veya 7 510 L (Blok 40'a kadar), levha 7 160 L. Öneri 7 022 L.
3. **Azami ağırlık:** T.O. 26 308 kg, müze levhası 28 030 kg, Teknofest levhası 62 000 lb (28 123 kg). Yer sınırı olarak T.O. kullan.
4. **Dingil ve iz:** F-4C çizimi iz için %5.6 dar çıktı. SAC ve 77-0296 fotoğrafı 7.10 m'de birleşiyor.
5. **Yakıt ağzı yeri:** ATP-56B ile fotoğraf 1–1.5 m farklı (9. bölüm). Fotoğraf esas.
6. **Ağız işareti istasyonu:** [F21] çiziminde ≈ 8.8–9.3 m, fotoğrafta 8.46–8.89 m. Fotoğraf esas.
7. **Radar:** kimi kaynak EL/M-2032, kimi EL/M-2035 yazar. Oyunda "EL/M-2032" [K13].
8. **MFD rengi:** metin renkli, fotoğraf yeşil.
9. **Sürat freni açısı** bulunamadı; fotoğraftan ölçülmeli. **Slat açısı** uçak için yazılı bulunamadı; model kesitinden ≈ 35° ölçüldü.
10. **Strake, fin takviyesi, chaff kutusunun tipi (ALE-40 / ALE-47):** doğrulanamadı, 11. bölümde işaretli. **Karıştırma podu:** 8222 ile 8225 çelişkisinde 8222 seçildi.
11. **Model adı:** Turkish 2020 için "cn 4564" Commons'ta iki ayrı uçağa yazılmış, güvenilmez.

## Kaynaklar

- **[K1]** T.O. 1F-4E-1, Flight Manual, USAF Series F-4E Aircraft, 1 February 1979 (kamu malı). https://archive.org/details/to-1-f-4-e-1-flight-manual-february-1979
- **[K2]** Ray, Hollingsworth, "Subsonic characteristics of a twin-jet swept-wing fighter model with maneuvering devices", NASA TN D-6921, 1973, F-4E %5 model. https://ntrs.nasa.gov/citations/19730007261
- **[K3]** NASA CR-2144, Aircraft Handling Qualities Data, Bölüm IV (F-4C). Heffley, Jewell. https://ntrs.nasa.gov/citations/19730003312
- **[K4]** NASA TM X-62461 (NTRS 19760019102), F-4D gövdesi ve slatlı kanat. https://ntrs.nasa.gov/citations/19760019102
- **[K5]** NAVAIR 00-110AF4-3, F-4J Standard Aircraft Characteristics, Ağustos 1973 (gizliliği kaldırılmış). https://www.vmfa251.org/pdffiles/F-4J_Phantom_II_SAC_-_August_1973.pdf
- **[K6]** NASA TP-3586. https://ntrs.nasa.gov/api/citations/19970026102/downloads/19970026102.pdf
- **[K7]** Michelin ve Goodyear uçak lastiği veri kitapları https://data.ntsb.gov/Docket/Document/docBLOB?FileExtension=.PDF&FileName=Michelin+Tire+Databook-Master.PDF&ID=40416923 ; https://goodyearaviation.com/resources/pdf/Aviation-Databook-2022.pdf
- **[K8]** ATP-56(B) Annex ZE. https://studylib.net/doc/18281279/
- **[K9]** Eskişehir Bilim Deney Merkezi F-4E 2020 levhası, foto CeeGee, CC BY-SA 4.0. https://commons.wikimedia.org/wiki/File:Eski%C5%9FehirBilimDeneyMerkezi_(12).jpg
- **[K10]** Türk Hava Kuvvetleri, "F-4 50. Yıl" kitapçığı, 2024 (telifli, yalnız bakıldı ve ölçüldü). https://www.pov.ro/wp-content/uploads/2025/01/F4-brochure.pdf
- **[K11]** Hürriyet / AA, 28 Haziran 2025. https://www.hurriyet.com.tr/gundem/asenalardan-26-bin-feette-yakit-ikmali-42856645
- **[K12]** Cem Doğut, Defence Turkey 103 (2020). https://defenceturkey.com/news/frf-4e-phantom-ii-in-the-turkish-airforce ; metnin kopyası https://defencehub.live/threads/f-rf-4e-phantom-ii-in-the-turkish-airforce.372/
- **[K13]** Joe Baugher, F-4E 2020. https://www.joebaugher.com/usaf_fighters/f4_46.html ; https://www.final-approach.nl/specials/thk-f-4e-2020
- **[K14]** GE Aerospace, J79 veri sayfası. https://www.geaerospace.com/sites/default/files/datasheet-J79.pdf
- **[K15]** AGARD CP-324 (ADA129168), 1982.
- **[K16]** Heatblur F-4E el kitabı (oyun, ikincil). https://f4.manuals.heatblur.se/systems/engines_and_fuel_systems/engines.html
- **[K17]** DF-ST-98-01611, USAF, kamu malı (F15).
- **[K18]** ED Forums, "Spoolup time of J79 engines too quick", CF104'ün T.O. 2J-J79-96-9 çizelgesi. https://forum.dcs.world/topic/349516-bug-spoolup-time-of-j79-engines-too-quick/
- **[K19]** iModeler, Greg Kittinger, 2020. https://imodeler.com/2020/02/italeri-1-72-f-4e-phantom-ii-turkish-2020-terminator/
- **[K20]** Modellversium, Christian Spölmink (FS kodları). https://modellversium.de/galerie/8-flugzeuge-modern/20188-f-4e-2020-phantom-ii.html ; H. Ufuk Aydıner, "Hill 2". http://arcair.com/Gal3/2501-2600/Gal2531-F-4E-Aydiner/00.shtm
- **[K21]** ARC Forums, Yunan AUP farkları. http://www.arcforums.com/forums/air/index.php?/topic/278696-haf-148-phantom-e/
- **[K22]** Cem Doğut, 2020 ön kokpit fotoğrafı (tüm hakları saklı). https://defencehub.live/attachments/f-4-terminator-cockpit-pilot-png.1778/
- **[K23]** İsrail Hava Kuvvetleri, Kurnass 2000 sayfası. https://www.iaf.org.il/184-18176-en/IAF.aspx
- **[K24]** Air Power Blog, "A MACE fantomjai", 2012 (pod sağ ön eski Sparrow yuvasında). https://legiero.blog.hu/2012/04/24/a_mace_fantomjai ; The Unit Report, 2024. https://www.theunitreport.com/post/turkish-phantom-anniversary ; Czech Air Spotters, 73-1023, 2023. https://www.czechairspotters.com/photo.php?id=5834 ; Flug Revue, 2023. https://www.flugrevue.de/militaer/f-4e-phantom-in-der-tuerkei-die-terminator-eisenschweine-aus-anatolien/
