# Dünya simgelerinin ölçüleri ve çizim kaynakları

Dünya katmanındaki bu yapılar metre cinsinden, elle yazılmış parametrik çizimlerdir. Kaynak fotoğraflar yalnız oran, malzeme ve siluet incelemesinde kullanıldı. Oyun model, fotoğraf, doku veya ağ isteği eklemeden her konum için tek bir indeksli geometri çizer.

## Ölçüm ve yeniden kullanım

Konumları oyundaki [OpenFreeMap](https://openfreemap.org/) paketinin [OpenMapTiles bina katmanından](https://openmaptiles.org/schema/#building) ölçtüm. Harita verisi © [OpenStreetMap katkıcıları](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Aşağıda z14 kare numaraları, WGS84 konumları ve yerel eksenler var. Kare genişliği 40.030.228,88 × cos(merkez enlemi) / 16.384 metre. Her dış halkanın sınırlayıcı kutusunun merkezi binanın oyun içi yerleştirme noktasıdır. Bitişik parselleri ayırmak için bu noktaları yapı eksenlerine döndürdüm. Maske yalnız bina ve ağaç yerleştirmesinde kullanılır. Sokak veya zemin verisi kesilmez.

Yerel −Z ekseninin gerçek kuzeyden saat yönündeki açısı `bearing` alanındadır. +X sağa, +Y yukarıya bakar. OSM dış çizgisi saçak, payanda ve komşu ekleri içerebilir. Çelişki olduğunda tasarım boyutları için kurumun planına, yerleşim için oyun paketindeki çokgenlere öncelik verdim. Kaynakta ölçüsü bulunmayan söve, kaplama, küçük çatı ve ışıklar görsel yaklaşımdır. Eksi kotlar sayısal araziyle birleşen temel etekleridir.

`landmarkGeometry(site, nightK, detail)` bağımsız bir Three.js BufferGeometry üretir. `landmarkSites` içinden alınan kayda `bearing: 0` verilirse yerel eksenler korunur. Renkler yüz normaline ve güneş yönüne göre hesaplanır. Gece ışıklı yüzeyler kendi rengini taşır. Malzeme çift taraflı, tepe renkli MeshBasicMaterial'dır. Çağıran geometri işini bitirdiğinde `dispose()` çağırır.

Akış katmanı 18 km içinde kare başına en çok bir üretim yapar. 20 km'de gizler, 24 km'den ötede belleği bırakır. Yakın modele geçişte yatay uzaklık ve yerden yükseklik birlikte hesaba girer. Dönüşte eşik %25 büyür. Eski tamponlar geçişte bırakılır. Aynı çizim içinde farklı binalar bağımsız arazi örnekleriyle oturabilir. Kaba yükseklik ızgarasındaki yapay eğimlerin bir bölümü tabanlarda görülebilir.

`node tests/world-landmark-stream.test.mjs` geometri, üçgen bütçesi, gece, harita etiketi, yükleme ve tahliyeyi sınar. `node tests/world-landmark-osm.test.mjs` yerel `.cache/simge51/map.json` ve `map/` mevcutsa arşivi salt okunur açar, değişen bina parçalarını alanlarıyla karşılaştırır. Bu paket bulunmadığında yalnız arşiv testi atlanır.

Arşiv testi ayrıca kalkış ve hareketli harita izdüşümlerinde, düz zeminde, en az 240 m içindeki komşuların dış duvarlarını ve iç avlularını kontrol eder. Yakın ve uzak modellerin üçgenlerini her komşunun temel eteği ile çatı kotu arasında keser. İki ortak taşıyıcı tabanı alan, yükseklik ve konuma göre ayırır. Tokyo Skytree'nin ayakları 12.515 m² alana sahip Solamachi çatısının içinden yükselir. Kocatepe'nin temel duvarları 22.249 m² kaideye oturur. Her iki durumda da temel dış duvarı geçemez. Podyumun içinden yükselen kulelerde ve geçitlere değen Mescid-i Haram'da bu parseller alan ve yükseklikleriyle listelidir (`through`): biri değişirse test durur ve yeniden bakılır. Bu denetim tüm arazi eğimlerini ve başka tarihli OSM paketlerini kapsamaz.

## New York, Midtown Manhattan

Plan halkalarını OpenFreeMap 20261220 paketinde ölçtüm. Ana yükseklikler ve kat sayıları proje için sağlanan mimari notlardan gelir. Aşağıdaki bağlantılar kaynak künyesidir. Kotları her yapının kendi oyun zemininden ölçtüm. Yerel yükseklik sayfasında özellikle Chrysler’in merkezi yüksek görünüyor. Arazi verisini değiştirmedim.

### Empire State Building

4824-6157 karesinde 40,7484193° K, 73,9856699° B ve 29,1° eksenini kullandım. Yerel plan dizinindeki 0, 6, 16, 23, 29, 32, 53, 730, 1100, 1527 ve 5217 numaralı 11 parça aynı yapıya ait. Yaklaşık 129,25 × 59,47 m’lik dış izi batıdaki 428 ve 1.065 m²’lik yapılardan ayırmak için podyumu 128,25 × 59,2 m’ye çektim. Kule aksı yerel planda anten merkezine göre (−0,43, −0,13) m ötelenmiştir.

[Yapının ölçüleri](https://www.esbnyc.com/visit/faq), [mimari tanıtımı](https://www.esbnyc.com/about/architecture-design) ve [NPS kaydı](https://npgallery.nps.gov/GetAsset/2d35443d-3ac7-4039-b79e-85904ed5fa4c#page=4) için verilen 102 kat, 381 m tepe ve antenle 443,18 m toplam yüksekliği esas aldım. 21, 25, 30, 72 ve 81. kat çekilmelerini 75, 90, 115, 255 ve 290 m kotlarıyla eşleştirdim. 86. katın açık terası 320 m’de. Korkuluk kesik köşeleri de dolaşır. Ana gövdede öne çıkan dört kanadın her birinde 42 kat bandı var. İki yan cephede bantları ikişer katta bir çizdim. Taş pilastr derinlikleri, ince antenin kırmızı ikaz ışıkları ve taç boyunca güçlenen sıcak beyaz ışık yaklaşık.

### Chrysler Building

4825-6157 karesinde 33 numaralı planın merkezi 40,7516013° K, 73,9753327° B. 29° ekseninde 42 parçayı üç dar maske alanıyla ayırdım. 15 m’lik alt yapının üstünde H planının iki avlusu açık. Doğudaki eğik duvarları 330, 435 ve 807 m²’lik komşu yapıların izlerine göre çizdim. Gövde 28,44 × 35,06 m. 16, 23 ve 30. katları 50, 70 ve 90 m kotlarıyla eşleştirdim. Arada 80 m’de bir çekilme daha var.

[Skyscraper Museum](https://www.skyscraper.org/tallest-towers/chrysler-building/), [Ten Tops](https://old.skyscraper.org/EXHIBITIONS/TEN_TOPS/chrysler.php) ve [Smarthistory](https://smarthistory.org/van-alen-the-chrysler-building/) için verilen 77 katı ve iğneyle birlikte 318,9 m yüksekliği kullandım. 31. kat frizindeki jantlar yakından görünür. Dört köşe süsünün üst yüzleri uzakta da korunur. 61. kattaki sekiz kartal başı her cepheden ikişer tane uzanır. Çelik tacın dört yüzünde de ayrı üçgen camlar ve geceleri beyaz yanan yedi kavis var. Kavis tepelerini 235, 242, 249, 256, 262, 267 ve 272 m’ye, iğne başlangıcını 282 m’ye yerleştirdim. Eğrilik, pencere sıklığı, süs biçimleri ve ışık şiddetleri görsel yaklaşımdır.

### Manhattan uçuş denetimi

| Geometri | Yakın üçgen | Uzak üçgen | Yakına geçiş |
| --- | ---: | ---: | ---: |
| Empire State Building | 1.830 | 818 | 3.600 m |
| Chrysler Building | 1.921 | 859 | 3.100 m |

One WTC, Özgürlük Heykeli ve aşağıdaki dört yeni simgeyle bütün Manhattan yakında en fazla 28.789, uzakta 15.250 üçgendir.

Kuleler ayrı zemin ve ayrıntı düzeylerini korur. Birden çok kule görünürse akış katmanı konumlarını ilk kulenin yerel eksenine taşıyarak tek indeksli tamponda çizer. One WTC’nin kaynak geometrisi korunur. Özgürlük Heykeli bağımsız kalır. Bütün Manhattan simgeleri birlikteyken sahne ağacında en fazla iki çizilebilir nesne vardır.

`node tests/world-landmark-midtown.test.mjs` gündüz ve gece geometrisini, terası, kartalları, dört yönden görünen taç açıklıklarını, giriş kotlarını, harita etiketlerini ve ortak çizimin geçişlerini sınar. `node tests/world-landmark-osm.test.mjs` yerel arşivde başlangıç ve hareketli izdüşümleri, ayrıca 1,21 radyan dönmüş haritayı kontrol eder. Her iki ayrıntı düzeyinde de 53 parçanın her birinin içinden alınan en az bir örnekte yeni model o parçanın taban kotunu aşar. 240 m içindeki 231 ve 390 komşu parça korunur. Test, temel eteğinin iki kenarını da en çok birer metre aralıkla `v1/dem/106/49.gz` sayfasına karşı sınar. Bunlar CPU kontrolleridir. Uçuş görüntüsündeki uzak ışık okunurluğu ve GPU süresi ayrıca değerlendirilmelidir.

## Los Angeles

Yerleşim ölçüleri yerel z14 paketinden, mimari ölçüler proje için sağlanan kaynak notlarından gelir. Bağlantılar kaynak künyesidir. `tests/world-landmark-los-angeles.test.mjs` iki ayrıntı düzeyinde yerel kesitleri, ışıkları, etiketleri ve eğimi değişen zemini denetler. Çevre kontrolü için bina alanlarını sıkıştırılmış paketteki halkalardan ölçüp en yakın m²’ye yuvarladım. Yardımcı plan indeksinin tam sayıya kırptığı alanlarda 1 m² fark oluşabilir.

### U.S. Bank Tower, Library Tower

2810-6542 karesindeki silindir merkezi 34,0510683° K, 118,2544246° B. 37,5° eksenine çevrilmiş planda alt gövde yaklaşık 48 × 59 m, dört kare köşenin dış sınırı ±20,8 m, üst çekirdeğin çapı yaklaşık 33,7 m. On iki bina parçası arasında 8 m’lik doğu podyumu da var. İki geniş yay 195 m’de, dört köşe 225 m’de, diğer çıkmalar karşılıklı olarak 250 ve 280 m’de geri çekilir.

[Pei Cobb Freed & Partners](https://www.pcf-p.com/projects/us-bank-tower-formerly-library-tower/) ve [Los Angeles Conservancy](https://www.laconservancy.org/learn/historic-places/u-s-bank-tower/) için sağlanan ölçülere göre 73 kat ve 310,2864 m tepeyi kullandım. Paketteki 310 m değeri yuvarlaktır. Kat dağılımını 8 m’lik girişte iki kat, ofislerde 48 + 8 + 6 + 8 sıra ve cam tacın altında bir kat olarak yorumladım. Taş bantların çıkıntısı, teras ekipmanı, aydınlatılmış cam tamburun bölmeleri, helipad ve dört ikaz lambasının konumları yaklaşıktır.

### Wilshire Grand Center

2809-6542 karesinde 34,050113° K, 118,259937° B merkezini ve 37,5° eksenini kullandım. OSM’de yaklaşık 52 × 13 m düz kanat ve 53 m genişliğindeki yay biçimli kanat 268 m’ye, aralarındaki çıkma 245 m’ye ulaşır. 26 m’lik cam podyumun yerleştirme noktası yerel (−56,2, 32,2) m. İki servis yolu sonuna girinti açtım. Yerel paketin iki izdüşümünde yol genişliği düşüldükten sonra kalan en dar araç yolu payı yaklaşık 1,27 m, yaya meydanı çokgenine göre en dar yatay pay ise 0,16 m.

[AISC](https://www.aisc.org/awards-and-honors/ideas-awards-archive/wilshire-grand-center/), [California Geological Survey](https://conservation.ca.gov/cgs/documents/program-smi/seminar/SMIP18_P8_Paper%20by%20Huang.pdf) ve [yapı kesiti](https://terra-petra.com/wp-content/uploads/2017/08/WG-LA-Times-2017-0627.pdf#page=21) için verilen 73 katı giriş ve 72 sıra cam olarak dağıttım. 268 m ana çatı üstünde [LED yelken](https://la.urbanize.city/post/watch-wilshire-grands-led-crown-action) 29,5656 m daha yükselir. Metal iğnenin ikaz ışığıyla tepe 335,28 m’dir. İğnenin plandaki yeri, iki eğrisel ekranın kesitleri, mekanik katlar, teras köprüsü ve altındaki asansör çekirdeği yaklaşık. Gökyüzü yansımasını ve gece mavi ile eflatun arasındaki geçişi sabit yüz renkleri verir.

### Crypto.com Arena, eski Staples Center

2809-6542 karesindeki 311 numaralı planın merkezi 34,0430698° K, 118,2671624° B. Verilen 34,04307° K, 118,26725° B konumunun yaklaşık 8,1 m doğusunda kalan bu merkezi kullandım. Tek bina izi 19 köşeli, 13.952 m² ve 46 m yüksekliğinde. Köşelerin ortalama yarıçapı 67,25 m. Dairesel iz tek başına yön vermiyor. Ofis ucuna doğru daralan iki yaya yolunun açıortayından yaklaşık 66,5° seçtim. Giriş saçağı L.A. Live tarafında.

[İşletmenin ölçülerinden](https://www.cryptoarena.com/arena-info/vital-stats) ana makas açıklığını 153,01 m, ofis ucundan arkaya toplam boyu 232,8672 m aldım. OSM halkası alt gövdeyi belirler. Ana makas X ekseninde, ofis ve servis saçakları Z = −146 ve +86,8672 m’dedir. Saha ile harita zeminini aynı kotta varsayarak ortadaki kaburga tepesini 45,72 m’ye koydum. Ofis ve servis kanatlarının ayrı planları pakette bulunmuyor. Uçların dağılımı, kat kotları, 33,2 m saçak, oluklu çatının eğrisi, bakım yolları, giriş destekleri ve aydınlatma yaklaşık.

Her üç yapının çevresini yerel arşivde düz zeminle, hem kalkış hem hareketli harita izdüşümünde denetledim. Kuleler ve arena sırasıyla 12, 4 ve 1 bina parçasının yerini alır. Üçgen sınırı üçü birlikte yakında 12.000, uzakta 2.400’dür. Eğim değiştiğinde beton etekler çevreden yeni yükseklik örnekleri alır. Gerçek arazi üzerindeki tüm görüş açıları bu çevrimdışı testin kapsamı dışındadır.

## Kuzey Amerika

New York, Toronto, Washington, Chicago, St. Louis, Seattle, Miami ve Los Angeles'ta 20 yapı. Yükseklikleri, planları, Hollywood harflerinin yamaca oturması ve gece ışığı `tests/world-landmark-north-america.test.mjs` ile denetlenir. Yerleşim ve taban çizgileri oyunun kullandığı karolardaki OpenStreetMap parçalarından ölçüldü. Bu karolar eski arşivlerde olmadığı ya da başka tarihli olduğu için `world-landmark-osm.test.mjs` bu yapıları yalnız `LANDMARK_OSM=<arşiv>/` verildiğinde denetler, yoksa atlar. Kule cepheleri `landmark-tower-kit.js` içindeki ortak cam, kat bandı ve ayak çizimini kullanır.

| Geometri | Yakın üçgen | Uzak üçgen |
| --- | ---: | ---: |
| Rockefeller Center | 6.372 | 2.224 |
| Birleşmiş Milletler | 2.510 | 766 |
| 30 Hudson Yards ve Vessel | 5.861 | 1.667 |
| Flatiron | 2.051 | 672 |
| CN Kulesi | 2.914 | 928 |
| Rogers Centre | 4.698 | 834 |
| Toronto Belediye Binası | 3.217 | 1.171 |
| ABD Kongre Binası | 6.477 | 2.195 |
| Washington Anıtı | 890 | 94 |
| Willis Tower | 4.226 | 1.642 |
| John Hancock Center | 2.546 | 992 |
| Marina City | 11.024 | 2.232 |
| Gateway Arch | 744 | 180 |
| Space Needle | 3.382 | 1.056 |
| Freedom Tower | 1.330 | 581 |
| Fontainebleau | 3.011 | 825 |
| Los Angeles Belediye Binası | 2.210 | 988 |
| Capitol Records | 6.012 | 2.350 |
| Griffith Gözlemevi | 4.644 | 1.270 |
| Hollywood yazısı | 1.446 | 636 |

### New York

- **Rockefeller Center**: [30 Rockefeller Plaza](https://en.wikipedia.org/wiki/30_Rockefeller_Plaza) çatısı 260 m. Kademeler OSM parçalarının 125–260 m kotlarındadır, batıdaki 16 katlı kanat 70 m'dir. Çatıdaki radar küresi görsel yaklaşımdır.
- **Birleşmiş Milletler**: [Sekreterlik](https://en.wikipedia.org/wiki/Headquarters_of_the_United_Nations) 155,3 m, 22 × 87 m. Genel Kurul'un içbükey çatısı ve bayrakların sırası görsel yaklaşımdır.
- **30 Hudson Yards**: [387 m](https://en.wikipedia.org/wiki/30_Hudson_Yards), 335 m'de Edge terası. Taç güneydoğu köşesinden aşağı eğimlidir ve teras o köşenin altından dışarı çıkar; eğimin kotları fotoğraflardan okundu ([Pier 66](https://commons.wikimedia.org/wiki/File:Pier_66_and_Hudson_Yards_(01473)p.jpg)). Yanında bakır renkli Vessel durur. Arkadaki alışveriş merkezi şehrin kendi binasıdır, kulenin tabanı ona değmesin diye yarım metre içeridedir.
- **Flatiron**: plan OSM'den, 22 kat. 1905'te eklenen çatı katıyla [93,6 m](https://www.skyscrapercenter.com/new-york-city/flatiron-building/9014).

### Toronto

[CN Kulesi](https://en.wikipedia.org/wiki/CN_Tower) 553,3 m, halkaları 342, 346 ve 446,5 m'de. [Rogers Centre](https://en.wikipedia.org/wiki/Rogers_Centre) kapalı çatıyla çizildi, kuzeyindeki otel 53 m. [Belediye Binası](https://en.wikipedia.org/wiki/Toronto_City_Hall) 99,5 ve 79,4 m'lik iki kabuktur.

### Washington

[Kongre Binası](https://en.wikipedia.org/wiki/United_States_Capitol) 88 m. Kubbe eksenine göre yerleşir, merdivenleri doğudadır. Doğudaki yer altı ziyaretçi merkezinin tavan pencereleri bina sayılmaz, gizlenir. Washington Anıtı 169,3 m; 1854'te duran inşaatın 46 m'deki renk değişimi, 50 bayrak ve doğu kapısındaki giriş yapısı vardır.

### Chicago, St. Louis ve Seattle

- **[Willis Tower](https://en.wikipedia.org/wiki/Willis_Tower)**: 442,1 m, antenle 527 m. Dokuz adet 22,86 m'lik tüp; ikisi 50., ikisi 66., üçü 90. katta biter.
- **[John Hancock Center](https://en.wikipedia.org/wiki/875_North_Michigan_Avenue)**: 344 m, antenle 457 m. Taban 80,8 × 50,2 m, tepe 48,8 × 30,4 m. Çaprazlar uzaktan seçilsin diye gövdeden açık renktedir.
- **[Marina City](https://en.wikipedia.org/wiki/Marina_City)**: 179 m'lik iki kule, alttaki 19 kat açık otopark.
- **[Gateway Arch](https://en.wikipedia.org/wiki/Gateway_Arch)**: 192 × 192 m. Eğri ve kesit, yapının yayımlanmış ağırlıklı zincir eğrisi formülünden hesaplanır.
- **[Space Needle](https://en.wikipedia.org/wiki/Space_Needle)**: 184,4 m, tabla 42 m. 30 m'deki kat OSM'deki gibi üç kanatlıdır.

### Miami

- **[Freedom Tower](https://en.wikipedia.org/wiki/Freedom_Tower_(Miami))**: 78 m, OSM'de 83 m. Kademeler 48, 58, 75 ve 78 m'deki OSM parçalarına göredir, ince uç 80,6 m'de biter.
- **Fontainebleau**: [Ulusal Tarihi Yerler kaydı](https://npgallery.nps.gov/GetAsset/ba895a1a-3110-4396-b7cb-f4dec3dee3f7) 150 ft yükseklik, kaide üzerinde 11 kat, 29 açıklık, mavi-yeşil cam ve beyaz bant verir. Bahçedeki havuz ile kabinler görsel yaklaşımdır.

### Los Angeles'ın eski simgeleri

- **[Belediye Binası](https://en.wikipedia.org/wiki/Los_Angeles_City_Hall)**: 138 m. Kademeler OSM'nin 98,5, 110 ve 121,6 m'lik parçalarıdır.
- **[Capitol Records](https://en.wikipedia.org/wiki/Capitol_Records_Building)**: 13 kat, 150 ft. Üstündeki 27 m'lik direk görsel yaklaşımdır. Tepedeki ışık yanıp sönmez.
- **Griffith Gözlemevi**: [kurumun ölçüleri](https://griffithobservatory.lacity.gov/about/fun-facts/) genişlik 236 ft, ana kubbe çimden 77 ft, teleskop kubbeleri 55 ft. [Ana kubbe 84 ft çapındadır](https://westernartandarchitecture.com/departments/wanderings/wanderings-angels-in-the-architecture). Güneyde yamaç düştüğü için duvarlar 15 m aşağı iner. Planın merkezi kuzeydeki çimden 3,5 m aşağıda kaldığı için model 3,4 m yükseltilir.
- **[Hollywood yazısı](https://en.wikipedia.org/wiki/Hollywood_Sign)**: 13,7 m'lik dokuz harf. Her harfin çizgisi [OSM'dekidir](https://www.openstreetmap.org/way/125433363) ve her harf yamaçta kendi zeminine oturur. Yazı gece aydınlatılmaz, yalnız şehrin ışığını alır.

## Paris

Notre-Dame ve Louvre parçaları 8298-5636, Montparnasse Kulesi 8297-5637, Sacré-Cœur 8298-5634, Invalides 8297-5636 karesindedir. Boyut ve kesit denetimleri `tests/world-landmark-paris.test.mjs` içindedir. Paketin arazi verisi katedralin batı cephesi önünde merkezden yaklaşık 3–7 m alçakta kalıyor. Her portal kendi eşik noktasından yükseklik alır. Düzeltme 14,6 m kotuna doğru sıfıra iner. Galeri, çatı ve kuleler sabit kalır. Uzak çizimde de gül pencerelerin taş kolları, sivri pencere çiftleri, kral galerisi ve cam piramidin çaprazları korunur.

### Notre-Dame de Paris

[OSM yerleşimi](https://www.openstreetmap.org/#map=19/48.853004/2.349912) merkezinde boyuna eksen 114,65°. Paket 15 ayrı kütle veriyor. İki çan kulesi merkezi yerel (−15,0, 56,8) ve (13,7, 57,4) m, 96 m'lik sekizgenin merkezi (−0,2, −3,1) m. Çapraz çatı 48,2 × 14,6 m, ana çatı kabuğu 33–45 m kotlarında. Kutsal eşya odasının güneydeki ayrı OSM parçaları korunur. Ana duvarlar ve uçlar [katedralin resmî planındaki](https://www.notredamedeparis.fr/en/understand/architecture/plans/) 127 × 48 m sınırına oturur. Batı cephesi 43,5 × 45 m, batı gülü 9,70 m, yan güller 13,10 m çapındadır.

[Batı cephesi açıklaması](https://www.notredamedeparis.fr/en/understand/architecture/the-western-facade/) üç kapıyı, 28 kralı, ikişer yüksek açıklığı ve 69 m'lik düz kule teraslarını tanımlar. Paketin 69–73 m küçük üst parçalarını teras içinde alçak kurşun kapak olarak yorumladım. [Merkez külahı](https://www.notredamedeparis.fr/en/understand/architecture/the-spire/) 96 m'ye çıkar. [Çatı iskeleti](https://www.notredamedeparis.fr/en/understand/architecture/the-roof-structure/) ve [uçan payandalar](https://www.notredamedeparis.fr/en/understand/architecture/exterior-architecture/) ayrı kesitlerle kuruldu. Heykeller siluet ölçeğinde sadeleştirildi.

Batı gülünün çapı cephe anlatımında 9,60 m, ölçü listesinde 9,70 m geçiyor. Ölçü listesini izledim. Önündeki galeride ortadaki üçlü grup ve iki yan figür ayrı çizildi. [Son Yargı](https://www.notredamedeparis.fr/comprendre/architecture/le-portail-du-jugement-dernier/), [Meryem](https://www.notredamedeparis.fr/comprendre/architecture/le-portail-de-la-vierge/) ve [Sainte-Anne](https://www.notredamedeparis.fr/comprendre/architecture/portail-sainte-anne/) açıklamalarını [kapıların önden görünüşü](https://commons.wikimedia.org/wiki/File:Notre_Dame_Paris_front_facade_lower.jpg) ve [kabartmaların alt görünüşüyle](https://commons.wikimedia.org/wiki/File:Notre-Dame_de_Paris,_Tympanum_of_of_the_Last_Judgment.jpg) karşılaştırdım. Orta sövelerde altışar, yan sövelerde dörder figür var. Derinlikler, kademeli taş kemerler, lentolar ve soldaki üçgen alınlık fotoğraftan yaklaşık çizildi.

Görsel karşılaştırma için [güney görünüşü](https://commons.wikimedia.org/wiki/File:Notre-Dame_de_Paris,_4_October_2017.jpg), [payanda ayrıntısı](https://commons.wikimedia.org/wiki/File:P1180494_Paris_IV_Notre-Dame_d%C3%A9tail_sud_rwk.jpg), [doğu apsisi](https://commons.wikimedia.org/wiki/File:Notre-Dame-Paris_east_2.jpg) ve [batı galerileri](https://commons.wikimedia.org/wiki/File:Facade_of_Notre-Dame_de_Paris_-_2018-06-23.jpg) kullanıldı.

[Targetti'nin portal aydınlatması](https://www.targetti.com/fr/Projets/Notre-Dame-de-Paris), [dış cephe projesi](https://lumieres.filiere-3e.fr/2018/01/05/armand-zadikian-notre-dame/) ve [batı cephesinin gece fotoğrafı](https://commons.wikimedia.org/wiki/File:Paris_-_Notre-Dame_de_Paris_-_west_facade_at_night_in_Christmas_time.jpg) galerideki sıcak beyaz ışığa ve koyu çan yuvalarına örnek oldu. Gece ışığının dağılımı tepe renklerinde yaklaşık olarak hesaplanır.

### Louvre Piramidi

[OSM avlusu](https://www.openstreetmap.org/#map=19/48.861013/2.335855) için ölçülen eksen 20,55°. Ana plint yaklaşık 36,9 × 36,7 m ve paket yüksekliği 22 m. Üç küçük piramidin merkezleri (0,4, −45,4), (0,1, 45,6) ve (46,0, 0,2) m. Yaklaşık 8 m kenarlı bu kareler 45° dönük ve 5 m yüksekliğindedir. Yedi üçgen havuzun sınırları aynı karenin su katmanından ölçüldü. Küçük piramitler kendi arazi kotlarına, havuz kenarları tek tek köşe kotlarına oturur.

Oyunun kaba yükseklik ızgarası avlunun iki köşesini merkezden yaklaşık −2,8 ve +6,3 m farklı gösteriyor. Camın alt sıraları zemine gömülmesin diye dört taban köşesini ayrı örnekledim. Her yüz, sabit tepe ve iki komşu köşe arasında düz kalır. Bu, eğimli arazi için ±7 m ile sınırlı bir çizim uyarlamasıdır. Bağımsız modelde ve düz arazide cam taban yataydır.

[Louvre'un avlu anlatımındaki](https://www.louvre.fr/decouvrir/le-palais/une-pyramide-pour-symbole) 35 m cam tabanı ve [müze mağazasının](https://boutique.louvre.fr/fr/products/400748-pyramide-du-louvre/) 21,65 m tepe kotunu kullandım. [Müze basın dosyası](https://presse.louvre.fr/le-musee-du-louvre-en-bref/?lang=fr) ana piramit için 603 eşkenar dörtgen ve 70 üçgen bildirir. Yüz başına 18 bölümlü ızgarada girişe ayrılan dokuz tam ve iki yarım göz çıkarıldığında bu sayılar elde edilir. Küçük piramitler dörder bölümlüdür. [Louvre fotoğrafındaki](https://api-www.louvre.fr/sites/default/files/2021-02/vue-de-la-pyramide-du-louvre-1.jpg) yansımalar ve içeriden gelen ışık, saydamlık sıralaması gerektirmeyen renkli yüzeylerle temsil edildi.

Sarayın duvarlarını şehir katmanı çizer (`palaces`). Model bunların üstüne 21 m'den başlayan arduvaz çatıları ve on dört yükseltilmiş pavyonu koyar. Kanatların ekseni ve genişliği OSM'deki dış hattan ölçüldü. Çatı kotları (28–46 m) ile pencere ve baca sayısı yaklaşıktır. Çatılar, şehrin bu bloğu oturttuğu kotu izler (`seat`): Cour Carrée çevresindeki yüksek zemin bloğu piramidin zemininden yaklaşık 6 m yukarı taşır. Şehir karosu geç gelebildiği ve ufuk arşivinde saray olmadığı için model, şehir duvarlarının 1,5 m içinde yalın duvarlar da taşır. Batıdaki Carrousel Takı sekiz OSM parçasının yerini alır: üç açık kemer, sekiz sütun ve dört atlı araba, toplam 19,6 m.

### Montparnasse Kulesi

[OSM izi](https://www.openstreetmap.org/#map=19/48.842111/2.321981) 2.020 m², 39,4° eksende yaklaşık 39 × 62 m ve 210 m yüksekliğindedir. İki uzun yüzü dışa bombeli, kısa uçları ise ortadaki dar oluğa doğru kırık çizdim. [Paris Belediyesi](https://www.paris.fr/pages/la-tour-montparnasse-fete-ses-50-ans-24034) 210 m, 59 kat ve 196 m'deki 56. katı veriyor. Kat aralığını buradan 3,5 m aldım. Kuzey ucundaki 15 m'lik giriş yapısı ile batıdaki 4 m'lik dar kütle paketteki hâliyle korunur. Kule cephesini bu ortak duvarlardan 0,1–0,4 m içeride tuttum, dış kolonları bu iki çatının üstünden başlattım.

[Yakın cephe](https://commons.wikimedia.org/wiki/File:Tour_Montparnasse_@_Paris_(23379718584).jpg), [taban](https://commons.wikimedia.org/wiki/File:Tour_Montparnasse_@_Paris_(23379715554).jpg), [Rennes Sokağı](https://commons.wikimedia.org/wiki/File:Rue_de_Renne_with_the_Tower_in_Montparnasse,_Paris.JPG) ve [gece](https://commons.wikimedia.org/wiki/File:Avenue_du_Maine_et_Tour_Montparnasse_la_nuit.jpg) fotoğrafları açık renkli yuvarlak kolonları, ince bronz dikmeleri, kat bantlarını ve olukların mavi ışığını gösterir. Kolon aralığı, teknik katın yeri, teras donanımı ve ışıklı ofislerin dağılımı yaklaşık. Model kulenin 1973'teki cephesidir. [Çevre kurulunun 2026 görüşüne göre](https://evaluation-environnementale.ecologie.gouv.fr/documents/286226/2026-03-11-paris-15-75-projet-eitmm-delegue.pdf) cephe 2030'a kadar süren yenilemede tümüyle değişecek.

### Sacré-Cœur

[OSM izinde](https://www.openstreetmap.org/#map=19/48.88667/2.34303) 23 parça var. Eksen 355,5°, ana gövde yaklaşık 50 × 87 m. Merkez ana kubbenin altındadır. Dört köşe kubbesi (±14,2, ±13,8) m, çan kulesi (0, −54,9) m'dedir. Apsisi çevreleyen altı şapelin yerini ana gövdenin girintili çevresinden çıkardım.

Kubbe ve kule kesitlerini ysimonx'in CC0 ile yayımladığı [modelin üretim betiğinden](https://github.com/ysimonx/3dmr-landmarks/blob/main/france/sc_modele.py) aldım (31 Aralık 2026). O betik IGN'nin açık LiDAR HD verisine göre ayarlanmış. Ana kubbe kabuğu 57–72,7 m, haç 89 m, küçük kubbelerin tepesi 56,4 m, çan kulesinin haçı 90,2 m. Bazilikanın sitesi çan kulesi için 84 m yazar; başlangıç kotu farklı olabilir. Betiğin [hazır modeli](https://3dmr.eu/model/86) 19.348 üçgen, üç ayrı malzeme kullanır ve cepheleri boştur. Bu nedenle modeli değil yalnızca ölçüleri kullandım.

[Güney cephesi](https://commons.wikimedia.org/wiki/File:Basilique_du_Sacré-Cœur_de_Montmartre_-_Paris_-_GT-01_-_2024.jpg), [giriş kemerleri](https://commons.wikimedia.org/wiki/File:Basílica_del_Sagrado_Corazón,_París,_Francia,_2022-10-30,_DD_16.jpg), [çan kulesi](https://commons.wikimedia.org/wiki/File:Montmartre_Paris_Aug_2006_014.jpg), [apsis](https://commons.wikimedia.org/wiki/File:Paris_Basilique_Sacré-Coeur_Glockenturm_1.jpg) ve [gece](https://commons.wikimedia.org/wiki/File:1008_Basilica_of_the_Sacred_Heart_of_Montmartre_in_Paris_at_night_Photo_by_Giles_Laurent.jpg) fotoğraflarından üç kemerli girişi, iki yeşil bronz atlıyı, üçgen alınlıktaki İsa heykelini, yuvarlak pencereleri, kasnak galerisini ve kuledeki üçlü uzun açıklıkları çizdim. Bu ayrıntıların boyutları ve yan cephelerdeki pencere ritmi yaklaşık.

Gövdeyi IGN'nin [LiDAR HD yüzey modeliyle](https://geoservices.ign.fr/lidarhd) (Licence Ouverte 2.0) karşılaştırdım. Yükseklikler kriptayı çevreleyen hendeğin tabanından ölçülür (deniz seviyesinden 119,4 m). Nef mahyası 37 m, transept 36 m, yan nefler 22 m, giriş terası 18 m, koro kubbesi 31,5 m. Güneydeki alan hendekten 6,4 m yüksekte. Model ile ölçüm arasındaki fark çatılarda ortanca 0,2 m.

Paketin arazisi merkezde 129,6 m gösterir, yani hendekten 10 m yüksektir. Kayıttaki `sinkM: 10` modeli bu kadar indirir. Böylece kubbe ve haç gerçek deniz seviyesi yüksekliğinde kalır, güney girişi yere oturur. Merdiven, araziye doğru kalan 3 m farkı kapatır.

### Invalides Kubbesi

[OSM izinde](https://www.openstreetmap.org/#map=19/48.85503/2.31254) kubbeli kilise ve arkasındaki askerler kilisesi 36 parça. Eksen 4,4°, merkez kubbenin altında. Kare gövde yaklaşık 50 × 50 m, bütün yapı 139 m uzunluğunda. Çevredeki avlu kanatları ayrı binalar olarak haritada kalır.

Çatı yüksekliklerini IGN'nin [LiDAR HD](https://geoservices.ign.fr/lidarhd) verisinden (Licence Ouverte 2.0) ölçtüm: teras 27 m, giriş alınlığı 31,5 m, kasnak çıkmaları 47–48 m, kubbe kabuğu 55,7–70 m, fener omzu 84 m, askerler kilisesinin mahyası 34,8 m. Model ile ölçüm arasındaki fark çatılarda ortanca 0,2 m.

Haç için kaynaklar ayrılıyor. Musée de l'Armée'nin ziyaretçi föyü "101 m'den yüksek", müzenin 2025 tarihli eğitim dosyası 107 m diyor. OSM parçaları 86 m'de biter. LiDAR'ın ince sivri uçta yakaladığı en yüksek nokta 93,8 m. Fotoğraf oranları da 100 m'nin üstünü gösterdiği için 107 m'yi kullandım.

Kasnakta 12 pencere ve 12 çift sütun, 8 çıkıntılı payanda var. Payandaların yeri OSM ve LiDAR'da aynı. [Giriş cephesi](https://commons.wikimedia.org/wiki/File:Cúpula_de_los_Inválidos,_París,_Francia,_2022-10-30,_DD_134-136_HDR.jpg), [kasnak ve kubbe](https://commons.wikimedia.org/wiki/File:Dôme_des_Invalides_(July_2022)_01.jpg), [doğu cephesi](https://commons.wikimedia.org/wiki/File:Dôme_des_Invalides_Est.jpg) ve 18. yüzyıldan [ölçekli çizim](https://commons.wikimedia.org/wiki/File:Coupe_invalides.png) fotoğraf ve çizim kaynağı. Altın kaburgaların arasındaki silah kabartmaları, heykeller ve askerler kilisesinin pencere ritmi sadeleştirilmiş. Gece yalnızca kasnak, kubbe ve fener aydınlanır, alt kısım loştur.

## İspanya

Barselona karesi 8290-6118 ve komşularıdır, denetimler `tests/world-landmark-spain.test.mjs` içindedir.

### Sagrada Família

Yapı 2026 sonundaki hâliyle çizildi. [Bazilika](https://blog.sagradafamilia.org/en/phases-construction-jesus-tower/) İsa kulesinin haçını 20 Şubat 2026'da tamamladı, en yüksek nokta 172,5 m. [Vatican News](https://www.vaticannews.va/en/church/news/2026-02/basilica-sagrada-familia-cross-completed-tower-of-jesus-christ.html) haçı 17 m yüksek ve 13,5 m geniş, uç bölümü 29 m, taş panelleri 142,5 m'ye kadar veriyor, kulenin planı on iki kenarlıdır. [Bazilikanın kitapçığı](https://sagradafamilia.org/documents/20142/1693659/SF_Booklet_04_20260227_digital_AF.pdf/6887364b-2f83-e9ae-006f-b3d08fba4428) Meryem kulesine 138 m, dört İncil yazarına 135 m yazıyor. On sekiz kuleden on dördü var: Zafer cephesinin dört kulesi henüz yapılmadığı için çizilmedi, o cephe düz ve yarım durur.

[OSM izinde](https://www.openstreetmap.org/relation/9194723) eksen 315°'dir. Merkez İsa kulesinin ekseninde, −Z apsis, +X Doğuş, −X Çile cephesidir. Kulelerin yeri ve cephe kulelerinin yüksekliği (98, 107 ve 112 m) OSM parçalarından geldi. Kesitler, açıklıkların sayısı ve ritmi, alınlıklar, meyve tepelikleri, Hayat Ağacı, batı sakristisinin kubbesi (yaklaşık 42 m) ve Çile cephesinin eğik kolonları yaklaşıktır.

Hazır modeller (31 Aralık 2026): Sketchfab'da CC BY lisanslı üç aday 42.700 (wareFLO), 57.100 (032zolotarev) ve 276.400 (ishan.bs2015) üçgendir, yakın bütçe 12.000. İlk ve üçüncüsü İsa kulesinin haçından önce yayımlandı. Bu yüzden yapı koddan kuruldu: yakında 11.322, uzakta 1.517 üçgen.

### Madrid Kraliyet Sarayı

OSM'deki 60'tan çok parça 4,6° eksende birleşiyor. Merkez, avlunun ortasıdır (40,4185228, −3,7142379). +Z güneydeki Armería meydanına, −Z Sabatini bahçelerine bakar. Dört köşe kulesi, çıkmalar, avlu, meydanın iki yanındaki kollar bu izden geldi. [Cephe 130 m uzun, 33 m yüksek](https://blogs.ua.es/palaciosreales/2010/11/09/detalle-del-edificio-palacio-real-en-madrid/), alttaki kaba yontulu kat üstünde dev pilastrlar, köşelerde kolonlar, saçak ve korkuluk var. [Taş bodrum gri granit, kolon ve saçak beyaz Colmenar taşı, avlunun her yanı dokuz kemer](https://www.arkiplus.com/palacio-real-de-madrid). Bu kaynak avluya 39 m, OSM revak içinden yaklaşık 50 m veriyor, OSM'yi izledim. Doğudaki San Gil kanadı sarayın pilastrlarını ve saçağını sürdürür. Çatılar gri kurşun ve arduvaz, meydan düzdür. Arazi verisi avlunun merkezinden 3,4 m'ye kadar yükseldiği için yapı o kadar yukarı alındı (`sinkM`), zemin meydanı delmez. Çatıların bölünüşü, şapel kubbesinin yüksekliği, pencere ritmi, kolların kat yüksekliği ve demir çit yaklaşıktır. Bodrum duvarları 24 m aşağı iner, batı ve kuzeydeki yamaçta boşluk kalmaz. Yakında 10.908, uzakta 2.375 üçgen.

## Atina

Dört yapının denetimleri `tests/world-landmark-athens.test.mjs` içindedir. Arazi verisi Akropolis'in düzlüğünü eğik gösteriyor: Parthenon'un kuzeyi merkezden 7 m yüksek, güneyi 11 m alçak. Bu yüzden Parthenon 5,5 m, Propylaia 6 m, Erekhtheion 2,5 m yukarı alındı (`sinkM`), altlarında açıkta kalan yüz kaya ve istinat duvarı olarak çizildi. Hepsi bugünkü yıkık hâliyle çizildi, bir onarım çizimi değildir. Dor ve İyon sütunları, saçaklık ve basamaklar ortak parçalardan kurulur.

### Parthenon

[Perseus kaydı](https://www.perseus.tufts.edu/hopper/artifact?name=Athens%2C+Parthenon&object=Building) stilobatı 30,88 × 69,50 m, 8 × 17 sütun, eksen aralığını 4,29 m (köşede 3,68 m), alt çapı 1,91 m, sütunu 10,43 m, saçaklığı 3,30 m (modelde 3,29 m) veriyor. Eksen 257°, −Z batı cephesi, +X kuzey kanadı. OSM'deki 21 parça üç basamağı, ayakta kalan saçaklığı ve hücre duvarlarını ayrı ayrı veriyor: saçaklık güneyde Z = −4,8 ile 17,2 arasında yok (1687 patlaması), batı alınlığı duruyor, batı iç duvarı 13 m. Oradaki dört kırık sütunun ve doğu iç revağının boyları, doğu alınlığının köşe parçaları yaklaşıktır.

Hazır modeller (31 Aralık 2026): Nick Gizelis 450.300 ve Kelly 180.100 üçgen (CC BY), POTATUS728 447.200 üçgen (CC BY-SA), renato.lt 52.500 üçgen (ücretli). Mint'in CC0 tapınağı 18.992 üçgen, ama oranı 1,6:1 ve gerçek plan değil. Çizilen yapı yakında 4.262, uzakta 933 üçgen.

### Erekhtheion

OSM izi (37,97211, 23,72648) eksen 355,4°. Ana gövde, batıya taşan kuzey revağı ve güneybatıdaki karyatidler bu izden geldi. Altı doğu sütunu, dört yarım sütunlu ve üç pencereli batı duvarı ve altı karyatid çizildi. Kuzey revağının zemini gövdeninkinden 3 m alçaktır. Güneydeki Eski Athena Tapınağı'nın alçak temel izi bina olarak çizilmez. Yükseklikler yaklaşıktır. Yakında 1.808, uzakta 312 üçgen.

### Propylaia ve Athena Nike

OSM izi 347°. Batıda ve doğuda altışar Dor sütunu, beş kapılı duvar, kuzeybatıda resim galerisi, güneybatıda küçük kanat, önde Agrippa kaidesi var. Nike tapınağı ortak eksenden 20° dönük, kendi burcunun üstündedir. Sütun boyları ve kırıkların dağılımı yaklaşıktır. Yakında 2.566, uzakta 759 üçgen.

### Hephaistos Tapınağı

[Perseus kaydı](https://www.perseus.tufts.edu/hopper/artifact?name=Athens%2C+Temple+of+Hephaistos&object=Building) 6 × 13 sütun, 5,71 m boy, 1,02 m çap ve 2,58 m aralık veriyor. Oradaki 38,24 m uzunluk sütun aralığıyla uyuşmuyor. Uzunluğu [31,78 m](https://en.wikipedia.org/wiki/Temple_of_Hephaestus) aldım, OSM'deki 32 m'lik alt basamak da bunu doğruluyor. Çatısı bugün de duruyor. Yakında 2.574, uzakta 510 üçgen.

## Capri ve Como

Denetimler `tests/world-landmark-italy-shores.test.mjs` içindedir.

### Faraglioni

Üç kayanın kıyı çizgileri OSM'den geldi. [Yükseklikler](https://it.wikipedia.org/wiki/Faraglioni_di_Capri) Terra 111 m, Mezzo 81 m, Fuori 104 m. Mezzo'nun içinden 58 m uzun, ortalama 13 m yüksek tünel geçer, modelde de açıktır, ama kayanın dış çizgisi yüzünden 66 m uzun, tepesi 21 m'dedir. Yamaçların kıvrımı, taşın renk kuşakları ve bitki örtüsü yaklaşıktır. Kayaların tabanı deniz yüzeyinin altına iner.

Hazır model (31 Aralık 2026): 3D Warehouse'daki "Faraglioni" 1.742 çokgendir, kaba kalıyor ve lisansı o sitenin kendi koşullarıdır. Çizilen kayalar yakında 8.317, uzakta 1.710 üçgen.

### Como Katedrali

OSM izi 55° eksende 3.928 m²'dir. Merkez kubbenin ekseni (45,811877, 9,0839031), +Z meydandaki batı cephesi, −Z apsistir. Üç eş apsisin üstü bakır yarım kubbedir. Nef, apsisler ve payandalar bu izden geldi, kuzeydeki Broletto ve belediye kulesi OSM'deki yerinde duruyor. [Kaynaklar](https://it.wikipedia.org/wiki/Duomo_di_Como) uzunluğu 87 m, kubbeyi 75 m veriyor, cephedeki sivri tepelik yaklaşık 45 m alındı. Pencerelerin ve heykel nişlerinin sayısı, nefin saçak ve mahya yüksekliği yaklaşıktır.

Hazır model (31 Aralık 2026): CGTrader'da cs3design'ın 3.372 çokgenlik modeli ücretlidir. Yeniden dağıtılabilen ücretsiz bir model bulamadım. Çizilen yapı yakında 4.986, uzakta 1.811 üçgen. Modelin batı cephesinden apsisin dışına uzunluğu 90 m'dir.

## São Paulo

MASP 6068-9295, diğer beş yapı 6069-9295 karesindedir. Yakın yapıların 240 m denetim çemberleri çakışırsa her değişen parçayı en yakın yapıya saydım. Altı yapının yerleşim, kesit ve boşluk testleri `tests/world-landmark-sao-paulo.test.mjs` içindedir.

Sé'nin meydanı arazi paketinde katedral merkezinden yaklaşık 5 m aşağıda. Basamaklar meydan kotunu birlikte izler, kapı çevresindeki düzeltme 16,05 m silmesinde sonlanır. Uzak modelde de iki haç, üç pencere dizisi, kemerler ve kasnak korunur. Korunan OSM parsellerine en yakın yerlerde Copan galerisi ve batı ucu, Farol'un eğik duvarı, Itália'nın güney saçakları ve Martinelli'nin arka çıkmalarını yaklaşık 0,3–0,7 m içeri aldım. Testte bu dört yapıda komşu taraftaki 13 sınır noktasını ve Itália'nın podyumunda 11 m kotundaki dikmeyi ayrıca denetledim.

### Catedral da Sé

[OSM ekseni](https://www.openstreetmap.org/#map=19/-23.551256/-46.634364) 203,7°. Meydana bakan 12 × 12 m'lik kulelerin merkezleri yaklaşık (±14,95, 46,25) m. Beş bina parçası içinde kuleler 92 m, orta hacim 40 m. Ana iz yaklaşık 46,2 × 111,6 m. [Başpiskoposluk](https://arquisp.org.br/igrejas/catedral-da-se/) 111 × 46 m plan ve kuleler hariç 65 m yükseklik veriyor. [Katedralin kuruluş dosyası](https://osaopaulo.org.br/wp-content/uploads/2024/09/Catedral-da-Se.pdf#page=3) ve [başpiskoposluk gazetesi](https://osaopaulo.org.br/sao-paulo/um-patrimonio-cultural-e-de-fe-no-coracao-da-cidade/) sekizgen kubbenin 27 m çapını, 62 m kotunu ve 92 m kuleleri belgeliyor. Paketteki 70 m kubbe etiketini 65 m'ye kadar çıkan fenerle değiştirdim.

[Kuşbakışı](https://commons.wikimedia.org/wiki/File:Vista_aérea_de_la_Catedral_metropolitana_de_São_Paulo_01.jpg), [yan cephe](https://commons.wikimedia.org/wiki/File:Catedral_se_lado.jpg) ve [meydandan görünüş](https://commons.wikimedia.org/wiki/File:Praça_da_se_01.jpg) üzerinden külahların dilimli tabanını, saçak oyuklarını, bakır kabuğu, sivri kemerleri, gülü, basamakları ve apsis kademelerini çizdim.

[Önden fotoğrafta](https://commons.wikimedia.org/wiki/File:Catedral_da_Sé_em_São_Paulo.jpg) ana gül pencerede on iki dairesel göz, alttaki kemerde beş küçük vitray ve iki sütunun ayırdığı üç kapı açıklığı görülüyor. Halkalar, çift kollar, orta dikmeler ve korkuluk için fotoğraf oranlarını kullandım. 8,84 m'lik gül çapı yaklaşık değerdir.

[Tecnowatt'ın uygulama dosyasında](https://composic.nyc3.cdn.digitaloceanspaces.com/2025/02/11/pn5vS7NSKb.pdf#page=21) 21–22. sayfalarda iki gece görünüşü ve 30° açılı, 3000 K projektörlerin açıklaması bulunuyor. Meydana bakan granit cepheyi daha güçlü, bakır külahları daha az aydınlattım. Bu sabit bir renk yorumudur. Uzak ve yakın modellerde çan açıklıkları karanlık, üstlerindeki küçük gözler aydınlık kalır.

### MASP, Avenida Paulista

[OSM kesiti](https://www.openstreetmap.org/#map=20/-23.5614993/-46.6559635) 44° eksende 71,5 × 30,2 m galeri, 8–22 m asılı hacim, 22–25 m arası iki kırmızı kiriş veriyor. Küçük kolonlar genel bina alan eşiğinin altında. [Müzenin açıklamasındaki](https://masp.org.br/acervo/obra/peca-de-conversa) 74 m açıklığı taşıyıcı eksenlerine uyguladım. [Müze tarihi](https://www.masp.org.br/index.php/sobre), [ziyaretçi belgesi](https://assets.masp.org.br/pdf/20250613_MBV_SITE_PT.pdf#page=1), [kırmızı çerçeveler](https://commons.wikimedia.org/wiki/File:Masp.jpg) ve [galeri fotoğrafı](https://commons.wikimedia.org/wiki/File:Museu_de_Arte_de_São_Paulo_%28MASP%29,_São_Paulo_%28SP%29.jpg) çift sıra cam panoları, yandaki merdiveni ve altından geçilen boşluğu gösteriyor.

### Edifício Copan

[OSM planında](https://www.openstreetmap.org/#map=19/-23.5465969/-46.6444673) kuzeye göre yaklaşık 119,2 × 78,2 m içinde kıvrılan cepheyi 17 kesitte örnekledim. Arka cephe eğriye dik yaklaşık 17,8 m ötede. Galeri 20 m. Bitişik sinemanın köşesi korunuyor. [Belediyenin yapı tarihi](https://todospelocentro.prefeitura.sp.gov.br/noticias/conheca-a-historia-do-edificio-residencial-mais-conhecido-da-cidade-de-sao-paulo-o-copan) ve [Instituto Pedra'nın cephe incelemesi](https://subvencao.prefeitura.sp.gov.br/documents/2-Plano-Urbanistico-COPAN.pdf#page=35) uyarınca paket yüksekliği 119 m yerine 115 m, 32 kat ve altı blok esas alındı. [Kule silueti](https://commons.wikimedia.org/wiki/File:Copan_ST.jpg) ve [kuzey güneş kırıcıları](https://commons.wikimedia.org/wiki/File:Copan_debaixo_e_frente.jpg) üzerinden yatay dilimleri, kesintileri ve güney cephesindeki dolaşım hacimlerini çizdim.

### Edifício Altino Arantes, Farol Santander

[OSM'nin 42° dönük çizgisinde](https://www.openstreetmap.org/#map=20/-23.5458002/-46.6341119) derinliği yaklaşık 46 m olan yamuk alt kütle ve 48, 108, 131 m kotları ölçüldü. [Farol Santander](https://www.farolsantander.com.br/sp/sobre-o-farol) 35 kat ve 161,22 m yüksekliği, [kurumun etkinlik dosyası](https://www.farolsantander.com.br/assets/sites/2/20240124200854/Manual-de-Eventos-Farol-Santander-2024.pdf#page=2) 11,7 m'lik fener ve 9 m direği açıklıyor. [Art Déco kademeleri](https://commons.wikimedia.org/wiki/File:Altino_Arantes_Building_%28cropped%29.jpg) ve [São Paulo eyalet bayrağı](https://commons.wikimedia.org/wiki/File:Bandeira_SP.jpg) pilastrlar, fener ızgarası ve dalgalı çizgili bayrak için görsel referans oldu.

### Edifício Itália

[OSM'de](https://www.openstreetmap.org/#map=20/-23.5455273/-46.6435714) 15° eksende 26,1 × 54,9 m kule, 15 m podyum ve 158–165 m çatı parçaları var. (0,3, 16,9) m'deki yerleştirme noktası kulenin çevresini dolaşan 40 m'lik ayrı bir binaya ait. Mekânsal maske bu komşuyu dışarıda bırakır. [Terraço Itália](https://terracoitalia.com.br/historia/) 165 m ve 46 kat veriyor. Ana kuledeki 168 m etiketi yerine bu yükseklikle aynı kottaki çatı parçalarını izledim. [Eyalet meclisinin anlatımı](https://www.al.sp.gov.br/noticia/?id=313140) ve [sokaktan fotoğraf](https://commons.wikimedia.org/wiki/File:Edifício_Itália-12151.jpg) oval uçlar, alüminyum kanatlar ve geriye çekilen restoran için kullanıldı.

### Edifício Martinelli

[OSM çevresi](https://www.openstreetmap.org/#map=20/-23.5455273/-46.6352222) 30° eksende yaklaşık 73 × 32 m, ana kütle 88 m. Dört çıkma, derin ışıklıklar ve bitişik parselin 41 m yüksekliğindeki köşesi korunuyor. [Şehircilik birimi](https://prefeitura.sp.gov.br/web/sp_urbanismo/w/325229) ile [belediyenin gözlem terası dosyasındaki](https://subvencao.prefeitura.sp.gov.br/documents/4-Plano-Urbanistico-Tokyo.pdf#page=2) 105 m tepeyi esas aldım. [Diğer belediye envanterinde](https://gestaourbana.prefeitura.sp.gov.br/wp-content/uploads/2022/11/Web_Ficha-dos-Edif%C3%ADcios-REV2022.pdf#page=535) geçen 130 m ile çelişiyor. Üst evin kesiti yaklaşık. [Cephe fotoğrafı](https://commons.wikimedia.org/wiki/File:Edifício_Martinelli,_São_Paulo_%280001_103%29.jpg) ve [uzak görünüş](https://commons.wikimedia.org/wiki/File:Edifício_Martinelli_seen_behind_trees,_São_Paulo.jpg) pembe kanatlar, beyaz kemerler ve saçak ritmini gösteriyor.

## Londra

Yeni çizimlerin kesitleri `tests/world-landmark-london.test.mjs` ile doğrulanır. Mevcut Elizabeth Tower modeli aynı konumda korunur.

### Buckingham Sarayı ve Victoria Anıtı

[OSM izinde](https://www.openstreetmap.org/#map=18/51.50130/-0.14191) saray 16 parçadan oluşur, anıtla birlikte 19 parça tek modelde birleşir. The Mall'a bakan cephenin ekseni 56,55°. Ölçü noktası doğu kanadının ortasıdır. [Kraliyet Ailesi'nin sitesi](https://www.royal.uk/royal-residences-buckingham-palace) sarayı 108 m cephe, iç avluyla birlikte 120 m derinlik ve 24 m yükseklik olarak veriyor. Korkuluk üstünü 24,4 m, ortadaki alınlık bloğunu 27 m yaptım.

Ön cephede 3 + 7 + 3 + 7 + 3 pencere ekseni, balkon, köşe ve orta alınlıklar var. [Ön cephe](https://commons.wikimedia.org/wiki/File:06_2023_East_Front_of_Buckingham_Palace_IMG_7525.jpg), [avlu ve çatılar](https://commons.wikimedia.org/wiki/File:Aerial_View_of_Buckingham_Palace_structure_2016.jpg) ve [bahçe cephesi](https://commons.wikimedia.org/wiki/File:Buckingham_Palace_-_51369627778.jpg) fotoğraflarını izledim. Açık gri Portland taşı ön kanadı, bal rengi Bath taşı eski kanatları ayırır. Avlu ve yan kanatların pencere sayısı, bacalar ve alçak ek yapılar yaklaşık. Bayrak direği boştur.

[Victoria Anıtı](https://www.royalparks.org.uk/visit/parks/st-jamess-park/monuments) 25 m. Mermer kaide, dört yüzdeki oturan figürler ve altın kaplama Zafer heykeli sadeleştirilmiş kütlelerdir. Arazi bu yönde alçaldığı için anıt kendi zemin yüksekliğini ayrıca izler.

### Tower Bridge

[OSM](https://www.openstreetmap.org/#map=18/51.50554/-0.07534) ekseni 22,65°. İki ana kule, ırmak ayakları, kıyı kuleleri, kapaklar ve yaya geçitleri 27 parçadan tek modele döner. Ölçü noktası nehrin ortasındadır ve sıfır kotu su yüzeyidir. Kendi yolu olduğu için genel köprü üreticisi bu geçişte çalışmaz. Yol iki uçta ışıklı kavşaklara kadar iner ve arazideki yola bağlanır.

[Köprünün kendi sitesi](https://www.towerbridge.org.uk/stories/top-facts-of-tower-bridge) altın tepelikleri yol üstünden yaklaşık 63 m, [yaya geçitlerini](https://www.towerbridge.org.uk/explore-inside) nehirden 42-43,5 m ve yoldan 33,5 m yüksekte veriyor. Yaygın olarak yazılan 65 m kule boyu ile OSM kotu bununla çelişiyor. [Yandan çekilmiş fotoğraflardaki](https://commons.wikimedia.org/wiki/File:Puente_de_la_Torre,_Londres,_Inglaterra,_2014-08-11,_DD_092.JPG) oran 63 m'yi desteklediği için sudan 71,8 m'yi kullandım. Plan ölçülerini OSM ve CC0 lisanslı [3dmr-landmarks](https://github.com/ysimonx/3dmr-landmarks) betiğiyle karşılaştırdım. Zincirin alt mafsalı da bu betikten.

[Kıyı kulesi ve zincir mafsalı](https://commons.wikimedia.org/wiki/File:London,_Tower_Bridge_--_2016_--_4772.jpg), [yol tarafı](https://commons.wikimedia.org/wiki/File:Approaching_the_Tower_Bridge.jpg) ve [ayaklar](https://commons.wikimedia.org/wiki/File:London_MMB_K2_Tower_Bridge.jpg) fotoğraflarını izledim. Askı ve kafes sayısı azaltıldı, ince elemanlar uzaktan okunması için kalınlaştırıldı. Kapaklar kapalı ve sabittir.

### Westminster Sarayı

[OSM 7,2° eksenindeki](https://www.openstreetmap.org/#map=18/51.49945/-0.12456) 141 parça tek modelde birleşir. Elizabeth Tower ayrı modeldir ve yerinde kalır. Model, saat kulesiyle aynı zemine oturması için ölçü noktasındaki araziden 3 m aşağıdadır. Parlamentonun sitesi [Victoria Tower için 98,5 m](https://www.parliament.uk/about/living-heritage/building/palace/architecture/palacestructure/victoria-tower/), [Central Tower için 91,4 m](https://www.parliament.uk/about/living-heritage/building/palace/architecture/palacestructure/towers-of-parliament/) ve [yaklaşık 300 m uzunluk](https://www.parliament.uk/about/living-heritage/building/palace/architecture/the-palace-today/) veriyor. OSM'deki 89 ve 78 m kule kotları yerine bu yükseklikleri kullandım. İki uç cephe arası 266 m'dir. 300 m'ye saat kulesiyle ulaşılır.

Nehir cephesinde 13 + 12 + 13 pencere ekseni, iki ara kule ve ikişer kuleli uç pavyonlar bulunur. Westminster Hall ile St Stephen's Hall ızgaradan yaklaşık üç derece ayrılır. [Nehir ve çatılar](https://commons.wikimedia.org/wiki/File:Houses_of_Parliament_2026-07-08.jpg), [London Eye'dan görünüş](https://commons.wikimedia.org/wiki/File:2024--15_September--_Palace_of_Westminster_from_the_London_Eye.jpg), [Central Tower](https://commons.wikimedia.org/wiki/File:Palace_of_Westminster_-_Central_Tower_-_From_dome_on_Methodist_Central_Hall.jpg) ve [batı cephesi](https://commons.wikimedia.org/wiki/File:2024--15_September--Exterior_Palace_of_Westminster.jpg) fotoğraflarını izledim. Kule içindeki kademeler, küçük havalandırma kuleleri, pencere sayıları ve avlu içi çatılar yaklaşık. Bayrak direği boştur.

### Westminster Abbey

OSM'nin 64 parçası tek modelde birleşir, eksen 95,1°. Bunların altısı kuzeydeki St Margaret's kilisesidir: planı, 16 m nefi ve kulesi OSM'den (korkuluk 28,6 m, külahlar 33 m), sivri pencereleri ve kule külahları sadeleştirilmiş çizimdir. Kilisenin [ölçü listesi](https://www.westminster-abbey.org/media/lnbl3alq/abbey-dimensions-for-web.pdf) batı kuleleri için 68 m, Lady Chapel kuleleri için 30,9 m, dıştan toplam uzunluk için 161,5 m verir; model OSM planını izler ve 156,8 m'dir. Çatı kotları OSM'dendir. Tek akrepli saat [kuzeybatı kulesindedir](https://www.westminster-abbey.org/history/explore-our-history/architecture). Avlu ve Deanery OSM kütlesi olarak kalır. Pencere bölmeleri, uçan payanda sayısı ve kapı süsleri sadeleştirilmiştir.

### White Tower

Londra Kulesi'nin ana kulesi [OSM](https://www.openstreetmap.org/#map=19/51.50808/-0.07609) eksenine göre 6° döner, 11 parçanın yerini alır. [Historic England](https://historicengland.org.uk/listing/the-list/list-entry/1002061) planı 36 × 32,5 m, [ICOMOS raporu](https://whc.unesco.org/document/153569) yüksekliği 27 m'nin biraz üstünde verir, modelin mazgalları 26,6 m'de biter. Köşe kuleleri 33,4 m, rüzgâr gülleri 42,9 m'dir ve bu iki ölçü yaklaşıktır. Kuzeydoğu kulesi yuvarlak, öteki üçü karedir. Güneydoğuda St John şapelinin apsisi taşar. Yuvarlak kemerli pencereler, düz payandalar, mazgallar ve kurşun külahlar sadeleştirilmiştir. Surlar ile Waterloo Block ülke setinin `castle` ve `stone` kayıtlarıyla OSM kütlesi olarak kalır.

### London Eye

[OSM 8186-5448](https://www.openstreetmap.org/#map=19/51.50334/-0.1196748) içinde eksen 277,3°. Nehre doğru çıkan yatay milin kotu 69 m. Çemberin iki dış çelik hattı yaklaşık 7,7 m aralıklı, iç hattının yarıçapı 54,8 m. Kabinler yaklaşık 8,2 × 4 m. A ayakları (±12,6, 36,5) m, gergi ankrajları (±6, 52) m çevresinde. 204 ayrı bina parçası tek modelde birleşir. Bitişik satış yapısı ve yaya yolu aynı yerde kalır.

[İşletme](https://www.londoneye.com/about-us/history/) ile [tasarımcı Marks Barfield](https://marksbarfield.com/projects/london-eye/) 120 m tekerlek, 32 dış kabin ve 135 m toplam yüksekliği tanımlıyor. Bu nedenle bazı kabin parçalarındaki 137 m etiketi yerine 135 m üst sınırını kullandım. [Mühendislik açıklaması](https://www.ingenia.org.uk/articles/the-wheel-the-british-airways-london-eye/) ve [IEEE öğretim çizelgesine](https://ieee-ac.org/TISP/pdf/buildabigwheel.pdf#page=6) göre çember, üçgen kesitli 64 kiriş bölümü, 64 ana askı ve 16 döndürme kablosundan oluşur. [Havadan yerleşim](https://commons.wikimedia.org/wiki/File:Aerial_view_of_the_London_Eye._MOD_45146076.jpg), [mil](https://commons.wikimedia.org/wiki/File:Hub_of_the_Eye_-_geograph.org.uk_-_1409599.jpg) ve [kabin](https://commons.wikimedia.org/wiki/File:Eye_Pod_1.jpg) fotoğraflarını inceledim. İnce askılar uzak görüşte okunması için kalınlaştırıldı. Tekerlek sabittir.

### The Shard

[İstasyon tarafındaki OSM sınırında](https://www.openstreetmap.org/#map=20/51.5045405/-0.0859304) 14 m çatı ile 310 m ve 252 m cam kanatları arasında iki köşe var. Yerel (16,4, −23,4) ve (17,5, −26,7) m ölçülerini izledim. Çatıya girmemek için kısa bir düşey dönüşle camı yarım metre kadar içeri aldım. Lobi dikmeleri 1,14 m'lik taban üstünde başlar. İstasyon çatısında üç nokta, her iki komşu cephede zemin kesiti denetlendi.

[OSM 8188-5448](https://www.openstreetmap.org/#map=19/51.5044653/-0.0865085) içinde dokuz kütle, yaklaşık 68 × 73 m düzensiz taban ve 235, 252, 254, 260, 290 ve 310 m bitiş seviyeleri var. Eksen 0°. Tren istasyonu çatısı ve 70–74 m bitişik parçalar maskeye girmez. [Kule yönetimi](https://www.the-shard.com/about/) 309,6 m verir. [Renzo Piano Building Workshop](https://www.rpbw.com/project/the-shard-london-bridge-tower) ile [yapının tasarım sayfası](https://www.the-shard.com/about/vision) sekiz eğik cam düzlemi, aralarındaki açıklıklar ve yaklaşık 240 m seyir kotunu anlatır. [Cam yüzeyler](https://commons.wikimedia.org/wiki/File:Shard_from_Great_Tower_Street.jpg), [çelik tepe](https://commons.wikimedia.org/wiki/File:ShardRadiatorFloors.jpg) ve [gece ışıkları](https://commons.wikimedia.org/wiki/File:The_Shard_at_sunset_2017_%28cropped%29.jpg) üzerinden üstte ayrılan kanatları ve iç platformları çizdim.

### 30 St Mary Axe, The Gherkin

[OSM 8188-5447](https://www.openstreetmap.org/#map=19/51.514475/-0.0803321) altı eş merkezli parçada 0, 8, 20, 37, 53 ve 70 m seviyelerinde yaklaşık 49,7–56,8 m çap veriyor. Üst sınır 180 m. Çevresel başlangıç açısı 0°. [Foster + Partners](https://www.fosterandpartners.com/news/30-st-mary-axe-awarded-major-prize-at-mipim) ve [çelik tasarım ekibinin teknik yazısı](https://www.newsteelconstruction.com/wp/new-building-for-swiss-re/) altı ışıklığın kat başına 5° dönüşünü ve üstte küçülen kesiti açıklıyor. [Çelik ağ](https://commons.wikimedia.org/wiki/File:Grand-gherkin-of-the-skies.jpg) ve [Leadenhall Street görünüşü](https://commons.wikimedia.org/wiki/File:30_St_Mary_Axe_from_Leadenhall_Street.jpg) kullanıldı. En geniş kottan sonraki eğri, elmas cam örgü ve tepe kesitleri görsel yaklaşımdır.

### St Paul’s Katedrali

[OSM 8187-5447](https://www.openstreetmap.org/#map=19/51.5137871/-0.098311) üzerinde 84° yönünde 42 kütle, batı kulelerinde yaklaşık 13,9 m kenar, 41, 52, 61, 65 m kademeleri ve kubbe çevresinde 41,7 m çap ölçüldü. Batıda yerel Z = 86–98 m arasında basamaklar ulaşım katmanındadır. [City of London ölçüm tablosunda](https://www.cityoflondon.gov.uk/assets/Services-Environment/planning-protected-views-tall-buildings-st-pauls-heights-study-part-1-2015.pdf#page=9) merdivenli boy 169,2 m, enine gövde 75 m, ana çatı 36 m, sütun tabanı 42 m, kubbe 65,5–84,8 m ve haç tepesi 111,6 m. İki yan girişin yarım daireli revakları gövde genişliğinin dışına taşar. OSM kütleleri fenerin 102 m kotunda sonlanır.

[Katedral planı](https://www.stpauls.co.uk/explore-our-map), [Wren'in kubbe tasarım belgeleri](https://www.stpauls.co.uk/5-designs-for-dome-c-1685-1710) ve [batı cephesi incelemesi](https://www.stpauls.co.uk/3-upper-elevations-and-west-end-c-1685) üzerinden 32 sütunlu çevreyi, dört aralıkta bir payandayı ve çift sütun düzenini çizdim. [Saat bakım ekibi](https://smithofderby.com/wp-content/uploads/2024/07/St-Pauls-Cathedral-London.pdf#page=1) 5,4 m çaplı üç kadranı doğruluyor. [Güneyden görünüş](https://commons.wikimedia.org/wiki/File:St_Pauls_aerial_%28cropped%29.jpg), [batı kuleleri](https://commons.wikimedia.org/wiki/File:St_Pauls_Cathedral_from_West_-_Feb_2007.jpg) ve [giriş](https://commons.wikimedia.org/wiki/File:St_Pauls_Cathedral_West_Front.jpg) kemer, kurşun dilimler ve taş rengi için referans oldu.

## Roma

Üç yapının ve meydanın ölçüleri `tests/world-landmark-rome.test.mjs` ile denetlenir. Hazır üç boyutlu model aramasının sonucu [yöresel bina setleri belgesindedir](world-regional-sets.md). Uygun lisanslı ve oyunun üçgen bütçesine sığan bir model bulunamadığı için dördü de elle çizildi.

### Kolezyum

[OSM 8760-6088](https://www.openstreetmap.org/#map=18/41.8901877/12.4923191) içindeki 49 m'lik dış halkaya elips oturttum. Yarı eksenler 93,7 × 78,6 m, uzun eksen yatayla 21° yapıyor. [Yapının sayıları](https://the-colosseum.net/wp/en/numbers/) 188 × 156 m dış ölçü, 48,5 m yükseklik, her katta 80 kemer, 4,20 m kemer genişliği, zeminde 7,05 m ve üst katlarda 6,45 m kemer yüksekliği veriyor. Dış halkanın ayakta kalan 31 kemeri kuzeydedir. Doğudaki tuğla ve batıdaki kademeli destek duvarı bu parçayı kapatır. Güneyde ikinci halka görünür. Bu halkanın kırık üst kenarı, oturma sırası duvarları ve arenanın altındaki koridorlar görsel yaklaşımdır. Oyun zemini çukur açmadığı için bodrum tabanı gerçekte olduğu gibi aşağıda değil, arazinin 1,2 m üstündedir. Arena için kaynaklar 76 ile 87,5 m arasında uzunluk veriyor, model 84 × 52 m kullanır.

### San Pietro Bazilikası

[OSM 8758-6087 ve 8758-6088](https://www.openstreetmap.org/#map=18/41.9021555/12.4533726) planını kubbe eksenine göre bakışımlı çizdim. Batı apsisi 81 m geride, cephe 136 m ileridedir. [Vatikan'ın cephe sayfası](https://www.vatican.va/content/vatican/en/ra/facciata-basilica.html) 116 m genişlik ve heykelsiz 45,50 m yükseklik, [kubbe sayfası](https://www.vatican.va/content/vatican/en/ra/cupolone-lanterna.html) 58,90 m dış çap ve sokaktan haça 133,30 m verir. Yaygın kaynaklarda ve OSM'de tepe 136,6–137 m'dir. Model oyun zemininden 136,6 m'yi kullanır. İki küçük kubbenin 54 m üstündeki bölümü, kaburgalar, çatı pencereleri ve heykeller görsel yaklaşımdır. OSM batıda da iki kütle verir, bunlar alçak çatı olarak çizildi.

### San Pietro Meydanı

Meydan dikilitaşın çevresinde ayrı bir konumdur, böylece kendi üçgen bütçesini ve zeminini kullanır. [Vatikan'ın sütunlu yol sayfası](https://www.vatican.va/content/vatican/en/ra/colonnato-statue-santi.html) dört sırada 284 sütun, 88 ayak ve 140 heykel sayar. OSM halkalarından iki kol için 65 ve 85,4 m yarıçap, dikilitaştan 32,8 m kuzeyde ve güneyde merkez ölçtüm. Model her kolda 36 × 4 sütun taşır, 140 heykelin 90'ını çizer: 70'i kolların iç kenarında, 20'si koridorlarda. [Dikilitaş](https://www.openstreetmap.org/way/799694267), [Maderno](https://www.openstreetmap.org/way/244928138) ve [Bernini çeşmesi](https://www.openstreetmap.org/way/244928574) OSM konumlarındadır. [Çeşme sayfası](https://www.vatican.va/content/vatican/en/ra/fontana-destra.html) havuz için 30 m, üst tekne için 16 m çevre verir, yarıçaplar buna göre 5 ve 2,55 m'dir. Kaide ve haçla 41 m tepe, kolların beşik çatısı ve uç alınlıkları yaklaşıktır. Kollar açık meydanın kotuna oturur. Yükseklik verisi binaları ve ağaçları da içerdiği için arkada arazi yükselir: kuzey kolunda sütunların en çok 5,5 m'si iç sırada, 8,4 m'si dış sırada toprağın altında kalır, aynı kolun doğu ucu yaklaşık 3,5 m açıkta durur.

### Pantheon

[OSM 8759-6088](https://www.openstreetmap.org/#map=19/41.898555/12.4768342) göz merkezinden 27,7 m gövde ve 29,1 m saçak yarıçapı, 29–36 m arasında yedi basamak ve 44 m tepe verir. Eksen 356,5°. [İç çap ve yükseklik 43,3 m](https://en.wikipedia.org/wiki/Pantheon,_Rome). Göz için kaynaklar 7,8 ile 9 m arasında değişir, model 8,8 m açıklığı gerçek bir kuyu olarak bırakır. Önde 8, arkada iki sırada dörder olmak üzere [16 granit sütun](https://en.wikipedia.org/wiki/Pantheon,_Rome) vardır. Tuğla kemer izleri ve frizdeki harf çizgileri görsel yaklaşımdır.

## Berlin, Amsterdam, Brüksel ve Prag

Eksenler, OpenFreeMap 20261227 paketindeki OSM duvarlarına oturtuldu. Konum, eksen ve maske değerleri
`game-landmark-sites.js` içindedir. `tests/world-landmark-{berlin,amsterdam,brussels,prague}.test.mjs` on dokuz simgenin yüksekliğini,
açık geçitlerini, üçgen bütçesini ve gece ışığını iki ayrıntı düzeyinde denetler. Aşağıda kaynağı yazılmayan ara kot
ve süslemeler görsel yaklaşımdır.

### Berlin

- **Brandenburg Kapısı**: 12 sütun (çap 1,73 m, boy 13,5 m), orta geçit 5,65 m, yan geçitler 3,8 m, kapı 20,3 m, atlı
  arabayla 26 m. Bu ölçüler [ysimonx/3dmr-landmarks](https://github.com/ysimonx/3dmr-landmarks) deposundaki CC0
  [`world/bg_modele.py`](https://github.com/ysimonx/3dmr-landmarks/blob/main/world/bg_modele.py) betiğinden okundu, betiğin kendisi kullanılmadı. Atlı araba kente, doğuya bakar.
- **Reichstag**: [OSM](https://www.openstreetmap.org/#map=18/52.5186/13.3761) dış izi 103,8 × 137,6 m, cam kubbe yarıçapı 18,7 m ve kotu 25–48 m, dört köşe
  kulesi 42 m. Kaburgalarıyla çizilen kubbe 19,2 m yarıçapa ve 24,4–47,9 m arasına oturur. İki avlu 28 × 15,6 m'dir.
- **Televizyon kulesi**: 368,03 m, küre çapı 32 m, küre ortası 212 m, seyir katı 203,78 m, kafe 207,53 m, gövde 250 m,
  anten 118 m ([Structurae](https://structurae.net/de/bauwerke/berliner-fernsehturm)). OSM küreyi 205–235 m
  arasında gösterir, yayımlanan ölçü esas alındı. Ayaktaki pavyonlar haritadan gelir.
- **Berlin Katedrali**: haça kadar 98 m. Kasnak, küçük kubbe ve ön kule kotları fotoğraf oranıdır.
- **Zafer Sütunu**: 67 m, heykel 8,3 m, kaide OSM'de 25,3 m, çizimde alt sıra 23 m, gövde 21,4 m.
  Seyir terası çizimde 54 m, gerçekte 50,7 m'dir. Heykel batıya bakar
  ([visitBerlin](https://www.visitberlin.de/de/siegessaeule),
  [Bundestag](https://webarchiv.bundestag.de/archive/2013/0118/dokumente/analysen/2011/Siegessaeule.pdf),
  [Vikipedi](https://de.wikipedia.org/wiki/Siegess%C3%A4ule_(Berlin))).

### Amsterdam

- **Rijksmuseum** ([OSM](https://www.openstreetmap.org/#map=18/52.35995/4.8852)), **Kraliyet Sarayı** ([OSM](https://www.openstreetmap.org/#map=18/52.37314/4.89134)): planlar ve ana kotlar
  OSM parçalarından alındı.
- **Westerkerk**: kule 87 m ([Vikipedi](https://en.wikipedia.org/wiki/Westerkerk)).
- **Centraal**: cephe OSM'de yaklaşık 306 m. Doğu kulesinde saat, batı kulesinde rüzgâr gülü vardır
  ([A View On Cities](https://aviewoncities.com/amsterdam/central-station)). Peron çatılarının 21–25 m yüksekliği
  tahmindir.

### Brüksel

- **Atomium**: dokuz küre (çap 18 m), 3,3 m tüpler, küreler arasında 29 m, toplam 102 m, alt pavyon 26 m
  ([Atomium](https://atomium.be/the_atomium_in_figures)). Merkezler köşesi üstünde duran 47 m kenarlı bir küpe
  oturur. Tepedeki direk 104 m'ye çıkar.
- **Belediye Sarayı**: kule Aziz Mikail heykeliyle 96 m
  ([Vikipedi](https://en.wikipedia.org/wiki/Brussels_Town_Hall)). Solunda on, sağında altı açıklık vardır, kule cephenin ortasında değildir.
- **Cinquantenaire**: 45 m ([Structurae](https://structurae.net/en/structures/arcades-du-cinquantenaire)). OSM planı
  40,4 m, kaynaklar yaklaşık 30 m genişlik verir, OSM kullanıldı. Atlı araba kente bakar
  ([fotoğraf](https://commons.wikimedia.org/wiki/File:Arcade_du_Cinquantenaire_(DSCF7405).jpg)). Güneydeki salon Autoworld'dür.
- **Koekelberg Bazilikası**: 89 m, kubbe çapı 31–33 m. Uzunluk kaynakta 164,5 m
  ([Vikipedi](https://en.wikipedia.org/wiki/Basilica_of_the_Sacred_Heart,_Brussels)), OSM'de 155 m, OSM kullanıldı. Haç çizimde 92 m'ye çıkar.
- **Adalet Sarayı**: yaklaşık 160 × 150 m, kubbe 104 m
  ([Brüksel miras kurumu](https://patrimoine.brussels/liens/publications-numeriques/e-books/bvah/31-palais-de-justice)).
  OSM haçla 116 m yazar, çizimde en üst nokta 105 m'dir.

### Prag

- **Aziz Vitus**: uzunluk 124 m, çapraz kol 60 m, büyük kule 96,6 m, batı kuleleri 82 m
  ([Deník](https://prazsky.denik.cz/zpravy-region/chram20090626/), [ESTAV](https://www.estav.cz/cz/8028)).
  Yan şapeller çizimde eksenden 18 m, OSM'de yaklaşık 21,9 m uzanır.
- **Karl Köprüsü**: 515,76 m, genişlik 9,5 m, 16 kemer ([Structurae](https://structurae.net/en/structures/charles-bridge)).
  Kule yükseklikleri OSM'den, tabliyenin nehirden yüksekliği tahmindir. Oyunun arazisi Kampa'dan sonra gerçek
  kıyıdan daha yükseğe, nehrin 15 m üstüne çıkar: batı ucunda tabliye ve kapı kuleleri onunla birlikte yükselir.
- **Týn Kilisesi**: iki kule 80 m ([Vikipedi](https://en.wikipedia.org/wiki/Church_of_Our_Lady_before_T%C3%BDn)).
  **Eski Şehir Belediye Sarayı**: kule 69,5 m ([Vikipedi](https://cs.wikipedia.org/wiki/Starom%C4%9Bstsk%C3%A1_radnice)).
- **Žižkov kulesi**: 216 m, tüpler 134 m, çapları 6,4 ve 4,8 m, kabinler 66 ve 93 m
  ([Prague.eu](https://prague.eu/cs/objevujte/prague-tv-tower-zizkov-television-tower/)).

## Viyana, Budapeşte, Varşova, Kopenhag, Stockholm ve Moskova

Yöntem yukarıdakiyle aynıdır: eksen ve planlar OpenFreeMap 20261227 paketindeki OSM duvarlarından ölçüldü, konum ve
maske değerleri `game-landmark-sites.js` içindedir. `tests/world-landmark-{vienna,budapest,warsaw,copenhagen,stockholm,moscow}.test.mjs`
yirmi sekiz simgenin yüksekliğini, ana çatı kotlarını, üçgen bütçesini ve gece ışığını iki ayrıntı düzeyinde denetler.
`tests/world-landmark-towers.test.mjs` kulelerin enlem ve boylamını OSM parçalarıyla karşılaştırır.
Kaynağı yazılmayan ölçü OSM'den, süslemeler fotoğraf oranıdır.

Oyunun yükseklik verisi büyük binaları tümsek olarak içerir, bu yüzden arazi simgenin altında düz değildir. Yirmi
sekiz simgenin çevresindeki arazi oyunda ölçüldü. `skirtM` yazan kayıtlarda çizimin −4 m ve altındaki temelleri bu
derinliğe iner ve yamaçta açık kalmaz. Budapeşte Parlamentosu altındaki tümsek kadar indirilir (`sinkM: 10`), Varşova'daki Kültür ve Bilim Sarayı da 8 m,
Stephansdom kapısı gömülmesin diye 4 m yükseltilir. Testler yükseklikleri binanın kendi zemininden sayar.

### Viyana

- **Stephansdom**: güney kulesi 136,4 m ([austria.info](https://www.austria.info/en-gb/locations/st-stephens-cathedral/)).
- **Schönbrunn**: ana yapı 175 m geniş, yan kanatlar haritadan gelir.
- **Karlskirche**: haça kadar 72 m, yaygın değerdir, resmî kaynağı bulunamadı.
- **Belediye Sarayı**: kule 97,9 m, Rathausmann ile 104,3 m ([Viyana Belediyesi](https://www.wien.gv.at/en/administration/city-hall-rathausmann)). Çizimin tepesi 104,3 m'dir.
- **Riesenrad**: 64,75 m ([wien.info](https://www.wien.info/en/sightseeing/sights/giant-ferris-wheel-fun-facts-347044)).

### Budapeşte

- **Parlamento**: 268 × 123 m ([Vikipedi](https://en.wikipedia.org/wiki/Hungarian_Parliament_Building)), kubbe 96 m ([Parlamento](https://www.parlament.hu/en/web/visitors/house-of-parliament)). Parlamento nehir kanadına 271 m der.
- **Buda Kalesi**: kubbe 62 m, kaynaksız yaygın değerdir.
- **Zincirli Köprü**: 375 m ([Structurae](https://structurae.net/en/structures/szechenyi-chain-bridge)). Tabliyenin nehirden yüksekliği tahmindir.
- **Aziz İstvan Bazilikası**: 96 m ([We Love Budapest](https://welovebudapest.com/en/toplist/2015/11/02/the-top-10-tallest-buildings-of-budapest)).
- **Matthias Kilisesi**: kule 78,16 m ([Daily News Hungary](https://dailynewshungary.com/photos-on-top-of-the-buda-castle-and-inside-the-matthias-church/)), çizim tepe süsüyle 80 m'dir.

### Varşova

- **Kültür ve Bilim Sarayı**: 237 m ([saray](https://pkin.pl/en/trivia/), [Vikipedi](https://en.wikipedia.org/wiki/Palace_of_Culture_and_Science)).
- **Kraliyet Şatosu**: saat kulesi 60 m, batı kanadı 90 m ([Vikipedi](https://en.wikipedia.org/wiki/Royal_Castle,_Warsaw)).
- **Ulusal Stadyum**: çatı açıklığı 240 × 270 m, iğne sahadan 100 m yukarıda ([StadiumDB](https://stadiumdb.com/stadiums/pol/stadion_narodowy)).

### Kopenhag

- **Christiansborg**: kule 106 m ([Folketing](https://www.thedanishparliament.dk/en/the-tower/the-history)).
- **Mermer Kilise**: 79 m ([Lex](https://lex.dk/Frederikskirken)), kubbe açıklığı 31 m ([kilise](https://www.marmorkirken.dk/history)). TV2 Kosmopol 76 m yazar.
- **Kurtarıcımız Kilisesi**: 90 m, dıştaki merdiven dört tur döner ([Vikipedi](https://en.wikipedia.org/wiki/Church_of_Our_Saviour,_Copenhagen)).
- **Rosenborg**: büyük kule 47 m, fotoğraftan tahmindir.

### Stockholm

- **Belediye Sarayı**: kule 106 m ([Visit Stockholm](https://www.visitstockholm.com/see--do/attractions/the-city-hall/)).
- **Kraliyet Sarayı**: avlulu ana kütle 115 × 120 m, OSM taban izinden ölçüldü.
- **Riddarholmen Kilisesi**: 86,6 m ([Skyscraper Center](https://www.skyscrapercenter.com/building/riddarholmen-church/46002)).
- **Avicii Arena**: küre çapı 110 m, yükseklik 85 m ([Lex](https://lex.dk/Stockholms_arkitektur_og_museer), [Manchester History](https://manchesterhistory.net/architecture/1980/globe.html)). Tepedeki fener çizimi 86,2 m'ye çıkarır. SkyView rayı OSM'deki girişine göre 256° yönündedir.

### Moskova

- **Aziz Vasil Katedrali**: kaynaklar 47,5 m ([Structurae](https://structurae.net/en/structures/saint-basil-s-cathedral)), OSM 65–67 m verir. Çizim OSM'ye uyar, 65 m'dir. Kubbelerin renkleri fotoğraflardan alındı.
- **Kremlin duvarı**: Kızıl Meydan yüzü, [Kremlin müzesinin yapı listesi](https://kremlin-architectural-ensemble.kreml.ru/en-Us/architecture). Spasskaya kulesi 71 m ([Vikipedi](https://en.wikipedia.org/wiki/Spasskaya_Tower)); Nikolskaya (70,4 m), Senato (34,3 m) ve Köşe Cephaneliği (60,2 m) kotları doğrulanmadı.
- **Kremlin katedralleri**: Büyük İvan çan kulesi 81 m ([Fodor's](https://fodors.fodors.com/world/europe/russia/moscow/things-to-do/sights/reviews/ivan-the-great-bell-tower-154646) seksen metre der).
- **Kurtarıcı İsa Katedrali**: 103,4 m ([Vikipedi](https://en.wikipedia.org/wiki/Cathedral_of_Christ_the_Saviour)).
- **Bolşoy**: kotlar OSM bina parçalarından alındı, resmî yükseklik kaynağı bulunamadı. Çizimde atlı araba 39,4 m'ye çıkar.
- **Moskova Üniversitesi**: 240 m, **Ostankino**: 540 m ([Skyscraper Center](https://www.skyscrapercenter.com/moscow/ostankino-tower/9387/)).

## Lizbon, Marsilya ve Fransa Rivierası

Yöntem yukarıdakiyle aynıdır: eksen ve planlar OpenFreeMap 20261227 paketindeki OSM duvarlarından ölçüldü, konum ve maske
değerleri `game-landmark-sites.js` içindedir. `tests/world-landmark-{lisbon,riviera}.test.mjs` on üç simgenin yüksekliğini, ana
kotlarını, üçgen bütçesini ve gece ışığını iki ayrıntı düzeyinde denetler. Kaynağı yazılmayan ölçü OSM'den, süslemeler fotoğraf oranıdır.
Yerel sahnede ayrıntılı yükseklik karoları bulunmadığı için arazi, oyunun da kullandığı Copernicus GLO-90 karolarından ölçüldü.
`sinkM` ve `skirtM` bu ölçüden gelir. Ticaret Meydanı'nın dört yanı ve heykeli kendi zeminlerine ayrı ayrı oturur.

Hazır modeller (31 Aralık 2026, Sketchfab): Belém Kulesi için CC BY lisanslı en küçük model 14.447 üçgen (leesersjark), Notre-Dame
de la Garde için 20.297 (ishan.bs2015), Cristo Rei için 14.563 üçgendir (six1fivemedia). Yakın bütçe 12.000'dir ve üçünün de uzak
düzeyi yoktur. La Major'un CC BY modeli yapay zekâ üretimi ve 3.280.396 üçgendir. Öbür dokuz yapı için yeniden dağıtılabilen bir
model bulamadım. Bu yüzden hepsi koddan kuruldu.

### Lizbon

- **Belém Kulesi**: mazgallara kadar 30 m, köşe kulecikleriyle 32 m (fotoğraf oranı), altıgen burç ([Vikipedi](https://en.wikipedia.org/wiki/Bel%C3%A9m_Tower)).
- **Jerónimos Manastırı**: güney kapısı 32 × 12 m, avlu 55 × 55 m ([Vikipedi](https://en.wikipedia.org/wiki/Jer%C3%B3nimos_Monastery)), kilise yaklaşık 70 × 40 m ([yapısal inceleme](https://core.ac.uk/download/55604419.pdf)). Kulenin 50 m'si haritadandır. Batı ucundaki iki sivri kulenin 31 m'si fotoğraf oranıdır.
- **Ticaret Meydanı ve Rua Augusta Kemeri**: sütunlar 11 m, saçak 30 m'nin üstünde, tepedeki heykel 7 m ([Vikipedi](https://en.wikipedia.org/wiki/Rua_Augusta_Arch)). Kemerin altı açıktır. Nehir kıyısındaki iki köşe yapısı çıplak taştır, kanatlar sarıdır; ikisi de fotoğraftan.
- **Lizbon Katedrali**: 90 × 40 m ([Vikipedi](https://en.wikipedia.org/wiki/Lisbon_Cathedral)). Kulelerin 32 m'si tahmindir, yayımlanmış bir ölçü bulunamadı.
- **Santa Justa Asansörü**: 45 m, yedi kat ([Vikipedi](https://en.wikipedia.org/wiki/Santa_Justa_Lift)).
- **Cristo Rei**: 82 m kaide ve 28 m heykel, kollar 28 m açık ([Vikipedi](https://en.wikipedia.org/wiki/Christ_the_King_(Almada))). Kaidenin dört yanı açıktır.
- **25 Nisan Köprüsü**: ana açıklık 1.012,9 m, kuleler 190,47 m, kirişin altında gemilere 70 m açıklık, yol kulelerde 82 m'de, alt katta demiryolu ([Vikipedi](https://en.wikipedia.org/wiki/25_de_Abril_Bridge)). Kenar açıklıklarının 483,4 m'si ve kara açıklıklarının 99,64 m'si haritadaki kafes düğümlerinden ölçüldü. Kuzey viyadüğü doğuya döner; `bend` bu eğriyi verir ve haritanın kendi yolunu modelin altından kaldırır (`bridge-bend.js`).

### Marsilya

- **Notre-Dame de la Garde**: 41 m kule, 12,5 m kaide ve 11,2 m heykel ([Vikipedi](https://fr.wikipedia.org/wiki/Basilique_Notre-Dame-de-la-Garde)). Kubbenin 42 m'si tahmindir.
- **La Major**: 142 m uzun, çapraz sahın 54 m, kubbe 70 m ([DRAC PACA](https://www.culture.gouv.fr/Media/Regions/Drac-Paca/Files/Actualites/Portraits-de-relance/Rapport-de-presentation-de-l-ACMH)), ön kuleler 60 m ([Made in Marseille](https://madeinmarseille.net/actualite/3492-cathedrale-major-marseille-histoire-archive/)).
- **If Şatosu**: 28 m kare, en yüksek kule 22 m ([Vikipedi](https://fr.wikipedia.org/wiki/Ch%C3%A2teau_d%27If)).
- **Vélodrome**: sahadan çatıya 65 m'ye varan dalgalı örtü ([Batiweb](https://www.batiweb.com/actualites/evenements-du-batiment/embleme-pour-ses-architectes-le-nouveau-velodrome-est-inaugure-ce-jeudi-2014-10-15-25211)), dört taşıyıcı bölge üstünde PTFE zar ([Elioth](https://elioth.com/en/velodrome-stadium-renovation/)). Çizimin tepesi haritaya göre 60 m'dir.

### Nice ve Cannes

- **Negresco**: pembe kubbe ([Vikipedi](https://fr.wikipedia.org/wiki/H%C3%B4tel_Negresco)). Kubbenin köşesi haritadan, pembe çatı, bakır yeşili kenarlar ve yükseklikler haritadan ve fotoğraftandır.
- **Carlton Cannes**: yedi kat ([Structurae](https://structurae.net/structures/carlton-hotel)), 2023'te eklenen bahçe kanatları haritadan. Avlu açıktır.

## Rio de Janeiro, São Paulo, Buenos Aires ve Mexico City

Yöntem yukarıdakiyle aynıdır: eksen ve planlar OpenFreeMap 20261227 paketindeki OSM duvarlarından ölçüldü, konum ve maske
değerleri `game-landmark-sites.js` içindedir. `tests/world-landmark-{rio,buenos-aires,mexico-city}.test.mjs` otuz bir simgenin
yüksekliğini, üçgen bütçesini ve gece ışığını iki ayrıntı düzeyinde denetler; çatı kotları iki katedralde, Bellas Artes, Ulusal Saray, Torre Latinoamericana, Copacabana Palace ve Maracanã'da, açık kemerler ile sahalar ilgili yapılarda ölçülür. `tests/world-landmark-standing.mjs` havada duran parçayı, `tests/world-landmark-osm.test.mjs` haritada gizlenip modelde çizilmeyen binayı yakalar. Kaynağı yazılmayan ölçü OSM'den,
süslemeler fotoğraf oranıdır. Arazi Copernicus GLO-90 karolarından ölçüldü, `sinkM` ve `skirtM` bu ölçüden gelir.

Hazır modeller (1 Ocak 2027, Sketchfab, indirilebilir olanlar): yakın bütçeye (12.000 üçgen) sığan dört CC BY model var: Rio
Belediye Tiyatrosu (adonis-dio 7.788, enarch.info 609), Estaiada Köprüsü (sprogis, 4.646) ve Obelisk (ElNoche12, 960). Hepsi tek ayrıntı
düzeylidir, sayfalarında uzak düzey ve ölçü kaynağı yoktur. Kurtarıcı İsa'nın en küçük modeli 14.792 (walteraraujo), Barolo'nunki
28.022 (adelin), MAC'ınki 39.484 üçgendir (breno_daquino). Kalanlar ya yüz binlerce üçgen ya da yeniden dağıtıma uygun olmayan
(NC, ND) lisanslıdır. Bu yüzden hepsi koddan kuruldu.

### Rio de Janeiro

- **Kurtarıcı İsa**: 30 m heykel, 8 m kaide, kollar 28 m açık, doğuya bakar ([Vikipedi](https://en.wikipedia.org/wiki/Christ_the_Redeemer_(statue))). Oyunun
  yükseklik verisi Corcovado'nun sivri tepesini yaklaşık 185 m alçaltır. Model eksik kayayı kendisi getirir, heykel gerçek kotunda durur. Yakın modelde kaya pürüzlüdür ve ağaçlıdır; ağaçların yeri, granitin koyu izleri ve ormanın sınırı fotoğraflara bakılarak yaklaşık çizildi.
- **Pão de Açúcar**: 396 m ([Vikipedi](https://en.wikipedia.org/wiki/Sugarloaf_Cable_Car)). Eksik olan üst 126 m yine modelin kayasıdır. Batısı dik, doğusu denize inen uzun bir omuzdur; omzun eğimi ve genişliği fotoğraflardan yaklaşık ±%20 ile ölçüldü. İstasyonun ve meydandaki yuvarlak çatının planı haritadan, kotları fotoğraftandır. Morro da Urca'ya inen iki halat çizilir ve haritanın kendi istasyonunda biter, alttaki hat çizilmedi.
- **Maracanã**: plan, rampalar ve çatı halkası haritadan, yüksekliği OSM'dendir.
- **Arcos da Lapa**: iki katta 42 kemer ([Vikipedi](https://en.wikipedia.org/wiki/Carioca_Aqueduct)). Aynı sayfa yükseklik için 64 m ve 17,6 m yazar, çizim ikincisine uyar.
- **Rio Katedrali**: 75 m yüksek, dıştan 106 m çap ([Vikipedi](https://en.wikipedia.org/wiki/Rio_de_Janeiro_Cathedral)).
- **Yarının Müzesi**: plan haritadan, iskelenin üstünde 18 m yüksek ([Domus](https://www.domusweb.it/en/architecture/2015/12/18/santiago_calatrava_the_museum_of_tomorrow.html)).
- **Candelária**: zeminden kubbeye 62,24 m ([Vikipedi](https://pt.wikipedia.org/wiki/Igreja_de_Nossa_Senhora_da_Candel%C3%A1ria)), çizim 63 m'dir.
- **Copacabana Palace**, **Belediye Tiyatrosu**: yayımlanmış bir yükseklik bulunamadı. Plan haritadan, kotlar OSM'den ve fotoğraf oranındandır. Otelin havuzu, arkaya doğru yükselen zeminin kotundadır.
- **MAC Niterói**: 16 m yüksek, kubbe 50 m çap ([Vikipedi](https://en.wikipedia.org/wiki/Niter%C3%B3i_Contemporary_Art_Museum)).

### São Paulo

- **Octávio Frias de Oliveira Köprüsü**: X biçimli 138 m direk, tabanda 76 m geniş, tabliyeler 12 ve 24 m'de
  ([Vikipedi](https://en.wikipedia.org/wiki/Octavio_Frias_de_Oliveira_Bridge)). Model direği ve sarı halatları çizer, iki kavisli yol haritanın kendi köprüsüdür.
- **Belediye Tiyatrosu**: plan haritadan, kotlar OSM'den.

### Buenos Aires

- **Obelisk**: 67,5 m, ucun başladığı kot 63 m ([Vikipedi](https://en.wikipedia.org/wiki/Obelisco_de_Buenos_Aires)). Sayfanın bilgi kutusu 71,5 m der.
- **Casa Rosada**: plan haritadan, çatıların çoğu yaklaşık 20 m'de ve fotoğraf oranındandır. Harita bütün yapı için tek bir 25 m verir. **Kongre**: kubbe 80 m ([Vikipedi](https://en.wikipedia.org/wiki/Palace_of_the_Argentine_National_Congress)), İspanyolca sayfa 82 m yazar.
- **Teatro Colón**: salon 28 m yüksek ([Vikipedi](https://en.wikipedia.org/wiki/Teatro_Col%C3%B3n)), sahne kulesi haritadan.
- **Palacio Barolo**: 100 m, 22 kat ([Vikipedi](https://en.wikipedia.org/wiki/Palacio_Barolo)). Doğudaki bitişik komşusu da modeldedir.
- **Kadın Köprüsü**: tabliye 6,2 m geniş, iğne 34 m ([Vikipedi](https://en.wikipedia.org/wiki/Puente_de_la_Mujer)). Boyu haritada 163 m, sayfada 170 m'dir, çizim haritaya uyar. İğne tabliyenin kuzey kenarında durur, yürüyüş yolu yanından geçer.
- **Kavanagh**: son kat 120 m ([Vikipedi](https://en.wikipedia.org/wiki/Kavanagh_Building)), direğiyle 132 m.
- **La Bombonera**: mavi, sarı, mavi üç dik tribün ve düz loca duvarı. Ölçüler haritadan, renkler uydu görüntüsündendir.

### Mexico City

- **Metropolitan Katedrali**: 128 m uzun, kuleler 67 m ([Vikipedi](https://en.wikipedia.org/wiki/Mexico_City_Metropolitan_Cathedral)). Yanındaki Sagrario aynı modeldedir.
- **Bellas Artes**: 53 m ([Vikipedi](https://es.wikipedia.org/wiki/Palacio_de_Bellas_Artes_(Ciudad_de_M%C3%A9xico))).
- **Bağımsızlık Meleği**: 36 m sütun, 6,7 m heykel ([Vikipedi](https://en.wikipedia.org/wiki/Angel_of_Independence)). Heykelin yönü (63°) fotoğraflardan ve yollardan bulundu.
- **Torre Latinoamericana**: gövde 134 m'de biter, seyir katları 145 m'ye, taç 153 m'ye çıkar, kafes direğin ucu 182 m'dir. Ara kotlar fotoğraf oranındandır, haritanın parça kotları (160 ve 176 m) gerçeğe uymaz ([Vikipedi](https://en.wikipedia.org/wiki/Torre_Latinoamericana)).
- **Devrim Anıtı**: 67 m ([Vikipedi](https://en.wikipedia.org/wiki/Monumento_a_la_Revoluci%C3%B3n)), dört yanı açıktır. **Museo Soumaya**: 46 m, belinden ince çatı kenarına kadar genişler ve çatısı neredeyse düzdür. Kapısı ve merdiveni güney köşesindedir ([Vikipedi](https://en.wikipedia.org/wiki/Museo_Soumaya)).
- **Azteca**: plan haritadan. Harita yükseklik vermez: 38 m fotoğraf oranındandır, bir [gazete haberi](https://www.infobae.com/mexico/deportes/2026/08/06/cual-es-el-estadio-mas-alto-de-mexico-a-nivel-del-suelo-azteca-o-cuauhtemoc/) zeminden 50 m yazar. Kırmızı kuşak fotoğraftandır.
- **Guadalupe**: yeni bazilikanın çatısı 42 m'de biter, haç 47 m'dedir. Önü 108° ile güneydoğudaki meydana bakar, çatının tepesi merkezin 26 m arkasındadır (uydu görüntüsünden). 1709 tarihli eski bazilika ayrı modeldir. Ölçüler haritadan ve fotoğraftandır.
- **Ulusal Saray** ve **Chapultepec Şatosu**: plan haritadan, kotlar OSM'den ve fotoğraf oranındandır. Saraydaki avlular açıktır. Şatonun güney yamacındaki alçak dizi, haritada yüksekliği olmadığı için modelde çizilir.

## Afrika

Ölçüler oyunun kullandığı paketlenmiş gezegen arşivindeki karelerden alındı. Cezayir'in 8334-6392 karesi bu yerel arşivde yok. Aynı sağlayıcının [20 Aralık 2026 karesi](https://tiles.openfreemap.org/planet/20261220_080001_pt/14/8334/6392.pbf) üzerinden ölçtüm, isteğe bağlı test karşılığı `ref/8334-6392.pbf`. `tests/world-landmark-africa.test.mjs` yükseklikleri, avlu ve geçit açıklıklarını iki ayrıntı düzeyinde, `tests/world-landmark-osm.test.mjs` kaldırılan parçaları ve komşu parselleri denetler. Aşağıda kaynağı verilmeyen ara kotlar, pencere aralıkları ve renkler görsel yaklaşımdır.

### Büyük Sfenks

[OSM 9609-6760](https://www.openstreetmap.org/#map=18/29.9753/31.1376) doğuya bakan gövdeyi üç parça hâlinde veriyor, yükseklikleri 11, 20 ve 4 m. Toplam 73 m uzunluk ve 20 m yükseklik için [Vikipedi](https://en.wikipedia.org/wiki/Great_Sphinx_of_Giza) esas alındı. Yumuşak ve sert kireç taşı yatakları gövde boyunca kuşak kuşak işlendi. Üç büyük piramit önceden çizilmişti.

### Dahşur: Kızıl Piramit ve Eğik Piramit

OSM iki piramidi 104 ve 102 m'lik düz bloklar olarak veriyor. [Kızıl Piramit](https://en.wikipedia.org/wiki/Red_Pyramid) 220 m tabanlı ve 105 m, [Eğik Piramit](https://en.wikipedia.org/wiki/Bent_Pyramid) 189,4 m tabanlı ve yaklaşık 105 m. Eğik Piramit'in yüzleri 47 m'de 54°'den 43°'ye kırılıyor, güneyindeki 26 m'lik uydu piramit ile birlikte çizildi. Uydunun eğimi 44,5°. Giza'nın taş sıraları kullanıldı, kaplamasının çoğu duran Eğik Piramit'te düz ve tek renge yakın.

Arazi verisi her piramidin yerinde aşınmış bir tepe taşıyor. Model tepenin doruğuna oturursa eteği havada kalır: Kızıl Piramit'te çevre 29–46 m aşağıdadır. `sinkM` tabanı eteğin kotuna indirir, `giza()` da eğimi 17 m daha aşağı sürdürür. Kenarlarda kum taş sıralarının üstüne çıkar: taban kenarında Kızıl Piramit'te en çok 10 m, Eğik Piramit'te 5 m, Keops ve Kefren'de 4 m. Aynı düzeltme Keops, Kefren ve Mikerinos'a da uygulandı.

### Kahire Kulesi

[OSM 9613-6757](https://www.openstreetmap.org/#map=18/30.04603/31.224313) 0° eksende kulenin iki parçasını veriyor. [Kahire Valiliği](https://cairo.gov.eg/en/culture/cairo-history/modern-landmarks/cairo-tower/) yüksekliği 187 m olarak bildiriyor. Yukarı doğru daralan kafes gövde, lotus biçimli açılma, seyir katları ve anten çizildi. OSM'deki 20 m'lik giriş bloğu kuzeydeki kapısıyla çizildi. Bloğa değen altı alçak bahçe yapısının OSM'de yüksekliği yok: şehir katmanı onları 11–19 m'lik apartman yapıyordu, modelde 5 m'dir.

### Mehmed Ali Paşa Camii

[OSM 9614-6758](https://www.openstreetmap.org/#map=18/30.028898/31.259831) 133° eksende harim ve avluyu 21 parça hâlinde veriyor. [Structurae](https://structurae.net/en/structures/mohamed-ali-mosque) ana kubbeyi 21 m çap ve 52 m yükseklikte, minareleri 82 m olarak kaydediyor. [Mısır Turizm ve Eski Eserler Bakanlığı](https://egymonuments.gov.eg/en/monuments/muhammad-ali-mosque) minareler için 84 m veriyor. 82 m'yi seçtim. [Avlu cephesi](https://commons.wikimedia.org/wiki/File:Muhammad_Ali_mosque,_Cairo_citadel_-_facade.jpg), [genel görünüş](https://commons.wikimedia.org/wiki/File:Muhammad_Ali_Mosque_1.jpg) ve [yan cephe](https://commons.wikimedia.org/wiki/File:Muhammad_Ali_Mosque,_Citadel,_Cairo,_Egypt11.jpg) dört yarım kubbeye, revaklara ve kaplamalara temel oldu. Avlunun yan kolları, Kale'nin 9.368 m² bitişik çizgisine değmemesi için 30 cm içeride.

### II. Hasan Camii

[OSM 7844-6566](https://www.openstreetmap.org/#map=18/33.608001/-7.632794) 3,2° eksende harimi, minareyi, meydan revaklarını ve doğudaki yuvarlak kanadı 15 parça hâlinde veriyor. [Minare 210 m](https://en.wikipedia.org/wiki/Hassan_II_Mosque), tepesinde dilimli beyaz kubbe ve üç altın küre var. Harim kotları [Leiden Üniversitesi'ndeki çalışmadan](https://scholarlypublications.universiteitleiden.nl/access/item%3A2715805/download), 60 m'deki açılır çatı [yüklenicinin tanıtımından](https://www.bouygues-construction.com/en/activities/sports-tourism-and-leisure/places-of-worship/hassan-ii-mosque) alındı. Yapı denizdeki platformunda tek başına durduğundan denetimde komşu bina aranmaz.

### Zeytune Camii

[OSM 8654-6388](https://www.openstreetmap.org/#map=18/36.797415/10.171135) −35,7° eksende avlulu planı ve bitişik ek yapıyı veriyor. [Minare 43 m, 1894](https://en.wikipedia.org/wiki/Al-Zaytuna_Mosque). Harim, eksendeki iki dilimli kubbe, avlu revakları ve batı köşedeki minare ayrı çizildi. Medinanın geri kalanı şehir katmanından gelir.

### Cezayir Büyük Camii ve Şehitler Anıtı

[OSM 8334-6392](https://www.openstreetmap.org/#map=18/36.735802/3.13799) 15,7° eksende minare, avlu ve harimi dört parçada veriyor. [Structurae](https://structurae.net/en/structures/great-mosque-of-algiers-2019-algiers) ve [ENR](https://www.enr.com/articles/166-algeria-enlists-german-designer-chinese-contractor-to-build-huge-mosque) kaynaklarına göre minare 265 m boyunda ve 26,8 m eninde, harim 145 m kenarlı, kubbe 50 m çapında ve tepesi 70 m'de. [OSM 8331-6391](https://www.openstreetmap.org/#map=18/36.745705/3.069733) Şehitler Anıtı'nın (Makam Eş-Şehid) tabanını veriyor. [Üç palmiye yaprağı 92 m yüksekliğinde ve 47 m'de birleşiyor](https://fr.wikipedia.org/wiki/M%C3%A9morial_du_Martyr), [bütün yükseklik 96 m](https://en.wikipedia.org/wiki/Maqam_Echahid). Yaprakların eni OSM çizgisinden: ayakta 6 m, en geniş yerde 22 m. Aradaki kubbeli kule ve anten fotoğraflardan oranlandı.

### Lagos

[OSM 8346-7898](https://www.openstreetmap.org/#map=18/6.446233/3.397592) 33° eksende blok ile bazayı veriyor. [NECOM House 160 m ve 32 kat](https://en.wikipedia.org/wiki/NECOM_House). Bu yükseklik antenin ucudur: 109 m'lik bloğun önünde yuvarlak bir kule iki platformu ve kafes direği taşır. Blok ve platform kotları kat sayısı ile fotoğraflardan oranlandı. Bazanın arka ucu 628 m² komşu parselden 60 cm geride. [OSM 8345-7896](https://www.openstreetmap.org/#map=18/6.47634/3.369483) Ulusal Tiyatro'nun kasnağını ve dört yuvarlak kollu podyumunu veriyor, [yükseklik 31 m](https://structurae.net/en/structures/national-arts-theatre). [Ön](https://commons.wikimedia.org/wiki/File:The_National_Arts_Theatre_in_Lagos_(7099736099).jpg), [yan](https://commons.wikimedia.org/wiki/File:National_arts_theatre_(14981772010).jpg) ve [akşam](https://commons.wikimedia.org/wiki/File:Sunset_view_of_the_National_Theater_in_Iganmu,_Lagos_State-Nigeria.jpg) fotoğraflarından dışa yatık beyaz kaburgalar ve dalgalanan çatı kenarı işlendi.

### KICC, Nairobi

[OSM 9867-8250](https://www.openstreetmap.org/#map=18/-1.288725/36.823052) −27° eksende kuleyi, amfitiyatroyu ve kongre salonlarını dört parçada veriyor. [Kule 105 m ve 28 kat](https://en.wikipedia.org/wiki/Kenyatta_International_Convention_Centre). Her kattaki beton çıkma ve tepedeki geniş, koyu döner restoran tablası fotoğraflardan işlendi.

### Johannesburg

[OSM 9468-9427](https://www.openstreetmap.org/#map=18/-26.186989/28.049276) Hillbrow Tower'ı dokuz parçada veriyor. Ölçü olarak OSM'deki 269 m kullanıldı. [OSM 9468-9427](https://www.openstreetmap.org/#map=18/-26.190579/28.057164) Ponte City'nin ortası boş halkasını ve onu yarım saran 27 m'lik çarşı ve otopark katlarını veriyor. 54 kat ve 173 m de OSM kaydından.

### Cape Town

[OSM 9029-9833](https://www.openstreetmap.org/#map=18/-33.90345/18.411147) stadyumun 45.130 m² çizgisini veriyor. [Taşıyıcı sistemin tasarımcısı](https://www.sbp.de/en/project/cape-town-stadium/) ve [Dezeen](https://www.dezeen.com/2010/06/08/green-point-stadium-by-gmp-architekten/) 290 × 265 m eksenleri ve uçlardan yanlara doğru yükselen eyer biçimli çatıyı tarif ediyor. [OSM 9030-9833](https://www.openstreetmap.org/#map=18/-33.90648/18.422162) limandaki kırmızı saat kulesinin 65 m² sekizgenini veriyor, 27,6 m'lik boyu fotoğraftan oranlandı. Masa Dağı arazi verisinden gelir.

### Yamoussoukro ve Dakar

[OSM 7950-7881](https://www.openstreetmap.org/#map=18/6.811126/-5.297022) 31° eksende Barış Meryem Ana Bazilikası'nı ve sütunlu meydanı veriyor. 158 m yükseklik OSM kaydından. Meydanı saran iki sütunlu kol ve dört köşe pavyonu OSM çizgilerinden çıkarıldı, şehir katmanındaki karşılıkları kaldırıldı. [Cephe](https://commons.wikimedia.org/wiki/File:Basilique_notre_Dame_de_la_Paix_de_Yamoussoukro_19.jpg) ve [meydan](https://commons.wikimedia.org/wiki/File:Basilique_notre_Dame_de_la_Paix_de_Yamoussoukro_(2).jpg) fotoğrafları kubbe kaburgalarına ve sütun sırasına temel oldu. Dakar'daki [Afrika Rönesansı Anıtı](https://en.wikipedia.org/wiki/African_Renaissance_Monument) yaklaşık 50 m boyunda bronz bir heykeldir, modelin tepesi tabandan 50 m yukarıda. Kayadan yükselen erkek, sol kolundaki çocuk ve geride kalan kadın sadeleştirilmiş gövdelerdir. Bina karosunda izi olmadığından hiçbir parça kaldırılmaz.

## Güney Asya

Tabanlar ve yönler aynı sağlayıcının [20 Aralık 2026 kareleri](https://tiles.openfreemap.org/planet/20261220_080001_pt/14/11743/6917.pbf) üzerinden ölçüldü (yerel arşivde yoklar, isteğe bağlı test karşılıkları `ref/<x>-<y>.pbf`). `tests/world-landmark-south-asia.test.mjs` yükseklikleri, planları ve her yapının haritadaki yönünü iki ayrıntı düzeyinde denetler. Aynı düzlemde çakışan iki renkli çatı ve havada kalan parça da bu testte aranır. Kıble duvarı, ön avlu ve giriş gibi bir yana bakan parçalar kuzeye göre açılarıyla sınanır. Aşağıda kaynağı verilmeyen ara kotlar, pencere aralıkları ve renkler görsel yaklaşımdır.

### Agra: Tac Mahal

95,5 m kenarlı kaide, dört köşede 40 m'yi aşan minareler ve 73 m'lik kubbe için [Vikipedi](https://en.wikipedia.org/wiki/Taj_Mahal) esas alındı. Batıdaki cami ile doğudaki eşi 138 m uzakta, aynı modelin parçasıdır.

### Delhi

- [Hümayun Türbesi](https://en.wikipedia.org/wiki/Humayun%27s_Tomb): 47 m, kemerli teras üstünde.
- [Cuma Camii](https://en.wikipedia.org/wiki/Jama_Masjid,_Delhi): avlu sokaktan 9–10 m yüksektedir (modelde 9,4 m), minareler avludan 41 m yükselir. Salon batıda, avlu doğudadır.
- [Kutub Minar](https://en.wikipedia.org/wiki/Qutb_Minar): 72,5 m, çapı dipte 14,3 m, tepede 2,7 m.
- [Hindistan Kapısı](https://en.wikipedia.org/wiki/India_Gate): 42 m, büyük açıklık 9,1 m ve doğu-batı doğrultusundadır. Çatı katı basamaklıdır, en üstte [dönemin mimarlık dergisinin](https://theprint.in/india/india-gate-foundation-laid-101-years-ago-bowl-on-top-was-built-to-house-flame/826939/) "küçük, basık kubbe" dediği, ortası çukur kapak durur. Korniş (28 m), basamaklar (33,6 ve 39,4 m; 27,4 m'lik gövdenin 0,97, 0,80 ve 0,42'si), 9 m'lik kapak ve iki uçtaki yarım yuvarlak nişler fotoğraftan tahmindir.
- [Lotus Tapınağı](https://en.wikipedia.org/wiki/Lotus_Temple): girişten tepeye 40,8 m. [Mühendislerinin makalesi](https://bahai-library.com/pdf/n/naharoy_et-al_lotus_concrete.pdf) yaprak uçlarını kaideden 7,8 m, 22,5 m ve 33,6 m yüksekte verir. Buna göre kaide girişten 7,2 m (40,8 − 33,6) yukarıdadır. Giriş yaprakları dokuz kapının üstünde, öteki iki sıra kapıların arasındadır. Havuzları harita çizer. Kaidenin altı gölgeli 3 m'lik beyaz kuşağı fotoğraftan tahmindir.
- [Kızıl Kale'nin Lahor Kapısı](https://en.wikipedia.org/wiki/Lahori_Gate,_Red_Fort,_Delhi): önündeki 10,5 m'lik barbakan kuzeyden girilir. Sekizgen kulelerin yeri haritadandır. Kapının kendi yüksekliği için kaynak bulunamadı, fotoğraftan orantılandı.
- [Rashtrapati Bhavan](https://rashtrapatibhavan.gov.in/rbtour/central-dome): kubbe ön avludan 55 m yüksektir, üstündeki 9 m bayrak direğidir. Kuzeydeki 1.752 m² ve kubbenin batısındaki 256 m² avlu haritadaki çizgileriyle açıktır. Kasnak ile bakır kubbenin oranı fotoğraftan alındı.

### Mumbai

- [Hindistan Geçidi](https://en.wikipedia.org/wiki/Gateway_of_India): denize güneydoğuya bakar. Ortadaki kubbenin en yüksek noktası [yerden 83 ayak (25,3 m)](https://theory.tifr.res.in/bombay/architecture/building/gateway). Öteki boylar fotoğraftan tahmindir: orta korkuluk 25,4 m, yan salonlar 20 m, kule uçları 31 m. Vikipedi'nin 26 m'si kule uçlarıyla bağdaşmaz. Üç beyaz kubbe korkulukların ardındaki çukurlarda durur: havadan görünür, rıhtımdan görünmez. Dış çapları (ortada 12,7 m, yanlarda 10,7 m) uydu görüntüsünden ve haritadan ölçüldü. Kaynaklardaki 48 ayak (14,6 m) bundan büyüktür, iç açıklık olabilir.
- [Chhatrapati Shivaji Garı](https://whc.unesco.org/uploads/nominations/945rev.pdf): UNESCO dosyasının 109. sayfasındaki ölçekli batı cephesi çiziminden ölçüldü. Meşale 57 m, kanat kuleleri 37 m, cephe 107,6 m. Kubbenin açıklığı [yaklaşık 12 m](https://artsandculture.google.com/story/inside-the-monument-chhatrapati-shivaji-maharaj-terminus/xwVh2KTbw9nyKA). Yaygın olan 330 ayak (100 m) yükseklik bu çizimle bağdaşmıyor.
- [Taj Mahal Palace](https://tata.com/newsroom/heritage/120-years-taj-mahal-photo-feature): kırmızı kubbe 240 ayak (73 m), arkasındaki kule [76 m](https://www.skyscrapercenter.com/building/wd/9472). Kubbenin çapı için yazılı kaynak bulunamadı, yaklaşık 17 m uydu görüntüsünden ölçüldü.
- [Antilia](https://en.wikipedia.org/wiki/Antilia_(building)): 173 m, 27 yüksek kat. Kat planı ya da cephe çizimi bulunamadı. Bu yüzden tablaların yeri ve boyu görsel yaklaşımdır, kahverengi tonu uydu görüntüsünden alındı.

### Lahor, Karaçi, İslamabad ve Amritsar

- [Badşahi Camii](https://en.wikipedia.org/wiki/Badshahi_Mosque): dört minare 60 m.
- [Pakistan Minaresi](https://en.wikipedia.org/wiki/Minar-e-Pakistan): yıldız biçimli 8 m kaide ve 62 m kule, toplam 70 m.
- [Cinnah'ın Türbesi](https://en.wikipedia.org/wiki/Mazar-e-Quaid): 43 m, 4 m'lik platformun üstünde.
- [Faysal Camii](https://en.wikipedia.org/wiki/Faisal_Mosque): minareler 90 m. Kaynaklar 79 ile 90 m arasında değişir, en yaygın olanı kullanıldı. Kabuk [ArchNet](https://www.archnet.org/sites/649)'te 40 m.
- [Altın Tapınak](https://sgpc.net/sri-harmandir-sahib/): 12,3 m genişlik, ilk katın tavanı 8,15 m. Uzunluk OSM'den 20,7 m: doğu ucu yarım altıgendir, kubbe batı bölümünün üstündedir. Batıdaki kapıdan geçit uzanır. Tepesi tabandan 16,5 m, tavan ölçüsü ve fotoğraf oranından.

### Haydarabad, Kalküta, Dakka, Kolombo ve Katmandu

- [Çarminar](https://telanganatourism.gov.in/partials/destinations/heritage-spots/hyderabad/charminar.html): minareler yerden 48,7 m. Aynı sayfa başka bir yerde 56 m der. Genişlik OSM'den.
- [Victoria Anıtı](https://en.wikipedia.org/wiki/Victoria_Memorial,_Kolkata): 103 × 69 m, 56 m.
- [Bangladeş Ulusal Meclisi](https://en.wikipedia.org/wiki/Jatiya_Sangsad_Bhaban): ortadaki sekizgen 155 ayak (47 m), çevre bloklar 110 ayak (33,5 m). Plan haritadaki çizgidir: duvarlar göle iner, blokları sekizgenin çevresinde dönen tek bir çatı bağlar. Bu çatının 27 m'lik kotu, 43,5 m'lik ışık kuleleri ve cephelerdeki yarık, üçgen, kare ve yuvarlak açıklıkların ölçüleri fotoğraftan tahmindir. Güneydeki mescit fotoğrafa göre biraz alçaktır. [Banglapedia](https://en.banglapedia.org/index.php/Jatiya_Sangsad_Bhaban) 49,68 m verir.
- [Lotus Kulesi](https://en.wikipedia.org/wiki/Lotus_Tower): 350 m.
- [Boudhanath](https://en.wikipedia.org/wiki/Boudha_Stupa): 36 m. Taban OSM'nin teras çizgilerinden.

## Dubai

Üç yapının tepe, teras, boşluk ve cephe kesitleri `tests/world-landmark-dubai.test.mjs` ile denetlenir.

### Burj Khalifa

[OSM 10707-7006](https://www.openstreetmap.org/#map=19/25.197209/55.2741614) tepe merkezine göre 6,8° dönük. 31 bina parçası içinde güneye uzanan kolun uç noktaları yaklaşık 24,5, 33,7, 41,9, 51,1 ve 61,5 m. Dıştan içe geri çekilme kotları güney kolunda 35/130/235/360/520, doğuda 35/105/200/315/460, batıda 35/70/160/270/405 m. Üstte asimetrik kesitler 545–710 m arasında. 720, 740, 760 ve 828 m'lik dört küçük parça alan filtresinin altında kaldığından bunları doğrudan ham bina katmanında ölçtüm. Güneyde 95 m mesafedeki alçak yapı korunur.

[Tasarımcı SOM](https://www.som.com/projects/burj-khalifa/) 828 m yüksekliği ve sarmal geri çekilmeyi, [kulenin mimari açıklaması](https://www.burjkhalifa.ae/the-tower/architecture-design/) ile [yapısal açıklaması](https://www.burjkhalifa.ae/the-tower/structures/) Y planını ve çekirdeği belgeliyor. [Cephe](https://de.wikipedia.org/wiki/Datei:Burj_Khalifa.jpg), [üst yapı](https://commons.wikimedia.org/wiki/File:Burj_dubai_aerial_closeup.jpg) ve [siluet](https://commons.wikimedia.org/wiki/File:Burj_Dubai_001.jpg) görsellerini kullanarak kanatların yuvarlak uçlarını, gümüş kat çizgilerini ve servis bantlarını çizdim. Cam aralıkları, parapetler ve üst çekirdek ayrıntıları yaklaşık.

### Jumeirah Burj Al Arab

Ada, yerel havaalanı test paketinin dışındadır. [OSM otel çizgisi](https://www.openstreetmap.org/way/12700546), [pist çizgisi](https://www.openstreetmap.org/way/202638340), [kıyı](https://www.openstreetmap.org/way/10275924) ve oyunun kullandığı sağlayıcının [10703-7009 karesi](https://tiles.openfreemap.org/planet/20261220_080001_pt/14/10703/7009.pbf) üzerinden ayrıca ölçtüm. Testteki isteğe bağlı, sıkıştırılmamış yerel karşılığı `.cache/simge51/ref/burj-al-arab-osm.pbf`. Bu kaynak depoya eklenmez, test indirme yapmaz. 306,9° ekseninde 77,7 × 108,7 m yelken izi ve yaklaşık 61 × 21 m alt kütle mevcut. Dış çelik, restoran ve pist bu sınırdan taşıyor. Yandaki iki küçük binanın yerleştirme noktaları korunuyor.

[Jumeirah](https://www.jumeirah.com/en/article/stories/dubai/the-story-of-an-icon) 321 m yüksekliği, yelkeni ve 180 m'yi aşan avluyu, [cephe yüklenicisi](https://www.alabbargroup.com/projects/burj-al-arab/) kaplama sistemini, [pistteki etkinliğin düzenleyicisi](https://www.redbull.com/int-en/projects/bullseye-landing) 212 m kotu ve 27 m çapı belgeliyor. OSM'deki yaklaşık 24 m daireyi iç yüzey, 27 m'yi güvenlik kenarıyla dış çap aldım. [Joi Ito'nun cephe fotoğrafı](https://en.wikipedia.org/wiki/File:Burj_Al_Arab,_Dubai,_by_Joi_Ito_Dec2007.jpg) ve [gece görünüşünde](https://commons.wikimedia.org/wiki/File:Burj_Al_Arab_and_Jumeirah_Beach_%289601659067%29.jpg) görülen yay kirişlerinin, çaprazların, kumaş kıvrımlarının ve restoran çıkmasının kesitleri yaklaşık. Ada ve köprü yüzeyi oyunun mevcut haritasına bırakılır.

### Dubai Frame

[OSM 10708-7004](https://www.openstreetmap.org/#map=19/25.235456/55.3003666) ekseni 21,55°. Beş kütle birlikte 92,4 × 15,1 m. Alt galeri 10 m, üst galeri 140–150 m. OSM'nin her iki yanda 18 m'lik taşıyıcı kutularına dağıttığı birleşim bölgelerini [önden](https://en.wikipedia.org/wiki/File:The_Dubai_Frame.jpg) ve [köşeden](https://en.wikipedia.org/wiki/File:Dubaiframe.jpg) görünümlerdeki ince çerçeve oranına göre daralttım. Ortası açık, gözlem katının altında cam şeritler var.

[Dubai Belediyesi proje sayfası](https://www.dm.gov.ae/projects/dubai-frame/) ve [belediye ölçüleri](https://www.dm.gov.ae/dubai-municipality-launches-new-vip-ticket-package-for-visiting-frame-dubai/) 150 × 93 m verir. [İşletmenin sayfasındaki](https://dubaiframe.ae/en/about-us) 95 m yerine paketle uyumlu 93 m kullanıldı. [Resmî yakın görünüşteki](https://dubaiframe.ae/uploads/images/banner/inside_pages/bg-top-aboutus.jpg) altın halkalar metal tabandan önde, üç yarıçapta geometrik bir örüntü olarak çizildi.

### Emirates Kuleleri

[OSM](https://www.openstreetmap.org/#map=18/25.2176/55.2830) ofis kulesini tek üçgen, oteli on parça verir. İki üçgenin kenarı yaklaşık 54 m'dir. İğneler birbirine bakar: ofisinki kuzeybatı, otelinki güneydoğu köşededir. Bunu yeri bilinen, güneyden çekilmiş [fotoğraf](https://commons.wikimedia.org/wiki/File:Emirates_Towers_in_Dubai_at_dawn.jpg) gösterir, otelde OSM'nin 275–309 m'lik parçaları da aynı köşededir. [Yükseklikler](https://en.wikipedia.org/wiki/Emirates_Towers) 354,6 ve 309 m, ikisinde de [43,7 m iğne](https://en.wikiarquitectura.com/building/emirates-towers/) vardır. Bakır rengi orta bantlar ve gümüş kenarlar fotoğraflara göre, pencere düzeni yaklaşıktır. 8 m'lik ortak podyum şehre bırakılır. Ofis yakında 883, uzakta 259 üçgen, otel 763 ve 241.

## Arabistan

Kutsal yapılar `sacred: true` taşır: Mescid-i Haram, Saat Kulesi, Mescid-i Nebevi, Şeyh Zayid Camii, Tokyo'da Sensō-ji ve Zōjō-ji, Bangkok'ta Wat Arun ve Wat Phra Kaew, Amritsar'da Altın Tapınak. İşaretli yerlerin 3 km çevresinde ısı fişeği ve gösteri dumanı kapalıdır, tuşa basan oyuncu kısa bir açıklama görür (`holy-places.js`). İleride silah ya da hedef ekleyen kod da oraya sormalıdır. Saat Kulesi bir otel yapısıdır, Harem'in yanında durduğu için işaretlidir. `tests/world-landmark-arabia.test.mjs` ölçüleri denetler ve görevlerin, hedeflerin, fotoğraf görevlerinin ve harita kataloğunun bu yapıların kimliğini anmadığını ve hiçbirinin 3 km yakınına koordinatla bir şey koymadığını doğrular. Hiçbirinde yazı, hat veya ayet çizilmedi, kuşak ve alınlıklar düz altındır.

### Mescid-i Haram ve Kâbe

Orta nokta Kâbe'nin merkezi, eksenler gerçek kuzeydir. Kaynaklar Kâbe için az farklı sayılar verir: [TDV](https://islamansiklopedisi.org.tr/kabe) 10,70 × 12 m ve 15 m, [Wikipedia](https://en.wikipedia.org/wiki/Kaaba) 12,86 × 11,03 m ve 13,1 m. Model 12 × 10,7 m ve kisvenin boyu olan 14 m'yi kullanır. Kapı kuzeydoğu duvarında, Hacerülesved'in bulunduğu doğu köşesinin yanındadır. Perde ve kapı ölçülerinde de kaynaklar ayrılır: perde [SPA](https://www.spa.gov.sa/en/N2347152)'da 3,30 × 6,35 m, TDV'de 4 × 7,5 m; kapı [Saudipedia](https://saudipedia.com/en/grand-mosque)'da 1,71 × 3,18 m, [SPA](https://www.spa.gov.sa/en/N2532708)'da 1,9 × 3,1 m; eşik 1,92–2,25 m. Model ilk sayıları kullanır, eşik 2,1 m'dedir. Kuşak 0,95 m ve üçte iki yüksekliktedir. Hicr'in duvarı 1,31 m yüksek ve 1,5 m kalındır, uçları Kâbe'den 2,4 m açıktır.

On üç minarenin boyu Suudi haber ajansından ([1](https://www.spa.gov.sa/en/N2287048), [2](https://www.spa.gov.sa/en/N2518928)): Fetih, Umre ve Kral Abdülaziz kapılarının altı minaresi 137 m, Kral Fahd kapısının ikisi ve Safa 98 m, kuzey genişletmesinin dördü 135 m. Haberler boyun nereden ölçüldüğünü yazmaz, model metaftan hilalin ucuna kadar sayar. Caminin gövdesi de modeldedir (`landmark-mosque-halls.js`): OSM izini izleyen 21, 30 ve 36 m'lik salonlar, kuzeydekinin üstünde 42 m'lik kat, mermer dam, saçak ve sivri kemerli cephe. Şehrin aynı yerdeki sade blokları gizlenir. Üst üste durduklarında şehir duvarı mermerin önüne taşıyor, damdaki parçalar da kendi altlarındaki yamaca oturduğundan 19 m'ye kadar havada kalıyordu. Salonların arasındaki geçitler şehirde kalır. Metaf düzdür. Arazi verisi Safa yamacını avlunun içine soktuğu için zemin güney yarıda revakın arkasında 5 m yükselir. Büyük kapılar çizilmedi. Cephenin kemer aralığı (11 m), minarelerin kat aralıkları ve revakın kemer sayısı yaklaşıktır. Yakında 11.943, uzakta 2.053 üçgen.

### Mekke Saat Kulesi

Kule 80 m'lik podyumdan hilalin ucuna çizilir: [toplam 601 m](https://en.wikipedia.org/wiki/The_Clock_Towers), kadranların kare çerçeveleri 43 ve 37 m genişlikte ve yaklaşık 450 m'de, [hilal 23 m](https://www.sl-rasch.com/en/projects/the-makkah-royal-clock-tower/). Yuvarlak yüzler 35,2 ve 32,4 m çizildi, gerçekte çerçeveyi doldururlar. Kaynağın 23 m verdiği yelkovan modelde yaklaşık 15 m'dir. Kadranlar gündüz beyaz, gece yeşildir. Podyum ve çevredeki altı otel şehre bırakılır. Alınlıklardaki yazının yeri boş altın levhadır. Yakında 2.862, uzakta 870 üçgen.

### Mescid-i Nebevi

Minarelerin, Yeşil Kubbe'nin ve gümüş kubbenin yerleri OSM'dendir. [On minarenin altısı 104 m](https://en.wikipedia.org/wiki/Prophet%27s_Mosque), kuzeydeki eski çift 72, Bâbüsselâm minaresi 47,5, Yeşil Kubbe'nin yanındaki 60 m'dir ([Şarku'l-Avsat](https://archive.aawsat.com/details.asp?article=696889&feature=&issueno=12355&section=4), [Madain Project](https://madainproject.com/minarets_of_masjid_al_nabawi)). 27 kayar kubbe gerçek sayıdadır, dizilişleri şematiktir. 250 şemsiyenin duvarlara en yakın 132'si vardır, gece de açık çizilir. Gerçekte [gün batımından önce kapanırlar](https://www.spa.gov.sa/en/N2716281), oyunda gece ve gündüz aynı geometriyi kullandığından bu bir sadeleştirmedir. Güneydeki iki minare ayrı dönemlerin yapısı olduğu hâlde aynı kesitle çizildi. Harim binası Mekke'deki gibi OSM izinden modele alındı. Damı 13,35 m'dedir. Arazi verisinde (Copernicus GLO-90) zemin güney duvarında salonun ortasından yaklaşık 7 m alçaktır, duvar oradan daha yüksek görünür. Şehrin salonun içinde duran dört, şemsiyelerin altında kalan dört yapısı da gizlenir. Yakında 10.450, uzakta 2.324 üçgen.

### Şeyh Zayid Camii

Bütün yapı modeldir. OSM ekseni 347,6°, kubbe yerleri OSM'dendir. [Cami yönetimi](https://www.szgmc.gov.ae/) ana kubbe için 32,6 m çap ve 84 m (model 85), dört minare için yaklaşık 107 m verir. 82 kubbenin 40'ı çizilir. Küçük kubbelerin yüksekliği, avlu mozaiğinin çiçekleri ve havuzların kenarları yaklaşıktır, on havuzun dördü çizilir. Yükseklik verisi avlunun altında yaklaşık 4 m'lik bir sırt gösterir, avlu bu yüzden onun üstünde, 4,6 m'dedir. Boylar avludan değil çevredeki zeminden sayılır. Yakında 10.587, uzakta 2.360 üçgen.

### Riyad: Kingdom Centre ve Al Faisaliah

[Kingdom Centre](https://www.arup.com/projects/kingdom-centre/) 302 m, planı [76,8 × 37,8 m sivri oval, köprüsü 56 m'dir](https://skyscraperpage.com/b38/riyadh/kingdom-centre). OSM uç parçalarından ekseni 333,75° ölçüldü. [Al Faisaliah](https://www.fosterandpartners.com/projects/al-faisaliah-center/) 267 m, [24 m'lik cam küresi](https://www.mandarinoriental.com.cn/en/riyadh/olaya/explore/the-globe-experience) yaklaşık 200 m'dedir. Kare plan OSM'de 41 m'dir. İki kulenin alışveriş merkezleri şehirde kalır, kuleler onların içinden yükselir. Kingdom yakında 8.304, uzakta 608, Al Faisaliah 2.146 ve 394 üçgen.

### Doha: Doha Kulesi ve Tornado Tower

[Doha Kulesi](https://www.jeannouvel.com/en/projects/doha-9-high-rise-office-tower/) 45 m çapındadır. Kubbe çizimde 229 m'de biter, ışık feneri 231,5, iğne [238,1 m](https://www.skyscrapercenter.com/building/doha-tower/1083)'dir. Yeri [OSM yolu 153463305](https://www.openstreetmap.org/way/153463305), izi 50 m'dir. Ayağını saran 4.819 m²'lik, yüksekliği ölçülmemiş daire gizlenir: mimarın ve [Ağa Han ödülünün](https://the.akdn/akdn/en/how-we-work/our-agencies/aga-khan-trust-culture/akaa/doha-tower) sayfaları orada lobiye inen bir bahçe anlatır. Cephe kafesi tek katmanlı baklava olarak sadeleştirildi. [Tornado Tower](https://en.wikipedia.org/wiki/Tornado_Tower) 195 m'dir, beli dar, çevresi çapraz çelik ağdır. Doha Kulesi yakında 5.348, uzakta 304, Tornado 3.958 ve 490 üçgen.

## Tokyo

İki kulenin ve tapınağın kotları, kesitleri, temel ve açıklıkları `tests/world-landmark-tokyo.test.mjs` içinde ölçülür.

### Tokyo Tower

[OSM 14551-6452 ile 14552-6452](https://www.openstreetmap.org/#map=19/35.65859/139.745444) üzerinden 33,55° ekseninde 14 bina parçası ölçtüm. Bir ayak komşu karede. Ayaklar orta noktadan iki yönde yaklaşık 41 m uzaklıkta. FootTown yaklaşık 76,7 × 53 m, 20 m yüksekliğinde ve doğu köşesi çıkmalı. Alt kafesin 53, 66, 77, 88, 97, 106 ve 120 m kotlarındaki genişlikleri yaklaşık 41,5, 34, 31,3, 28, 25,3, 22,6 ve 19,9 m. Sekizgen ana seyir katı 120–130 m aralığında ve 30 m genişliğinde. Üst bölümlerde 161, 188, 217, 227, 241, 246, 251, 274, 301 ve 311 m eşikleri var.

[İşletme](https://www.tokyotower.co.jp/guidance/) toplam 333 m ve seyir bölümleri için 150 ve 250 m etiketlerini, [Takenaka](https://www.takenaka.co.jp/solution/asset/project/07/) 253 m kule ile 80 m anteni belgeliyor. Çizimde zemine göre ölçülen seviyeleri [Tokyo Üniversitesi arşivi](https://repository.dl.itc.u-tokyo.ac.jp/record/2008541/files/A38558.pdf#page=48), [kat kotları](https://arch.hilo-ba.com/buildings/tokyo-tower) ve OSM ile eşleştirdim. [Yedi renk bandı](https://en.tokyotower.co.jp/plan/towerpedia/), [cephe](https://commons.wikimedia.org/wiki/File:Tokyo_Tower_2023.jpg), [kemerli ayaklar](https://commons.wikimedia.org/wiki/File:BaseofTokyoTower.JPG) ve [gece aydınlatması](https://commons.wikimedia.org/wiki/File:Tokyo_Tower_at_night_9.JPG) referans alındı. İnce çaprazlarla anten donanımı sadeleştirildi.

### Tokyo Skytree

[OSM](https://www.openstreetmap.org/#map=19/35.710046/139.810716) 353,1° ekseninde, [14554-6450 karesinde](https://tiles.openfreemap.org/planet/20261220_080001_pt/14/14554/6450.pbf) beş parçadır. Yerel arşiv dışında kalan karenin isteğe bağlı test karşılığı `.cache/simge51/ref/14554-6450.pbf`. Taban köşeleri yaklaşık (0, −37,5), (32,7, 19,1), (−33,7, 18,9) m. Paket 497 m gövde, 634 m anten ve 350 ile 450 m gözlem katlarını gösteriyor. 19 m yüksekliğindeki Solamachi alışveriş merkezi ayrı bırakıldı.

[Tasarımcı Nikken Sekkei'nin kesitindeki](https://www.nikken.co.jp/en/about/p4iusj0000001hyd-att/Journal-2012_Autumn.pdf#page=8) 68 m kenarlı üçgenin 315 m kotunda 32 m çaplı daireye geçişini içbükey köşe ve dışbükey kenar eğrileriyle yaklaştırdım. [Obayashi](https://www.obayashi.co.jp/en/thinking/detail/tokyo_skytree.html) taşıyıcı sistemi, [işletmenin broşürü](https://www.tokyo-skytree.jp/corporate/business/images/brochure.pdf#page=11), [bölümleri](https://www.tokyo-skytree.jp/group/pre-learning/skytree/construction/parts.php) ve [kat haritası](https://www.tokyo-skytree.jp/floor/) 340/345/350 ile 445/450 m katları ve üst galeriyi belgeliyor. Genişleyen bölümün çapları, sarmal yolun eğimi ve anten bantları [yandan](https://commons.wikimedia.org/wiki/File:Tokyo_Skytree_2014_%E2%85%A2.jpg), [aşağıdan](https://commons.wikimedia.org/wiki/File:Worm%27s-eye_view_of_Tokyo_Skytree_with_vertical_symmetry_impression,_a_sunny_day,_in_Japan.jpg), [havadan](https://commons.wikimedia.org/wiki/File:Aerial_view_of_tokyo_skytree.jpg) ve [gece](https://commons.wikimedia.org/wiki/File:Tokyo_Skytree_at_night_%28Iki%29.jpg) görünümlerine göre yorumlandı.

### Zōjō-ji, Daiden ve Sangedatsumon

[OSM ana salon izi](https://www.openstreetmap.org/#map=19/35.6574275/139.7482941) 14552-6452 karesinde 276,4° yönünde 51,7 × 54,7 m. [Kapı](https://www.openstreetmap.org/#map=20/35.6572619/139.7500009) 14552-6453 karesinde (−1,1, 155,3) m konumunda. 28,4 × 17,1 m saçak ve 21 m yükseklik ölçüldü. Çizimde kapı ayrı arazi örneği alır. [Tapınağın yerleşim planı](https://www.zojoji.or.jp/keidai/), [kapı açıklaması](https://www.zojoji.or.jp/mame/) ve [Sangedatsumon](https://www.zojoji.or.jp/sangedatsumon/) 19,5 × 9 m taşıyıcı, beş göz ve üç açık geçidi gösteriyor.

[Tapınak](https://www.zojoji.or.jp/en/) 1974'te yeniden yapılan Daiden'i, [Nippon Steel](https://www.nipponsteel.com/en/news/20211129_100.html) titanyum çatı yenilemesini belgeliyor. Paketin ana salon yüksekliği varsayılan 5 m olduğu için [ikincil kaynakta verilen](https://19590410.blog.fc2.com/blog-entry-234.html) yaklaşık 23 m tepe kotunu kullandım. [Cephe](https://commons.wikimedia.org/wiki/File:Z%C5%8Dj%C5%8D-ji_20241021.jpg), [çatı planı](https://commons.wikimedia.org/wiki/File:Zojo-ji_temple_from_Tokyo_Tower.jpg) ve [kapı](https://commons.wikimedia.org/wiki/File:Zojo-ji_sanmon.jpg) fotoğrafları ahşap birleşim, kademeli saçak, mahya ve merdiven oranlarına temel oldu.

### Tokyo Büyükşehir Belediyesi

[Belediyenin yapısal belgesi](https://www.zaimu.metro.tokyo.lg.jp/documents/d/zaimu/20l5k201) 243,4 m yükseklik, 108,8 × 44,8 m plan ve 44,8 m genişliğinde iki kule verir, ekseni OSM'den 349°'dir. [Cepheyi üreten firma](https://t-cw.co.jp/archive/%E6%9D%B1%E4%BA%AC%E9%83%BD%E5%BA%81%E7%AC%AC%E4%B8%80%E6%9C%AC%E5%BA%81%E8%88%8E) kulelerin üst bölümünün gövdeye göre 45° döndüğünü yazar. Kademeler (133, 176, 207 m) OSM parçalarındandır. Tepedeki açık çerçevenin ölçüsü ve çanakların yeri fotoğraftan yaklaşıktır. Yakında 7.446, uzakta 1.234 üçgen.

### Mode Gakuen Cocoon Tower

[203,65 m](https://en.tangeweb.com/works/works_no-188/). [Arup Journal 2/2009](http://www.epab.bme.hu/oktatas/2014-2015-2/v-CA-B-MS/FreeForm/Examples/Cocoon.pdf) kabukların 24 m genişlikte, konferans yapısının 29,7 m yükseklikte olduğunu verir. Üç kabuğun yönü ve konferans kubbesinin izi OSM'dendir. Gövdenin yükseklik boyunca incelmesi ve kafesin aralığı fotoğraftan yaklaşıktır, kafes düzenli çizildi, gerçekte şeritlerin genişliği değişir. Yakında 7.836, uzakta 1.572 üçgen.

### Sensō-ji

Ana salon, Hōzōmon ve beş katlı pagoda. Ölçüler tapınağın sayfalarından ([salon](https://www.senso-ji.jp/guide/guide04.html), [kapı](https://www.senso-ji.jp/guide/guide03.html), [pagoda](https://www.senso-ji.jp/guide/guide06.html)): salon 34,5 × 32,7 m, mahyası 29,4 m; kapı 21,7 m; pagoda yerden 53,32 m, tepesindeki bronz direk 15,07 m. Yerler ve 5,65°'lik eksen OSM'dendir. Pagodanın çevresindeki yapı ve avludaki dükkânlar şehirde kalır, setin `places` kaydı onları 5 m'de tutar. Kaminarimon çizilmedi, hiçbir yazı çizilmedi. Tapınak `sacred: true` taşır. Yakında 8.258, uzakta 1.667 üçgen.

### Tokyo İstasyonu, Marunouchi

[JR East](https://www.jreast.co.jp/press/2001_2/20020208/data.html) 335 m cephe, 37,6 m kubbe ve 46,1 m tepe, [Kajima](https://www.kajima.co.jp/tech/tokyo_station/data/) 16,7 m saçak verir. OSM izinin ana gövdesi 305 m'dir, model onu izler. Kubbenin altındaki açıklık [20 m](https://www.jreast.co.jp/development/tech/pdf_52/tech-52-65-70.pdf)'dir. Bakır [yapay yeşillendirilmedi](https://www.ejrcf.or.jp/jrtr/jrtr61/6_15.html), modelde kahverengidir. Sekizgen salonlar, kırık güney kanadı ve ortadaki giriş OSM'dendir. Pencere aralığı, çatı pencereleri ve köşe kuleleri [fotoğraflardan](https://commons.wikimedia.org/wiki/File:Tokyo_Station_Marunouchi_Building_-_Tokyo,_2019_-_243.jpg) yaklaşıktır. Peronların çatıları şehirde kalır, meydandaki saçaklarla birlikte `places` kaydı onları 5 m'de tutar. En yakındaki haritada 20 m ölçülüdür, yüksek kalır. Yakında 9.205, uzakta 2.317 üçgen.

## Hong Kong

Beş kulenin yeri ve planı OSM'den, boyları ve kademeleri aşağıdaki kaynaklardan veya CTBUH'dandır. Ölçüler `tests/world-landmark-eastasia.test.mjs` içinde denetlenir.

- **International Commerce Centre**, 484 m ([KPF](https://www.kpf.com/project/international-commerce-centre), [Arup](https://www.arup.com/en-us/projects/international-commerce-center/)). Haritada kulenin yalnız gizli dış hattı ve ayağındaki parçalar vardır. Kuzeydeki uzun giriş holü ("kuyruk") OSM parçalarından çizildi. Güneydeki saçak, çevre yolu altından geçtiği için kısadır. Alttaki alışveriş merkezi ve istasyon şehirde kalır. 2.524 ve 764 üçgen.
- **Bank of China**, 367,4 m, 52 m kenarlı karenin dört üçgen prizması bir, iki, üç ve beş çapraz modülde biter ([PCF](https://pcfarchitects.com/projects/bank-of-china-tower/), [LERA](https://www.lera.com/bank-of-china-tower), [CTBUH](https://www.skyscrapercenter.com/building/bank-of-china-tower/287)). 1.514 ve 630 üçgen.
- **Two IFC**, 412 m, tepesi taç gibi dilimlidir. 6.330 ve 1.990 üçgen.
- **Central Plaza**, 374 m, köşeleri kesik üçgen plan, gümüş cam, her yüzün ortasında beyaz çizgili altın alan, gri piramit ve direk. Renkler fotoğraftandır. 3.382 ve 1.170 üçgen.
- **HSBC Merkez Binası**: 178,8 m, asma kirişler, dıştaki merdivenler ve çatı vinçleri. Batısındaki 185 m'lik kule Standard Chartered'ındır ve şehirde kalır. 6.252 ve 2.164 üçgen.

## Singapur

- **Marina Bay Sands**: 340 m uzunluğunda ve 38 m genişliğinde bir güverte üç kulenin üstündedir, kuzeyde 66,5 m boşlukta uzanır (modelde yaklaşık 58 m) ([Arup Journal 1/2012](https://www.arup.com/globalassets/downloads/arup-journal/the-arup-journal-2012-issue-1.pdf)). Her kulenin batı dilimi dike yakındır, doğu dilimi aşağıda dışa açılır. Eğrinin biçimi fotoğraftandır. Alışveriş merkezi şehirde kalır. 6.410 ve 1.009 üçgen.
- **ArtScience Müzesi**: on parmak. Uçların yeri OSM'dendir. Harita en yüksek ucu 26 m verir, yukarıdaki Arup Journal yaklaşık 62 m verir, model 60 m'dir. Öbür uçların boyları fotoğraf orantısından tahmindir. 1.654 ve 638 üçgen.
- **Süper ağaçlar**: 18 ağacın 15'i, 32–51 m (en yüksek ağacın tepesindeki teras dahil), 22 m yüksekteki yürüyüş yolu OSM izindedir ve iki ağacı halka gibi sarar, köprü katmanı aynı yolu çizmez (`bridge-sites.js`) ([Ingenia](https://www.ingenia.org.uk/articles/singapores-supertrees/), [Atelier Ten](https://www.atelierten.com/articles/in-depth-gardens-by-the-bay/)). Kaynaklar 25–50 m verir, tek tek boylar haritadaki sıraya göre dağıtıldı. Kalan üç ağaç haritada yoktur, çizilmedi. 11.954 ve 2.059 üçgen.
- **Cam kubbeler**: Flower Dome 38 m, Cloud Forest 58 m, camın dışında güneyde sık, kuzeyde açılan beyaz kemerler, gece ışıklıdır ([WilkinsonEyre](https://wilkinsoneyre.com/projects/cooled-conservatories-gardens-by-the-bay), [yapı bildirisi](https://rpsonline.com.sg/proceedings/9789810771379/pdf/304.pdf)). Süper ağaçların üçü bu kayıttadır. 6.073 ve 1.391 üçgen.
- **Esplanade**: iki kabuğun izi ve 35 m'si OSM'dendir, güneşliklerin sayısı azaltıldı. 5.762 ve 570 üçgen.
- **Singapore Flyer**: 165 m, kabinlerle 150 m'lik teker, 28 kabin (Arup Journal 2/2008). Üç katlı terminal OSM'deki açık avlulu halkadır, teker avlunun içinde döner. Tekerin düzlemi OSM'deki kabinlerden ölçüldü. 3.317 ve 1.481 üçgen.

## Şanghay

Yerler ve izler OSM'dendir, alt yapıların izi birkaç köşeyle sadeleştirildi. `tests/world-landmark-eastasia-north.test.mjs` boyu, yönü, temel derinliğini, havada kalan parçayı, uzak modelin gece ışığını ve aşağıdaki ana ölçüleri denetler.

- **Doğu İncisi Kulesi**, 468 m: 50, 45 ve 14 m'lik üç küre, 9 m'lik üç sütun, 60 derece yatık üç ayak ([Structurae](https://structurae.net/en/structures/oriental-pearl-radio-television-tower)). Tabandaki üç süs küresi çizilmedi. Nehrin kıyısındadır, temelleri 12 m iner. 11.492 ve 1.473 üçgen.
- **Şanghay Kulesi**, 632 m: dış cam 45 ve 605 m arasında 120 derece döner ve %55,86'ya küçülür ([Gensler](https://www.gensler.com/uploads/document/242/file/Shanghai_Tower_Facade_Design_Process_11_10_2011.pdf)). Köşedeki yarık güneybatıda başlar, saat yönünde dönüp kuzeyde biter, taç yarıktan saat yönünde yükselir (OSM'nin çatı kademeleri). 8.268 ve 1.169 üçgen.
- **Şanghay Dünya Finans Merkezi**, 492 m, tepesindeki yamuk açıklık gerçektir, içinden gökyüzü görünür. Açıklık altta 51 m, üstte 65 m geniştir. Önden çekilmiş bir fotoğrafta bu değerler kulenin genişliğinin %60'ı ve %77'si çıktı. Alışveriş salonu OSM izindedir. 3.876 ve 878 üçgen.
- **Jin Mao**, 420,5 m, yukarı çıktıkça sıklaşan pagoda kademeleri ([Britannica](https://kids.britannica.com/scholars/article/Jin-Mao-Tower/571055)). Kademelerin aralığı yaklaşıktır. 9.547 ve 2.173 üçgen.

## Seul

- **N Seul Kulesi**: 135,7 m kule ve 101 m anten ([işletme](https://www.nseoultower.co.kr/eng/global/intro2.asp)). Kulenin 68 m batısında kırmızı beyaz bir kafes direk durur. OSM onu 60 m'lik bir bina gibi kaydeder. İki fotoğrafta direğin ucu kulenin tabanından 110 m yukarıdadır, bu yüzden direk 110 m çizildi ve şehrin bloğu gizlendi. 2.980 ve 802 üçgen.
- **Lotte World Kulesi**, 554,5 m, iki yanında boydan boya yarık. Yanındaki alışveriş merkezi şehirde kalır. 5.942 ve 512 üçgen.
- **63 Binası**: yayımlanan boy 249,6 m, model çatıda 249 m, çatıdaki donanımla 254,6 m'dir. 274 m'ye çıkan anten çizilmedi. Cephe düz altın camdır. Dar yüzlerin ortasında gri camlı bir çekirdek vardır, 81 ve 151 m'de ikişer koyu kuşak geçer. Kuşakların yeri iki fotoğraftan ölçüldü. 5.066 ve 576 üçgen.
- **Gyeongbokgung Sarayı**: Geunjeongjeon (30 × 21 m, 22,5 m, 2,72 m'lik iki kademeli taş set üstünde), avlusu ve revakları, Geunjeongmun, Heungnyemun, Sajeongjeon, göletteki 48 granit ayaklı Gyeonghoeru (34,4 × 28,5 m) ve Gwanghwamun. Çatıların tepesi modelde sırt süsleriyle birkaç metre daha yüksektir. 22,5 m'nin kaynağı bulunamadı, bir ölçüm 22,0 m verir. Arkadaki iç saray şehirde kalır, Sajeongmun'un yerinde revak sürer. Üç kapının kırma çatısı vardır, üçgen alınlık yalnız salonlardadır. 10.832 ve 2.272 üçgen.

## Pekin

- **Yasak Şehir**: 8,13 m'lik üç kademeli mermer set üstünde Taihedian (tepesi avludan 35 m), Zhonghedian ve Baohedian, iki yan köşk ve Taihemen ([Saray Müzesi](https://www.dpm.org.cn/explore/building/236465.html)). Yan kapılar, revaklar ve kuzeydeki iç saray şehirdendir. Setin yan merdivenleri, üstündeki ejder başları ve buhurdanlar çizilmedi. Kademeler eşit yüksekliktedir, gerçekte alttaki daha yüksektir. 11.156 ve 1.819 üçgen.
- **Meridyen Kapısı**: 12 m'lik U duvar, 60 m genişliğindeki ana salon ve dört köşk, 37,95 m ([Pekin turizm kurumu](https://s.visitbeijing.com.cn/attraction/120916)). Yanlardaki iki küçük geçit ile çan ve davul köşkleri çizilmedi. Yükseklik verisi kapının bir kısmını zemin sayar, bu yüzden model 1,5 m aşağıda durur (`sinkM`). 4.946 ve 1.076 üçgen.
- **Tiananmen Kapısı**, 34,7 m. Orta kemerin üstündeki portre boş bir çerçevedir, yanlardaki levhalarda yazı yoktur. Sütunların arasında sekiz fener asılıdır. 3.322 ve 440 üçgen.
- **Gök Tapınağı**: 90,3, 79,3 ve 68,2 m'lik üç yuvarlak set, 5,2 m, üç mavi çatılı salon ([Pekin parkları](http://gygl.beijing.gov.cn/mlgy/mlgy_gyjg01/201912/t20191211_1048233.html)). Bu kaynak toplam boy için 36,8 m, [belediye](https://english.beijing.gov.cn/specials/parktours/guidevisitors/templeofheaven/mustsee/202301/t20230112_2897330.html) 38,2 m verir, 38,2 kullanıldı. Yan salonlar ve avlu kapısı aynı mavi çatıyı taşır. Yükseklik verisi salonun bir kısmını zemin sayar, bu yüzden salon ve setleri 1,5 m aşağıda durur (`sinkM`). Avludaki öbür binalar kendi yerlerindeki zeminde kalır. 10.990 ve 2.052 üçgen.
- **CCTV Merkezi**, 234 m: iki yöne 6 derece yatık iki kule, 234 m'den 194 m'ye eğimli tek bir çatı, 161 m'den sonra havada birleşen köşe, çapraz örgülü cephe ([Arup](https://www.arup.com/globalassets/downloads/arup-journal/the-arup-journal-2005-issue-2.pdf)). Bazı kaynaklar alçak kule için 210 m yazar. Güneybatıdan çekilmiş bir fotoğrafta çatının köşeleri 231, 214 ve 190 m çıktı, bu yüzden 194 m kullanıldı. Örgünün sıklığı yaklaşıktır. 8.282 ve 522 üçgen.
- **CITIC Kulesi** (China Zun), 528 m: tabanda 78, belde 54, tepede 69 m ([Arup](https://www.arup.com/en-us/projects/citic-tower-china-zun/), [KPF](https://www.kpf.com/project/citic-tower-china-zun)). 6.930 ve 1.026 üçgen.
- **Kuş Yuvası**: 332 × 296 m, 43–69 m ([Tongji Üniversitesi](https://structure.tongji.edu.cn/info/1357/4193.htm)), 24 kolon ([Arup](https://www.arup.com/globalassets/downloads/arup-journal/the-arup-journal-2009-issue-1.pdf)). Ara çeliklerin yeri rastgeledir. 9.876 ve 2.328 üçgen.
- **Opera binası** (Ulusal Gösteri Sanatları Merkezi): 212 × 144 × 46 m titanyum kabuk ve ortasında açılan cam perde. Çevresindeki gölet haritanın kendi suyudur, suyun altından geçen giriş çizilmedi. 4.016 ve 544 üçgen.

90 m'lik yükseklik verisi çatıları ve şantiyeleri de zemin sayar. Bu yüzden Kuş Yuvası 45 m'lik bir tepenin üstünde, CITIC Kulesi bir çukurun içinde duruyordu. `relief-repairs.js` bu yerlerde çevredeki sokakların yüksekliğini yazar. Liste altı noktadır (biri Sidney'de, ikisi Melbourne'dedir), en geniş daire Sidney'de 515 m'dir (daha dar bir eğimde George Street rampa gibi dikleşiyordu) ve toplam 330 örnek değişir. En yakın pist Sidney havaalanınındır, ucu Kraliçe Victoria Çarşısı'na 7,2 km uzaktadır. Helikopter alanları sayılmaz. CITIC Kulesi'nin 330 m güneyinde şantiye çukurundan tek örneklik, 11 m derin bir artık kalır. Resim, uçuş ve binalar aynı düzeltilmiş sayfayı okur, başka hiçbir örnek değişmez (`tests/world-relief-repairs.test.mjs`, `WORLD_AIRPORTS` bütün pist kataloğunu da denetler). Rota planlayıcısı ham veriyi okumayı sürdürür.

## Bangkok

- **Wat Arun**: kaynaklar orta kule için farklı boylar verir: [UNESCO](https://whc.unesco.org/en/tentativelists/6821/) 61,2 m, [SAC](https://seaarts.sac.or.th/artwork/11?lang=en) 66,8 m, [Vikipedi](https://th.wikipedia.org/wiki/พระปรางค์วัดอรุณราชวรารามราชวรมหาวิหาร) 81,85 m. Köşe kulelerinin arası OSM'de 42 m'dir. İki fotoğraf bu uzunlukla ölçüldü ve orta kule 56–57 m çıktı, ölçümün payı 2,5 m'dir. Buna en yakın kaynak 61,2 m olduğu için o kullanıldı. Setler 12,7 ve 20,4 m'de, köşe kulelerinin ucu 26,7 m'dedir, bunlar da fotoğraftan ölçüldü. Dört köşe kulesi, dört köşk, dik merdivenler, porselen renginde kuşaklar. Heykeller çizilmedi. Setin temeli nehir kıyısı için 12 m iner. 9.018 ve 1.833 üçgen.
- **Wat Phra Kaew**: Zümrüt Buda şapeli, altın chedi, kütüphane, haç planlı kraliyet panteonu, kuzeydeki salon ve sekiz renkli kule. Plan OSM'den, renkler fotoğraflardandır. Yükseklikler (en çok 41 m) yaklaşıktır. Çevredeki resimli revak ve küçük köşkler şehirde kalır. 10.252 ve 2.354 üçgen.
- **Büyük Saray, Chakri Maha Prasat**: üç katlı Avrupa cephesi, üç Tay kulesi ve arkadaki salon. Yayımlanmış bir boy bulunamadı. OSM'deki 87 m'lik cepheyle iki fotoğraf ölçüldü: orta kule 50 ve 55 m, yan kuleler 41 ve 46 m çıktı. Modelde 51 ve 42 m kullanıldı. Kiremitler turuncu kırmızı, kenarları yeşildir. 6.918 ve 1.568 üçgen.
- **MahaNakhon**, 314,2 m, 39,4 m kenarlı kule. Çevresinde dönen piksellerin yönü ve yüksekliği OSM'nin 4 m'lik kademelerinden, tek tek yerleri yaklaşıktır. Alt yapının terasları OSM izindedir. 6.724 ve 1.750 üçgen.

Wat Arun ile Wat Phra Kaew `sacred: true` taşır. Gök Tapınağı bugün park ve müzedir, işaretli değildir. Çatı ve teras parçaları `landmark-eaves.js` içindedir (`tiled`, `storey`, `doubleRoof`, `terrace`, `flight`, `doorway`).

## Sidney

Yerler ve izler OSM'dendir. `tests/world-landmark-oceania.test.mjs` Avustralya ve Yeni Zelanda'daki on dört modelin boyunu, yönünü, temel derinliğini, havada kalan parçayı, uzak modelin gece ışığını ve aşağıdaki ana ölçüleri denetler. Opera binası ile Liman Köprüsü eskiden beri vardır.

- **Sidney Kulesi**, 309 m: 6,7 m'lik gövde, altın renkli 31 m'lik başlık, 56 çelik halat ([işletme](https://www.sydneytowereye.com.au/media/mnojzxnr/ste-fact-sheet-2025.pdf)). Halatlar belde daralan iki ailedir, uzak modelde dokuzar tanedir. Ayağındaki alışveriş merkezi şehirde kalır. 4.820 ve 1.102 üçgen.
- **Kraliçe Victoria Çarşısı**: 190 × 30 m kumtaşı, ortada 19 m'lik, tepesi 60 m'de bakır kubbe, çatıda 20 küçük kubbe ([Sidney Belediyesi](https://news.cityofsydney.nsw.gov.au/articles/celebrating-120-years-of-the-queen-victoria-building)). Belediye boyu 58 m yazar, başka kaynaklar 60 m. Yükseklik verisi çevredeki kuleleri zemin saydığı için çarşının kuzey ucu 15 m gömülüyordu, `relief-repairs.js` burayı 26 m'de düzler. 11.162 ve 1.606 üçgen.
- **Aziz Meryem Katedrali**: 107 m, orta kule 46 m, güneydeki iki külah 74,6 m ([katedral](https://stmaryscathedral.org.au/wp-content/uploads/2025/05/Selfguided-tour-flyer-v1-220318.pdf)). Çatı sırtı OSM'deki gibi 30,3 m'dir. Kuzeydoğudaki toplantı salonu da modeldedir. 5.276 ve 1.942 üçgen.
- **Crown Sydney**, 271,3 m: üç yapraklı plan tepeye kadar 60 derece döner ([WilkinsonEyre](https://wilkinsoneyre.com/projects/one-barangaroo)). Otelin yaprağı OSM'ye göre 110 m'de biter. Alt yapının boyu OSM'de 40 m'dir, fotoğraflarda daha alçaktır, modelde 27 m'dir. 9.913 ve 1.211 üçgen.

## Melbourne

- **Eureka Kulesi**, 297,3 m, 91 kat: üstteki on kat altın kaplama, iki yüzde kırmızı şerit ([Vikipedi](https://en.wikipedia.org/wiki/Eureka_Tower)). Yan kanatlar OSM'ye göre 177 ve 207 m'dir. 3.958 ve 992 üçgen.
- **Australia 108**, 316,7 m: 69–71. katlarda dışa taşan altın yıldız ([ArchitectureAU](https://architectureau.com/articles/australia-108/), [Multiplex](https://www.multiplex.global/projects/australia-108/)). Beyaz kuşakların yeri fotoğraftandır. 7.403 ve 1.399 üçgen.
- **Sanat Merkezi**: 10 m'lik direğiyle 162 m'lik kafes külah ve tiyatroların üstüne yayılan altın renkli etek. Kafesin sıklığı yaklaşıktır. Külahın altındaki 50 m'lik OSM bloğu (sahne kulesi) yerine ince bir göbek çizildi. Kuzeydeki yuvarlak konser salonu (Hamer Hall) şehirde kalır. 6.110 ve 1.549 üçgen.
- **Kriket Sahası** (MCG): 174 × 149 m saha, altı ışık kulesi 75 m, başlıklarıyla 85 m ([MCG](https://www.mcg.org.au/about/stadium-operations/light-towers)). Tribün halkası sadeleştirilmiş bir ovaldir, dışına taşan merdivenler çizilmedi. Yükseklik verisi tribünleri tepe saydığı için saha toprağın altında kalıyordu, zemin 10 m'de düzlendi. 3.692 ve 1.350 üçgen.
- **Flinders Street İstasyonu**: 1910'un sarı ve kırmızı cephesi, bakır kubbe, 3,35 m'lik saat. Kubbenin ve saat kulesinin boyu için kaynaklar çelişir (64, 75 ve 91 m). Kubbenin kasnağı OSM izindedir (18 m). Boylar fotoğraflardan orantıyla ölçüldü: kubbe 50 m, saat kulesi 49,5 m. Bunlar tahmindir. Saat kulesi OSM'deki yerindedir. Peron çatıları şehirde kalır, ama 5 m'lik metal saçaklardır. Yükseklik verisindeki kuleler orta bölümde zemin katı 4 m gömüyordu, `relief-repairs.js` burayı 10,5 m'de düzler. 5.267 ve 1.747 üçgen.
- **Kraliyet Sergi Binası**, 1880: 152 m'lik salon (köşe köşkleriyle modelde 172 m), 18,3 m'lik sekiz köşeli kubbe 68 m, bayrak direği 78 m ([miras kaydı](https://vhd.heritagecouncil.vic.gov.au/places/65372)). Kuzeydeki Melbourne Müzesi şehirde kalır. 10.374 ve 1.260 üçgen.
- **Anma Anıtı** (Shrine of Remembrance): kuzeyde ve güneyde sekiz Dor sütunu, [basamaklı bakır çatı](https://www.shrine.org.au/shrine-stories-roof). Yayımlanmış bir boy bulunamadı. İçerideki ışıklık tabandan yaklaşık 67 ayak (20,4 m) yukarıdadır ([koruma planı](https://images.heritage.vic.gov.au/attachment/64891)), çatının ucu dışarıda tabandan 23 m, üstündeki simgeyle model zeminden 31,3 m'dir. OSM 5 m verir. 3.100 ve 1.018 üçgen.

## Auckland ve Queenstown

- **Gökyüzü Kulesi**, 328 m: 12 m'lik beton gövde, sekiz eğik ayak, 182–194 m arası seyir katları, 220 m'de üst kat, 92,6 m direk (boy ve katlar [işletmeden](https://skycityauckland.co.nz/sky-tower/), ayaklar [yapım bilgilerinden](https://www.skycitydarwin.com/skycity/auckland/sky-tower/construction-facts/construction-facts_home/)). Kumarhane ve otel şehirde kalır. 4.491 ve 1.410 üçgen.
- **Savaş Anıtı Müzesi**: 1929'un sekiz sütunlu kuzey cephesi, 1960'ın güney eki, avlunun üstünde 48 m'lik dalgalı kubbe (tarihi: [Engineering New Zealand](https://www.engineeringnz.org/programmes/heritage/engineering-heritage-records/buildings/auckland-war-memorial-museum/)). Kubbenin çapı OSM ile uyuşur, yükseklikler fotoğraftan ölçüldü. 2.822 ve 758 üçgen.
- **Teleferik istasyonu** (Skyline Queenstown), Bob's Peak'te. Ek bina [Mart 2026'da açıldı](https://skylineenterprises.co.nz/media-releases/skyline-queenstown-opens-new-extension/), eski üst yapının yerine yenisi yapılıyor ([proje](https://queenstown.skyline.co.nz/project-skyline/)). Model OSM'deki izi izleyen sade bir çizimdir, cephe ve boy yaklaşıktır. Doğu köşesinde zemin 24 m alçaldığından cam katlar yamaç boyunca iner; bu katlar tahmindir. Model 20 m yukarıda çizilip o kadar gömülür (`sinkM`), temeli 44 m iner. 694 ve 288 üçgen.

## Ankara

`tests/world-landmark-ankara.test.mjs` sütunlar arasındaki boşlukları, merdivenleri, seyir katlarını, caminin kubbe ve şerefelerini ve alt yapıyla arazi uyumunu ölçer.

### Anıtkabir

[OSM mozolesi](https://www.openstreetmap.org/#map=19/39.9256365/32.8380141) 9686-6207 karesinde 52,15° yönünde. 50,9 × 62,1 m üst plak, 22 ve 25 m kotları, 12 m alt blok ve 15 m iç duvarlar ölçüldü. Mevcut paket, ara sütunların yaklaşık 1,6 m genişlikteki izlerini küçük parça filtresinin altında bırakıyor. Ön sıra merkezleri yaklaşık X = ±3, ±7,5, ±12,1 ve ±17,2 m. Kapı eksenine göre eşit aralık kullandım. [Kültür ve Turizm Bakanlığı](https://dosim.ktb.gov.tr/TR-317252/anitkabir.html) ölçüsündeki 52 × 72 m tabanı merdiven sahanlığıyla, 17 m yüksekliği üst yapı olarak aldım. [Anıtkabir Komutanlığı](https://www.anitkabir.tsk.tr/02_insaasi/anit_blok_hakkinda.html) köşeler hariç önde ve arkada sekizer, yanlarda on dörder sütun, 14,4 m sütun boyu, 42 basamak ve düz kurşun çatı veriyor. Kaplamalar için [taşların açıklaması](https://www.anitkabir.tsk.tr/02_insaasi/mimari_ozellikleri.html), [cephe](https://commons.wikimedia.org/wiki/File:Ataturk%27s_Mausoleum_%286225341313%29.jpg), [köşe](https://commons.wikimedia.org/wiki/File:Turkey_%2868737711%29.jpeg), [kürsü](https://commons.wikimedia.org/wiki/File:An%C4%B1tkabir%2C_An%C4%B1ttepe_01.jpg) ve [lahit](https://commons.wikimedia.org/wiki/File:Ankara_asv2021-10_img08_An%C4%B1tkabir.jpg) kullanıldı. Yazı ve rölyefler uzaktan algılanan kabartma düzenine indirgendi.

Paketin yaya yolları basamaklarda Z = 31–65 m, kuleli kanatlar X = ±48 m, güneybatı duvarı Z ≈ 188 m, [Aslanlı Yol girişi](https://www.openstreetmap.org/#map=19/39.9271769/32.8347126) 9686-6206 karesinde X ≈ −308 m. 129 × 84,25 m avlu, 373 halı alanı, 262,2 × 12,8 m yol ve ikili dizilen 24 aslan için Komutanlığın ölçüleri ve [meydan](https://commons.wikimedia.org/wiki/File:An%C4%B1tkabir%2C_Zafer_Alan%C4%B1.JPG), [kule](https://commons.wikimedia.org/wiki/File:Pavillion_at_An%C4%B1tkabir.jpg), [yol](https://commons.wikimedia.org/wiki/File:An%C4%B1tkabir_in_Ankara_Turkey_by_Mardetanha_%2840%29.JPG), [aslan](https://commons.wikimedia.org/wiki/File:Turkije3_2014_010_%2815080445834%29.jpg) fotoğrafları esas alındı. Motifler, heykellerin konum aralıkları ve avlunun kaba araziyi aşan 2,34 m kotu yaklaşık. [Bayrak direği](https://www.aa.com.tr/tr/turkiye/anitkabirde-63-yillik-nobet-degisimi/215902) ve [Çankaya merdivenleri](https://kirsehir.ktb.gov.tr/TR-186104/anitkabir.html) ayrı işlendi. 33,53 m boy kaideyle birlikte gösterilir. Arşiv testi bu alanda en uzak kulenin köşesine kadar genişletilir.

### Atakule

[OSM 9687-6209](https://www.openstreetmap.org/#map=19/39.8861358/32.8561377) içinde iç içe iki 125 m kule izi 22,9 × 22,4 ve 10,1 × 9,6 m. Baza 117,2 × 100,2 m sınırında, 5.741 m². Köşeleri coğrafi doğu ve güney metreleriyle çizdim. [İşletme](https://atakule.com.tr/kule-seyir-terasi/) ve [Ankara İl Kültür ve Turizm Müdürlüğü](https://ankara.ktb.gov.tr/TR-396152/atakule.html) 125 m yükseklik, il müdürlüğü 111,8 m döner restoran verir. Kafenin 99,8 m ve açık terasın 103,8 m kotları için [Çankaya Üniversitesi](https://mme2017.cankaya.edu.tr/about-ankara/atakule/) kullanıldı. [Kafes detayı](https://commons.wikimedia.org/wiki/File:Ankara_asv2021-10_img17_Atakule.jpg), [gövde](https://commons.wikimedia.org/wiki/File:Ankara_asv2021-10_img16_Atakule.jpg), [giriş](https://commons.wikimedia.org/wiki/File:Ankara_asv2021-10_img10_Atakule.jpg) ve [yenilenen bazanın mimari açıklaması](https://ekoyapidergisi.org/yenilenen-yuzuyle-atakule/) kuzeyde cam, caddelerde mağaza ve bronz kullanımına kaynak oldu. AVM'nin 5 m varsayılan paketi yerine üst yolun arazi farkı ve fotoğraf oranlarıyla yaklaşık 20,5 m çatı, teras ve ışıklık çizildi.

### Kocatepe Camii

[OSM 9687-6207](https://www.openstreetmap.org/#map=19/39.91655/32.860778) kıble doğrultusunda 159,55°. Ana dış kasnak yaklaşık 27,4 m çap, üst gövde 53,3 × 48,2 m. Dört minare merkezi (−28,7, −23,2), (32,9, −22,1), (−30,5, 28,2), (32,7, 30,3) m. Ana yapı ve avlunun birleşik dış çizgisi Z = −26,7 ile 70 m arasında. Üst yapının altı parçasında yükseklik 5 m varsayılmış. 22.249 m², 4 m yüksekliğindeki mevcut kaide ve güney ekleri korunur. Üst yapının tamamı kaidenin (36,4, 24,1) m konumundaki arazi örneğine oturur. Çakışmayı önlemek için avlu döşemesinde 18 cm pay var.

[Türkiye Diyanet Vakfı](https://tdv.org/tr-TR/proje/ankara-kocatepe-camii/), [Çankaya Kaymakamlığı](https://cankayakaymakamligi.gov.tr/kocatepe-camii) ve [MEB](https://ankara.meb.gov.tr/meb_iys_dosyalar/2025_02/07102248_sehirlerimizankara_31102024_kucuk1.pdf#page=105) kaynaklarına göre ana bölüm 64 × 67 m, ana kubbe 25,5 m çapında ve 48,5 m yükseklikte, dört minare 88 m. Çapı üst kabuğun başlangıcında, yüksekliği alem altında aldım. [Dört büyük ve on iki küçük yarım kubbe](https://www.trthaber.com/haber/kultur-sanat/kocatepe-camiide-selimiye-ve-sultanahmet-izleri-381862.html) ile köşe kubbeleri farklı kesitlere sahiptir. [Gündüz](https://commons.wikimedia.org/wiki/File:Ankara_asv2021-10_img40_Kocatepe_Mosque.jpg), [yan](https://commons.wikimedia.org/wiki/File:Kocatepe_Camii_Ankara_edit.JPG), [şerefe](https://commons.wikimedia.org/wiki/File:Minaret_Kocatepe.jpg) ve [gece](https://commons.wikimedia.org/wiki/File:ANKARA_KOCATEPE_CAM%C4%B0%C4%B0.jpg) fotoğrafları kurşun dilimlere, üçer şerefeye ve ışık dizilerine temel oldu. Revak gözleri ve ara kotlar yaklaşık.

## İzmir

`tests/world-landmark-izmir.test.mjs` dört kadranı, sebilleri, sekizgen duvarları, iskeledeki çatı hatlarını, kulelerin kesitlerini ve aralarındaki açıklığı her iki ayrıntı düzeyinde denetler.

### Konak Saat Kulesi

[OSM basamakları](https://www.openstreetmap.org/way/401790577), [gövde](https://www.openstreetmap.org/way/401866344), [sütun](https://www.openstreetmap.org/way/401868624), [galeri](https://www.openstreetmap.org/way/401935434), [üst bölüm](https://www.openstreetmap.org/way/401936663) ve [saat katı](https://www.openstreetmap.org/way/401936664) ölçüldü. 9426-6295 karesinde küçük parçalar süzülünce en yüksek nokta 8 m'de kalıyor. 329,05° ekseninde haç planlı alt basamağın eni 12,84 m, sekizgen gövde karşılıklı 6,2 m. [İl Kültür ve Turizm Müdürlüğü](https://izmir.ktb.gov.tr/TR-77461/konak.html) ve [İzmir Büyükşehir Belediyesi](https://www.izmir.bel.tr/tr/SaatKulesi/208) kuleyi 25 m, kaidesini 81 m² olarak tarif ediyor. Dört basamak, at nalı kemerler, iki renkli sütunlar, dört sebil ve on iki kurnada [genel görünüş](https://commons.wikimedia.org/wiki/File:Izmir_square_clock_tower.jpg), [üst kat](https://commons.wikimedia.org/wiki/File:Izmir_Saat_Kulesi_Detay.jpg) ve [çeşme](https://commons.wikimedia.org/wiki/File:Izmir_Saat_Kulesi_%C3%87e%C5%9Fme.jpg) kullanıldı. [Yaklaşık 75 cm kadranlar ve 12 sütunlu çan bölümü](https://www.izmirmekanrehberi.com/izmir-kent-rehberi/izmir-saat-kulesi) fotoğraf oranlarıyla yerleştirildi.

### Konak Yalı Camii

9426-6295 karesinde [OSM cami izi](https://www.openstreetmap.org/way/401967283) sekizgen, 94 m² ve 8 m yüksekliğinde. 138° yerel eksende [minare](https://www.openstreetmap.org/way/401967284) (−4,51, 4,12) m noktasında, kayıtlı boyu 12 m. [Çelik, Tanaç Zeren ve Nuhoğlu’nun rölövesinde](https://dergipark.org.tr/tr/download/article-file/4169185#page=12) dış kenarlar 3,95–4 m, harim yaklaşık 61 m². Dış kenar için 3,99 m seçtim, bitişik minarenin merkezini (−4,14, 3,99) m aldım. [İl Kültür ve Turizm Müdürlüğü](https://izmir.ktb.gov.tr/TR-210571/tarihi-camiler.html), [giriş](https://commons.wikimedia.org/wiki/File:TR_Izmir_asv2020-02_img29_Konak_Mosque.jpg) ve [yan cephe](https://commons.wikimedia.org/wiki/File:Konak_Yal%C4%B1_Mosque.jpg) taş, tuğla, saçak ve çini panolarının referansları. 12 m'yi şerefe altındaki gövde olarak yorumladım. Petek, külah ve alemle 21,19 m toplam yükseklik fotoğraf tahmini.

### Konak Pier

[OSM antrepo](https://www.openstreetmap.org/way/1360403893) 9426-6295 karesinde 307,85° eksende 32,5 × 203,6 m. Paket yalnız tek 4 m blok veriyor. [İskele sınırı](https://www.openstreetmap.org/way/1360403892) ve kıyı çizgisi ile deniz ucunda X = −32,61 ile 23,42 m, geniş bölümde yaklaşık −85 ile 23 m ölçüldü. [İZKA liman sempozyumu](https://izkakulturyayinlari.com/wp-content/uploads/2024/12/sempozyum-gecmisten-gunumuze-izmir-limani.pdf#page=72) güney dolgusunu 115 × 50 m veriyor. [Restorasyon ekibi](https://matuistanbul.com/projeler/konak-pier/), [Visit İzmir](https://www.visitizmir.org/tr/Destinasyon/11964), [çatı](https://commons.wikimedia.org/wiki/File:Konak_Pier_%282%29.jpg), [taş söveler](https://commons.wikimedia.org/wiki/File:Konak_Pier_03.jpg) ve [gümrük binası](https://commons.wikimedia.org/wiki/File:Konak_pier.jpg) esas alındı. 96,51 × 49,11 m üç fenerli hol, cam geçit ve çift çatılı depolar kıyıya sığdırıldı. Servis yolu için kıyı ucu Z = 105,19 m'de sonlanıyor. 2,65 m iskele kotu ve kesit yükseklikleri yaklaşık.

### Eski İzmir Hilton

Kuzeydeki [19 m komşu çatı](https://www.openstreetmap.org/#map=20/38.426282/27.1376941) ile arka duvarın iki köşesi çakışıyor. Söve ve pencere payı için arka duvarı yerel +Z yönünde 44 cm geri aldım.

[OSM 9427-6295](https://www.openstreetmap.org/#map=19/38.4258386/27.1372515) içinde 39° eksende 35,5 × 37,4 m sınırlara sahip yamuk plan, 1.207 m² ve 142 m. [The Skyscraper Center](https://www.skyscrapercenter.com/building/wd/4260) yükseklikle örtüşüyor. [Belediye meclisinde işletme bilgisi](https://www.izmir.bel.tr/YuklenenDosyalar/MeclisToplantiTutanak/17042025154228.pdf#page=16) ile [kat sayısı](https://izmir.bel.tr/YuklenenDosyalar/MeclisToplantiTutanak/15082025135652.pdf#page=21) 33 katlı eski oteli tanımlıyor. [Cephe fotoğrafına](https://commons.wikimedia.org/wiki/File:Hilton_%C4%B0zmir%2C_December_2018_%282%29.jpg) göre dişli pencere kuşağında 20 sıra, altta kademeli açıklıklar, üstte geri çekilmiş iki kat ve çatı kutusu işlendi. Kuşak derinliği ve ara kotlar yaklaşık.

### Folkart Towers

[OSM 9428-6293](https://www.openstreetmap.org/#map=18/38.4543008/27.1766407) içinde 334,2° ekseninde 27,8 × 57,2 ve 28 × 56,8 m iki gövde, 102,2 × 57,5 ve 98,6 × 56,7 m iki ayrı 25 m baza ölçüldü. İkinci kule (−3,5, 110,9) m'de kendi zemin kotunu alır. Yaklaşık 54 m ara açık kaldı. [Folkart proje kataloğu](https://folkart.com.tr/upload/media/folkart-towers-catalogue_2021-02-17_10-01-23_2022-02-23_14-55-48.pdf#page=4) ve [Türkçe teknik açıklama](https://folkart.com.tr/upload/media/files_2021-05-04_11-13-04.pdf#page=27) ile OSM'nin 200 m yüksekliğini, 40 katı ve 3,8 m kat aralığını kullandım. [Körfez cephesinin fotoğrafı](https://commons.wikimedia.org/wiki/File:Folkart_2021.jpg) üzerinden cam çıkmanın eğrisi, ayrılan beyaz kollar ve en üstteki eğimli kanatlar kesit noktalarıyla yaklaşık çizildi.

## Antalya

Kaleiçi'ndeki yedi bina parçası 9589-6383 karesinde. Hepsinin paket yüksekliği 5 m. `tests/world-landmark-antalya.test.mjs` iki düzeyde de kesitleri, açık geçitleri ve komşu yollardaki boşlukları ölçer.

### Yivli Minare ve Camii

[OSM cami](https://www.openstreetmap.org/way/154761774) 26,6° ekseninde pakette 26,5 × 14,5 m, tam çizgide 26,1 × 14,3 m. [Doğu girişi](https://www.openstreetmap.org/node/13319984660) (12,97, −2,47), [ayrı minare](https://www.openstreetmap.org/way/1063659246) (20,89, 2,85) m. [Yılmaz ve Tek'in restorasyon makalesinde](https://masrop.org/wp-content/uploads/2018/04/5.Antalya-Yivli-Minare-ve-Camisinin-Restorasyon-Gu_c_lendirme-ve-Zemin-Etu_t-C_al_s_malar_-.pdf#page=9) yaklaşık 27 × 18 m yapı, doğu ve kuzey kapıları, batı tonozu ve 5,37 × 5,28 m minare kaidesi veriliyor. OSM'ye sığan 26,28 × 14,36 m harim, altı kiremit kaplı kubbe ve batıda kırma çatı çizildi. [Valilik](https://www.antalya.gov.tr/kaleici), [kubbe dizisi](https://commons.wikimedia.org/wiki/File:Yivli_Minare_Mosque_02.jpg), [gövde](https://commons.wikimedia.org/wiki/File:Yivli_Minaret_Mosque_Antalya.jpg) ve [tuğla ve çini](https://commons.wikimedia.org/wiki/File:Antalya_Fluted_Minaret_Mosque_minaret_02.jpg) görünüşleri üst örtü ve malzemelere temel oldu.

[UNESCO adaylık kaydı](https://whc.unesco.org/en/tentativelists/6119/) minareyi 38 m, kaideyi 5,5 × 6,5 m tarif ediyor. Düşey ölçülerde [Ülkü Avcı'nın yayımladığı vaziyet planını, kuzey cephesini ve A–A kesitini](https://dergipark.org.tr/tr/download/article-file/193475) esas aldım. Kaide planda yaklaşık 5,22 × 5,18 m. Dokuz taş sırası 3,84 m'de, kare kaide 6,45 m'de, sekizgen pabuç 9,56 m'de bitiyor. Sekiz yivin daralarak yükseldiği gövde, şerefe zemini 30,38 m, korkuluk 31,23 m, petek 34,81 m, külah 38,25 m ve alem 39,62 m kotlarına göre işlendi. Minarenin arazi örneği camiden bağımsız.

### Antalya Saat Kulesi

[OSM burç izi](https://www.openstreetmap.org/way/431455145) 336° eksende yaklaşık 10,1 × 7,1 m. [Belediyenin eski kaydı](https://www.antalya.bel.tr/Content/UserFiles/Files/meclis_toplantilar/2017/TEMMUZ/20170710_26.pdf#page=9) beşgen burcu, kare saat bölümünü, üçlü kemerleri ve 14 m yüksekliği tarif ediyor. [Eski fotoğraftaki](https://commons.wikimedia.org/wiki/File:Antalya_Clock_Tower_01.jpg) dendanlar [2022 restorasyonunda kubbeyle değiştirildi](https://www.aa.com.tr/tr/kultur/antalyanin-simgelerinden-tarihi-saat-kulesi-kubbesine-kavustu/2727292). Dört yeni kadranı [TRT ve AA'nın yakın çekiminden](https://www.trthaber.com/foto-galeri/antalyanin-simgelerinden-tarihi-saat-kulesi-saatine-kavustu/63082.html) ve yüksekliği [DHA'nın 2025 tarihli fotoğraf ve haberinden](https://www.dha.com.tr/foto-galeri/tarihi-saat-kulesi-zamana-yetisemiyor-2631660) aldım. Eski ve yeni kaynaklardaki yükseklik farkının hangi başlangıç kotundan kaynaklandığı belirsiz. Güncel siluette aleme kadar 22 m, burç korkuluğuna kadar yaklaşık 10,88 m seçildi.

### Hadrian Kapısı ve iki burç

[OSM geçit](https://www.openstreetmap.org/way/91728341) 48,4° ekseninde 18,83 × 9,83 m. [Kuzey](https://www.openstreetmap.org/way/1417491954) ve [güney](https://www.openstreetmap.org/way/1417491955) burçlar yaklaşık 8,6 ve 8,3 m genişliğinde, 14,3 m derinlikte. [Ortadaki yaya bağlantısı](https://www.openstreetmap.org/way/707638084) X = 0,14 m. İki uçta [13](https://www.openstreetmap.org/way/707638083) ve [10 basamaklı](https://www.openstreetmap.org/way/760054462) sokaklar var. Çevreyi kazmadan açık kemerler yerleştirildi. Tarihî yol izlerini ve merdivenleri oyun zeminiyle çakıştıracak bir döşeme eklemedim.

[ODTÜ çalışmasındaki restitüsyon](https://open.metu.edu.tr/bitstream/handle/11511/110877/10654261%20Guniz%20Gurer%20Thesis.pdf#page=357) 17,81 m ara, 1,12 × 2,52 × 3,25 m orta ayak, 4,12 m üzengi kotu veriyor. [Sütun ölçüleri](https://open.metu.edu.tr/bitstream/handle/11511/110877/10654261%20Guniz%20Gurer%20Thesis.pdf#page=155) kaide üstünden 4,94 m boy, altta 51 cm çap, üstte 1,28 m saçak. [Üç eş açıklık](https://antalyatouristinformation.com/things-to-do/history/hadrians-gate/) için 4,15 m genişlik alındı. [Genel plan](https://jbmo2013.tubitak.gov.tr/hadriansgate.html), [taş katmanları](https://commons.wikimedia.org/wiki/File:Hadrian_Kap%C4%B1s%C4%B1_%284%29.JPG), [iki burç](https://commons.wikimedia.org/wiki/File:Hadrian%E2%80%99s_Gate%2C_Antalya%2C_Turkey_-_View_Feb_2022.jpg), [sütun çıkmaları](https://commons.wikimedia.org/wiki/File:Hadrian%27s_Gate%2C_Antalya_01.jpg) ve [tonoz altındaki kasetler](https://commons.wikimedia.org/wiki/File:P9271454_Hadrian%27s_Gate_Antalya.jpg) incelendi. Her bir tonozdaki beş sıra kaset, başlık kabartmaları ve iki burcun farklı yükseklikleri görsel yaklaşım.

### Hıdırlık Kulesi

[OSM](https://www.openstreetmap.org/way/110321832) 222° eksende yaklaşık 17,34 × 17,4 m. [Akdeniz Üniversitesi rölöve tezi](https://avesis.akdeniz.edu.tr/yonetilen-tez/92bee2f0-71b2-4b2b-898d-cf84c6c23d01/hidirlik-kulesi-antalyada-bir-anit-mezar-arkeolojisi-rolove-restitusyon-restorasyon-projeleri) 17,20 × 17,30 m kaideyi ve kuzeydoğu girişini, [Kültür ve Turizm Bakanlığı](https://www.ktb.gov.tr/genel/medya/iltanitimbrosuru-eng/antalya_eng.pdf#page=13) yaklaşık 14 m yüksekliği veriyor. [Cephe ayrıntıları](https://www.academia.edu/44733611/Anadoluda_Roma_%C4%B0mparatorluk_D%C3%B6nemi_An%C4%B1tsal_Mezar_Mimarisi_Lisans_Bitirme_%C3%87al%C4%B1%C5%9Fmas%C4%B1) için kapı çerçevesi, yan kapı ve kapatılmış açıklık işlendi.

Tez özetinde 7,95 m **çap** yazıyor. [Deniz yönünden](https://commons.wikimedia.org/wiki/File:H%C4%B1d%C4%B1rl%C4%B1k_Tower_01.jpg) ve [köşeden](https://commons.wikimedia.org/wiki/File:H%C4%B1d%C4%B1rl%C4%B1k_Kulesi.JPG) iki fotoğrafta üst kütle kaidenin genişliğinin yaklaşık %92'sini kaplıyor. Görünür dış çapı bu orandan yaklaşık 15,9 m olarak çizdim. Bu ölçü fotoğraf yorumudur. Taş üst kotu 14 m, bayrak direği ayrıca 5,14 m. Pakette deniz kenarındaki yapının iki köşesi arasında 8 m'yi aşan yapay arazi farkı olduğundan tüm taş yapı giriş kotuna oturuyor.

## Alçak güneşte ışık

Simgelerin ve Eyfel parkının ışığı renklerine işlenir, çizim sırasında hesaplanmaz. Güneş 20 dereceden (varsayılan gündüz) alçaldıkça bu ışık `landmark-light.js` içindeki paylarla azalır. Güneş payı, sahnedeki güneşin atmosferden geçen ışığından gelir. Gök payı, oyunda beyaz bir kutuda ölçülmüş gök ışığına uydurulmuştur. Düz çatıların ayrı bir payı vardır. 20 derece ve üstünde, kapalı havada ve gece renkler değişmez. [Önce ve sonra](../screenshots/landmark-sunset-before-after.webp): 3 derecede altı simge, sonra gündüz Tac Mahal ve gece Eyfel.

## Güneşin yönü

Uzun uçuşta harita ızgarası döner, sahnenin güneşi de onunla döner. Güneşin gerçek yönü her yerde aynı kaldığı için simgenin ışığı da bu sabit yöne göre işlenir (`ctx.sunTurns`). Ayrıntılı Türkiye haritasının içinde güneş o haritanın kendi doğusunu izler, fark Ankara'da 4 derecenin altındadır. [Önce ve sonra](../screenshots/landmark-sun-side-before-after.webp): ızgara 75 derece dönmüşken.
