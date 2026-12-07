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

### G2 bölgeleri ve karo sayısı (tahmin; aşama 1 kesinleştirir)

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
