# Yolcu uçağı kokpitinde kare süresi

İstanbul’dan Ankara yönüne uçan A320neo ve 737, ilk dakikada yerleşim ve arazi parçalarını yükler. Yaklaşık 95–100. saniyede yeni yüzey dokuları devreye girer. Yalnız park hâlindeyken veya ilk 30 saniyede ölçüm yapmak bu sıradaki uzun kareleri kaçırabilir.

## Aynı koşullarda tekrar

İstanbul ve Türkiye varlık paketleriyle çalışan bir kaynak ağacı ya da dağıtım paketi kullan. Farklı sürümleri karşılaştırırken her sürüm kendi derlenmiş uçak, meydan, arazi ve harita varlıklarını kullanmalı. Aynı `assets/` dizinine bağlı iki çalışma kopyası model değişikliklerini ölçemez.

Bir terminalde yerel sunucuyu, diğerinde ölçümü başlat. Sunucu kaynak ağaçtan çalışacaksa `--root dist` seçeneğini kaldır.

```sh
node tools/serve.mjs 5195 --loopback --root dist
```

```sh
PERF_BASE=http://127.0.0.1:5195/ PERF_OUT=/tmp/gokyuzu-flight node tools/perf/route-fpv.mjs --channel chrome --headed --high-gpu
```

Aynı ölçüm için Windows PowerShell komutları

```powershell
$env:PERF_BASE = 'http://127.0.0.1:5195/'
$env:PERF_OUT = Join-Path $env:TEMP 'gokyuzu-flight'
node tools/perf/route-fpv.mjs --channel chrome --headed --high-gpu
```

- `--channel msedge` ile Edge’i, `--channel chromium` ile Playwright Chromium’u seç. `--high-gpu` yalnızca bir tercih belirtir. Sonuç dosyasındaki ekran kartını kontrol et.
- `--aircraft a320neo` veya `--aircraft b737` tek uçak çalıştırır. Varsayılan süre her bölümde 48 saniyedir. `--seconds 5` yalnızca test aracını hızlıca kontrol etmek için uygundur.
- Tarayıcı testleri ayrı profilde sessiz başlar. Test aracı Web Audio çıkışını hoparlörlerden ayırır. Bilgisayarın ve oyuncunun ses ayarlarını değiştirmez.
- Görüntü boyutu, piksel oranı, aydınlatma, kenar yumuşatma, gölgeler, kalite ve kamera açısını eşleştir. Kaynak ve dağıtım paketi varsayılanları farklı olabildiği için araç gündüz ışığını, sinematik görünümü ve piksel oranı 1’i açıkça seçer.
- İki paketi aynı makinede sırayla çalıştır. İkinci uçakta sırayı tersine çevir. Başka bir ölçüm, ağır kopyalama ya da disk taraması süresince kayıt alma.

Ses denetimini oyun açmadan da çalıştırabilirsin. `node tools/qa/silent-page-check.mjs` Chromium ve WebKit’te ilk açılışı, depolamanın sıfırlanmasını, sayfa yenilemeyi ve ses ölçüm kanalını sınar.

## Kayıtların yorumu

Her bölümde, ana sahnenin birbirini izleyen çizim çağrılarının **bitişleri** arasındaki süre ölçülür. Yardımcı geçişler, ilk yükleme, harita ve dış kamerada geçen süreler uçuş ortalamasına girmez. Bu yöntem fizik adımını ya da monitöre sunulan kareyi saymaz.

- `legs` sırasıyla tırmanış, haritadan dönüş ve dış kameradan dönüş sonrası uçuşları tutar. Toplam FPS için tüm bölümlerdeki `frames - 1` değerlerini topla ve toplam kayıt süresine saniye cinsinden böl.
- `p95`, `p99`, `max`, `over33`, `over50` ve `over100` ayrı ayrı incelenmeli. Bölüm yüzdeliklerinin ortalaması, bütün karelerin tek yüzdeliği değildir.
- `summary.intro` ilk örnekten önceki kareleri, `summary.transitions` bölümler arasındaki geçişleri kaydeder. `summary.mapReturnMs` haritayı kapatma isteğiyle ilk sahne çiziminin bitişi arasındaki süredir.
- `chart.firstDrawMs` haritanın açılmasıyla ilk güncellemenin tamamlanması arasını ölçer. Uydudan gelen bütün karoların hazır olduğu anı göstermez. `chart.updateMs` çizimsiz adımları da içerir. `chart.intervalMs` ardışık güncellemelerin bitişleri arasındaki süredir.
- `panels` sayaçlarının ve uçulan mesafenin arttığını, tarayıcı hatası olmadığını, `before` ve `after` alanlarında aynı grafik yolunun kullanıldığını doğrula. Görüş alanı dışına çıkan bir ekranın sayacı daha yavaş artabilir.

Windows’ta etkileşimsiz oturumlarda [DirectComposition kullanılamayabilir](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/ui/gl/direct_composition_support.cc#756). WebGL gerçek ekran kartında çalışırken tarayıcı birleştirmeyi yazılımda yapabilir. `enabled_readback` ve `disabled_software` kaydını normal masaüstü oturumuyla aynı gruba koyma. Tarayıcı açılırken görünen durum uçuş başlayınca değişebilir.

## 16 Aralık 2026 karşılaştırması

Aynı yerel sunucudan alınmış iki staging paketi, `3f1ac05` ve `90ed893`. Her satırda önceki ve yeni sürüm için üçer 48 saniyelik kayıt var. Windows 11, Ryzen 7 5800H ve 16 GB bellekli dizüstünde, her uçuş için ayrı profil açıldı. WebGL, ANGLE D3D11 ile çalıştı. Tarayıcı etkileşimsiz oturumda kareleri işlemciye geri okudu. Chrome’da 1904 × 985, Edge’de 1896 × 988 piksel kullanıldı.

| Ekran kartı | Tarayıcı | Kalite | Uçak | FPS | 33,3 ms üzeri kare | En uzun kare (ms) |
|---|---|---|---|---:|---:|---:|
| RTX 3060 Laptop | Chrome | Yüksek | A320neo | 46,03 → 51,10 | 80 → 30 | 107,4 → 60,5 |
| RTX 3060 Laptop | Chrome | Yüksek | 737 | 43,79 → 47,10 | 176 → 49 | 126,4 → 72,1 |
| RTX 3060 Laptop | Edge | Yüksek | A320neo | 45,91 → 49,25 | 58 → 31 | 158,8 → 62,1 |
| RTX 3060 Laptop | Edge | Yüksek | 737 | 42,92 → 46,63 | 217 → 48 | 155,6 → 55,5 |
| Entegre Radeon | Chrome | Düşük | A320neo | 30,28 → 30,71 | 1.920 → 1.756 | 70,9 → 84,2 |
| Entegre Radeon | Chrome | Düşük | 737 | 29,93 → 30,49 | 2.057 → 1.832 | 337,7 → 75,7 |

Radeon’da iki uçakta da 33,3 ms üzeri kareler azaldı. A320neo’da en uzun kare yine de 13,3 ms uzadı. Entegre kartı yalnızca kendi önceki sürümüyle karşılaştır. Bu kartta iki sürüm de düşük kalitedeydi.

Aynı bilgisayarda RTX 3060 Laptop ile staging adresinden yüksek kalitede ölçülen yeni sürüm Chrome’da 51,11 ve 47,67 FPS, Edge’de 50,13 ve 47,49 FPS verdi. Uçuşa geçişte 100 ms’yi aşan kareler devam edebiliyor. Bir ara sürümün ayrı tekrarında ilk yükleme sırasında 1 saniyeyi aşan duraksama görüldü. Bu ölçümler Windows’ta sabit 60 FPS garantisi vermiyor.

[Mac mini M4](macmini-test-ortami.md) üzerinde staging adresinden iki sürümde de 59,98–60,01 FPS ölçüldü. Her sürümde toplam altı bölüm vardı. 33,3 ms üstü kare sayısı birden ikiye çıktı. WebKit tablet emülasyonunda dört eşleşme A320neo için 54,26 → 53,43, 737 için 53,91 → 53,75 FPS gösterdi. Fiziksel telefon ve tablet sonuçları ayrı değerlendirilmelidir.

## Harita ölçümleri

Chrome ve RTX 3060 Laptop ile iki paketi de ilk açılışta, ikinci açılışta, kaydırırken ve yakınlaştırırken kaydettik. Aşağıdaki ölçümler uçuş bölümlerinin dışında, her uçak ve sürüm için beş harita ziyareti içeren ayrı bir testten geliyor. Birim milisaniye.

| Uçak | İlk çizim | İlk ziyaret ortalama güncelleme | İkinci ziyaret ortalama güncelleme | Kaydırma P95 | Uçuşa dönüş P95 |
|---|---:|---:|---:|---:|---:|
| A320neo | 30,4 → 27,1 | 7,81 → 0,27 | 9,69 → 0,20 | 37,5 → 37,2 | 118,2 → 82,5 |
| 737 | 33,8 → 29,5 | 10,12 → 0,27 | 9,60 → 0,21 | 40,1 → 34,0 | 128,8 → 81,6 |

Kaydırma ve dönüş sütunları tarayıcının animasyon kareleri arasındaki aralığı gösterir. Dönüş için beş ziyaretteki P95 değerlerinin ortancası alınır. Haritada sabit kalırken bir önceki çizimden karoları tekrar kullanmak işlemci süresini belirgin biçimde azalttı. Uçuşa geçiş sırasında kare aralıkları yine de görünecek kadar uzun olabiliyor.

## Görüntü kalitesini koruyan kontroller

- Arazi doku dizileri Windows D3D11’de daha küçük parçalar hâlinde ayrılır. Her karonun çözünürlüğü ve on doku seviyesi korunur. Bellek sınırına ulaşan bir karonun ayrı doku yolunda görünür kaldığını doğrula.
- Kare göstergeler Windows’ta satır sırasını koruyarak aktarılır. 737’nin tek sayılı yükseklikle küçülen ekranı önceki yönü korur. Doku aktarımı değişirse bütün küçültme seviyelerini ve iki koltuktan görünümü denetle.
- 737’nin hareketli kontrolleri ve ekran gölgeleri için gruplanmış çizimi, gündüz ve geceyi, kalite değişimini ve sonradan gelen ayrıntılı kokpiti doğrula. Yaklaşmada pist görünür olmalı.
- J ile haritayı aç, aynı ölçeğe dön, yaklaştır, sürükle ve tekrar uçuşa dön. Harita açıkken konum, otopilot hedefi ve arazi uyarıları güncellenmeli. Birkaç saniye sonra ilk kamera karelerini de incele.
