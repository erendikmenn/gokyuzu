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
| 4 | Kuleler siyaha yakın, cepheler San Francisco görünümünde | Levent, Şişli, Ataşehir | düzeldi, `faf3dc6` |
| 5 | Havalimanlarının ve yeni semtlerin çevresinde yol, park, kıyı ayrıntısı yok; zemin bulanık | Atatürk, Sabiha Gökçen, Levent, Kadıköy | düzeldi, `54ed35c`, `8a08390` |
| 6 | Boğaz ve limanlarda gemi, vapur yok | bütün su | açık |
| 7 | Stadyumlar dolu kutu; çim, tribün, çatı yok | 5 stadyum, 2 salon | açık |
| 8 | Kara surları ve Yedikule yok | Ayvansaray–Mermerkule | açık |
| 9 | Kapalıçarşı yok, Mısır Çarşısı düz çatılı | Eminönü, Beyazıt | açık |
| 10 | Taksim'deki AKM, cami ve oteller sıradan bina, boyları yanlış | Taksim, Harbiye | açık |
| 11 | Gece: camiler düz gri, Ayasofya düz turuncu, Galata Kulesi ve saraylar karanlık | bütün şehir | açık |
| 12 | Gece: gökdelen modellerinde soluk dama deseni | Levent, Ataşehir | açık |
| 13 | Aya İrini tuğlası ve Ayasofya sıvası fazla doygun | Sultanahmet | açık |
| 14 | Çırağan Sarayı önünde kumluk şerit | Beşiktaş | açık |
| 15 | Ataköy arıtma havuzlarının üstünde apartman | Atatürk Havalimanı doğusu | açık |
| 16 | Yakından bakınca zemin sınıflarının kenarı 2 m'lik basamaklı | 9 bölge | açık, `mapexp.js` görsel oturumunun, kendisine yazıldı |

İyi durumda bulunanlar: üç Boğaz köprüsü (gece ve gündüz), Haliç Metro Köprüsü, Galata Köprüsü, üç havalimanının terminalleri.

## Bilinen yapılar

Karar, 22 Aralık taramasındaki durumdur (düzeltmelerden sonraki 26 yapı dahil). "iyi" = kendi modeli var; "zayıf" = yerinde OSM
yüksekliğiyle sıradan bina var; "eksik" = hiç yok ya da yanlış şey var.

| Yapı | OSM | Karar | Durum |
| --- | --- | --- | --- |
| Ayasofya | w109862851 | iyi | model: ayasofya |
| Sultanahmet Camii | r18055570 | iyi | model: sultanahmet |
| Topkapı Sarayı | w335415778 | iyi | model: topkapi |
| Süleymaniye Camii | r1564032 | iyi | model: suleymaniye |
| Yeni Cami | r7574356 | iyi | model: yeni_cami |
| Kapalıçarşı | w303807317 | eksik | OSM’de bina değil semt alanı: çatı örtüsü yok, yerinde boş toprak |
| Mısır Çarşısı | w24234971 | zayıf | kurşun kubbe dizisi yerine düz çatı |
| Rüstem Paşa Camii | w175518494 | zayıf | kubbe ve minare kaba kutu |
| Beyazıt Camii | r12342892 | iyi | model: bayezid |
| Beyazıt Kulesi | w639302102 | iyi | model: beyazit_kulesi |
| İstanbul Üniversitesi (ana bina) | w145788832 | zayıf | anıt kapı yok |
| Nuruosmaniye Camii | r18161438 | iyi | model: nuruosmaniye |
| Laleli Camii | r7328116 | iyi | model: laleli |
| Şehzade Camii | r7656706 | iyi | model: sehzade |
| Valens Su Kemeri | w23276526 | iyi | model: valens |
| Fatih Camii | r1661399 | iyi | model: fatih_camii |
| Yavuz Selim Camii | r7328115 | iyi | model: yavuz_selim |
| Mihrimah Camii (Edirnekapı) | r7318379 | iyi | model: mihrimah_edirnekapi |
| Kariye Camii | r7614527 | zayıf | kaba kubbe |
| Tekfur Sarayı | r21597522 | zayıf | sıradan apartman |
| Kara surları | r4429629 | eksik | 5,7 km sur yok, yalnız sur dibindeki evler var |
| Yedikule Hisarı | w1035943038 | eksik | kuleler ve sur yok, avlu apartman kutusu |
| Aya İrini | r4742554 | iyi | model: aya_irini |
| Arkeoloji Müzesi | w319020883 | zayıf | sıradan bina, 7 m |
| Sirkeci Garı | r21067844 | zayıf | sıradan bina, 11 m |
| Büyük Postane | w331666330 | zayıf | sıradan bina, 14 m |
| İstanbul Lisesi | w739843251 | zayıf | sıradan bina, 7 m |
| Küçük Ayasofya | w303179753 | zayıf | sıradan bina, 43 m |
| Dikilitaş (Theodosius) | - | eksik | meydanda anıt yok |
| Çemberlitaş | w1153684927 | eksik | yerinde ev var |
| Saraçhane Belediye Binası | w526149364 | zayıf | sıradan bina, 10 m |
| Fener Rum Lisesi | w330352317 | iyi | model: fener_rum_lisesi |
| Fener Patrikhanesi | w526875901 | zayıf | sıradan bina, 17 m |
| Sveti Stefan (Demir Kilise) | w175519383 | zayıf | sıradan bina, 17 m |
| Eyüp Sultan Camii | w261821356 | zayıf | kaba kubbe |
| Haliç Kongre Merkezi | w250080215 | zayıf | sıradan bina, 14 m |
| Rahmi Koç Müzesi | w988346544 | zayıf | sıradan bina, 14 m |
| Miniatürk | w1041976901 | zayıf | sıradan bina, 4 m |
| Haliç Tersanesi | w225989460 | zayıf | sıradan bina, 5 m |
| Galata Kulesi | w23236783 | iyi | model: galata_kulesi |
| Galataport | w1343181477 | iyi | model: galataport |
| Kılıç Ali Paşa Camii | w165574748 | iyi | model: kilic_ali_pasa |
| Nusretiye Camii | w498861882 | iyi | model: nusretiye |
| İstanbul Modern | n5640069827 | iyi | model: galataport |
| Pera Palas | w252672894 | zayıf | sıradan bina, 26 m |
| Galatasaray Lisesi | w247859696 | zayıf | sıradan bina, 14 m |
| Sent Antuan Kilisesi | w112619334 | zayıf | sıradan bina, 23 m |
| Aya Triada | w206855035 | zayıf | sıradan bina, 27 m |
| Atatürk Kültür Merkezi | w1033333873 | zayıf | cam cephe ve kırmızı küre yok |
| Taksim Camii | w865322627 | zayıf | kubbe ve minare kaba |
| The Marmara Oteli | n2329194005 | zayıf | 14 m, gerçekte yüksek blok |
| Hilton Bosphorus | w26970154 | zayıf | 11 m, gerçekte yüksek blok |
| InterContinental | n14376958302 | eksik | yerinde bina yok |
| Süzer Plaza | w166702635 | iyi | model: skyline_levent |
| Taşkışla | r21450661 | zayıf | sıradan bina, 18 m |
| Tüpraş Stadyumu | w1328815936 | zayıf | dolu kutu, çim ve tribün yok |
| Dolmabahçe Sarayı | w263949137 | iyi | model: dolmabahce |
| Dolmabahçe Camii | w498861874 | iyi | model: dolmabahce_camii |
| Çırağan Sarayı | w498861861 | iyi | model: ciragan_sarayi |
| Yıldız Sarayı | w326372295 | zayıf | sıradan bina, 17 m |
| Ortaköy Camii | w498861735 | iyi | model: ortakoy_camii |
| Galatasaray Üniversitesi | w49501440 | zayıf | sıradan bina, 10 m |
| Bebek Camii | - | ? | OSM’de bu adla kayıt yok |
| Mısır Konsolosluğu | w1322132553 | zayıf | sıradan bina, 7 m |
| Rumeli Hisarı | r7318154 | iyi | model: rumeli_hisari |
| Huber Köşkü | r16404061 | zayıf | sıradan bina, 14 m |
| Tarabya Oteli | w1246030788 | zayıf | 4 m, gerçekte yüksek blok |
| Kuleli | r4465498 | iyi | model: kuleli |
| Beylerbeyi Sarayı | w61736367 | iyi | model: beylerbeyi_sarayi |
| Anadolu Hisarı | r13234926 | iyi | model: anadolu_hisari |
| Küçüksu Kasrı | w230687140 | iyi | model: kucuksu_kasri |
| Kız Kulesi | w103821246 | iyi | model: kiz_kulesi |
| Mihrimah Camii (Üsküdar) | w333931123 | iyi | model: mihrimah_uskudar |
| Şemsi Paşa Camii | w237833983 | zayıf | sıradan bina, 32 m |
| Yeni Valide Camii | r7321116 | iyi | model: yeni_valide |
| Selimiye Kışlası | w440584660 | iyi | model: selimiye_kislasi |
| Haydarpaşa Garı | w547972010 | zayıf | kuleler ve dik çatı yok |
| Mekteb-i Tıbbiye (Haydarpaşa) | w53604318 | zayıf | avlulu blok var, iki saat kulesi yok |
| Çamlıca Kulesi | w722961117 | iyi | model: camlica_kulesi |
| Çamlıca Camii | r7534888 | iyi | model: camlica_camii |
| Şükrü Saracoğlu Stadyumu | r1735806 | zayıf | dolu kutu |
| Kadıköy Haldun Taner Sahnesi | w102190100 | zayıf | sıradan bina, 11 m |
| Ülker Spor ve Etkinlik Salonu | w616526115 | zayıf | apartman cephesi |
| Mimar Sinan Camii (Ataşehir) | r14876883 | zayıf | kaba kubbe |
| İstanbul Finans Merkezi | w1303755060 | zayıf | sıradan bina, 41 m |
| Metropol İstanbul | w492519336 | iyi | model: skyline_atasehir |
| Cevahir AVM | w46962419 | zayıf | sıradan bina, 20 m |
| Trump Towers | - | ? | OSM’de bu adla kayıt yok |
| RAMS Park | w342828509 | zayıf | dolu kutu, 11 m |
| Zorlu Center | r4840435 | iyi | model: skyline_levent |
| İş Kuleleri | w156828999 | iyi | model: skyline_levent |
| Kanyon | w152274167 | iyi | model: skyline_levent |
| İstanbul Sapphire | w905823757 | iyi | model: skyline_levent |
| Skyland | w559699016 | iyi | model: skyline_levent |
| İstanbul Adalet Sarayı | r10104658 | zayıf | sıradan bina, 62 m |
| Atatürk Olimpiyat Stadı | w121462312 | zayıf | dolu kutu, hilal çatı yok |
| Başakşehir Fatih Terim Stadı | r11834405 | zayıf | dolu kutu |
| Çam ve Sakura Şehir Hastanesi | w793003829 | zayıf | sıradan bina, 49 m |
| Sinan Erdem Spor Salonu | w325726729 | zayıf | 10 m apartman kutusu |
| Barbaros Hayrettin Paşa Camii (Levent) | r20611567 | zayıf | sıradan bina, 61 m |
| Splendid Palas (Büyükada) | w462637269 | zayıf | sıradan bina, 10 m |
| Büyükada Rum Yetimhanesi | w462663254 | zayıf | 10 m beton blok, gerçekte koyu ahşap |
| Heybeliada Ruhban Okulu | w194303861 | zayıf | sıradan bina, 14 m |
| Deniz Lisesi (Heybeliada) | w1452864700 | zayıf | sıradan bina, 10 m |
| Emirgan Sakıp Sabancı Müzesi | n554083364 | zayıf | sıradan bina, 23 m |
