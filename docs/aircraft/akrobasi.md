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
| SoloTürk kaplaması aynı atlası kullanır ve yalnız base color değişir. | Normal, ORM ve AO paylaşılır. Paket küçük bir GLB'dir (KTX2'de 1,4 MB, telefonda 0,8 MB). Çalışma anında yalnız `material.map` değişir: aynı ağlar, aynı çizim çağrıları. |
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

### 3.2 Desen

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

| Dosya | Masaüstü | Telefon | Üçgen | Draw call |
|---|---|---|---|---|
| nf5.glb | 1,88 MB | 1,21 MB | 45,9k | 40 takım açık, ~28 uçuşta |
| nf5_lod.glb | 0,28 MB | — | 7,4k | 10 |
| nf5_cockpit.glb | 0,82 MB | 0,17 MB | 4,8k | 2 |
| nf5_livery_turkishstars.glb (kaplama) | 3,19 MB | 0,71 MB | — | 0 (yalnız doku) |

Karşılaştırma: F-16 5,10 MB, F-22 4,53 MB masaüstü. Renk haritası ETC1S, normal UASTC 2048, ORM 1024 (AO, F-16'daki gibi ORM'un occlusion kanalında).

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
- Duman tasarım gereği tek çizim çağrısıdır; NF-5A uçuşta ~28 çizim çağrısıyla F-16'dan fazla değildir.

## 8. Lisans ve atıf

- Üçüncü taraf 3B model ya da doku kullanılmadı (§2). Oyun içi atıf satırına model atfı gerekmez.
- Referans fotoğraflar yalnız bakmak için kullanıldı. Hiçbiri depoya ya da varlık paketine girmedi; atıfları ASSETS-LICENSE.md'de.
- SoloTürk ve Türk Yıldızları kaplamaları depoda (`blender/aircraft/*/liveries/`) ve varlık paketindedir ama CC BY-NC 4.0 kapsamı dışındadır: adlar, boya düzenleri ve işaretler sahiplerine aittir, resmî olmayan hayran tasviridir (ASSETS-LICENSE.md, "Display-team liveries"; referans fotoğraf atıfları orada). Oyun içi feragat metni (`src/ui/panels.js` DISCLAIMER) Türk Hava Kuvvetleri, SoloTürk ve Türk Yıldızları adlarını ve işaretlerini anar.
- Boyalar fotoğraflara sadık çizildi. Ay-yıldız, kuyruk işaretleri ve yazılar **resmî işaretlerin temsilî kopyasıdır**. Amblemler (kartal, logo, yıldız) basitleştirilmiş siluetlerdir ve resmî çizimlerin birebir kopyası değildir.
- **Varsayılan boya:** kaplama indeksinde `default: true` taşıyan giriş, seçim yapılmamışsa uçuşta ve menüde varsayılandır (`defaultLivery`, `src/aircraft/livery.js`). NF-5A'da Türk Yıldızları, F-16C'de SoloTürk (2026-12-09'dan beri); standart gri F-16 boyası menüden seçilebilir. Kaplama paketi yüklenemezse uçağın kendi boyası görünür (F-16 gri, NF-5A kurgusal kırmızı-beyaz).
