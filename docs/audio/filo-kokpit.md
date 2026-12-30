# İrtifa uçak sesleri · Kokpit karşılaştırması

A350 dışındaki dokuz profili Mac mini'de, oyunun Web Audio grafiğiyle, hoparlör çıkışı olmadan ölçtük.
Karşılaştırma tabanı `8fca0747`. Dış kamera miksini koruduk. Kayıtlardan oyuna ses veya müzik eklemedik.

## Uçuş kayıtlarıyla karşılaştırma

Sayılar Hz cinsinden spektral ağırlık merkezidir. Kamusal videoların sesini tek kanalda 24 kHz'e dönüştürdük.
Her tam saniye için Welch güç spektrumu (8192 örnek), ardından belirtilen aralıktaki saniyelerin ortancasını aldık.
−70 dBFS altındaki sessiz saniyeleri çıkardık. Oyun sütununda `tools/audio/measure.py` ile hesaplanan 48 kHz
kararlı durum kesitleri var. Kayıtların mikrofonu, sıkıştırması, konuşmaları, uçuş durumu ve özellikle kulaklık
filtresi karşılaştırmayı sınırlar. Rakamlar mutlak ses basıncı veya bire bir eşleşme puanı vermez.

| Uçak | Kayıt ve zaman aralığı | Kayıt / oyun (Hz) | Kullanım sınırı |
|---|---|---:|---|
| F-16 | [Burlington inişi](https://www.dvidshub.net/video/818343/inside-cockpit-view-f-16-landing-btv), 0–20 sn | 288 / 546 yaklaşma | Kayıtta 250 Hz oktavı, oyunda hâlâ 63 Hz oktavı baskın. [Viper gösterisi](https://www.dvidshub.net/video/890361/f-16-viper-demonstration-team-aerial-cockpit-footage) 0–40 sn ortancası 410 Hz. |
| F-22 | [USAF gösteri ekibi](https://www.dvidshub.net/video/992946/f-22-raptor-aerial-demonstration-team-cockpit-b-roll), 0–87 sn | 263 / 229 art yakıcılı kalkış koşusu | 63 Hz çevresindeki güçlü uğultuyu koruduk. Manevraların motor devri bilinmiyor. |
| F-35A | [Ocean City uçuşu](https://www.dvidshub.net/video/782272/inside-f-35-cockpit-2020-ocean-city-air-show), 0–120 sn | 731 / 298 art yakıcılı kalkış koşusu | 20–40 sn arası 474 Hz. Kayıt boyunca büyük değişkenlik var. Alt frekansları hafiflettik. |
| A320neo | [Air France A319 CDG, Sygoletto, CC BY-SA 3.0](https://commons.wikimedia.org/wiki/File:Ba%C3%AFonnette_CDG.ogv), 40–80 sn | 632 / 553 yaklaşma | Aynı aileden bir FWC referansı. LEAP-1A motoru bu kayıttan doğrulanamaz. |
| 737-800 | [Transaero 737NG, İrkutsk](https://archive.org/details/youtube-_0F9Ojz705s), 25:20–26:24 | 621 / 564 yaklaşma | 737NG alt tipi belirsiz. Ek EGPWS referansı [P-8A gece yaklaşması](https://www.dvidshub.net/video/910648/p-8a-poseidon-night-approach), 20–40 sn, 1010 Hz. |
| UH-60M | [Camp Fire 1](https://www.dvidshub.net/video/640688/cal-guard-uh-60m-black-hawk-drops-water-camp-fire), 4–51 sn ve [Camp Fire 2](https://www.dvidshub.net/video/641435/black-hawk-fighting-camp-fire-picks-up-water-icy-pond), 5–43 sn | 1170 ve 1116 / 429 askıda uçuş | CAL FIRE kask/kokpit kayıtlarında interkom baskın. Karışımdaki rotor basını bu ölçüye eşitlemedik. |
| F-4E 2020 | [F-4E hücum açısı sisteminin ikincil tarifi](https://f4.manuals.heatblur.se/systems/flight_controls_gear/flight_controls.html) | — | Kullanılabilir F-4E 2020 kokpit sesi doğrulanamadı. J79 modeli, kendi hücum açısı tonları ve temsili F-16 sesli ikazları kullanılıyor. |
| NF-5 | [Türk Yıldızları kokpit görüntüleri](https://www.aa.com.tr/tr/turkiye/turk-yildizlari-gosterisinin-kokpit-goruntuleri-nefes-kesti/1250447) | — | Ham NF-5 kokpit sesi doğrulanamadı. J85 modeline ait oyun miksini ölçtük. VMS temsili. |
| KAAN | [İlk uçuş videosu](https://www.youtube.com/watch?v=FnUWcM4a1qE) | — | Kokpit ve alarm kaydı doğrulanamadı. İki F110 için F-16 fanları, ikazlar için F-22 yaklaşımı kullanılıyor. |

DVIDS kayıtları referans amaçlıdır. ABD Savunma Bakanlığı'nın projeyi desteklediği anlamına gelmez.

### İkazların kaynağı

- [Önceki kayıt çözümlemesinde](../../tools/audio/research/real_clips.json) A319'da 44,61–45,24 sn
  arasındaki FIVE HUNDRED 0,63 sn sürüyor. Oyundaki A320neo dosyası 0,652 sn. P-8A'da 30,33–31,37 sn
  kesiti 1,04 sn ve konuşma bandındaki sinyal/gürültü oranı yalnızca 4,5 dB. 737 dosyası 0,664 sn.
  Gürültülü kayıttaki kesit uzunluğunu sözcüğün tam süresi saymadık.
- [Önceki sistem araştırması](../../tools/audio/research/alerts.md) F-16 tonları ve ses önceliklerini,
  UH-60 için kullanılan MH-60K yaklaşımını ve F-22 sözlerinin hangi bölümlerinin varsayım olduğunu açıklıyor.
  Bu taramada da jetlerde PULL UP veya UH-60M'de LOW ROTOR için ayırt edilebilir özgün kayıt doğrulanamadı.
  F-35A'da sesli uyarılar F-16'dan geliyor. Askeri jetlerin gerçek konuşma tonu veya sözcükleri eşleştirilmiş sayılmamalı.

## Oyunda ölçülen değişim

Uçuş başına 12 saniye, 48 kHz stereo. Jetlerde 220 m/s ve tam art yakıcıda PULL UP, yolcu uçaklarında
70 m/s ve 3,5 m/s alçalışta FIVE HUNDRED, UH-60'ta %91 rotor devrinde LOW ROTOR tetiklendi. İlk anonsun
dosya süresi boyunca, tek kanala indirgenmiş karışımın 300–3400 Hz bandındaki ortalama gücünü ikazları
kapalı aynı senaryoyla karşılaştırdık. Tabloda üç ayrı çalıştırmanın ortancaları var. Tepe, 12 saniyenin
tamamındaki en yüksek kanal örneği. Döngü fazları çalıştırmalar arasında değişiyor.

| Profil | İkaz açık ve kapalı arasındaki fark, dB (önce → sonra) | İkazlı tepe, dBFS (önce → sonra) |
|---|---:|---:|
| F-16 | 3,4 → 4,0 | −1,7 → −3,6 |
| F-22 | 4,2 → 6,0 | −1,6 → −3,1 |
| F-35A | 3,2 → 5,0 | −1,3 → −2,4 |
| F-4E | 2,9 → 4,7 | −1,3 → −1,8 |
| KAAN | 4,0 → 5,9 | −1,5 → −2,1 |
| NF-5 | 3,3 → 4,0 | −1,6 → −2,7 |
| A320neo | 7,6 → 7,4 | −1,8 → −2,2 |
| 737-800 | 8,1 → 7,7 | −4,7 → −5,1 |
| UH-60M | 4,9 → 4,9 | −3,3 → −3,1 |

Altı jette art yakıcının kokpit seviyesi, gövde uğultusu ve kanopi rüzgârı ayarlandı.
İkazların ses düzeyi ayarı değişmedi. Tablo bir konuşma anlaşılırlığı testi değildir. Yolcu uçaklarında
ve helikopterde anons seviyesi için bir iyileşme iddia etmiyoruz.

F-4E yaklaşmasında düşük hızda iki farklı ses üst üste biniyordu. Uçağın kendi darbeli hücum açısı
ikazı ve pedal titreşimi korunurken F-16'dan gelen sabit yaklaşma tonu kaldırıldı.

Dar gövdeli iki uçakta eski fan döngüsü %42,5 N1'de takılırken diğer katman %58'e kadar hızlanıyordu.
Artık aynı şafta ait iki katman geçiş boyunca aynı perdeyi izliyor. UH-60'ta iki türbin tek kayıtta.
Eskiden birinci motor durunca iki türbin birden susuyordu. İki taraftan biri durduğunda çalışan türbinin
perdesi korunuyor ve güç yarıya düşüyor (eş devirde yaklaşık −3 dB). Kayıtta gömülü çift motor vuruşu kalıyor.

## Tekrarlama

Yerel ses paketi, Chromium, NumPy ve SciPy ile proje kökünde çalıştırılır. Tarayıcı sesi kapalıdır.

```sh
node tools/audio/check_profiles.mjs
node tests/audio-narrowbody-fan.test.mjs
node tests/audio-uh60-turbines.test.mjs
node tests/audio-fleet-calls.test.mjs
node tests/audio-f4-aoa.test.mjs
node tests/cockpit-warnings.test.mjs
node tools/audio/offline.mjs --out renders/filo/states --sc states
python3 tools/audio/measure.py renders/filo/states
for run in 1 2 3; do
  node tools/audio/offline.mjs --out "renders/filo/$run" --sc calls,quiet \
    --scenarios ../../tests/audio-fleet-calls.mjs
done
python3 tests/audio-fleet-measure.py renders/filo/1 renders/filo/2 renders/filo/3
```

Önceki sürümü karşılaştırmak için `offline.mjs` çağrılarına `--src` ile o sürümün `src/audio`
klasörünü verip farklı bir çıktı klasörü kullanın. Her sürümde aynı ses paketini ve uçuşları kullanın.
