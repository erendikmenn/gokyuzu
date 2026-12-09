# Yüklü dönüşte stall: savaş uçağı kanunu ve stall uyarısı (2026-12-09)

Staging geri bildirimi: "uçak full gazda olmasına rağmen sağa doğru yatıp kendimi full çekersem stall moduna
düşebiliyorum. Bu normal mi?"

## Fizik

Stall, hızla değil hücum açısıyla (AoA) ilgilidir. Yük faktörü n arttıkça stall hızı √n ile yükselir (accelerated
stall): 60° yatışta düz uçuş için 2 g gerekir, stall hızı ≈ 1,41 × VS1g olur. Tam gaz stall'ı engellemez. Yalnızca
hız kaybını yavaşlatır ve toparlanmayı kolaylaştırır. Kanat CLmax'ı aşarsa itki ne olursa olsun stall olur.

- **F-16 (FBW):** FLCS'de AoA sınırlayıcısı (≈25°) ve g sınırlayıcısı (+9 g) var. Çubuk sonuna kadar çekilse de
  normal uçuşta stall olmaz. İstisna, enerjisi bitmiş dikey manevralardır: tepede hız sıfıra yaklaşınca limiter
  AoA'yı tutamaz. Gerçek F-16'nın derin stall vakaları da bu bölgededir.
- **F-5 / NF-5 (mekanik kumanda, SAS):** limiter yok. Pilot CLmax'ın ötesine çekebilir. Stall'dan önce güçlü buffet
  gelir, sonra kanat sallanması ve burun kayması (nose slice) olur. Çubuk bırakılınca toparlanır.
- **F-22 (FBW + itki vektörü):** post-stall bilerek açık. Tam çekişte 60° AoA'ya kadar kontrollü uçar.

## Ölçüm (staging 21cc6ae, assist kapalı)

Tam gaz, 60° sağa yatış tutuluyor, 3 s sonra tam geri çubuk 37 s tutuluyor (3–6 km, 200–350 KIAS):

| Uçak | Tam çekiş | Kısmi çubuk (0,3–0,5), sürekli dönüş |
|---|---|---|
| F-16 | stall yok, AoA ≤ 30,8° (stall ≈ 36°) | stall yok |
| NF-5 | ≈ 1 s sonra stall, sürekli stall'da; uyarı **stall ile aynı anda** | **0,3 çubuk @250 kt: 15. saniyede stall** |
| F-22 | post-stall (63–71°), bilerek | 0,3 çubuk @160 kt: stall (848 kare) |

Assist açıkken (varsayılan) hiçbir uçak stall'a girmiyor: assist'in AoA koruması stall − 2°'de çalışıyor.

480 koşuluk F-16 taramasında (1–14 km, 140–500 kt, 0–135° yatış, rölanti/MIL/AB, iki ağırlık) 9 koşu stall'a
girdi. Hepsi rölantide ya da düşük hızda tam çekişle loop'a girip tepede 25–80 KIAS'a düşen dikey manevralardı.
Kullanıcının tarif ettiği tam gaz + yatış senaryosu bunlardan biri değil.

## Bulunan hata

Savaş uçağı kanununda g komutunun AoA tavanı `aMax = min(alphaLimit, stall + 25°)` idi. F-16'da 25°, stall'ın
altında kalıyor. NF-5'te 26°, F-22'de 60° ise stall'ın üstünde. Talep edilen g karşılanamayınca (sürekli dönüşte hız
düştükçe) `alphaForN` stall açısını döndürüyor. Bu yüzden kısmi çubukta bile AoA CLmax'a oturup stall sınırında
geziniyordu. NF-5 spec'indeki "yarım çubuktaki g komutu stall'ın altında kalır" iddiası tutmuyordu.

Çubuk yarıyı geçince post-stall komutu `aOver = max(stall − 3° + …·k², alphaForN(n))` aynı nedenle hemen stall
açısından başlıyordu.

## Düzeltme (JS + Rust ikizi)

Fable incelemesinden sonra ikinci turda sıkılaştırıldı.

- **g komutu tavanı:** `fixedwing-fcs.js` / `fcs.rs` içinde `aG = min(aMax, stall − fcs.alphaCapMargin)`. Tavan yalnız
  bu anahtarı taşıyan `fighter` kanunlu uçaklarda etkin: NF-5 ve F-22, ikisinde de 4°. g komutu ve otopilot bu tavanı kullanıyor (CL ≈ 0,97 CLmax, dönüş performansı kaybı ≈ %3).
  - Sürekli dönüşte hız düştükçe AoA tavanı ≈ 1,5° aşıyor. 4°'lik pay, bu aşmayı uyarı eşiğinin altında tutuyor;
    ilk turdaki 3° pay buna yetmiyordu.
- **Post-stall rampası:** çubuk yarıyı geçince, g talebi `aG`'de karşılanamıyorsa (`nForAlpha(aG) < n`) komut
  `aOver = aG + (aMax − aG)·k²` oluyor. Rampa tavandan başladığı için iki bölge sıçramasız birleşiyor.
  - Eskideki `max(…, alphaForN(n))` taban terimi kaldırıldı; artık ölü koddu.
- **F-16 değişmiyor:** anahtarı yok, yani `aG = aMax`. F-16 yapı gereği bit-identical.
  - İkinci turda tavan bütün savaş uçaklarına uygulanıyordu. Alternatif flaplar açıkken M0,9–1,05'te stall açısı
    ≈ 28,8°'ye iniyor ve stall − 4° 25°'in altına düşüyordu (13 km, M0,95: komut 24,77°; Codex). Anahtarlı biçim
    bunu kaldırdı.
- **NF-5 stall uyarısı stall'dan önce:** yeni spec anahtarları `fcs.stallWarner: true` ve `shakerCL: 0.99`.
  `warnings.stall` (0,2 s'de bir güncellenir) şöyle çalışıyor:
  - **Eşik:** 737'nin stick shaker'ı gibi CL = 0,99 CLmax'ta yanıyor. Bu, Mach'a göre stall'dan 2,0–2,5° önce
    demek ve g komutu tavanının (0,97) üstünde.
  - **Histerezis:** uyarı 1° daha düşük AoA'da sönüyor, böylece türbülansta yanıp sönmüyor.
  - **AoA hızı öncüsü:** karşılaştırmada AoA yerine `α + ½·max(0, aCmd − α)` kullanılıyor. Bu, kanunun AoA
    izleme döngüsüne göre AoA'nın ≈ 0,35 s sonraki değeri. Hızlı tam çekişte uyarı stall'dan ≈ 0,5 s önce
    geliyor. g komutu tavanda iken `aCmd = aG` olduğundan bu öncü yanlış uyarı üretmiyor.
- **Başlangıç:** `aCmd` iki ikizde de NaN ile başlıyor ve reset'te yeniden NaN oluyor. Kanunun ilk AoA komutuna
  kadar uyarı yalnız ölçülen AoA'ya bakıyor.
  - Eskiden JS'te `undefined` (uyarı kapalı), Rust'ta 0 (ölçülen AoA kullanılıyor) idi. Bu, 10 km'de `step(0)`
    sonrası JS ile WASM'ın ayrılmasına yol açıyordu.
  - Yeniden kullanılan bir modelde önceki uçuşun komutu da artık uyarı yakmıyor.
- **Kaza nedeni:** `stallWarner` uçaklarında ön uyarı tek başına `_lowSpeedAt`'i güncellemiyor (stall ve `lowSpeed`
  güncellemeye devam ediyor). Eskiden 400 kt'ta uyarı yanınca kaza nedeni "Hız çok düştü" yazılabiliyordu.
- **Kokpit HUD'ı (`src/avionics/hud.js`):** STALL yazısı yalnız modelin `warnings.stall` uyarısından geliyor.
  - Eskiden ayrıca `aoa > 25` eşiği de vardı. F-16'nın limiter'ı tam çekişte 25°'yi tuttuğu (geçişte 26–30°'ye
    çıktığı) için, model stall'da değilken F-16 kokpitinde STALL yanıp sönüyordu.
  - Bu, staging geri bildirimindeki "stall moduna düşüyorum" algısının F-16'daki olası açıklaması.
- **Uyarıyla gelenler:** HUD'da kırmızı STALL, buffet sesi (0,55) ve kamera titreşimi (0,8). Bunların hepsi zaten
  `warnings.stall`'a bağlıydı. Eski kodda uyarı stall'dan sonra yanıyordu (0,15 s'ye kadar geç).

Sonuç (NF-5, 60° yatış, tam gaz, 20 s):

| Çubuk | Hız | Sakin hava | Hafif türbülans | Orta türbülans |
|---|---|---|---|---|
| 0,3 | 160–400 kt | sessiz | sessiz | 250 kt: 78 kare uyarı |
| 0,5 / 0,6 | 160–400 kt | sessiz | 300 kt'ta tek uyarı (73–177 kare) | uyarı 2–5 kez açılıp kapanıyor; 0,6 çubuk @300 kt: 13 kare stall |
| 0,7 | 160–400 kt | 300 kt'ta uyarı, stall yok | uyarı, stall yok | uyarı; 300 kt'ta 78 kare stall |
| 1 (1 s rampa) | 160 / 250 / 300 / 400 kt | uyarı stall'dan 0,98 / 0,55 / 0,47 / 0,47 s önce | 0,47–1,03 s önce | 0,47–1,05 s önce |

Türbülansta sınıra yakın uçarken gelen uyarılar fizikseldir: rüzgar darbesi AoA'yı gerçekten stall'a yaklaştırıyor.

## CLmax ve kritik AoA

| Uçak | CLmax (temiz, düşük Mach) | stall AoA | Kaynak |
|---|---|---|---|
| F-16 | 1,74 | ≈ 36° | Stevens & Lewis rüzgar tüneli modeli (CL tepe ≈ 35–40°); FLCS sınırı 25° |
| NF-5 | 1,00 | ≈ 23° | flaplı stall 128 KIAS @5.206 kg'dan geri hesap [K5]; temiz değer kaynakta yok |
| F-22 | 1,90 | ≈ 37° | (değişmedi); post-stall sınırı 60° |

## Testler

`tests/fixedwing.test.mjs`, savaş uçakları:

- **Kısmi çubuk, bütün savaş uçakları:** 60° yatış, tam gaz, 0,3 / 0,5 / 0,6 çubuk, 160–300 KIAS, 20 s. Stall ve
  uyarı yok.
  - Staging'de F-22 ve NF-5 düşüyor.
  - 49eefb6'da (ilk tur) 0,5 @300 ve 0,6 @250'de uyarı verdiği için NF-5 düşüyor.
- **F-16, tam çekiş:** 200 / 250 / 350 KIAS, 20 s. Stall yok, AoA stall'ın en az 4° altında. Bu bir regresyon
  koruması.
- **F-16, alternatif flaplar:** 13 km, M0,95, tam çekiş. AoA komutu 25° (stall ≈ 28,8°). 4bb4c0c'de düşüyor.
- **Dönüş testlerinin pilotu:** 60° yatışla çekerek tırmanan bir dönüş uçuruyor. Burun 75°'yi geçince koşu bitiyor
  ve gerçekleşen yatış 50–85° aralığında olmalı. Eskiden F-22, takla atıp 153° yatışla bitirdiği hâlde geçiyordu.
- **NF-5, 400 KIAS:** 1 s'de tam çekiş, uyarı yanınca −0,2 çubuk. Stall yok, uyarı sönüyor, `_lowSpeedAt`
  işaretlenmiyor. 4bb4c0c'de düşüyor.
- **`tests/sim-wasm.test.mjs`:** NF-5'te reset + `step(0)` sonrası `warnings.stall` JS = WASM. Hem yeni model hem
  tam çekişten sonra yeniden kullanılan model sınanıyor.
- **NF-5, 1 s'de tam çekiş:** 160 / 250 / 400 KIAS. Stall var, uyarı en az 0,3 s önce geliyor. Bunlara ek olarak:
  - 0,7 çubuk @300'de uyarı var, stall yok.
  - Hafif türbülansta 0,7 çubuk @250'de uyarı en fazla 3 kez değişiyor (49eefb6'da 9 kez).
  - Bu kontrol staging'de ve 49eefb6'da düşüyor.

## Açık kalanlar

- Kamera titreşimi ve buffet sesi FDM'in kademeli `buffet` değerini (stall − 4°'den başlıyor) kullanmıyor; yalnız
  `stalled` / `warnings.stall` bayraklarını kullanıyor. Bu yüzden titreşim uyarı ile birlikte tek basamakta geliyor. Kademeli bir titreşim UI tarafında ayrı bir iş.
- `tools/qa/flight-audit.mjs`, NF-5 için tavan referansı olmadığından çöküyor (`refs.v`).
- **F-22 post-stall rampası:** `n − nForAlpha(aG)` sıfırı geçtiğinde komut tek karede ≈ 31°'den 60°'ye sıçrıyor.
  Staging'de de var; rampanın g fazlasıyla sürekli artması ayrı bir iş.
