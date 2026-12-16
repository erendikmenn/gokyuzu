# Gökyüzü deneme sürümü

Bu dalda Türkiye haritası, KAAN, F-35A, tek oyunculu Dogfight ve özel uçuş odaları bulunuyor. Herkese açık sürümle aynı özellikleri içermeyebilir. Menüdeki sekiz uçak F-16C, F-22A, NF-5A, KAAN, F-35A, A320neo, 737-800 ve UH-60M.

## Şehirlerarası uçuş

**Türkiye** haritasında İstanbul, Ankara veya İzmir’de bir başlangıç seç. Başka bir şehri varış olarak seçtiğinde uçuş haritası rotayı hazırlar. Uçuş sırasında **J** haritayı açar. Hazır rotayı takip etmek için havada **O** veya ekrandaki **AP** düğmesini kullan. **Yakın piste in** bulunduğun yere yakın uygun bir piste yaklaşma başlatır. Uzaktaki varışının kaydı haritada kalır.

İstanbul, Sabiha Gökçen, Atatürk, Esenboğa ve Adnan Menderes havalimanlarından kalkabilirsin. İzmir menüsündeki **Çiğli · 2. Ana Jet Üssü** için de iki başlangıç yönü bulunuyor. Çiğli’nin pisti ve yerleşimi oyun için tasarlandı. Şehirler arasında daha ayrıntılı uydu görüntüleri uçuş boyunca kademeli yüklenir. Ankara'da [Anıtkabir ve Aslanlı Yol](../../tools/geo/tr/ANITKABIR.md), İzmir'de [Konak Meydanı, Saat Kulesi ve iskele](../../tools/geo/tr/KONAK.md) için özel modeller var.

## Kokpit ve sesler

**T** kokpit ve dış görünüm arasında geçiş yapar. **G** iniş takımını, **F** ve **V** flap kademelerini, **K** hava frenini kontrol eder. Yerde **B** tekerlek frenini uygular. **M** sesi açıp kapatır. [Mekanik seslerin](../audio/mekanik-sesler.md) başlangıç ve bitişi modeldeki hareketi izler.

[KAAN](../../tools/assets/kaan/README.md) ve [F-35A](../../tools/assets/f35/README.md) bu oyun için çizildi. Fotoğraflar görsel referanstır. Kadranlar ve ekranlar oyun verilerini gösterir. Yaklaşırken kamera panelin üzerinden pisti gösterecek şekilde kademeli yükselir.

## GÖK-01

Serbest uçuşta jet seçip yüksel. Tek oyunculu uçuşta **F2**, çevrimiçi odada **F4**, telefonda **İKMAL** ile [GÖK-01](../../tools/assets/gok01/README.md) çağrılır. Aynı düğme çağrıyı iptal eder. Bir görev takip ediyorsan önce onu bitir veya takibi bırak.

GÖK-01, çağrı anındaki rotanı izleyen ve 5–10 km uzakta hareket eden kurgusal bir oyun uçağıdır. Rota yoksa uçtuğun yönde ilerler. Rotanı sonradan değiştirirsen yeni rota için çağrıyı iptal edip yenile. Büyük harita ve küçük göstergedeki turkuaz simge aynı uçağı gösterir.

Turkuaz oyun halkasına girince bağlantı animasyonu başlar. Bağlı kaldığın 90 saniye boyunca yakıtın kademeli artar. Halkadan ayrılırsan aktarım durur. Tekrar bağlanınca kaldığın yerden devam edersin. Duraklatma hem sayacı hem de aktarımı durdurur. Dolum bitince bağlantı toplanır. GÖK-01 haritada griye dönüp kendi rotasında devam eder. Uçağının kontrolü sende kalır.

İkmal sırasında görev puanı kaydedilmez. Yakıt aldıktan sonra çağrıyı iptal etsen de bu kısıtlama uçuşu yeniden başlatana kadar sürer. Sınırsız yakıtla ve çevrimiçi odada yalnızca prova yapılır. Tanker sadece çağıran kişinin ekranındadır. Yolcu uçakları, helikopter, görevler ve düellolarda çağrı bulunmaz.

## Tek oyunculu ve çevrimiçi oyun

**Dogfight** menüsünden bir bölge ve zorluk seçebilirsin. Karşıdaki uçak çemberdeyken **Boşluk** ışık verir. **Enter** kısa süreli kalkanı açar. Telefonda otomatik ışık seçeneği bulunur.

**Çevrimiçi → Oda kur** ile özel bir oda aç. Diğer pilotlar **Kodla katıl** üzerinden girebilir. Kodu yalnızca birlikte uçmak istediğin kişilere ver. Serbest uçuşta sekiz pilota kadar aynı haritada uçulabilir. **F2** pilot listesini açar. Türkiye'de **Ortak varış** aynı rotayla başlamanı sağlar. **Işık düellosu** iki oyunculudur. Skor, süre ve yeniden maç isteği sunucuda tutulur. [Oda kurulumu ve hizmet sınırları](../online/rooms.md) ayrı belgede yer alır.

## Geliştirici kontrolü

Yerel oyun sunucusunu `node tools/serve.mjs 8000 --loopback --online` ile çalıştır. Derlenmiş modeller ve bölgesel veri paketleri gerekir. Başka bir terminalde aşağıdaki kontrolleri çalıştırabilirsin.

```sh
node tools/assets/test-airliner-gear.mjs
node tests/airshow-sight.mjs 8000 --land
node tests/tr-flight.mjs
node tools/qa/refuel.mjs http://127.0.0.1:8000/ --aircraft kaan --fdm wasm --cockpit
node tools/qa/refuel.mjs http://127.0.0.1:8000/ --aircraft f35 --phone --webkit --night --sim thread
node tools/qa/online.mjs http://127.0.0.1:8000/ --case regional
node tools/qa/duel.mjs http://127.0.0.1:8000/ --webkit
```
