# Online hava savaşı planı

31 Aralık 2026 · Yazıldığı günkü plan. Sonradan verilen karar: iki kişilik ara adım yok, doğrudan 8 kişilik odayla başlanıyor. "Aşamalar" bölümü buna göre güncellendi; aşağıdaki "İlk sürüm" satırı buna göre okunur.

## Kararlar

Öneri: davet bağlantısıyla girilen, en çok 8 kişilik bir hava savaşı odası. Kendi uçağın hiç beklemeden tepki verir, isabete sunucu karar verir. Mevcut uçuş kodu buna uygun; eksik olan ağ katmanı, silahlar ve küçük bir oyun sunucusu.

Güncel durum (31 Aralık): gerçek ateşin kuralları (ateşleme, güdüm, bomba düşüşü) henüz yazılmadı ve tarihi belli değil. Ateşsiz 8 kişilik uçuş aşaması bundan etkilenmiyor.

| Karar | Önerim | Neden |
| --- | --- | --- |
| Online savaş öne alınsın mı? | Evet. Silahsız iki kişilik uçuşla başlayalım. | Takılma en belirsiz kısım, erken ölçülürse gerisi güvenle planlanır. Şehir işleri kendi dallarında sürer; ortak darboğaz Mac mini’deki ölçüm sırasıdır. |
| Oyunda gerçekten ateş edilsin mi? Bugün savaş ateşsiz kazanılıyor. | Evet, ama ayrı bir modda. Vurulan uçak duman çıkarır, oyuncu yeniden başlar. | Online savaş onsuz eksik kalır. Mevcut görevler olduğu gibi kalır. |
| Aylık ücretli bir sunucu açılsın mı? | 1. aşama evde ücretsiz denendikten sonra evet. İstanbul’da 2 çekirdekli küçük bir sunucu, önce bir aylığına. | Gerçek internet denemesi için dışarıdan ulaşılan bir sunucu şart. Bugünkü örnekler ayda 234 TL + KDV ve 9 dolar. Sonuç iyiyse ödeme sonraki aşamalarda da sürer. |
| İlk sürüm ne kadar olsun? | Önce iki kişi ve yalnız F-16, sonra 8 kişi ve diğer savaş uçakları. | Takılmayı iki kişiyle çözmek çok daha kolay; aynı uçak dengeyi de basit tutar. |
| Telefondan da girilsin mi? | İlk sürümde yalnız bilgisayar. Telefon, 8 kişilik oda ölçüldükten sonra. | Telefonda hem çizim gücü hem bağlantı daha oynak. |
| Yazışma olsun mu? | Hayır. Yalnız hazır mesajlar. | Küfür ve taciz denetimi gerekmez. |
| War Thunder modelleri kullanılsın mı? | Hayır. | Yapımcısı oyundan parça çıkarıp dağıtmayı yasaklıyor. |
| Yer hedeflerini kendimiz mi yapalım? | Evet. İnternetteki serbest modeller yedek kalsın. | Hem kaynağı kesin olur hem oyunun görünümüne uyar. |

## Bugün depoda ne var

Kod `main` dalında okundu (31 Aralık 2026). Çok oyunculu bağlantı kodu yok; aşağıdakilerin çoğu yeniden kullanılabilir.

| Parça | Durumu | Online’da kullanımı |
| --- | --- | --- |
| Uçuş fiziği (`src/flight/fixedwing.js`, `rust/gokyuzu-fdm`) | Saniyede 240 sabit adımla ilerliyor, ekrana bağlı değil, sunucuda da çalışır. | Aynen kullanılır. Kare hızı uçuşu neredeyse etkilemez. |
| Uçuş yardımı ve uyarılar | Her karede bir çalışıyor, bu yüzden farklı kare hızında birebir aynı sonuç vermez. | Uçuşu iki yerde hesaplayıp eşitlemek yerine konumu oyuncunun göndermesinin bir nedeni bu. |
| Durum paketi (`src/sim/`) | Uçağın durumunu düz sayı dizisi olarak veriyor. Belgesi çok oyunculu sunucuyu da hedefliyor. | Ağ paketinin temeli. |
| Başka uçakların çizimi (`fleet.js`) | Aynı tür uçaklar tek seferde çiziliyor. | Rakipler bununla çizilir. |
| Başkasının uçurduğu uçakların hafif modelleri | F-16 ve F-4 için var; uzaktan çizileni 3.600 üçgen. | F-22, F-35, KAAN ve NF-5 için aynısı üretilmeli. |
| Savaş (`src/missions/systems/combat/`) | Arkada kalma ve nişan süresiyle kazanılıyor. Füze, top ve hasar yok. | Yapay rakipler ve ekran uyarıları kullanılır, silah kısmı yeni yazılır. |
| İsim süzgeci (`src/net/names.js`) | Türkçe ve İngilizce, 16 harf sınırı. | Çağrı adı için aynen kullanılır. |
| Yayın | Sabit dosyalar ve küçük bir skor servisi. Sürekli çalışan sunucu yok. | Oyun sunucusu ayrı kurulur, sitenin güvenlik ayarına (CSP) adresi eklenir. |

## Nasıl çalışacak

- **Kendi uçağın:** bugünkü gibi senin bilgisayarında uçar. Ağ yavaşlasa bile kumanda gecikmez.
- **Rakipler:** gelen iki konum arasında yumuşak bir eğriyle çizilir. Bunun için 100 ms geriden gösterilirler; bağlantı kötüyse bu süre kendiliğinden 150 ms’ye çıkar.
- **Top atışı:** sunucu son 1 saniyenin konumlarını saklar ve mermiyi ateş ettiğin anda gördüğün durumdan başlatır. Mermi oradan yol alır; isabet, hedefe vardığı andaki konuma göre hesaplanır. En çok 300 ms geriye gidilir; bağlantısı çok kötü olan biri başkasını haksız yere vuramaz.
- **Füze:** baştan sona sunucuda uçar, herkes aynı füzeyi görür. Diğer oyunculara yalnız konumu ve hızı gider; hedefi ve güdüm türü yalnız atana gider.
- **Arazi:** sunucu savaş bölgesinin kaba yükseklik haritasını tutar (100 metre aralıkla yaklaşık 2 MB). Füze ve mermi dağa çarpar, dağın arkasındaki rakip gönderilmez, yerin belirgin biçimde altına inen uçak elenir. Ayrıntılı çarpmayı ve inişi oyuncunun oyunu bildirir.

Uçuşun tamamını sunucuda hesaplamak hileye karşı daha güçlü olurdu. Ama iki hesap birebir tutmadığında gelen düzeltme uçağı sıçratabilir. Davetli odalar için bu bedele değmez; herkese açık eşleştirme gelirse yeniden bakılır.

### Ortak durum yapısı

Radar ve ses planıyla aynıdır. Tek kişilik oyunda bu kayıtları yerel kurallar, online oyunda sunucu üretir; ekran ve ses ikisini ayırt etmez. Kalan mermi ve füze, top atışı ve hasar her uçağın kendi durum kaydında tutulur; online’da bunları da sunucu belirler.

| Kayıt | Alanlar |
| --- | --- |
| Temas | kimlik, tür (hava, yer), kaynak (radar, kızılötesi, göz), konum, hız, son görülme |
| Kilit | kilitleyen, hedef, algılayıcı (radar, ısı), aşama (radarda arama ve takip, ısıda arama ve kilit), kilidin kalitesi, başlangıç |
| Füze | kimlik, atan, hedef, güdüm (ısı, yarı aktif radar, aktif radar), aşama (atıldı, güdümde, kendi radarı açık, kayıp, isabet, ıska), konum, hız |
| Bomba | kimlik, atan, cins, hedef, aşama (düşüyor, isabet), konum, hız |
| Atış (top) | atan, ateş ediyor mu, başlangıç, kalan mermi |
| Uyarı | sahibi, cins (arama, takip, fırlatma, füze radarı, füze alevi, oyun yardımı), kaynak (hava, yer), radarın türü, yön, öncelik, başlangıç |
| Karşı önlem | sahibi, cins (flare, chaff), atılma anı, kalan |

## Bağlantı, paket ve kopma

Öneri: önce WebSocket ile başlamak, sonra WebTransport’u ana yol yapıp WebSocket’i yedek bırakmak.

| Yol | Artısı | Eksisi | Karar |
| --- | --- | --- | --- |
| WebTransport | Kaybolan paketi beklemez. [Mart 2026’dan beri güncel tarayıcıların hepsinde var](https://developer.mozilla.org/en-US/docs/Web/API/WebTransport_API), Safari 26.4 dahil. | Eski iPhone’da ve bazı iş yeri ve okul ağlarında (UDP kapalıysa) çalışmaz. Sunucu tarafındaki yazılımı henüz yeni. | Ana yol |
| WebSocket | Her yerde çalışır, kurması kolay. | Bir paket kaybolunca arkasındakiler bekler, rakip kısa süre donar. | İlk deneme ve yedek |
| WebRTC | Eski Safari’de de kayıp paketi beklemeden çalışır. | Kurulumu karmaşık. Oyuncudan oyuncuya kullanılırsa hile kolaylaşır ve IP adresleri görünür. | Kullanma |

WebTransport 1 saniyede bağlanamazsa oyun kendiliğinden WebSocket’e geçer. [Cloudflare WebTransport’u arkadaki sunucuya geçirmiyor](https://blogs.lupyd.com/blog/the-state-of-webtransport-and-the-proxy-problem/); bu yüzden oyun sunucusu doğrudan açık olur ve saldırı korumasını sunucu firması sağlamalıdır.

### Paket

Aşağıdakiler hesaptır, ölçüm değildir.

| Paket | İçerik | Boyut | Sıklık |
| --- | --- | --- | --- |
| Oyuncudan sunucuya | konum, hız, yön, kumanda, ateş isteği, son üç komutun tekrarı | yaklaşık 140 bayt | saniyede 30 |
| Sunucudan oyuncuya | 7 uçak × 36 bayt, 8 füze × 20 bayt, başlık ve olaylar | yaklaşık 480 bayt | saniyede 30 |

Bağlantının kendi başlıklarıyla bu, oyuncu başına saniyede yaklaşık 16 KB indirme ve 6 KB yükleme demek. Dolu bir oda sunucudan saatte yaklaşık 0,5 GB çıkarır. Vuruş ve füze atışı gibi kaçırılmaması gereken olaylar onay gelene kadar tekrarlanır.

### Bağlantı bozulunca

| Süre | Ne olur |
| --- | --- |
| 0,25 saniyeye kadar | Rakibin yolu son hız ve dönüşünden tahmin edilir, fark edilmez. |
| 0,25 ile 1 saniye arası | Tahmin sürer; süre uzadıkça uçak birkaç metreden 20 metreye kadar yanlış yerde görünebilir. |
| 1 saniyeden sonra | Uçağın yanında zayıf bağlantı işareti çıkar, uçak düz uçar. |
| 2 saniyeden sonra | Uçak soluklaşır. Son 10 saniyede kilitlenmiş veya ateş altında kalmışsa 10 saniye daha vurulabilir, yoksa vurulamaz. |
| 30 saniyeye kadar | Oyuncu aynı yere geri dönebilir. |
| 30 saniyeden sonra | Odadan çıkar. |

Kopan oyuncu o sırada kendisine gelen füzeden de kurtulamaz; bağlantıyı kesmek kaçış yolu olmaz.

Oyun bir an takılır veya sekme arkaya alınırsa uçak sunucunun saatine yumuşakça yetiştirilir. 2 saniyeden uzun sürerse kopma sayılır. Online’da duraklatma yoktur.

## Hedef sayılar ve ölçüm

| Ölçü | Hedef |
| --- | --- |
| Kendi kumandana eklenen gecikme | 0 |
| Sunucuya gidiş dönüş | İstanbul’da 30 ms, Almanya’da 70 ms altı |
| Rakibi gördüğün gecikme (100 ms yumuşatma dahil) | İstanbul’da 170 ms, Almanya’da 200 ms altı |
| Sunucu adımı | saniyede 60; bir adım 4 ms altında |
| Oyuncu başına indirme | saniyede 20 KB altı |
| Yolun iki ayağında da %5 kayıpta rakibin konum sapması | karelerin %99’unda 0,3 metre altı |
| 8 kişilik odanın kareye eklediği süre | karelerin %95’inde 1,5 ms altı (radar ve ses payı 0,5 ms dahil) |

**Gecikme ölçüldü.** Bu bilgisayardan Hetzner Almanya’ya 10 denemede en düşük 46, ortalama 60 ile 65 ms; AWS Frankfurt’a bağlantı kurma yaklaşık 45 ms. İstanbul için sunucu firmaları 4 ile 15 ms yazıyor, bunu biz ölçmedik.

**Yumuşatma denendi.** Saniyede 250 metre giden, 3 ile 9 g arasında sürekli yön değiştiren basit bir uçak modeli kullanıldı. İki paket arasını doldurmanın hatası önemsiz çıktı. Paket yetişmezse yapılan tahminin hatası ilk 100 ms’de %99 karede 4 santimetre, 200 ms’de 0,3 metre, yarım saniyede 4 metre, bir saniyede 26 metre.

Paket önce sunucuya, sonra rakibe gider. Yolun iki ayağında da %5 kayıp ve 40 ms’ye kadar oynama olursa 100 ms bekletmede karelerin yaklaşık %13’ü kısa bir tahmine düşüyor, 150 ms bekletmede %0,3’ü. Bekletme bu yüzden kötü bağlantıda uzar. Bunlar ön hesap; gerçek uçuş modeli ve gerçek ağla yeniden ölçülecek.

### Nasıl ölçülecek

1. Sunucu ve 7 yapay oyuncu bir makinede, ölçülen oyun öbür makinede çalışır; aynı makinede olsalar sonucu bozarlar. Ağa yapay olarak 0, 50, 100 ve 200 ms gecikme ile %0, %2 ve %5 kayıp eklenir.
2. Mac mini ve AMD ekran kartlı Windows’ta aynı uçuş önce tek kişilik, sonra 8 kişilik odada kaydedilir. Kare sürelerinin ortancası, %95’i ve %99’u karşılaştırılır. Depodaki `tools/perf/ab.mjs` düzeni kullanılır.
3. Gerçek deneme 2. aşamada kiralanan sunucuyla, iki ayrı ev internetinden ve telefon hattına bağlanan bir bilgisayardan yapılır.

AMD’li Windows’ta F-16 bugün düşük ayarda 92 ile 101, orta ayarda 53 ile 61 kare veriyor (`docs/perf/windows-ve-mini-2026-12.md`). Orta ayarda pay sınırlı; gerekirse yakındaki rakip sayısına göre daha hafif model seçilir.

## Büyük harita

Bugün haritanın başlangıç noktası her oyuncunun kalktığı yere göre belirleniyor ve uzaklaşınca kayıyor. İki oyuncunun yerel x ve z değerleri bu yüzden karşılaştırılamaz. Çözüm: odanın sabit bir merkezi olur.

- Oda kurulurken bir savaş bölgesi seçilir, merkezi enlem ve boylam olarak saklanır. Odadaki herkesin haritası bu merkeze sabitlenir.
- Konumlar merkeze göre 2 cm adımla gönderilir. Üç eksen toplam 9 bayt tutar ve merkezden 167 km uzağa kadar yeter.
- Savaş alanı 50 km yarıçaplıdır. Dışına çıkan uyarılır, 20 saniyede dönmezse elenir.
- Çizim kameraya göre yapılır. Merkezden uzakta titreme olmaması için bugünkü yöntem sürer.
- Oyun, herkesin bölge haritası yüklenince başlar. En çok 45 saniye beklenir; geç kalan sonradan katılır.
- Rakip uçağı çizmek harita parçasını beklemez. Harita geç gelse bile rakip görünür.

## Sunucu ve maliyet

Hiçbir ücretli hizmet açılmadı. Fiyatlar 31 Aralık 2026’da firmaların sayfalarından okundu ve değişebilir.

| Seçenek | Yer | Aylık | Not |
| --- | --- | --- | --- |
| Kendi Mac mini’miz | Ev | 0 | Yalnız ev ağındaki ilk deneme için. Dışarı açılmaz. |
| [Komuta Cloud](https://www.komutacloud.com/vps-sunucu) 2 çekirdek, 4 GB | İstanbul | 234 TL + KDV | Çekirdek başına 1 GHz ayrılıyor; yetip yetmediği denenmeli. |
| [TurkVPS](https://turkvps.cloud/tr/istanbul-vps) 2 çekirdek, 4 GB | İstanbul | 9 dolar | Ankara’ya yaklaşık 4 ms yazıyor. |
| [Verinox](https://www.verinox.com.tr/sunucu/vps-sunucu) 2 çekirdek, 4 GB | İstanbul | 219 TL + KDV | Kontrollerin çoğunda stokta yok göründü; stok doğrulanmalı. |
| [Hetzner](https://www.hetzner.com/cloud/regular-performance) 2 çekirdek, 4 GB | Almanya | 19,99 avro, KDV hariç | Köklü firma. Buradan 46 ms ve üstü. Yaklaşık 6 avroluk ucuz serisi bugün stokta yok. |
| [AWS Lightsail](https://aws.amazon.com/lightsail/pricing/) 2 çekirdek, 2 GB | Frankfurt | 12 dolar | Mevcut AWS hesabıyla yönetilir. Çekirdeğin yalnız bir kısmı sürekli ayrılıyor; yetip yetmediği denenmeli. |
| [AWS İstanbul noktası](https://aws.amazon.com/about-aws/global-infrastructure/localzones/locations/) | İstanbul | Fiyatı doğrulanmadı | Açık; Frankfurt’a bağlı çalışıyor. |
| [Cloudflare Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/) | Yakın bölge | Kullanıma göre | Yalnız WebSocket. Orta Doğu’da doğrudan çalışmıyor, yeri garanti değil. |

**Öneri:** 2. aşamanın başında, senin onayınla, İstanbul’da aylık küçük bir sunucu kiralanır. Bir ay boyunca akşam saatlerinde gecikme ve takılma ölçülür. Kötü çıkarsa AWS Frankfurt’a geçilir; oyun sunucusu tek bir paket olarak hazırlanacağı için taşımak kolaydır.

**Kapasite:** depodaki ölçüme göre bir uçağın bir karelik fiziği Apple işlemcide 10 mikrosaniyenin altında. Sunucu fiziğin tamamını değil füzeleri ve kontrolleri hesaplayacağı için küçük bir sunucunun birkaç dolu odayı taşımasını bekliyorum; kesin sayı kiralanan sunucuda ölçülür.

Ücretli sunucu açılmadan önce harcama uyarısı kurulmalı.

## Hile ve kötüye kullanım

| Risk | Önlem |
| --- | --- |
| Uçağı ışınlama veya aşırı hız | Sunucu her konumu o uçağın hız, g ve tırmanma sınırlarıyla karşılaştırır, sığmayanı kabul etmez. |
| Olmayan füzeyi atma, sonsuz mermi | Mühimmatı, kilidi ve isabeti sunucu tutar. |
| Gizli rakibi haritada görme | Radarın ve gözün göremeyeceği, dağın arkasında kalan rakibin konumu oyuncuya hiç gönderilmez. |
| Çok sayıda oda açarak sunucuyu yorma | Bağlantı başına oda ve mesaj sınırı; boş oda 5 dakikada kapanır. |
| Kötü isim | Mevcut isim süzgeci sunucuda da çalışır. |
| Taciz | Serbest yazı ve ses yok. Hazır mesaj, susturma ve oda kurucusunun atma hakkı var. |
| Davet bağlantısını tahmin etme | Uzun rastgele oda kodu, oda bitince geçersiz olur. |

Kalan açıklar: sınırlar içinde uçan ama nişanı bilgisayara aldıran biri yakalanmaz; kaba yükseklik haritası küçük çarpmaları kaçırabilir. Arkadaş odalarında kabul edilebilir, sıralamalı oyunda edilemez. Bu yüzden online sonuçlar başlangıçta genel skor tablosuna yazılmaz. Hesap açılmaz, kişisel bilgi saklanmaz; IP adresi yalnız bağlantı sınırı için kısa süre tutulur.

## Modeller

**War Thunder modelleri kullanılamaz.** Yapımcısı Gaijin, [oyun içi nesneleri çıkarıp ayrı dağıtmayı yasaklıyor](https://legal.gaijin.net/contentrules). Sketchfab’deki lisans etiketini yükleyen kişi seçiyor; etiket, modelin gerçekten ona ait olduğunu kanıtlamaz. Örneğin adı açıkça [“ZSU-23-4 SHILKA (War Thunder)”](https://sketchfab.com/3d-models/8aebf018186f46b3a719644818008e6b) olan 130.706 üçgenlik model serbest lisansla duruyor. Bunları indirip bakarak çizmek de risklidir. Referans için gerçek araçların kamuya açık fotoğraf ve ölçüleri yeterli.

**Uçaklar:** oyundaki altı savaş uçağının modeli zaten bizim. Eksik olan, F-22, F-35, KAAN ve NF-5’in başkası uçururken çizilen hafif modeli: yakın ve uzak gövde, boya, ışık ve alev yerleri. F-16 ve F-4 için yazılan betikler örnek alınır, her uçak için yenisi gerekir.

**Füze ve yer hedefleri:** önerim bunları da kendi Blender betiklerimizle yapmak. Aşağıdakiler yedek adaylar. Lisans ve açıklamaları okundu, dosyaları indirilmedi. CC BY olanlarda yapan kişinin adı yazılır.

| Model | Lisans | Üçgen | Değerlendirme |
| --- | --- | --- | --- |
| [S-300P fırlatıcı, renat3846](https://sketchfab.com/3d-models/f8ce68bd23e1450bb36873fff5456cf9) | CC BY | 21.638 | En iyi aday. Sıfırdan, betikle, bağımsız bir oyun için yaptığını yazıyor; o oyunun yapımcısı olduğu bize teyit edilmeden kullanılmaz. |
| [S-300V fırlatıcı, renat3846](https://sketchfab.com/3d-models/2d7b240623e54df7a9b5ad49e17c47af) | CC BY | 26.906 | Aynı yapımcı, aynı koşul. |
| [Hawk XXI, xFORTUNAx](https://sketchfab.com/3d-models/c9e32f76f45440ebbb57e1231d45aac1) | CC BY | 89.845 (yapan 41.500 diyor) | Sıfırdan, bir mobil oyun için yaptığını yazıyor. Aynı teyit gerekir. Ağır, sadeleştirmek gerekir. |
| [Gepard uçaksavar, S1Priv](https://sketchfab.com/3d-models/43d276c929184ad6822d9b868e1dbd26) | CC BY | 20.660 | Kutulu, piksel tarzı. Oyunun görünümüne uymaz. |
| [MiG-29A, mgg8](https://sketchfab.com/3d-models/e0d827805fcc4502985a22ef0fcc05c9) | CC0 | 117.927 | Yapay zekâ yardımıyla yapılmış, ayrıntıları yaklaşık. Çok ağır. |

**Elenenler:** War Thunder adını veya görsellerini kaynak gösterenler, “benim modelim değil” yazanlar, kendi yaptığını söylemeyen NETRUNNER\_pl füze seti ve nereden geldiğini hiç yazmayan Su-27 ile MiG-29 yüklemeleri.

Her yer aracı için hedef: yakında en çok 8.000, uzakta 800 üçgen.

## Aşamalar

Her aşama kendi başına denenebilir; sıradaki aşama ancak ölçüt tutunca başlar. Radar ve ses planının ilk iki aşaması 1. ve 2. aşamayla yan yana yürür. Büyüklükler birbirine göre kaba tahmindir.

1. **Sekiz kişilik oda, ateşsiz (büyük).** Davet bağlantısı, isim, uçak seçimi; herkes silahsız, silahlı veya hayalet olmayı kendi seçer. "Silahlı" şimdilik yalnız takılı yükü ve durumu gösterir. WebSocket var, sunucu ev ağında, dışarıya kapalı. Ölçüt: yapay 100 ms gecikme ve %2 kayıpta diğer uçaklar akıcı uçuyor; 8 oyuncu kareye p95’te 1,5 ms’den az ekliyor; WebSocket’in kısa donmaları kaydedilir ve 2. aşamada karşılaştırılır, tek başına aşamayı durdurmaz. Nasıl çalıştığı: `docs/arch/online.md`.
2. **Kayıpta donmayan bağlantı (orta).** Sunucu senin onayınla bir aylığına kiralanır, gerçek ev ve telefon hattı denenir. WebTransport eklenir, WebSocket ile aynı koşulda karşılaştırılır. Ölçüt: WebTransport ile %5 kayıpta rakibin konum sapması karelerin %99’unda 0,3 metre altında.
3. **Odada savaş (büyük).** Top, hasar ve ısı güdümlü füze, önce F-16’ya karşı F-16. Hayalete kilitlenilmez, hayalet vurulmaz. Ölçüt: bütün oyuncular aynı isabeti görüyor, radar takibi sesi (bugünkü otomatik kuralla: 12 km, 12 derece) doğru zamanda çalıyor, ısı güdümlü füzede hedefe hiçbir uyarı gitmiyor.
4. **Diğer silahlar ve uçaklar (büyük).** Diğer savaş uçakları, radar güdümlü füze. Ölçüt: hedef tablosundaki sayılar iki test makinesinde de tutuyor.
5. **Takımlar ve yer hedefleri (büyük).** Hava savunma araçları, basit görevler. Ölçüt: 8 oyuncu ve 10 yer hedefiyle aynı sayılar tutuyor.
6. **Herkese açık eşleştirme (büyük).** Ancak ilgi varsa. Ölçüt: hile denemelerinden oluşan bir test takımı sunucuda reddediliyor.

Canlıya çıkış her aşamada ayrıca senin onayını bekler. İlk çıkış, ayarlardan açılan bir deneme özelliği olarak yapılır.

## Kaynaklar

- WebTransport desteği: [MDN](https://developer.mozilla.org/en-US/docs/Web/API/WebTransport_API), [W3C taslağı](https://www.w3.org/TR/webtransport/)
- Ara sunucuların WebTransport durumu: [Lupyd, Ekim 2026](https://blogs.lupyd.com/blog/the-state-of-webtransport-and-the-proxy-problem/)
- Yumuşatma ve bekletme süresi: [Gaffer On Games](https://gafferongames.com/post/snapshot_interpolation/). Saniyede 30 pakette 150 ms öneriyor; biz kısa süreli tahminle desteklediğimiz için 100 ms ile başlayıp kötü bağlantıda 150 ms’ye çıkacağız.
- Geri sararak isabet hesabı: [Valve](https://web.archive.org/web/20190630040848/https:/developer.valvesoftware.com/wiki/Latency_Compensating_Methods_in_Client/Server_In-game_Protocol_Design_and_Optimization)
- Gecikme gizleme yöntemleri: [ACM taraması](https://dl.acm.org/doi/full/10.1145/3519023)
- Oyun içeriği kuralları: [Gaijin](https://legal.gaijin.net/contentrules), [Sketchfab koşulları](https://sketchfab.com/terms)
- Depo: `docs/arch/sim-split.md`, `docs/perf/fdm-wasm-ab.md`, `docs/research/web-flightsim-explorer.md`
