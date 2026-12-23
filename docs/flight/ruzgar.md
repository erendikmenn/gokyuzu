# Rüzgâr, türbülans ve sıcaklık sapması (plan C1)

Uçuş modelleri (sabit kanat `src/flight/fixedwing.js`, helikopter `src/flight/helicopter.js`) ve Rust ikizleri
(`rust/gokyuzu-fdm/src/fixedwing.rs`, `helicopter.rs`) artık bir hava kütlesinde uçar. Ortak kod
`src/flight/weather.js` ↔ `rust/gokyuzu-fdm/src/weather.rs` (bit-aynı).

## Açma / kapama

```js
model.setWeather({ windFromDeg: 300, windKt: 18, gustKt: 28, turbulence: 'light', oatDevC: 20, seed: 42 });
model.setWeather(null);   // kapalı: eski aritmetik, bit-aynı
```

- `windFromDeg`: rüzgârın **geldiği** yön (meteorolojik, gerçek kuzey), `windKt`: 10 m'deki ortalama hız.
- `gustKt`: hamle (0 = yok). `turbulence`: `'none' | 'light' | 'moderate' | 'severe'` ya da 0…1.
- `oatDevC`: ISA'dan sıcaklık sapması (±40 °C'ye kırpılır). `seed`: türbülans tohumu (varsayılan 0x9e3779b9).
- `clouds: { kind, seed, keepClear, share }`: `?hava=` ile görünen bulutların havası (sarsıntı, akıntılar, microburst, ıslak pist, hafif buz). Resimle
  aynı liste; rüzgâra eklenir ve verilmezse hiçbir hesap yapılmaz. `share` (0-1, yoksa 1) havanın ne kadarının hissedileceği: uçuşta değişince üç saniyede oturur. Ayrıntı, rakamlar ve kaynaklar: `docs/visual/hava.md`, "The air".
- Ayar reset'ler arasında kalır; her reset türbülansı aynı tohumla yeniden başlatır (tekrarlanabilir).
- Varsayılan: hava yok. `setWeather` hiç çağrılmazsa ya da `null` verilirse model bugünküyle bit-aynı
  (testler 34a ve sabit kanat "setWeather(null)" satırı).
- Görev / senaryo ayarı: `setWeather` sim komutu (`src/sim/commands.js`), `FlightView.setWeather`,
  `WasmFixedWing/WasmHelicopter.setWeather` (WASM: `gk_fw_set_weather`, `gk_he_set_weather`).

## Fizik

**Rüzgâr profili (kesme).** 1/7 kuvvet yasası: `W(agl) = Wref · (clamp(agl, 2, 300) / 10)^(1/7)`. 300 m'nin
üstünde sabit. Dünya ekseninde rüzgâr d yönünden: `wx = −sin d · W`, `wz = cos d · W` (x doğu, z güney).

**HUD.** α/β için modelin yayınladığı `aoa` / `sideslip` kullanılır. Bunlar havaya göredir ve her host (JS, worker,
WASM) yayınlar.

**Yer teması.** Statik sürtünme ('takılı' durum) yer hızına bakar. Takılıyken rüzgârın yaw momenti uçağı döndürmez.

**Hava hızı / yer hızı.** Kuvvetler hava göreli hızdan (`_vb = R⁻¹(v − (rüzgâr + hamle))`) çözülür. Konum, yer
teması, yer hızı, iz (track) ve seyrüsefer eylemsizdir (`velocity`). Okumalar:
- `airspeed`, `ias`, `mach`, `aoa`, `sideslip`: havaya göre.
- `velocity`: yere göre (HUD GS, harita, FPM).

**Havada reset.**
- Sabit kanat: istenen hız havaya göredir; yer hızı hava hızı + rüzgârdır. İz, `atan(W/TAS)` kadar kayar.
- Helikopter: istenen hız yere göredir; `speed: 0`, nokta üzerinde hover demektir. Trim, burun ekseni boyunca hava
  hızıyla yapılır (karşı rüzgâr eklenir; arka rüzgârda trim 0 hava hızında kırpılır, başlangıç yine hover). Yan
  bileşeni AFCS tutar.

**Türbülans (Dryden, MIL-F-8785C).**
- Alçak irtifa (h = max(agl, 3), hl = min(h, 305 m)):
  - `Lw = hl`, `Lu = hl / (0,177 + 0,0027·hl)^1,2`.
  - `σw = 0,1·W20`, `σu = σw / (0,177 + 0,0027·hl)^0,4`.
  - `W20 = max(45 kt·t, 0,93·W)` (t = şiddet 0…1).
- 610 m üstü: L = 533 m, σ = 1,5 / 3 / 6 m/s (hafif / orta / şiddetli). 305 ile 610 m arası doğrusal geçiş.
- Hamle tabanı: `σu ≥ (hamle − rüzgâr)/3`.
- Birinci derece süzgeç: `a = 1/(1 + V·dt/L)`, `g = a·g + σ·√(1 − a²)·n`. v ve w eksenleri L/2 kullanır.
- Gürültü: xorshift32 ve 4 × 16 bit toplamı (Irwin–Hall) ile Gauss; platformdan bağımsız, JS ve Rust'ta bit-aynı.
- Eksenler: u başa göre, v sağa, w yukarı; dünya eksenine döndürülür.

**Sıcaklık (OAT).**
- `isa(h, out, dT)`: basınç aynı kalır, T += dT, ρ ∝ 1/T. Yoğunluk irtifası buradan gelir: kaldırma, sürükleme,
  rotor ve TAS↔CAS dönüşümleri bunu görür.
- Motor sönümlemesi (lapse) standart gün `sigmaIsa` ile çalışır. Sıcaklık etkisi ayrı bir çarpandır:
  - Jet savaş uçağı: `clamp(1 − 0,006·dT, 0,75, 1,08)`.
  - Yolcu jeti (flat-rated): dT ≤ 15 iken 1, üstünde `max(0,6, 1 − 0,008·(dT − 15))`.
  - Turboşaft (UH-60): `clamp(1 − 0,008·dT, 0,7, 1,05)`, kullanılabilir güce uygulanır.

**Otopilot yan rüzgâr (sabit kanat, `fixedwing-autopilot.js` ↔ `autopilot.rs`).**
- LOC ve route-approach, NAV ile aynı sürüklenme düzeltmesini kullanır (`heading − track`, ±0,3 rad). Son yaklaşma
  rüzgâra crab yaparak eksende kalır.
- Yolcu jetlerinde flare'in 5 m altında decrab yapılır:
  - rudder (yan kayma komutu) burnu pist yönüne çevirir;
  - ≤ 5° rüzgâr tarafı kanat aşağı yatış, yanal hızı eksene tutar (PI).
- Savaş uçaklarında autoland yok; davranış değişmedi.
- İkisi de yalnız hava hareketliyken çalışır (`windKt`, `gustKt` ya da `turbulence` > 0). Hava yokken ya da yalnız OAT
  veya seed verildiğinde LOC ve flare yasası staging ile bit-aynıdır (kayıtlar karşılaştırıldı).

**Helikopter AFCS.**
- Pedallar ortadayken burnu bağıl rüzgâra çeviren yasa (8–12 m/s) artık `min(hava hızı, yer hızı)`'na bakar. Yan
  rüzgârda nokta üzerinde hover'da baş tutulur. Arka rüzgârda yer hızı yüksek, hava hızı ≈ 0 iken burun avlanmaz.
- Hız tutma, hover civarında yer hızını, ≈30–50 kt'den sonra hava hızını kullanır. Cruise tutma bu yüzden rüzgârda IAS
  tutar.
  - Harman ağırlığı yakalama anında donar; pilot çubuğu oynatırken ya da oturma (settling) sırasında güncellenir.
  - Her karede güncellenen bir harman, arka rüzgârda tutulan büyüklüğü hava hızına göre monoton olmaktan çıkarıyordu
    (eğim `1 − W·b'`). Hold hover'a kaçıyordu.
  - Rota takibi (NAV) harmanı 1'de tutar: hover'dan bağlansa da hızı hava içinden tutar (bağlanma anından bağımsız).
  - Havada reset (hava açık): harman, tutulan hız ve ivme geçmişi ilk örnekten birlikte kurulur (reset hızı burun
    ekseni boyunca hava hızıdır, geri besleme yer hızıyla harmanlıdır; eskiden AP kapalı helikopter yere iniyordu).
- Hover/cruise seçimi (cruise'dan hover'a geçiş, nav devri) yatay yer hızına bakar (düşey hız seçimi etkilemez).
- Rüzgâr yasaları (reset tohumu, yer hızı / hava hızı sensörleri) yalnız hareketli havada (`windy`) açılır: `{}`,
  `{seed}`, `{windKt: 0}` nesneleri havasız ile bit-aynıdır (34o). `setWeather` sensörleri, önceki ya da yeni ayardan biri
  hareketli havaysa örnekler (rüzgârdan rüzgâra çağrılar da dahil); iki taraf da sakinse örneklemez.
- Reset ile ya da hareketli havayı açan/kapatan `setWeather` ile aynı karede AP bağlanırsa sensörler o an örneklenmiş
  olur (`_sampleSens`): AP yeni durumu yakalar.
- Destekli iniş ("İnişe geç") rüzgârda: yavaşlama komutu düştükçe harman da komutun harmanına iner (≈ 30 kt altında
  yere göre frenleme); komut 0'a inince hover tutucuya geçer. Arka rüzgârda cruise tutucu havaya göre geri uçup
  rüzgâra dönüyordu.
- Rüzgâr yoksa bunlar eskisiyle bit-aynıdır. Aşağıdakiler ise staging'de rüzgârsız da var olan hatalardı ve
  havasız davranışı da değiştirir:
  - AP kapanınca (pilot, SAS kapat/aç, yerde bırakma; motor / kuyruk rotoru arızası AP'yi kapatmaz) eller serbest hız tutucu o anki hızı alır. Önce AP'nin ya
    da rotanın girişte yakaladığı hıza dönüyordu (hover'dan NAV ile 110 kt'a çıkıp AP kapatınca 30 s'de 8 kt, +133 m).
  - NAV'dan çıkış ve cruise → hover geçişi yatay yer hızına bakar (`hypot(gsF, gsR) < 9`); dik alçalma/tırmanma
    cruise seçtirmez.
  - Rota silinip hover seçilince hover trimi, integratörler ve konum referansı pilot devralmasındaki gibi yenilenir
    (yatış sonrası 60 s'de 441 m sürüklenme → doğrudan hover bağlamayla aynı: 35 m'de durur, sonra noktayı tutar).
  - Reset sonunda (ve hareketli hava açılıp kapanınca `setWeather` sonunda) AFCS sensörleri o anki durumdan örneklenir (`_sampleSens`): aynı karede bağlanan AP
    yeni uçuşu yakalar (önce önceki uçuşun hızını tutuyordu); park hâlinden havada reset sonrası AP hemen bağlanır.
  - Değişen havasız parite kayıtları: `landing` (reset sonrası AP artık reddedilmiyor; senaryo ikinci komutu yalnız AP
    kapalıysa veriyor), `climb` (50 s'de AP kapanınca), `turn` (SAS kapat/aç), `assist-lift` (hover'a +0,35 m/s
    tırmanırken geçiş bir kare erken: 3B hız yerine yatay). Ayrıca `assist-city` ("İnişe geç" AP'yi karenin sonundaki
    yükseklikle bağlar; ikinci iniş isteği de SAS kapalı olduğu için reddediliyor, `noRunway`: oyunda SAS düğmesi yok,
    yalnız kaydedici), `assist-water` (aynı yükseklik yakalama; < 0,1 m), `route-heli` (yalnız O komutundaki rehberlik
    anlık görüntüsü) ve `route-heli-edit` (iki neden: O'dan önce rota rehberliği tazelenir ve taze AGL). Diğer havasız
    helikopter kayıtları staging ile bayt bayt aynı. Güdümlü hover devralma ve GPU devam düzeltmeleri hiçbir kaydı
    değiştirmedi; yeni kayıtlar `route-heli-land40` (40 m/s güdümlü hover'da "İnişe geç") ve `route-heli-arrive-land`
    (3 km rota varışında iniş, ardından yalnız kolla kalkış).
  - SAS kapalıyken O, rota ve "İnişe geç" reddedilir (`engage` `enabled`'a bakar; havada reset sonrası da).
  - O ve rota bağlarken yükseklik referansı o anki konumun altındaki yüzeyden (`_aglCG`): çatı kenarını geçtiği
    karede O ve "Rotayı uç" (güdümlü hover) artık terk edilen zemine göre yakalamıyor (48,4 m yerine 98,4 m → 149 m'ye
    tırmanış; 35f bir karelik yolu kaplayan 12 başlangıçta, özel sensöre bakmadan).
  - O'dan önce rota rehberliği tazelenir (`_updateNav(0)`): aynı karede eklenen noktalar NAV olarak bağlanır.
  - Eller serbest tutucu tohumlanırken `settling` temizlenir: SAS çubuk hareketi sırasında kapatılıp açılınca hedef
    hız kaymaz (77 → 48 kt yerine 77 kt).
  - "İnişe geç" rotanın son noktasına güdümlü hover'dayken AFCS'e dokunmaz; iniş mantığı staging'deki a71d3b6 ile
    aynıdır. Güdümlü hover noktaya uçmayı sürdürür, iniş orada olur, rota varışta tamamlanır (35l: noktaya 0,7 m,
    `active` 1; yalnız kolla yeniden kalkışta rota geri alınmaz, 13,6 m). Rota uzatılır ya da "Direkt git" verilirse
    iniş yeni son noktaya uçup orada olur (35i, 35o). Yeniden seçim ve yeniden yakalama yapılmadığından şu ara adaylardaki
    gerilemeler yok:
    - 40/45 m/s'de 40 kt seçici cruise seçip noktayı geçmiyor (35j, 35n);
    - deniz üstünden kıyı noktasına varışta su üstünde asılı kalmıyor (35m);
    - çatı kenarında bayat radar yüksekliğiyle tırmanmıyor (35k; 35p: kenardan 30 kare önce uzak nokta eklense de en çok
      109 m).
  - `setWeather` sensörleri, önceki ya da yeni ayardan biri hareketli havaysa örnekler (rüzgârdan rüzgâra da); iki taraf
    da sakinse örnek yaşı değişmez (40 kt eşiğinde aynı karede O, ayar çağrılmamış gibi seçer).
  - GPU sonrası devam (`gpu-resume.js`): rotayı uçmayan (`lnav: false`) bir tutucu, rota haritaya geri konmadan önce
    bağlanır; rota haritada seçilmemiş kalır. Önce O rotayı alıp NAV'a geçiyordu (350 m cruise → 30 s'de 520 m, 32°
    dönüş). Kayıtlı LNAV yine NAV ile döner. Worker'da sıra mesaj sırasıdır (komut, sonra rota gönderileri).

## Ölçümler (JS testleri)

| Durum | Sonuç |
|---|---|
| Galile değişmezliği (sabit rüzgâr, kesmesiz) | 1e-11 m |
| Kalkış koşusu, 15 kt karşı / arka rüzgâr | −%20 / +%11 |
| ISA +30 kalkış koşusu | +%27…34 |
| Orta türbülans, nz RMS | 0,12–0,16 g |
| Dryden σ (istatistik) | ±%10 içinde |
| UH-60, 20 kt karşı rüzgârda hover (≈ 24 kt hub'da) | güç = aynı hava hızında sakin hava trimi (%0,0); sakin hover 1792 kW → 1456 kW |
| UH-60, 15 kt yan rüzgârda hover | sapma < 8 m, baş 0°, disk rüzgâra yatık |
| UH-60, 12 kt arka rüzgârda `speed: 0` reset | başlangıç GS 0, 20 s'de sapma 4,9 m |
| A320 / 737 AP iniş, 15 kt yan rüzgâr | temas eksenden 1,9 / 2,5 m, baş 0,6 / 0,5°, yatış 4,6 / 4,9°, çökme 0,83 / 0,82 m/s (önce 170 m kaçıyordu) |
| A320 / 737 AP iniş, 25 kt yan rüzgâr | temas 2,3 / 3,3 m, baş 0,2 / 0,4°, çökme 0,87 m/s |
| Rüzgârlı tırmanış 150→600 m, 25 kt karşı rüzgâr | süre ±%5, yerde mesafe −%11…−24 |
| UH-60 cruise hold, 20 kt arka rüzgâr, 77 / 70 kt GS (350 m) | 90 s boyunca her karede cruise, IAS sapması ≤ 0,33 kt |
| UH-60 karşı rüzgârda hover, nav bağla ve temizle | hover'da kalıyor, 60 s'de sapma 0,4 m |
| UH-60 havada reset, AP kapalı, eller serbest, 20 / 30 kt arka rüzgâr, 50–77 kt GS | 90 s'de irtifa ±4,2 m, IAS ve GS sabit (önce 70 kt / 20 kt'ta 58,7 s'de yere iniyordu) |
| UH-60 destekli iniş, 100 kt GS, 30 kt arka rüzgâr (350 m) | 137 s'de temas (önce 600 s'de hâlâ cruise) |
| UH-60 NAV 110 kt, 12 kt karşı rüzgâr, hover'dan / 80 kt'tan bağlama | ikisi de 110,0 KTAS (önce 129,5 / 110,0) |
| UH-60 `setWeather` ile aynı karede AP | 43,65 KIAS = bir kare sonra bağlama (önce 75,6) |
| UH-60, ISA +20 / 1000 m | kullanılabilir güç 2752 → 2311 kW, HOGE gücü 1846 → 1890 kW |

Testler:
- `tests/fixedwing.test.mjs`, "weather" bloğu, her uçak için:
  - `setWeather(null)` bit-aynı;
  - Galile değişmezliği;
  - yan rüzgârda reset;
  - karşı ve arka rüzgârda koşu;
  - 30 kt yan rüzgârda (hamle 42) park;
  - türbülans tohumu tekrarı;
  - ISA +30;
  - rüzgârlı tırmanış (tüm uçaklar);
  - 15 / 25 kt yan rüzgârda AP iniş (yolcu jetleri).
  - sakin ayarlar (yalnız tohum, sıfır rüzgâr): LOC sürüklenme ve decrab kapalı, iniş izi havasız ile bit-aynı.
- `tests/helicopter.test.mjs`, 34a–n (34i NAV'ın bağlandığını da doğrular; 34j cruise→hover seçicisi yer hızında;
  34k eller serbest reset; 34l destekli iniş; 34m NAV hava hızı; 34n bayat sensörle bağlama); 35a–d havasız AP mod
  geçişleri.

**Parite kayıtları** (native, WASM replay, canlı):
- sabit kanat: `wind-takeoff`, `wind-climb`, `wind-landing`;
- helikopter: `wind-takeoff`, `wind-hover`, `wind-climb`.
- yalnız native ve WASM replay (canlı harness koşmuyor): helikopter `wind-handsoff`, asist `assist-wind-land`, rota
  `route-heli-wind` ve havasız `route-heli-land40`, `route-heli-arrive-land` (rota kimlikleri kaymasın diye listenin sonunda).

## Açık işler

- **`nav/speed.js`.** Mach↔CAS dönüşümleri dT'yi bilmiyor (küçük etki).
- **Helikopter.**
  - Yan rüzgârda reset trimi yanal bileşeni içermiyor (AFCS birkaç saniyede oturtuyor).
  - Kullanılabilir güç iletim sınırıyla (3400 shp) `min`'lenmiyor. Rüzgârdan bağımsız, önceden var olan bir durum:
    ISA+20 / 1000 m'de kullanılabilir kayıp gerçekte 2535 → 2311 kW.
- **Assist (assist.js).** İz hatasıyla (`trackCmd − track`) çalıştığı için rüzgârı kendiliğinden düzeltir. Yan rüzgârlı
  bir assist iniş testi henüz yok; senaryolar oturumu görevleri `seed` ile tekrarlanabilir kuruyor.
- **A320 `betaMax`.** 8° yeterli çıktı: 25 kt'de decrab sonrası temas başı 0,2°. Denetimdeki 8 → 15 önerisi
  uygulanmadı.
- **Yan rüzgâr autoland sınırı yok.** A320'de temas noktası 35 kt'ta −29 m, 40 kt'ta −73 m kayıyor (pist dışı); B737
  35 kt'ta motorunu yere vuruyor. AP bu koşulu reddetmiyor ve uyarmıyor. Hava UI'ı açılmadan önce bir sınır ya da
  uyarı gerek.
- **Sert yan rüzgârda AP hover.** 45–60 kt yan rüzgârda 60 s'de 84–87° dönüyor. Olası neden: `wF = smoothstep(15,
  28, V)` hava hızına bakıyor.
- **Hamle adımı.** Önceki alt adımın `ad.V` / `psi` değerlerini kullanıyor (etkisi ≈ 2e-4 m).
- **Savaş uçağı wind-landing kayıtları.** Elle flare'de kazayla bitiyor; kaza sonrası parite kapsanmıyor.
- **Helikopter NAV.** Rota hızında IAS ile TAS karışıyor. Bu önceden vardı ve düzeltmek havasız yolu da değiştirir;
  ayrı iş.
- **Hover modunda `ap.speed`.** Hover'da tutulan değer yayınlanıyor; 0 yayınlamak havasız kayıtları değiştirir.
- **OAT uçuşta değişirse** helikopter trim tablosu ancak bir sonraki reset'te yenilenir.
- **Worker yanıtı.** `setWeather`'ın worker yanıtı tahminle (normalize) dönüyor; worker tarafı normalize edilmiş değeri
  geri yollamıyor.
- **Statik sürtünme.** Takılı durum yaw momentine bakmıyor; staging'de de var, rüzgârdan bağımsız.
- **Destekli inişte arka rüzgâr.** Hover tutucu arka rüzgârı kuyruktan alarak tutuyor (30 kt'ta havaya göre ≈ 25 m/s
  geri); burnu rüzgâra çevirmiyor.
- **Destekli iniş ve aynı karede `setWeather`.** Ertelenmiş yeniden bağlama (`recapture`) kaldırıldı; yerine sensörler
  reset/`setWeather` anında örnekleniyor. Rota takılıyken aynı karede "İnişe geç" 140 s'de iniyor (34p).
- **HUD α/β.** Eşik staging gibi yer hızı (`|v|² > 25`) ve hava hızı > 5 m/s; park hâlinde yan rüzgârda 0. Üstünde
  modelin yayınladığı değerler (sakin havada staging'den ≤ 0,14° fark, Fable kabul etti; UH-60 kayma tuğlası ≤ 1,67 px).
  İsteğe bağlı: havasızken staging'in atan2 yolu korunabilir (HUD hava durumunu bilmiyor). HUD için düğüm testi yok.
- **NAV'dan devralmada `_aglCG`.** "İnişe geç" NAV modundan `engage(_sens)` ile devralıyor (eski davranış); taze AGL
  kullanmıyor. NAV hover dışı tutucu barometrik olduğundan etkisi yok, ama tutarlılık için ayrı iş.
- **Rota bitmeden inişten sonra destekli kalkış.** NAV'dan ya da güdümlü hover'a varmadan "İnişe geç" ile inince rota
  etkin kalıyor; destekli kalkış rotayı geri alıp noktaya uçuyor (a71d3b6'da da var). Ürün kararı: temasta varış
  yarıçapı içindeyse `route.sequence()` ya da destekli kalkışta NAV'a kendiliğinden bağlanmama.
- **İniş sırasında "Rotayı uç".** İnişi iptal etmiyor.
- **Hızlı güdümlü hover.** ≥ 60 m/s'de 50–100 m öndeki noktaya güdümlü hover 400 m'den fazla taşınca NAV'a dönüp düz
  uçup gidiyor (kök neden `toNav` / LNAV; a71d3b6'da da var).
- **Yakın kıyı ötesine uzatma.** Rota kıyının hemen ötesine uzatılınca güdümlü hover su üstünde kalabiliyor.
- **HUD aşaması.** İniş NAV ile uçarken HUD aşaması "slow" kalıyor.
- **WASM komut sırası.** `wasm-model.js` (O karesinde boş isim, "İnişe geç"ten önce `_syncRoute` yok).
- **Test boşluğu.** O'dan hemen önce `setWeather(null)` / `{}` / `{seed}` ile 40 kt geçişini karşılaştıran test yok.
- **METAR vekili kapsam dışı.**
