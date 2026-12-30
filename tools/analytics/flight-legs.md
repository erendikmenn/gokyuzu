# Anonim uçuş bölümleri

`report.py`, mevcut `/_e` kayıtlarında `t=leg&lv=1` gördüğünde uçuş bölümlerini işler.
Bir sayfada birden çok bölüm olabilir. Eski uçuş kartları ve görev, performans, boya
tabloları kendi sinyallerini kullanmaya devam eder. Eski günlerde `c.legs` alanı yoksa
o gün için ölçüm yapılmış sayılmaz. Yeni veri yoksa yeni tablo da oluşmaz.

## Ölçüm ve sınırlar

- DNT, GPC, `telemetry=0` ve yerel dosya kısıtlarını gönderici uygulamalıdır. Bu tercihler
  erişim kayıtlarından geriye dönük doğrulanamaz. Rapor, başarısız istekleri,
  botları, işletmecinin adreslerini ve başsız test tarayıcılarını bölüm hesabından çıkarır.
- `s` sayfa içinde üretilir. `n` sıfırdan, `leg` birden başlar. Aynı `(s,n)` için ilk
  geçerli alım kullanılır. Sıralama `n` ile yapılır. `(s,leg)` için `real`, `sim` ve `km`
  sayaçlarının birbirinden bağımsız en büyük değerleri alınır. Mesafe 100 metrelik
  birimlerle toplanır. Duraklama, gizli sekme, zaman boşluğu ve konum atlamalarının
  sayaçlardan çıkarılması ve 60 aktif saniyede en fazla bir `tick` gönderilmesi istemcinin işidir.
- Etkin bekleme süresi `real` sayacına girer. `sim` yalnızca modelin işlediği
  süreyi içerir. Örneğin 16× seyir alçalma için bir karenin ortasında biterse
  son işlenen adıma kadar sayılır. Mesafe, modelin yatay düzlemde katettiği
  metredir. Dünya zeminini yeniden merkezlemek ve tarih çizgisinden geçmek
  bu düzlemde bir sıçrama yaratmaz. Coğrafi konum okunmaz veya gönderilmez.
- Tarayıcının geri dönüş önbelleğinden (`bfcache`) dönülünce aynı bölümün
  toplamları korunur ve konum yeniden sabitlenir. Kaydı yeni sayfada açmak
  `resume` ile 1× hızda, sıfır km ve sıfır süreyle **ayrı bir bölüm** başlatır.
  Kayıt dosyasına ölçüm eklenmez. Sayfalar birbirine bağlanmaz. Önceki mesafe
  yeniden eklenmez. Her bölümün km değeri ayrı ayrı 100 metreye yuvarlanır.
- Oyun kaydı iki meydanlı uçuşta ilk menü seçimini ve güncel yaklaşmayı korur.
  Ara park sonrasındaki son kalkış meydanını saklamaz. Kayıt ilk meydana
  yaklaşırken açılırsa aynı yere geri dönen uçuş ile ikinci meydandan kalkan
  dönüş uçuşu ayırt edilemez. Bu durumda `dst` korunur, `src` boş bırakılır.
  Aynı sayfadaki dönüşte gözlenen kalkış ve varış kodları birlikte kullanılır.
- Bölüm ilk görüldüğü İstanbul gününe yazılır. Altı saatlik ön okuma da birleştirmeye
  girer. Gün yeniden işlenirken eski toplamın yerine yenisi geçer. İlk sinyal eksikse
  mevcut ölçümler kullanılabilir. Sayfanın okuma aralığından önce açıldığı `m` veya
  `real` ile anlaşılıyorsa başlangıcı eksik bölüm geçmişe tekrar eklenmez. Aynı sayfada
  yeni `start` ile başlayan bölüm sayılır. `m` uçuş süresine eklenmez. Başlangıç günü
  yeniden okunamayacak kadar geç ulaşan sonuçlar eksik kalabilir.
- Haritalar `world`, `sf`, `ist` ve `tr`. Uçuş çarpanları 1, 2, 4, 8 ve 16.
  Düz rota haritasında ayrıca 32, 128, 512 ve 1024 ile önizleme yapılabilir.
  Bu ek değerler yalnızca dünya haritası için geçerlidir. Bilinmeyen
  uçaklar `other` altında toplanır. Aşırı değerleri elemek için üst sınırlar bölüm
  numarasında 65535, gerçek sürede 7 gün, simülasyonda 112 gün ve mesafede 1 milyon km.
  Geçersiz zorunlu alanlar gözlemi, geçersiz isteğe bağlı alanlar yalnızca o alanı eler.
- `src` ve `dst` oyun meydanı kodlarıdır. Gönderici gerçek meydanı seçer. Raporda
  dünya kataloğu bulunmadığından kod biçimi (2–8 büyük ASCII harf, rakam veya aradaki
  tire) ve bilinen yapay yer işaretleri denetlenir. `mid` ve `step` için yalnızca küçük
  ASCII harf, rakam, alt çizgi ve tire kabul edilir. Uzunluk sınırları sırasıyla 64 ve 32.
  Yalnızca `service` olayında oyunun `taxiOut`, `taxiStop`, `holdShort`, `lineUp`,
  `brakeIn` ve `taxiIn` adımları da özgün yazımlarıyla tanınır.
- Dünya'da oyuncunun kullandığı ortak uçuş kaydedicisi `src` için kalkış meydanını,
  `dst` için seçilen yaklaşmayı veya doğrulanmış varış meydanını kullanır. İki
  meydanın katalog kimliği ile ICAO kodu farklıysa pistlerdeki kod geçerlidir.
  Çevrede yüklenen meydanlar kendiliğinden hedef olmaz. Boş dizinde yalnızca
  uçuş modelinin dört harfli meydan kodu kabul edilir. Yerel kodlar dizin
  yüklendikten sonraki ilk bildirimde yeniden doğrulanır. İptal edilen hedefler
  geri getirilmez. Havadaki manzara başlangıcı
  bir kalkış sayılmaz. Son yaklaşma alıştırmasında ilk meydan hedeftir.
- İsteğe bağlı `sp`, Dünya haritasının ürettiği başlangıç seçeneklerinden birinin
  kimliğidir (ör. `WORLD-GATE-KJFK`, `WORLD-KJFK-31L`). Raporda yalnızca oyun
  kalıplarına uyan seçimler yerel bölüm çıktısına girer. Görevde `mid` kullanılır.
  İkinci kalkışa ilk menü seçimi taşınmaz. Bu alanlar sayfa kimliği içermez.
- Dünya'da `depRwy` kalkış anında doğrulanan pist yönüdür. `arrRwy` yalnızca
  tamamlanan inişin kartından gelir. İkisi de 01–36 ve varsa L, C veya R ile
  sınırlıdır. Havadaki yeni yaklaşma aynı bölümün hedefini değiştirir. Pas geçiş
  ve dokunup kalkma bölümü bitirmez. İniş başka piste yapıldıysa o meydan
  geçerlidir. Hedefin kaldırılması veya pist dışında durulması halinde `noDst=1`
  önceki hedefi siler. Eski kayıtlarda yalnızca alanın eksik olması hedefi silmez.
  Uygun pisti olmayan bir meydana uçuşta son rota noktası meydan merkezidir.
  Oyuncu bu noktayı siler, taşır veya başka bir noktayla değiştirirse yeniden
  başlatma da eski meydanı hedef olarak kullanmaz.
- Kapıdan başlayan uçuşta etkin ilk hizmet aşaması ve sonraki geçişler birer kez
  sayılır. Durup devam eden taksi tekrar sayılır. Dünya'da yer kontrolü ve kule
  teyitleri `cleared_push`, `cleared_taxi`, `cleared_lineup`, `cleared_takeoff`,
  `cleared_vacate`, `cleared_cross` ve `cleared_inbound` adımlarıyla izlenir.
  Yalnızca tamamlanan teyit sayılır. Ses, çağrı metni ve kapı numarası alınmaz.
  Teyitler hizmet olayı toplamına bir kez girer. Yedi sabit teyit türü ayrı
  `clearance` kırılımında tutulur. Böylece yer hizmetinin 32 adımlık sınırı
  park aşamasına ulaşmadan teyitlerle dolmaz.
  İnişten sonraki taksi ve park varılan bölüme aittir. Uçuş toplamları bu sırada
  sabit kalır. Yeni yaklaşma seçimi veya tekrar kalkış yeni bölümü başlatır.
  Mevcut göndericinin sayfa başına 40 hizmet olayı sınırı geçerlidir. Bu sınıra
  ulaşılırsa yeni hizmet adımları eksik kalabilir. Bitiş olaylarının bütçesi ayrıdır.

## Mevcut v1 panosu

| Tablo | Sayılan değer |
| --- | --- |
| `leg_summary`, `leg_daily` | Bölümler, gerçek ve simülasyon saniyeleri, km, varış, kaza, suya iniş. Aktif bölümde en az bir gerçek saniye ölçülmüştür. Bu sayı eşzamanlı oyuncu sayısını vermez. Günlük tablo veri bulunan son 30 günü gösterir. |
| `leg_routes`, `leg_destinations`, `leg_fleet` | Kalkış ve hedef çifti, yalnız hedef, harita ve uçak kırılımları. Hedef belirtilmiş olması varış anlamına gelmez. |
| `leg_missions`, `leg_steps` | Görev başına bölüm ve tamamlama, görev ve yer hizmeti adımlarının olay sayıları. Görevde `done` adımı veya sonucu, ayrıca görev koduyla gelen `end/done` bölümde bir kez sayılır. |
| `leg_rates`, `leg_outcomes` | Yalnızca açık `rate` değişimleri ve bölüm başına son geçerli `end` sonucu. |

Özet ayrıca kayıt, sürdürme, atlama, hizmet ve varış olaylarını sayar. `arrived` sonucu
veya başarısızlık, iptal ya da zaman aşımı içermeyen `arrival` bir bölümde tek varış sayılır.
Kaza ve suya iniş için bitiş sonucu kullanılır. Bir görevde sonucun ayrı bildirimi
kaybolursa bitiş kaydındaki görev sonucu, iniş şeklinden bağımsız olarak korunur.
Görev bitirme oranında aynı göreve başlamış ve o görevi bitirmiş oyuncular sayılır.

Hedef meydanlar tablosu, kaydedilen iniş sayısını ve ayrıca tam temas ölçümü bulunan
yaklaşma sayısını gösterir. Başarılı dünya yaklaşmalarında alçalma hızının büyüklüğü
(`sinkCms`, cm/s), merkez hattına mutlak uzaklık (`offsetDm`, dm) ve temas noktasının
pist eşiğine mesafesi (`thresholdM`, m) birlikte geçerli olmalıdır. Üç ortalama sadece
bu alt küme üzerinden, m/s ve metre olarak hesaplanır. Cihazdaki en yumuşak temas
rekoru piste, uçak tipine ve temas sırasındaki kumanda moduna göre ayrı tutulur.
Kişisel rekor sunucuya gönderilmez.

Ortak Dünya uçuşunda son kartın ft/dk, metre ve eşikten metre ölçüleri
`end/landed` olayında aynı `step=approach` biçimine çevrilir. Kartta eksik veya
sınır dışı ölçü varsa ortalamaya girmez. Varış bildirimi ile taksi hızına kadar
tamamlanan iniş ayrı sayılır. Aynı bölümde daha yeni bir bitiş sonucu gelirse
yalnızca onun temas ölçüleri geçerlidir. Meydan değişirse önceki meydanın
pist yönü yeni meydana taşınmaz.

Saatlik günlük satırı sayıları gerilerse veya güncellenebilir günlerin toplam uçuş
sayısı ve sürelerinde kayıp olursa son sağlıklı pano korunur. Geç bir başlangıç olayı
uçuşu gece yarısından önceki güne taşıyabilir. Bu kontrol günler arası kaymaya izin verir.

Her türde bölüm başına en fazla 32 adım adı, günlük kırılım başına 128 ve geçmiş
birleştirmesinde en yeni günlerden başlayarak 512 ad tutulur. Panoda en fazla 20 ad
gösterilir. Kalanlar ve sınırı aşanlar **Diğer** satırına girer. Toplamlar korunur,
tek tek adların sıralaması bu nedenle yaklaşık olabilir. Mevcut tablolardan sonra
50 tablo ve 2 MB sınırları içinde önce özet, ardından sığan kırılımlar eklenir.

## Yerel JSONL

`report.py --logs DİZİN --days 7 --legs-jsonl .cache/bolumler.jsonl` yalnızca yerel
kayıtları okur. Çıktı yeni, yalnız dosya sahibine açık bir dosya olmalıdır. Bu kip
eşitleme, konum sorgusu veya ziyaretçi özeti çalıştırmaz. Her satır bir bölüm içerir.
`index` her raporda yeniden 1'den başlar. Satırlar zaman damgası, sayfa veya oyuncu
kimliği, `n`, `leg`, koordinat ve ham sorgu içermez. Yalnız bu kipte, okunan aralığın
başında kesilmiş bölümler de incelenebilir. Satırlar panoya veya geçmişe eklenmez.

## Sentetik örnek

`test_report_legs.py` içindeki `example()` için ortak sorgu alanları
`t=leg&s=private-page&lv=1&leg=1&ac=f16&mp=world&src=LTFM&dst=LTAC`.
İlk kayıt 5 Aralık 2026 saat 23.59.30'da, son kayıt ertesi gün 00.01.00'da alınır.

| n | st | real | sim | km | rate | Ek alanlar |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | start | 0 | 0 | 0 | 1 | mid=m1 |
| 1 | rate | 10 | 10 | 1 | 4 | |
| 2 | tick | 60 | 210 | 8.2 | 4 | |
| 3 | mission | 65 | 230 | 9.2 | 4 | step=final, outcome=done |
| 4 | arrival | 70 | 250 | 12.3 | 4 | outcome=arrived |
| 5 | service | 80 | 290 | 12.3 | 4 | step=fuel |
| 6 | end | 90 | 330 | 12.3 | 4 | outcome=landed |

Yedi satır ters ve düz sırayla iki kez verildiğinde `leg_daily` satırı
`["2026-12-05",1,1,90,330,12.3,1,0,0]` olur. Yerel dosyada tek satır oluşur.

```json
{"index":1,"mp":"world","ac":"f16","src":"LTFM","dst":"LTAC","mid":"m1","real":90,"sim":330,"rate":4,"outcome":"landed","arrived":true,"completed":true,"events":{"start":1,"rate":1,"tick":1,"mission":1,"arrival":1,"service":1,"end":1},"rates":{"4":1},"mission":{"final":1},"service":{"fuel":1},"km":12.3}
```

Sentetik testleri proje kökünden çalıştırmak için

```sh
mkdir -p .cache/analytics-tests
TMPDIR="$PWD/.cache/analytics-tests" python3 -B tools/analytics/test_report_legs.py -v
TMPDIR="$PWD/.cache/analytics-tests" node tests/analytics-report.test.mjs
node tests/leg-world.test.mjs
node tests/leg-world-clock.test.mjs
node tests/leg-world-resume.test.mjs
node tests/leg-world-flight.test.mjs --report
node tests/leg-world-flight.test.mjs --report --return
```

Son iki komut A350 ile LFPG–EGLL uçuşunu yerel işlemcide canlandırır. Gerçek
uçuş modeli, yer hizmeti, kontrol paneli, hız saati ve iniş kartı kullanılır.
Arazi basitleştirilir, tarayıcı ve ağ yerine bellek içi test nesneleri kullanılır.
Python aynı olayları ters sırada ve iki kopya olarak alır. Uçuş toplamları ve
eski sayaçlar karşılaştırılır. `--return` ilk parkın ardından bagajları indirip
yükler ve aynı uçakla 1× hızda LFPG'ye geri döner. İki bölümün pistleri, süreleri
ve mesafeleri ayrı ayrı denetlenir. Test, iki parkı da oyun içinde doğrular
ve göndericinin sayfa başına 40 hizmet olayında durduğunu ayrıca kontrol eder.
Kurulu yerel meydan diziniyle denemek için `--snapshot` eklenebilir.
