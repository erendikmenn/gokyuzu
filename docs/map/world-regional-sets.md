# Ülkelere özgü bina setleri

Dünya haritasında 38 metreden alçak sıradan yapılar, ülkesinin bir seti varsa San Francisco'nun ortak cepheleri yerine
o setin cephelerini giyer. Gökdelenlerin cephesini ancak `towers` alanı olan setler (Kanada, ABD ve Afrika) seçer. Öbür gökdelenler, fabrikalar, otoparklar ve seti olmayan ülkeler ortak dokuları kullanmayı
sürdürür. On üç set vardır:

- **İtalya** (Roma).
- **Fransa** (Paris ve kuzey): Haussmann taş cephesi, eski sıvalı ev, 1920'lerin tuğla blokları, 1955 sonrası panel
  blok, 1930'lar, taş kamu binası, kafeli sokak katı, çinko çatı. Güneyin kiremit çatılı kentleri (Lyon, Marsilya,
  Bordeaux, Nice) bilerek sınırın dışında kalır, orada ortak dokular sürer. Güney için ayrı bir set gerekir.
- **Birleşik Krallık** (Londra ve ülkenin tamamı): sarı tuğlalı Georgian sıra ev, beyaz sıvalı teras, cumbalı Victoria
  dönemi kırmızı tuğla, belediye bloğu, ikiz banliyö evi, Portland taşı kamu binası, ahşap dükkân katı, arduvaz çatı.
- **Kanada**: Toronto'nun bay-and-gable evi, Montréal'in dış merdivenli plex'i, tuğla apartman, beton blok, ahşap ev,
  kumtaşı kamu binası.
- **ABD kuzeydoğu** (New York, Boston, Washington, Philadelphia): brownstone, tenement, savaş öncesi apartman, sosyal
  konut, ahşap ev, kireçtaşı kamu binası.
- **ABD Florida**: Art Deco otel, Akdeniz üslubu, açık koridorlu apartman, balkonlu kıyı kulesi, briket ev, mercan taşı.
- **ABD güneybatı** (Los Angeles, San Diego, Arizona, Nevada, Hawaii): İspanyol üslubu, sıvalı apartman, tuğla atölye,
  dingbat, tek katlı ev, moderne kamu binası. San Francisco Körfezi bilerek dışarıdadır, kendi görünümünü korur.
- **ABD orta** (Chicago ve geri kalan her yer, Alaska dahil): greystone, tuğla apartman, Loop'un pişmiş toprak cephesi,
  uluslararası üslup, ahşap ev, adliye taşı.
- **Mısır ve Sudan** (`egypt`): sıvasız tuğla dolgulu beton karkas, Hidivlik dönemi sıvalı merkez, 1955 sonrası balkonlu blok,
  yeni kentlerin taş şeritli apartmanı, kireç badanalı köy evi, iki renkli Memlük taşı, düz ve tozlu dam.
- **Mağrip** (`maghreb`, Fas'tan Libya'ya): mavi panjurlu beyaz Fransız cephesi, medina evi, Kazablanka'nın iki savaş arası
  üslubu, 1970 sonrası blok, Marakeş'in kırmızı toprağı, at nalı kemerli kamu binası, beyaz dam.
- **Batı ve Orta Afrika** (`west_africa`, Moritanya'dan Angola'ya): cam panjurlu oda evi, Brezilya'dan dönenlerin kemerli evi, delikli
  beton bloklu apartman, 1960'ların güneş kırıcılı modernizmi, sundurmalı ev, paslı oluklu saç.
- **Doğu Afrika** (`east_africa`, Eritre'den Tanzanya'ya, Madagaskar dahil): Nairobi'nin yüksek kiralık evleri, Svahili kıyısının
  oymalı balkonları, gri Nairobi taşı, gölgelikli blok, bahçeli ev, boyalı dükkânlar, boyalı saç.
- **Güney Afrika** (`south_africa`, Zambiya ve Mozambik'e kadar): Bo-Kaap'ın düz cephesi, dökme demir dantelli veranda, yüz tuğlalı
  apartman, 1930'ların yuvarlak hatlı cephesi, banliyö evi, kumtaşı kamu binası, kiremit ve boyalı saç.

## Nasıl çalışır

- Bir set sekiz dokudur: **altı cephe, bir sokak katı, bir çatı.** Sıraları sabittir (`city-regions.js`, `fallbacks`).
- Ortak doku dizisinin sonunda (42 katman) sekiz yedek katman durur. İlk set gelene kadar yedek katmanlar benzer San
  Francisco dokularını, sonraki ülkelerde bir önceki seti gösterir, yani hiçbir an boş duvar görünmez.
- **Yalnız üzerinde uçulan ülkenin seti iner** (`city-regional.js`) ve yedek katmanların üstüne yazılır. Başka ülkenin
  setine geçilince aynı yere o yazılır. Bunun için sınırın yaklaşık 15 km ötesine geçmek gerekir, sınır boyunca uçan biri
  setleri değiştirip durmaz. Değişim anında geride kalan ülkenin görünen binaları da yeni seti giyer. Shader, doku örneklemesi ve çizim çağrısı sayısı değişmez.
- Bedeli: 512'lik kalitede yaklaşık 8,4 MB ekran kartı belleği (sıkıştırılmış; ayarı düşük cihazda 2,1 MB) ve set başına
  yaklaşık 0,2–0,55 MB indirme.
- Harita karoları ölçülmemiş binaya 5 m yazar, Roma'nın merkezinde beş binadan dördü böyledir. `cores` içinde bu binalar
  8–13 m (140 m² altı) ya da 12–21 m yüksekliğe çıkar. 400 m²'den küçük ve en yakın komşusu 12 m'den uzak olan yapı büfe ya da park köşkü sayılır ve alçak kalır (`city-footprints.js`). Taş anıtların ölçülmemiş parçaları da yükselir, kalıntılar (`ruin`) olduğu gibi kalır. 430 m²'den büyük ama 4,5 m'den ince tabanlar (sur, sera) da yükselmez. Ölçülmüş yükseklik ile sanayi, demiryolu ve otopark alanları değişmez. Sıralama eski yükseklikle yapılır, çünkü
  ufuk arşivi o sırayı kullanır. Aynı bölgede geniş ve alçak bloklar fabrika sayılmaz.
- `quarters` bir semtin eski evlerine kendi cephe karışımını verir: Belgravia ve Pimlico beyaz sıva, Lille tuğla, Bath ve
  Edinburgh taştır. Yarıçapı metre cinsindendir ve binanın kendi yerine bakılır.
  İsteğe bağlı beşinci alan `[en az, en çok]`, `cores` içindeki ölçülmemiş evlerin o semtteki yüksekliğidir (metre).
  Kayıttaki `rise` aynı aralığı ülkenin bütün merkezlerine verir. İkisi de yoksa yukarıdaki genel değerler geçerlidir.
- Bölge cephesinin yarım tekrarı tek başına bir ev cephesidir. Hücre genişliğinin 0,27 ile 0,55'i arasındaki dar duvarlar bu
  yarımı giyer, daha darı penceresizdir. Bu yüzden hiçbir pencere hücrenin ortasından geçmemelidir. Ortası pencere ya da
  balkon kesen hücre `whole` listesine yazılır, dar duvarları eskisi gibi boş kalır.
- `slim` (isteğe bağlı) son (en sağdaki) çeyreğinde tam bir pencere olan hücreleri sayar. Cumbanın 1,2–2,5 m'lik yan yüzleri bu çeyreği
  giyer, yoksa penceresiz kalır. `house` (isteğe bağlı) küçük bir yapının ev sayıldığı en büyük yüksekliktir, 9 m yerine geçer. Ev
  cephesini, ev çatısının payını ve dükkân katının seyrekliğini birlikte belirler, eski sıra evler kendi çatısında kalır.
- Dükkân katı 26 m içindeki ana yola bakar (`city-zones.js`, `road`). Araya giren kaldırım çizgisi yolu gizlemez.
- `towers` (isteğe bağlı) 38 m'den yüksek yapıların cephesini seçer: `office` ve `flats` için ortak ya da bölgeye ait
  hücreler ile ortak hücrelerin renkleri. Haritada rengi ya da malzemesi yazılı kule kendi rengini korur. Verilmezse gökdelenler her yerdekiyle aynıdır.
- Komşu iki ülkenin sınırları (`lands`) birbirine yalnız değmelidir. Kaba çizilip komşunun içine taşan bir sınır,
  komşunun kentlerinde önceki setin kalmasına yol açar. Kuzey Amerika bu yüzden Kanada sınırını üç ortak diziden
  (`lakes`, `seaway`, `alaska`), Afrika beş setini yedi ortak yaydan (`libyaEast`, `darfur`, `blueNile`, `rift`, `ruvuma`,
  `zambezi`, `sahara`) okur, test de her büyük kentin üstünde öbür bütün setlerin bırakıldığını denetler.
- `quiet` (isteğe bağlı) ana yola baksa da dükkânı olmayan konut semtlerini daire olarak listeler.
- Eğimde açıkta kalan dükkân kaidesi düz sıvadır; karo sınırda doluysa yapı düşürmemek için kaide çizilmez.
- `places` tek tek anıtları listeler: `stone` taş cephe ve düz çatı, `brick` kaydın `brick` alanındaki tuğla cephe ve düz çatı, `ruin` penceresiz duvar verir (12 m'ye kadar). `arch` zafer takları için her yükseklikte penceresiz açık taştır. `low` ölçülmemiş ama gerçekten alçak bir yapıyı 5 m'de bırakır. `palace` taş cephe ile bölgenin çatısını, `castle` penceresiz sur ve pencereli ana kuleyi, `concrete`, `steel` ve `glass` ortak dokulardan beton, sac ve cam cepheyi verir. Tablo `finishes` içindedir.
- Harita, parçaları çizilmiş büyük yapıların dış hattını gizler (`hide_3d`). Louvre'un parçaları eksik olduğundan sarayın hattı `palaces` ile yine çizilir: enlem, boylam, yarıçap, yükseklik. Hat her zaman yerden başlar. Afrika'da aynı yol gövdesi eksik kuleleri yere indirir: Kahire'de Maspero, Lagos, Abuja, Mombasa ve Johannesburg'daki kule ve kaideler.
- `tiled` üç oran taşır: eski binalar, yeni binalar, evler. İsteğe bağlı dördüncü oran, `pitched` yüksekliğini aşan eski
  binalar içindir. Batı, Doğu ve Güney Afrika'da yüksek eski bloklar böylece sac çatı yerine teras alır.
- `[en az, en çok]` yüksekliği verilen her semtin z14 karosunun merkezi de bir `cores` dairesinin
  içinde olmalıdır, çünkü eski bina payı karo merkezinde hesaplanır. Dışarıda kalırsa 5 m değişmez.
- Kuzey Afrika'nın damları düzdür. Çatı hücresi orada kiremit değil şaptır: `tiled` bire yakın, `pitched` [1, 1] verilir, yani
  hiçbir yapıya eğimli çatı çizilmez.
- Suyun üstündeki iskele ve tekneler yükselmez.
- Uzak ufuk katmanı (`skyline.js`) aynı setle boyanır. Her seçim bina anahtarının üst 8 bitinden yapılır, uzaktaki kütle
  ile yaklaşınca yerine gelen bina bu yüzden aynı renktedir. WebGPU denemesinde set yüklenmez, benzer dokular kalır.

## Yeni bir ülke eklemek

1. `blender/city/regional/<id>.py`: `italy.py` örnek alınarak sekiz hücre çizilir, `CELLS` listesine **slot sırasıyla**
   (altı cephe, sokak katı, çatı) yazılır. Boyayla renk değiştirecek yüzeylerde `tint=1.0` ve açık renk kullanılır.
   Modül adı ülke kimliğidir. İki kutunun ön yüzü aynı düzlemde olmamalı, siyah kare çıkar.
   Bir tekrarın iki yarısı gece ayrı oda gibi yanar: hiçbir pencere x = 0 ya da W / 2 çizgisinin üstüne gelmemelidir.
2. `blender -b -P blender/city/regional_facades.py -- <id>` dokuları çizer (Mac mini'de bir buçuk dakika) ve
   `src/maps/world/regions/<id>/{512,256,128}/` altına yazar. Bu dosyalar git'e girer.
3. `src/maps/world/city-regions.js`, `regions` dizisine bir kayıt eklenir: ülkenin kaba sınırı (`lands`, [boylam,
   enlem]), hücrelerin metre cinsinden ölçüsü ve renkleri, hangi cephenin nerede kullanılacağı (`old`, `modern`,
   `houses`, `commerce`, `civic`), eski binaların avlu yüzü (`rear`), eski kent merkezleri (`cores`), merkez
   dışındaki eski bina payı (`age`, verilmezse 0,2), kiremit oranı (`tiled`), çatısı eğimli çizilecek en büyük yapı
   (`pitched`, verilmezse 450 m² ve 16 m). Renk sayısı ile cephe listelerinin uzunluğunun ortak böleni olmamalı
   (son setlerde renkler yedişer), yoksa bir cephe renklerinin yalnız bir kısmını alır. `paint` için verilen `ground`
   değeri en açık renkten koyu olmamalı, yoksa açık renkler tek beyaza düşer. Hücrenin ölçüsü aynı
   slottaki yedek dokunun ölçüsüne yakın olmalı (en fazla yaklaşık %30 fark), kat sayısı aynı olmalı.
4. `node tests/world-city-regions.test.mjs` dosyaları, ölçüleri, renkleri ve sınırları denetler. Teste ülkenin
   birkaç kenti ile sınırın dışında kalması gereken komşu kentler eklenir.
5. Dışarıdan alınan her doku için kaynak ve lisans `ASSETS-LICENSE.md` ve `NOTICE` (3. bölüm) dosyalarına, haritanın
   künyesine (`src/maps/index.js`, `credits`) yazılır. Depo herkese açık olduğundan
   yalnız CC0 dokular kullanılır (`photo.py` Poly Haven'dan alır). Atıf isteyen bir lisans için önce
   `tools/make_credits.mjs` genişletilmelidir, bugün fotoğraf bölümünü `kaynaklar.html` sayfasına aktarmaz.
6. Dünya arşivleri (uzak ufuk) yeniden üretilmez: ortak dokuları saklar, ülkenin seti okunurken giydirilir.
   Arşiv kaynaktaki yükseklikleri tutar ve 7 m'nin altını hiç almaz. Ölçülmemiş binalar bu yüzden uzakta görünmez,
   eskiden olduğu gibi yaklaşınca (yoğun merkezde çoğu 1–2 km içinde) çizilir.

## Hız (31 Aralık 2026)

Windows, 1080p, orta kalite, oyunun kullandığı ters derinlikle. Roma'da aynı kamera, bir karenin ortanca süresi (ms,
kartın bitirmesi dahil), ikişer ölçüm:

| Radeon tümleşik kart | merkez | sokak | Kolezyum | Pantheon | San Pietro | banliyö |
|---|---|---|---|---|---|---|
| önce | 15,8 · 15,9 | 10,0 · 10,1 | 15,0 · 15,1 | 10,9 · 10,9 | 14,8 · 14,9 | 12,0 · 12,0 |
| sonra | 15,3 · 15,4 | 10,5 · 10,5 | 14,2 · 14,2 | 10,9 · 11,0 | 14,3 · 14,2 | 11,9 · 11,9 |

- Ölçüm yerelde bulunan harita verisiyle yapıldı: Roma çevresindeki 81 karenin yalnız 17'sinde bina ve yol var. Eski ve
  yeni aynı veriyi kullanır, fark geçerlidir. Mutlak süreler oyundakinden düşük çıkabilir.
- Sokaktaki 0,5 ms setten değil, 5 m'lik ölçülmemiş binaların gerçek yüksekliğe çıkmasından gelir. Aynı açıdan
  Paris 11,2, Barselona 11,0, Viyana 9,0, New York 13,3 ms.
- Logaritmik derinlikle ölçüm yanıltır: kart arkada kalan duvarları da boyar, sokak 27'den 32 ms'ye çıkmış görünür. Oyun
  Direct3D 11 kartlarında ters derinlik kullanır (`preferReversedDepth`), ölçüm sayfası da onu kullanmalıdır.
- Alçak uçuşta 33 ms'yi aşan kare yok. Roma üzerinde yedi dakikalık turda kare süreleri aynı, bellek artmıyor.
- İlk anıtın çizim programı 30 km kala bağlanır. Önceden anıtın ilk göründüğü kare 45–59 ms sürüyordu.

Mac mini, 1080p, yüksek kalite, eski ve yeni sürüm dönüşümlü, üçer turun ortancası (ms). Arka planda başka işler
sürdüğü için turlar arasında çoğu noktada 1 ms'ye, San Pietro'da 3,6 ms'ye varan fark var, küçük farklar anlam taşımaz:

| Mac mini | merkez | sokak | Kolezyum | Pantheon | San Pietro | banliyö |
|---|---|---|---|---|---|---|
| önce | 9,8 | 9,7 | 9,4 | 10,2 | 9,1 | 10,6 |
| sonra | 9,2 | 9,7 | 9,0 | 9,7 | 9,0 | 10,4 |

## Hazır model araştırması (31 Aralık 2026)

Kolezyum, San Pietro ve Pantheon için Sketchfab'ın indirilebilir modelleri tarandı. Bir anıtın bütçesi yakında 12.000
üçgendir. CC BY lisanslı uygun adaylar 91.000 ile 1.500.000 üçgen arasında: Colosseum (vladicom08, 763.540; CMBC,
1.509.784), Pantheon (CMBC, 1.488.152; 3dfovea, 668.640). "Vatican and St. Peter Basilica" (gnaz, 109.803) Google
Maps'ten çıkarılmıştır, içeriği yeniden dağıtılamaz. CGTrader ve TurboSquid sonuçları ücretlidir veya dosyanın açık depoda
yayımlanmasına izin vermez. Bu yüzden anıtlar koddan kurulur, Poly Haven'ın CC0 sıva ve kiremit fotoğrafları kullanılır.
