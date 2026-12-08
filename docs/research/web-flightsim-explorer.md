# Web uçuş simülatörleri araştırması (Gökyüzü için)

Tarih: 8 Aralık 2026. Yalnız okuma ve web araştırması yapıldı; hiçbir şey indirilmedi, kurulmadı, ölçülmedi.

**Doğrulama düzeyleri**

- **[K]** kaynağın kendi sayfası okundu (arama aracı alıntısı üzerinden; sayfanın tamamı değil).
- **[G]** GitHub API'den lisans ve son push tarihi 8 Aralık 2026'da okundu.
- **[İ]** ikincil kaynak (blog, forum, üçüncü taraf sayfa).
- **[?]** doğrulanmadı; kullanmadan önce bakılmalı.

Efor tahminleri kaba tahmindir (tek ajan veya geliştirici, iş günü). Lisans notları hukuki görüş değildir.

**Gökyüzü varsayımları:** three.js 0.187 (WebGL 2 varsayılan, WebGPU/TSL isteğe bağlı), JS uçuş modeli ve bit-exact Rust/WASM eşi, sim worker, KTX2, harita başına yerel UTM düzlemi (`src/geo.js`), kod Apache-2.0, varlık paketi CC BY-NC 4.0, statik barındırma (S3 + CloudFront) ve küçük Lambda, ücretli/anahtarlı kaynak yok.

---

## Yönetici özeti: en değerli 10 öneri

Sıralama: önce üç eleme (lisans temiz mi; statik ve ücretsiz mi; WebGL ve mobilde çalışıyor ya da düzgün geri düşüyor mu), sonra kaç yol haritası maddesinin önünü açtığı, ölçülebilir etkisi ve gecikirse pahalılaşıp pahalılaşmayacağı.

| # | Öneri | Önünü açtığı | Efor |
|---|---|---|---|
| 1 | Lisans ve köken defteri | yeni şehir, hazır model, yayın | 1–2 gün |
| 2 | Büyük dünya koordinat kararı (şimdi tasarla, önce "ayrı harita + transfer"i ölç) | İzmir/Ankara, şehirler arası, çok oyunculu | tasarım 3–5 gün, tam uygulama 4–6 hafta |
| 3 | iPhone GPU bellek bütçesi ve WebGPU dayanıklılık testi | WebGPU'yu varsayılan yapma | 2–4 gün |
| 4 | Şehir hattını parametrik yap, İzmir ile dene | İzmir, Ankara | 1–2 hafta (G2 karolar hariç) |
| 5 | Veri tabanlı uçak tanımı ve doğrulama düzeneği | yeni uçaklar | 1–2 hafta + uçak başına 3–10 gün |
| 6 | Kendi bölgesel arazi karoları (statik, range istekli arşiv) | şehirler arası uçuş | 2–3 hafta |
| 7 | ATC: önce kural tabanlı fraseoloji motoru, ses sonra | kule ile konuşma | motor 1–2 hafta, ses 1 hafta |
| 8 | Çok oyunculuya hayaletle (replay) başla; sunucu kararını ayrı ver | kol uçuşu, it dalaşı | hayalet 3–5 gün |
| 9 | Rüzgâr fiziği, ardından METAR vekili | gerçekçilik, ATC | vekil 2–3 gün; rüzgâr (JS + Rust) ayrı, 1–2 hafta |
| 10 | Araştırma: GPU güdümlü çizim (yalnız WebGPU, A/B kapılı) | ileride düşük CPU/GPU | 1–2 hafta deneme |

### Ayrıntılar (hipotez, metrik, vazgeçme ölçütü, WebGL durumu)

1. **Lisans defteri.** Her dış veri/varlık için: kaynak URL, lisans, sürüm/tarih, atıf metni, hangi pakete girdiği (NC, ODbL, GPL). Metrik: yayındaki dosyaların %100'ü deftere bağlı. Vazgeçme: yok. Gerekçe: CC BY-SA içerikten uyarlama (ör. dokuya basma) NC pakette yayımlanamaz, ND içerik değiştirilemez; değiştirilmemiş ayrı dosya kendi lisansıyla ayrı bölümde durabilir (`assets-gpl/` emsali). WebGL: ilgisiz.
2. **Koordinatlar.** Mevcut yerel düzlem şehir içinde yeterli. ~330 km'de (İstanbul–İzmir) float32 adımı ~3 cm; WebGLRenderer model-view'u CPU'da double ile hesapladığı için asıl riskler karolara pişmiş UTM köşe koordinatları, gölge/derinlik, worker'daki Float32 zemin belleği (`docs/arch/sim-split.md`) ve UTM dilim sınırı. Aday tasarım: mutlak konum float64, kamera/karo göreli çizim, eşikte rebasing (render, sim worker ve Rust tarafında). İzdüşüm değişirse (UTM → yerel teğet düzlem) pist başları ve ızgara yakınsaması değişir, karolar yeniden pişer, testler etkilenir. Metrik: uzakta titreme yok; mevcut altın testler bit-bit aynı. Vazgeçme: bu sağlanamıyorsa şehirleri ayrı harita + "yükleme ekranlı transfer" olarak bırak; önce bu seçeneği ölç.
3. **iPhone belleği.** Hipotez (kullanıcı bildirimlerine dayanır, bizde ölçülmedi): WebGPU yolu iPhone'da cihaz kaybı yaşayabilir. Metrik: gerçek iPhone'da cihaz kaybı sıfır ve GPU süreci eğimi ≤ 0,5 MB/dk (ya da en az 75 dk uçuş; 20–30 dk, 4–5 MB/dk'lık bir sızıntıyı kaçırabilir), ayrıca adaptif çözünürlük ölçeğini tekrar tekrar değiştiren döngü testi. Vazgeçme: sağlanamazsa iPhone'da WebGL varsayılan kalır. Cihaz kaybında aynı canvas WebGL'e geçemez; sayfayı WebGL ile yeniden yükleme yolu gerekir.
4. **İzmir pilotu.** Hipotez: İstanbul hattı `region.json` ile genellenebilir. Metrik: yeni şehir, koda dokunmadan yapılandırma + birkaç simge yapı ile üretiliyor; indirme boyutu ve kare süresi İstanbul bütçesinin altında. Vazgeçme: şehir başına kod değişikliği gerekiyorsa önce hat yeniden düzenlenir. WebGL: etkilenmez.
5. **Uçak ekleme.** Hipotez: yeni uçak = veri dosyası + doğrulama tablosu. Metrik: seyir yakıt akışı, stall hızı, tırmanış oranı yayımlanmış değerlerin belirlenen toleransında. Vazgeçme: veri bulunamayan uçak (özellikle askeri) "yaklaşık" etiketiyle yayımlanır ya da alınmaz. WebGL: ilgisiz.
6. **Arazi akışı.** Hipotez: Cesium'a geçmeden, GLO-30 + Sentinel-2'den kendi pişirilen LOD karoları şehirler arasını taşır. Metrik: uçuş sırasında indirme MB/dk (ve buradan CloudFront çıkış maliyeti), GPU belleği ≤ mevcut hedef, 50 ms+ kare yok. Akışlı karoların worker'daki zemin sorgusunu nasıl besleyeceği tasarımın parçası olmalı. Vazgeçme: mobilde bellek hedefi tutmuyorsa yalnız yüksek irtifa, tek düşük çözünürlüklü katman. WebGL: çalışması beklenir.
7. **ATC.** Hipotez: dar fraseoloji dili için kural/gramer motoru LLM'siz yeter. Metrik: senaryo testlerinde doğru niyet ≥ %95, yanıt < 1 sn. Vazgeçme: ses tanıma doğruluğu düşükse yalnız düğme/metin. Mikrofon için `Permissions-Policy` başlığı ve gizlilik metni kontrol edilmeli. WebGL: ilgisiz.
8. **Hayalet.** Varsayılan: 10–20 Hz durum örneği kaydı (motor ve sürümden bağımsız). Girdi tekrarı yalnız WASM çekirdekte, derleme ve uçak verisi özetiyle kilitli: JS'teki `Math.sin` benzerleri motorlar arasında aynı olmak zorunda değil. Metrik: aynı derlemede girdi tekrarı sapması sıfır; durum kaydı gözle akıcı. WebGL: ilgisiz.
9. **Rüzgâr + METAR.** JS uçuş modelinde rüzgâr yok; vekil tek başına görünür değer üretmez, önce rüzgâr fiziği (JS + Rust, bit-exact) gerekir. aviationweather.gov CORS'a izin vermiyor [K] ve güvenlik politikamız `connect-src 'self'` (`infra/security/headers_policy.py`): vekil aynı origin'de, yeni bir Lambda olmalı (küçük de olsa AWS maliyeti), 5–10 dk önbellekli. Vazgeçme: kaynak engellerse hazır senaryolar.
10. **GPU güdümlü çizim (araştırma).** `MeshletDrawingPipeline` + `BundleGroup` yalnız WebGPU'da; WebGL varsayılan ve son eşli A/B'de WebGPU downtown pozunda kare başına +0,49 ms ana iş parçacığı CPU'su verdi (`docs/perf/webgpu-port.md`). Vazgeçme ölçütü: `tools/perf/ab.mjs` ile **WebGL tabanını** geçemiyorsa kapalı kalır. WebGL için batching/birleştirme ayrıca sürmeli (not: three'nin WebGPU arka ucu `BatchedMesh` alt çizimlerini tek tek gönderiyor, WebGL multiDraw kullanıyor; altyapı oturumunun gözlemi).

### Yapılmaması gerekenler

| Seçenek | Neden |
|---|---|
| Google Photorealistic 3D Tiles | Anahtar ve faturalama; önbellek, çıkarma, izleme ve ondan model türetme yasak [K] |
| Cesium ion | Terms gereği veri abonelik sonrası gösterilemez, çevrimdışı saklanamaz, logo zorunlu [K]; Community planı ticari olmayan kullanım için |
| CesiumJS'e motor değişimi / hibrit | İki renderer, ECEF ve WebGL bağımlılığı; mevcut TSL/perf yatırımıyla uyumsuz |
| FDM'i JSBSim-WASM ile değiştirmek | Bit-exact çekirdek ve testler boşa gider; LGPL yükümlülüğü |
| BADA | Lisansı kısıtlı, yeniden dağıtılamaz [K] |
| İBB harita ürünleri (ortofoto, LoD2, DSM) | Ücretli; ticari kullanım ayrıca telif [K] |
| Isometric Istanbul karoları | Lisans yok |
| Tarayıcıda büyük LLM / bulut LLM ile ATC | Mobil bellek, ya da maliyet ve anahtar |
| It dalaşında saf lockstep | Gecikme en yavaş oyuncuya bağlanır; tahmin + interpolasyon daha uygun |

---

## 1. Web uçuş simülatörleri

| Proje | Ne yapmış / nasıl | Lisans | Bize ders |
|---|---|---|---|
| [GeoFS](https://www.geo-fs.com/) | CesiumJS küre, uydu görüntüsü (HD abonelik), çok oyunculu, METAR, ADS-B trafik, radyo navigasyonu [K]. Atmosfer ve hacimsel bulut ray-march post-process; arazi sınıflandırmasından instanced ağaç [K, 2021](https://cesium.com/blog/2021/12/06/geofs-is-a-flight-simulator-that-showcases-global-satellite) | kapalı | Global kapsam görüntü sağlayıcıya para demek; sınıflandırma→bitki yöntemi bizde de uygulanabilir (`landclass.png`) |
| [Cayley](https://github.com/lauramionel/cayley-flight-simulator) | Derlemesiz three.js; 40 dilimli taşıyıcı hat aerodinamiği, 240 Hz; web-mercator quadtree arazi, OSM vector tile bina/su, pist boyaları shader'da; el kitabına karşı headless doğrulama ve `validation.html` [K] | MIT [G], 11 Kas 2026 | **En değerli okuma.** Yayımlanan doğrulama tablosu ve shader pist işareti fikirleri doğrudan uyarlanabilir (yıldızı az, yeni proje) |
| [ReedFS](https://github.com/Reedtrullz/ReedFS) | 737-800, TypeScript 6-DOF, CesiumJS + three, METAR, ayrıntılı yer teması testleri [K] | MIT [G] | Yer teması/iniş test senaryoları fikir kaynağı |
| [vinny-palumbo/FlightSim](https://github.com/vinny-palumbo/FlightSim) | Arcade + gerçek JSBSim 1.2.4 WASM seçeneği, Google 3D Tiles; JSBSim tembel yüklenir [K] | uygulama MIT, bileşenler ayrı [K] | LGPL bileşeni ayrı yükleme örneği |
| [dimartarmizi/web-flight-simulator](https://github.com/dimartarmizi/web-flight-simulator) | CesiumJS arazi + three uçak/efekt [K] | çift lisans, ticari ayrı [K] | Kod alma |
| [Neon-Flight](https://github.com/gabriel-berzescu/Neon-Flight) | JSBSim 1.3.3 WASM, 120 Hz; CPU yükseklik fonksiyonu = GPU clipmap, çarpışma ve görüntü santimetrede uyumlu [K] | MIT + LGPL | "Fizik ve çizim aynı yükseklik kaynağı" ilkesi |
| [Streets GL](https://github.com/StrandedKitty/streets-gl) | OSM'den anlık 3B şehir, render graph, TAA/SSAO, atmosfer; masaüstü GPU ister [K] | MIT; son push Ağu 2025 [G] | Çatı/bina üretim kuralları ve atmosfer okunabilir |

**JSBSim / FlightGear.** [JSBSim](https://github.com/JSBSim-Team/jsbsim) LGPL-2.1, etkin [G]. WASM: [0x62/jsbsim-wasm](https://github.com/0x62/jsbsim-wasm) (MIT sarmalayıcı, LGPL çekirdek, beta, küçük proje) [K][G]; upstream'e WASM paketi PR'ı da açılmış (birleşip birleşmediği [?]). FlightGear uçak verileri ve modelleri çoğunlukla GPL; uçak başına bakılmalı.
**Öneri:** JSBSim'i ürüne koyma; geliştirme sırasında çevrimdışı **karşılaştırma referansı** olarak kullan (indirme/kurulum onayı gerekir). Efor 2–4 gün. GPL veri dosyalarındaki katsayıları kopyalamak türev sayılabilir; kopyalama.

---

## 2. WebGPU, render, arazi, atmosfer

**three.js r185–r187** [K: [releases](https://github.com/mrdoob/three.js/releases), [migration](https://github.com/mrdoob/three.js/wiki/Migration-Guide)]
- r187: `renderer.drawingPipeline`, `MeshletDrawingPipeline`, `VisibilityBufferDrawingPipeline` (deneysel, arayüzü değişebilir), `compileAsync` içinde paralel pipeline derleme, PMREM değişikliği.
- Meshlet hattı: 64 üçgenlik kümeler, GPU'da frustum/koni/iki aşamalı Hi-Z, indirect draw, `InstancedMesh`/`LOD`/`BundleGroup` desteği; **WebGL'de standart hatta düşer** [K: [PR 35191](https://github.com/mrdoob/three.js/pull/35191)]. PR'daki 2,2×/3,5× şehir rakamı RTX 4070 örneğidir; bizim sahne (zaten LOD'lu, parça boyama ağırlıklı) için daha az beklenmeli.
- [Dokümana göre](https://threejs.org/docs/pages/MeshletDrawingPipeline.html) CPU yine sahneyi dolaşır; asıl kazanç statik `BundleGroup` ile. Yalnız opak/alpha-test ön yüz malzemeler; geometriyi/kapsamayı değiştiren node'lar ve özel gölge geçişleri standart hatta kalabilir (belge metni ile PR özeti burada tam örtüşmüyor, denemede bakın).
- r186: `TiledLighting` kalktı → `ClusteredLighting` (gece görevleri); WebGPU'da `PCFSoftShadowMap` kalktı.

**Büyük koordinat:** WebGPURenderer'da uzak nesnelerde titreme bilinen konu ([#30955](https://github.com/mrdoob/three.js/issues/30955)); `renderer.highPrecision` ([PR 33246](https://github.com/mrdoob/three.js/pull/33246)) CPU maliyetli ve instance/skinned için sınırlı. Kalıcı çözüm RTC + origin rebasing ([Re:Earth yazısı](https://reearth.engineering/posts/high-precision-rendering-en/)).

**3D Tiles / quantized-mesh:** [3DTilesRendererJS](https://github.com/NASA-AMMOS/3DTilesRendererJS) 0.5.4 (3 Kas 2026), Apache-2.0, three ≥ 0.167; quantized-mesh, terrarium/terrain-RGB, reversed depth [K][G]. Açık tilesetlerle denemeye değer; ama ECEF/küre varsayımı yerel düzlemimizle sürtüşür ve WebGPU/TSL malzeme uyumu [?]. **Öneri:** önce kendi basit quadtree/clipmap karolarımız; 3DTilesRendererJS yalnız tileset kaynağımız olursa.

**Atmosfer/bulut:** [takram three-geospatial](https://github.com/takram-design-engineering/three-geospatial) MIT, son push May 2026 [G]. `@takram/three-atmosphere/webgpu` var (reversed depth, ay ışığı ön desteği) [K]; r187 ile uyum [?]: üçüncü taraf port, npm sürümlerinin r185'te içe aktarılamadığını yazıyor [İ], **denemeden bağımlılık ekleme**. Bulutlar resmi pakette GLSL; [three-clouds-webgpu](https://github.com/johnfewell/three-clouds-webgpu) resmi olmayan alpha (0 yıldız) [K][G]. Yazarın kendi uyarısı: "Low" yetmiyorsa skybox [K]. **Öneri:** mobilde mevcut ucuz bulutlar kalsın; masaüstü WebGPU için atmosfer denemesi 3–5 gün. WebGL: ayrı GLSL yolu.

**Su:** [Noniv/web-ocean](https://github.com/Noniv/web-ocean) ve three `webgpu_ocean` referans [? lisans]. FFT okyanus mobil hedefle çelişir; Boğaz için normal-map + kıyı SDF köpüğü yeterli.

**Gölge / gece:** uzak şehir için CSM kademesini küçült, uzakta pişmiş/analitik gölge; gece için emissive pencere atlası + ClusteredLighting yalnız yakın ışıklar, pist ışıkları instanced billboard. Şehir ışığı yerleşimi için VIIRS gece görüntüsü ya da OSM yol sınıfı kullanılabilir [? VIIRS ürün koşulları].

**Mobil bellek (önemli bulgu)**
- [WebKit bug 331130](https://bugs.webkit.org/show_bug.cgi?id=331130) (11 Kas 2026): sabit sahnede GPU süreci dakikada 4–5 MB büyüyor, iOS süreci öldürüyor; aynı canvas WebGL'e düşemiyor [K, kullanıcı bildirimi; durum [?]].
- [Bug 312563](https://bugs.webkit.org/show_bug.cgi?id=312563): WebGPU'da çözünürlük ölçeği defalarca değişince bellek sızıntısı; WebGL'de yok [K, kullanıcı bildirimi]. **Bizde adaptif çözünürlük var; mutlaka test edin.**
- Bir geliştirici ölçümü: WebKit GPU süreci ~300 MB'de öldürülüyor, her shader modülü ~1,1 MB [İ: [yazı](https://andersonmancini.dev/blog/endurance-racing-iphone-gpu-memory)]. Başka bir ölçüm WebContent için 2048 MB sınır bildiriyor [İ: [issue](https://github.com/musetric/musetric/issues/1088)]. Bunlar farklı süreçlerin sınırları (GPU süreci ve WebContent); ikisi de kendi cihazımızda doğrulanmalı.

**SharedArrayBuffer:** `infra/security/headers_policy.py` COOP gönderiyor, COEP görmedim; plan `docs/arch/sim-split.md` içinde. COEP açılınca CORP/CORS vermeyen her dış kaynak engellenir (şu an `connect-src 'self'` ile zaten aynı origin).

---

## 3. Fizik, uçak verisi, modeller

| Kaynak | İçerik | Lisans | Kullanım |
|---|---|---|---|
| [OpenAP](https://github.com/junzis/openap) | Sürükleme poları, itki/yakıt, kinematik; A320 ailesi ve neo, 737 ailesi ve MAX; yalnız turbofan yolcu/iş jeti [K] | LGPL-3.0 [G]; el kitabı/makale veri için GPL diyor [K] — **tutarsız** | Doğrulama referansı (hedef aralık); veri dosyalarını pakete kopyalamadan önce lisansı netleştir |
| NASA [TM-85890](https://ntrs.nasa.gov/citations/19840015585) | UH-60 matematik modeli ve tam parametre seti | ABD kamu eseri, "public use permitted" [K] | UH-60 doğrulama/iyileştirme: kuyruk rotoru eğimi, stabilator |
| NASA [CR-166309](https://ntrs.nasa.gov/api/citations/19840020737/downloads/19840020737.pdf), [Ballin 1987](https://ntrs.nasa.gov/api/citations/19870008283/downloads/19870008283.pdf) | Sikorsky GenHel blade element modeli | NTRS; dağıtım koşulu belgeye göre [?] | Rotor modeli derinleştirme |
| JSBSim rotor ([HOWTO](https://sourceforge.net/p/jsbsim/mailman/message/25419176/)) | Basit rotor (blade stall, vortex yok) | LGPL | Bizim modelde VRS zaten var; geçiş gerekmez |
| Üretici "airport planning" belgeleri | Boyut, ağırlık, pist performansı | telifli | Ölçü referansı (mevcut uygulama) |

F-16/F-22 gibi askeri tipler OpenAP kapsamında yok; açık literatür (NASA raporları) gerekir.

**Yeni uçak süreci**
1. Veri kaynaklarını ve lisanslarını deftere yaz.
2. Hedef tablosu: kütle, V hızları, seyir yakıtı, tırmanış, tavan, kalkış/iniş mesafesi.
3. Veri dosyası (JS ve Rust aynı dosyayı okur; bit-exact test yeni uçağı da kapsar).
4. Headless doğrulama testleri; sapmalar belgelenir.
5. Blender prosedürel dış model + kokpit; aviyonik mevcut `src/avionics` ailesinden türet.
6. Ses, kontrol yasası, görev, mobil LOD ve bütçe kontrolü.

**Hazır 3B uçak modelleri**
- Mevcut Blender prosedürel hattı lisans açısından en temiz yol; koru.
- CC BY Sketchfab modelleri: model başına lisans ve **köken** kontrolü; oyunlardan sökülmüş "CC BY" askeri modeller riski var (kesin oran bilinmiyor). Kaynağı belirsiz olanı alma.
- FlightGear modelleri GPL: pakette ancak ayrı GPL bölümünde ve kaynaklarıyla ([örnek uygulama](https://airplaneinweb.com/licenses/index.html)). Kaçın.
- [vinish.dev](https://vinish.dev/free-3d-models/aircraft) (jenerik, CC BY 4.0) ve [zuujis](https://github.com/zuujis-cc0/free-game-assets-aircraft) (CC0) [K]: yalnız yer trafiği/uzak AI uçağı için aday; kalite görülmedi, köken [?].
- Gerçek marka/havayolu boyaları: lisans modelden bağımsız marka hakkı; asset pack'in "markasız" kuralı sürsün.

**Aviyonik:** mevcut canvas ekranları tut; kokpit canvas yükleme maliyeti zaten bilinen darboğaz (değişen bölgeyi güncelle, düşük tazeleme, mümkünse OffscreenCanvas).

---

## 4. Şehir ve havalimanı

### Araçlar

| Araç | Lisans | Not |
|---|---|---|
| [OSM2World](https://osm2world.org/) | MIT [G] (OSM wiki hâlâ LGPL yazıyor) | glTF/3D Tiles dışa aktarır, LOD; Simple 3D Buildings. Çevrimdışı pişirmede simge/karmaşık binalar için denenebilir; sürüm bazında lisansı kontrol et |
| [blosm](https://github.com/vvoovv/blosm) | wiki'ye göre GPL; GitHub lisans algılamıyor [G] | Blender içinde referans. Google 3D Tiles içe aktarma özelliğini **kullanma** |
| [Simple 3D Buildings](https://wiki.openstreetmap.org/wiki/Simple_3D_Buildings) | şema | `building:part`, `roof:shape` işlenirse camiler ve kuleler OSM'den daha doğru çıkar |

### Bina yükseklikleri

| Veri | Türkiye | Lisans | Karar |
|---|---|---|---|
| OSM + Overture (mevcut) | evet | ODbL | devam |
| [Microsoft Global ML Footprints](https://github.com/microsoft/GlobalMLBuildingFootprints) | evet; kısmi yükseklik tahmini | CDLA-Permissive 2.0 [K] | yükseklik boşlukları için aday (Overture'da zaten kısmen var) |
| [GlobalBuildingAtlas](https://github.com/zhu-xlab/GlobalBuildingAtlas) | hedef kapsam | LoD1/yükseklik **CC BY-NC**, poligonlar ODbL [K] | ODbL karolarla birleştirme lisans çatışması riski; **kullanma** (en fazla gözle kalite kontrolü) |
| [Open Buildings 2.5D](https://sites.research.google/gr/open-buildings/temporal/) | **listede Türkiye yok** görünüyor | CC BY/ODbL | geçersiz |

### Türkiye açık verileri

- **İBB Açık Veri** ([koşullar](https://opendata.b40cities.org/tr/terms_of_use)): kendi lisansı; üçüncü taraf özet CC BY 4.0 uyumlu diyor [İ]; veri setine özel ek koşul olabilir. **Harita Müdürlüğü ürünleri** (LoD2, ortofoto, DSM) açık veri değil: [2026 tarifesi](https://uploads.ibb.istanbul/uploads/Harita_Sube_Mueduerluegue_72aa5ab47f.pdf) ücretli, ticari kullanımda telif.
- **İzmir** ([lisans](https://acikveri.bizizmir.com/tr/license)): aksi belirtilmedikçe CC BY 4.0 [K]. Şehir haritası GeoJSON, ilçe bina kat sayıları, havaalanı konumu var; 3B model/ortofoto açık sette görmedim. 3B Kent Rehberi görüntüleri açık veri sayılmamalı.
- **Ankara:** [3B Kent Rehberi](https://cbsbaskent.ankara.bel.tr/projeler/ankara-kent-rehberi) görüntüleme hizmeti; açık indirilebilir lisanslı 3B veri bulamadım.
- **Ulusal (HGM, TUCBS):** telif ve kullanım kısıtlı; [TUCBS usulleri](https://tucbs.gov.tr/cografi-veri-erisim-paylasim-ve-kullanimina-iliskin-usul-ve-esaslar-2/) dağıtım/alt lisansı yasaklıyor [K]. [7221 sayılı Kanun](https://www.mevzuat.gov.tr/MevzuatMetin/1.5.7221.htm) bazı coğrafi veri faaliyetlerini izne bağlıyor; bize uygulanıp uygulanmadığı [?], gerekirse hukukçuya.
- **Sonuç:** İzmir/Ankara için temel aynı kalsın: Copernicus DEM, Sentinel-2, OSM/Overture.

**AI zemin karoları (G2):** girdi yalnız lisansı temiz kaynaklardan (OSM taslağı, Sentinel) gelsin; Google/Bing/İBB görüntüsüyle koşullandırma yok. Üretim hizmetinin çıktı koşulları deftere yazılsın [? güncel koşullar bu araştırmada okunmadı]. `ASSETS-LICENSE.md` §3 zemin arazi sınıfı katmanlarını ODbL Türev Veritabanı, render edilen dünyayı Produced Work sayıyor; boyanmış G2 karolarının hangi sınıfa girdiği aynı mantıkla deftere yazılsın.

### Havalimanları

| Kaynak | Lisans | Kullanım |
|---|---|---|
| [OurAirports](https://ourairports.com/data/) | kamu malı [K] | pist, frekans, navaid; devam |
| DHMİ AIP | © DHMİ | mevcutta eşik koordinatı aktarılmış; açık lisans değil, kapsamı büyütmeden önce risk değerlendir |
| [X-Plane Gateway](https://gateway.x-plane.com/api) | veri GPL; API "başka simülatörlere hizmet eden ürünler" için izne tabi [K] | **API'yi kullanma.** GPL veriyi varlık paketine karıştırma; en fazla gözle referans |
| OSM `aeroway=*` | ODbL | taksi yolu, apron, kapı; ana kaynak |

**Standartlar:** [ICAO Annex 14](https://store.icao.int/en/annex-14-aerodromes) ücretli ve telifli (üçüncü taraf PDF kopyalarını kullanma). Ücretsiz resmi alternatifler: [EASA CS-ADR-DSN](https://www.easa.europa.eu/en/downloads/125398/en) (işaret ve ışık bölümleri) ve [FAA AC 150/5340-1M](https://www.faa.gov/regulations_policies/advisory_circulars/index.cfm/go/document.current/documentNumber/150_5340-1). Ölçüleri uygula, metni kopyalama. Efor: pist işaret/ışık kural denetimi 3–5 gün (harita oturumunun işi).

---

## 5. Şehirler arası uçuş

- **Koordinat:** bkz. öneri 2. Tek UTM düzlemi İstanbul (35T) – Ankara (36T) arasında dilim sınırı geçer; rota ölçeğinde yerel teğet düzlem (ENU) + rebasing ya da özel TM merkez meridyeni seçin. Eğrilik: 100 km'de ufuk düşümü ~780 m; en azından vertex shader'da eğrilik düzeltmesi (Cayley örneği) ve arazi sorgusunda aynı düzeltme.
- **Arazi:** Copernicus [GLO-30/90](https://registry.opendata.aws/copernicus-dem/) (mevcut). Hazır alternatif [Mapterhorn](https://mapterhorn.com/data-access/) terrarium PMTiles (kod BSD-3 [G]; veri atfı kaynak başına, üçüncü taraf CC BY 4.0 diyor [İ]). **Öneri:** alan kesitini çevrimdışı al, kendi karolarımıza pişir; canlı dış uca bağlanma.
- **Barındırma:** [PMTiles](https://github.com/protomaps/PMTiles) benzeri tek dosya + HTTP range S3/CloudFront'ta çalışır (CloudFront/Cloudflare önbellek davranışını test et); tarayıcıda Service Worker/OPFS önbelleği.
- **Görüntü:** Sentinel-2 mevcut hattı. [EOX cloudless](https://s2maps.eu) 2016 katmanı CC BY 4.0 [İ]; sonraki yılların koşulu farklı [?].
- **Navigasyon:** OurAirports navaid CSV (kamu malı). [openAIP](https://www.openaip.net/docs) CC BY-NC 4.0 [İ]: yalnız NC pakette, atıfla; API anahtar ister, anonim günlük dışa aktarımlar var [K]. Türkiye için açık lisanslı airway/SID/STAR kaynağı bulamadım; oyuna özel basitleştirilmiş rotalar yazın ("navigasyon için değil"). OpenAP'nin nav verisi X-Plane kökenli (GPL), alma.
- **Hava:** [aviationweather.gov](https://aviationweather.gov/data/api/) dünya METAR/TAF, anahtarsız, 100 istek/dk, **CORS yok** [K] → aynı origin'de Lambda vekili. [Open-Meteo](https://open-meteo.com/en/terms) CORS açık [İ], veri CC BY 4.0, ücretsiz API **yalnız ticari olmayan** ve 10 bin istek/gün [K]. `connect-src 'self'` nedeniyle tarayıcıdan doğrudan çağrılamaz.

---

## 6. Kule ile konuşma (ATC)

**Örnekler**

| Proje | Mimari | Lisans |
|---|---|---|
| [OpenSkyATC](https://github.com/Srinath-exe/OpenSkyATC) (tarayıcı) | ASR → temizleme kuralları → komut ayrıştırıcı; yalnız kural başarısızsa 2M'lik küçük model → güvenlik kapısı → TTS; LLM yok. ASR 136 MB [K, yazarın ölçümleri] | kod MIT; ASR modeli **CC BY-NC-SA**; uçak modelleri GPL [K] |
| [OpenATC AI](https://github.com/billpayne4x4/OpenATC-AI) (X-Plane) | Rust kontrolör + fraz kitabı; yerel Qwen 7B + Whisper + Kokoro, ~6 GB VRAM [K] | MIT |
| RogerATC / LocalTC | AI yalnız anlamaya çalışır, kontrolör sözü yazılmış fraseolojiden [İ: [karşılaştırma](https://cockpitindex.com/guides/sayintentions-vs-beyondatc-ai-atc-for-flight-simulators)] | değişik (LocalTC AGPL) |

**Konuşma tanıma**
- Web Speech API: Baseline değil; Chrome varsayılan olarak sesi sunucuya yollar [K: [MDN](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition)]. `processLocally` deneysel; Chrome cihaz içi listede `tr-TR` var [K: [explainer](https://github.com/WebAudio/web-speech-api/blob/main/explainers/on-device-speech-recognition.md)]. Safari Siri açıkken [İ], Firefox'a güvenme.
- Tarayıcıda Whisper ([transformers.js](https://github.com/huggingface/transformers.js), Apache-2.0): tiny ~95–120 MB, base ~140–200 MB (nicemlemeye göre değişir) [İ]; mobilde oyunla birlikte bellek riski yüksek. Yalnız masaüstü, isteğe bağlı indirme.
- Telsiz fraseolojisinde genel modellerin doğruluğu ve Türkçe aksanlı İngilizce [?]; ölçmeden vaat etme.

**Fraseoloji**
- [DHMİ Havacılık Freyzyolojisi El Kitabı](https://dhmi.gov.tr/Lists/SsdHavaTrafikSbMd_KurumsalBilveDoc/Attachments/30/46.PDF): İngilizce frazlar + Türkçe anlamları; baskı tarihi [?]. Belge, Türkçe frazyoloji **oluşturmayı amaçlamadığını** söylüyor [K].
- [CAP 413 Ed. 24](https://www.caa.co.uk/data-and-publications/publications/documents/content/cap-413/) (UK, © CAA, yeniden yayın izne bağlı), ICAO Doc 9432 (ücretli).
- **Öneri:** standart kalıpları (müsaade, taksi, kalkış, iniş, frekans devri) kendi veri dosyamıza kendi cümlelerimizle yazın; telsiz dili İngilizce, altyazı/yardım Türkçe. Metin kopyalamayın.

**Gecikme ve maliyet**
- Düğme/metin + kural motoru: gecikme ~0, maliyet 0.
- Ses çıkışı: önceden üretilmiş kelime/öbek klipleri + telsiz filtresi (mevcut ElevenLabs hattının koşulları ve yeni üretim maliyeti onay ister). `speechSynthesis` ücretsiz ama sesi tarayıcıya göre değişir ve WebAudio filtresinden geçirilemez.
- Bulut LLM/STT: istek başına ücret, anahtar ve sunucu gerekir; "ücretsiz" kuralına aykırı.

---

## 7. Çok oyunculu

- **Taşıma:** WebSocket her yerde; WebRTC DataChannel (sırasız, yeniden iletimsiz) UDP benzeri ama sinyalleşme + TURN ister; WebTransport Mart 2026'dan beri Baseline, Safari/iOS 26.4+ [K: [MDN](https://developer.mozilla.org/en-US/docs/Web/API/WebTransport_API)]; eski iOS için yedek gerekir.
- **Kütüphaneler:** [wtransport](https://github.com/BiagioFesta/wtransport) (Apache-2.0), [geckos.io](https://github.com/geckosio/geckos.io) (BSD-3, WebRTC) [G]; Rust tarafında naia/Lightyear mevcut plandaki adaylar.
- **Model:** it dalaşı için yetkili sunucu + istemci tahmini + uzak uçaklar için interpolasyon/dead reckoning. Kol uçuşu ve ikmal göreli hassasiyet ister: aynı referans orijini, zaman damgalı durum, uçak göreli yakınsama. Lockstep/rollback yalnız küçük 1v1 deneyi için.
- **Determinizm:** bit-exact çekirdek (WASM yolunda) replay, sunucu doğrulaması ve rollback için güçlü koz. Dikkat: wasm'da NaN bitleri platforma göre değişebilir; native sunucu ↔ wasm istemci eşliği için `libm` kullanımı ve FMA/derleyici bayrakları testle sabitlenmeli. JS tarafındaki `Math.sin` benzerleri motorlar arası aynı olmak zorunda değil.
- **Maliyet çelişkisi:** gerçek zamanlı sunucu (ya da TURN) "statik + ücretsiz" kuralını bozar. Kullanıcı kararı gerekir. P2P WebRTC küçük özel odalar için sunucu maliyetini azaltır ama hileye açık.
- **Savaş görevleri:** AI rakip, basit enerji-manevra davranışı, silah/hasar modeli Rust çekirdeğinde ve deterministik olsun; önce tek oyunculu.

---

## 8. Hazır varlıklar (İstanbul, İzmir, Ankara)

**Genel karar:** İncelediğim hazır simge yapı modellerinin **hiçbiri için lisans + köken + kaliteyi birlikte doğrulayamadım**. Blender prosedürel üretim (mevcut) önerilir.

| Aday | Lisans durumu | Kalite notu | Karar |
|---|---|---|---|
| [Galata (mikaillbayramm18)](https://sketchfab.com/3d-models/galata-kulesi-galata-tower-3d-model-f8cf2b1df2764cabb1ae0f4a744515fc) | açıklamada ticari kullanım ve yeniden dağıtım yasak | 223k üçgen | **kullanılamaz** |
| [Galata (byrokestudios)](https://sketchfab.com/3d-models/galata-tower-0efdcfea488e44f2a6cd49ad385dd89e) | [?] | 11,8M üçgen | kullanma |
| [Galata, mint.gg](https://mint.gg/free-3d-models/galata-tower) | CC0 beyanı; AI üretimi, köken [?] | 19,9k üçgen, ölçeksiz | şimdilik kullanma |
| Kız Kulesi ([1](https://sketchfab.com/3d-models/maidens-tower-37f24564b1c446e7b2e99d5ae635ceda), [2](https://sketchfab.com/3d-models/maidenstower-33a302189c09485e8b643bfa19fcfdf6), [3](https://sketchfab.com/3d-models/maidens-tower-398a52c016914328bf88e273823db6c1)) | "Download Free"; lisans türü görülemedi [?] | 62,7k (1); restorasyon öncesi olabilir | lisans sayfasından bakmadan alma |
| [İzmir Saat Kulesi (Efes3DStudio)](https://sketchfab.com/3d-models/izmir-clock-tower-textured-glb-938a0f25e55f45339d2af0494fe9d2c4), [Recpin](https://sketchfab.com/3d-models/konak-clock-tower-2cc3c3c728b14231b57013d58bed1c7e) | [?] | 1,5M / 149k | lisans [?] |
| [Atakule (alperan3D)](https://sketchfab.com/3d-models/atakule-d671b16f99ac4684a3d33b500362ce31) | [?] | 311k | lisans [?] |
| Anıtkabir (Printables vb.) | [?]; 3B baskı modelleri | oyun için uygun değil | referans bile sayma |
| 3D Warehouse | kendi koşulları [?] | düşük | kullanma |
| Köprüler, Çamlıca | lisanslı aday bulmadım | – | prosedürel (mevcut) |
| Havalimanı modelleri | X-Plane/FlightGear GPL | – | OSM yerleşimi + kendi terminal modelleri |
| Wikimedia fotoğrafları | çoğu CC BY-SA [K örnek] | referans | yalnız gözle referans; dokuya basma |

Not: Sketchfab mağazası Fab'a taşındı; ücretsiz CC indirmeleri sürüyor [İ: [özet](https://panaches.app/outils/sketchfab/?lang=en)]. Türkiye'de simge yapı ve anıtların (özellikle Anıtkabir) tasvirinde telif dışı hassasiyetler olabilir [?].

---

## Lisans tablosu

| Kaynak | Lisans | Apache kod | CC BY-NC paket | Not |
|---|---|---|---|---|
| three.js, takram, jsbsim-wasm sarmalayıcı, Streets GL, OSM2World, transformers.js kodu | MIT / Apache-2.0 | uygun | – | atıf |
| 3DTilesRendererJS | Apache-2.0 | uygun | – | |
| OSM, Overture | ODbL | veri ayrı | ODbL bölümü | mevcut düzen |
| Copernicus DEM / Sentinel | Copernicus koşulları | – | uygun, atıfla | mevcut |
| OurAirports, NASA TM | kamu malı | uygun | uygun | |
| İzmir Açık Veri | CC BY 4.0 | – | uygun, atıfla | ODbL şehir karolarına katmak ayrıca değerlendirilmeli [?] |
| İBB Açık Veri | İBB lisansı | – | büyük olasılıkla, atıfla | set bazında oku |
| Microsoft Footprints (doğrudan) | CDLA-Permissive 2.0 | – | uygun | Overture içinden gelen Microsoft verisi `NOTICE`'taki gibi ODbL setin parçası |
| openAIP, GlobalBuildingAtlas LoD1 | CC BY-NC | hayır | yalnız NC; GBA'yı ODbL ile karıştırma | |
| EOX 2016 | CC BY 4.0 [İ] | – | uygun | yıla dikkat |
| JSBSim | LGPL-2.1 | ayrı modül | – | ürüne önerilmiyor |
| OpenAP | LGPL-3.0 / veri GPL ifadesi | referans | [?] | netleşmeden kopyalama |
| FlightGear, X-Plane Gateway, blosm | GPL | hayır | yalnız ayrı GPL bölümü | |
| CC BY-SA / ND içerik | – | – | uyarlama giremez | değiştirilmemiş ayrı dosya kendi lisansıyla ayrı bölümde |
| OpenSkyATC ASR modeli | CC BY-NC-SA | – | paketle karıştırma | |
| CAP 413, ICAO Doc/Annex, DHMİ | telifli | – | metin kopyalanmaz | |
| Google / Cesium ion | ticari koşullar | – | **hayır** | |
| Open-Meteo API | ücretsiz yalnız ticari olmayan | – | veri CC BY 4.0 | |

## Okuma listesi (öncelikli)

1. three.js [PR 35191](https://github.com/mrdoob/three.js/pull/35191) ve `webgpu_gpudriven_city` örneği.
2. [Cayley](https://github.com/lauramionel/cayley-flight-simulator): doğrulama düzeni, arazi quadtree, shader pist boyası.
3. [Re:Earth: RTC/RTE](https://reearth.engineering/posts/high-precision-rendering-en/).
4. [Neon-Flight](https://github.com/gabriel-berzescu/Neon-Flight): fizik = görüntü arazisi, clipmap.
5. [OpenSkyATC](https://github.com/Srinath-exe/OpenSkyATC): kural öncelikli ATC.
6. [iPhone GPU bellek yazısı](https://andersonmancini.dev/blog/endurance-racing-iphone-gpu-memory).
7. NASA [TM-85890](https://ntrs.nasa.gov/citations/19840015585).

## Araştırmanın sınırları

- Yerleşik web araması bu oturumda çalışmadı; bağlı Exa arama aracı ve anonim GitHub API kullanıldı.
- Konferans konuşmaları ayrıca taranmadı. Clipmap ve GPU güdümlü arazi için derin literatür taraması yapılmadı.
- Hiçbir proje çalıştırılmadı; performans rakamları kaynakların kendi beyanıdır.
- Rust kaynakları bu dalda yok; Rust eşiyle ilgili ifadeler diğer oturumların bilgisine dayanıyor. README three 0.186 diyor, `package.json` 0.187 (küçük takip işi).
- Şehirler arası karo boyutu ve CDN çıkış maliyeti hesaplanmadı.
- GitHub yıldız/tarih ve fiyatlar zamanla değişir.
