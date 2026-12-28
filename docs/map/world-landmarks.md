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

## São Paulo

MASP 6068-9295, diğer beş yapı 6069-9295 karesindedir. Yakın yapıların 240 m denetim çemberleri çakışırsa her değişen parçayı en yakın yapıya saydım. Altı yapının yerleşim, kesit ve boşluk testleri `tests/world-landmark-sao-paulo.test.mjs` içindedir.

### Catedral da Sé

[OSM ekseni](https://www.openstreetmap.org/#map=19/-23.551256/-46.634364) 203,7°. Meydana bakan 12 × 12 m'lik kulelerin merkezleri yaklaşık (±14,95, 46,25) m. Beş bina parçası içinde kuleler 92 m, orta hacim 40 m. Ana iz yaklaşık 46,2 × 111,6 m. [Başpiskoposluk](https://arquisp.org.br/igrejas/catedral-da-se/) 111 × 46 m plan ve kuleler hariç 65 m yükseklik veriyor. [Katedralin kuruluş dosyası](https://osaopaulo.org.br/wp-content/uploads/2024/09/Catedral-da-Se.pdf#page=3) ve [başpiskoposluk gazetesi](https://osaopaulo.org.br/sao-paulo/um-patrimonio-cultural-e-de-fe-no-coracao-da-cidade/) sekizgen kubbenin 27 m çapını, 62 m kotunu ve 92 m kuleleri belgeliyor. Paketteki 70 m kubbe etiketini 65 m'ye kadar çıkan fenerle değiştirdim.

[Kuşbakışı](https://commons.wikimedia.org/wiki/File:Vista_aérea_de_la_Catedral_metropolitana_de_São_Paulo_01.jpg), [yan cephe](https://commons.wikimedia.org/wiki/File:Catedral_se_lado.jpg) ve [meydandan görünüş](https://commons.wikimedia.org/wiki/File:Praça_da_se_01.jpg) üzerinden külahların dilimli tabanını, saçak oyuklarını, bakır kabuğu, sivri kemerleri, gülü, basamakları ve apsis kademelerini çizdim.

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
