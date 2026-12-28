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

## Londra

Yeni çizimlerin kesitleri `tests/world-landmark-london.test.mjs` ile doğrulanır. Mevcut Elizabeth Tower modeli aynı konumda korunur.

### London Eye

[OSM 8186-5448](https://www.openstreetmap.org/#map=19/51.50334/-0.1196748) içinde eksen 277,3°. Nehre doğru çıkan yatay milin kotu 69 m. Çemberin iki dış çelik hattı yaklaşık 7,7 m aralıklı, iç hattının yarıçapı 54,8 m. Kabinler yaklaşık 8,2 × 4 m. A ayakları (±12,6, 36,5) m, gergi ankrajları (±6, 52) m çevresinde. 204 ayrı bina parçası tek modelde birleşir. Bitişik satış yapısı ve yaya yolu aynı yerde kalır.

[İşletme](https://www.londoneye.com/about-us/history/) ile [tasarımcı Marks Barfield](https://marksbarfield.com/projects/london-eye/) 120 m tekerlek, 32 dış kabin ve 135 m toplam yüksekliği tanımlıyor. Bu nedenle bazı kabin parçalarındaki 137 m etiketi yerine 135 m üst sınırını kullandım. [Mühendislik açıklaması](https://www.ingenia.org.uk/articles/the-wheel-the-british-airways-london-eye/) ve [IEEE öğretim çizelgesine](https://ieee-ac.org/TISP/pdf/buildabigwheel.pdf#page=6) göre çember, üçgen kesitli 64 kiriş bölümü, 64 ana askı ve 16 döndürme kablosundan oluşur. [Havadan yerleşim](https://commons.wikimedia.org/wiki/File:Aerial_view_of_the_London_Eye._MOD_45146076.jpg), [mil](https://commons.wikimedia.org/wiki/File:Hub_of_the_Eye_-_geograph.org.uk_-_1409599.jpg) ve [kabin](https://commons.wikimedia.org/wiki/File:Eye_Pod_1.jpg) fotoğraflarını inceledim. İnce askılar uzak görüşte okunması için kalınlaştırıldı. Tekerlek sabittir.

### The Shard

[OSM 8188-5448](https://www.openstreetmap.org/#map=19/51.5044653/-0.0865085) içinde dokuz kütle, yaklaşık 68 × 73 m düzensiz taban ve 235, 252, 254, 260, 290 ve 310 m bitiş seviyeleri var. Eksen 0°. Tren istasyonu çatısı ve 70–74 m bitişik parçalar maskeye girmez. [Kule yönetimi](https://www.the-shard.com/about/) 309,6 m verir. [Renzo Piano Building Workshop](https://www.rpbw.com/project/the-shard-london-bridge-tower) ile [yapının tasarım sayfası](https://www.the-shard.com/about/vision) sekiz eğik cam düzlemi, aralarındaki açıklıklar ve yaklaşık 240 m seyir kotunu anlatır. [Cam yüzeyler](https://commons.wikimedia.org/wiki/File:Shard_from_Great_Tower_Street.jpg), [çelik tepe](https://commons.wikimedia.org/wiki/File:ShardRadiatorFloors.jpg) ve [gece ışıkları](https://commons.wikimedia.org/wiki/File:The_Shard_at_sunset_2017_%28cropped%29.jpg) üzerinden üstte ayrılan kanatları ve iç platformları çizdim.

### 30 St Mary Axe, The Gherkin

[OSM 8188-5447](https://www.openstreetmap.org/#map=19/51.514475/-0.0803321) altı eş merkezli parçada 0, 8, 20, 37, 53 ve 70 m seviyelerinde yaklaşık 49,7–56,8 m çap veriyor. Üst sınır 180 m. Çevresel başlangıç açısı 0°. [Foster + Partners](https://www.fosterandpartners.com/news/30-st-mary-axe-awarded-major-prize-at-mipim) ve [çelik tasarım ekibinin teknik yazısı](https://www.newsteelconstruction.com/wp/new-building-for-swiss-re/) altı ışıklığın kat başına 5° dönüşünü ve üstte küçülen kesiti açıklıyor. [Çelik ağ](https://commons.wikimedia.org/wiki/File:Grand-gherkin-of-the-skies.jpg) ve [Leadenhall Street görünüşü](https://commons.wikimedia.org/wiki/File:30_St_Mary_Axe_from_Leadenhall_Street.jpg) kullanıldı. En geniş kottan sonraki eğri, elmas cam örgü ve tepe kesitleri görsel yaklaşımdır.

### St Paul’s Katedrali

[OSM 8187-5447](https://www.openstreetmap.org/#map=19/51.5137871/-0.098311) üzerinde 84° yönünde 42 kütle, batı kulelerinde yaklaşık 13,9 m kenar, 41, 52, 61, 65 m kademeleri ve kubbe çevresinde 41,7 m çap ölçüldü. Batıda yerel Z = 86–98 m arasında basamaklar ulaşım katmanındadır. [City of London ölçüm tablosunda](https://www.cityoflondon.gov.uk/assets/Services-Environment/planning-protected-views-tall-buildings-st-pauls-heights-study-part-1-2015.pdf#page=9) merdivenli boy 169,2 m, enine gövde 75 m, ana çatı 36 m, sütun tabanı 42 m, kubbe 65,5–84,8 m ve haç tepesi 111,6 m. İki yan girişin yarım daireli revakları gövde genişliğinin dışına taşar. OSM kütleleri fenerin 102 m kotunda sonlanır.

[Katedral planı](https://www.stpauls.co.uk/explore-our-map), [Wren'in kubbe tasarım belgeleri](https://www.stpauls.co.uk/5-designs-for-dome-c-1685-1710) ve [batı cephesi incelemesi](https://www.stpauls.co.uk/3-upper-elevations-and-west-end-c-1685) üzerinden 32 sütunlu çevreyi, dört aralıkta bir payandayı ve çift sütun düzenini çizdim. [Saat bakım ekibi](https://smithofderby.com/wp-content/uploads/2024/07/St-Pauls-Cathedral-London.pdf#page=1) 5,4 m çaplı üç kadranı doğruluyor. [Güneyden görünüş](https://commons.wikimedia.org/wiki/File:St_Pauls_aerial_%28cropped%29.jpg), [batı kuleleri](https://commons.wikimedia.org/wiki/File:St_Pauls_Cathedral_from_West_-_Feb_2007.jpg) ve [giriş](https://commons.wikimedia.org/wiki/File:St_Pauls_Cathedral_West_Front.jpg) kemer, kurşun dilimler ve taş rengi için referans oldu.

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
