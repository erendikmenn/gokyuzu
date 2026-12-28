# Dünya kataloğunda Türkiye meydanları

## Hangi kayıt kullanılıyor?

Dünya dizininde 72.670 sabit kimlik, Türkiye'de 397 kayıt var. Yerel
[`airfields.json`](../../../data/tr/airfields.json) dosyasında 79 Türkiye ve
iki Kuzey Kıbrıs meydanı yer alıyor. Okuyucu, 74 Türkiye kaydında pist kümesini
bir bütün olarak değiştiriyor. 85 pist çiftinin 170 ucu var. Diğer 72.596 kaydın
dizin verisi aynı kalıyor.

- Ülke, kara meydanı türü, dizin sürümü, sabit kimlik, `sourceId`, varsa ICAO
  ve coğrafi yakınlık uyuşmalı. Yerel pist merkeziyle dizin noktası arasındaki
  üst sınır 1 km. Arama ve yakınlık sorguları dizinin özgün noktasını kullanır.
  Keşan için `get('TR-0028')` ve `search('LTFL', {by: 'code'})` aynı kayda gider.
- LTFM, LTBA ve LTFJ İstanbul'a ait. KSFO ve KOAK San Francisco'ya ait.
  KNGZ kapalı. LTBK'de yayımlı eşik konumu yok. LTBX'te basılı koordinatlar
  yerel kaplamadan ayrılıyor. Bu iki meydan bölgesel OSM ölçümlerini korur.
  LCEN ve LCGK Türkiye birleştirmesine girmez.
- Pist uçları bulunabilen meydan sayısı 13.328'den 13.335'e çıkar. Kazanılan
  yedi kayıt LTCT, LTCV, LTDA, LTDB, LTFD, TR-0028 ve LTFN. 17.000 çiftin
  ölçülü geometrisi var. Üç çiftte birer uç tahmini, 18.912 çift konumsuz.
  A350 için pist seçimi ham dizinde 2.100, eski genişlik düzeltmesiyle 2.102,
  birleştirme sonrası 2.112 meydanda başarılı. Bu sayı park uygunluğunu ölçmez.

## Kaynaklar ve sürümler

- [OurAirports verisi](https://github.com/davidmegginson/ourairports-data/tree/6dfdbfb11daf271248891a6f43faa57bbe4d512d),
  27 Aralık 2026. İki CSV'nin SHA-256 değerleri ham manifestte. Dizin revizyonu
  `f97cfec47c17f59994b6d01bd597bfda99e2de1461895af9f2face54b0847067`.
- [Yerel kaynak tarifi](../tr/AIRFIELDS.md). `data/tr/airfields.json` sürümü
  `de986778`, SHA-256 `14514787edf7f0cb1452705eaaef9dea00ee2b2f3020b61dfcfb4e99ed32c137`.
  Yerel kaplama eksenleri `data/tr/runways.json` sürümü `0caeee86`,
  `data/tr/region.json` sürümü `3fb55103`, EPSG:32635.
- DHMİ AIP Türkiye, AD 2.2, 2.12, 2.13, 2.20 ve AD 2.24'teki PRKG ekleri.
  [Örnek AD 2 belgesi](https://www.dhmi.gov.tr/AIPDocuments/LT_AD_2_LTDB_en.pdf).
  `source` her meydanın yerel AIRAC AMDT değerini korur. 28 Aralık 2026
  kontrolünde 15 belgenin son değişikliği yerel kayıttan yeniydi. 13/26 dahil
  79 belgedeki kullanılan eşikler ve ölçüler yeniden karşılaştırıldı.
- [© OpenStreetMap katkıcıları](https://www.openstreetmap.org/copyright), ODbL 1.0.
  İzmir için [739787824](https://www.openstreetmap.org/way/739787824),
  LTBV'nin kaydırılmış 24 eşiği için [500446012](https://www.openstreetmap.org/way/500446012).

## Ölçüler ve istisnalar

Tablodaki ilk uç WGS84 enlem ve boylamı, yönler gerçek kuzeye göre karşılıklı
pist eksenlerini gösterir. İrtifa AD 2.2 meydan kotudur. Tüm uzunluklar metre.

| Meydan | Yerel AMDT | Pist | Boy × en | MSL | İlk uç (enlem, boylam) | Yönler (°) |
| --- | --- | --- | --- | ---: | --- | --- |
| LTCT | 12/26 | 12/30 | 3000 × 45 | 945,49 | 39.9831000, 43.8664056 | 129,20 / 309,21 |
| LTCV | 03/26 | 11/29 | 3000 × 45 | 622,10 | 37.3705389, 42.0429333 | 115,57 / 295,59 |
| LTDA | 03/26 | 04/22 | 2720 × 45 | 78,94 | 36.3520861, 36.2738778 | 42,74 / 222,76 |
| LTDB | 08/26 | 03R/21L | 3500 × 60 | 7,62 | 36.8783472, 35.0611472 | 31,44 / 211,45 |
| LTFD | 07/26 | 05/23 | 3000 × 45 | 15,54 | 39.5444083, 26.9960694 | 53,84 / 233,86 |
| LTBJ | 11/26 | 16L/34R | 3240 × 45 | 124,97 | 38.3066000, 27.1526889 | 166,65 / 346,66 |

Basılı yönle WGS84 ekseni LTBV, LTBW, LTCW, LTDB, LTFL ve LTFO'da 0,4°'den
fazla ayrılır. Örneğin LTFO 06 için basılı 69,92°, hesaplanan 71,14°.
Uçları birleştiren eksen kullanılır. Yerel modelde `headingGeo` coğrafi yönü,
`headingTrue` ızgara yönünü taşır. LTAC ve LTBJ'deki ayrı ölçümde bölgesel
çizgiye hizalama en fazla 14,25 m düzeltir. Meydanın referans kotu korunur.

- LTAL AD 2.2 madde 3, 3524 ft (1074,12 m). Madde 4'teki 115 ft jeoit
  ondülasyonudur. Yerel dosyadaki 1074 m en yüksek eşik kotudur.
- Fiziksel kaplama ucu, kaymış iniş eşiği (`threshold`) ve ayrı kotlar
  LTAJ 10, LTBV 24, LTCN 25 ve LTFD 23 için korunur. LTFD 23'te kaplama ucu
  14,64 m, 300 m içerideki eşik 14,30 m, iniş mesafesi 2700 m.
  LTBI, LTBN, LTBP ve LTBV için yayımlanmamış mesafeler türetilmez.
- LTFG'de 26 kalkış, 08 iniş yönüdür. LTAO'da 22R için 2318 m, 04L için
  2014 m kalkış mesafesi vardır. `runwayStart` yönü sınar. Özet seçim
  kayıtları tüm iniş ve kalkış kısıtlarını taşımaz.
- LTAO 04R/22L helikopterlere, LTFN 13/31 istisnai inişlere ayrılmıştır.
  LTAT 03L/21R, LTBJ 16R/34L, LTBR 07R/25L, LTCA 07L/25R, LTCC 16R/34L,
  LTCF 06L/24R, LTCK 11R/29L, LTDB 03L/21R ve LTFE 10R/28L taksi veya
  koşullu kullanım nedeniyle olağan sabit kanat listesine girmez.
- LTBF, LTBJ, LTCD ve LTCN beton/asfalt karışımı `PEM`. LTAD 11R/29L'nin
  boş yüzey hücreleri için iki ucu da 1 m içinde eşleşen OurAirports
  `239294` kaydı asfaltı doğrular.

## Parklar

[İzmir PRKG-A 13/26](https://www.dhmi.gov.tr/AIPDocuments/LT_AD_2_LTBJ_PRKG_A_en.pdf)
42 numaralı köprülü parkı 38°17′23,46″ N 027°09′03,65″ E noktasında gösterir.
Yerel özel modelin numarasız 156 işareti arasındaki tek eşleşme OSM hattının
sonunda, INS konumundan 1,78 m uzakta. [Çorlu PRKG-1 12/26](https://www.dhmi.gov.tr/AIPDocuments/LT_AD_2_LTBU_PRKG_01_en.pdf)
6A köprüsüzdür. [Ankara PRKG-2 13/26](https://www.dhmi.gov.tr/AIPDocuments/LT_AD_2_LTAC_PRKG_02_en.pdf)
apron 1'deki eski 16 işaretine 116 numarasını verir.

TR paketindeki 53 Dünya durağının her biri en yakın yayımlı parkla aynı numarayı taşıyor.
Model işareti ile INS konumu arasında en fazla 19,33 m var (LTCC).
52 düz giriş kurulu kaplama üzerinde. LTAS Park 1, 65 m pist açıklığı
kontrolünden geçmiyor. LTBO'da iki numaranın yakınlığı belirsiz. LTCL ile
LTCU'da yön için PRKG esas alındı. Yerel çizimlerin otomatik yönü farklı olabilir.

Özgün İstanbul paketi bu 53 kaydın dışında. LTBA'daki N16 işaretine en yakın
güncel numara N14 (2,63 m). LTFJ 14 ve LTFM D16 için seçili model noktaları
ile yayımlı konumlar arasında sırasıyla 94,46 m ve 38,76 m var. Özgün eşlemeler
korundu. Bu kontroller yalnız statik konumları değerlendirir. Canlı NOTAM,
uçak tipi için park izni, taksi veya uçuş onayı sağlamaz.

## Çevrimdışı doğrulama

Proje kökünde, önceden hazırlanmış ham dizin ve yerel paketlerle çalışır.
`verify_aip_sources.py` için özgün adlarıyla `LT_AD_2_<ICAO>_en.pdf` ve
`LT_AD_2_<ICAO>_PRKG*_en.pdf` dosyaları ile PyMuPDF 1.26.7 kullanıldı.
`STAGE` dizininde `map.json` ve `map/` beklenir. Bu komutlar veri yazmaz.

```sh
node tools/geo/world/verify.mjs "$CSV"
node tools/geo/world/airfield-aip.mjs --check
node tools/geo/world/airfield-gates.mjs --check
python3 -B -m unittest discover -s tools/geo/tr -p test_airfields_aip.py
python3 -B tools/geo/world/verify_aip_sources.py "$PDF"
node tests/world-airport-aip.test.mjs --snapshot
node tests/world-airport-stands.test.mjs --assets
node tests/world-route-entry.test.mjs --all
node tools/geo/world/verify-aip.mjs "$STAGE"
node tools/geo/world/verify-network.mjs --catalog-only
node tools/geo/world/verify-pavement.mjs
GOMAXPROCS=1 node tools/geo/world/verify-mobile.mjs
```

Kaynak yenilenirken önce işletme kısıtlarını, sahipleri ve kaymış eşikleri
yeniden inceleyin. Derleyici iki sürümü de denetler. `--check` kaldırıldığında
`airfield-aip.mjs` ve `airfield-gates.mjs` yalnızca kendi `data/world/`
dosyalarını üretir. Bölge ve şehir planlayıcıları aynı JSON'u okur.
Telefon testi bellekte derlenmiş tarayıcı modüllerini Node içinde karşılaştırır.
