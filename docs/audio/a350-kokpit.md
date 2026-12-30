# A350-900 kokpit sesi

## Kalkışta duyulan iki ayrı bileşen

İki gerçek kalkışta da 880–895 Hz civarında dar bir çizgi ve 80–90 Hz çevresinde güçlü bir uğultu var. Oyunda fan sesi zaten ilk aralıktaydı. İkinci bileşeni yaklaştırmak için pistte yuvarlanma sesinin kokpite geçişini ve tekerlek darbelerini ayarladık.

| Kayıt ve ölçüm aralığı | 25–125 Hz bandındaki tepe | 800–1050 Hz bandındaki tepe |
| --- | ---: | ---: |
| [Lufthansa, Münih kalkışı, AirClips, 01:03–01:11](https://www.youtube.com/watch?v=S6_T4sV1c8s&t=63s) | 88 Hz | 891 Hz |
| [French Bee, San Francisco kalkışı, Just Planes, 03:50–03:58](https://www.youtube.com/watch?v=PEv4Pgeou1U&t=230s) | 82 Hz | 882 Hz |
| Oyunda %89 N1, 55 m/s, ilk karışım | 56 Hz | 882 Hz |
| Oyunda %89 N1, 55 m/s, son karışım | 82 Hz | 882 Hz |
| Oyunda %90 N1, 55 m/s, ilk karışım | 64 Hz | 894 Hz |
| Oyunda %90 N1, 55 m/s, son karışım | 82 Hz | 894 Hz |

**Fan devri.** [EASA E.111, bölüm 4](https://www.easa.europa.eu/sites/default/files/dfu/EASA%20E111%20TCDS%20issue%2012_Trent%20XWB.pdf#page=11) Trent XWB-84 için %100 N1 referansını 2700 dev/dk olarak verir. [Rolls-Royce teknik föyü](https://www.rolls-royce.com/~/media/Files/R/Rolls-Royce/documents/country/deutschland/trent-xwb-incl-german-lr.PDF#page=1) fanda 22 kanat belirtir. Böylece kanat geçiş frekansı %90 N1 için yaklaşık 891 Hz olur (`2700 / 60 × 22 × 0,90`). Deneme devirlerini bu ilişkiyle seçtik. Videolardaki göstergelerden N1 okumadık. Oyunda sağ motorun küçük devir farkı ve spektrumun yaklaşık 3 Hz çözünürlüğü komşu frekans kutularını öne çıkarabiliyor.

**Pist ve motor dengesi.** `src/audio/profiles/a350.js` içinde kokpitte jet katmanı 2 dB yükseldi, yuvarlanma 3 dB azaldı. Pist ek yerlerindeki darbe katsayısı 0,22'den 0,085'e indi. Yuvarlanma sesinin mevcut filtresi kokpitte yer hızına göre 82–109 Hz aralığında çalışıyor. Dış kamerada önceki hız ve kesim frekansı eğrileri korunuyor. Filtrenin rezonans ayarı her iki görünümde de geçerli. Tekerler yerden kesilince yuvarlanma katmanı susuyor. Fan hızı iki motorun kendi N1 değerlerini izlemeye devam ediyor.

## Ölçüm yöntemi ve sınırları

Kokpit videolarını sessiz tarayıcıda, ses çıkışına bağlı olmayan bir Web Audio analizörüyle inceledik. Oyunda aynı örnekleme hızında `tools/audio/offline.mjs` ile gerçek ses grafiğini `OfflineAudioContext` üzerinde çalıştırdık. Her iki tarafta 48 kHz, 16.384 örneklik Blackman penceresi ve yaklaşık 80 ms aralık kullandık. Her frekans kutusunun zaman boyunca medyanını alıp tablodaki iki bantta en güçlü kutuyu seçtik. Oyun çıktısında sol ve sağ kanalın ortalamasını kullandık.

42 saniyelik denemede her durum 6 saniye sürdü. Geçişleri dışarıda tutmak için her durumun son 4,5 saniyesini ölçtük. İlk iki durumda iki motor aynı N1 komutundaydı, flap kademesi 2, hız 55 m/s ve ortam sesi tam açıktı. Ardından %90 N1 ile 37 ve 72 m/s, yalnız motorlar açıkken 55 m/s, %100 N1 ile 55 m/s ve son olarak havada %90 N1 ile 90 m/s denendi. İki karışımda da 115 dosya açıldı, çözülen sesler 35,74 MiB yer tuttu. Yeni ses düğümü eklenmedi.

Kayıtlarda motor, havalandırma, lastikler, telsiz ve konuşmalar birlikte duyuluyor. Mikrofon tepkisi, kayıt seviyesi, pist yüzeyi, motor yükü ve kurgu farklı. Bu yüzden alçak frekanstaki tepeyi tek bir parçaya bağlayamayız. Tablodaki sonuçlar belirli zaman aralıkları için geçerlidir. Mutlak kokpit ses basıncı, motorun tek başına gerçek seviyesi ve genel işitsel benzerlik bu ölçümle belirlenemez.

## İrtifa çağrıları ve ikazlar

- [Malaysia Airlines A350-900 teslim uçuşunun son yaklaşması](https://www.youtube.com/watch?v=lCVdNqsvkj8&t=888s) ve [A350 inişi](https://www.youtube.com/watch?v=vmbzKsqKQoI&t=24s) kayıtlarında konuşma bantlarını 2048 örneklik pencerelerle taradık. İkinci videoda 24,70, 25,82, 26,78 ve 27,55. saniyelerde kısa konuşma kümeleri görülüyor. Bunlar zamanlama için yaklaşık bir karşılaştırma veriyor. Spektrum tek başına hangi kelimenin söylendiğini doğrulamıyor.
- Yükseklikler ve birleşik çağrılar [A350 FCOM DSC-34-NAV-60-20](https://fliphtml5.com/ognnl/wwao/A350-1000-FCOM/3164/) seçeneklerini izliyor. Oyunda manuel inişte 20 ft'te “TWENTY, RETARD”, otomatik inişte otomatik itki etkinse 10 ft'te “TEN, RETARD” duyulur. Gaz açık kalırsa yalnız “RETARD” tekrarlanır. Rölanti, ters itiş veya pas geçiş tekrarı durdurur. Oyunda karar yüksekliği 200 ft. “HUNDRED ABOVE” ve “MINIMUM” aynı yükseklikteki sayı çağrılarının yerini alır.
- [Just Planes Paris yaklaşmasında](https://www.youtube.com/watch?v=e4aC-NmrzAM) manuel devralma anlatılıyor. Taranan ilk 48 saniyede otopilot ikazını güvenilir biçimde ayıramadık. Sentezin 40 ms aralıklarla 1660 ve 830 Hz arasında değişen darbe dizisini [projedeki Airbus dalga biçimi araştırmasından](../../tools/audio/research/alerts_logic.md#a5-waveform-specs), iki ses seviyesini ve kısa uyarı süresini [A350 FCOM DSC-22-FG-40-30 ve DSC-22-FG-90-120](https://fliphtml5.com/ognnl/wwao/A350-1000-FCOM/) bölümlerinden aldık. Kayıtlardan oyuna ses kopyalanmadı.
- Oyun tek bir bilinçli devralma işlemini onaylanmış sayar. **O** tuşu otopilotu açıp kapatır. Pilotun ayırmasında ve iniş koşusu sonunda düğme sesiyle birlikte 0,8 sn'lik düşük düzeyli uyarı çalar. Gerçek uçakta 1,8 sn içinde ikinci onay gelmezse uyarı güçlenebilir. Oyunda ikinci O basışı otopilotu yeniden açabildiği için bu ara adım yoktur. İstem dışı ayrılmada uyarı baştan 5 dB daha yüksek düzeyde, 0,4 sn aralıklarla tekrarlar. Onay, yeniden devreye alma veya 30 sn'lik oyun sınırı tekrarı durdurur.

## Üretim ve doğrulama

`gen_a350_alerts.py` projenin önceden lisanslanmış İngilizce FWC DesignB ve Adam konuşma dosyalarını kullanır. Perde, frekans dengesi, kısa kokpit yansımaları ve aktif konuşma seviyesi çevrimdışı işlenir. Yeni bir seslendirme hizmeti çağrılmaz. A350'ye ait 62 konuşma ve 3 otopilot sesinin AAC toplamı yaklaşık 628 KiB. Bu 65 dosyanın tamamı yeniden çözüldü. En yüksek tepe −2,18 dBFS, aktif konuşma düzeyinin medyanı −18,65 dBFS ve WAV ile AAC arasındaki en büyük gürlük farkı 0,17 LU'nun altındaydı. Döngü birleşiminde ikinci fark tepeye göre −58,5 dB ölçüldü.

Lisanslı kaynak dosyaları ve mevcut manifest bulunan bir çalışma kopyasında şu komutlarla yalnız ikazları üretip doğrulayabilirsiniz. AAC kodlama macOS `afconvert` kullanır.

```bash
python3 tools/audio/gen_a350_alerts.py assets/audio/a320neo
names=()
for file in assets/audio/a350/{v_*,cavalry,cavalry_loop,ap_button}.wav; do
  rel=${file#assets/audio/}
  names+=("${rel%.wav}")
done
python3 tools/audio/encode.py --check "${names[@]}"
node tests/a350-audio.test.mjs assets/audio/manifest.json
node tools/audio/offline.mjs --out .cache/a350-check --ac a350 --sc states
```

Son komut standart 65 saniyelik senaryoyu çalıştırır. Bu senaryonun `ck_roll_mil` bölümündeki 60 m/s ve %100 N1 koşulunda fan tepesi yaklaşık 993 Hz çıktı. Tablodaki kısmi itki denemesi farklı hız ve devirler kullanır.
