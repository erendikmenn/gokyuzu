# Harita v2

Örnek: Sultanahmet / Tarihi Yarımada çevresinde 2×2 km, `?map=ist&mapexp=g0|g1|g2` bayrağıyla açılır (dal `exp/harita-kiyas`).

| Varyant | İçerik |
|---|---|
| G0 | OSM'den kural tabanlı zemin taslağı + İstanbul kural setinden binalar, AI yok |
| G1 | G0 + GPT Image ile stilize yeniden çizilmiş zemin |
| G2 | G0 + GPT Image ile foto-gerçekçi yeniden çizilmiş zemin |

Araçlar `tools/mapexp/v2_*`; kıyas sayfası `tools/mapexp/make_page.mjs --set v2` ile `.cache/v2/compare/` altına üretilir (büyük görseller git dışında).

## Karar (kullanıcı, 2026-12-07)

Harita yönü **gerçekçi**:

- Şehir geneli taban **G0**.
- **G2** yalnız alçak uçulan bölgelerde, kademeli.
- **G1 şehir ölçeğine gitmiyor.**

Gerekçe (Fable'ın değerlendirmesi):

- Görsel kazancın çoğu AI'sız ve bedava olan G0'dan geliyor.
- G2 çevreye, cepheye ve ışığa uyuyor; sınırı gizlenebiliyor.
- G1, dünyanın geri kalanı stilize olmadıkça yama gibi duruyor.

## Şehir ölçeği uygulama planı

Taslak Fable'a danışıldı; P1–P19 önerileri işlendi. Hiçbir adım ücretli API çağrısı, push ya da deploy içermez. Ücretli kısım (aşama 6–7'nin API yolu) ayrıca kullanıcı onayı ister.

### Temel kurallar

- **Karo ızgarası** terrain quadtree'nin kendisidir (P2, P3, P5): kök 131.072 m, L8 düğümü = 512 m.
  - G0/G2 zemini L8'de **1024 px** (0,5 m) imagery karosu olarak, normal imagery yolundan yüklenir.
  - Bugünkü `mapexp.js` bindirmesi (ek örnekleyiciler) kalıcı olmaz.
  - Üretim mozaiği ızgaraya hizalı kesilir; v2 örneğindeki x0 = −900 hizasızdır.
- **Tek ayak izi kaynağı** (P7): v2 kuralları mevcut `tools/geo/city_ist.py` + `city.js` hattına taşınır. Bu hat OSM + Overture'dan okur ve 4 LOD akıtır.
  - Zemin taslağı, bina ağı, çarpışma (`city_obstacles`), ağaç ve gölge aynı veriden beslenir.
  - İkinci bir bina hattı kurulmaz.
- **Bina karosu = L8 imagery karosu (512 m)** (P6): `city.js` bugün 500 m kullanıyor; hizalanır.
  - Çatı rengi aynı karonun zemin dokusundan projekte edilir.
  - LOD1'de bina başına fırınlanmış ortalama renk kullanılır.
- **Ton zinciri** (P10): G0 düşük frekansta L6 Sentinel'e, G2 de G0'a kilitlenir. Üst seviyeler G2'den küçültülerek üretilir; seviye geçişinde renk sıçramaz.
- **Taslak dondurma** (P12): G2 girdisi olan G0 taslağı sürümlenir (girdi hash'i manifest'te). Taslak değişirse yalnız o karolar yeniden üretilir.

### Aşamalar (sıra P1'e göre)

**0. Ölçüm tabanı**
- Bugünkü A ölçülür, ölçüm planına uygun (aşağıda): 5+ tekrar, sabit kokpit sahnesi, sıkıştırmalı sunucu.
- Altyapı oturumunun ölçüm pencereleriyle çakışmaz.

**1. Kuru bölge sayımı** (P16, CPU, dakikalar)
- G2 bölge poligonları, kara maskesi ve bina yoğunluğuyla L8 karoları sayılır.
- Suyu %85'in üstünde olan karolar ve düşük yoğunluklu karolar atlanır (G0 kalır).
- Çıktı: karo listesi, çağrı sayısı, atlama listesi. Aşağıdaki tablo bununla değiştirilir.

**2. Yükseklik ve simge maskesi** (P8, P9)
- **DEM:** İstanbul DEM'i Copernicus GLO-30, yani yüzey modeli (bina ve ağaç dahil). Kentte zemin şişer, kıyı basamaklanır.
  - Bina kotu = ayak izi köşelerinde DEM'in en düşük değeri + etek.
  - Kentte DEM, bina ve ağaç örtüsünden arındırılarak (ayak izi maskesiyle yerel minimum ya da filtre) düzeltilir.
  - Kıyı ve istinat basamakları kontrol edilir.
- **Bina yüksekliği** öncelik sırasıyla:
  1. `height` etiketi.
  2. Overture height / num_floors.
  3. levels × kat yüksekliği (tek değer; 3,1 ve 3,2 m birleştirilir).
  4. İlçe bazlı ön değer (GHSL bina yüksekliği).
  - "2–4 kat" varsayılanı yalnız yarımadada geçerli.
  - Sınıf başına tavan konur; skyline dışındaki 60 m üstü binalar listelenip elle bakılır (örnekteki 85 m aykırı bina gibi).
- **Simge yapılar:**
  - Maske, G0 taslağından ve G2 girdisinden önce hazır olur.
  - Ayak izi ve avlu OSM'den gelir. Bu alanda AI çatı çizmez; avlu ve meydan taslaktan gelir.
  - Kural binaları silinir; model tabanına etek ve zemin teması eklenir.
  - 22 kaydın hepsinde `excludeRadius` 0; köprüler (7) ve skyline kümeleri (3) ayrı ele alınır.
  - Ortaköy Camii listeye eklenir.

**3. Dikey dilim** (P2, P3, P5, P6, P11)
- Mevcut 2×2 km G0/G2 hizalı L8 karolarına kesilir ve normal imagery yolundan yüklenir; bindirme kapalı.
- **WebP – KTX2 A/B:**
  - UASTC ile ETC1S karşılaştırılır.
  - Kıyı içermeyen karolar opak saklanır (ETC/BC1'de bellek yarıya iner).
  - Tel üstü bayt, çözme ms'si ve GPU belleği ölçülür; biçim ölçülmeden seçilmez.
- Bellek bütçesi karo sayısıyla değil bayt ile tutulur (P4). `maxTex` 520 karo × 1,4 MB varsayımı karışık biçimde geçersizdir.
  - Masaüstü bütçesi ölçümle belirlenir.
  - Telefonda en fazla 1 m/px, LRU tahliye.
- Bina karoları gzip/brotli ile sunulur; `Content-Encoding` doğrulanır.

**4. G0 şehir geneli** (CPU, AI yok)
- Taslak L8 karolarında üretilir: G2 bölgelerinde 0,5 m (1024 px), kentsel 1 m (512 px). Kırsalda mevcut imagery kalır.
- Binalar mevcut hatta kural setiyle üretilir, LOD ile akıtılır.
- İstanbul'da ~1 M+ bina var; yalnız yakın karolar tam LOD'da.

**5. G2 pilotu** (20 karo, P17, P18)
- Karolar kuru sayımdan seçilir: düşük yoğunluklu bir LTFM karosu, dik Boğaz yamacı, simge maskeli bir karo, adım 768 ile 896, aynı karonun iki üretimi.
- Üretim Codex gpt-6-sol ile, seri yapılır (karar aşağıda). API karşılaştırması yapılmaz; ücretli çağrı yok.
- **Kalite kapıları:**
  - `placed_at` konum doğrulaması.
  - Karo LAB ortalama/sapma eşiği.
  - Bina maskesi dışındaki çatı rengi oranı (uydurma yapı).
  - Su ve kıyı maskesi kilidi.
  - Komşu kenar ΔE ısı haritası.
- **Geçme ölçütü:** motor içinde yaklaşma pozunda G0'dan ayırt edilemiyorsa bölge listeden çıkar.

**6. G2 üretimi**
- Öncelik halkalarıyla yapılır; dama tahtası sırası (önce çiftler, sonra aralar).
- Sabit referans karo ve komşu bağlamı kullanılır.
- Sapan karo otomatik yeniden üretilir.

**7. Yayın öncesi ölçüm** (aşağıdaki plan) ve bayrak arkasında deneme.

### Kuru sayım sonucu (aşama 1, 2026-12-07)

Betik: `tools/mapexp/v2_count.py`; çıktısı `.cache/v2/count/tiles.json` ve `regions.png` (git dışında).

**Yöntem**

- Karolar: terrain quadtree'nin L8 karoları (512 m). İstanbul kökü −124 / −144 × 512 olduğu için ızgara Galata orijininden 512'nin katlarına hizalı.
- Kara/su: oyunun kendi `water_depth.png` dokusu (32 m). Kıyı şeritleri yalnız denize bağlı ana su kütlesinden ölçülür; baraj gölleri sayılmaz.
- Bina sayısı: OpenStreetMap (Overpass), bölge başına tek sorgu, önbellekli.
- Bir karo G2 olur, eğer:
  - bölge karonun en az %20'sini kaplıyorsa,
  - kara oranı en az %15 ise,
  - karoda en az 40 bina varsa.
  - Aksi halde G0 kalır.

| Bölge | Kara km² (bölge içi) | G2 karo | Seyrek (G0 kalır) | Çağrı, adım 768 (×1,78×1,4) | Çağrı, adım 896 (×1,31×1,4) |
|---|---|---|---|---|---|
| Tarihi Yarımada + Galata/Beyoğlu + Haliç + Üsküdar/Kadıköy kıyısı | 44,1 | 165 | 32 | 411 | 303 |
| Boğaz iki kıyı, 1 km | 53,7 | 136 | 121 | 339 | 249 |
| Marmara kıyısı Zeytinburnu–Yeşilköy | 10,0 | 34 | 20 | 85 | 62 |
| LTFM güney (34/35/36) + 09/27 | 29,1 | 10 | 127 | 25 | 18 |
| LTFJ 06/24 | 20,4 | 39 | 61 | 97 | 72 |
| LTBA 23 | 6,1 | 20 | 6 | 50 | 37 |
| **Toplam** | | **404** | 367 | **1.007** | **741** |

**Sonuçlar**

- Tahminden (~665 karo, ~1.655 çağrı) belirgin biçimde az.
- LTFM yaklaşmaları büyük ölçüde orman ve köy üstünde (127 seyrek karo); orada G2 neredeyse gereksiz.
- Boğaz şeridinin yarısı yeşil yamaç.
- Codex seri, karo başına ~104 s ile: 1.007 çağrı ≈ 29 saat, 741 çağrı ≈ 21 saat saf üretim. Takvim süresi kotaya bağlı.
- Adım seçimi (768 ya da 896) pilotta karar verilecek.

### G2 bölgeleri ve karo sayısı (ilk tahmin, kuru sayım öncesi)

- Çağrı = L8 karo × 1,78 (768 adım bindirme) × 1,4. Şeritlerde kenar payı ~%15 ve yeniden üretim payı %20–25 (P17).
- Adım 896 seçilirse çarpan ×1,31'e iner.

| Bölge | Kara km² | L8 karo | Çağrı |
|---|---|---|---|
| Tarihi Yarımada + Galata/Beyoğlu + Üsküdar/Kadıköy kıyısı + Haliç (birleşim) | ~50 | ~190 | ~475 |
| Boğaz iki kıyı, 1 km şerit (Ortaköy–FSM–Sarıyer/Beykoz) | ~40 | ~155 | ~385 |
| Marmara kıyısı Zeytinburnu–Yeşilköy (surlar) | ~10 | ~40 | ~100 |
| LTFM güney yaklaşmaları 34L/34R/35L/35R/36 (+09/27 kara tarafı) | ~40 | ~155 | ~385 |
| LTFJ 06 yaklaşması (24 harita kenarında ~4 km'de kesiliyor) | ~20 | ~75 | ~185 |
| LTBA 23 yaklaşması (Bahçelievler/Bakırköy; 05 deniz üstü) | ~13 | ~50 | ~125 |
| **Çekirdek toplam** | **~173** | **~665** | **~1.655** |
| Aday: Levent–Maslak, Moda–Fenerbahçe, Sarıyer–YSS | ~31 | ~120 | ~300 |

**Yaklaşma koridorları** (P13, P14):
- Eşikten ~6 km uzanır. 3° süzülüşte 300 m yükseklik ≈ 5,7 km.
- Genişlik 0,6 km'den 1,5 km'ye açılır.
- Saha içi hariç: `airports_drape` / `airports_ground` çiziyor.
- LTFM'de 16/17/18 yaklaşmaları kuzeyden gelir, çoğu deniz ve orman üstünde; dahil edilmez.

### G2 üretim yolu seçenekleri (çekirdek ~1.655 çağrı)

| Yol | Süre | Maliyet | Risk |
|---|---|---|---|
| Codex seri (gpt-6-sol, ChatGPT planı) | ~104 s/çağrı → ~48 saat saf üretim. Betik ilk kota limitinde durur, gerçekçi süre **haftalar** | Ek ücret yok | Plan kotası; koşullardaki "programatik çıkarma" maddesi; paralel çalışmada karo karışması (yalnız seri) |
| Image API gpt-image-2 medium | Paralel, ~1 gün | ~$0,063/çağrı → **~$105**; Batch kapsarsa ~$52 | API anahtarı ve kredi gerekir; fiyat ve Batch kapsamı doğrulanmalı |
| Image API gpt-image-2 high | Paralel, ~1 gün | ~$0,22/çağrı → **~$365**; Batch kapsarsa ~$182 | Aynı |
| Adaylarla (~1.955 çağrı) | +%18 | medium ~$123, high ~$430 | — |

**Karar (kullanıcı, 2026-12-07): Codex seri.** Ücretli API kullanılmaz. Bunun sonuçları:

- **Tek iş:** aynı anda yalnız bir Codex işi çalışır; paralel çalışmada karo karışması yaşandı.
- **Konum doğrulaması:** her karo `placed_at` kapısından geçer; geçemeyen reddedilir.
- **Kota:** betik plan kotası limitinde durur (`LimitReached`). Limit başka hesapla ya da paralel oturumla aşılmaz. Kota açıldığında manifest'ten (karo kimliği, girdi hash'i, durum) kaldığı yerden devam edilir.
- **Süre:** ~1.655 çağrı × ~104 s ≈ 48 saat saf üretim. Haftalık kota yüzünden takvim süresi haftalardır. Öncelik halkaları sırasıyla üretildiği için her halka bitince yayına hazır olur.
- **Koşullar:** OpenAI koşullarındaki "programatik çıkarma" maddesi riski kullanıcı tarafından kabul edildi (açık kaynak, ticari olmayan proje).

### Ölçüm planı

- **Tekrar:** her poz 5+ tekrar, medyan + IQR. Canlı A varyantı her koşuda, ABAB sırasıyla. Kokpit sahnesi sabit; çağrı ve üçgen sayıları aynı mı diye kontrol edilir.
- **Bölgeler:** Sultanahmet, Boğaz, LTFM 35L yaklaşması, kırsal G0.
- **Bayt:**
  - Sıkıştırmalı sunucuda (`serve-prod.mjs`) tel üstü bayt.
  - İlk kareye kadar bayt.
  - Tur MB/dk.
  - Toplam CDN baytı.
  - Fırınlama süresi.
- **Akış** (P19):
  - 250 ve 500 kt geçişte keskinleşme süresi, delik ve LOD sıçraması sayısı.
  - 10 Mbps kısıtlı ağ.
  - İlk 30 sn'de 50 ms'yi aşan kareler.
  - Akış sırasında saniyedeki çöp.
- **KTX2 – WebP:** çözme ve yükleme ms'si, GPU belleği.
- **Görsel:** sınır ΔE'si (G0/G2 ve seviyeler arası), yol ve çatı sadakati.
- **Cihaz:** en az bir iPhone ve bir Mali/Adreno Android. Bellek tavanı, sekme çökmesi, 10 dakikalık ısı ve pil.

### İlk üç iş

1. Kuru bölge sayımı (aşama 1).
2. Dikey dilim: hizalı L8 karoları, normal imagery yolu, WebP – KTX2 A/B (aşama 3).
3. Genişletilmiş G2 pilotu (aşama 5), Codex seri.

## G3: Google Photorealistic 3D Tiles kıyas kolu

Amaç: aynı Sultanahmet alanı ve aynı kameralarla Google'ın fotogrametrik 3B karolarını kıyas olarak görmek. Özellikle alçak irtifa görünümü, ağ baytı, bellek ve GPU ms önemli. Haritanın parçası olmayacak.

### Kod (hazır, anahtar bekliyor)

- **`src/world-sf/mapexp_g3.js`:**
  - 3DTilesRendererJS (`3d-tiles-renderer` 0.5.4, Apache-2.0, devDependency) ile `GoogleCloudAuthPlugin` + `GLTFExtensionsPlugin` (Draco) kullanır.
  - Bayrak: `?map=ist&mapexp=g3`.
- **Çerçeve dönüşümü:** ECEF → Galata'da ENU → UTM 35N ızgarası. Meridyen yakınsaması 1,296°, ölçek 0,99969 (üç eksende), y = MSL (geoid ~36,9 m). Deniz seviyesine göre kalibrasyon için `&g3h=` parametresi var.
- **Yalnız Google:** Google koşulları içeriklerinin Google olmayan bir haritayla birlikte kullanılmasını yasaklıyor. Bu yüzden G3'te şehir, simge yapı ve havalimanı katmanları hiç kurulmuyor. Arazi uçuş modelinin zemin yüksekliği için yükleniyor ama çizilmiyor.
- **API anahtarı:**
  - Repoda, URL'de, sunulan bir dosyada ya da logda yer almaz.
  - Ölçümde `tools/mapexp/capture.mjs`, anahtarı `$GOOGLE_MAPS_KEY` ya da gitignore'lu `.local/google-maps-key.txt` dosyasından `window.__G3_KEY` olarak sayfaya verir. Modül anahtarı okuyunca `window`'dan siler.
  - Elle denemede anahtar tarayıcının konsolunda bir kez `localStorage.setItem('g3key', …)` ile girilir.
  - `serve.mjs` `/.local/`, `/.git` ve `.env*` yollarını sunmaz.
  - Kayıtlarda `key=` ve `session=` değerleri gizlenir.
  - Token otomatik yenilenmez; yenilense, hata alan her karo faturalanan root isteğini tekrarlardı.
- **Anahtar ayarı (kullanıcı):**
  - Google Cloud projesinde Map Tiles API etkinleştirilir; billing zorunlu.
  - Anahtar API kısıtıyla yalnız Map Tiles API'ye bağlanır.
  - HTTP referrer kısıtı `localhost` olur; günlük kota sınırı konur.
- **Yayın derlemesi:** `tools/build/bundle.mjs` modülü boş bir stub'a çevirir; G3 canlıya çıkmaz.
- **Ölçüm komutu:**
  ```
  CAPTURE_ARGS="--regions sultanahmet --shots 150,300,1000,3000,cockpit" sh tools/mapexp/run_all.sh .cache/v2/run "g3" "desktop phone"
  ```
  Kaydedilenler: poz başına Google tel üstü bayt (`googleMb`), karoların boşa çıkması (`g3Idle`), önbellek MB'ı (sabit 250–350 MB LRU), GPU ms, GPU bellek.
- **Doğrulanmadı:** Yayın derlemesi ve tarayıcıda gerçek çalışma henüz denenmedi. Sessiz ölçüm penceresi açıktı ve anahtar yok. İlk iş: `bundle.mjs` ile derleme ve stub kontrolü; anahtar gelince 150 m pozunda hizalama kontrolü (Galata Kulesi ve Boğaz kıyısı bizim karelerle üst üste).

### Koşullar ve fiyat (kaynaklar 2026-11-19 / 2026-11-24 / 2026-08-26 tarihli resmi sayfalar)

- **Fiyat:**
  - "Map Tiles API: Photorealistic 3D Tiles" SKU'su Enterprise kategorisinde.
  - Ayda 1.000 olay ücretsiz; sonrası 1.000 olay başına 6,00 $ (100 bine kadar), daha üst kademelerde 5,10 → 2,40 $.
  - Kullanım sayfasına göre yalnız root tileset isteği faturalanır; bir root oturumu en az 3 saatlik karo isteğine yetiyor. SKU detay sayfası ise "3D tile döndüren istek" diyor. Bu çelişki, ilk koşudan sonra Cloud Billing raporundan kontrol edilecek.
  - Billing hesabı zorunlu.
  - Kaynaklar: developers.google.com/maps/billing-and-pricing/pricing, …/documentation/tile/usage-and-billing, …/billing-and-pricing/sku-details/maps.
- **Yasaklar:**
  - Önbelleğe alma (yalnız HTTP Cache-Control/ETag kuralları geçerli).
  - Önceden çekme, indeksleme, saklama, toplu indirme, offline kullanım.
  - Görüntü analizi.
  - Karolardan 3B ya da arazi modeli türetmek. Bizim haritaya mesh veya doku fırınlamak yasak; G3 yalnız kıyas için.
  - Kaynaklar: …/documentation/tile/policies; cloud.google.com/maps-platform/terms 3.2.3.
- **Atıf:**
  - Resmi "Google Maps" logosu 16–19 dp yükseklikte gösterilmeli.
  - Karoların `asset.copyright` alanları toplanıp tek satırda gösterilmeli.
  - Kodda yalnız metin satırı var; resmi logo görseli eklenmedi. Bu yüzden G3 ekran görüntüleri yerel kalır.
- **Google olmayan haritayla birlikte kullanım (ToS 3.2.3(e)):** G3 yalnız çizilir. Google karelerini bizim haritanın kareleriyle yan yana **yayımlamak** risklidir; kıyas sayfası yerelde kalır.
- **Kıyas sonucu yayımlama (ToS 3.2.4):** sonuç açıklanırsa tekrar üretilebilir yöntem de yayımlanmalı.
- **Oyunlar:** koşullarda oyun ya da simülatöre özel bir madde bulunamadı. Araç içi sistem ve COPPA kısıtları geçerli. Tanıtım videosu en fazla 30 s, atıf ve "for promotional purposes only" ibaresiyle.
- **Kapsam:** kapsam tablosunda Türkiye için Map Tiles 2D/3D var; İstanbul'daki fotogerçekçi çözünürlük ilk koşuda görülecek.
- **Atmosfer (Fable Q8):** oyunun sis ve hava perspektifi yaması Google'ın ışıklandırması gömülü malzemelerine de uygulanır (çift pus olabilir). Kıyasta bilinçli olarak açık bırakıldı ki kareler aynı atmosferde olsun; sayfada not edilecek.

## Simge yapılar: 22 → ~85

Mevcut 22 yapı:

- Köprüler: bogazici, fsm, yss, galata_bridge, ataturk_bridge, halic_metro, halic_bridge.
- Kuleler: galata_kulesi, kiz_kulesi, camlica_kulesi.
- Camiler: camlica_camii, sultanahmet, ayasofya, suleymaniye, yeni_cami.
- Saray ve yapılar: topkapi, dolmabahce, rumeli_hisari, haydarpasa.
- Siluet kümeleri: skyline_levent, skyline_atasehir, skyline_west.

Öncelik uçuş koridoruna göre verildi: önce Boğaz hattı ve Tarihi Yarımada, sonra Haliç, sonra LTFM/LTBA yaklaşmaları (Fable Q12).

**A: Boğaz ve Tarihi Yarımada silueti (~25)**

- Boğaz: Ortaköy Camii, Beylerbeyi Sarayı, Çırağan Sarayı, Kuleli Askeri Lisesi, Selimiye Kışlası, Anadolu Hisarı, Küçüksu Kasrı, Dolmabahçe Camii, Nusretiye Camii, Kılıç Ali Paşa Camii, Galataport.
- Tarihi Yarımada: Fatih Camii, Yavuz Selim Camii, Şehzade Camii, Bayezid Camii + Beyazıt Kulesi, Nuruosmaniye Camii, Laleli Camii, Mihrimah Sultan (Edirnekapı), Valens Su Kemeri, Aya İrini, Sirkeci Garı, Ahırkapı Feneri.
- Haliç: Fener Rum Lisesi (Kırmızı Mektep).
- Üsküdar: Mihrimah Sultan Camii, Yeni Valide Camii.

**B (~30)**

- Theodosius surları (segmentler) + Yedikule, Tekfur Sarayı, Zeyrek Camii, Kariye, Küçük Ayasofya, Sveti Stefan Kilisesi, Rüstem Paşa Camii, Eyüp Sultan Camii, Feshane, Rahmi Koç Müzesi / Haliç Tersanesi, Haliç Kongre Merkezi.
- Şemsi Paşa Camii, Dolmabahçe Saat Kulesi, Yıldız Hamidiye Camii, Galatasaray Adası, Kandilli Rasathanesi, Vaniköy Camii, Hidiv Kasrı.
- Rumeli Feneri, Anadolu Feneri, Fenerbahçe Feneri.
- AKM, Taksim Camii, Tüpraş Stadyumu, Florya Deniz Köşkü, Mimar Sinan Camii (Ataşehir), Haydarpaşa mendireği ve vinçleri, Kadıköy İskelesi.

**C (~15)**

- Tekil gökdelenler: Sapphire, Metropol, Skyland, Zorlu, Kanyon, Trump Towers, Spine, İstanbul Finans Merkezi.
- Stadyumlar: Atatürk Olimpiyat, RAMS Park, Şükrü Saracoğlu.
- Adalar: Aya Yorgi (Büyükada), Heybeliada Ruhban Okulu.
- Boğaziçi Ün. Güney Kampüs (Albert Long Hall).
- Havalimanı kuleleri (airports katmanında olmayanlar).

Yalılar tek tek simge yapı değil; kıyı şeridinde cephe sınıfı olarak ele alınır (aşağıda).

### Üretim yolu

- **Parametrik Osmanlı camii kiti (otomatik, ~20 cami)** (Fable Q11):
  - `blender/landmarks_ist/istkit.py` içinde.
  - Parametreler: kubbe çapı, yarım kubbe sayısı, minare ve şerefe sayısı, avlu.
  - Ayak izi OSM'den gelir; minareler instanced.
  - İstanbul'da OSM `building:part` / `roof:shape` seyrek olduğu için önce kapsam sayılır; parça etiketi varsa kullanılır.
  - Surlar, Valens Kemeri ve fenerler de aynı yolla (OSM çizgisi + profil).
- **Elle (mevcut `monuments.py` hattı):** eşsiz siluetler. Ortaköy, Beylerbeyi, Çırağan, Kuleli, Selimiye, Küçüksu, Galataport, Sirkeci, Fener Rum Lisesi, Tüpraş Stadyumu, AKM, gökdelenler.
- **AI destekli:** yalnız doku. Geometri elle ya da kitle yapılır. Cephe ve kubbe dokuları kendi render'ımız + tarif üzerinden GPT Image (Codex seri) ile üretilir. Telifli fotoğraf girdisi ve image-to-3D yok (lisans ve kalite riski).

### OSM kapsamı (A grubu, 2026-12-07; `tools/mapexp/lm_coverage.py`, `.cache/v2/lm/coverage.json`)

- **Camiler:** 13 A grubu camisinin hiçbirinde `building:part`, `roof:shape=dome` ya da minare etiketi yok.
  11'inde yalnız ayak izi var; Dolmabahçe ve Yavuz Selim sorgusu Overpass yükünden düştü. Parametrik cami kiti
  (`istkit.mosque(spec)`) bu camilerde OSM parçalarından beslenemez; spec ayak izinden ve yayımlanmış ölçülerden
  (kubbe çapı, minare sayısı / şerefe / yükseklik) elle yazılır. Mevcut 5 caminin spec'leri de böyle.
- **İstisnalar:** Aya İrini 25 parça (18'inde yükseklik, 10 kubbe), Beylerbeyi 2, Çırağan 1, Sirkeci 9 parça.
- **Eksikler:**
  - Şehzade, Nuruosmaniye, Selimiye Kışlası ve Valens (Bozdoğan) ad sorgusuyla bulunamadı; OSM adları farklı.
  - Birkaç ilişki tipi (multipolygon) ayak izinin alanı 0 hesaplandı (Bayezid, Laleli, Mihrimah Edirnekapı, Yeni
    Valide, Kuleli).
  - Sonraki adım: OSM kimliğiyle sorgu ve ilişki geometrisi.
- **Sonuç:**
  - A grubu cami hazırlığı = her cami için bir spec satırı (ayak izi + kaynaklı ölçü).
  - Kit kodu hazır; yeni geometri üretimi Blender işi (CPU), ayrı adım.

### Bütçe (Fable Q13)

| Öncelik | LOD0 üçgen | LOD1 | LOD2 | Doku |
|---|---|---|---|---|
| A | 15–25k | 4–6k | 200–500 üçgen kutu | Ortak 2048² kit atlası (taş, kurşun kubbe, minare, saray cephesi) + yapıya özel 512² |
| B | 5–8k | ~1,5k | 200–300 kutu | Ortak atlas + gerekiyorsa 256–512² |
| C | 2–3k | ~600 | ≤200 kutu | Ortak atlas |

- **Sahne tavanı:** aynı anda LOD0'da en fazla ~250k simge yapı üçgeni.
- **Doku belleği:** kit atlası 2048² KTX2 ~5–6 MB GPU + ~65 × 512² ≈ 23 MB. Toplam ~30 MB; mesafeye göre akışla yerleşik kısım ~15 MB.
- **CDN:** toplam ~20–25 MB; yakınlığa göre iner.

## Semte göre cephe dokuları

### Sınıflar

| # | Sınıf | Nerede |
|---|---|---|
| 1 | Ahşap cumbalı ev | 2–3 kat, boyalı tahta; Tarihi Yarımada, Üsküdar, Kuzguncuk |
| 2 | Tarihi kagir | Taş/tuğla; han, medrese, ibadet; yalnız `historic=*` ya da bu işlev etiketleri |
| 3 | 19. yy kagir apartman | Beyoğlu, Galata, Cihangir, Nişantaşı; yüksek kat (4 m), söveler |
| 4 | Boğaz yalısı | Ahşap, renkli; kıyıdan ≤ 60 m + 2–3 kat |
| 5 | 1960–90 betonarme yap-sat apartman | Balkonlu sıva; şehrin çoğunluğu |
| 6 | 2000 sonrası site / TOKİ blokları | Yeni konut alanları |
| 7 | Gecekondu / plansız | 1–4 kat, açık tuğla, ham beton, yarım kat |
| — | Cam kule | Levent–Maslak, Ataşehir; mevcut `glass_*` katmanları |
| — | Sanayi | Mevcut `industrial_*` katmanları |

### Sınıflandırma kaynağı (öncelik sırasıyla)

1. OSM etiketleri: `historic`, `heritage`, `building=*`, `amenity=place_of_worship`, `start_date`, `building:levels`, `height`.
2. İlçe ve mahalle sınırları (OSM admin_level 6/8) + kural tablosu. Örnekler: Fatih → 1/2/5; Beyoğlu çekirdeği → 3; kıyı şeridi → 4.
3. Yükseklik: 60 m üstü → cam kule.
4. GHSL çok zamanlı yapılaşma (1975–2020 epokları, CC BY 4.0). 100 m çözünürlükte olduğu için bina değil, mahalle düzeyinde yapım dönemi vekili olarak kullanılır (Fable Q15).
5. Ayak izi düzeni ve yoğunluk:
   - Düzenli, aynı yönlü büyük bloklar → TOKİ.
   - Küçük, düzensiz, sık ayak izi → gecekondu.

### Atlas ve bellek (Fable Q14)

- İstanbul deney atlası 8×8 = 64 hücre; 35'i dolu, 29'u boş.
- 7 yeni sınıf × 4 hücre = 28 hücre boş yerlere sığar. Cam kule ve sanayi mevcut katmanları kullanır.
- ~~4096² dokular zaten ayrılı olduğu için ek GPU belleği sıfır.~~ Yanlış: şehir malzemesi atlası hücre başına bir texture-array katmanına böler (`city_material.js`), yani her yeni katman bellek ister. g2c denemesinde 12 katman masaüstünde **+62 MB** ölçüldü (RGBA, 3 harita). KTX2 geçişiyle dörtte birine iner.
- Bugünkü deneyde atlas sıkıştırmasız (RGBA, 3 harita): G varyantlarındaki +252 MB GPU'nun ana nedeni bu. KTX2'ye (BC7/ASTC) geçişle 512² hücrede masaüstü ~70 MB, telefonda 256² ile ~17 MB. KTX2 geçişi şehir ölçeği planının 3. aşamasında.

### Sultanahmet denemesi (öneri, Fable Q16)

- 3 sınıf × 4 hücre = 12 hücre: sınıf 1 (ahşap cumbalı), sınıf 2 (tarihi kagir), sınıf 5 (1960–90 apartman). Boş atlas hücrelerine `blender/exp_ist_atlas/cells.py` ile boyanır.
- `tools/mapexp/v2_rules.py`'de **aynı tohumla yalnız `wallLayer` seçimi** değişir; fark yalnız dokudan gelir. Kural:
  - `historic=*`, ibadet, han ve medrese etiketliler → sınıf 2.
  - Geri kalan ≤ 3 kat ve ≤ 220 m² → sınıf 1.
  - Diğerleri → sınıf 5.
- Bugün tarihi doku SF katmanlarına (`victorian`, `edwardian`, `apartment_brick`) bağlı; deneme bunu İstanbul'a özgü hale getirir.
- `?mapexp=g2c` gibi yeni bir varyant olarak G2 ile kıyaslanır.
- Hücre boyama ve yeniden üretim CPU/GPU işi: ölçüm penceresi kapandıktan sonra.

## Dikey dilim: L8 karoları, WebP / KTX2 A/B (2026-12-07)

Sultanahmet örneğinin zemini (G0 taslak foto ve G2 GPT çıktısı, 0,5 m/px) oyunun kendi L8 ızgarasına kesildi: 3×3 karo
(i 123–125, j 146–148, 512 m), yani 1,5×1,5 km. 2×2 km örnek 512 m ızgarasına oturmadığı için kenarlar bırakıldı.
Araç `tools/mapexp/v2_slice.py`; karolar `assets/ist/_exp/v2/l8/` altında, git dışı. Su içeren karolar RGBA (alfa = kara),
öbürleri RGB. Binalara 4096² kaplama yerine bina başına çatı rengi gömülür (`roof.bin`, footprint altındaki zemin ortalaması).

Motor: `?mapexp=g0s|g2s&slicefmt=webp|etc1s|uastc`. slice.json'daki L8 düğümleri imagery taşır (`n.slice`); WebP
ImageBitmap'e, KTX2 oyunun paylaşılan KTX2 yükleyicisiyle doğrudan sıkıştırılmış dokuya gider (mip'ler dosyada).
Canlı varsayılan değişmez.

### Karo başına (1024 px, 0,5 m/px; PSNR kaynağa göre)

| stil | WebP q85 | ETC1S | UASTC+zstd | WebP 512 | ETC1S 512 |
|---|---|---|---|---|---|
| G0 | 140 KB, 35,7 dB | 236 KB, 34,5 dB | 1.080 KB, 50,4 dB | 52 KB | 92 KB |
| G2 | 320 KB, 35,5 dB | 277 KB, 30,4 dB | 1.246 KB, 41,6 dB | 86 KB | 102 KB |

### Oyunda (masaüstü 1920×1080, Sultanahmet 300 m / 1000 m, `capture.mjs --qs`)

| koşu | GPU bellek | ekran PSNR WebP'ye göre (300 / 1000 m) | GPU ms (300 / 1000) |
|---|---|---|---|
| A (canlı) | 770 / 780 MB | – | 5,3 / 4,0 |
| G2 eski (4096² kaplama) | 1.045 / 1.053 MB | 27,1 / 32,3 dB (farklı yerleşim) | 7,3 / 5,8 |
| G2s WebP | 1.011 / 1.018 MB | – | 7,6 / 6,0 |
| G2s ETC1S | 967 / 976 MB | 45,3 / 53,3 dB | 8,5–9,5 / 6,3–9,7 |
| G2s UASTC | 972 / 979 MB | 48,3 / 55,4 dB | 8,7 / 5,3 |
| G0s WebP / ETC1S | 1.008 / 968 MB | – | 8,0 / 7,7 |

- **GPU belleği:** KTX2 (masaüstünde BC7'ye çevrilir, 1 B/px) dokuz karoda ölçülen ~44 MB kazandırır. Beklenen ~38 MB:
  karo başına RGBA8 + mip 5,6 MB, BC7 + mip 1,4 MB; fark ölçüm gürültüsü. Dilim, eski 4096² kaplamaya göre ETC1S ile ~78 MB daha az tutar.
- **Not:** dilim karoları iç 1,5 km'yi kaplar; v2 binaları 2 km'lik dikdörtgenin tamamında. Dış bantta G2 çatı renkleri canlı
  görüntünün üstünde kalır (bilinen, deneyle sınırlı).
- **Görüntü:** ETC1S'nin karo PSNR'ı düşük (G2'de 30,4 dB), ama ekranda 300 m'de 45 dB. Uçuş irtifasında fark görülmüyor.
  UASTC dört kat bayta karşılık görünür bir şey kazandırmıyor.
- **GPU ms:** headless ölçümde biçimler arasında tutarlı bir sıra yok. ETC1S tekrarları 6,3–9,7 ms arasında oynuyor;
  bir fark varsa bu gürültüden küçük. A'ya göre artışın binalardan geldiği ayrıca ölçülmedi, varsayım.
- **Telefon:** `device=phone` pozlarında arazi seçimi L8'e inmiyor. Ölçüm sayacı yalnız roof.bin'i gördü, karo inmedi;
  telefon rakamları dilimi ölçmüyor. Telefonda L8 dokusu ancak L7/L8 seçimi açılırsa veya 512 px
  karo L7'ye birleştirilirse (2×2 → 1024 px, 1 m/px) anlam kazanır. Bu açık iş.

### Bayt bütçesi (kuru sayımdaki 404 G2 karosu)

| | WebP | ETC1S | WebP 512 (telefon) | ETC1S 512 |
|---|---|---|---|---|
| G2 404 karo | ~132 MB | ~115 MB | ~36 MB | ~42 MB |
| G0 aynı karolar | ~58 MB | ~98 MB | ~22 MB | ~38 MB |

Tahmin, Sultanahmet'in dokuz yoğun karosundan ölçeklendi; kırsal ya da su ağırlıklı karolar daha küçük çıkar.
KTX2 yolu karoları paylaşılan sayfa-ömürlü önbellekten geçirmez (`parse`), düğüm boşalınca bellek serbest kalır.

**Öneri:** G2 karoları masaüstünde ETC1S. G2'de WebP'den küçük, GPU belleği dörtte bir, ekranda ayırt edilmiyor.
Telefona 512 px WebP veya ETC1S, telefon L8 seçimi çözülene kadar beklesin. G0 tabanı WebP kalır: ETC1S orada
%70 büyüyor, GPU kazancı ise ancak çok karo aynı anda yerleşikken önemli. UASTC kullanılmaz.

## g2c: semt cephe sınıfları denemesi (2026-12-07)

`?mapexp=g2c`: G2 zemini ve aynı bina geometrisi, yalnız duvar katmanı değişir. Kural `tools/mapexp/v2_rules.py`
içinde `wall_class`; atlas `blender/exp_ist_atlas/ist_atlas.py --classes` ile `assets/ist/_exp/atlas_c/` dizinine
(canlı 35 katman + 12); binalar `tools/mapexp/v2_buildings.py --classes` ile `buildings_c.{bin,json}` dosyalarına.

**Sınıflar (her biri 4 varyant, varyant bina tohumundan):**

- **Ahşap cumbalı** (`ahsap_0..3`): bindirme tahta; aşı boyası, Osmanlı kırmızısı, açık yeşil, boyasız eskimiş. Üst katta
  konsollu cumba, kafes ya da kepenk.
- **Tarihi kagir** (`kagir_0..3`): kesme taş + kemerli pencere, almaşık (taş + tuğla hatıl), tuğla + taş söve,
  sıvalı kagir + alınlık.
- **1960–90 apartman** (`apt6090_0..3`): açık balkon, PVC ile kapatılmış balkon, mozaik alt kat + sürekli balkon,
  çıkmalı ve panjurlu.

**Kural:** OSM özütünde `historic=*` yok, yalnız `building`, `name`, kat bilgisi var (`v2_rules.wall_class`).

- **Kagir:** ibadet, kamu, okul ve müze tipleri; adında han, medrese, hamam, türbe, kütüphane, cami, çeşme, kasır,
  saray geçenler (büyük-küçük harf katlanır; "iş hanı" ve "otel" hariç); ya da 2.500 m² üstü.
- **Ahşap:** ≤ 3 kat, ≤ 150 m² ve kırma çatılı küçük binalar, 80 m'lik hücrelerin yaklaşık dörtte birinde. Konum
  karması kullanıldığı için sokak dizileri halinde kümelenir. Kalan küçük binaların %35'i sıvalı kagir (`kagir_3`).
- **Apartman:** diğerleri.
- İlk sürümde (≤ 3 kat ve ≤ 220 m²) ahşap payı %49 çıktı. Bu, kat sayısının etiketsiz binalarda rastgele seçilmesinden
  geliyordu ve Sultanahmet/Kumkapı için gerçekçi değildi (Fable incelemesi).
- Sultanahmet'te 4.851 binada sonuç: 420 ahşap (%9), 570 kagir, 3.861 apartman.
- Kagir binalarda dükkân cephesi yok. Geometrik cumba yalnız apartmanda; ahşap hücre cumbasını kendi boyar. Bu yüzden
  geometri G2'den biraz farklı: 180 bin üçgen, G2'de 186 bin.
- Ahşap ve kagir duvarlarda bina tint'i beyazdır, rengi hücre taşır. İlk sürümde çift boyama vardı, cephe çamur
  kahvesine dönüyordu.

**Ölçüm** (masaüstü, Sultanahmet):

| | GPU bellek 150 / 300 m |
|---|---|
| G2 | 1.046 / 1.042 MB |
| G2c | 1.108 / 1.112 MB |

- GPU farkı ~+62 MB. 12 katman × 3 harita × 512² RGBA + mip hesabı ~50 MB veriyor; kalan ~12 MB açıklanmadı.
- İlk kare baytı iki varyantta 61–63 MB; fark ölçüm oynaklığı içinde.
- GPU ms bu koşularda oynak (11–15 ms); karşılaştırma sessiz pencerede tekrar gerekir.
- **Yalnız masaüstü:** g2c telefon ve tablette de 4096 atlas_c'yi yükler; küçük atlas_c yok.
- Görüntü: `.cache/v2/slice/desktop/g2c2`, `g2_ref3_150`. Fark 150 m'de belirgin, 300 m'de ince, 1000 m'de yok.
- **Sonraki iyileştirmeler:**
  - Hücre kat yüksekliğini (3,4 / 4,5 m) bina katına (3,1 m) eşitlemek.
  - 150–300 m'de sınıflar ayrışsın diye söve ve pencere kontrastını artırmak.

## Şehir ölçeği üretim hattı (G2, Codex; 2026-12-07)

Kullanıcı kararı: G2 yalnız Codex seri yolundan üretilir; 2–3 paralel iş ile başlanır, hata düşükse 4–6'ya çıkılır.
Önce 20 karoluk pilot ve kalite kapısı, sonra halka sırasıyla tam üretim (tarihi çekirdek önce).

### Paralel güvenlik (v2_gptimage.py, v2_city.py)

- Her Codex çağrısı kendi çalışma klasöründe koşar. `codex exec --json` ile oturum kimliği (thread id) alınır.
- Görsel aracının çıktısı çalışma klasörüne kopyalanmamışsa yedek yol yalnız `~/.codex/generated_images/<o çağrının
  thread'i>/` altında, çağrı başladıktan sonra yazılmış dosyalara bakar. Eski "logdaki en yeni dosya" yolu, paralel
  işlerde başka işin görselini alabiliyordu.
- `auth.json` ve `config.toml`'a dokunulmaz; yalnız `-c model_reasoning_effort="high"` geçilir.
- **Yerleşim kontrolü düzeltildi.** Eski kontrol yalnız kenar korelasyonuna bakıyor ve 25 karonun hepsiyle
  karşılaştırıyordu. Örnekte kabul edilmiş 25 karonun 7'sinde en iyi eşleşmeyi yanlış karoda buluyordu; kalite
  denemesinde de 3 doğru çıktıyı reddetti. "Paralel karışma" diye görülen olayların bir kısmı aslında bu yanlış
  retti. Yeni kontrol çatı maskesi + kenar korelasyonuna bakar, yalnız 8 komşuyla kıyaslar ve marj ≥ 0,3 ister:
  29/29 doğru, marjlar 0,74–1,46.

### Kalite denemesi (4 karo, 2 paralel iş)

- İstem: "highest quality, largest size", reasoning effort high.
- Çıktı boyutu **kontrol edilemiyor**: yine 1254². Görsel aracının boyut veya kalite parametresi CLI'dan açık değil.
- Ayrıntı (yüksek frekans enerjisi) +%20–45; çatı uyumu 0,75–0,78 → 0,79–0,84; yol uyumu aynı.
- Taslağa kayıt her iki sürümde de ≤ 1 px (4 çeyrekte faz korelasyonu). Süre 82–187 s/karo.
- Karar: kalite istemi ve effort high varsayılan.

### Tasarım (Fable)

- **Blok yok, tek bir küresel pencere ızgarası.**
  - Pencere 512 m (1024² px, 0,5 m), adım 384 m, Galata orijininden.
  - Bir G2 karosuyla örtüşen her pencere üretilir.
  - Her L8 karosu kendisiyle örtüşen pencerelerden yumuşak geçişle birleşir; karo kenarı hiçbir zaman üretim
    kenarı olmaz.
  - Renk kilidi (σ 60 px) karo + 256 px pay üzerinde, yalnız karada alınır; deniz rengi kıyıya hale yapmaz.
  - Komşusu G2 olmayan kenarlarda dış 128 px taslağın düşük frekansına iner. Komşu karolar canlı L6 görüntüsünü
    gösterir.
- **Taslaklar:** 2048 m hücre (bir Sentinel L6 karosu) + 64 m pay (`v2_draft.render`).
  - Yollar ve alanlar çekirdek OSM özütünden.
  - Binalar hücre başına bir Overpass sorgusundan (önbellekte).
  - Su 2 m çekirdek rasterından. Çekirdek dışında şimdilik oyunun 32 m maskesi; Boğaz halkasından önce kıyı
    çizgisi poligonlaştırması gerekir.
  - Binalar OSM'den; canlı şehrin Overture boşluk binalarının çatıları boyanmaz.
- **Durum:** pencere başına JSON. Durumlar:
  - `done`
  - `parked`: 3 kapı reddi, en iyisi saklanır; yalnız `--include-parked` ile ve gözle bakıldıktan sonra birleşir.
  - `failed`: 5 denemede görsel gelmedi.
  - `draft`: karası %4'ün altında, çağrı yapılmaz.

  Çökme ya da limit sonrası kaldığı yerden devam eder. `STOP` dosyası yeni iş vermeyi durdurur.
- **Kapılar:**
  - yerleşim (komşular arasında en iyi, marj ≥ 0,3);
  - kayıt ≤ 3 px;
  - yol ≥ 0,85;
  - çatı ≥ 0,55;
  - uydurma çatı ≤ %3.

  Örnekteki 29 çıktının hepsi geçiyor; en dar marjlar çatı 0,56 ve yol 0,886.
- **İş sayısı:** her 20 denemede bir yeniden ayarlanır.
  - Hata ≤ %5 → +1 (en çok 6); > %15 → −1; > %30 → 1.
  - Limit ya da 429 → iş sayısı yarıya iner, 15/30/60/120 dk beklenir, sonra tek bir deneme işiyle sürer.
  - Ret oranı > %50 olursa (≥ 10 denemede) devre kesici durdurur.
- **Kayıt:** `.cache/v2/city/runs.jsonl` deneme başına bir satır, 10 dakikada bir özet (pencere/saat, hata oranı).
  `v2_city.py status` durumu gösterir.

| | karo | pencere | hücre | 3 işle tahmini süre |
|---|---|---|---|---|
| Pilot | 20 | 60 | 8 | ~0,6 sa |
| tarihi_beyoglu_kiyi | 165 | 395 | 29 | ~3,8 sa |
| bogaz | 136 | 398 | 37 | ~3,8 sa |
| marmara_surlar_yesilkoy | 34 | 96 | 12 | ~0,9 sa |
| ltfm_guney | 10 | 37 | 14 | ~0,4 sa |
| ltfj | 39 | 108 | 16 | ~1,0 sa |
| ltba_23 | 20 | 58 | 9 | ~0,6 sa |
| **toplam** | 404 | 1.081 | 107 | ~10 sa |

**Açık işler:**

- Çekirdek dışı su: kıyı çizgisini poligonlaştırmak, oyunun maskesiyle kara ve deniz etiketlemek.
- Çekirdek dışı yollar ve alanlar: hücre başına Overpass sorgusu.
- Motor: `city.json` ile L8 karolarını yüklemek; L7 ve L6 üst karoları G2'den küçültmek, yoksa L7→L8 geçişinde
  renk sıçrar. Telefona birleştirilmiş L7 karo; L8 karolarına bayt bütçesi ve LRU.
- Stil kayması: her ~100 çağrıda 3 kontrol penceresini yeniden üretip Lab istatistiği ve ayrıntıyı kıyaslamak.

### Pilot sonucu (60 pencere, 20 karo; 2026-12-07)

- **Sonuç:** 58 pencere `done`, 2 pencere `draft` (deniz), park ya da başarısız yok. 63 denemenin 58'i geçti, 5'i
  kapıdan döndü (%8); hepsi yeniden denemede geçti.
  - Ret nedenleri: 3 kez çatı (0,47–0,52, park ve kıyı pencerelerinde), 1 kez yol (0,848), 1 kez uydurma çatı (0,044).
- **Hız:** 0,46 sa duvar saati; iş sayısı 3 → 6, hata %0, hiç 429 ya da limit gelmedi.
  - Ortalama 94 s/çağrı; ~125 pencere/sa.
  - Karo başına pencere ~3 → halka içinde ~40 karo/sa (6 işte).
  - Birleştirme 20 karoda 82 s CPU.
- **Dikiş:** karo sınırında ortalama piksel adımı 14,3, karo içinde 13,7 (24 sınır); gözle bakıldığında da sınır
  görünmüyor.
- **Fable değerlendirmesi:** koşullu geçti. Yol ağı, park patikaları, kıyı ve iskele taslağa oturuyor.
  - Risk 1: anıtların jenerik çatıya dönmesi. A grubu anıt maskesi G2'de nötr taş zemin olarak kalıyor; 3B kit
    bunun üstüne oturur. Ancak maske dışındaki büyük kurum yapıları (ör. kampüs) düz beton çatı olarak çiziliyor.
  - Risk 2: çatı kapısı park ve kıyıda gürültülü. Gri ya da düz yapı uydurmasını ölçen bir kapı yok.
  - Risk 3: G2 komşusu olmayan dış kenarlarda 128 px bulanık geçiş bandı kalıyor.
- **Sonraki değişiklikler:**
  - Çatı kapısı yalnız bina oranı ≥ %10 olan pencerelerde uygulanıyor; pilotta bu oranın altında tek pencere var.
  - Anıt maskesi karanın %1'inden fazlasını kaplayan pencereler `review: landmark` alır (`approve --win` ile temizlenir). Yayından önce göz
    onayı gerekir; pilotta 6 pencere.
  - Halka kenarındaki karolar `edge_tiles.json`'a yazılır. Komşu halka bitince yeniden birleştirilir; o zamana kadar
    yayınlanmaz.
  - Denenip bırakılan: açık zeminde açık renkli ve düşük doygunluklu leke ölçümü. Uydurma yapı yerine rıhtım ve
    meydan döşemesini yakaladı. Gri uydurma için şimdilik örnekleme ile göz kontrolü yapılır.

### Bina kaynağı: Geofabrik Türkiye özütü (2026-12-07)

- Overpass, halka 1'in sık dokulu hücrelerinde (ör. 1,−1) 502 ve 504 verdi. Herkese açık bir servise yük
  bindirmemek için yeni hücrelerde artık sorgu atılmıyor.
- Yerine `data/ist/_cache/raw/osm/turkey-latest.osm.pbf` kullanılıyor (656 MB, Geofabrik, MD5 doğrulandı,
  gitignore'da; `terrain_osm.py` de aynı dosyayı kullanır).
- `v2_pbf_buildings.py` dosyayı pyosmium ile okur ve hücre başına `p_cx_cz.json` dosyalarını Overpass `out geom`
  düzeninde yazar. Tam geçiş ~7 dk sürer.
- Doğrulama: hücre (0,0) Overpass dosyasıyla aynı çıktı (2.169 eleman, 17 ilişki, toplam alan 672.567 m²).
- Pilot hücrelerinin Overpass dosyaları (`b_*`) öncelikli kalır; taslakları zaten bunlardan üretildi.

### Halka 1 sonucu: tarihi_beyoglu_kiyi (2026-12-07)

- **Pencereler:** 395 pencerenin 381'i `done`, 14'ü `draft` (13 deniz + 1 elle reddedilen).
- **Denemeler:** 361 denemenin 319'u geçti, 42'si kapıdan döndü (%12). Hata %0, hiç 429 ya da limit gelmedi.
- **Süre ve hız:** ortalama 86 s/çağrı. 4–6 paralel işle saatte ~130–195 pencere.
- **Park edilen 5 pencere** gözle incelendi:
  - (13,13): binası yok; hizalama ölçümü kıyı kenarından anlamsız bir kayma (255 px) çıkardı → kapı düzeltmesi, onaylandı.
  - (−10,9): çekirdek dışındaki 32 m su maskesi kademeli; çıktı kıyıyı doğal çizmiş → onaylandı.
  - (−4,−5) ve (9,0): OSM'de eksik binalar makul çatılarla dolmuş → onaylandı.
  - (7,5): ızgara yollu boş liman/dolgu alanına bütün bir mahalle uydurulmuş → taslak kaldı. İleride liman tarifiyle
    yeniden denenebilir.
- **Kapı değişiklikleri:**
  - Bina + yol payı %3'ün altındaki pencerelerde hizalama kapısı atlanıyor.
  - Bina oranı %20'nin altındaki bir pencere iki kez yalnız uydurma çatı yüzünden dönerse 3. denemeye girmeden park
    edilir; OSM boşluklarını yeni deneme düzeltmez.
  - `gates()` artık hangi kapının düştüğünü yazıyor (`fail`).
- **Anıt pencereleri:** 18 pencere `review` bekliyor.

### Kıyı ve taban katmanları: halka 1 yeniden üretimi (2026-12-08)

- **Su:** 8 km çekirdeğin dışındaki su artık OSM coastline'dan geliyor (`v2_pbf_water.py`, Geofabrik PBF); oyunun 32 m
  maskesi kullanılmıyor. Kıyı çizgileri birleştirilip çokgenleştiriliyor; yüzleri sol/sağ normal oyları sınıflandırıyor.
  Göller (≥400 m²) ekleniyor, iskeleler çıkarılıyor.
  - 2 m'lik çekirdek rasterine göre piksellerin %0,09'u farklı; kıyı kayması medyan 0 m, p99 2,8 m.
- **Yol, demiryolu, alan:** `osm_core.json` (tek Overpass sorgusu) yalnız çekirdek kutuyu kapsıyordu. Bu yüzden çekirdek
  dışı hücrelerin taslakları yolsuz ya da eksik yollu çizildi ve yol kapısı boşuna geçti. Halka 1'in batı ve güney
  kenarı ile halka 2'nin neredeyse tamamı etkilendi.
  - `v2_pbf_osm.py` aynı seçimi PBF'ten `o_<cx>_<cz>.json` olarak çıkarıyor.
  - Çekirdekteki 0,0 hücresinde anahtar başına sayılar, uzunluk/alanlar ve relation etiketleri `osm_core.json` ile
    birebir aynı.
- **Damga:** her çekirdek dışı hücre `water.json` içinde `<su sürümü>:<wkb sha1>+<OSM_SRC>` taşıyor. Her pencere de
  kendi üretildiği damgayı (`st['water']`) taşıyor.
  - Damgası eskiyen hücreyi yalnız `draft` komutu yeniden çiziyor; eski taslak `cell_old/<damga>/` altında saklanıyor.
  - `run`, `assemble` ve `load_cell` eskimiş hücreyi reddediyor. `assemble` başka damgayla üretilmiş pencereyi de
    reddediyor.
- **`v2_rewater.py`:** her pencereyi kendi üretildiği taslakla karşılaştırıyor.
  - Bakılan katmanlar: su (%0,5 piksel ya da 8 m bant), yol, çizilen alan sınıfları.
  - Değişenler `pending`'e dönüyor; eski kayıt `prev` alanında, çıktı görüntüleri hiç üzerine yazılmıyor.
- **Halka 1 sonucu:**
  - Sıfırlananlar: suda 63 pencere (kıyı bandı 20–56 m kaymıştı); yol ve alan tarafında 117 pencere (yol pikseli farkı
    %6–27, hepsi çekirdek dışında).
  - Yeniden üretilen 169 pencerede retlerin çoğu düşük örtülü uydurma çatı ve su ağırlıklı pencerelerde hizalama.
  - Son durum: 381 `done` (3'ü insan onaylı), 14 `draft`.
- **Park edilen pencereler** (gözle incelendi, `review/parked_ring1.jpg`; kullanıcı onayı 2026-12-08):
  - (−12,7): yeni taslağa sadık; birkaç küçük uydurma yapı var → onaylandı.
  - (11,13): neredeyse tamamı su; hizalama kapısı yanıldı → onaylandı.
  - (13,13): marina taslağa sadık. Önceki onaylı sürüm 32 m kıyıyla üretilmişti → onaylandı.
  - (7,5): liman dolgusuna uydurma mahalle → `draft` kaldı. Liman/dolgu istemiyle yeniden denenecek.
- **Halka 2 (bogaz) ilk gözlem:** retlerin hepsi uydurma çatı; bunlar ormanlık sırtlarda ve yalı/villa alanlarında,
  bina oranı %15'in altında. Düşük örtü kuralı bu pencereleri iki retten sonra park ediyor.

### Halka 2 sonucu: bogaz (2026-12-08)

- **Üretim:** 136 karo, 398 pencere. Son çalışma 6 paralel işle 0,9 saat sürdü: 219 deneme, 165 `ok`, hata oranı %0,5.
  - Durum: 352 `done`, 37 `parked`, 9 `draft` (karası %4’ün altında kalan, deniz sayılan pencereler: sonuç olarak taslak kalıyor, Codex çağrısı yapılmıyor).
- **Park edilen 37 pencere** (`review/parked_ring2_overview.jpg`, `parked_ring2_p1–p4.jpg`):
  - En iyi denemede 35 pencere uydurma çatı kapısına takıldı (32’si yalnız bu kapıya). Bina oranı medyanı 0,066, en yüksek 0,17; bunlar
    seyrek yamaç evleri ve sırt yerleşimleri.
  - Kullanıcı onayı (2026-12-08): 33'ü `done` yapıldı; pencere kaydında `human.decision = 'approve parked'`.
  - `parked` bırakılan 4 pencere (`human.decision = 'hold parked'`), ileride yeniden denenecek:
    - (15,−30): taslakta olmayan kıyı ve mahalle uydurulmuş.
    - (19,−27): tamamen deniz olan taslağa kara eklenmiş.
    - (22,−19) ve (16,−30): sokak ızgarasına sık mahalle doldurulmuş (uydurma %23 / %17); doğrulanmadan onaylanmıyor.
- **Birleştirme:** 132 karo birleştirildi. Bekletilen pencereler yüzünden 4 karo bekliyor: (12,−23), (14,−21),
  (16,−15), (16,−14).
  - Halka 1'in kenar karoları (−10,5), (−9,4), (−8,5), (4,−5) komşuları tamamlanınca yeniden birleştirildi.
  - `edge_tiles.json` artık yalnız bekleyen 4 karoya komşu halka 2 karolarını tutuyor.
  - Mozaikler: `review/mosaic_ring2.jpg`, halka 1 ve 2 birlikte `review/mosaic_ring12.jpg`.

### Halka 3–6 sonucu: ltfj, marmara_surlar_yesilkoy, ltba_23, ltfm_guney (2026-12-08)

- **Havalimanı taslakları önce:** aerodrome içi kuru çim, pist/taksi yolu/apron kaplaması, askerî alan maskesi ve
  `invented_open` kapısı (5d74406). Değişiklikten etkilenen 5 hücre `draft --redraw … --tag airfield1` ile yeniden çizildi;
  fotoğraf katmanı değişmedi.
- **Üretim:** 6 paralel iş. LTFJ 39 karo / 108 pencere, Marmara 34 / 96, LTBA 23 20 / 58, LTFM güney 10 / 37.
  - LTFM güney iki çalışmada devre kesiciye takıldı (42 denemede 22 ret, sonra 15'te 10). Taslağı bulanık / boş açık
    alanlar; yeniden çalıştırma durduruldu, kalan pencereler insan bakışına bırakıldı.
- **Park edilen pencereler** (`review/parked_{ltfj,marmara_surlar_yesilkoy,ltba_23,ltfm_guney}.jpg`). Ölçüt: taslakta olmayan
  mahalle, kıyı/su ya da yapı uyduruluyorsa tut; yalnız `placed` ya da hafif uydurma (birkaç ev, doku) ise onay. Öneriler
  Fable ile çapraz kontrol edildi.
  - Kullanıcı onayı (2026-12-08): 39 park + bekleyen 2 pencere (-27,−69), (−26,−66) `done`
    (`human.decision = 'approve parked'`). Bekleyen ikisi `water` damgası olmadan kalmıştı (damga yalnız `pending` dışı
    durumlarda yazılıyor); aynı günkü su kimliğiyle damgalandı.
  - `parked` bırakılan 8 pencere (`human.decision = 'hold parked'`), ileride yeniden denenecek:
    - (69,40), (69,42): boş sokak bloklarına yoğun konut dolduruluyor.
    - (70,40): taslakta kara olan yere deniz ve yoğun konut.
    - (−27,14): düz dolgu şeridi kayalık kıyıya dönüşüyor.
    - (−28,−66): taslakta olmayan bütün bir mahalle.
    - (−59,−65), (−58,−66), (−58,−65): askerî alanda uydurma yapı; gerçek askerî alanda yapı uydurulmuyor.
- **Birleştirme:** LTFJ 37/39, Marmara 32/34, LTBA 23 20/20, LTFM güney 8/10 karo. Bekleyen 6 karo: (51,31), (52,30),
  (−21,10), (−20,10), (−44,−49), (−21,−50). Mozaikler `review/mosaic_{ring}.jpg`.

## Tutulan pencerelerin yeniden denenmesi ve LTFM adaları (2026-12-08 akşam)

- **Yeniden deneme:** askerî olmayan 9 tutulan pencere `pending`'e döndürüldü; eski kayıt `prev` listesinde, kapılar
  aynı. İki çalışma yapıldı (ilkinde devre kesici 12 denemede 10 ret ile durdu; set zaten zor pencerelerden oluşuyor).
  - Kapıdan geçen 4 pencereye gözle bakıldı (`review/retry_held_done.jpg`):
    - (16,−30), (69,40), (70,40): taslağa sadık, deniz ya da yoğun konut uydurulmamış → `done`
      (`human.decision = 'approve retry'`).
    - (−27,14): kapıdan geçti ama alttaki düz dolgu şeridi yine kayalık araziye dönüyor → yeniden `parked`.
  - Yine park olan 5 pencere: (15,−30), (19,−27), (22,−19), (69,42), (−28,−66).
  - Askerî (−59,−65), (−58,−66), (−58,−65) denenmedi, tutulmaya devam ediyor.
- **LTFM güney adaları** (`review/ltfm_islands.jpg`; sol şimdiki birleştirme, sağ önizleme). Öneri, Fable onaylı:
  - (−44,−49) tek kare: G2'den çıkar, taslak kalsın. 4 penceresinin 3'ü askerî; tek pencereyle önizleme taslağın
    ortasında sert bir dikdörtgen yama veriyor.
  - (−44,−40)+(−43,−40) ikilisi ve 4'lü grup: olduğu gibi kalsın. Kenarlar temiz sönüyor; yalnız çatı yoğunluğu sıçraması var.
  - 3'lü grup (−21,−51), (−21,−50), (−20,−50): (−28,−66) geçerse tamamla. Geçmezse köy kare köşesinde ikiye bölünüyor;
    o durumda grubu bırakmak ya da yeniden bakmak gerekiyor.
  - Fable notu: üst karede G2 ormanı taslağın koyu örtüsünden açık tonlu, ormanın içinde soluk kare gibi duruyor.
    Kenar sönümü bunu gizlemiyor; kare boyunca taslağın alçak frekansına ton eşleme gerekiyor (ileriki iş).
- **Birleştirme (yeniden deneme sonrası):** Boğaz 132/136, LTFJ 38/39 karo. Bekleyenler: (51,31) ← (69,42);
  (12,−23) ← (15,−30); (14,−21) ← (19,−27); (16,−15), (16,−14) ← (22,−19).
