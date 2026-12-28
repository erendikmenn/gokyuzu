# Dünya simgelerinin ölçüleri ve çizim kaynakları

Dünya katmanındaki bu yapılar metre cinsinden, elle yazılmış parametrik çizimlerdir. Kaynak fotoğraflar yalnız oran, malzeme ve siluet incelemesinde kullanıldı. Oyun model, fotoğraf, doku veya ağ isteği eklemeden her konum için tek bir indeksli geometri çizer.

## Ölçüm ve yeniden kullanım

Konumları oyundaki [OpenFreeMap](https://openfreemap.org/) paketinin [OpenMapTiles bina katmanından](https://openmaptiles.org/schema/#building) ölçtüm. Harita verisi © [OpenStreetMap katkıcıları](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Aşağıda z14 kare numaraları, WGS84 konumları ve yerel eksenler var. Kare genişliği 40.030.228,88 × cos(merkez enlemi) / 16.384 metre. Her dış halkanın sınırlayıcı kutusunun merkezi binanın oyun içi yerleştirme noktasıdır. Bitişik parselleri ayırmak için bu noktaları yapı eksenlerine döndürdüm. Maske yalnız bina ve ağaç yerleştirmesinde kullanılır. Sokak veya zemin verisi kesilmez.

Yerel −Z ekseninin gerçek kuzeyden saat yönündeki açısı `bearing` alanındadır. +X sağa, +Y yukarıya bakar. OSM dış çizgisi saçak, payanda ve komşu ekleri içerebilir. Çelişki olduğunda tasarım boyutları için kurumun planına, yerleşim için oyun paketindeki çokgenlere öncelik verdim. Kaynakta ölçüsü bulunmayan söve, kaplama, küçük çatı ve ışıklar görsel yaklaşımdır. Eksi kotlar sayısal araziyle birleşen temel etekleridir.

`landmarkGeometry(site, nightK, detail)` bağımsız bir Three.js BufferGeometry üretir. `landmarkSites` içinden alınan kayda `bearing: 0` verilirse yerel eksenler korunur. Renkler yüz normaline ve güneş yönüne göre hesaplanır. Gece ışıklı yüzeyler kendi rengini taşır. Malzeme çift taraflı, tepe renkli MeshBasicMaterial'dır. Çağıran geometri işini bitirdiğinde `dispose()` çağırır.

Akış katmanı 18 km içinde kare başına en çok bir üretim yapar. 20 km'de gizler, 24 km'den ötede belleği bırakır. Yakın modele geçişte yatay uzaklık ve yerden yükseklik birlikte hesaba girer. Dönüşte eşik %25 büyür. Eski tamponlar geçişte bırakılır. Aynı çizim içinde farklı binalar bağımsız arazi örnekleriyle oturabilir. Kaba yükseklik ızgarasındaki yapay eğimlerin bir bölümü tabanlarda görülebilir.

`node tests/world-landmark-stream.test.mjs` geometri, üçgen bütçesi, gece, harita etiketi, yükleme ve tahliyeyi sınar. `node tests/world-landmark-osm.test.mjs` yerel `.cache/simge51/map.json` ve `map/` mevcutsa arşivi salt okunur açar, değişen bina parçalarını alanlarıyla karşılaştırır. Bu paket bulunmadığında yalnız arşiv testi atlanır.

## Paris

Her iki yapının da bina parçaları 8298-5636 karesindedir. Boyut ve kesit denetimleri `tests/world-landmark-paris.test.mjs` içindedir.

### Notre-Dame de Paris

[OSM yerleşimi](https://www.openstreetmap.org/#map=19/48.853004/2.349912) merkezinde boyuna eksen 114,65°. Paket 15 ayrı kütle veriyor. İki çan kulesi merkezi yerel (−15,0, 56,8) ve (13,7, 57,4) m, 96 m'lik sekizgenin merkezi (−0,2, −3,1) m. Çapraz çatı 48,2 × 14,6 m, ana çatı kabuğu 33–45 m kotlarında. Kutsal eşya odasının güneydeki ayrı OSM parçaları korunur. Ana duvarlar ve uçlar [katedralin resmî planındaki](https://www.notredamedeparis.fr/en/understand/architecture/plans/) 127 × 48 m sınırına oturur. Batı cephesi 43,5 × 45 m, batı gülü 9,70 m, yan güller 13,10 m çapındadır.

[Batı cephesi açıklaması](https://www.notredamedeparis.fr/en/understand/architecture/the-western-facade/) üç kapıyı, 28 kralı, ikişer yüksek açıklığı ve 69 m'lik düz kule teraslarını tanımlar. Paketin 69–73 m küçük üst parçalarını teras içinde alçak kurşun kapak olarak yorumladım. [Merkez külahı](https://www.notredamedeparis.fr/en/understand/architecture/the-spire/) 96 m'ye çıkar. [Çatı iskeleti](https://www.notredamedeparis.fr/en/understand/architecture/the-roof-structure/) ve [uçan payandalar](https://www.notredamedeparis.fr/en/understand/architecture/exterior-architecture/) ayrı kesitlerle kuruldu. Heykeller siluet ölçeğinde sadeleştirildi.

Görsel karşılaştırma için [güney görünüşü](https://commons.wikimedia.org/wiki/File:Notre-Dame_de_Paris,_4_October_2017.jpg), [payanda ayrıntısı](https://commons.wikimedia.org/wiki/File:P1180494_Paris_IV_Notre-Dame_d%C3%A9tail_sud_rwk.jpg), [doğu apsisi](https://commons.wikimedia.org/wiki/File:Notre-Dame-Paris_east_2.jpg) ve [batı galerileri](https://commons.wikimedia.org/wiki/File:Facade_of_Notre-Dame_de_Paris_-_2018-06-23.jpg) kullanıldı.

### Louvre Piramidi

[OSM avlusu](https://www.openstreetmap.org/#map=19/48.861013/2.335855) için ölçülen eksen 20,55°. Ana plint yaklaşık 36,9 × 36,7 m ve paket yüksekliği 22 m. Üç küçük piramidin merkezleri (0,4, −45,4), (0,1, 45,6) ve (46,0, 0,2) m. Yaklaşık 8 m kenarlı bu kareler 45° dönük ve 5 m yüksekliğindedir. Yedi üçgen havuzun sınırları aynı karenin su katmanından ölçüldü. Küçük piramitler kendi arazi kotlarına, havuz kenarları tek tek köşe kotlarına oturur.

[Louvre'un avlu anlatımındaki](https://www.louvre.fr/decouvrir/le-palais/une-pyramide-pour-symbole) 35 m cam tabanı ve [müze mağazasının](https://boutique.louvre.fr/fr/products/400748-pyramide-du-louvre/) 21,65 m tepe kotunu kullandım. [Müze basın dosyası](https://presse.louvre.fr/le-musee-du-louvre-en-bref/?lang=fr) ana piramit için 603 eşkenar dörtgen ve 70 üçgen bildirir. Yüz başına 18 bölümlü ızgarada girişe ayrılan dokuz tam ve iki yarım göz çıkarıldığında bu sayılar elde edilir. Küçük piramitler dörder bölümlüdür. [Louvre fotoğrafındaki](https://api-www.louvre.fr/sites/default/files/2021-02/vue-de-la-pyramide-du-louvre-1.jpg) yansımalar ve içeriden gelen ışık, saydamlık sıralaması gerektirmeyen renkli yüzeylerle temsil edildi.
