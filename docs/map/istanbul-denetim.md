# İstanbul denetimi: kusur listesi ve bilinen yüz yapı

Tarih: 2026-12-22. Dal: `staging/2026-12-22-sehir-istanbul`, taban `b90817d`.

## Nasıl bakıldı

- **Fotoğraf turu:** 84 sabit kamera (`tools/qa/ist_tour/poses.json`): Boğaz, tarihî yarımada, Haliç, Beyoğlu, Beşiktaş,
  Levent, Üsküdar, Kadıköy, Çamlıca, Ataşehir, Adalar, üç havalimanı; 150, 500 ve 1500 m; 29'u gece de çekildi.
  `PERF_BASE=http://localhost:5192/ node tools/qa/ist_tour/ist_tour.mjs --group <grup> --out <klasör> [--night] [--map tr]`
- **Yapı denetimi:** `tools/qa/ist_tour/yapilar.json` (bilinen yapılar) OSM adlarıyla bulunur, oyundaki modelle
  karşılaştırılır (`tools/qa/ist_tour/audit.py`).
- **Su taraması:** denizin üstünde duran bütün bina parçaları tek tek kıyı haritasıyla karşılaştırıldı.

## Kusurlar

Durum: **düzeldi** (bu dalda), **açık** (yapılacak ya da yapılamadı).

| # | Kusur | Nerede | Durum |
| --- | --- | --- | --- |
| 1 | Modellenmiş 26 simge yapı yayında değildi, yerlerinde sıradan apartman duruyordu | bütün şehir | düzeldi, `45cc7c4` |
| 2 | Haydarpaşa mendireği pencereli duvar gibi görünüyordu | Kadıköy önü | düzeldi, `45cc7c4` |
| 3 | Tarihî yarımadanın çatıları gri ve düz | Fatih, Eminönü, Üsküdar | düzeldi, `45cc7c4` (kiremit) |
| 4 | Kuleler siyaha yakın, cepheler San Francisco görünümünde | Levent, Şişli, Ataşehir | düzeldi, `faf3dc6`; yalnız İstanbul haritasında. Türkiye haritasının cephe atlası bu dalda değişmedi |
| 5 | Havalimanlarının ve yeni semtlerin çevresinde yol, park, kıyı ayrıntısı yok; zemin bulanık | Atatürk, Sabiha Gökçen, Levent, Kadıköy | düzeldi, `54ed35c`, `8a08390`; 2 m ayrıntı yalnız İstanbul haritasında, gündüz, masaüstünde "yüksek" ve üstü kalitede (`terrain.js`, `setupLocalGround`). Türkiye haritasında, telefonda ve gece eski zemin görünür. Bölge uçuş yönünde 3 km ileriye göre seçilir: Atatürk'ten gelirken tarihî yarımada Ayasofya'dan 3 km önce netleşir (eskiden 9 km). Dokuz karenin dışı bulanık kalır: Eyüp, Sütlüce, Ataşehir, Bakırköy kıyısı, Adalar, Kartal, Pendik |
| 6 | Boğaz ve limanlarda gemi, vapur yok | bütün su | düzeldi, `4635f41` (iskelede, demirde ve marinada 230 gemi; hepsi durur) |
| 7 | Stadyumlar dolu kutu; çim, tribün, çatı yok | 5 stadyum, 2 salon | düzeldi, `3b2ffa3` |
| 8 | Kara surları ve Yedikule yok | Ayvansaray–Mermerkule | düzeldi, `e095f76` |
| 9 | Kapalıçarşı yok, Mısır Çarşısı düz çatılı | Eminönü, Beyazıt | düzeldi, `e095f76` |
| 10 | Taksim'deki AKM, cami ve oteller sıradan bina, boyları yanlış | Taksim, Harbiye | düzeldi, `3b2ffa3` |
| 11 | Gece: camiler düz gri, Ayasofya düz turuncu, Galata Kulesi ve saraylar karanlık | bütün şehir | düzeldi, `45eec48` |
| 12 | Gece: gökdelen modellerinde soluk dama deseni | Levent, Ataşehir | düzeldi, `3f3fb61` |
| 13 | Aya İrini tuğlası ve Ayasofya sıvası fazla doygun | Sultanahmet | düzeldi, `45eec48`, Ayasofya ayrıca yeniden modellendi (`693ea76`); Aya İrini tuğlası açık |
| 14 | Çırağan Sarayı önünde parlak beyaz şerit | Beşiktaş | parlaklık düzeldi, `51cac5d`, `92eaeaa`; kumluk şerit duruyor (gerçekte taş rıhtım), Arnavutköy'de de |
| 15 | Ataköy arıtma havuzlarının üstünde apartman | Atatürk Havalimanı doğusu | düzeldi, `51cac5d` (endüstri cephesi) |
| 16 | Yakından bakınca zemin sınıflarının kenarı 2 m'lik basamaklı | 9 bölge (yalnız zemin ayrıntısının açık olduğu yerde, bkz. 5) | açık, `mapexp.js` görsel oturumunun, kendisine yazıldı |
| 17 | İstiklal'deki Odakule siyaha yakın cam | Beyoğlu | düzeldi, `51cac5d` |
| 18 | Topkapı arazisindeki kışlalar, Feriye sarayları balkonlu apartman | Sarayburnu, Beşiktaş | düzeldi, `51cac5d` |
| 19 | Tek tek parlak çatılar zemine beyaz leke olarak yayılıyor | bütün şehir | düzeldi, `92eaeaa` |
| 20 | Yeni yapılar çizim çağrısını artırdı (Sultanahmet üstü 207 → 250) | tarihî yarımada | düzeldi, `0da1a9b`, `5125100` (uzak yapılar tek çizim: 204; duran yapıların matrisi yeniden hesaplanmıyor) |
| 21 | Kasımpaşa Stadı tribünü apartman cepheli | Kasımpaşa | açık |
| 22 | Yolda giden vapur ve gemi yok | bütün su | bu dalda açık; görsel dalındaki `9dc4bb2` (`src/world-sf/ships.js`, burada yok) birleşince gelir. Bu daldaki hareketsiz ama köpük izli 30 gemi çıkarıldı, iki filo arasında çakışma yok |
| 23 | Yüksekliği haritada yazmayan rıhtım yapıları, tuvalet, itfaiye, kafe, durak, oto yıkama ve kulübeler 14–26 m kule | Yenikapı, bütün kıyılar (710 yapı) | düzeldi, `data/ist/city-low.json` (tek katlı, itfaiye 9 m; boylar tahmin) |
| 24 | Aynı hata parklarda, arıtma tesislerinde ve kışlalarda: Fenerbahçe Parkı'ndaki pastane 42 m | bütün şehir (833 yapı) | düzeldi, `data/ist/city-low.json` (4,2–15 m; boylar tahmin); subay lojmanlarına dokunulmaz |
| 25 | Medrese, imaret, tabhane ve hamamlar üç katlı, balkonlu apartman | Fatih, Süleymaniye, Sultanahmet, Üsküdar (83 yapı) | düzeldi, `f5a2780` (7 m, düz duvar; boy tahmin) |
| 26 | Camilerin yarım kubbeleri içe dönük çizilmiş: dışarıdan siyah ya da hiç görünmüyor | 20 cami | düzeldi, `693ea76` |
| 27 | Ayasofya kutu gibi, kırmızı minareli, turuncu; türbeleri yok | Sultanahmet | düzeldi, `693ea76` |
| 28 | Sultanahmet Camii'nin deniz tarafındaki duvar dibi toprağa gömülü | Sultanahmet | açık (arazi modeli; önce de böyleydi) |
| 29 | Levent kulelerinde gece aynı ışıklı kat deseni; büyük salon çatılarında tekrar eden nokta deseni | Levent, Kadıköy | açık |

İyi durumda bulunanlar: üç Boğaz köprüsü (gece ve gündüz), Haliç Metro Köprüsü, Galata Köprüsü, üç havalimanının terminalleri.

## Bilinen yapılar

"Önce": 22 Aralık taramasındaki durum. "Şimdi": bu dalın sonu. "iyi" = kendi modeli var (modelin ne kadar
ayrıntılı olduğunu söylemez; İstanbul Üniversitesi'nde yalnız anıt kapı modellendi); "orta" = doğru cephe ve çatı türüyle
genel bina; "zayıf" = OSM yüksekliğiyle sıradan bina; "eksik" = hiç yok ya da yanlış şey var.
Önce 46 iyi, 53 zayıf, 6 eksik; şimdi 87 iyi, 15 orta, 3 zayıf, 0 eksik.

Yeni modeller OpenStreetMap ana hatlarından ve yayımlanmış ölçülerden (kaynaklar `blender/landmarks_ist/hundred.py`, `old_city.py`,
`quarters.py` başlıklarında) çizildi. Fotoğrafla karşılaştırılanlar: Ayasofya (duvar renkleri dört açık lisanslı
fotoğraftan ölçüldü), RAMS Park, Şükrü Saracoğlu, Taksim Camii. Diğerlerinde
ölçüsü bulunmayan ayrıntılar (pencere düzeni, renk, kule boyu) tahmindir.

| Yapı | OSM | Önce | Şimdi | Not |
| --- | --- | --- | --- | --- |
| Ayasofya | w109862851 | iyi | iyi | yeniden modellendi: ayasofya (önce: kutu gövde, kırmızı minare) |
| Sultanahmet Camii | r18055570 | iyi | iyi | model: sultanahmet |
| Topkapı Sarayı | w335415778 | iyi | iyi | model: topkapi |
| Süleymaniye Camii | r1564032 | iyi | iyi | model: suleymaniye |
| Yeni Cami | r7574356 | iyi | iyi | model: yeni_cami |
| Kapalıçarşı | w303807317 | eksik | iyi | yeni model: kapali_carsi (önce: OSM’de bina değil semt alanı: çatı örtüsü yok, yerinde boş toprak) |
| Mısır Çarşısı | w24234971 | zayıf | iyi | yeni model: misir_carsisi (önce: kurşun kubbe dizisi yerine düz çatı) |
| Rüstem Paşa Camii | w175518494 | zayıf | iyi | yeni model: sirkeci (önce: kubbe ve minare kaba kutu) |
| Beyazıt Camii | r12342892 | iyi | iyi | model: bayezid |
| Beyazıt Kulesi | w639302102 | iyi | iyi | model: beyazit_kulesi |
| İstanbul Üniversitesi (ana bina) | w145788832 | zayıf | iyi | yeni model: beyazit_kapisi (anıt kapı; ana bina sıradan) (önce: anıt kapı yok) |
| Nuruosmaniye Camii | r18161438 | iyi | iyi | model: nuruosmaniye |
| Laleli Camii | r7328116 | iyi | iyi | model: laleli |
| Şehzade Camii | r7656706 | iyi | iyi | model: sehzade |
| Valens Su Kemeri | w23276526 | iyi | iyi | model: valens |
| Fatih Camii | r1661399 | iyi | iyi | model: fatih_camii |
| Yavuz Selim Camii | r7328115 | iyi | iyi | model: yavuz_selim |
| Mihrimah Camii (Edirnekapı) | r7318379 | iyi | iyi | model: mihrimah_edirnekapi |
| Kariye Camii | r7614527 | zayıf | iyi | yeni model: kariye (önce: kaba kubbe) |
| Tekfur Sarayı | r21597522 | zayıf | iyi | yeni model: kariye (önce: sıradan apartman) |
| Kara surları | r4429629 | eksik | iyi | yeni model: surlar_* (7 parça) (önce: 5,7 km sur yok, yalnız sur dibindeki evler var) |
| Yedikule Hisarı | w1035943038 | eksik | iyi | yeni model: yedikule (önce: kuleler ve sur yok, avlu apartman kutusu) |
| Aya İrini | r4742554 | iyi | iyi | model: aya_irini |
| Arkeoloji Müzesi | w319020883 | zayıf | iyi | yeni model: sirkeci (önce: sıradan bina, 7 m) |
| Sirkeci Garı | r21067844 | iyi | iyi | model: sirkeci_gari |
| Büyük Postane | w331666330 | zayıf | iyi | yeni model: sirkeci (önce: sıradan bina, 14 m) |
| İstanbul Lisesi | w739843251 | zayıf | orta | cephe ve çatı türü düzeldi, kendi modeli yok |
| Küçük Ayasofya | w303179753 | zayıf | iyi | yeni model: hipodrom (önce: sıradan bina, 43 m) |
| Dikilitaş (Theodosius) | - | eksik | iyi | yeni model: hipodrom (önce: meydanda anıt yok) |
| Çemberlitaş | w1153684927 | eksik | iyi | yeni model: hipodrom (önce: yerinde ev var) |
| Saraçhane Belediye Binası | w526149364 | zayıf | orta | cephe ve çatı türü düzeldi, kendi modeli yok |
| Fener Rum Lisesi | w330352317 | iyi | iyi | model: fener_rum_lisesi |
| Fener Patrikhanesi | w526875901 | zayıf | iyi | yeni model: demir_kilise (önce: sıradan bina, 17 m) |
| Sveti Stefan (Demir Kilise) | w175519383 | zayıf | iyi | yeni model: demir_kilise (önce: sıradan bina, 17 m) |
| Eyüp Sultan Camii | w261821356 | zayıf | iyi | yeni model: eyup_sultan (önce: kaba kubbe) |
| Haliç Kongre Merkezi | w250080215 | zayıf | orta | cephe ve çatı türü düzeldi, kendi modeli yok |
| Rahmi Koç Müzesi | w988346544 | zayıf | orta | cephe ve çatı türü düzeldi, kendi modeli yok |
| Miniatürk | w1041976901 | zayıf | zayıf | sıradan bina, 4 m |
| Haliç Tersanesi | w225989460 | zayıf | orta | cephe ve çatı türü düzeldi, kendi modeli yok |
| Galata Kulesi | w23236783 | iyi | iyi | model: galata_kulesi |
| Galataport | w1343181477 | iyi | iyi | model: galataport |
| Kılıç Ali Paşa Camii | w165574748 | iyi | iyi | model: kilic_ali_pasa |
| Nusretiye Camii | w498861882 | iyi | iyi | model: nusretiye |
| İstanbul Modern | n5640069827 | iyi | iyi | model: galataport |
| Pera Palas | w252672894 | zayıf | iyi | yeni model: beyoglu (önce: sıradan bina, 26 m) |
| Galatasaray Lisesi | w247859696 | zayıf | orta | cephe ve çatı türü düzeldi, kendi modeli yok |
| Sent Antuan Kilisesi | w112619334 | zayıf | iyi | yeni model: beyoglu (önce: sıradan bina, 23 m) |
| Aya Triada | w206855035 | zayıf | iyi | yeni model: beyoglu (önce: sıradan bina, 27 m) |
| Atatürk Kültür Merkezi | w1033333873 | zayıf | iyi | yeni model: akm (önce: cam cephe ve kırmızı küre yok) |
| Taksim Camii | w865322627 | zayıf | iyi | yeni model: taksim_camii (önce: kubbe ve minare kaba) |
| The Marmara Oteli | n2329194005 | zayıf | iyi | yeni model: marmara_otel (önce: 14 m, gerçekte yüksek blok) |
| Hilton Bosphorus | w26970154 | zayıf | iyi | yeni model: hilton (önce: 11 m, gerçekte yüksek blok) |
| InterContinental | n14376958302 | eksik | iyi | yeni model: intercontinental (önce: yerinde bina yok) |
| Süzer Plaza | w166702635 | iyi | iyi | model: skyline_levent |
| Taşkışla | r21450661 | zayıf | orta | cephe ve çatı türü düzeldi, kendi modeli yok |
| Tüpraş Stadyumu | w1328815936 | zayıf | iyi | yeni model: tupras_stadi (önce: dolu kutu, çim ve tribün yok) |
| Dolmabahçe Sarayı | w263949137 | iyi | iyi | model: dolmabahce |
| Dolmabahçe Camii | w498861874 | iyi | iyi | model: dolmabahce_camii |
| Çırağan Sarayı | w498861861 | iyi | iyi | model: ciragan_sarayi |
| Yıldız Sarayı | w326372295 | zayıf | orta | cephe ve çatı türü düzeldi, kendi modeli yok |
| Ortaköy Camii | w498861735 | iyi | iyi | model: ortakoy_camii |
| Galatasaray Üniversitesi | w49501440 | zayıf | orta | cephe ve çatı türü düzeldi, kendi modeli yok |
| Bebek Camii | w1322131348 | zayıf | zayıf | genel cami (OSM’de “Bebek Cami”) |
| Mısır Konsolosluğu | w1322132553 | zayıf | iyi | yeni model: misir_konsoloslugu (önce: sıradan bina, 7 m) |
| Rumeli Hisarı | r7318154 | iyi | iyi | model: rumeli_hisari |
| Huber Köşkü | r16404061 | zayıf | iyi | yeni model: huber (önce: sıradan bina, 14 m) |
| Tarabya Oteli | w1246030788 | zayıf | iyi | yeni model: tarabya_oteli (önce: 4 m, gerçekte yüksek blok) |
| Kuleli | r4465498 | iyi | iyi | model: kuleli |
| Beylerbeyi Sarayı | w61736367 | iyi | iyi | model: beylerbeyi_sarayi |
| Anadolu Hisarı | r13234926 | iyi | iyi | model: anadolu_hisari |
| Küçüksu Kasrı | w230687140 | iyi | iyi | model: kucuksu_kasri |
| Kız Kulesi | w103821246 | iyi | iyi | model: kiz_kulesi |
| Mihrimah Camii (Üsküdar) | w333931123 | iyi | iyi | model: mihrimah_uskudar |
| Şemsi Paşa Camii | w237833983 | zayıf | iyi | yeni model: semsi_pasa (önce: sıradan bina, 32 m) |
| Yeni Valide Camii | r7321116 | iyi | iyi | model: yeni_valide |
| Selimiye Kışlası | w440584660 | iyi | iyi | model: selimiye_kislasi |
| Haydarpaşa Garı | w547972010 | iyi | iyi | model: haydarpasa |
| Mekteb-i Tıbbiye (Haydarpaşa) | w53604318 | zayıf | orta | cephe ve çatı türü düzeldi, kendi modeli yok |
| Çamlıca Kulesi | w722961117 | iyi | iyi | model: camlica_kulesi |
| Çamlıca Camii | r7534888 | iyi | iyi | model: camlica_camii |
| Şükrü Saracoğlu Stadyumu | r1735806 | zayıf | iyi | yeni model: saracoglu (önce: dolu kutu) |
| Kadıköy Haldun Taner Sahnesi | w102190100 | zayıf | iyi | yeni model: haldun_taner (önce: sıradan bina, 11 m) |
| Ülker Spor ve Etkinlik Salonu | w616526115 | zayıf | iyi | yeni model: ulker_arena (önce: apartman cephesi) |
| Mimar Sinan Camii (Ataşehir) | r14876883 | zayıf | iyi | yeni model: mimar_sinan_camii (önce: kaba kubbe) |
| İstanbul Finans Merkezi | w1303755060 | zayıf | orta | cephe ve çatı türü düzeldi, kendi modeli yok |
| Metropol İstanbul | w492519336 | iyi | iyi | model: skyline_atasehir |
| Cevahir AVM | w46962419 | zayıf | orta | cephe ve çatı türü düzeldi, kendi modeli yok |
| Trump Towers | w1222286465, w1455454989 | iyi | iyi | model: skyline_levent |
| RAMS Park | w342828509 | zayıf | iyi | yeni model: rams_park (önce: dolu kutu, 11 m) |
| Zorlu Center | r4840435 | iyi | iyi | model: skyline_levent |
| İş Kuleleri | w156828999 | iyi | iyi | model: skyline_levent |
| Kanyon | w152274167 | iyi | iyi | model: skyline_levent |
| İstanbul Sapphire | w905823757 | iyi | iyi | model: skyline_levent |
| Skyland | w559699016 | iyi | iyi | model: skyline_levent |
| İstanbul Adalet Sarayı | r10104658 | zayıf | orta | cephe ve çatı türü düzeldi, kendi modeli yok |
| Atatürk Olimpiyat Stadı | w121462312 | zayıf | iyi | yeni model: olimpiyat (önce: dolu kutu, hilal çatı yok) |
| Başakşehir Fatih Terim Stadı | r11834405 | zayıf | iyi | yeni model: fatih_terim (önce: dolu kutu) |
| Çam ve Sakura Şehir Hastanesi | w793003829 | zayıf | orta | cephe ve çatı türü düzeldi, kendi modeli yok |
| Sinan Erdem Spor Salonu | w325726729 | zayıf | iyi | yeni model: sinan_erdem (önce: 10 m apartman kutusu) |
| Barbaros Hayrettin Paşa Camii (Levent) | r20611567 | zayıf | iyi | yeni model: barbaros_camii (önce: sıradan bina, 61 m) |
| Splendid Palas (Büyükada) | w462637269 | zayıf | iyi | yeni model: buyukada (önce: sıradan bina, 10 m) |
| Büyükada Rum Yetimhanesi | w462663254 | zayıf | iyi | yeni model: buyukada (önce: 10 m beton blok, gerçekte koyu ahşap) |
| Heybeliada Ruhban Okulu | w194303861 | zayıf | iyi | yeni model: heybeliada (önce: sıradan bina, 14 m) |
| Deniz Lisesi (Heybeliada) | w1452864700 | zayıf | orta | cephe ve çatı türü düzeldi, kendi modeli yok |
| Emirgan Sakıp Sabancı Müzesi | n554083364 | zayıf | zayıf | sıradan bina, 23 m |
