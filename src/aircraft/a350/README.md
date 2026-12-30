# İrtifa • Airbus A350-900

Ana oyun modülü yüklenmeden önce `globalThis.irtifaStageGame === true` ise uçak seçiminde Airbus A350-900 kartı görünür. Oyun ayrıntılı gövdeyi ve kendi uçuş motorunu kullanır. Sekiz kokpit ekranı oyunun gösterge sistemiyle güncellenir. Pist bilgisi etkin haritadan gelir. Ayrı geliştirme önizlemesi ise TEST 36 pistinde çalışır. TC-IRF oyun içi bir işarettir.

`node tests/a350-stage.test.mjs` ile kartın etkinleşmesini, kokpit ekranlarını, rotayı, kalkışı ve otomatik inişi sınayın. Deneme SF, İstanbul ve Türkiye haritalarının başlangıçlarını ve pist verilerini kullanır. Arazi pist yüksekliğinde düz kabul edilir. Hazır WASM dosyası varsa aynı denemeyi `GK_FDM=wasm node tests/a350-stage.test.mjs` ile çalıştırabilirsiniz.

## Yerel deneme

Proje kökünde çalıştırın. Üç GLB dosyası yalnızca `assets/aircraft/a350/` altında üretilir. Üretici ortak Blender dışa aktarıcısını kullanır. Doku indirme ya da Cycles işlemi yoktur.

```sh
blender -b -t 2 --factory-startup --python-exit-code 1 -P blender/aircraft/a350/build.py
node tools/assets/a350/check.mjs
node tests/a350-flight.test.mjs
node tests/a350-rig.test.mjs
node tests/a350-deck.test.mjs
node tests/a350-displays.test.mjs
node tools/serve.mjs 5832 --loopback
```

[Park konumu](http://127.0.0.1:5832/src/aircraft/a350/preview.html?mute=1&telemetry=0) · [Kokpitte otomatik iniş](http://127.0.0.1:5832/src/aircraft/a350/preview.html?final=1&view=cockpit&mute=1&telemetry=0) · [Uzak model](http://127.0.0.1:5832/src/aircraft/a350/preview.html?lod=1&mute=1&telemetry=0)

- **Kalkış** için C ile takip kamerasına geçin. 0 ile tam gaz verin. Ekrandaki VR hızında S ile burnu kaldırın, yaklaşık 10° konumunda bırakın. Pozitif tırmanışta G ile takımı, hızlanırken V ile flapları toplayın.
- **Kumandalar** için W/S, A/D ve Q/E tuşlarını kullanın. X/Z gazı değiştirir. F/V flapları indirir ve toplar. K hava frenini, B tekerlek frenlerini çalıştırır. N yerde rölantide ters itkiyi seçer. O otomatik pilotu, L ışıkları değiştirir.
- **Görünüm** için C kameralar arasında geçer. T kokpit ve takip arasında geçer. Kokpitte C sırasıyla göstergeleri, orta konsolu ve tavan panelini gösterir. Pilotun dikey görüş açısı 100° ile başlar. Fareyle sürükleyerek bakın, tekerlekle 22° değerine kadar yakınlaşın. U dururken kapıları açar. P duraklatır, R başlangıca döner, H bilgi satırlarını gizler.
- **Otomatik iniş** düğmesi, TEST 36 eşiğinden 4 km önce 3° yaklaşmada başlatır. Otomatik pilot süzülüşü izler, palyeyi ve pistte yavaşlamayı yönetir. Havada başlat seçeneği temiz konfigürasyonda serbest uçuş içindir.

Sunucu açıkken ayrı terminalde `node tools/assets/a350/smoke.mjs` sistem Chrome'u ile kısa bir kontrol çalıştırır. Sunucuyu Ctrl+C ile kapatın. WASM çıktısı paylaşılan bir bağlantıdan geliyorsa ilk satırı atlayın. Yerel bir derleme için Rust hedefinin kurulu olması gerekir. Tarayıcıda `&fdm=wasm` ile deneyin.

```sh
cargo build --offline --locked -j 2 --manifest-path rust/Cargo.toml --profile wasm --target wasm32-unknown-unknown -p gokyuzu-wasm --features host-math --target-dir .cache/a350-wasm
GK_FDM_WASM=.cache/a350-wasm/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm node tests/a350-flight.test.mjs
GK_FDM_WASM=.cache/a350-wasm/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm node tests/a350-displays.test.mjs
node tools/assets/a350/smoke.mjs --wasm
```

## Kokpit

[Pilot koltuğu](http://127.0.0.1:5832/src/aircraft/a350/preview.html?view=cockpit&hud=0&mute=1&telemetry=0) · [Yaklaşma göstergeleri](http://127.0.0.1:5832/src/aircraft/a350/preview.html?final=1&view=instruments&hud=0&mute=1&telemetry=0) · [Orta konsol](http://127.0.0.1:5832/src/aircraft/a350/preview.html?view=pedestal&hud=0&mute=1&telemetry=0) · [Tavan paneli](http://127.0.0.1:5832/src/aircraft/a350/preview.html?view=overhead&hud=0&mute=1&telemetry=0)

[Airbus’ın dokunmatik ekran açıklaması](https://www.airbus.com/sites/g/files/jlcbta136/files/94de923005caadf7827419dddca63e70_EN-Airbus-delivers-first-A350s-with-touchscreens.pdf) altı büyük ekrandan hangilerinin dokunmatik olduğunu ve klavye ile iz topunun yerini tarif ediyor. [João Carlos Medau’nun F-WWYB fotoğrafı](https://commons.wikimedia.org/wiki/File:Airbus_A-350_XWB_F-WWYB_cockpit_view.jpg) ön panelin iki kademeli siperliği, eğimli alt ekran, dar orta dikme, yan kumandalar ve gaz kollarının iki yanındaki klavyeler için görsel referanstır. Fotoğraftaki sol ekran pist krokisini gösteriyor. Buradaki kroki TEST pistine göre çizilir ve uçak simgesi uçuşu izler.

- Beş ekran ön paneldedir. İki pilotun önünde birer geniş ekran vardır. Uçuş göstergesi (PFD) dış tarafta, seyir göstergesi (ND) iç taraftadır. TEST 36 yaklaşmasında mor işaretler pist ekseni ve süzülüş sapmasını gösterir.
- Üst orta ekran (ECAM) motorları, yakıtı, ikazları ve takım durumunu gösterir. Takım toplandığında kanat kumandalarının konumları görünür. Alt orta ekranda (MFD) uçuş planı ve performans değerleri açılır. Yedek gösterge ve otomatik pilot penceresi altı ekranın dışında kalır.
- İki dış bilgi ekranında (OIS) veya alt orta ekranda **F-PLN**, **PERF**, **CHARTS** ve **DATA** sekmelerine tıklayın. Seçim yalnızca dokunduğunuz ekranı değiştirir. Sürükleme bakış yönünü değiştirir. Ekranları daha rahat incelemek için P ile duraklatıp H ile bilgi satırlarını kapatabilirsiniz.

Kokpit GLB dosyası ve A350 gösterge kodu ilk iç görünümde yüklenir. Dış görünümde gösterge güncellemeleri durur. Panel ve kumanda yüzeylerindeki gölgeler ile kenar vurguları üretim sırasında köşe renklerine işlenir. Panel yazıları çizgi geometrisidir. Fotoğraf dokusu kullanılmaz.

## Ölçüler ve hareket

`layout.json` uçuş modeli ile üreticinin ortak kaynağıdır. Metre cinsinden istasyon burun ucundan geriye, yükseklik statik pist düzleminden yukarıya ölçülür. Three.js yerel eksenlerinde sağ +X, yukarı +Y ve kuyruk +Z yönündedir. Ağırlık merkezi istasyonu 33,70 m, yerden yüksekliği 5,54 m kabul edildi. Boyun en arka noktası yatay kuyruktadır.

- [Airbus A350 Aircraft Characteristics, 15 Temmuz 2025, 2-1](https://aircraft.airbus.com/sites/g/files/jlcbta126/files/2025-07/AC_A350_20250715.pdf#page=41) temel alınarak WV020 seçildi. Azami kalkış 283 t, iniş 207 t, yakıtsız kütle 195,7 t ve standart yakıt kapasitesi 108,33 t. Deneme uçuşu 205 t ile başlar.
- [Airbus 2-2, iki görünüş](https://aircraft.airbus.com/sites/g/files/jlcbta126/files/2025-07/AC_A350_20250715.pdf#page=49) için hedefler 66,80 m boy, 64,75 m açıklık, 28,66 m aks mesafesi, 10,60 m ana takım iz genişliği ve 18,79 m motor eksen aralığıdır. [Airbus 2-3](https://aircraft.airbus.com/sites/g/files/jlcbta126/files/2025-07/AC_A350_20250715.pdf#page=56) içindeki MRW ön ağırlık merkezi sütunu, 17,26 m kuyruk yüksekliği, 0,76 m motor kaportası açıklığı ve kapı eşikleri için statik referanstır. Drenaj çıkıntısı 0,60 m seviyesine iner.
- [Airbus 2-7](https://aircraft.airbus.com/sites/g/files/jlcbta126/files/2025-07/AC_A350_20250715.pdf#page=107) kapı düzeni, [2-12](https://aircraft.airbus.com/sites/g/files/jlcbta126/files/2025-07/AC_A350_20250715.pdf#page=189) motor dış ölçüleri için kullanıldı. [EASA A.151](https://www.easa.europa.eu/sites/default/files/dfu/TCDS_EASA__A_151_Airbus350_Iss33.pdf#page=10) içindeki XWB-84 seçeneği için [EASA E.111, bölüm 6](https://www.easa.europa.eu/en/downloads/7635/en#page=8) motor başına 374,5 kN kalkış itkisi verir.

Beş temas sırası burun, sol ön, sol arka, sağ ön, sağ arkadır. Her aks iki lastiği temsil eder. Boji açısı akslardaki sıkışma miktarlarının farkından, amortisör hareketi ortalamasından gelir. `rig.service` altındaki 1L–4L, 1R–4R, FWD, AFT ve BULK kapı eşiği düğümleridir. tow, fuel_L, fuel_R, power, water ve waste bağlantı noktalarıdır. Konumu düğümün `getWorldPosition` yöntemiyle okuyun. `update` için isteğe bağlı `doors` alanı 0–1 arası ortak değer veya kapı isimleriyle bir nesne olabilir. Örneğin `{ doors: { '1L': 1, FWD: 1 } }` iki kapıyı seçer.

## Kapsam

Kapı ve servis istasyonları, boji aks aralığı, kütle dağılımı, aerodinamik katsayılar, motor eğrileri ve hızlar oyun için yaklaşık değerlerdir. Esneme dört mafsallı görsel bir modeldir. Kapıların arkasında sığ iç yüzeyler bulunur. Kokpit ölçüleri ve gösterge sayfaları oyun için yorumlanmıştır. Fiziksel klavyeler, telsizler, döner düğmeler ve tavan anahtarları görseldir. Önizlemenin uçuş planı TEST 36 ile sınırlıdır. Mürettebat, ayrıntılı gece aydınlatması ve tam kabin henüz yoktur. Uzak model park halinde sabittir. Uçuş doğrulamaları düz, rüzgârsız deneme pistini kapsar.
