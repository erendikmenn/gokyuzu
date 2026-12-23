# UH-60M modeli: teşhis ve yapım planı

Durum: 2026-12-22. Bölüm 1-8 yapımdan önceki teşhistir ve öyle bırakıldı ("bizde", "şimdi" eski modeli anlatır). Yapılanlar bölüm 9'dadır.
Yollar depo köküne görelidir.
Eksen takımı G (betiklerdeki): x sağ, y burun yönü (rotor mili 0), z yerden yukarı, metre.

Görseller git dışında, bu worktree'nin içindedir:

- `renders/simdi/`: oyundan çekimler (`orta/` masaüstü orta, `telefon/`, `yakin/`) ve ölçüm bindirmeleri (`olcum/`, kullanılan betiklerle birlikte).
- `renders/ref/uh60/`: referans fotoğraflar, `SOURCES.md` (sayfa, yazar, lisans, enstantane). Yalnız bakmak içindir; oyuna, dokuya, git'e ve pakete girmez.

## 1. Kısa sonuç

- Sorun yalnız yüzey değil. Gövdenin kabin ve kuyruk hattı doğru, ama ön cam, burun üstü, motor girişi, HIRSS, kapı ve pencere yerleri ile dümen firar kenarı gerçekten sapıyor. Doghouse yalnız ince ayar ister.
- Yüzey ayrıca zayıf. Boya fotoğraftaki yansıtmanın yaklaşık üçte biri kadar koyu, perçin ve panel çizgileri bir tekselden ince olduğu için dokuda kayboluyor.
- Baştan yapmak gerekmiyor. Gövde tablosu ve doku hattı kalır; yedi parça yeniden yapılır, gerisi iyileştirilir.

## 2. Ölçüm yöntemi ve güven

1. ABD Ordusu el kitabı çizimi (`drawing_dimensions_uh60.png`, Commons'ta kamu malı işaretli): rotor 53 ft 8 in, kuyruk rotoru 11 ft, gövde 50 ft 7,5 in, dingil açıklığı 29 ft, HIRSS genişliği 9 ft 8 in. Çizim UH-60A/L ve ESSS takılıdır; ESSS kapının ve nişancı penceresinin bir kısmını örter.
2. İki UH-60M fotoğrafına kamera oturtuldu: Hkp 16 sağ yan, HH-60M sol yan. Tekerlek, rotor göbeği ve kuyruk rotoru göbeği bilinen noktadır. `hull.py` ve `openings.py` tabloları fotoğrafın üstüne çizildi (`olcum/fit_side.jpg`, `fit_left.jpg`; çizim bindirmesi `ov_side.jpg`, `cizim_burun.jpg`).
3. Çizim dik izdüşümdür (0,0207 m/piksel, çizgi kalınlığı ±0,02 m) ve asıl ölçüdür. Fotoğraftan okunan değer, noktanın yanal yeri (x) varsayılarak bulunur. Kapı ve yan pencerelerde bu güvenilirdir. Burun, doghouse ve HIRSS gibi derinliği bilinmeyen yerlerde sağ yan fotoğraf 0,1 m, sol çapraz fotoğraf 0,3 m yanılabilir. Bu yüzden o satırlarda karar çizime ya da siluete dayanır.
4. Önden bakış uyumu (`fit_front.jpg`) zayıftır: tekerlek yükseklikleri 40-50 piksel kaçar. Yalnız cam yüksekliği ve doghouse genişliği için, kaba kanıt olarak kullanıldı.

## 3. Geometri: şimdiki ile gerçek

| Parça | Şimdi | Fotoğraf ve çizim | Kaynak sayısı |
|---|---|---|---|
| Burun üst hattı | y 4,4 / 4,2 / 4,0 / 3,8'de z 1,44 / 1,56 / 1,65 / 1,71 | 1,28 / 1,37 / 1,47 / 1,57: bizimki 0,14-0,19 m yüksek | çizim; siluet sağ yanda da yüksek |
| Ön cam bölgesinin üst hattı | y 3,4 / 3,2 / 3,0'da z 1,88 / 1,98 / 2,07 | 1,95 / 2,11 / 2,21: bizimki 0,07-0,14 m alçak | çizim |
| Burun altı (y 3,0-4,2) | z 0,55-0,64 | 0,46-0,56: bizimki 0,08-0,11 m yüksek | çizim |
| Ön cam tabanı | y 3,71, z 1,715 | ortada y 3,75, z 1,6; yan camda z 1,4-1,5'e iner | çizim (yan ve ön görünüş) + sağ yan |
| Ön cam eğimi (orta hat) | 24,5° | 42-46° | çizim |
| Yan camın dikey boyu | 0,45 m | yaklaşık 0,6 m | çizimin ön görünüşü + sağ yan |
| Tavan camı (iki kaş penceresi) | yok | y 2,6-3,2, z 2,0-2,2; orta hattan 0,3-0,9 m dışarıda | çizim + 3 fotoğraf |
| Doghouse yan hattı | y 2,55'te başlar | y 2,7'de başlar; fark önde -0,12, ortada +0,06 m | çizim |
| Doghouse taban genişliği | en çok 1,44 m, önde 0,7-1,1 m | 1,63 m, önde de geniş | çizimin ön görünüşü + `exterior_front_01` |
| Motor giriş dudağı | y 0,88 | y 0,41 (fotoğraflarda 0,1-0,4); önünde y 0,8'e uzanan "NO STEP" kapağı. Bizim naselin önü, çizimde kapağın önündeki panel çizgisine (y 0,81) denk geliyor | çizim + 2 |
| HIRSS arka ucu | y -2,62, oval boru | siluette bizimkinden yaklaşık 0,7 m geride biter (y -3,3 kadar); üstte yukarı kalkık sivri yüzgeç. Çizim eski tip HIRSS gösterir, kullanılmadı | 2 fotoğraf silueti + 3 yakın çekim |
| Kabin kapısı | y -0,86 ile 1,40 (2,26 m) | y -0,9 ile 0,85 (1,75 m kadar) | 2 fotoğraf; çizimde ön kenar ESSS'nin arkasında. Oyundaki 1,74 m kayma da buna uyar |
| Kapı pencereleri | 1,10 m ve 0,70 m, boy 0,56 m | ikisi de 0,65 m geniş, 0,65-0,72 m boy; y -0,74..-0,10 ve 0,10..0,75 | 2 fotoğraf + yakın çekim; arka pencere çizimle de aynı |
| Nişancı pencereleri | y 1,81-2,36 | y 1,33-1,58 ve 1,70-1,95; uçları oval | çizim + 1, yakın çekim biçimi doğrular |
| ESSS sabit bağlantı kaportası | yok | y 0,8-1,7, z 1,93-2,17, gövdeden taşan yuvarlak kutu; altında dikey sütun | 5 fotoğraf |
| İniş takımı çekme kirişi | ince boru ve top | köşeli, basamaklı kaporta: y 1,7-2,9, z 0,46-0,80 | 4 |
| Dümen firar kenarı | z 1,62 / 2,12 / 2,56'da y -9,87 / -10,15 / -10,40 | -9,66 / -9,71 / -10,04: 0,2-0,45 m içeride, basamaklı | çizim + sağ yan |
| Kuyruk konisi ucu | y -9,60, küt | y -9,43'te biten eğik, sivri uç | çizim |
| Stabilatör alanı | 4,69 m² (`hull.py`) | `spec.js` 4,18 m²; açıklık doğru, veter %12 fazla | betik içi çelişki |
| Seyir ışıkları | y 0,80, z 2,13 (motor girişinin dibi) | y 2,4, z 0,7: çekme kirişi kaportasında | 1 fotoğraf |

Doğru olanlar: kabin üst ve alt hattı, en büyük genişlik, kuyruk bomu, dümen hücum kenarı, tekerlek yerleri, rotor göbeği yüksekliği, kuyruk rotoru merkezi ve çapı, mürettebat kapısının dış hattı, kapı arka kenarı. Gövde altının fotoğrafta yaklaşık 0,1 m yüksek görünmesi belirsizdir; çizim şimdiki değeri destekler, değiştirilmeyecek.

## 4. Kusur listesi (oyuncunun fark etme sırasıyla)

Varsayılan takip kamerası helikopteri tam arkadan ve küçük gösterir. İlk görülenler disk, koyu leke hâlindeki gövde, HIRSS uçları ve stabilatördür.

1. **Gövde neredeyse siyah.**
   Bizde: `orta/takip_kamerasi_...jpg`. Foto: `exterior_side_left_01`, `exterior_side_right_04`.
   Neden: `texgen.py:535` taban rengi sRGB (50,55,46), üstüne `texgen.py:623` AO çarpanı; dokunun ortalaması (50,53,46), doğrusal yaklaşık 0,036. Güneşli HH-60M fotoğrafında aynı kapıdaki beyaz pano 0,80 kabul edilince boya 0,09-0,11 çıkar, yani sRGB (92,89,85). Aynı güneş açısıyla oyun ekranında gövde/beyaz oranı da ölçüldü (`uh60_skin`, `b737_skin`): bizde 0,047, fotoğrafta 0,125. İki yol da 2,7-2,8 kat koyu diyor. Dayanak tek, işlenmiş bir fotoğraftır; bulutlu `exterior_side_right_04` aynı yöndedir. Bu yüzden değer oyunda 0,07-0,11 doğrusal aralığında ayarlanmalı.
   Başlangıç değerleri: taban (84,82,74), yeni boya yaması (70,70,62), solmuş üst yüz (98,95,87). Ton yeşil değil, sıcak gri-zeytin (R ≥ G > B). AO renge en çok %25 karışsın, gerisi ORM kanalında kalsın. `mats.py:45` ARMY_GREEN aynı değere çekilsin.
   F-16'da: AO renge hafif, ORM'ye tam karışır (`f16/textures.py:602`).

2. **Rotor diski düz gri levha.**
   Bizde: `orta/uh60_rotor_60.jpg`, `uh60_rotor_30.jpg`. Foto: `exterior_side_right_01` (1/60 s), `exterior_side_right_02` (1/125 s), `exterior_side_left_01` (1/200 s).
   Neden: `src/aircraft/uh60/model.js:27-30` sabit taban disk (`base 3.2`, `ring 0.12`, `fres 2.6`) dört pala izini bastırır. `model.js:124` uçta açık halka çizer.
   Gerçek: 258 devirde 1/60 s'de pala 25,8° süpürür. Fotoğrafta dört ayrı yelpaze vardır, uç biçimi seçilir. Gökyüzünü örtme payı (ölçüldü, bakış açıları tam aynı değil):

   | | Yelpaze arası | Yelpaze ortası | Uca yakın | Kök |
   |---|---|---|---|---|
   | Foto, 1/60 s | 0 | 0,17-0,47 | 0,17 | 0,95'e kadar |
   | Oyun, 1/60 s | 0,73 | 0,89 | - | - |

   Çözüm: yelpaze arası 0,02-0,05'e insin, yelpaze ortası 0,3-0,45, ucu 0,2 olsun, kenar halkası kalksın. Süre sabit 1/60 s alınırsa telefonda 30 karede görüntü değişmez. Aynı değişiklik `src/world-sf/node/aircraft.js:15-80` WebGPU kopyasında da yapılmalı.

3. **Yüzey pürüzsüz plastik.**
   Bizde: `orta/uh60_skin.jpg`, `olcum/doku_normal_uh60_uh60_f16.jpg`. Foto: `exterior_rear34_02`, `markings_03`, `tr_11`.
   Neden: atlas 267 teksel/m, yani bir teksel 3,7 mm. Dikiş 3,4 mm (`texgen.py:86`), perçin yarıçapı 3,2 mm (`texgen.py:97`): ikisi de bir tekselden ince. Yükseklik gerçek metreyle 0,0011 ve 0,00045 verilmiş (`texgen.py:633`).
   Ölçüm: 10°'den dik normal payı bizde %0,65, B737 gövdesinde %3,28, F-16'da %4,25. Çözünürlük eksik değil: F-16 217, B737 201 teksel/m.
   Çözüm: dikiş 2,2-2,5 teksel, perçin yarıçapı 1,4 teksel, adım 45-60 mm; yükseklik piksel cinsinden, kuvvet yaklaşık 2,0 (`f16/textures.py:630-637`). Çerçeve aralarına çok hafif sac dalgası, dikiş arkasına kir izi (`f16/textures.py:441`), rötuş yaması farkı %10-14. Hedef: 10°'den dik pay en az %4.

4. **Burun ve ön cam yanlış.**
   Bizde: `yakin/c_nose.jpg`, `c_wind.jpg`. Foto: `exterior_front_01`, `nose_details_01-04`.
   Neden: `hull.py:8` FUSE tablosunun ilk yedi satırı ve `openings.py:65-67, 90-91` cam düzlemi. Camlar tek düzlemde; yan cam gerçekte yana dönük ve daha alçaktır. A direği kalmamıştır. Silecekler cam düzlemine bağlı olduğundan havada durur (`details.py:151-163`).
   Çözüm: burun tablosu çizime göre düzeltilir, üç ayrı cam düzlemi ve perçinli 6 cm çerçeve modellenir, iki kaş penceresi eklenir, burun alnına havalandırma ızgarası, iki menteşe ve sensör yuvaları konur.

5. **Pencerelerden açık renkli kabin parlıyor.**
   Bizde: `orta/uh60_q_front.jpg`. Foto: kapı camları koyu ve gökyüzünü yansıtır (`exterior_side_right_04`).
   Neden: `model.js:268` iç malzemeleri gündüz kendi renginin 0,62-0,95 katı kadar ışıtır; cam alfa 0,22 (`mats.py:62`). B737 camı koyu ve alfa 0,35'tir.
   Çözüm: bu çarpan yalnız kokpit görünümünde kalsın, dış görünümde 0,10-0,15 olsun. Güneşli fotoğrafta cam, yanındaki gövdenin 0,13-0,29 katı parlaktır; bizde 3,6-6,5 katı. Bulutlu havada ise cam gökyüzünü yansıtır ve gövdeden 2,5-3,8 kat parlak olur. Yani parlaklık içeriden değil yansımadan gelmeli. Dış cam alfası 0,55'ten başlanıp güneşte oran 0,3'ün altına inene kadar ayarlanmalı. Kokpitten bakışta cam bugünkü gibi kalmalı; iki görünüm için ayrı değer gerekir.

6. **HIRSS ve motor girişi boru gibi.**
   Bizde: `yakin/c_exh.jpg`. Foto: `exterior_side_right_03`, `_04`, `nose_details_01`.
   Neden: `hull.py:99-100` nasel 0,5 m önde başlar, `hull.py:150-191` susturucuyu naselin düz devamı sayar.
   Çözüm: yeniden yapılır. Giriş dudağı y 0,35, önünde kapak, kaporta dikişi, yukarı kalkık yüzgeç, dışa bakan ağız ve içeride kanatçıklar.

7. **Kapı ve pencere düzeni.**
   Bizde: `yakin/c_side.jpg`. Neden: `openings.py:81-86`. Çizimde ESSS'nin örttüğü alan yanlış okunmuş görünüyor.
   Beyaz çerçeve kısmen doğrudur: gerçek pencerede ince açık gri bir contalı kenar vardır. Bizimki kalın ve parlaktır (`texgen.py:274`, 16 mm, (150,151,144)). Çözüm: 8-10 mm ve (120,120,114).

8. **Rotor başı kutulardan yapılmış.**
   Bizde: `yakin/c_hub.jpg`. Foto: `rotorhead_02-06`.
   Doğru olan: genel ölçü, dört kol, itme çubukları, çelik mil, renkli bantlar. Yanlış olan: kolların ve kelepçelerin kutu biçimi (`rotor.py:165`), bifilar ağırlıklarının yuvarlak kutu oluşu (`rotor.py:246`; gerçekte köşeli kamalar), krom amortisör çubukları (`rotor.py:290`), geniş sarı bantlar (`rotor.py:288`), her şeyin siyah oluşu.
   Çözüm: dövme biçimli kol, delikli pala kelepçesi, köşeli bifilar, buz çözme hortumları. Renk gövdenin biraz koyusu, sRGB (62,60,55).

9. **Kuyruk ucu ve stabilatör.**
   Bizde: `yakin/c_tail.jpg`. Foto: `tailrotor_02-05`, `markings_01`.
   Neden: dişli kutuları düz elipsoit (`details.py:295, 297`), dümen tek kesit (`hull.py:200-204`), stabilatör düz levha (`hull.py:228-235`).
   Çözüm: damla biçimli dişli kaportası, dümen firar kenarında basamak ve kirişler, stabilatörde menteşe rayları ve perçin sıraları, veter %11 kısalır.

10. **İniş takımı, basamak ve küçük parçalar.**
    Basamaklar gövdeden ayrı duran levhalardır (`details.py:243`), tutamaklar açıkta durur (`details.py:249`), tel keseceği ince bir yüzgeçtir (`details.py:148`), kiriş ve kuyruk takımı borudur (`details.py:59, 95`). ESSS kaportaları hiç yoktur; yandan siluetin en belirgin eksiğidir.

11. **Formasyon şeritleri ve seyir ışığı.** Şeritler gündüz parlak sarı-yeşil bloktur (`texgen.py:216`, (196,214,150)). Fotoğraflarda gündüz koyu, gövdeye yakın dikdörtgendir (`exterior_side_left_01`). Gündüz rengi (70,72,60) olmalı, gece ışıması ayrı kanaldan gelmeli. Kırmızı seyir ışığı motor girişini boyar (`details.py:319`); yeri taşınmalı.

12. **Mürettebat.** Bu daldaki iki pilot henüz oyunda görülmedi, bu yüzden değerlendirilmedi.

## 5. Parça kararı

- **Kalır:** gövde kesit tablosunun kabin ve bom bölümü, tekerlek ve temas noktaları, pala geometrisi, kuyruk rotoru yerleşimi, kokpit paneli, ekranlar ve koltuk modelleri, UV ve doku üretim hattı. İç mekân atlaslarının tasarımı kalır ama dördü de yeniden pişirilir (aşağıda Riskler).
- **İyileştirilir:** boya ve normal haritası, pala dokusu, mil ve yalpa plakası, kuyruk rotoru göbeği, tekerlekler, antenler, stabilatör, doghouse (tabloda ön ve genişlik), kuyruk konisi ucu, ince iç mekân (`interior_lite`).
- **Yeniden yapılır:** burun, ön cam ve tavan camı; motor girişi ve HIRSS; kabin kapısı ve nişancı pencereleri; ESSS kaportası ve çekme kirişi; rotor başı ve bifilar; dümen firar kenarı ve kuyruk dişli kaportası. Rotor diski gölgelendiricisi de yeniden yazılır (`model.js` ve WebGPU kopyası).

## 6. Yapım planı

Başlangıç ölçümü (İstanbul, `look=cinema`, aynı araç, bir kare, helikopter açık ve kapalı farkı):

| | Çizim çağrısı | Üçgen (gölge geçişi dahil) | Görünen örgü | Doku |
|---|---|---|---|---|
| Masaüstü orta | 141 | 273 bin | 96 / 171 bin üçgen (kokpit yüklü) | 104 MB |
| Telefon | 105 | 94 bin | 87 / 92 bin üçgen | 4,8 MB |

Görevdeki 246 çağrı ve 367 bin üçgen başka bir araçla, birden çok geçiş toplanarak alınmış görünüyor. İki sayı karşılaştırılmaz; yapım sonunda iki araç da çalıştırılmalı.

**Bütçe.** Kaynak üçgen en çok 92 bin, telefon ve masaüstü çağrısı bugünkünden az (hedef telefonda 80, masaüstünde 115), doku en çok 104 MB.

- Çağrı: `paint`, `paint_dark`, `metal`, `metal_dark`, `titanium`, `chrome`, `black`, `soot` ve etiket malzemeleri tek bir 2048² parça atlasında (`parts`) toplanır. 15 cam örgüsü, kapılarla hareket edenler dışında birleşir. Tahmini kazanç 25-30 örgü; yapımda ölçülecek.
- Üçgen: burun, HIRSS ve kaportalar +9 bin, rotor başı +5 bin. Karşılığı `metal_dark` küçük parçalarından, gizli iç yüzlerden ve gövdenin düz bölümlerinden alınır.
- Doku: parça atlası yaklaşık +10 MB. Karşılığı gövde AO/ORM'nin 4096'dan 2048'e inmesi (-8 MB) ve `int_cabin` haritasının 2048 olması (-8 MB).

**Sıra.**

1. Doku ve renk: kusur 1, 3, 7 (çerçeve), 11. Geometri değişmez; tek başına en büyük görünür kazanç.
2. Oyun kodu: kusur 2 ve 5. `model.js` ve WebGPU kopyası birlikte.
3. Gövde geometrisi: burun, cam, doghouse, nasel, HIRSS, kapı, pencereler, ESSS kaportası, dümen. Ardından UV, AO ve normal yeniden pişirilir.
4. Rotor başı, dişli kaportaları, iniş takımı, küçük parçalar; `parts` atlası.
5. LOD (en çok 40 bin üçgen), `interior_lite` (en çok 15 bin), telefon kopyaları, gölge vekili, ölçüm, aynı kameralardan önce/sonra çekimi.

**Riskler.**

- Cam ve pencere yerleri içeriye bağlıdır: `cabin.py:92` nişancı penceresi, `cabin.py:116-117` örtü bölmeleri, `cabin.py:173-188` koltuk ve silah ayağı, `interior.py:27` panel (y 3,56).
- Ön siperlik yeni camın dışına taşar. `interior.py:134` siperliğin ön ucu yaklaşık y 3,80, z 1,70'tedir; çizimde o noktada dış yüzey z 1,57'dir. Gövdenin bu bölgede yüksek oluşu bunu bugün gizliyor. `clamp_inside` (`interior.py`) taşan köşeleri bastırıp siperliği ezer. Burun değişmeden önce siperlik kısaltılmalı veya panel 0,1-0,2 m geri alınmalı; ekran okunurluğu bundan sonra denetlenmeli.
- Kaş pencereleri tavan kaplamasıyla çakışır (`interior.py:563`, x 0,21-0,47). Tavan konsolu (`interior.py:51`, genişlik 0,36) orta hatta kaldığı için pencerelere değmez, ama bu dalda düzeltilen konsol yeni tavanla yeniden denetlenmeli.
- Atlaslar ışığı pencere açıklıklarından pişirir (`build.py:212`, `ibake.py`). Pencere, kapı ve cam değişince dört iç atlas, `interior_lite` ve pilot atlası birlikte yeniden pişirilir. Pilot gözü (y 2,72, z 1,87) ile tavan ve direkler arasındaki görüş denetlenmeli.
- Kapı 1,74 m kayar (`model.js:422`); yeni kapı genişliği buna uyar.
- Rotor sabitleri iki yerdedir: `rotor.py:8-16` ve `model.js:27-30`.
- Bu worktree'de `.venv` ve `assets/aircraft/uh60` yok; yapımdan önce hazırlanmalı.

**Korunacak düğüm adları:** `uh60`, `eye_pilot`, `eye_copilot`, `contact_main_L/R`, `contact_tail`, `screen_*`, `rotor_main`, `rotor_tail`, `rotor_main_blur`, `rotor_tail_blur`, `swashplate`, `ctl_stabilator`, `interior`, `interior_lite`, `pilot`, `blade_1..4`, `tail_blade_1..4`, `wheel_main_L/R`, `wheel_tail`, `door_cabin_L/R`, `door_pilot`, `door_copilot`, `engine_1/2`, `nozzle_1/2`, `light_*`, `lens_*`; malzeme adı `hull` (ışıma haritasıyla) ve `int_*`. `spec.js` temas noktaları ve sınırları değişmez.

## 7. Karar bekleyenler

**Temel GLB'deki işaretler.** Bu bilgisayardaki yerel marka dosyası uh60 için gerçek "UNITED STATES ARMY" yazısını ve gerçek bir seri numarasını taşır; oyundaki dosyada ikisi de görünür. Depodaki varsayılan kurgusaldır (26-01026, yazı yok). "Şimdiki boya varsayılan kalsın" ile "gerçek işaret temel GLB'ye girmesin" kuralları burada çelişir. Önerim: temel GLB `GOKYUZU_BRAND=off` ile yapılsın, renk düzeni aynı kalsın.

**Türk boyası (ayrı paket, `uh60_livery_*.glb`, varsayılan değil).** Fotoğraflarda görülenler:

| Seçenek | Foto | Görünüm |
|---|---|---|
| Kara Kuvvetleri S-70A (12307) | `tr_01`, `tr_02` | Kum, koyu yeşil ve siyah üç renk kamuflaj; "TÜRK KARA KUVVETLERİ"; dümende bayrak ve numara. Renk değerleri ölçülmedi, yapımda fotoğraftan alınmalı |
| Jandarma S-70i (J-3904) | `tr_05-07` | Beyaz üst, mavi alt, kırmızı şeritler, "JANDARMA". HIRSS yok, düz egzoz: tam doğruluk ek geometri ister |
| Jandarma koyu yeşil (J-2032, J-1916) | `tr_10-13` | Tek renk koyu yeşil-gri, kuyrukta kırmızı-beyaz yuvarlak; J-2032'de kapıda büyük bayrak |
| Emniyet (EM-707) | `tr_14` | Koyu zeytin, "POLİS", dümende bayrak |

Önerim Kara Kuvvetleri kamuflajıdır: HIRSS'li gövdeye uyar ve uzaktan en çok o ayırt edilir. Yayımlanması için sahibin kararı, `ASSETS-LICENSE.md` bölümü ve `tools/assets/lib/public-liveries.mjs` izni gerekir.

UH-60M'den farklar: Kara makinesinin fuar panosu motoru T700-GE-701C olarak verir. J-2032'nin burnunda ek algılayıcılar vardır. T-70'in ve Hava Kuvvetleri makinelerinin dış farkları için yeterli fotoğraf bulunamadı; bu konuda bir şey söylenemez.

## 8. Eksikler

- Kokpit tavanını tam üstten, karnı yakından ve tel keseceğini yandan gösteren iyi fotoğraf yok. Karın için yalnız `tr_03` (uzak) var.
- Türk Hava Kuvvetleri ve T-70 Kara fotoğrafı bulunamadı; Commons'taki T-70 dosyalarını (Jandarma J-5002, Orman OR-1019) sunucu iki denemede de vermedi (HTTP 429). Commons'ta UH-60M genel kategorisi aranınca sonuç dönmedi.
- DVIDS ayrıca taranmadı; web araması bu oturumda çalışmadı. ABD fotoğrafları Commons'taki kamu malı kopyalardır.
- `yakin/c_*.jpg` yüksek kalitede ve rotor zamanı bozuk bir araçla çekildi; gövde ve parça için geçerli, rotor görüntüsü için geçersizdir. Rotor için yalnız `uh60_rotor_60` ve `uh60_rotor_30` kullanılmalı.
- Telefonda gövde haritası 1024², yani teksel 15 mm'dir. Kapı ve kaporta çizgileri soluk kalır, perçin görünmez; bugün de öyledir. Telefonda kazanç renkten, siluetten ve diskten gelir.
- Oyun çekimleri birleşik ana sürümdendir; bu daldaki üç düzeltme (tavan konsolu, egzoz dış yüzü, pilotlar) onlarda yoktur.

## 9. Yapılan (2026-12-22)

**Üretim.** `sh blender/aircraft/uh60/make_all.sh` gövdeyi, kokpiti, uzak modeli, boya paketini, menü resimlerini ve KTX2 ile telefon kopyalarını üretir. Gövde köşesi ya da UV değişmediyse `--quick` gövde pişirmesini yeniden kullanır.

| Betik | İş |
|---|---|
| `hull.py`, `openings.py` | gövde kesitleri, cam ve kapı açıklıkları |
| `fairings.py`, `details.py` | motor girişi, HIRSS, ESSS kaportası, dişli kaportaları, antenler, tel kesici, basamaklar |
| `rotor.py` | rotor başı, yalpa plakası, pala kökleri, kuyruk rotoru |
| `parts.py` | küçük parçaların ortak atlası (`parts` malzemesi) |
| `interior.py`, `trim.py`, `cabin.py`, `aircrew.py`, `crew.py` | kokpit, pencere ve direk kaplamaları, kabin, iki pilot, koltuk ve kumandalar |
| `finish.py`, `cktex.py`, `plates.py`, `cptex.py` | kokpitin malzemesi: ortak boya ve kumaş dokuları, köşe renginde ışık ve aşınma, yazı levhaları |
| `ibake.py` | dıştan görünen sade iç mekânın ve pilotların küçük atlası |
| `texgen.py`, `liveries/kkk.py` | 4K gövde boyası, Kara Kuvvetleri boyası |
| `render.py` | menü resmi (`thumb`) ve Cycles görüntüleri |

**Hareketliler** (`src/aircraft/uh60/model.js`, sınama `tests/uh60-rig.test.mjs`):

- Dikmeler yükle çöker, kuyruk tekeri dümenlenir, tekerler yerdeki hızla döner.
- Mürettebat kapıları yalnız yerde açılır; kabin kapıları kayar.
- Işıldak hızlı uçuşta iniş ışığı gibi öne, askıda ve yavaş uçuşta aşağıya bakar. Rotor akımının kaldırdığı toz ve su serpintisi `wash.js` içindedir.
- Levye, kolektif ve pedallar iki pilotun el ve ayaklarıyla oynar.
- Hızlı dönüşte yalnız pala yüzeyi bulanık diske döner; kökler (`parts` örgüsü) göbekle dönmeye devam eder. Bu yüzden palaya bağlı olup kaybolması gereken her parça `blade` malzemesinde olmalıdır.

**Malzemeler.** Dış model `hull` (4096) ve `parts` atlasını kullanır; uzak model aynı adları ve aynı UV'yi taşır, böylece boya paketi ikisine de uyar. `extras.phone` taşıyan malzemeler telefonda normal ve pürüzlülük haritası yerine düz değer kullanır (`build.py`, `phone_factors`).

**Kokpit (`uh60_cockpit.glb`).** Pişmiş atlas yoktur; `finish.py` her parçaya düz malzeme verir:

- `ck_coat` (boya, plastik, lastik, metal), `ck_weave` (döşeme, kemer), `ck_labels` (yazılı levhalar, 4096×2048) ve `crew` (tulum, eldiven). Bir yüzeyin rengi köşe rengindedir: ton × kenarda açılan boya × pişmiş gök ışığı. Pürüzlülük, metal ve gölgelenme 64×4 piksellik paletten ikinci UV ile okunur; yeni malzeme eklemek `PALETTE` içinde bir satırdır.
- Küçük ve çok sayıdaki parçalar (`SMALL`, `interior.SOFT`) dikişsiz UV ve yumuşak normal alır: köşe sayısı 201 binden 162 bine indi, telefon dosyası ve kare süresi bununla sınırda kalır.
- Yalnız `int_cockpit` örgüsü gölge düşürür (`SOLID`: gövde, panel, siperlik, koltuk, taban). Vidayı, fitili ve kumaşı oraya koymak yalnız üçgen harcar.
- Tavan kaplaması motor kaportasının altından geçer (`trim.lining_z`): dış gövde orada z 1,98 m'ye kadar iner ve kaplama yükselirse açık renkli lekeler görünür.
- Gece levhalar arkadan aydınlanır, ortak kabin ışığını rig sürer (`model.js`, `illuminateCockpit`). Dış gövdenin iç yüzleri yalnız mürettebat bakışında koyulaşır (`COCKPIT_SHELL`).
- Yalnız kokpiti denemek: `blender -b -P build.py -- --cockpit gövde.blend --outdir <klasör>`. İlk koşu gövdeyi saklar, sonrakiler on saniye sürer.

**Kara Kuvvetleri boyası.** `uh60_livery_kkk.glb`; varsayılan değildir ve açık varlık paketinde yoktur. Desen ve renkler `tr_01` ve `tr_02` fotoğraflarından ölçüldü. Sağ yan, sırt ve karın için yeterli fotoğraf yoktur: oradaki desen tahmindir (`liveries/kkk.py` içinde işaretli).
