# Akrobasi jetleri: SoloTürk F-16C ve Türk Yıldızları NF-5A

Bu belge üç işi kapsar:

- F-16C için gösteri kaplaması (SoloTürk),
- yeni uçak tipi NF-5A 2000 (Türk Yıldızları),
- iki uçağın ortak kullandığı gösteri dumanı.

Belge modelleme yolunu, bu yolun gerekçesini, kaynakları ve lisans notlarını toplar. Kod ve betik yolları depo köküne görelidir.

## 1. Kararlar ve gerekçeleri

Görsel ve modelleme tarafında danışman Fable'dır. Yürütme Opus'tadır. Kararlar Fable'ın önerileriyle alındı:

| Karar | Gerekçe |
|---|---|
| NF-5 Blender + Python ile sıfırdan modellenir. İskelet F-22 betiklerinin modüler yapısından, gövde ve doku yaklaşımı F-16 betiklerinden alınır. | Bu yol belirlenimli ve tekrar üretilebilir. Diğer uçaklarla aynı kalıbı kullanır: düğüm adları, menteşe orijinleri, LOD ve KTX2. Hazır model aramasında eşiği geçen bir model çıkmadı (§2). |
| Dokular numpy/PIL ile prosedürel üretilir. Üretken görsel modeli (ör. Codex görsel üretimi) kullanılmaz. | Desen, UV adalarını aşarak dünya koordinatına göre çizilir (`textures.Surf`: S, Y, Z). Çıktı belirlenimlidir ve ücret yoktur. Üretilen bir görsel UV ve dünya hizasını tutturamaz. |
| SoloTürk kaplaması aynı atlası kullanır ve yalnız base color değişir. | Normal, ORM ve AO paylaşılır. Paket küçük bir GLB'dir (v6 masaüstünde yaklaşık 1,27 MB, telefonda 0,64 MB). Çalışma anında yalnız `material.map` değişir: aynı ağlar, aynı çizim çağrıları. |
| Duman tek bir `InstancedMesh` ile çizilir. Her örnek bir şerit segmentidir ve segmentler halka tampondadır. | Tüm emitter'lar için tek çizim çağrısı. Bütçe sabittir: telefonda emitter başına 96, masaüstünde 256 segment. Her karede yalnız değişen aralık yüklenir. |
| Görsel inceleme önce/sonra görüntüleriyle yapılır. Geometri ortografik görünüşler ve üç-görünüş bindirmesiyle, kabul ise oyun içi çekimlerle değerlendirilir. | Fable her modelleme ve görsel adımda iki görüntüyü yan yana inceler. Fable'ın hafızadan verdiği gerçeklik iddiaları uygulanmadan önce lisanslı fotoğraflarla doğrulanır (§3.3). |

## 2. Hazır model araması

Kural (kullanıcı, 2026-12-08): önce hazır model aranır. Lisans eşiği:

- CC0 ve CC BY doğrudan kullanılır.
- CC BY-SA ayrı bölümde, aynı lisansla kullanılır.
- CC BY-NC kullanılabilir ama işaretlenir.
- Editorial, ND, lisansı belirsiz modeller ve oyunlardan sökülmüş modeller alınmaz.

Eleme sırası: lisans ve köken → tip doğruluğu (F-5A/NF-5A mı, F-5E mi) → geometri → hareketli yüzeyler → UV → kokpit.

| Aday | Lisans | Sonuç |
|---|---|---|
| Sketchfab dimal965 F-5 | CC BY | 7,7k üçgen, düşük poligon, ayrık yüzey yok. Elendi. |
| Sketchfab rave.Ar4ik F-5 | CC BY | 5,7k üçgen, kaba. Elendi. |
| Sketchfab manilov.ap | CC BY | F-5E (uzun burun, LERX, farklı kanat). Elendi. |
| Sketchfab mgg8 F-5E | CC0 | F-5E ve "AI assistance" ile üretilmiş. Tip yanlış. Elendi. |
| Sketchfab KOG_THORNS F-5M | CC BY | F-5E türevi. Elendi. |
| Sketchfab KojfDiscord (War Thunder / DCS) | — | Oyundan sökülmüş. Kural gereği elendi. |
| Sketchfab KinmenNationalPark F-5A/B | — | İndirilemez. |
| BlendSwap NF-5a | CC BY-NC | Dokusuz, ilk iş kalitesinde. Elendi. |
| Printables AaronTMG F5A | CC BY | 3D baskı STL'si: kapalı katı, UV yok. Elendi. |

F-16 için hazır model alınmadı. Projede zaten tam bir F-16C modeli var; kaplama onun atlasına çizildi. Sonuç olarak oyunda üçüncü taraf model kullanılmadı ve oyun içi atıf satırına model atfı eklenmedi.

## 3. SoloTürk kaplaması (F-16C)

### 3.1 Yapı

- **Boyama modülü** depoda: `blender/aircraft/f16/liveries/soloturk.py`. Kullanıcı kararıyla (2026-12-09, "Gerçek boyaları koy") SoloTürk ve Türk Yıldızları boyaları oyunla ve herkese açık varlık paketiyle yayımlanır, CC BY-NC dışında kalır (ASSETS-LICENSE.md, "Display-team liveries").
  - `blender/common/brand.py` `display_livery()` önce depodaki modülü, yoksa yerel brand dosyasını (`~/.config/gokyuzu/brand/liveries/<uçak>/<ad>.py`) kullanır. Depodaki boyalar `GOKYUZU_BRAND=off` iken de derlenir ve brand açık/kapalı birebir aynı dokuyu verir (kaplama birlik işaretlerinden kuyruk başlığı ya da veri yazısı almaz). Diğer gerçek işaretler (THY, ABD birlik işaretleri) yerel opt-in olarak kalır.
  - Modül `paint()`, `markings()`, `roundel_tr` ve `META` sağlar. `META` şunları taşır: menü adı, renk çipi, malzeme ayarları, gizlenen malzemeler, duman noktaları.
- **Derleme:** `blender/aircraft/f16/textures.py --livery <ad>` (`make_all.sh` depodaki ve brand klasöründeki her kaplamayı derler: `python blender/common/brand.py liveries f16`) şunları üretir:
  - `assets/aircraft/f16/tex/skin_color_<ad>.jpg` ve LOD için 1024² kopyası,
  - `assets/aircraft/f16/liveries.json` (oyunun okuduğu indeks).

  Ardından `blender/common/livery_glb.py` paket GLB'sini yazar. `node tools/assets/textures.mjs` bunu KTX2'ye çevirir ve `.phone.glb` kopyasını üretir.
- **Oyun:**
  - `model.liveriesUrl` indeksi gösterir. Menü ve oyun indekste ne varsa onu sunar (`src/aircraft/livery.js`); indeks ya da paket yüklenemezse standart boya kalır (`src/app/main.js`, "livery unavailable" uyarısı).
  - Seçim menüde "Boya" çiplerinden yapılır ve hatırlanır. `?livery=<ad>` doğrudan bağlantısı da çalışır. GPU sonrası devam kaydı kaplamayı korur.
- **Kirlenme:** gösteri uçağı temiz tutulur; kirlenme katmanları standart boyanın %35'i oranında uygulanır.

### 3.2 İlk sürümün deseni

Desen aşağıdaki fotoğraflara göre çizildi:

- siyah zemin,
- ön gövdede geriye hafif yatık beyaz "zebra" çizgileri (kanat köküne doğru incelir),
- arka gövde ve ventral yüzgeçlerde siyah kaplan çizgili mat altın (kenar boyalı ve keskin),
- dış kanatlarda ve stabilatörlerde altın yaylar ve çizgiler,
- karında altın diyagonaller,
- kuyrukta kancalı gagalı altın kartal başı, kırmızı uç ve ay-yıldız,
- gri radom.

Takım amblemi ve logosu kopyalanmadı. Kartal birkaç eğriden çizilmiş sade bir siluettir. Yazılar sistem fontuyla düz yazıdır.

### 3.3 Fable incelemesi

Fable şartlı onay verdi. İşaretlediği maddeler fotoğraflarla karşılaştırıldı:

| Bulgu | Fotoğrafla karşılaştırma | Uygulama |
|---|---|---|
| Kuyruk kartalı insan yüzü gibi okunuyor | Doğru. Fotoğraftaki kartal kancalı gagalı bir profildir. | Yanak çizgisi ve kaş kaldırıldı. Kanca gaga ve göz çizgisi eklendi. |
| Ön gövde çizgileri gümüş olmalı ve 30–45° yatık olmalı | Çürütüldü. 91-0011 (2013) ve 88-0021 fotoğraflarında çizgiler beyaz ve neredeyse dikey. | Değiştirilmedi. |
| Altın daha doygun olmalı | Çürütüldü. Fotoğraflarda mat, haki-altın bir ton var. | Değiştirilmedi. |
| Siyah-altın geçişi is lekesi gibi | Doğru. Geçiş boyalı ve keskin bir kenar. | Keskin kenar yapıldı. |
| Duman 3–4 kat kalın, kameraya yakın şeritler ekranı kaplıyor | Doğru. | Yarı genişlik 0,7 → 0,2 m, büyüme 1,1 → 0,85. Yakın solma 8–24 m (telefonda 9–27 m). |
| Duman kanat ucunun 30–40 cm dışından başlıyor | Doğru. Konum tahminiydi. | Duman artık kanat ucu podunun kuyruğundan çıkıyor (model koordinatında ±4,815 / −0,02 / 2,39 m). AIM-9 gövdeli duman podları görünür bırakıldı; yalnız canlı mühimmat bantları gizlendi. |
| Duman pürüzsüz bir tüp gibi | Doğru. | Doğum zamanına bağlı iki dalgayla kenar ve yoğunluk kırıldı; doku okunmuyor. Gölge tarafındaki ortam ışığı 1,6 → 1,2. |

### 3.4 Referans fotoğraflar

Yalnız referans olarak kullanıldılar; dağıtılmıyorlar.

- "SoloTürk F-16C 0021.jpg", Wikimedia Commons, CC0. https://commons.wikimedia.org/wiki/File:SoloT%C3%BCrk_F-16C_0021.jpg
- "General Dynamics F-16C 91-0011 Solo Turk (9251212946).jpg", Wikimedia Commons, CC BY-SA 2.0. https://commons.wikimedia.org/wiki/File:General_Dynamics_F-16C_91-0011_Solo_Turk_(9251212946).jpg
- "Solo Turk F16 Sideview.JPG" ve "Solo Turk F16 Underside.JPG", Wikimedia Commons, CC0.
- "SoloTurk F-16C Fighting Falcon at NATO Days 2026 in Ostrava" serisi, Jakub Hałun, CC BY 4.0.

### 3.5 Fotoğraf kıyası ve düzeltmeler (Aralık 2026)

Kullanıcı geri bildirimi üzerine kaplama gerçek fotoğraflarla açı açı yan yana kondu (sağ yan, sol yan, alt, alt 3/4, ön 3/4, oyun içi). Bulunan sapmalar ve uygulama:

| Sapma | Fotoğraf | Uygulama |
|---|---|---|
| Kartal başı öne bakıyordu | 2013–2026 fotoğraflarının hepsinde baş her iki yanda geriye, dümene bakar; gaga kuyruğun üst-arka yarısında, boyun hücum kenarı boyunca köke iner | Silüet baştan çizildi ve büyütüldü (dikey kuyruğun ~%60'ı) |
| Zebra kalın ve seyrekti (periyot 0,50 m) | Radomun hemen arkasından kanat köküne ~20 şerit, periyot ~0,32 m, üstleri geriye yatık | Periyot 0,32 m, eğim 0,55, S 2,2–9,0 |
| Gövde yazısı yalnız İngilizceydi | Sağ yanda "TÜRK HAVA KUVVETLERİ" (2023), sol yanda "TURKISH AIR FORCE" (2026) | İki yan ayrı yazıldı, siyah zeminde beyaz, harf boyu 0,11 → 0,17 m |
| Burunda yuvarlak işaret vardı | Fotoğraflarda yok | Kaldırıldı |
| Karın önü altın çizgiliydi | Alttan fotoğraflarda karın siyah; altın çizgiler kanatlarda ve arka gövdede | Altın çizgiler S 9,6'dan geriye |
| Kuyruk seri numarası küçüktü | Bayrağın altında iri beyaz rakamlar | 0,11 → 0,20 m |
| Altın tüm arka gövdeyi kaplıyordu | Altın yalnız yazının arkasındaki arka üst gövdede; altı siyah, ince altın çizgili, ventral yüzgeçler siyah | Altın blok S 12,75'ten geriye, stabilatör hizasının üstünde |

Fable üç turda inceledi; ikinci turda yan yazının okunmaması ve arka gövde altınının fazla geniş olması zorunlu düzeltme olarak işaretlendi, üçüncü turda onay. Kalan isteğe bağlı farklar: zebra fotoğrafta yelpaze gibi açılır ve gümüş-gri tondadır, stabilatör altını daha doygundur, kanat ucu füze gövdesi beyaz (fotoğrafta koyu gri).

Bilinçli farklar: 2022'den beri kullanılan gri gövdeli ikinci SoloTürk düzeni yapılmadı (siyah-altın düzen 2023 ve 2026'da hâlâ uçuyor); seri 91-0011 kaldı.

Ek referanslar (yalnız bakıldı): "Solotürk kalkış için pistte.jpg" (CC BY-SA 4.0), "F-16C Turkish Solo (36153509541).jpg" (CC BY 2.0), "General Dynamics F-16C 91-0011 Solo Turk (9251201276).jpg" (CC BY-SA 2.0), "Solo Türk 1.jpg" (Attribution), "Solo Turk F16 Underside.JPG" (CC0).

### 3.6 SoloTürk v6 desen haritası

91-0011’in siyah-altın gösteri düzeninde, karına alttan bakınca buruna doğru açılan **tek bir altın hilal** ve hava alığının gerisinde **beş köşeli bir yıldız** görülür. Hilalin iki kolu kanatlarda, kalın yayı lülenin önündedir. İki işareti de siyah zemini açıkta bırakan eğik şeritler keser. Sağ yazının okunması için 2023’teki 88-0021 fotoğrafından da yararlanıldı. Seri, kuyruk kartalı ve genel desen için 91-0011 esas alındı.

**Fotoğrafı modele oturtma.** Sıfır noktası pitot ucudur. S arkaya, Y pilotun sağına, Z yukarı artar. Ölçüler metredir. 900 piksel genişliğe indirgenmiş A karesinde pitot (241, 300), lüle çıkış merkezi (643, 325), kuyruk ucu (669, 322) olarak işaretlendi. Modelde karşılıkları (S, Y, Z) = (0, 0, 1,60), (14,57, 0, 1,885) ve (15,06, 0, 5,12). Kamera dönüklüğü, konum ve tekdüze ölçek bu noktalara ve görülen kanat/pod uçlarına en küçük karelerle oturtuldu. A’da ölçek 28,10 px/m ve gövde ekseninin görüntü yatayıyla açısı yaklaşık 3,6° çıktı. Eğik karelerde aynı yöntem Z yüksekliğini de hesaba kattı. B’de pitot kadraj dışında kaldığı için lüle, kuyruk, kanat ve stabilatör uçları kullanıldı. A ile B arasındaki perspektif ve gövde biçimi farkı yüzünden merkez ve yarıçapların okunma duyarlılığı yaklaşık 0,1–0,2 m’dir.

Kırpma öncesi eşlemeyi tekrarlamak için aşağıdaki satırlarda nokta çarpımı kullanılır. Fotoğraf 900 piksel genişliğe ölçeklenir. `P = (S, Y, Z)` için `x = başlangıç_x + X·P` ve `y = başlangıç_y + Ysatır·P`. Piksel y ekseni aşağı yönlüdür.

| Kayıt | Başlangıç (px) | X katsayıları (px/m) | Ysatır katsayıları (px/m) |
|---|---|---|---|
| A · alt | (238,8 / 302,4) | (27,99 / −1,67 / 1,76) | (1,75 / 28,01 / −1,29) |
| B · alt yakın | (947,1 / 167,3) | (−50,49 / 1,21 / −22,98) | (4,10 / −54,05 / −11,84) |
| D · üst | (840,8 / 290,0) | (−47,10 / 3,69 / −5,07) | (5,59 / 42,16 / −21,19) |
| I · kuyruk | (−927,9 / 547,0) | (112,34 / −53,52 / 4,41) | (8,90 / 8,49 / −123,90) |

| Bölge | Atlas üzerindeki yerleşim | Fotoğraftaki dayanak |
|---|---|---|
| Altın hilal | Dış çember merkezi (S 10,10, Y 0), yarıçap 2,96. İç kesik merkez (9,20, 0), yarıçap 2,36. Merkez hattında altın S 11,56–13,06. Aynı iki çember karın, alt kanatlar, flaperonlar ve stabilatörlerin iç köşelerinde kesilir. Kolların arasında orta gövde siyahtır. | A, B, C, H, M. İki kanatta da dış kenar yaklaşık Y ±2,9’a çıkar. |
| Hilali kesen şeritler | S boyunca adım 0,268, altın genişlik yaklaşık 0,14. Kanat düzleminde dS/dY ≈ −0,59, yani enine eksene göre yaklaşık 31°. İki kolun çizgileri aynı yöne gider. Her kol, uçlardaki kısa parçalar dahil yaklaşık 13 altın şerit gösterir. Karın merkezinde ve stabilatör köklerinde faz (S + 0,59 Y) / 0,268’dir. Tur 3’te lüle önündeki gövde yanları için Fairford B açısına uyan S + 0,30 Y ± 0,54 Z düzlemleri kullanılır. Geçiş merkez hattından 0,50 m uzakta başlar. Dışta 1,00 m’ye gelindiğinde faz bir tam şerit ilerlemiş ve kökteki desenle yeniden hizalanmıştır. | A’da Y ≈ 2,65 boyunca ardışık tepeler arasında yaklaşık 0,25–0,30 m. B ve C, şeritlerin kanat arka kenarındaki bitişini gösterir. |
| Altın yıldız | Merkez (6,40, 0), dış yarıçap 1,10. Bir uç arkaya, S 7,50’ye bakar. Yıldızdaki adım 0,211, altın genişlik yaklaşık 0,12, enine eksene göre eğim yaklaşık 36°. Yıldızın beş kolu ayrı bir dünya düzlemi desenidir. | A, B, H. Fotoğrafta merkez hattında yaklaşık 6–7 kısa altın parça seçilir. |
| Gümüş ön gövde | Gri radom S 2,205’te biter. Gümüş-siyah yelpaze yanlarda yaklaşık 17, üst merkez hattı boyunca 22 görünür şerit üretir. Model adımı 0,346. Gümüş genişliği önde 0,22’den geride 0,16’ya iner ve uçta sıfırlanır. Üstte dS/dY yaklaşık −0,40 ile −0,65 arasıdır. Üstteki gümüş yıldızın köklerdeki bitişi S 7,78, sırttaki sivri ucu S 9,64’tür. Altta gümüş çizgiler burun çevresini dolaşır, S 5–6 civarında koyulaşır ve altın yıldıza yer açar. | D, E, F, G. A ve B’de alt ve üst şeritlerin farklı bitişleri görülür. D ve L, siyah üst kanatları ve gümüş desenin kanat köküne taşan uçlarını gösterir. |
| Üst arka gövde ve kuyruk düzlemleri | Altın alan stabilatör kökünde S 10,88’den, dikey kuyruk kökü hizasında S 12,13’ten başlar. Altın-kahve tonunda boyanan üst stabilatörlerde beşer siyah, incelen tüy izi bulunur. Alt stabilatörlerin dış kısmı siyahtır. Tur 2’de üst kanatlar gövdenin parlak siyah boyasını taşır. Gümüş yelpazenin uçları köklere kadar gelir. Üst sol kanattaki koyu kartal motifi düşük kontrastlıdır. | B, C, D, E, L. Renkler fotoğraf pozlarına göre seçilmiş sRGB yaklaşık değerleridir. |
| Dikey kuyruk | Her yüzde kartal arkaya bakar. Boyun yaklaşık S 12,1–13,6’da kuyruk kökünden sırt kaportasına iner. Tepe Z ≈ 4,24, göz S ≈ 13,25, Z ≈ 3,78. Kırmızı şerit Z 4,77–4,99, üst kapak kömür siyahıdır. Beyaz ay-yıldızın ay merkezi (S 14,28, Z 4,88), seri merkezleri (13,92, 4,57). | I, J, G. Seri iki yüzde 91-0011. Kartal, takım amblemine atıf yapan özgün, sade bir siluettir. |
| Yazılar ve rozetler | Sağ omuzda **TÜRK HAVA KUVVETLERİ**, solda **TURKISH AIR FORCE**. Her biri S 9,67–12,15 arasında, Tur 2’de 2,48 × 0,17 m. Her harf pikselinin mürekkebi altındaki boyanın parlaklığından seçilir. Altın ile siyah sınırını geçen bir harfin iki bölümünde de kontrast korunur. Yuvarlak milliyet rozetleri üst sağ ve alt sol kanatta, S 10,00 ve mutlak Y 3,65’te, çap 0,38. Sağ arka omuzda küçük bir bronz rozet var. | D, B, E, F, I. I’daki küçük el yazısı ve F’deki yıl dönümü işareti ventral yüzgeçlerin dış yüzündedir. Modelde sol yüzgeçte SOLOTÜRK, sağda 100 yazısı bu işaretlerin okunur, temsilî karşılığıdır. Fotoğraftan doğrulanmış büyük bir SOLOTÜRK kanat yazısı yoktur. |

**Tank, pilon ve kapılar.** A, B ve C’de iç kanat altları gösteri düzeninde boştur. Fotoğrafta görülen altın çizgiler kanat arka kenarında kesilir ve aynı hilalin gövdeye denk gelen parçası lüle önünde yeniden görünür. Nellis’te harici yükle uçan aynı seri numaralı uçağın K karesinde koyu renk tankın ve taşıyıcının görünen yüzünde hilal şeridi seçilmiyor. Oyundaki düzen kanat ucu duman podlarını taşır. Kapalı iniş takımı kapıları gövdeyle aynı atlası örnekler. Kanat ucu pod gövdesi grafit grisidir.

#### Fotoğraf künyeleri

Kıyaslarda fotoğraflar belirtilen kaynaklardan kırpılıp ölçeklendi. Özgün fotoğraflar geçici çalışma alanında, kıyaslar yerel `renders/` klasöründedir. Modelin renk dokusu prosedürel çizimdir.

| Kayıt | Görünüş | Fotoğrafçı | Lisans | Commons dosyası |
|---|---|---|---|---|
| A | Alt plan ve hilalin iki kolu, Çiğli 2011 | Melih Uçar | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) | [Solo Turk F16 Underside.JPG](<https://commons.wikimedia.org/wiki/File:Solo_Turk_F16_Underside.JPG>) |
| B | Kanat altı, yıldız ve arka karın yakın planı, Fairford 2014 | Bernardo Fernandez copado | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) | [The Royal International Air Tattoo 2014 d3s 1955 20175418600 o (49078082657).jpg](<https://commons.wikimedia.org/wiki/File:The_Royal_International_Air_Tattoo_2014_d3s_1955_20175418600_o_(49078082657).jpg>) |
| C | Arka-alt üç çeyrek, şeritlerin yönü ve alt kanat rozeti, Fairford 2014 | aceebee | [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/) | [91-0011 General Dynamics F-16CG Night Falcon Turkish Air Force (14663875452).jpg](<https://commons.wikimedia.org/wiki/File:91-0011_General_Dynamics_F-16CG_Night_Falcon_Turkish_Air_Force_(14663875452).jpg>) |
| D | Üst plan, kanat kökleri ve altın stabilatörler, Fairford 2014 | kevinmcgill | [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/) | [F-16 Fighting Falcon at the 2014 Royal International Air Tattoo (14665731713).jpg](<https://commons.wikimedia.org/wiki/File:F-16_Fighting_Falcon_at_the_2014_Royal_International_Air_Tattoo_(14665731713).jpg>) |
| E | Sol yan, İngilizce yazı ve zebra, Fairford 2014 | Tim Felce (Airwolfhound) | [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/) | [F16 - RIAT 2014 (14787616135).jpg](<https://commons.wikimedia.org/wiki/File:F16_-_RIAT_2014_(14787616135).jpg>) |
| F | Sağ yan, Türkçe yazı ve rozet, 88-0021, 2023 | Erişim | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | [Solotürk kalkış için pistte.jpg](<https://commons.wikimedia.org/wiki/File:Solot%C3%BCrk_kalk%C4%B1%C5%9F_i%C3%A7in_pistte.jpg>) |
| G | Ön üç çeyrek ve hava alığı, Fairford 2014 | Tim Felce (Airwolfhound) | [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/) | [F16C Fighting Falcon - RIAT 2014 (14523196520).jpg](<https://commons.wikimedia.org/wiki/File:F16C_Fighting_Falcon_-_RIAT_2014_(14523196520).jpg>) |
| H | Arka üç çeyrek, kuyruk ve karın, Waddington 2013 | Alan Wilson | [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/) | [General Dynamics F-16C 91-0011 Solo Turk (9251201276).jpg](<https://commons.wikimedia.org/wiki/File:General_Dynamics_F-16C_91-0011_Solo_Turk_(9251201276).jpg>) |
| I | Kuyruğun sol yüzü, bayrak, seri ve ventral yüzgeç, Fairford 2014 | Ronnie Macdonald | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) | [Tail - F-16C Fighting Falcon 02 (14521373647).jpg](<https://commons.wikimedia.org/wiki/File:Tail_-_F-16C_Fighting_Falcon_02_(14521373647).jpg>) |
| J | Kuyruğun sağ yüzü ve kökteki boyanın devamı, Waddington 2013 | Alan Wilson | [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/) | [General Dynamics F-16C 91-0011 Solo Turk (9251212946).jpg](<https://commons.wikimedia.org/wiki/File:General_Dynamics_F-16C_91-0011_Solo_Turk_(9251212946).jpg>) |
| K | Harici tank ve pilonun görünür yüzü, Nellis 2016 | Alan Wilson | [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/) | [General Dynamics F-16C ’91-0011’ (29448330126).jpg](<https://commons.wikimedia.org/wiki/File:General_Dynamics_F-16C_%E2%80%9991-0011%E2%80%99_(29448330126).jpg>) |
| L | Üst desenin sonraki yıllardaki görünümü, Ostrava 2026 | Jakub Hałun | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | [SoloTurk F-16C Fighting Falcon at NATO Days 2026 in Ostrava, 20260919 1237 0988.jpg](<https://commons.wikimedia.org/wiki/File:SoloTurk_F-16C_Fighting_Falcon_at_NATO_Days_2026_in_Ostrava%2C_20260919_1237_0988.jpg>) |
| M | Altın desenin arka-alt görünümü, 2018 | Dave_S. | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) | [Turkish Air Force F-16C Fighting Falcon Solo Turk (42750256434).jpg](<https://commons.wikimedia.org/wiki/File:Turkish_Air_Force_F-16C_Fighting_Falcon_Solo_Turk_(42750256434).jpg>) |

### 3.7 Türk Yıldızları NF-5A desen haritası

Modelin iki yanı 2016 Leeuwarden düzenine göre çizildi. **Sol yüzde İngilizce yazı ve izli kuyruk hilali, sağ yüzde Türkçe yazı ve sade hilal var.** Sağ yüzdeki bu fark hem tek kişilik 71-3048/3049’da hem iki kişilik 71-4026’da görülüyor. Model tek kişilik 71-3046’nın **7** pozisyonunu ve tankındaki **46** numarasını taşıyor. 2025 Konya görüntüsü üst kanat desenini okumak için kullanıldı.

#### Fotoğraftan metreye

Koordinatlar metre cinsindendir. `s` pitottan geriye, `y` sağ kanada, `z` yerden yukarı artar. Kanat kiriş oranı, aynı açıklıktaki hücum kenarında 0 ve firar kenarında 1’dir. Sadece boya ölçüldü.

| Referans | Hizalama ve ölçüm |
|---|---|
| Sol yan A ve sağ yan P | Fotoğrafı 1000 piksel genişliğe indirip pitot, lüle merkezi ve kuyruk tepesinin iki köşesine iki boyutlu benzerlik dönüşümü oturttuk. A’da bu sıra (28,307), (899,397), (790,223), (837,228). P’de (935,322), (61,364), (175,200), (129,203). Ölçekler 60,73 ve 60,76 px/m, dört noktadaki RMS artıklar 0,042 ve 0,049 m. Yandan taşan tankın işaretleri kendi ön ve arka uçlarına göre yerleştirildi. |
| Alt C ve D | Dünya koordinatındaki pitot, lüle, tank uçları ve görünen stabilatör ucuyla ölçekli ortografik kamera oturtuldu. Ön ve arka doğrultuda pitot–lüle çiftine ikinci bir düzlemsel benzerlik hizası yapıldı. Fotoğraf, Draco ağının alttan görünen yüzeyine geri örneklendi. Tüm uçaktaki ilk uyumun RMS artığı 0,40 ve 0,36 m. Bu yüzden kanat armasını ayrıca yerel köşe noktalarıyla ölçtük. |
| Sol kanat altı C ve D | Kök ve uçtaki hücum/firar köşeleriyle kanat düzleminde yerel afin eşleme yapıldı. Dört köşedeki RMS artık, 900 px genişliğindeki çalışma kırpımlarında 1,5 ve 6,8 px. Yıldız merkezi iki görüntüden de yaklaşık (8,73; −2,60) m okunuyor. |
| Üst E ve H | E’de çizginin yönü iki kanatta izlendi. H’de en alttaki uçağın sol kanadında kök ve tank yanından geçen yerel kirişlerin yüzdeleri okundu. Bütün uçağın eğik izdüşümü H’de yaklaşık 0,60 m artık veriyor. Üst şeridin sınırları için yerel kiriş kullanıldı. |

#### Alt gövde ve sol kanat

Kırmızı koniden sonra geniş bir **beyaz yaka**, ardından **dokuz ayrı beyaz yay** var. Yayların tepesi orta hatta buruna, iki kolu arkaya bakar. Arka sıralar giriş altından kanat köküne devam eder. Fotoğraf C’de orta hattan 0,22 m uzakta okunan beyaz aralıkların ilk ve sonuncusu 2,90–3,28 ve 8,94–9,10 m. D’de son aralık daha geride, yaklaşık 9,25–9,40 m görünür. Aşağıdaki değerler boyaya uygulanan yerleşimdir.

| Bölge | Sıra | `s` aralığı, orta hattan 0,22 m uzakta |
|---|---:|---|
| Burun | Yaka | Kırmızı kapağın bitişinden 2,55’e kadar |
| Ön gövde | 1–3 | 2,87–3,28 · 3,56–4,04 · 4,33–4,72 |
| Girişe yaklaşım | 4–6 | 5,07–5,48 · 5,86–6,17 · 6,56–6,86 |
| Giriş altı ve kanat kökü | 7–9 | 7,32–7,57 · 8,12–8,36 · 8,96–9,13 |

Merkez aralığı 0,70–0,81 m, beyaz genişliği önde 0,39–0,48 m ve son sırada 0,17 m. Merkezdeki yuvarlak yay omuza doğru eğilir. Modelde orta hattan 0,35 m uzaktaki teğetin enine eksenle açısı istasyona göre yaklaşık 26–57° olur. Uçlar son 0,13 m açıklıkta incelir. Arka kollar modelde yaklaşık 10 m istasyonuna ulaşır. Gövde, kapılar ve kanat kökü aynı dünya koordinatındaki eğriyi örnekler.

**Sol kanat altında tek bir beyaz işaret** bulunur. Hilalin üç ön izi kanat ucuna doğru yaklaşık |y| 2,43–2,52 m’ye uzanır. Arka boynuzu (8,84; −2,34), beş köşeli yıldızın merkezi (8,73; −2,60), dış yarıçapı 0,19 m. Ağız kanat ucuna, yıldız hafif arkaya bakar. Orak s 8,25 m’de 0,12 m genişliğindedir. Ön boynuzdan çıkan üç iz kiriş boyunca ayrı okunur. Sağ kanat ve her iki stabilatörün altı düz kırmızıdır.

#### Üst yüz, yan yüzler ve küçük işaretler

| İşaret | Modeldeki yer ve görünüş | Kaynak |
|---|---|---|
| Kanat üstü ok | İki kanatta birer ince kök ucu. Açıklık 1,52 / 2,06 / 2,60 / 3,06 / 3,52 m’de kırmızının kiriş merkezi sırasıyla %22 / 32 / 47 / 53 / 55, genişliği %1 / 4 / 14 / 21 / 27. Uca doğru beyaz kenarlı kırmızı kılıç genişler, geride açık gri alan kalır. | E, H |
| Stabilatör üstü | Kökten uca kırmızı merkezin kiriş oranı %16 → %57, genişliği sıfırdan %24’e çıkar. Açık gri arka saha ile kırmızı arasında beyaz boşluk var. | E, H |
| Burun ve gövde şeridi | Koni üstte/altta s ≈ 1,61, yan ortasında en çok 1,70. Yan şerit s ≈ 2,62’de sivrilir, girişte yaklaşık z 1,15–1,69’a genişler. Üst ince çizgi s ≈ 4,2’den itibaren görünür. Giriş üstündeki arka şerit kuyruğa bağlanır. | A, B, F, P |
| Kuyruk | Sol yüzde yaklaşık 0,94 m dış çaplı hilalden çıkan üç ince iz ve temsilî uçaklar, açıklıkta yıldız. Sağ yüzde sade 0,82 m çaplı hilal ve arkadaki yıldız, grubun merkezi yaklaşık (12,60; 2,68). Üst kenardaki koyu kırmızı şapka z ≈ 3,90–3,95’te başlar. Kök kırmızı. | A, B, N, P |
| Takım ve kuvvet yazıları | Kırmızı şeritte beyaz eğik kalın başlık, merkez (5,15; 1,49), toplam genişlik solda 0,86, sağda 0,90 m. Sol “TURKISH STARS”, sağ “TÜRK YILDIZLARI”. Arka beyaz gövdede koyu dar karakterler, solda merkez (10,89; 1,50) ve genişlik 1,56 m, sağda merkez (10,81; 1,50) ve genişlik 1,72 m. İki yazı aynı antrasit mürekkeple ve aynı çizgi kalınlığıyla basılır. İkisinin de arka ucu erişim panelinin 3 cm önündedir. Sol “TURKISH AIR FORCE”, sağ “TÜRK HAVA KUVVETLERİ”. Arial Bold Italic ve DIN Alternate Bold kullanıldı. | A, B, N, P |
| Rozet, sayı ve tank | Giriş gerisindeki 0,22 m kalkan (6,24; 1,47), kuvvet yazısı gerisindeki 0,20 m rozet (12,20; 1,48). Sırttaki açık gri 7 yaklaşık 0,56 × 0,38 m, merkez (6,66; 2,30). Kırmızı tankta ince ayrı bir uç bandı görünmüyor. Dış yüzde s 7,50’de sekiz küçük yıldız (1+2+3+2), s 8,98’de “46” ve ay-yıldız. İşaret sayının arkasında kalır. Sağdan bakıldığında hilal 46’ya açılır, yıldız ikisinin arasındadır. | A, B, F, N, P |

Hilal, izler ve rozetler geometrik, temsilî çizimlerdir. Pilot adı ve imza kullanılmadı. Perspektif, parlama, tankın ana gövdeden uzaklığı ve farklı uçakların pozisyon numaraları ölçüm belirsizliğinin başlıca nedenleridir.

Tur 2 oyun kıyasında sağ tankın işareti, iki yazı ölçeği, üst yüzeylerin tonu ve sol kanat orağı karşılaştırılıyor.

**Kıyas görselleri yerel üretim çıktılarıdır (Git dışında).** Aşağıdaki yollar depo köküne göredir.

| Görünüş | Yerel dosya |
|---|---|
| Alt yüzün ölçülü fotoğraf ve model kıyası | `renders/aircraft/after/turkishstars_alt_kiyas.jpg` |
| Çok açılı fotoğraf kıyası | `renders/aircraft/after/turkishstars_foto_kiyas.jpg` |
| Oyun içi önce/sonra | `renders/aircraft/after/turkishstars_once_sonra.jpg` |
| Tur 2 düzeltmelerinin önce ve sonrası | `renders/aircraft/after/turkishstars_tur2_kiyas.jpg` |
| Oyun motorunda sol yan | `renders/aircraft/nf5/turkishstars/oyun_left.png` |

#### Fotoğraf künyeleri

| Kod | Okunan yüzey | Fotoğrafçı | Lisans | Commons dosyası |
|---|---|---|---|---|
| A | 71-3046, sol yan. İngilizce yazılar, izli kuyruk, 7 ve tank 46. | Gerard van der Schaaf | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) | [Turkish Stars, Canadair NF-5A, 71-3046 - 2016 KLu Open Dagen](<https://commons.wikimedia.org/wiki/File:Turkish_Stars,_Canadair_NF-5A,_71-3046_-_2016_KLu_Open_Dagen.jpg>) |
| B | 71-4026, sağ arka üç çeyrek. Türkçe yazılar, sade kuyruk ve tank numarası sırası. | Gerard van der Schaaf | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) | [2016 KLu Open Dagen - 71-4026 (28417215355)](<https://commons.wikimedia.org/wiki/File:2016_KLu_Open_Dagen_-_71-4026_%2828417215355%29.jpg>) |
| C | Ön-alt üç çeyrek. Burun yakası, karın yaylarının sivrilen kolları ve sol kanat arması. | ErdenizS | [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/) | [Turkish Stars 23-04-2017 Antalya](<https://commons.wikimedia.org/wiki/File:Turkish_Stars_23-04-2017_Antalya.jpg>) |
| D | Arka-alt görünüş. Yay sayısı, arka bitiş, sol kanat yıldızı ve düz kırmızı sağ kanat. | Erdeniz Sanlav | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) | [Turkish Stars NF-5 (53713863074)](<https://commons.wikimedia.org/wiki/File:Turkish_Stars_NF-5_%2853713863074%29.jpg>) |
| E | Yatıştaki üç uçak. Kanat ve stabilatör üstündeki şeritlerin yönü. | Hnapel | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | [NF-5 fighter jets in close formation, 2016 RNAF airshow](<https://commons.wikimedia.org/wiki/File:NF-5_fighter_jets_in_close_formation,_2016_RNAF_airshow.jpg>) |
| F | Yerde ön üç çeyrek. Kırmızı giriş dudağı, burun kapağı ve kalkan. | CeeGee | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | [TurkishStars Teknofest2019 (12)](<https://commons.wikimedia.org/wiki/File:TurkishStars_Teknofest2019_%2812%29.jpg>) |
| H | Konya 2025, sol üst. Uca doğru genişleyen ok, gri alan, beyaz kenarlar ve stabilatör. | Jim van de Burgt | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) | [Turkish Stars in Konya, 2025](<https://commons.wikimedia.org/wiki/File:Turkish_Stars_in_Konya,_2025.jpg>) |
| J | Leeuwarden, alt görünüşte dört uçak. Merkezden yanlara yön ve takım genelinde tekrar. | Frans Berkelaar | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) | [Turkish Stars - NF-5 - Vliegbasis Leeuwarden (27568783281)](<https://commons.wikimedia.org/wiki/File:Turkish_Stars_-_NF-5_-_Vliegbasis_Leeuwarden_%2827568783281%29.jpg>) |
| N | 71-3048, sağ arka. Kuvvet adının ve rozetin sırası, sade sağ kuyruk. | Gerard van der Schaaf | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) | [2016 KLu Open Dagen - 71-3048 (28417216315)](<https://commons.wikimedia.org/wiki/File:2016_KLu_Open_Dagen_-_71-3048_%2828417216315%29.jpg>) |
| P | 71-3049, sağ yan. Türkçe satır, sade hilal/yıldız ve koyu kuyruk ucu. | Gerard van der Schaaf | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) | [2016 KLu Open Dagen - 71-3049 (28312169182)](<https://commons.wikimedia.org/wiki/File:2016_KLu_Open_Dagen_-_71-3049_%2828312169182%29.jpg>) |

## 4. Gösteri dumanı (`src/app/smoke.js`)

- **Çizim:** tek `InstancedMesh`, birim dörtgen. Instanced öznitelikler `aP0`, `aP1` (segment uçları), `aT` (doğum zamanları) ve `aCol` (renk + canlı bayrağı).
- **Vertex shader:** kameraya bakan şerit kurar.
  - Genişlik `uW0 + uGrow·√yaş`.
  - Batma ve rüzgârla sürüklenme.
  - Yaşla ve kameraya yakınlıkla solma.
- **Fragment shader:** güneş yönüne ileri saçılım ve ortam ışığı. Sahnenin sis ve hava perspektifi chunk'larını (`fog: true`) ve log depth'i kullanır.
- **WebGPU yolu:** node portu `src/world-sf/node/aircraft.js` içinde, anahtarı `smoke-trail`.
- **Halka tampon:** emitter başına segment. Yeni segment şu koşullardan biriyle açılır: `segLen` metre, `segTime` saniye ya da duraklama sonrası. Büyüyen baş segment her karede güncellenir. Işınlanmada (sıfırlama) harita boyunca şerit çizilmez.
- **Ön ayarlar:**

  | | segment/emitter | segLen | ömür |
  |---|---|---|---|
  | masaüstü | 256 | 9 m | 26 s |
  | telefon (`quality.deviceClass === 'phone'`) | 96 | 16 m | 14 s |

- **Kullanım:** dumanlı uçakta N (gamepad: L3, dokunmatik: DUMAN düğmesi) dumanı açar ve renkler arasında döner (NF-5: beyaz → kırmızı → kapalı). Bu uçakların ters itkisi olmadığı için tuş çakışması yok. Yerde ve kazadan sonra duman çıkmaz. Duman simülasyon saatiyle yaşlanır; duraklatınca durur.
- **Duman tanımı:** `model.smoke` (uçağın kendi dumanı) ya da kaplama indeksindeki `smoke`, `{ color | colors, points }` biçiminde. F-16 SoloTürk'te kanat ucu podlarından, NF-5A'da iki lüleden çıkar.
- **NF-5 incelemesinden sonra:** lülenin hemen arkasında kısa bir boşluk ve yumuşak belirme (keskin başlangıç kenarı yok); yarı genişlik `0,15 + 0,9·√yaş`, en çok 4 m, ±%12 dalga; kameraya yakın solma 10 m'den başlar (takip kamerası eksendeki izin içinde kalmasın); kırmızı lineer RGB'de tanımlı, ekranda yaklaşık sRGB (200, 30, 40), somon değil.
- **Telefon maliyeti:** §7'deki ölçüme bakın.

## 5. NF-5A 2000 (Türk Yıldızları)

### 5.1 Veriler ve kaynaklar

Ayrıntılı tablo, birim dönüşümleri ve çelişkiler: `docs/aircraft/nf5-veri.md`. Özet:

- **Geometri:** S 15,79 m², b 7,696 m (tip-tank dahil 7,87 m), AR 3,75, %25 veter oku 24°, MAC 2,356 m, NACA 65A004.8 [K1][K2].
- **Motor:** iki J85-CAN-15; her biri 13,01 kN kuru, 19,13 kN art yakıcılı [K11][K17].
- **Kütle:** boş 4.010 kg, MTOW 9.900 kg [K13][K14].
- **Limitler:** +7,33 / −3 g [K21][K11].
- **Performans:** M1,40 @ 36.000 ft [K5][K9] (NASA'ya göre seviye uçuşta M1,35 [K20]; KLu'ya göre M1,48 [K13]). Deniz seviyesinde ~28.700 ft/dk tırmanma [K9]. Tavan 14,5–15,2 km [K13][K9]. Flaplı stall 128 kt [K5].
- **Türk Yıldızları farkları:** toplar söküldü; tip-tanklar duman sıvısı haznesine çevrildi. Pilot dumanı lövyedeki top tetiğiyle açar; kırmızı ve beyaz duman aynı hattan verilir [K15][K11][K27].

### 5.2 Uçuş modeli

Uçuş modeli JS ile Rust/WASM ikizinde bit-exact çalışır (`rust/gokyuzu-parity`). Ayrıntılar ve ölçülen-kaynak tablosu: §6.

### 5.3 Model

Blender betikleri `blender/aircraft/nf5/`, çıktılar `assets/aircraft/nf5/` altında. Ayrıntılar: §6.

Boya kuralı F-16 ile aynı:
- Gerçek Türk Yıldızları düzeni depodadır: `blender/aircraft/nf5/liveries/turkishstars.py`. Ay-yıldız, kuyruk işaretleri ve yazılar fotoğraflara göre çizildi. Kaplama indekste `default: true` taşır; oyunda ve herkese açık pakette varsayılan boyadır.
- Modelin kendi boyası kurgusaldır ve işaretsizdir: beyaz gövde, kırmızı karın, lacivert ince çizgi. Yalnız kaplama paketi yüklenemezse görünür.
- Gerçek düzen için referans fotoğraflar (yalnız bakıldı): Commons "Turkish Stars, Canadair NF-5A, 71-3046 - 2016 KLu Open Dagen" (CC BY 2.0) ve Leeuwarden 2016 alt görünüş (CC BY 2.0).
- Desen haritası: §5.4.

### 5.4 Türk Yıldızları desen haritası (Aralık 2026)

Önceki brand boyası gerçeğe benzemiyordu (burun ucu ters, kuyrukta düz bayrak hilali, iki kanatta ay-yıldız, uçlarda bantlar). Boya 2016 sonrası düzene göre baştan yapıldı. Ölçüler 71-3046'nın 1920 px yan fotoğrafı pitot, lüle ve kuyruk ucuna hizalanarak (~117 px/m) alındı; s burundan metre, z model yüksekliği.

- **Burun:** kırmızı koni s 1,62'ye kadar, arka kenar düz.
- **Yan bant:** s 2,62'de sivri uçla başlar, girişe doğru genişler (alt kenar z 1,36 → 1,15, üst kenar 1,47 → 1,69); üstünde s 4,2'den ince çizgi; giriş dudakları kırmızı.
- **Arka şerit:** giriş üstünden kuyruğa yükselir; s 10,95'ten geride kuyruk altındaki üst gövde tümüyle kırmızı.
- **Karın:** kırmızı. Önde (s 1,8–5,95) kırmızı-beyaz zebra yalnız aşağı bakan yüzeyde (yandan yalnız uçları görünür); giriş ile kanat arasında beyaz yaylar.
- **Gri:** ön camın önünde alnlık bandı; kanopi arkasından kuyruk köküne gri sırt; kanopi arkasında büyük gri pozisyon numarası "7".
- **Kuyruk:** kırmızı; hilal, içinden çıkan üç duman izi ve jet silüetleri, yıldız.
- **Kanat ve stabilatör:** altı kırmızı; üstü beyaz, hücum kenarının arkasında kırmızı şerit. Ay-yıldız yalnız sol kanat altında.
- **Tanklar:** kırmızı; dış yüzde yedi yıldızlı kol işareti ve "46☾".
- **Yazılar:** "TÜRK ☾ YILDIZLARI" bant üstünde, arka gövdede "TÜRK HAVA KUVVETLERİ" ve yuvarlak rozet. Pilot adı ve imza bilerek konmadı.

Atlas 4096², çizgi kenarı ~1 cm yumuşak. Keskin çizgiler ETC1S kalite kapısından geçmediği için renk haritası politikaya göre UASTC'ye düştü (masaüstü 3,19 MB; telefon kopyası 1024² ile 0,71 MB). Fable iki turda inceledi: ilk turda 5 zorunlu düzeltme (zebra yanda fazla yüksek, yan bant ince, "7" küçük, gri tonlar açık, kuyruk önünde kırmızı çubuk), ikinci turda onay. Kalan isteğe bağlı farklar: karın yayları kanat firar kenarına kadar sürmüyor, kuyruk dibinde gri dolgu.

Referanslar (yalnız bakıldı, Wikimedia Commons): 71-3046 2016 KLu Open Dagen (CC BY 2.0), 71-4026 2016 (CC BY 2.0), Antalya 2017 (CC BY-SA 2.0), 2017 alt görünüş (CC BY 2.0), Teknofest 2019 (CC BY-SA 4.0), NF-5 close formation, 2016 RNAF airshow (CC BY-SA 4.0; üst görünüş kıyası), Konya 2022 (CC BY 2.0), Konya 2025 (CC0).

**Yayın notu:** canlı sitenin derlemesi (`tools/deploy/build_dist.mjs`) ve GitHub'daki herkese açık varlık paketi (`tools/assets/pack_public.mjs`) bu iki kaplamayı içerir. Paket kuralı `tools/assets/lib/public-liveries.mjs`: yalnız `f16/soloturk` ve `nf5/turkishstars` paketleri ile `liveries.json` girişleri alınır, başka her kaplama (yerel brand) dışarıda kalır. Marka terimi taraması bu dosyalarda yalnız takım ve hava kuvvetleri adlarına izin verir; THY, Technic, Star Alliance gibi diğer terimler orada da yakalanır. Bu daldaki boya, dal yayına alınana kadar canlı sitede görünmez.

## 6. Ölçümler ve sonuçlar

### 6.1 NF-5A uçuş modeli: ölçülen ve kaynak değerler

Spec: `src/aircraft/nf5/spec.js`. Değerlerin yanındaki [K..] kodları `docs/aircraft/nf5-veri.md` içindeki kaynaklara karşılık gelir. Ölçümler `tests/fixedwing.test.mjs` içindeki nf5 bölümlerinden alındı (JS FDM). Rust ikizi native ve WASM'da 7/7 senaryoda bit-exact.

| Ölçüm | Model | Kaynak |
|---|---|---|
| Motor ivmelenmesi, rölanti → %95 MIL | 3,1 s | — |
| AB statik itki | 19,2 kN/motor | 19,13 kN [K11][K17] |
| Kalkış koşusu / 35 ft'e mesafe (AB) | 609 / 919 m | 808 m [K9] |
| VR / VLOF | 146 / 165 kt | — |
| Ps, SL 450 KIAS | 26.302 fpm | — |
| En iyi SL tırmanma | 26.925 fpm | 28.700 fpm [K9] |
| Azami Mach, 11 km | M1,39 | M1,40 [K5][K9] |
| Azami hız, SL | M1,04 (679 KIAS) | 710 KIAS sınırı |
| 12 km'de MIL ile | M0,97–1,00 | — |
| g sınırları (FCS) | +7,16 / −3,08 g | +7,33 / −3 g [K21] |
| Tam çekişte azami AoA | 26,1° | — |
| Azami yuvarlanma hızı | 219°/s | — |
| Stall, flaplı (İNİŞ) | 130 kt | 128 kt [K5] |
| Stall, temiz | 137 kt | ≈141 kt (128 kt'tan türetilmiş) |
| Servis tavanı (AB, Ps 100 fpm) | 15.469 m | 14.500–15.500 m [K13][K9] |
| AB yakıt akışı, SL | 8.385 kg/sa (SFC 2,13) | SFC 2,22 [K18][K19] |
| İniş durma mesafesi | 1.035 m | — |
| Hava freni ivmesi, 250/350/450 KIAS | +1,3 / +2,7 / +4,4 kt/s | — |

#### FCS yasası

Seçilen yasa `fighter`: g komutu, yuvarlanma hızı komutu ve AoA tavanı. `nMax` 7,33, `nMin` −3, `rollRateMax` 220°/s, `alphaLimit` 26°.

Gerçek F-5'te fly-by-wire yok; mekanik kumandalı bir uçak. Buna rağmen `conventional` yasa seçilmedi, çünkü o yasa 737'ye göre ayarlı. Yetkisi pullG ile sınırlı ve kanat düzleyici içeriyor. Bu yüzden klavye ya da dokunmatik ile 6 g'yi tekrarlanabilir biçimde çekmek mümkün olmuyor.

`fighter` yasası, iyi bir gösteri pilotunun elini temsil ediyor. AoA tavanı stall açısının üstünde tutuldu. Böylece F-5 gibi uçak stall'a girebiliyor ve çubuk bırakılınca toparlanıyor.

Yarım çubuğa kadar g komutu stall − 4°'de duruyor. Çubuk yarıyı geçince AoA bu değerden 26°'ye çıkıyor. Stall uyarısı (`stallWarner`, CL = 0,99 CLmax ≈ stall − 2–2,5°, 1° histerezis, AoA hızı öncüsü) stall'dan önce geliyor ve gerçek F-5'teki ağır buffet'in yerini tutuyor. Ayrıntı: [docs/flight/stall.md](../flight/stall.md).

#### Belirsizlikler

- **Atalet momentleri:** F-5F'ten ölçeklenerek tahmin edildi.
- **CD0(Mach) ve temiz CLmax:** kaynakta yok. Azami Mach, tırmanma ve flaplı stall hedeflerine göre geri hesaplandı.
- **Flaplar:** manevra flapının ara konumu modellenmedi. FDM'de savaş uçağı flapı iki konumlu, bu yüzden flaplar yalnız YUKARI ve İNİŞ.
- **Burun dikmesi:** NF-5A'nın iki konumlu burun dikmesi modellenmedi.
- **Teker ve kuyruk kontak noktaları:** tahmini. Blender modeli bunlarla eşleşmeli ya da spec modele göre güncellenmeli.
- **Leaderboard:** `rules.json` yeniden üretildi, ancak Lambda'ya yüklenmesi ayrı bir deploy işi.
- **Ses dosyası yolları:** ses profili F-16 dosyalarını J85 için tizleştirerek kullanıyor. NF-5'e özgü kayıt yok.

### 6.2 Görsel model

Blender betikleri `blender/aircraft/nf5/` altında; `make_all.sh` geometri, bake, doku, dışa aktarma, kokpit, kaplamalar ve KTX2 adımlarını sırayla çalıştırır.

Paket boyutları ondalık MB cinsindendir (1 MB = 1.000.000 bayt). Çizim sütunu GLB sahnesindeki primitive sayısını gösterir.

| Dosya | Masaüstü (MB) | Telefon (MB) | Üçgen | Çizim |
|---|---:|---:|---:|---:|
| nf5.glb | 4,98 | 1,50 | 98.930 | 47 |
| nf5_lod.glb | 0,59 | — | 25.704 | 12 |
| nf5_cockpit.glb | 1,64 | 0,42 | 32.928 | 3 |
| nf5_livery_turkishstars.glb | 3,99 | 0,92 | 2 | 2 |

Kaplama paketindeki iki üçgen dış model ve LOD için renk dokularını taşır. Oyun bu dokuları mevcut malzemelere uygular, bu yüzden kaplama uçuşta ek çizim gerektirmez. Masaüstü dış modelin KTX2 dokuları UASTC kodludur. Renk haritası 4096², normal haritası 2048², ORM 1040² pikseldir. Ortam gölgelemesi ORM’nin kırmızı kanalındadır.

Önceki masaüstü ölçümünde karşılaştırma için kullanılan F-16 paketi 5,10 MB, F-22 paketi 4,53 MB idi.

- **Geometri:** yayımlanmış ölçülerden (uzunluk 14,36 m, açıklık 7,87 m, kanat 15,79 m²) ve lisanslı yan fotoğraf bindirmesinden çıkarıldı. Fable iki turda inceledi (area-rule beli, kanopi arkası kaporta, kuyruk konisi, giriş omzu, tip-tank beli, küçük LERX).
- **Kokpit:** F-5A genel yerleşimi, jenerik çizim. Analog panel, F-5 2000 tarzı HUD camı (sembolsüz; oyunun kendi HUD'u var), çift gaz kolu, fırlatma koltuğu.
- **Rig:** kanatçık, flap, LEF, stabilatör, dümen, iki hava freni, kanopi, iniş takımı ve kapılar, ölçekli çift art yakıcı, seyir/beacon/iniş/taksi ışıkları. Yönler sayısal olarak ve görüntüyle doğrulandı.
- **Duman:** Türk Yıldızları'nda duman yağı egzoza püskürtülür; iz iki lüleden çıkar. Renkler beyaz ve kırmızı.
- **Doğrulanmamış ölçüler:** kanatçık açıklığı, hava girişi genişliği.

## 7. Telefon bütçesi

Mac mini, `phone-cpu4` profili, run `20261208T232538Z-0ad4fe8318ec` (commit 0ad4fe8). Sahne: SFO üstü 700 m, takip kamerası, otopilot; her vaka temiz tarayıcıda 2 tekrar, karışık sıra. Çökme yok.

| Vaka | Kare süresi p50 / p95 (ms) |
|---|---|
| F-16, duman kapalı | 16,5 / 20,8 · 16,4 / 21,0 |
| NF-5A, duman kapalı | 16,4 / 20,9 · 16,6 / 21,0 |
| NF-5A, duman açık, 0–10 s | 16,4 / 20,8 · 16,5 / 21,0 |
| NF-5A, duman açık, 60–70 s (halka tampon dolu) | 16,4 / 21,0 · 16,4 / 21,0 |

- Sonuç: NF-5A ve dumanın kare süresine ölçülebilir etkisi yok.
- Çekinceler:
  - Kare süreleri 60 Hz sınırında (p50 ≈ 16,5 ms). Bu sınırın altında kalan GPU maliyeti bu ölçümde görünmez.
  - GPU süresi ve çizim sayısı bu yolda kayda geçmedi (`&gputime=1` değer vermedi). Dumanın açıldığı yalnız N tuşuna basılmasından biliniyor; çizim sayısıyla doğrulanmadı.
- Duman tek çizim çağrısıdır. Bu ölçümde kullanılan önceki NF-5A modeli için uçuşta yaklaşık 28 çizim çağrısı öngörülüyordu. Güncel paketin sahne sayımı §6.2’dedir.

## 8. Lisans ve atıf

- Üçüncü taraf 3B model ya da doku kullanılmadı (§2). Oyun içi atıf satırına model atfı gerekmez.
- Referans fotoğraflar yalnız bakmak için kullanıldı. Hiçbiri depoya ya da varlık paketine girmedi; atıfları ASSETS-LICENSE.md'de.
- SoloTürk ve Türk Yıldızları kaplamaları depoda (`blender/aircraft/*/liveries/`) ve varlık paketindedir ama CC BY-NC 4.0 kapsamı dışındadır: adlar, boya düzenleri ve işaretler sahiplerine aittir, resmî olmayan hayran tasviridir (ASSETS-LICENSE.md, "Display-team liveries"; referans fotoğraf atıfları orada). Oyun içi feragat metni (`src/ui/panels.js` DISCLAIMER) Türk Hava Kuvvetleri, SoloTürk ve Türk Yıldızları adlarını ve işaretlerini anar.
- Boyalar fotoğraflara sadık çizildi. Ay-yıldız, kuyruk işaretleri ve yazılar **resmî işaretlerin temsilî kopyasıdır**. Amblemler (kartal, logo, yıldız) basitleştirilmiş siluetlerdir ve resmî çizimlerin birebir kopyası değildir.
- **Varsayılan boya:** kaplama indeksinde `default: true` taşıyan giriş, seçim yapılmamışsa uçuşta ve menüde varsayılandır (`defaultLivery`, `src/aircraft/livery.js`). NF-5A'da Türk Yıldızları, F-16C'de SoloTürk (2026-12-09'dan beri); standart gri F-16 boyası menüden seçilebilir. Kaplama paketi yüklenemezse uçağın kendi boyası görünür (F-16 gri, NF-5A kurgusal kırmızı-beyaz).
