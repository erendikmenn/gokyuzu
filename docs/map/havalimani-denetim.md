# İstanbul havalimanları pist geometrisi denetimi (LTFM, LTFJ, LTBA)

Tarih: 2026-12-08. Dal: `feature/apt-denetim` (taban `aa36b0f`). Denetlenen dosya: `data/ist/runways.json`
(`tools/geo/airports_runways.py`, son değişiklik `b61ca63`). Betik: `tools/geo/airports_audit.py`.

**Bu rapor denetim anında yalnızca öneriydi** (uygulananlar: "Uygulama durumu"). Aşağıdaki düzeltmeler danışman
onayı ister; `runways.json` veya yaklaşma sabitleri değişirse Rust oturumuna haber verilmeli
(`rust/gokyuzu-parity/tests/assist_runways.rs`, `rust/gokyuzu-wasm/src/route.rs`,
`rust/gokyuzu-fdm/src/nav/route.rs` ve `rust/gokyuzu-fdm/src/autopilot.rs` bu dosyayı / bu sabitleri kullanıyor).

## Yöntem

```
GEO_REGION=ist .venv/bin/python tools/geo/airports_audit.py [--md çıktı.md] [--osm-refresh]
```

Kaynaklar (hepsi gitignore'lu `data/ist/_cache/audit/` altında önbellekte):

1. **AIP Türkiye AD 2** (DHMİ, `https://www.dhmi.gov.tr/AIPDocuments/LT_AD_2_<ICAO>_en.pdf`, 2026-12-08'de
   indirildi): AD 2.12 (THR koordinatı, true bearing, boyut, THR / TDZ irtifası, kaydırılmış eşik), AD 2.13 (TORA /
   LDA), AD 2.14 (ALS, PAPI), AD 2.19 (ILS kategori, GP açısı, RDH, LLZ / GP anten yerleri). Sayılar betikte
   (`AIP`) elle aktarıldı; betik her THR / LLZ / GP koordinat dizgisinin `pdftotext` çıktısında birebir geçtiğini
   denetler (geçti).
2. **OpenStreetMap** `aeroway=runway` yolları: Geofabrik `turkey-latest.osm.pbf` (pyosmium, tek geçiş ~12 s),
   `osm_runways.json` olarak önbellekte.
3. **OurAirports** `runways.csv` (kamu malı).
4. **Oyunun yaklaşma / ışık modeli**: `src/flight/fixedwing-autopilot.js` (`GS_ANGLE = 3°`, `AIM_DIST = 300 m`),
   `src/flight/assist.js` (`TAN_GS`, `AIM`), Rust `gokyuzu-fdm/src/autopilot.rs` (`GS_ANGLE`, `AIM_DIST`,
   `runway_ends_from_json`) ve `nav/route.rs` (`gs_tan()` 3°, `AIM` 300 m; `claude/fdm-wasm-adapter` dalı
   `26256aa`'dan okundu); `tools/geo/airports_build.py` (PAPI birimleri 3.5 / 3.17 / 2.83 / 2.5° = 3.0° süzülüş,
   hep sol, THR + 330 m; ALS türleri `build_ltfm / build_ltfj / build_ltba`).

Toleranslar: THR konumu ≤ 5 m, uzunluk ≤ 10 m, genişlik birebir, true rota ≤ 0.1°, THR irtifası ≤ 0.5 m. Mesafeler
WGS84 jeodezik; oyunun `length` alanı UTM ızgara uzunluğudur (İstanbul'da ölçek ≈ 0.99985, 4 km'de −0.6 m), tablolar
uçlar arası jeodezik uzunluğu kullanır. Oyun THR'si = kaplama ucu + `displaced` (pist yönünde). AIP'de yalnız ft
verilen irtifalar ±0.15 m yuvarlama taşır.

## Özet

- **Geometri temiz.** 18 pist ucunun hepsinde THR konumu AIP'ye ≤ 0.07 m, uzunluk ≤ 0.7 m, genişlik birebir,
  true rota ≤ 0.031°, THR irtifası ≤ 0.10 m. `runways.json` için geometri düzeltmesi önerilmiyor.
- **LTBA 05/23 çelişkisi çözüldü: `runways.json` doğru, `CONTRACTS-IST.md` §6.A eskimiş.** AIP AD 2.12: 2580 × 60 m,
  "130 M displaced THR for RWY 05"; AD 2.13: 05 TORA 2580 / LDA 2450, 23 TORA 2580 / LDA 2580. AIP THR'leri arası
  2449.7 m = LDA 05, yani 23'te kaydırma yok. Oyun: 2579.8 m, 05'te 130 m. §6.A'daki 2717 m ve 209 / 61 m, `b61ca63`
  öncesi OSM geometrisinden kalma: OSM ana yolu (2447.3 m) AIP THR'lerine 1.3 / 3.7 m oturuyor, uçlarındaki
  `runway=displaced_threshold` parçaları (05: 208.7 m, 23: 61.4 m) AIP'deki kaydırılmış eşikle değil, eşik
  önündeki kaplamayla (blast pad; AIP CWY 05 60 m, 23 80 m, SWY yok) uyuşuyor: 2447.3 + 208.7 + 61.4 = 2717.4.
  OurAirports da farklı (2589 m, 05'te 145.7 m): AIP esas alınmalı.
- **Asıl sapmalar yaklaşma / ışıkta:** oyun her uçta 3° süzülüş ve 3° PAPI kullanıyor; AIP'ye göre LTFJ 06L, 24R,
  24L'de ILS GP ve PAPI **3.5°**, LTBA 23'te **3.2°**; LTBA 05'te PAPI **sağda** (oyun sol). ALS türleri de birkaç
  uçta AIP'den farklı (aşağıda).

## Uygulama durumu (2026-12-08, `feature/apt-denetim`)

Tablolar ve öneriler denetim anının oyununu anlatır; danışman onayından sonra uygulananlar:

- **#1–#4** `data/ist/runways.json` uçlarına `glideslope`: LTFJ 06L / 24R / 24L 3.5, LTBA 23 3.2 (yalnız bu dört alan;
  `tools/geo/airports_runways.py` `GLIDESLOPE`). JS `runwayEnds()` `gs` / `gsTan` / `gsDeg`: bu dalda `a1d87da`
  (40af5d3 / 1f6d3f6 öbür daldaki JS karşılıkları); Rust `claude/fdm-wasm-adapter` `d47cd34` / `edaa397`. Kural tek
  yerde: `endGlideslopeDeg` (`fixedwing-autopilot.js`; `nav.js` `ilsFor` ve `missions/ist/catalog.js` onu çağırır):
  yalnız sayı, sonlu ve 2.5–4.5, yoksa 3. PAPI birimleri ucun açısından: 3.5° → 4.0 / 3.67 / 3.33 / 3.0, 3.2° → 3.7 /
  3.37 / 3.03 / 2.7 (`airports_build.py` `end_glideslope` aynı kural; `"3.5"` dizgesi / boolean artık 3°).
- **GPWS Mode 5** (`src/audio/index.js` `computeIls`): GS sapması sabit 3°'ye göre ölçülüyordu; 3.5° uçlarda yol
  üstünde +1.43 nokta, "GLIDESLOPE" ancak gerçek yolun ~2.8 nokta altında. Artık `glideslopeDots()` ucun kendi
  açısıyla, ILS ibresiyle aynı ölçekte (1 nokta = 0.35° × gp / 3); 3° uçlarda eski `(θ − 3) / 0.35` ile bit-birebir
  (`tests/nav.test.mjs`).
- **#5** LTBA 05 PAPI ve GP direği sağda. **GP direği tarafı** AIP AD 2.19'dan: LTFM 34L / 35R / 18, LTFJ 24R / 24L,
  LTBA 23 solda (`gp_side`); diğerleri varsayılan (PAPI'nin karşısı = sağ) zaten AIP ile aynı.
- **#6** LTFJ 24L ALSF-2. **#7** LTBA 23 ALSF-2, 420 m'de kesik (`als_len`): istasyonlar 1300 ft = 396 m'ye kadar,
  flaşörler 305–396 m (AIP: 420 m, son 120 m flaşlı). `als_len` en yakın istasyona yuvarlanmıyor (420 → 427 m daha
  yakın olurdu, ama aynı kural LTFJ 06R'nin 720 m'sinde 2400 ft = 731.5 m istasyonunu geri getirirdi).
- **#8** LTFM 16L / 34R / 17R / 35L: TDZ, merkez hattı ışığı (`cl: False`, pist düzeyinde), ALSF-2 yan sıraları ve
  LOC / GP direkleri yok; ALS ve flaşörleri duruyor (flaşörler düşük öncelik, dokunulmadı). `src/avionics/nav.js`
  `ilsFor` bu pistlerde hâlâ ILS verir (ayrı davranış değişikliği, açık). LTFJ 24R TDZ yok (AIP "-").
- **#10** LTFJ 06R ALS 720 m'de kesik; LTBA 05 780 m (çizilen ALSF-2 zaten 731.5 m). **#11** §6.A düzeltildi.
  **#9** (Calvert) ertelendi.
- PAPI ↔ MEHT (AIP AD 2.14; PAPI'nin THR'den uzaklığı yayımlanmıyor): oyun PAPI'yi THR + 330 m'ye, 0.9 m yüksekliğe
  koyuyor; ortadaki yeşil-yol (2 beyaz / 2 kırmızı) göz yüksekliği THR üstünde 330·tan(a) + 0.9 m: LTBA 05 (3.0°)
  59.7 ft (MEHT 65 ft), LTBA 23 (3.2°) 63.5 ft (MEHT 66 ft), LTFJ 3.5° uçları 69.2 ft (MEHT yayımlanmamış).
  **Düzeltme:** önceki sürüm buradan PAPI mesafesini merkez açıyla (a) türetip ~344–361 m demişti; MEHT yol-üstü
  sektörün alt sınırındaki göz yüksekliğidir (B birimi ≈ a − 0.17°), bununla `(MEHT − birim yüksekliği 0.7–0.9 m) /
  tan(a − 0.17°)`: LTBA 05 ~382–387 m, LTBA 23 ~361–367 m. Oyunun 330 m'si **bilinçli olarak değişmiyor**: oyunun
  süzülüş yolu THR + 300 m'deki nişan noktasına iniyor (`AIM_DIST`), PAPI'nin 2 / 2'si o yolla çakışsın diye birimler
  nişan noktasının hemen ötesinde; AIP mesafesine taşımak yolu PAPI'den ayırırdı.
- Denetim: `tools/geo/airports_papi_check.py` (PAPI açıları ve 2 beyaz / 2 kırmızı — yokuşlu pistte 1 km'de yalnız 1
  ya da 2 beyaz kabul —, PAPI tarafı üretilen birimlerden ve GP direği tarafı üretilen `glideslope` yapısından AIP'ye
  karşı, LTBA 23 ALS, LTFM yedek pist ışıkları), `tests/nav.test.mjs` (LTFJ 24L 3.5° yolunda ILS GS ibresi ~0, PAPI
  2 / 2, GPWS GS noktası ~0).
- Yeni bulgu (değiştirilmedi): PAPI mesafesi pist eğimine göre düzeltilmiyor. LTFM'nin kuzey uçları (16L, 16R, 17L,
  17R, 18) ~%0.9 yokuşa iniyor; THR + 330 m'deki birimler THR'den ~3 m yüksekte kalıyor ve 3° süzülüş yolunda 1 km
  kala 1 beyaz / 3 kırmızı (hafif alçak) görünüyor; 2–8 km'de 2 / 2. Gerçekte PAPI, ILS ile çakışacak biçimde eğime
  göre konumlanır; istenirse `papi_s` eğimden türetilebilir.

## Sapma listesi ve öneriler

| # | Yer | Sapma | Öneri | Kaynak | Etkilenen |
|---|---|---|---|---|---|
| 1 | LTFJ 06L, 24R, 24L | ILS GP 3.5° (RDH 57 / 56 / 55 ft), oyun 3.0° | `runways.json` ucuna isteğe bağlı `glideslope` (derece) alanı; JS (`fixedwing-autopilot.js`, `assist.js`, `missions/util.js`, `missions/ist/catalog.js`, `ui/assist-hud.js`, `missions/ff-runtime.js`) ve Rust (`autopilot.rs` `approach_geometry`, `nav/route.rs` `gs_alt_at`) sabit 3° yerine uç değerini okusun, yoksa 3° | AIP AD 2.19 LTFJ (AMDT 08/26) | JS + Rust paritesi (`assist_runways.rs` yalnız pist seçimini sınar; GP alanı onu bozmaz ama parity yaklaşma testleri güncellenmeli) |
| 2 | LTBA 23 | ILS GP 3.2° (RDH 57 ft), oyun 3.0° | #1 ile aynı alan: 3.2 | AIP AD 2.19 LTBA | aynı |
| 3 | LTFJ 06L, 24R, 24L | PAPI 3.5°, oyun 3.0° (birimler 3.5/3.17/2.83/2.5) | `airports_build.py` uç yapılandırmasına `papi_angle`; birimler açı + (0.5, 0.17, −0.17, −0.5): 3.5° için 4.0/3.67/3.33/3.0 | AIP AD 2.14 LTFJ (AMDT 11/24) | `assets/ist/airports/ltfj.*` yeniden üretimi |
| 4 | LTBA 23 | PAPI 3.2°, oyun 3.0° | `papi_angle: 3.2` (3.7/3.37/3.03/2.7) | AIP AD 2.14 LTBA | `ltba.*` |
| 5 | LTBA 05 | PAPI sağda (MEHT 65 ft), oyun solda | `cfg['ends']['05']['papi'] = 'R'` (GP direği o zaman kurala göre sola geçer; AIP GP anteni zaten +121 m = sağda, aşağıya bkz.) | AIP AD 2.14 LTBA | `ltba.*` |
| 6 | LTFJ 24L | ALS AIP: barrette CAT II/III 900 m; oyun MALSR (CAT I, ~730 m) | `als: 'ALSF2'` | AIP AD 2.14 LTFJ | `ltfj.*` |
| 7 | LTBA 23 | ALS AIP: barrette CAT II 420 m (120 m flaşlı); oyun MALSR (~730 m) | MALSR'yi 420 m'de kesen kısa bir tür (veya `als_len`) ; en azından 23 önündeki ışıklar 420 m'yi geçmesin | AIP AD 2.14 LTBA | `ltba.*`, çalışma zamanı ALS çizimi |
| 8 | LTFM 16L, 34R, 17R, 35L | ALS AIP: barrette CAT I 900 m (yan sıra / TDZ / CL yok); oyun ALSF2 (CAT II/III yan kırmızı sıralar) ve `tdz: True` | bu dört uçta yan sıralar ve TDZ ışıkları kapalı (AIP AD 2.14: TDZ "-", RCL "-") | AIP AD 2.14 LTFM | `ltfm.*` |
| 9 | LTFM 18, 36 | ALS AIP: Calvert CAT III 900 m; oyun ALSF2 (barrette) | Calvert çaprazları (150 m arayla yatay çubuklar) eklenirse; düşük öncelik | AIP AD 2.14 LTFM | `ltfm.*` |
| 10 | LTFJ 06R / LTBA 05 | ALS boyu AIP 720 m / 780 m, oyun ALSF2 900 m | ALS boyunu uca göre kısalt (`als_len`) | AIP AD 2.14 | `ltfj.*`, `ltba.*` |
| 11 | `CONTRACTS-IST.md` §6.A | "LTBA 05/23 2717 m … `displaced` 209 / 61 m" ve LTFM "3749 / 3749 / 4095 / 4100 / 3037 m" eski OSM değerleri | metni `runways.json` ile eşle: LTBA 2580 m, 05'te 130 m kaydırılmış eşik (LDA 2450), 23'te yok; LTFM 3750 / 3750 / 4100 / 4100 / 3060 m + 09 2820 m (yalnız kalkış) | AIP AD 2.12 / 2.13; `b61ca63` | yalnız belge |
| 12 | `tools/geo/airports_runways.py` | Güncel PBF'de LTFM 09 `ref=09` (construction yok): `airports_fetch.py` + `airports_runways.py` yeniden çalıştırılırsa `09` AIP anahtarı `09/27` ile eşleşmez, OSM dalına düşer ve `ident_nums('09')` (tek parçalı ref) ValueError verir | OSM `ref` eşlemesini ayrı uçlara da baktır (`ref in aip or any(ref in k.split('/') for k in aip)` → atla) | OSM way 1537639378 | yalnız üretim betiği; çıktı değişmez |

Önem sırası: 1–2 (otopilot / asistan süzülüş yolu AIP'den 0.5° = 3 NM'de ~50 m alçakta uçurur, PAPI ile birlikte
düzelmezse oyuncu "4 beyaz / 4 kırmızı" ile oyunun süzülüşü arasında çelişki görür; 1 ve 3 birlikte yapılmalı),
5, 6, 3–4, sonra ışık ayrıntıları 7–10. #11 belge düzeltmesidir, onay dışında risksizdir.

## Oyunun yaklaşma verisi ve AIP

- Yaklaşma noktaları (IF / FAF / THR) yayımlanmış usullerden değil, geometriden türetiliyor: `nav/route.rs`
  `build_approach` IF'yi 8 NM (airliner) / 6 NM (fighter) civarında araziye göre, FAF irtifasını 3° süzülüş
  (`gs_alt_at = THR irtifası + (d + 300 m)·tan 3°`) üzerinden 100 ft'e yuvarlayarak koyuyor; uç `elevation` ve
  `displaced` `runways.json`'dan (`runway_ends_from_json`: THR = kaplama ucu + displaced, nişan THR + 300 m).
  Geometri AIP'ye oturduğu için THR, rota ve irtifa girdileri doğru; çelişki yalnız sabit 3° açıda (#1, #2).
- Nişan noktası: oyun THR + 300 m. AIP RDH'den: 3° / 55 ft → 320 m, 3.5° / 55–57 ft → 274–284 m, 3.2° / 57 ft →
  311 m, LTBA 05 3° / 57 ft → 332 m. Fark ≤ 32 m (tolerans tanımı yok; bilgi). Uca özel GP açısı eklenirse nişan
  `RDH / tan(GP)` ile türetilebilir.
- `BACKUP_RUNWAYS` (`LTFM 16L / 34R / 17R / 35L`, `src/flight/assist.js`, `src/missions/ist/catalog.js`) AIP ile
  tutarlı: bu dört ucun AD 2.19'da ILS'i yok (barrette CAT I ALS'leri var).
- LTFM 09 `departureOnly` / `landing: false` AIP AD 2.20 ("RWY 09 shall only be used for departures") ve AD 2.13
  (LDA "-") ile tutarlı; ALS / PAPI / THR ışığı yok, oyun da koymuyor.
- GP / LLZ anten yerleri (görsel): oyun GP direğini THR + 300 m'ye, PAPI'nin karşı tarafına (sağ, kenardan 120 m)
  koyuyor. AIP'de GP anteni THR'den 246–368 m ileride, merkez hattından ±101–144 m; taraf uçtan uca değişiyor (ör.
  LTFM 34L, 35R, 18, LTFJ 24R, 24L, LTBA 23 solda). LLZ AIP'de karşı kaplama ucunun 315–320 m (LTFM, LTFJ 06R), 340–386 m (LTFJ 24R / 06L) ve 147–192 m (LTBA)
  ötesinde; oyun hep 300 m (görsel, düşük öncelik). İstenirse direk yerleri AIP koordinatından alınabilir (düşük öncelik).

## Açık kalanlar / doğrulanamayanlar

- **LTFJ 06L LDA 2910 m** (TORA 3000): AIP'de 06L için kaydırılmış eşik yok, THR–THR 2999.8 m. Fark (90 m)
  AIP'de açıklanmıyor (AD 2.13 "Remarks" sütunundaki metin TWY A11 ile ilgili). Oyun LDA kullanmıyor; geometri
  değişikliği önerilmiyor. NOTAM / AIP SUP ile doğrulanmalı.
- **LTFM 27** ucu AIP'de yok (yalnız kalkış pisti, uç koordinatı yayımlanmamış). Oyun ucu THR + 089.15° · 2820 m
  ile hesaplıyor; OurAirports ucu 8.6 m farklı. Uzak uç irtifası da yayımlanmamış (eğim %0.04 → oyun 274 ft).
- **PAPI tarafı** LTFM 16R/34L/16L/34R/17R/35L/17L/35R ve LTFJ 06L/24R için AIP'de yazmıyor (oyun sol). MEHT
  (LTFM 64 ft, LTFJ yok, LTBA 65 / 66 ft) var ama PAPI'nin THR'den uzaklığı yayımlanmıyor: oyunun 330 m'si
  doğrulanamadı.
- **Yayımlanmış aletli yaklaşma usulleri** (AD 2.24 harita PDF'leri: IF/FAF konum ve irtifaları, MDA/DA) bu
  denetimde okunmadı; oyunun türettiği IF/FAF irtifaları usullerle karşılaştırılmadı.
- **ALS ayrıntıları**: AIP yalnız tür / boy / kategori veriyor; çubuk aralıkları ve flaşlı bölüm çizim
  ayrıntısıyla doğrulanamaz (ADC / AD 2.24 haritaları gerekir).
- **Oyunun ALS / PAPI çıktısı** `assets/ist/airports/` (gitignore'lu, bu worktree'de yok) okunarak değil,
  `airports_build.py` yapılandırmasından denetlendi.
- OSM: LTFM 18/36 OSM'de 3037 m (uçlar AIP'den 10.5 / 12.4 m kısa; OSM eski). LTFM 09 OSM'de artık
  `ref=09`, `construction` etiketi yok, 2908 m (uçlar oyundan 57 / 32 m dışarıda: blast pad dahil çizilmiş olmalı). OurAirports: LTFJ 06L / 24R uçları AIP'den 16.5 / 20.9 m, LTFJ 06R / 24L irtifası
  289 ft (AIP 270 / 308 ft, `airports_runways.py`'de zaten not edilmiş), LTBA 05 145.7 m kaydırma / 2589 m. Bunlar
  oyunu etkilemiyor (oyun AIP'yi kullanıyor), yalnız kaynak kalitesi notu.

## Tablolar (betik çıktısı)

Birinci tablo geometri (oyun ↔ AIP), ikinci tablo ışık / yaklaşma (GP anteni: THR'den ileri, sağ +), üçüncü tablo
üçüncü taraf kaynaklar (OSM kaplama ucu = ana yol + `displaced_threshold` parçası).

### LTFM

Kaynak: AIP AD 2 LTFM: AD 2.12 AIRAC AMDT 11/26, AD 2.13 AMDT 08/26, AD 2.14 AMDT 06/20 + s.12 (29 OCT 26), AD 2.19 AMDT 02/24

| Uç | THR farkı (m) | Uzunluk oyun / AIP (m) | Δ (m) | Genişlik oyun / AIP | Rota oyun / AIP (° true) | Δ (°) | THR irt. oyun / AIP (m) | Δ (m) | Kayd. eşik oyun / AIP (m) | AIP THR–THR (m) | TORA / LDA (AIP) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 34R | 0.00 ✓ | 3749.3 / 3750 | -0.7 ✓ | 45 / 45 ✓ | 359.15 / 359.15 | -0.004 ✓ | 99.1 / 99.1 | +0.04 ✓ | 0 / 0 ✓ | 3749.3 | 3750 / 3750 |
| 16L | 0.06 ✓ | 3749.3 / 3750 | -0.7 ✓ | 45 / 45 ✓ | 179.15 / 179.15 | -0.004 ✓ | 66.4 / 66.5 | -0.05 ✓ | 0 / 0 ✓ | 3749.3 | 3750 / 3750 |
| 34L | 0.05 ✓ | 3749.3 / 3750 | -0.7 ✓ | 60 / 60 ✓ | 359.15 / 359.15 | -0.003 ✓ | 99.1 / 99.1 | +0.04 ✓ | 0 / 0 ✓ | 3749.3 | 3750 / 3750 |
| 16R | 0.03 ✓ | 3749.3 / 3750 | -0.7 ✓ | 60 / 60 ✓ | 179.15 / 179.15 | -0.003 ✓ | 66.8 / 66.8 | +0.05 ✓ | 0 / 0 ✓ | 3749.3 | 3750 / 3750 |
| 35R | 0.02 ✓ | 4099.5 / 4100 | -0.5 ✓ | 60 / 60 ✓ | 359.16 / 359.15 | +0.011 ✓ | 94.5 / 94.5 | +0.01 ✓ | 0 / 0 ✓ | 4099.5 | 4100 / 4100 |
| 17L | 0.07 ✓ | 4099.5 / 4100 | -0.5 ✓ | 60 / 60 ✓ | 179.16 / 179.15 | +0.010 ✓ | 61.6 / 61.6 | +0.03 ✓ | 0 / 0 ✓ | 4099.5 | 4100 / 4100 |
| 35L | 0.06 ✓ | 4099.5 / 4100 | -0.5 ✓ | 45 / 45 ✓ | 359.16 / 359.15 | +0.007 ✓ | 94.5 / 94.5 | +0.01 ✓ | 0 / 0 ✓ | 4099.5 | 4100 / 4100 |
| 17R | 0.03 ✓ | 4099.5 / 4100 | -0.5 ✓ | 45 / 45 ✓ | 179.16 / 179.15 | +0.007 ✓ | 61.6 / 61.6 | +0.03 ✓ | 0 / 0 ✓ | 4099.5 | 4100 / 4100 |
| 36 | 0.05 ✓ | 3059.8 / 3060 | -0.2 ✓ | 45 / 45 ✓ | 359.18 / 359.15 | +0.031 ✓ | 94.2 / 94.2 | +0.02 ✓ | 0 / 0 ✓ | 3059.7 | 3060 / 3060 |
| 18 | 0.04 ✓ | 3059.8 / 3060 | -0.2 ✓ | 45 / 45 ✓ | 179.18 / 179.15 | +0.031 ✓ | 67.4 / 67.4 | +0.04 ✓ | 0 / 0 ✓ | 3059.7 | 3060 / 3060 |
| 09 | 0.05 ✓ | 2820.0 / 2820 | -0.0 ✓ | 45 / 45 ✓ | 89.15 / 89.15 | -0.000 ✓ | 83.5 / 83.5 | -0.02 ✓ | 0 / 0 ✓ | – | 2820 / – |
| 27 | AIP'de yok | 2820.0 | | 45 | 269.17 | | 83.5 | | 0 | | – |

| Uç | ALS oyun | ALS AIP | PAPI oyun (taraf, açı, THR+) | PAPI AIP | ILS AIP | GP oyun / AIP (°) | RDH AIP → nişan (m; oyun 300) | GP anteni AIP (THR+, yan) | LLZ AIP (THR+) |
|---|---|---|---|---|---|---|---|---|---|
| 34R | ALSF2 | Barrette CAT I 900 m | L, 3.0°, 330 m | taraf yayımlanmamış, 3.0° | yok | 3.0 / –  | – | – | – |
| 16L | ALSF2 | Barrette CAT I 900 m | L, 3.0°, 330 m | taraf yayımlanmamış, 3.0° | yok | 3.0 / –  | – | – | – |
| 34L | ALSF2 | Barrette CAT III 900 m | L, 3.0°, 330 m | taraf yayımlanmamış, 3.0° | CAT III | 3.0 / 3.0 ✓ | 55 ft → 320 | 361 m, -121 m | 4068 m |
| 16R | ALSF2 | Barrette CAT III 900 m | L, 3.0°, 330 m | taraf yayımlanmamış, 3.0° | CAT III | 3.0 / 3.0 ✓ | 55 ft → 320 | 266 m, +121 m | 4069 m |
| 35R | ALSF2 | Barrette CAT III 900 m | L, 3.0°, 330 m | taraf yayımlanmamış, 3.0° | CAT III | 3.0 / 3.0 ✓ | 55 ft → 320 | 368 m, -121 m | 4418 m |
| 17L | ALSF2 | Barrette CAT III 900 m | L, 3.0°, 330 m | taraf yayımlanmamış, 3.0° | CAT III | 3.0 / 3.0 ✓ | 55 ft → 320 | 273 m, +119 m | 4418 m |
| 35L | ALSF2 | Barrette CAT I 900 m | L, 3.0°, 330 m | taraf yayımlanmamış, 3.0° | yok | 3.0 / –  | – | – | – |
| 17R | ALSF2 | Barrette CAT I 900 m | L, 3.0°, 330 m | taraf yayımlanmamış, 3.0° | yok | 3.0 / –  | – | – | – |
| 36 | ALSF2 | Calvert CAT III 900 m | L, 3.0°, 330 m | L, 3.0° | CAT III | 3.0 / 3.0 ✓ | 55 ft → 320 | 344 m, +121 m | 3379 m |
| 18 | ALSF2 | Calvert CAT III 900 m | L, 3.0°, 330 m | L, 3.0° | CAT III | 3.0 / 3.0 ✓ | 55 ft → 320 | 272 m, -121 m | 3377 m |
| 09 | yok | yok | yok | yok | yok | – / –  | – | – | – |

| Uç | OSM kaplama ucu ↔ oyun (m) | OSM ana yol ucu ↔ AIP THR (m) | OSM eşik parçası (m) | OSM uzunluk, parçasız (m) | OSM genişlik | OurAirports ↔ AIP THR (m) | OA ↔ oyun kaplama ucu (m) | OA irt. (m) | OA kayd. eşik (m) | OA uzunluk × gen. (m) |
|---|---|---|---|---|---|---|---|---|---|---|
| 34R | 2.0 | 2.0 | 0 | 3749.3 | 45 | 3.5 | 3.5 | 99.1 | 0.0 | 3750 × 45 |
| 16L | 2.9 | 2.9 | 0 | 3749.3 | 45 | 6.0 | 6.0 | 66.4 | 0.0 | 3750 × 45 |
| 34L | 3.3 | 3.3 | 0 | 3749.5 | 60 | 1.1 | 1.1 | 99.1 | 0.0 | 3750 × 60 |
| 16R | 2.5 | 2.4 | 0 | 3749.5 | 60 | 0.4 | 0.4 | 66.4 | 0.0 | 3750 × 60 |
| 35R | 3.3 | 3.3 | 0 | 4095.8 | 60 | 0.2 | 0.1 | 94.5 | 0.0 | 4100 × 60 |
| 17L | 2.7 | 2.7 | 0 | 4095.8 | 60 | 0.5 | 0.5 | 61.6 | 0.0 | 4100 × 60 |
| 35L | 3.1 | 3.1 | 0 | 4100.2 | 45 | 3.8 | 3.8 | 94.5 | 0.0 | 4100 × 45 |
| 17R | 2.6 | 2.6 | 0 | 4100.2 | 45 | 3.0 | 3.0 | 61.6 | 0.0 | 4100 × 45 |
| 36 | 10.6 | 10.5 | 0 | 3037.0 | 45 | 5.0 | 5.0 | 94.2 | 0.0 | 3060 × 45 |
| 18 | 12.5 | 12.4 | 0 | 3037.0 | 45 | 2.1 | 2.0 | 67.4 | 0.0 | 3060 × 45 |
| 09 | 56.8 | 56.9 | 0 | 2908.2 | 45 | 0.2 | 0.1 | 83.5 | 0.0 | 2819 × 45 |
| 27 | 32.2 | – | 0 | 2908.2 | 45 | – | 8.6 | 83.5 | 0.0 | 2819 × 45 |

### LTFJ

Kaynak: AIP AD 2 LTFJ: AD 2.12-2.14 AIRAC AMDT 11/24 (26 DEC 24), AD 2.19 AMDT 08/26

| Uç | THR farkı (m) | Uzunluk oyun / AIP (m) | Δ (m) | Genişlik oyun / AIP | Rota oyun / AIP (° true) | Δ (°) | THR irt. oyun / AIP (m) | Δ (m) | Kayd. eşik oyun / AIP (m) | AIP THR–THR (m) | TORA / LDA (AIP) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 06L | 0.03 ✓ | 2999.8 / 3000 | -0.2 ✓ | 45 / 45 ✓ | 64.10 / 64.10 | +0.002 ✓ | 89.0 / 89.0 | +0.00 ✓ | 0 / 0 ✓ | 2999.8 | 3000 / 2910 |
| 24R | 0.03 ✓ | 2999.8 / 3000 | -0.2 ✓ | 45 / 45 ✓ | 244.12 / 244.12 | +0.003 ✓ | 92.7 / 92.7 | +0.00 ✓ | 0 / 0 ✓ | 2999.8 | 3000 / 3000 |
| 06R | 0.03 ✓ | 3539.8 / 3540 | -0.2 ✓ | 60 / 60 ✓ | 64.11 / 64.10 | +0.006 ✓ | 82.3 / 82.2 | +0.10 ✓ | 0 / 0 ✓ | 3539.8 | 3540 / 3540 |
| 24L | 0.03 ✓ | 3539.8 / 3540 | -0.2 ✓ | 60 / 60 ✓ | 244.13 / 244.12 | +0.011 ✓ | 93.9 / 94.0 | -0.10 ✓ | 0 / 0 ✓ | 3539.8 | 3540 / 3540 |

| Uç | ALS oyun | ALS AIP | PAPI oyun (taraf, açı, THR+) | PAPI AIP | ILS AIP | GP oyun / AIP (°) | RDH AIP → nişan (m; oyun 300) | GP anteni AIP (THR+, yan) | LLZ AIP (THR+) |
|---|---|---|---|---|---|---|---|---|---|
| 06L | ALSF2 | Barrette CAT II/III 900 m | L, 3.0°, 330 m | taraf yayımlanmamış, 3.5° | CAT I | 3.0 / 3.5 **✗** | 57 ft → 284 | 246 m, +101 m | 3386 m |
| 24R | MALSR | Simple APP barrette CAT I 900 m | L, 3.0°, 330 m | taraf yayımlanmamış, 3.5° | CAT I | 3.0 / 3.5 **✗** | 56 ft → 279 | 319 m, -144 m | 3340 m |
| 06R | ALSF2 | Barrette CAT II/III 720 m | L, 3.0°, 330 m | L, 3.0° | CAT II | 3.0 / 3.0 ✓ | 55 ft → 320 | 321 m, +120 m | 3855 m |
| 24L | MALSR | Barrette CAT II/III 900 m | L, 3.0°, 330 m | L, 3.5° | CAT I | 3.0 / 3.5 **✗** | 55 ft → 274 | 321 m, -120 m | 3855 m |

| Uç | OSM kaplama ucu ↔ oyun (m) | OSM ana yol ucu ↔ AIP THR (m) | OSM eşik parçası (m) | OSM uzunluk, parçasız (m) | OSM genişlik | OurAirports ↔ AIP THR (m) | OA ↔ oyun kaplama ucu (m) | OA irt. (m) | OA kayd. eşik (m) | OA uzunluk × gen. (m) |
|---|---|---|---|---|---|---|---|---|---|---|
| 06L | 1.6 | 1.5 | 0 | 3000.8 | 45 | 16.5 | 16.5 | 89.3 | 0.0 | 3000 × 45 |
| 24R | 0.7 | 0.7 | 0 | 3000.8 | 45 | 20.9 | 21.0 | 92.7 | 0.0 | 3000 × 45 |
| 06R | 0.5 | 0.5 | 0 | 3540.1 | 60 | 0.1 | 0.1 | 88.1 | 0.0 | 3540 × 60 |
| 24L | 1.1 | 1.1 | 0 | 3540.1 | 60 | 0.1 | 0.1 | 88.1 | 0.0 | 3540 × 60 |

### LTBA

Kaynak: AIP AD 2 LTBA: AD 2.12-2.14 AIRAC AMDT 11/26 (s.6 02 OCT 25), AD 2.19

| Uç | THR farkı (m) | Uzunluk oyun / AIP (m) | Δ (m) | Genişlik oyun / AIP | Rota oyun / AIP (° true) | Δ (°) | THR irt. oyun / AIP (m) | Δ (m) | Kayd. eşik oyun / AIP (m) | AIP THR–THR (m) | TORA / LDA (AIP) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 05 | 0.05 ✓ | 2579.8 / 2580 | -0.2 ✓ | 60 / 60 ✓ | 58.57 / 58.57 | +0.000 ✓ | 28.3 / 28.2 | +0.10 ✓ | 130 / 130 ✓ | 2449.7 | 2580 / 2450 |
| 23 | 0.04 ✓ | 2579.8 / 2580 | -0.2 ✓ | 60 / 60 ✓ | 238.59 / 238.59 | -0.003 ✓ | 27.4 / 27.5 | -0.10 ✓ | 0 / 0 ✓ | 2449.7 | 2580 / 2580 |

| Uç | ALS oyun | ALS AIP | PAPI oyun (taraf, açı, THR+) | PAPI AIP | ILS AIP | GP oyun / AIP (°) | RDH AIP → nişan (m; oyun 300) | GP anteni AIP (THR+, yan) | LLZ AIP (THR+) |
|---|---|---|---|---|---|---|---|---|---|
| 05 | ALSF2 | Barrette CAT III 780 m | L, 3.0°, 330 m | R, 3.0° | CAT III | 3.0 / 3.0 ✓ | 57 ft → 332 | 349 m, +121 m | 2642 m |
| 23 | MALSR | Barrette CAT II 420 m | L, 3.0°, 330 m | L, 3.2° | CAT I | 3.0 / 3.2 **✗** | 57 ft → 311 | 293 m, -119 m | 2727 m |

| Uç | OSM kaplama ucu ↔ oyun (m) | OSM ana yol ucu ↔ AIP THR (m) | OSM eşik parçası (m) | OSM uzunluk, parçasız (m) | OSM genişlik | OurAirports ↔ AIP THR (m) | OA ↔ oyun kaplama ucu (m) | OA irt. (m) | OA kayd. eşik (m) | OA uzunluk × gen. (m) |
|---|---|---|---|---|---|---|---|---|---|---|
| 05 | 79.3 | 1.3 | 208.7 | 2447.3 | 60 | 137.9 | 7.9 | 28.3 | 145.7 | 2589 × 60 |
| 23 | 58.4 | 3.7 | 61.4 | 2447.3 | 60 | 5.4 | 5.3 | 27.4 | 0.0 | 2589 × 60 |

### Tolerans dışı (otomatik)

- LTFJ 06L: ILS GP açısı oyun 3.0°, AIP 3.5° (RDH 57 ft)
- LTFJ 06L: PAPI açısı oyun 3.0°, AIP 3.5°
- LTFJ 24R: ILS GP açısı oyun 3.0°, AIP 3.5° (RDH 56 ft)
- LTFJ 24R: PAPI açısı oyun 3.0°, AIP 3.5°
- LTFJ 24L: ILS GP açısı oyun 3.0°, AIP 3.5° (RDH 55 ft)
- LTFJ 24L: PAPI açısı oyun 3.0°, AIP 3.5°
- LTBA 05: PAPI tarafı oyun L, AIP R
- LTBA 23: ILS GP açısı oyun 3.0°, AIP 3.2° (RDH 57 ft)
- LTBA 23: PAPI açısı oyun 3.0°, AIP 3.2°

AIP transkripsiyon kontrolü: bütün THR / LLZ / GP koordinatları önbellekteki AIP metninde birebir bulundu.

OSM: turkey-latest.osm.pbf (12 aeroway=runway yolu üç kutuda).
