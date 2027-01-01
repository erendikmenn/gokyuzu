# Gökyüzü deneme sürümü

Bu dalda Türkiye haritası, KAAN, F-35A, tek oyunculu Dogfight ve özel uçuş odaları bulunuyor. Herkese açık sürümle aynı özellikleri içermeyebilir. Menüdeki dokuz uçak F-16C, F-22A, NF-5A, KAAN, F-35A, F-4E 2020, A320neo, 737-800 ve UH-60M.

## Şehirlerarası uçuş

**Türkiye** haritasında 81 meydandan birini seç; ikisi Kuzey Kıbrıs'ta (Ercan ve Geçitkale). Başka bir şehri varış olarak seçtiğinde uçuş haritası rotayı hazırlar. Uçuş sırasında **J** haritayı açar. Hazır rotayı takip etmek için havada **O** veya ekrandaki **AP** düğmesini kullan. **Yakın piste in** bulunduğun yere yakın uygun bir piste yaklaşma başlatır. Uzaktaki varışının kaydı haritada kalır.

Sivil havalimanlarının hepsinden ve pisti olan askerî meydanlardan kalkıp bunlara inebilirsin. Pistler gerçek yerinde ve gerçek ölçüsündedir. Askerî meydanlardaki binalar, sığınaklar ve park eden uçaklar geneldir, gerçek bir üssü göstermez. Uçağına kısa gelen bir varışın yanında **kısa pist** yazar. Şehirler arasında daha ayrıntılı uydu görüntüleri uçuş boyunca kademeli yüklenir. Ankara'da [Anıtkabir ve Aslanlı Yol](../../tools/geo/tr/ANITKABIR.md), İzmir'de [Konak Meydanı, Saat Kulesi ve iskele](../../tools/geo/tr/KONAK.md) için özel modeller var.

## Kokpit ve sesler

**T** kokpit ve dış görünüm arasında geçiş yapar. **G** iniş takımını, **F** ve **V** flap kademelerini, **K** hava frenini kontrol eder. Yerde **B** tekerlek frenini uygular. **M** sesi açıp kapatır. [Mekanik seslerin](../audio/mekanik-sesler.md) başlangıç ve bitişi modeldeki hareketi izler.

[KAAN](../../tools/assets/kaan/README.md) ve [F-35A](../../tools/assets/f35/README.md) bu oyun için çizildi. Fotoğraflar görsel referanstır. Kadranlar ve ekranlar oyun verilerini gösterir. Yaklaşırken kamera panelin üzerinden pisti gösterecek şekilde kademeli yükselir.

## GÖK-01

Serbest uçuşta F-16, F-22, F-35, F-4 veya KAAN seçip yüksel. **F2** ya da telefonda **İKMAL** ile GÖK-01 çağrılır. Aynı düğme ikmali bitirir. Bir görev takip ediyorsan önce onu bitir veya takibi bırak. NF-5'te bom yuvası olmadığı için bu uçak yakıt alamaz.

GÖK-01 bir KC-135R tankeridir ve kendi uçuşunu yapar: birkaç kilometre ileride, 310 knot hızla, düz bir hatta uçar. Hızını sana göre değiştirmez, onun hızına sen uyarsın. Dönmesi gerekirse 10 saniye önceden haber verir ve en çok 25° yatar. Harita ve küçük göstergedeki uçak simgesi onu gösterir.

Çağrıdan sonra yaklaşma otomatik uçulur: arkadan ve alttan ön temas noktasına, oradan boma. Bom operatörü bomu sırtındaki yuvaya sokar, yakıt akar. Boş depo yaklaşık 100 saniyede, neredeyse dolu depo yarım dakikada dolar. Çubuğa veya gaza dokunursan ya da **F3**'e (**Elle dene**) basarsan kumanda sana geçer. **O** ile otopilotu ya da haritada **Rotayı uç**'u açarsan da yaklaşma durur ve otopilot uçar. **F3** otomatiğe geri verir. Elle uçarken yazılar ne kadar yukarı, sağa veya ileri gideceğini gösterir. **Destekli uçuş** açıksa tankere 160 metreden yakın çubuk ve gaz uçağın formasyondaki yerini kaydırır. Sınırların dışına çıkarsan bom ayrılır, aldığın yakıt sende kalır ve yeniden bağlanabilirsin. Tankere çarparsan uçuş biter.

**F4** (**Sinematik**) bom operatörünün penceresine ve dış kameralara geçer. **C** sonraki açıya atlar.

İkmal bitince GÖK-01 rotasında düz devam eder, sen ayrılınca üssüne döner: alçalır, iner, taksi yapar ve park eder. San Francisco'da Alameda'ya, İzmir çevresinde Çiğli'ye iner. İstanbul'da Atatürk'ün güney apronunu, Ankara'da Esenboğa'yı kullanır; Çiğli buralara uzaktır.

İkmal sırasında görev puanı kaydedilmez. Yakıt aldıktan sonra ikmali bitirsen de bu kısıtlama uçuşu yeniden başlatana kadar sürer. Sınırsız yakıtla yalnızca prova yapılır. Yolcu uçakları, helikopter, görevler ve düellolarda çağrı bulunmaz.

## Dogfight

**Dogfight** menüsünde uçak, bölge, rakip ve mühimmat modunu seç. Süre sınırı yok. Her uçak %100 gövde bütünlüğüyle başlar. Üstteki yeşil çubuk kendi uçağını, kehribar çubuk rakibi gösterir. Gövdesi sıfıra düşen veya yere çarpan kaybeder. İki uçak aynı anda düşerse sonuç beraberliktir.

**Sınırlı** modda her iki pilotun 480 top mermisi, 4 füzesi ve 6 flare salvosu var. Otomatik ikmal yok. İki pilotun da top ve füze mühimmatı tükenirse havadaki son füzenin sonucu beklenir. İki uçak da uçuyorsa maç berabere biter.

**Sınırsız** modda iki tarafın da mühimmatı ve flare stokları tükenmez. Atış aralıkları iki modda da aynıdır. Doğrudan bağlantılarda `mode=dogfight&ammo=unlimited` sınırsız modu seçer. Varsayılan mod sınırlıdır. Rövanşta seçilen mod korunur ve her iki uçağın gövdesi ile stokları yenilenir.

Radar tur boyunca açık. Rakibi 70–1.800 m arasında uçağın burnuna yakın tut. Dört köşe hedef üzerinde kapanınca radar takibe geçer. Kare içinde baklava belirdiğinde füze hazır.

| Klavye | Dokunmatik | İşlev |
| --- | --- | --- |
| 1 | TOP | Kilit gerekmez. 850 m içinde burnu hedefe çevir. Nişangâh noktaya dönünce seri atış için basılı tut. Her üçlü isabet 3 puan hasar verir. |
| Backspace | FÜZE | Her basışta bir ısı güdümlü füze fırlat. İsabet eden füze 45 puan hasar verir. Atıştan sonra radar kilidi kırılsa da füze hedefi izler. |
| Enter | FLARE | Gelen füzeyi şaşırtmak için bir salvo at. |

**RADAR TAKİBİ** ve **RADAR KİLİDİ** sırasında yön değiştirerek rakibin görüşünden çık. **FÜZE** uyarısı geldiğinde saat yönü ve mesafe, yaklaşan füzenin yerini gösterir. Saat 6 tam arkandır. Füzeyi şaşırtmak için flare at veya sert dönüş yap. Önceden atılan flare bir sonraki füzeyi engellemez ve radar kilidini bozmaz.

İki tarafın da aynı anda bir füzesi havada olabilir. Serbest uçuşun mühimmat ayarı düelloyu etkilemez.

## Geliştirici kontrolü

Yerel oyun sunucusunu `node tools/serve.mjs 8000 --loopback` ile çalıştır. Derlenmiş modeller ve bölgesel veri paketleri gerekir. Başka bir terminalde aşağıdaki kontrolleri çalıştırabilirsin.

```sh
node tools/assets/test-airliner-gear.mjs
node tests/airshow-sight.mjs 8000 --land
node tests/tr-flight.mjs
node tools/qa/refuel.mjs http://127.0.0.1:8000/ --aircraft kaan --sim worker --case hand
node tools/qa/refuel.mjs http://127.0.0.1:8000/ --aircraft f35 --phone --webkit --night --sim thread
node tools/qa/duel.mjs http://127.0.0.1:8000/ --webkit
```
