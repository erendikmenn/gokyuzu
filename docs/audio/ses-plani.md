# Ses planı: daha gerçekçi motor, kokpit ve telsiz sesleri

> **Güncel karar (22 Aralık 2026):** telsiz (ATC) konuşmaları oyundan kaldırıldı. Aşağıdaki telsiz bölümleri geçmiş kaydıdır;
> son hâli `oncesi/online-telsiz-kaldirma` etiketinde.

Durum: araştırma ve ilk deneme seti (2026-12-10). Uygulama aşamaları en altta, durum §7'de.

## 1. Mevcut durum

Gökyüzü'nün ses sistemi sanıldığından çok daha ileri. Eksikler büyük ölçüde **telsiz (ATC)** ve **başka uçaklar**
tarafında. Motor ve uyarı tarafı zaten fiziksel bir modelle çalışıyor.

### Kod

| Dosya | Görev |
|---|---|
| `src/audio/index.js` (1520 satır) | Web Audio karıştırıcı: uçak başına emitter grafiği, kokpit ve dış yol, uyarı sesleri ve ses kuyruğu, olay sesleri, flare, sonik patlama |
| `src/audio/profiles/<uçak>.js` | Uçak tipi profilleri: katmanlar, emitter konumları, kokpit filtresi, uyarı sistemleri |
| `src/audio/alertlogic.js` | Gerçek uyarı sistemlerinin öykünmesi: Honeywell EGPWS 1–6. modlar, A320 FWC, 737 aural warning, F-16 VMS ("Betty"), F-22 ICAWS, UH-60 VWS |
| `src/audio/alert-prefs.js` | Sesli uyarı filtresi (`all` / `critical` / `off`) ve uyarı tonları açık/kapalı |
| `tools/audio/*.py` | Çevrimdışı sentez (`synth.py`, `dsp.py`, `gen_*.py`), ElevenLabs istemcisi (`elevenlabs.py`), M4A kodlama (`encode.py`) |

Uçak tipleri profil dosyalarıyla ayrılıyor. `category` alanı `fighter`, `airliner` ya da `helicopter` olabiliyor.

- **F-16** (F110): `fighterEngineLayers('f16')` kullanılıyor. Katmanlar: 3 whine (lo/mid/hi, N1'e göre çapraz geçiş ve
  pitch), roar lo/hi (arkaya yönlü, alçak geçiren filtre güce bağlı), afterburner, rumble, ECS, yüksek g'de nefes.
- **NF-5** (2 × J85): F-16 kayıtları ×1,18 pitch, iki motor. **F-22** (2 × F119): kendi `f22/` dosyaları.
- **A320neo** (LEAP-1A) ve **B737** (CFM56-7B): `airlinerEngineLayers` kullanılıyor. Katmanlar: 3 fan tonu, buzzsaw
  (N1 > %80), jet lo/hi, reverser, APU.
- **UH-60**: rotor, slap, kuyruk rotoru, türbin, dişli kutusu katmanları. Korunacak.
- **Ortak katmanlar**: dış rüzgâr (q'ya bağlı), kokpit rüzgârı (transonik buffet, süpersonik sessizlik), buffet,
  iniş takımı sürtünmesi ve motoru, tekerlek yuvarlanması, fren gıcırtısı, flap ve kanopi motorları, aviyonik fanı.

### Uzamsal model (zaten var)

- **Gecikmeli zaman (retarded time).** Emitter başına uçağın konum geçmişinden yayılma anı çözülüyor, `DelayNode`
  bu gecikmeyle sürülüyor. Doppler, yayılma gecikmesi ve geçiş zamanlaması bu yüzden fiziksel olarak doğru çıkıyor.
  Süpersonikte kesişim tarama ve ikiye bölme ile bulunuyor.
- 1/r zayıflama, mesafeye bağlı hava soğurması (alçak geçiren filtre) ve uzakta atmosferik türbülans "swish"i.
- Emitter yönelimi: fan tonları önde, jet gürültüsü arkada (`REAR_PTS` tablosu, jet ekseninde koyulaşma).
- Yer yansıması (görüntü kaynağı): geçişte tarak filtre "flanger"ı. Mach konisi kapısı ve sonik patlama.
- `PannerNode` şu an `equalpower`. HRTF kullanılmıyor.
- Kokpit görünümünde dış yol uyutuluyor. Motor sesi stereo pan ve iki kademe alçak geçiren filtreden geçiyor, kanopi
  açılınca filtre açılıyor.

### Performans önlemleri (zaten var)

- Hedef seviyesinin 1,5 sn boyunca −80 dB altında kalan döngüler grafikten ayrılıyor. Seyirde döngülerin yaklaşık
  yarısı uyuyor.
- Sessiz ya da duraklatılmış oyunda ve ana ses 0 iken `AudioContext` askıya alınıyor.
- Telefonda kademeli çözme var: önce uçağın kendi motoru, 5 sn sonra ortak katmanlar, 10 sn sonra uyarılar.
- Dosyalar M4A/AAC (WAV'a göre yaklaşık 8 kat küçük). Döngüler koruma bölgeli `loopStart`/`loopEnd` ile kesintisiz
  çalıyor. Manifest LUFS normalizasyonu yapıyor.

### Varlıklar

`assets/audio/` git'te yok, asset pack'te duruyor: 190 dosya, 5,9 MB. Altında `a320neo/`, `b737/`, `common/`, `f16/`,
`f22/`, `uh60/` klasörleri var. Her ses manifestte `dur`, `lufs`, `peak`, `loopStart`/`loopDur` ve içerik hash'iyle
kayıtlı. Sesli uyarılar daha önce ElevenLabs premade seslerle üretilmiş (Sarah, Bill, Eric, Adam). A320 cavalry
charge ve 737 wailer FlightGear'dan alınmış (GPL-2.0, `CREDITS.txt`).

### Ayarlar

`src/core/settings.js`:

- `volumes`: `{ master: 0.9, engine: 1, voice: 1, atc: 0.8, ambient: 0.8 }`. Ses sistemi bunların karesini uyguluyor
  (algısal eğri).
- `muted`, `alerts.voice`, `alerts.chimes`, `alerts.hud`, `alerts.reduceFlash`.
- `atc: true` ("automatic ATC radio in solo mode").

Ayarlar panelinde (`src/ui/panels.js`) beş sürgü zaten var: Genel ses, Motor, Uyarılar, Telsiz (ATC), Ortam.
Kontroller bölümünde de "Otomatik ATC telsizi" anahtarı duruyor.

**Ancak telsizi çalan bir modül yok.** `G.atc` bus'ı ve `api.atcInput` hazır, ama hiçbir şey bağlanmamış. Telsiz
sürgüsü ve anahtarı şu an hiçbir şeyi değiştirmiyor.

### Eksikler (özet)

1. **Telsiz / ATC**: tamamen eksik. En büyük kazanç burada.
2. **Başka uçaklar**: oyunda yapay zekâ trafiği ya da kol uçağı yok. Ses sistemi tek bir örnekle (oyuncunun uçağı)
   çalışıyor, uzamsal ses havuzu ve voice stealing de yok.
3. **Motor dokusu**: crackle (`roar_hi` içinde −12 dB, `ab` içinde −9 dB) ve AB tutuşma sesi (`ab_lightoff`: whump,
   crackle patlaması) sentezde zaten var. Eksik olan, telefon ve dizüstü hoparlöründe gücün duyulması. Motorun
   enerjisi 40–150 Hz'de, bu hoparlörler 250 Hz altını neredeyse hiç vermiyor.
4. **Kokpit**: F-16 flare sayacı için Betty'nin "COUNTER" / "CHAFF FLARE" uyarıları yok (flare özelliği yeni). Otopilot
   bağlanınca yalnız bir tık sesi var.
5. **Ayarlar**: "Telsiz: açık / az / kapalı" seçeneği yok. Var olan anahtar Kontroller bölümünde ve boolean.

## 2. Gerçek dünya referansı

### Turbofan ve turbojet ses bileşenleri

| Bileşen | Kaynak | Karakter | Neye bağlı |
|---|---|---|---|
| Fan tonu (BPF) | Fan kanatlarının geçiş frekansı = kanat sayısı × N1 devri. LEAP-1A 18 kanat, CFM56-7B 24 kanat | 1–4 kHz arası belirgin ton ve harmonikleri, öne yönlü | N1 |
| Buzzsaw (çoklu saf tonlar) | Kanat ucu süpersonik olunca (yaklaşık N1 > %80–85) her kanadın şok dalgası. Kanatlar arasındaki küçük farklar şaft frekansının tüm harmoniklerini üretiyor | Kalkışta kabinden ve önden duyulan "testere" | N1, kalkış gücü |
| Kompresör/türbin whine | Yüksek basınç kademeleri (N2) | Yüksek frekans, rölantide baskın, savaş jetinin "ıslığı" | N2 ≈ N1 ile ilişkili |
| Jet karışım gürültüsü | Egzoz jeti ile hava arasındaki türbülans. Lighthill: güç ∝ U⁸ | Geniş bantlı kükreme, tepe 100–500 Hz. Jet eksenine 140–150°'de en güçlü | Egzoz hızı ≈ güç |
| Crackle | Yüksek egzoz hızında şok benzeri ani basınç sıçramaları (Gee ve ark., askerî jet ölçümleri) | Yırtılma, çatırtı. F-16 ve F-22'de tam güç ve AB'de baskın | Güç > %90, AB |
| Afterburner | Ek yanma: düşük frekans uğultusu, yanma gürültüsü, ilk tutuşmada "whump" | Çok güçlü alçak bas, gövdeyi titreten | AB kademesi |
| Yanma gürültüsü | Yanma odası | Düşük frekans, maskelenir | Yakıt akışı |
| Spool-up/down | Rotor ataleti: büyük turbofan rölantiden kalkış gücüne 5–8 sn. Savaş jeti (F110) yaklaşık 4 sn | Pitch kayması | FDM'nin N1 tepkisi (zaten modelde) |
| Gövde ("airframe") gürültüsü | Flap ve slat kenarları, iniş takımı | İnişte geniş bant | Hız, flap, takım |

### Kokpit içi ve dışı

- **Airliner kokpiti** motorlardan uzakta. Baskın ses, hızla artan sınır katmanı akışı (yaklaşık 70–80 dBA). Motor
  sesi kalkışta duyuluyor (buzzsaw), seyirde neredeyse yok. Aviyonik fanları sürekli bir zemin oluşturuyor.
- **Savaş jeti kokpiti**: kask ve kanopi yüzünden motor boğuk duyuluyor (≈ 1–2 kHz üstü kesik). ECS (iklimlendirme)
  tıslaması ve yüksek hızda kanopi rüzgârı baskın. Süpersonikte motor sesi öne ulaşmadığı için kokpit görece sessiz.
  Yüksek g'de pilot nefesi duyuluyor.
- **Dışarıda** yönelim belirleyici. Öne fan tonları, arkaya jet kükremesi yayılıyor. Yanından geçen bir uçakta önce
  ıslık, sonra Doppler ile düşen kükreme ve yer yansıması duyuluyor.

Mevcut model bunların hepsini kapsıyor (`interior`, `dir`, `aftDb`, `supersonicQuiet`, `breath`).

### Doppler, mesafe, yön

- Doppler oranı `c / (c − v_r)`. Tek gecikme hattıyla doğru yapılırsa hem pitch hem varış zamanı doğru çıkar.
  Gökyüzü bunu zaten yapıyor. Web Audio'nun eski `setVelocity` Doppler'i kaldırıldı, gecikme hattı doğru yöntem.
- Mesafe zayıflaması: serbest alanda 1/r (−6 dB / mesafe ikiye katlanması). Hava soğurması yüksek frekansları
  km başına onlarca dB kırpıyor (ISO 9613-1), mevcut alçak geçiren eğri buna yakın.
- Yön: `equalpower` panner kulaklıkta ön/arka ve yukarı/aşağı ayrımı yapamıyor. `HRTF` bunu yapıyor ama emitter
  başına yaklaşık 2 konvolüsyon maliyeti getiriyor (Chrome'da HRTFPanner FFT konvolüsyon). Öneri: masaüstünde ve
  kulaklıkta yalnız en yakın 1–2 kaynak için HRTF, geri kalanı `equalpower`. Telefonda her zaman `equalpower`.

### Kokpit uyarıları (zaten var olanlar)

- EGPWS: SINK RATE, PULL UP, TERRAIN, DON'T SINK, TOO LOW GEAR/FLAPS/TERRAIN, GLIDESLOPE, BANK ANGLE, irtifa anonsları.
- A320: cavalry charge (otopilot ayrılma), single chime, C-chord, CRC, STALL, SPEED SPEED SPEED, RETARD.
- 737: wailer, stick shaker, clacker, takım kornası, irtifa uyarısı.
- F-16 VMS ("Bitching Betty"): WARNING, CAUTION, ALTITUDE, BINGO, PULL UP, LG kornası, düşük hız tonu.
- F-22 ICAWS ve UH-60 VWS.

**Eksik:** F-16 VMS'in karşı tedbir uyarıları. Gerçek VMS'te "COUNTER" (karşı tedbir sayısı düşük) ve "CHAFF FLARE"
(tükendi) uyarıları var. Gökyüzü'nün sınırlı flare modunda (10 salvo) bunlar doğal bir eşleşme.

### ATC fraseolojisi

Kaynaklar: ICAO Doc 4444 (PANS-ATM) bölüm 12, ICAO Doc 9432 (Manual of Radiotelephony), FAA JO 7110.65 (ABD).
Türkiye'de uluslararası trafik ICAO İngilizcesi kullanıyor. Yurt içi uçuşlarda Türkçe telsiz konuşmasına izin var
(SHGM), pratikte büyük meydanlarda İngilizce baskın.

| Olay | Örnek (İngilizce) | Kim |
|---|---|---|
| ATIS | "Istanbul information Kilo, time one two five zero, runway three four left in use, wind …" | kayıt |
| Kalkış izni | "⟨çağrı⟩, Istanbul Tower, wind three five zero degrees one two knots, runway three four left, cleared for takeoff" | kule |
| Okuma geri | "Cleared for takeoff runway three four left, ⟨çağrı⟩" | pilot |
| Frekans değişimi | "⟨çağrı⟩, contact Istanbul Departure one two seven decimal two, good day" | kule |
| İlk temas ve tırmanış | "⟨çağrı⟩, Istanbul Departure, radar contact, climb flight level one two zero" | departure |
| Trafik bilgisi | "⟨çağrı⟩, traffic, two o'clock, eight miles, opposite direction, one thousand feet above" | radar |
| Yaklaşma | "⟨çağrı⟩, descend to four thousand feet, cleared ILS approach runway two eight right" | approach |
| İniş izni | "⟨çağrı⟩, wind two niner zero at one five, runway two eight right, cleared to land" | kule |
| İniş sonrası | "⟨çağrı⟩, vacate left when able, contact Ground one two one decimal eight" | kule |

ABD'de (KSFO) "fly heading", "maintain", "cleared to land" ile birlikte, ATIS harfi ilk temasta söyleniyor ("with
information Kilo"). Sayılar ICAO usulüyle söyleniyor: "niner", "tree" (ICAO'da 3, ABD'de "three"), "decimal"
(ABD'de "point").

Türkçe örnek: "⟨çağrı⟩, İstanbul Kule, rüzgâr üç beş sıfır derece on iki knot, pist üç dört sol, kalkış serbest."

**Kurgusallık kuralı:** çağrı işaretleri kurgusal. Oyuncu "Gökyüzü 123" (ya da uçak tipine göre: savaş jetinde "Şimşek
1", helikopterde "Pervane 1"). Arka plan trafiği de kurgusal: "Lale 215", "Seagull 409" gibi. Gerçek bir havayolu ya
da askerî çağrı işareti kullanılmıyor. Frekanslar gerçeğe benziyor ama kurgusal, `CONTRACTS` tarzında belgelenecek.
Ses kaydı ya da gerçek kişi sesi taklidi yok: yalnız ElevenLabs premade sesler ya da Voice Design.

## 3. Web Audio tasarımı

### Sentez mi, örnek mi, hibrit mi?

Önerilen yol **hibrit**. Gökyüzü zaten bu yolda: çevrimdışı sentezlenen, durağan döngüler çalışma anında N1, güç ve
hıza göre pitch, kazanç ve filtre ile sürülüyor.

- **Çalışma anında prosedürel sentez** (oscillator ve noise + filtre ya da AudioWorklet) en esnek seçenek, ama telefonda
  pahalı ve "elektronik" duyuluyor. Yalnız küçük, parametrik işler için: flare sesi, telsiz squelch'i ve hışırtısı.
- **Örnek tabanlı döngü + çapraz geçiş** (mevcut yöntem): ucuz ve doğal duyuluyor. Katmanlar referans N1
  değerlerinde üretiliyor, aralarında `xfade` ve pitch ile geçiliyor.
- **ElevenLabs SFX** deneme sonuçları (aşağıda): döngü modunda bile çıktılar **durağan değil** (seviye 8 sn içinde
  23 dB dalgalanıyor) ve koyu. Doppler'i ve geçişi kendi içinde "pişirilmiş" kayıtlar, oyunun fiziksel Doppler'iyle
  çatışıyor. Motor döngüsü olarak kullanılamazlar. Kullanım alanları: **telsiz sesleri (TTS)**, tek seferlik olay
  sesleri ve doku katmanı malzemesi (örneğin crackle, çevrimdışı durağanlaştırılarak).

### Parametre eşlemesi

| Girdi | Hedef |
|---|---|
| N1 (motor başına, 0,1 sn yumuşatılmış) | Fan/whine katman çapraz geçişi ve pitch, buzzsaw eşiği |
| Güç `pow` = (N1 − rölanti) / (1 − rölanti) | Jet kükremesi kazancı ve alçak geçiren filtresi, crackle (yeni) |
| Afterburner (0–1) | AB katmanı, tutuşma ve sönme sesleri, rumble artışı, crackle (yeni) |
| Gaz kolu | Yalnız N1 yoksa yedek |
| TAS, IAS, q | Dış rüzgâr, kokpit rüzgârı, buffet, gövde gürültüsü |
| Mach | Transonik buffet, süpersonik kokpit sessizliği, Mach konisi |
| AGL, irtifa | EGPWS, irtifa anonsları, yer yansıması |
| Kamera (kokpit/dış) | Bus geçişi, kokpit alçak geçiren filtresi, kanopi |
| Uçuş evresi (yeni) | ATC olayları: yerde, kalkış koşusu, tırmanış, seyir, yaklaşma, iniş |

### Telsiz zinciri (yeni, `src/audio/radio.js`)

Kuru TTS klibi → `HighpassFilter` 350 Hz → `LowpassFilter` 2800 Hz → `WaveShaper` (hafif tanh) → presence tepesi
(1,8 kHz) → `G.atc`. Çevresinde şunlar var:

- **Squelch:** anahtar tıkı (4 ms) ve mesaj sonunda 150–200 ms filtrelenmiş gürültü kuyruğu. Gürültü buffer'ı bir kez
  üretilip tekrar kullanılıyor.
- **Yayın sırasında taşıyıcı hışırtısı:** düşük seviyeli bant geçirgen gürültü.

Oyuncu okuması (readback) aynı zincirden geçiyor ama daha temiz (kendi kulaklığı). Kokpit görünümünde telsiz kask
kulaklığından ortada, dış görünümde biraz kısık duyuluyor.

### Öncelik, ducking ve kuyruk

- Tek telsiz kanalı var, aynı anda tek mesaj (gerçek telsiz de böyle: yarı çift yönlü).
- Kuyruk önceliği: oyuncuya yönelik izin > oyuncuya bilgi > arka plan trafiği. 6 sn'den eski arka plan mesajları
  atılıyor.
- **Uyarılar her zaman önce.** `alertActive` doğruyken yeni telsiz mesajı başlamıyor. Çalan mesaj −10 dB'ye iniyor
  (ducking). Sesli uyarının üstüne konuşma binmiyor.
- Motor ve rüzgâr telsizden etkilenmiyor (gerçekte de telsiz kulaklıkta ayrı).

### Telefon bütçesi

- **Eşzamanlı döngü:** uçak başına aktif döngüler bugün 10–15 (uyuyanlar hariç). Bunlara telsiz için en fazla 1 klip
  ve 1 gürültü kaynağı ekleniyor.
- **Başka uçaklar** (ileride trafik eklenirse): uzak uçaklar için tek bir "uzak jet" döngüsü + panner + filtre (yaklaşık
  4 düğüm). Havuz telefonda 2, masaüstünde 6 kaynakla sınırlı. Öncelik puanı `ref / mesafe` (yüksek ses önce). Havuz
  doluysa en sessiz kaynak 80 ms fade ile çalınıyor (voice stealing).
- **AudioWorklet:** gerek yok. Bütün zincir yerleşik düğümlerle kuruluyor. Worklet telefonda ana iş parçacığından
  bağımsız ama ek bir render kuantumu maliyeti getiriyor, bu iş için gereksiz.
- **Codec:** AAC/M4A (mevcut hat, Safari dahil her yerde çözülüyor). Telsiz için mono, 24 kHz, 32–40 kbps yeterli
  (bant zaten 2,8 kHz'de kesiliyor). Yaklaşık 50 telsiz cümle parçası ≈ 250–400 KB. Opus daha küçük olurdu ama
  eski iOS Safari sürümlerinde `decodeAudioData` desteği kapsayıcıya ve sürüme bağlı. Tek format kalması için AAC.
- **Yükleme:** telsiz klipleri isteğe bağlı ve tembel. Haritanın kalkış paketi ilk anonsa kadar inmiş oluyor, telefonda
  ilk 10 sn'de yükleme yapılmıyor.

## 4. Kaynaklar ve lisans

- **Repo varlıkları:** motor, rüzgâr, olay ve uyarı sesleri yerinde kalıyor (190 dosya).
- **ElevenLabs.** Hesap planı `grant`: ElevenLabs Startup Grants, 12 ay, 33 M karakter. Yardım merkezine göre "tüm ücretli
  planlar ticari lisans içerir". Ücretsiz planda ticari kullanım yok ve "elevenlabs.io" künyesi gerekiyor. Grant planının
  ücretli plan sayılıp sayılmadığı belgelerde açık değil.
  - Varlıklar zaten **CC BY-NC 4.0** (ticari olmayan) dağıtılıyor, yani ticari kullanım hakkı gerekmiyor.
  - Yine de belirsizlik yüzünden `ASSETS-LICENSE` ve `CREDITS.txt` künyesine "elevenlabs.io ile üretildi" ibaresi
    ekleniyor.
  - Beta özellikleri (Beta Services) kullanılmıyor. `eleven_text_to_sound_v3` belgelerde beta diye işaretlenmemiş
    görünüyor. Bu, yayına almadan önce yeniden kontrol edilecek.
- **Freesound vb.:** gerek görülmedi. Kullanılırsa yalnız CC0 ya da CC-BY, künyeyle.
- **Gerçek kayıt yok, ses klonu yok.** Premade sesler (George, Brian, Chris, Roger) ve gerekirse Voice Design
  kullanılıyor. Ses kütüphanesindeki "professional" sesler gerçek kişilerin klonu olduğu için kullanılmıyor.

## 5. Deneme seti (2026-12-10)

Paylaşılan not klasöründe:
`…/side-session-notes/local_cde3a745-…/ses-deneme/`. Üretici betik: `tools/audio/gen_trial.py`.

| Dosya | İçerik | Gözlem |
|---|---|---|
| `f16_ab_flyby.wav` | SFX v3, 9 sn | Güçlü ama Doppler'i içinde: olay sesi ya da menü/tanıtım için uygun, oyunda emitter'a verilemez |
| `f16_ab_loop.wav` | SFX v2 döngü, 8 sn | Ek yeri temiz, ama seviye 23 dB dalgalanıyor ve tepe frekansı ≈ 390 Hz, çok koyu. Motor döngüsü olarak uygun değil |
| `fighter_cockpit_loop.wav` | SFX v2 döngü | Durağan (2 dB), çok alçak frekanslı. Kokpit rumble dokusu adayı |
| `airliner_takeoff.wav`, `airliner_flyover.wav` | SFX v3 | Gerçekçi. Doppler pişmiş, oyun içi motor için değil |
| `airliner_cockpit_loop.wav` | SFX v2 döngü | Durağan, fazla koyu (f90 ≈ 210 Hz). Mevcut `wind_deck` daha iyi |
| `radio_squelch.wav` | SFX v3 | Kullanılabilir. Squelch canlı olarak da üretilebilir |
| `atc_*.wav` + `atc_*_radio.wav` | TTS, kuru ve telsiz önizlemesi | İngilizce cümleler doğal. Türkçe cümlede (`atc_ist_takeoff_tr`) premade sesin aksanı yabancı, Türkçe için Voice Design ile ayrı bir kurgusal ses gerekiyor |

**Harcama:** 701 TTS karakteri + 55,5 sn SFX × 40 = **yaklaşık 2.900 kredi**. Hesapta yaklaşık 24,8 M kalıyor.

**Karar:** motor sesi mevcut sentez yöntemiyle iyileştirilecek (yeni katmanlar). ElevenLabs telsiz için kullanılacak.

## 6. Önerilen kapsam ve öncelik

| # | Aşama | İş | Değer | Maliyet |
|---|---|---|---|---|
| 1 | **d) Telsiz** | `radio.js`: uçuş evresi makinesi (yerde → kalkış → tırmanış → seyir → yaklaşma → iniş), olay tablosu, cümle parçası birleştirme (çağrı işareti + pist + sayı), telsiz zinciri, squelch, kuyruk ve ducking. Arka plan trafiği seyrek (ortalama 45–90 sn'de bir, "az" modunda 3 kat seyrek). Otopilot bağlanınca kısa rutin anons ya da trafik bilgisi. Haritaya göre IST (EN + isteğe bağlı TR) ve SF (EN). ElevenLabs TTS ile yaklaşık 120 parça (≈ 4–6 bin karakter) | Çok yüksek: şu an hiç yok | Orta |
| 2 | **e) Ayarlar** | `settings.radio: 'on' \| 'low' \| 'off'` (eski `atc: false` → `off`), Ses bölümünde segmentli seçim. Sürgüler zaten var. Yerleşim menü oturumuyla koordine edilecek | Yüksek | Küçük |
| 3 | **a) Motor** | Telefon ve tablette psikoakustik bas: alçak bandın 2. ve 3. harmonikleri hoparlörün çalıştığı banda taşınıyor, kulak eksik temeli tamamlıyor (4 düğüm, `?bass=0/1` ile A/B). Crackle ve AB tutuşma sentezde zaten olduğu için yeni katman yok | Telefonda yüksek | Küçük |
| 4 | **c) Uyarılar** | F-16 VMS "COUNTER" / "CHAFF FLARE" (sınırlı flare modu). Otopilot bağlanma tonu airliner'da (A320 sessiz, 737 yalnız tık: gerçeğe uygun kalıyor). Flare sesi zaten var | Orta | Küçük |
| 5 | **b) Uzamsal** | Uzak kaynak havuzu API'si (`audio.remote(id, pos, vel, kind)`): öncelik, voice stealing, 2/6 sınırı, masaüstünde en yakın kaynağa HRTF. **Bugün oyunda başka uçak yok**, bu yüzden tüketicisi olmayan bir API. Öneri: havuz ve testleri yazılsın, trafik ya da kol uçağı görselleri ayrı bir görevde eklensin | Trafik gelince yüksek | Orta |

**Değişmeyecekler:** FDM (JS/WASM) ve replay hash'leri. Ses yalnız uçuş durumunu okuyor. Mevcut uyarı mantığı ve
`alertProbe` testleri de değişmiyor.

**Ölçüm:** her aşamada Mac mini'de masaüstü ve telefon emülasyonu. `audio.debug()` ile aktif döngü sayısı ve
`ctx.baseLatency`, kare süresi farkı (A/B) ölçülecek.

## 7. Uygulama durumu

| Aşama | Durum |
|---|---|
| d) Telsiz + e) ayar | Yapıldı: `src/audio/radio-logic.js`, `radio-data.js`, `radio.js`, `tools/audio/gen_radio.py`, `tests/radio.test.mjs`. Ayarlarda "Telsiz: Açık / Az / Kapalı". 2. üretim (§8): IST 213, SF 206 klip, Eleven v4, gerçek havayolu çağrıları, olay başına 2 varyant, ekranda altyazı (`src/ui/radio-caption.js`). AAC 24 kHz / 24 kbps, toplam ≈ 5,1 MB, klip klip isteğe bağlı yükleniyor |
| c) Uyarılar | Yapıldı: F-16 ve NF-5'te VMS "COUNTER" (sınırlı modda 2 salvo kaldığında) ve "CHAFF FLARE" (tükendiğinde, boş basışta en çok 4 sn'de bir). Sesli uyarı filtresinde bilgi sınıfı |
| a) Motor | Yapıldı: telefon ve tablette psikoakustik bas katmanı |
| b) Uzamsal | Bekliyor: oyunda başka uçak yok. Havuz API'si, trafik ya da kol uçağı eklenince onunla birlikte yazılmalı. Kulaklık için HRTF seçeneği de o aşamaya kaldı (hoparlörde HRTF tını bozuyor, bir "kulaklık" ayarı gerekiyor) |

ElevenLabs harcaması (toplam): deneme seti ≈ 2.900 kredi, telsiz klipleri 5.398 karakter, VMS 57 karakter.
Hesap sayacındaki fark: 8.185.786 → 8.192.440 (6.654). SFX kredileri bu sayaca ayrı yansıyor olabilir.
Telsiz 2. tur: deneme-2 örnekleri 848 karakter; toplu üretim 22.484 karakter (sayaç 8.193.354 → 8.215.870, fark
22.516); konuşma tanıma kontrolü ≈ 85 sn.

## 8. Telsiz konuşması: gerçekçilik araştırması (kullanıcı geri bildirimi sonrası)

Geri bildirim: ilk telsiz sesleri "pilot sesi gibi değil". Kelime kelime birleştirilmiş, fazla temiz ve yavaş.

### Gerçek telsiz konuşmasının özellikleri

Kaynaklar: ICAO Doc 9432 (Manual of Radiotelephony), ICAO Doc 4444 bölüm 12, SHGM fraseoloji yayınları, FAA
çalışmaları (Cardosi 1993, kontrolör-pilot iletişimi ve okuma geri hataları; Morrow ve ark. 1993, standart dışı
fraseoloji), LiveATC kayıtlarının yapısı (yalnız özellik çıkarıldı, ses kullanılmadı).

- **Hız ve ton.** Yoğun frekansta kontrolörler hızlı konuşuyor (kabaca saniyede 5–7 hece). Ton tek düze, kelimeler
  birbirine bağlanıyor, cümle sonları düşmüyor. Pilotlar biraz daha yavaş ve düzensiz.
- **Dolgu ve düzeltme.** "uh", "eee" en çok pilotlarda ve uzun bir değerin (frekans, irtifa, pist) önünde geliyor.
  Kontrolörde daha seyrek, genelde yanlış çağrı işaretini düzeltirken: "Sunturk two one seven, uh, correction, two one
  niner". Türk kontrolör ve pilotlarda "eee" sık.
- **Kısaltılmış okuma geri.** Pilot yalnız izin, değer ve çağrı işaretini tekrarlıyor: "Cleared takeoff three five
  right, Turkish eight seven kilo". "Down to one two zero" gibi kısaltmalar yaygın.
- **Rakamlar.** ICAO: "tree", "fife", "niner", "decimal". ABD'de "three", "five", "point" ve uçuş numaralarında grup
  okuma ("United twenty-eight nineteen"). Türk Hava Yolları gibi şirketler harf-rakam karışık çağrı kullanıyor ("Turkish
  eight seven kilo").
- **Mikrofon tuşu.** Konuşmanın ilk 30–80 ms'i tuşa basılırken yutuluyor. Anahtarlama tıkı ve konuşma bitince squelch
  kuyruğu (0,1–0,3 sn hışırtı) duyuluyor.
- **Kanal.** VHF AM sesi yaklaşık 300–3000 Hz bandında. Telsizde kompresyon ve kırpma var. Uzaktaki istasyonda fading,
  parazit, ara sıra kopma. Pilotun mikrofonu kokpit gürültüsünü de alıyor (airliner'da hava akışı uğultusu, savaş
  jetinde oksijen maskesinin boğuk, rezonanslı tonu ve nefes sesi).
- **İstanbul.** ICAO İngilizcesi, Türk aksanı. Yurt içi trafikte zaman zaman Türkçe konuşma duyulabiliyor. Frekansta
  yabancı havayolları da var.
- **Oyunlardaki eleştiriler.** Kelime parçalarını birleştiren ATC'ler (eski MSFS ve FSX, DCS) robotik ve yavaş bulunuyor.
  Yeni yapay zekâ tabanlı ATC eklentileri bütün cümle sentezi, hızlı tempo ve telsiz efektiyle daha doğal karşılanıyor.

### Uygulama kararları

- **Bütün cümle.** Çağrı işareti ayrı parça (gerçekte de ardından kısa bir duraksama var), cümlenin geri kalanı tek
  parça. Pist ve olay başına bütün cümle, kelime birleştirme yok.
- **ElevenLabs Eleven v4.** Audio tag'ler `[rushed]` ve `[Turkish accent]` (İstanbul kontrolörleri), stability 0.35.
  Etiketlerin sesli okunmadığı konuşma tanımayla doğrulandı. Her olay için 2 varyant: biri dolgulu ya da düzeltmeli.
- **Çağrı işaretleri.**
  - Gerçek havayolu telsiz çağrıları: TURKISH (THY), SUNTURK (Pegasus, PGT), ANATOLIA (AJet, TKJ; doğrulandı),
    San Francisco'da United, Alaska, Southwest.
  - Uçuş numaraları uydurma ve harf-rakam karışık.
  - Savaş jetleri: kurgusal Türk Hava Kuvvetleri tarzı "Kartal 21", "Şimşek 11". SoloTürk boyası: SOLOTÜRK. Türk
    Yıldızları'nın gerçek telsiz çağrısı kamuya açık kaynaklarda bulunamadı, kurgusal "Yıldız Lider" kullanılıyor.
  - Uçuş başına rastgele seçiliyor (İstanbul: Turkish 87K, Turkish 4LT, Sunturk 219, Anatolia 726; SF: United 2819,
    Alaska 512, Southwest 3374). Helikopter: kurgusal "Şahin 21" / "Rotor 21". SF'de F-22 "Raptor 11", F-16 ve NF-5
    "Viper 21".
- **Telsiz zinciri (canlı).** 300–3000 Hz, kompresör (`DynamicsCompressor`), tanh kırpma, yavaş fading (uzak istasyon
  daha derin, kısa kopmalar), açılışta ilk ~50 ms yutma, squelch. Oyuncuya yönelik çağrılarda yalnız hafif seviye
  salınımı (%12), kopma yok: kalkış ve iniş izni anlaşılır kalıyor. Kopma yalnız arka plan istasyonlarında.
- **Pilot tarafı.** Savaş jetinde maske rengi canlı zincirde (≈ 850 Hz tepe, 2,6 kHz üstü kesik). Kokpit uğultusu
  klibe gömülmedi: oyunun kendi motor ve kokpit sesi zaten altında çalıyor, gömülü uğultu parça aralarında kesilirdi.
- **Altyazı.** Her iletim ekranda kısa altyazıyla gösteriliyor.
- **Lisans notu.** Telsizde gerçek havayolu çağrılarının yalnız sözlü kullanımı (kullanıcı onayladı). Logo, boya ya da
  marka yok, havayollarıyla bağ ya da onay iddiası yok. ASSETS-LICENSE güncellendi.
- **İnceleme düzeltmeleri (Opus 5.5 + Codex).** Telsiz özel rastgele akış kullanıyor (`radioRng`, Math.random'a
  dokunmuyor: meydan okumalardaki motor arızası seçimi değişmiyor). Duyulmayan izin (uyarı ya da yükleme yüzünden
  düşen) yeniden veriliyor. Uyarı kontrolü her iletim başlarken (okuma geri dahil). Takılan yükleme frekansı tutmuyor.
  Yeniden başlatma, duraklatma ve sessize alma telsizi durduruyor. İnişe kapalı pist (LTFM 09/27) için iniş izni yok.
  Pist dışı inişte, touch-and-go sonrası "vacate" yok. Pist üzerinde geri taksi ve yakalanmamış iniş koşusunda
  kalkış izni yok. Helikopter sıçramalarında tek izin. F-16 COUNTER / CHAFF FLARE VMS ton önceliğine giriyor.
  Telemetri kodu: açık 1 (eskisiyle aynı), az 2, kapalı 0. `build_all.py --only` mevcut manifesti koruyor.

Örnekler: `…/side-session-notes/local_cde3a745-…/ses-deneme-2/` (`tools/audio/gen_radio_trial2.py`).

### 3. tur: Türk aksanı, yarı Türkçe, cızırtı (kullanıcı geri bildirimi, 2026-12-10)

Kullanıcı ikinci üretimi beğenmedi. Kendi sözü: "türk birisi ingilizce konuşuyor gibi … türk yıldızları ve solotürk'ü
uçuran türkler … yarı türkçe yarı ingilizce … cızırtı falan da ekle. eeee, ıııı, mmmm gibi takılma daha da çok olsun."

- **Sesler.** İkinci üretimde İstanbul kontrolörleri İngiliz aksanlı hazır seslerdi (Daniel, George); `[Turkish
  accent]` etiketi bunu yenemedi. Pilot seslerinde ise etiket hiç yoktu. Şimdi İstanbul'un bütün rolleri ElevenLabs
  Voice Design ile yazılı tariften üretilmiş kurgusal Türk sesleri (`tools/audio/design_voices.py`). Kimsenin kaydı ya
  da klonu yok. Roller: kule, yaklaşma, havayolu kaptanı, savaş ve gösteri pilotu, helikopter pilotu, arka planda iki
  Türk pilot. Seçim ölçüsü: STT'nin İngilizce olasılığının düşük olması (aksan güçlü) ve metnin doğru çıkması.
  Örnekler: kule 0,73, kaptan 0,35, eski hazır ses ≈ 0,9.
- **Yarı Türkçe.** Savaş jeti, gösteri takımı (SOLOTÜRK, Yıldız Lider) ve helikopter pilotunun okuma gerisi yarı
  Türkçe ("Tamam, eee, cleared for takeoff, üç dört sol, Kartal iki bir"). Kendi çağrı işaretini ve pisti Türkçe
  söylüyor. Havayolu kaptanı İngilizce konuşuyor, Türkçe dolgu ve "iyi günler" kullanıyor. Kontrolör ICAO
  İngilizcesinde kalıyor, vedada "iyi uçuşlar" ya da "iyi günler" diyor. Altyazı söylenen Türkçe sözcükleri
  gösteriyor.
- **Tek parça, doğal (kullanıcı: "çok robot gibiler").** Örnekler dinlendikten sonra kullanıcı tek parçayı seçti
  (tavan ≈ 55 bin karakter). Her iletim artık çağrı işaretiyle birlikte tek klip (`to_ltfm_34l_a__thy87k`,
  `pa_clr_to_a_34l__thy87k`). Çağrı işareti ayrı klip olunca tonlama kopuyordu.
  - `natural()` metni gerçek telsiz gibi yazıyor, klip kimliğinden tohumlanıyor: her çağrı işaretinde farklı.
    - Dolgu doğal sıklıkta: İstanbul "eee, ııı..., mmm", SF "uh, um". İletimlerin yaklaşık %75'inde var, en çok iki.
    - Bazen nefes (`[breathes]`), kelime tekrarı ("runway... runway three four left") ve yarıda düzeltilen frekans
      ("one one eight... eee, one one eight decimal three").
    - Pist ya da frekansın ortasına dolgu girmiyor.
  - Klip başına konuşma hızı 0,95–1,08 arasında değişiyor. Stabilite 0,35'ten 0,2'ye indi.
  - Tasarım sesleri aksanlı olduğu için ses etiketi yok; bu her klipte yaklaşık 26 karakter kazandırdı.
  - Gösteri ekibi sohbeti: SOLOTÜRK ya da Yıldız Lider havadayken arka plan yerine ara sıra kendi arasında konuşuyor
    ("Solo iki, smoke on, sola dönüyoruz, ready... now" / "İki, smoke on, tamam"). Türkçe komut, İngilizce havacılık
    terimleri.
  - Tek parçada her pist ucu her çağrı işaretiyle çarpılıyor: 18 uç, çağrı işareti başına yaklaşık 7 bin karakter. Bu
    yüzden çağrı işaretleri azaltıldı:
    - İstanbul: Turkish 87K, Kartal 21, Şahin 21, SOLOTÜRK, Yıldız Lider. Gösteri boyaları yalnız İstanbul'da.
    - SF: United 2819, Viper 21 (bütün savaş jetleri), Rotor 21.
    - Olay başına tek ifade. 690 klip, 55,9 bin karakter.
- **Cızırtı.** Canlı zincirde taşıyıcı hışırtısı yaklaşık 2,5–3 kat arttı. Yeni çıtırtı katmanı eklendi: saniyede
  yaklaşık 25 kısa patlama ve iletim başına birkaç yoğun cızırtı patlaması. İkisi de yumuşak kırpıcıya giriyor ve
  sesle birlikte doyuyor. Squelch kuyruğu 0,26 sn.
- **San Francisco** da tek parça, doğal yöntemle yeniden üretildi.
