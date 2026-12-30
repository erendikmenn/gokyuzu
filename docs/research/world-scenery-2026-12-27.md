# İrtifa • Dünya haritası, dağlar ve şehirler

27 Aralık 2026 · Teknik araştırma · Deneysel sürüm

Öncelik konum sürekliliği, pist güvenilirliği ve kare süreleri. Dünyanın tümünde aynı ayrıntıyı peşinen üretmek yerine uçuş koridoruna göre veri isteyelim. Bir bölgenin kalitesini SF ile aynı irtifa, görüş açısı ve cihazda karşılaştıralım. Projelerin belgeleri hangi teknikleri kullandıklarını açıklıyor. İrtifa'daki performansları ayrıca ölçülmeli.

## Başka projelerden yararlanabileceğimiz yöntemler

| Uygulama ve kaynak | Belgelenen yaklaşım | İrtifa'daki deney |
|---|---|---|
| [GeoFS](https://www.geo-fs.com/) | CesiumJS üzerinde küresel görüntü, yükseltilmiş çözünürlük, OSM binaları ve ayrı HD seçeneği | Bir uçuşta düşük ayrıntılı dünya hep erişilebilir olsun. Yaklaşma alanlarında yüksek çözünürlüklü bölge paketlerini öne al. Yapay ayrıntıyı gerçek pist verisinden ayrı tut. |
| [OpenSkyFlight](https://github.com/jeanjerome/OpenSkyFlight) | Terrarium yükseklikleri, piksel başına normal, bakış merkezine öncelik ve kademeler arası yumuşak geçiş | Ekranın altındaki hızla akan zeminle kameranın baktığı tepeyi ayrı önceliklendir. Alçak uçuşta sık dönen kamerada karolar arası geçişi kontrol et. |
| [Overture Flight](https://github.com/brad-richardson/overture-flight) | Rota ve hızla önden yükleme, ayrı iş parçacıklarında geometri, bina ayrıntı seviyeleri ve dinamik çözünürlük | 16× hızda ufuktaki bütün binalar yerine önce yükseklik ve pist, sonra kaba görüntü, en son yakın ayrıntı. Ani rota değişiminde eski istekleri iptal et. |
| [FlightGear World Scenery 3.0](https://wiki.flightgear.org/World_Scenery_3.0) | Düzenli yükseklik ağı, arazi sınıfları ve çizgisel unsurlar | Yol, dere, kıyı ve pist çizgileri, renk dokusu bulanıklaşsa da geometrik olarak yerinde kalsın. |
| [Streets GL](https://github.com/StrandedKitty/streets-gl) ve [X-Plane autogen](https://www.x-plane.com/2016/11/new-autogen-in-x-plane-11/) | Vektör karoları, OSM, bölgeye göre yapı ve yol farkları | Çatı şekli, cephe atlası, yükseklik ve yol genişliğini bölgeye uyarla. Uzakta büyük kütleler ve silüet, yakında çatı kenarı ve gölge. Küçük kırsal yapıları tüm araziye yayma. |
| [Cesium 3D Tiles](https://cesium.com/learn/cesiumjs/ref-doc/Cesium3DTileset.html) | Ekrandaki yaklaşık hata ve bellek sınırı beraber yönetiliyor | Piksel hata eşiğini basınç altında yükselt. Yakın pist yüksekliğini ve ana karoyu alt karolar tamamlanana kadar koru. Eşiklere geri dönüş payı koy. |

## Dağ ve kar deneyi

1. [Copernicus GLO-30 ve GLO-90](https://registry.opendata.aws/copernicus-dem/) küresel taban adayları. 30 m kapsamı eksik yerde 90 m değerlendirilebilir. Bu yüzey modeli binaları ve bitkileri içerebilir. Pistleri, deniz seviyesini ve yükseklik referansını düzeltmeden çarpışmaya aktarma. İsviçre için [swissALTI3D](https://www.swisstopo.admin.ch/en/height-model-swissalti3d) 2 m ve 0,5 m yerel kıyas olanağı veriyor. 0,5 m örnekler yer yer ara değerleme içeriyor. [swisstopo koşulları](https://www.swisstopo.admin.ch/en/terms-of-use-free-geodata-and-geoservices) kaynak belirtmeyi gerektiriyor.
2. [Frostbite arazi sunumu](https://media.contentapi.ea.com/content/dam/eacom/frostbite/files/chapter5-andersson-terrain-rendering-in-frostbite.pdf) eğime göre malzeme dağıtımını anlatıyor. Dik kayada kar tutunması düşsün, çukurlarda artsın. Kuzey, güney ve rüzgâr altı yamaçlar farklı görünsün. İri desen dünya koordinatlarında sabit, ince kaya kırığı gölgelendirmesi mesafeye bağlı olsun. Alanın kenarlarında ortak yükseklik örnekleri kullan. Düzgün bir dağ silüeti yalnız renkle düzeltilemez.
3. [Copernicus günlük küresel kar örtüsü](https://land.copernicus.eu/en/products/snow/snow-cover-global-v1-0-1km) 1 km çözünürlükte bölgesel mevsim sinyali olabilir. Bir vadi içindeki kar sınırını yerel yükseklik, bakı ve eğim belirlesin. Veri tarihi ve güvenilirliği denetlenene kadar gerçek zamanlı kar iddiası yok.
4. Geniş zeminde görünür tekrar, ışık değişirken parıldama, yüzey yüzerken kayan doku, alt seviyeden üst seviyeye geçişte sıçrama, ağaç/pist üzerine taşan kar ve su kenarındaki dikişler ayrı görsel hatalardır. Aynı pozda eski ve yeni görüntü olmadan onay verme.

## Veri ve yeniden kullanım

- [OurAirports](https://ourairports.com/data/) pist girdileri açık, doğruluk garantisi yok. Bildirilen koordinatlarla üretilen, tahmini ve eksik pistleri farklı etiketle. Bir meydanın aramada bulunması, otomatik yaklaşma veya A350 ile kullanım doğrulaması anlamına gelmez.
- [Overture Buildings](https://docs.overturemaps.org/guides/buildings/) bina ve parçalarını ilişkilendiriyor. Üst bina ile parçalarını iki kez çizme. Veri eksikse bölgeye göre kat yüksekliğini tahmin olarak işaretle. [Tema ve kaynak lisansları](https://docs.overturemaps.org/attribution/) içinde Buildings ODbL. Kaynak, sürüm ve atıfları her işlenmiş pakette sakla.
- [Overture Flight](https://github.com/brad-richardson/overture-flight/blob/main/LICENSE), [OpenSkyFlight](https://github.com/jeanjerome/OpenSkyFlight/blob/main/LICENSE) ve [Streets GL](https://github.com/StrandedKitty/streets-gl/blob/master/LICENSE) kod lisansları MIT. Kod alındığında bildirimleri koru. Görüntü, uçak ve üçüncü taraf veri lisansları ayrıca incelenmeli. Bu araştırmada dışarıdan proje kodu veya sanat varlığı alınmadı.
- [NASA-AMMOS 3DTilesRendererJS](https://github.com/NASA-AMMOS/3DTilesRendererJS) [Apache 2.0](https://github.com/NASA-AMMOS/3DTilesRendererJS/blob/master/LICENSE) ile sunuluyor. Depoda mapexp_g3 deneyinde zaten var. Bağımsız önbelleklerin toplam maliyeti ölçülmeden ikinci bir çizim hattı açma. [Google Map Tiles koşulları](https://developers.google.com/maps/documentation/tile/policies) önceden indirme, depolama ve türetmeyi sınırlandırıyor. Bu veri dünya paketlerine alınmadı.

## Ölçüm ve kabul

Deney anahtarı `terrainExp=alpine`. Yerel deneme için `node tools/perf/world-plan.mjs high abba http://localhost:5819/ > plan.json` ardından `node tools/perf/survey.mjs --plan plan.json --out high.jsonl`. Aynı ölçümü diğer kartta low ile ve ayrı profille çalıştır. Windows ölçümleri etkileşimli masaüstünde, oyunun sekmesi görünür durumdayken çalışır. Her kare aralığından sonra ölçülen bağdaştırıcıyı ve son birleştirmeyi doğrula. Geçerli profilde ısınma, dikey eşitleme, sayfa hataları ve ağ yükü sonuçla birlikte raporlanır.

- SF alçak geçişinin görevi şehir maliyetini ve eski görünümü kontrol etmek. Erciyes ile Kaçkar kar ve kayaya odaklanır. Ölçüm rotası ve süreleri `tools/perf/world-plan.mjs` içinde. Bu test gerçek uçuş modeli, uzun mesafe akışı veya mobil performans kanıtı sağlamaz.
- Tek tur erken hata taramasıdır. Karar için aynı GPU ve ayarda A/A gürültüsünü ölçüp en az altı eşli tur, sıra değişimi ve boş/dolu önbellek dene. 1% low, p99, 50 ms üzeri kareler, GPU süreleri ve bellek eğrisini birlikte karşılaştır. FPS tavanına yaklaşınca sınırsız çizim maliyeti ölç. Yerel sunucudan alınan süreye CDN gecikmesini ayrıca ekle.
- 16× seyirde 250 m/s ile oyun gerçek saniyede 4 km ilerler. Üç saniyelik aktarım gecikmesi için örnekte 12 km ileriyi hazır tutmak gerekir. Sabit yarıçap yerine uçuş hızı ve ölçülen yükleme gecikmesinden mesafe türet. Fizik için gerekli yer verisi yetişmezse 1×'e dön. 180° boylam geçişi, yüksek enlem, ağ kesintisi ve kayıt geri yüklemesini sınamadan dünya seçeneğini varsayılana açma.
