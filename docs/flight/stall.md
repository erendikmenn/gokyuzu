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

- **g komutu tavanı:** `fixedwing-fcs.js` / `fcs.rs` içinde `aG = min(aMax, stall − 3°)`, yalnız `fighter`
  kanunu için. g komutu, otopilot ve `aOver`'ın taban terimi bu tavanı kullanıyor (CL ≈ 0,98 CLmax, dönüş
  performansı kaybı ≈ %2). Çubuk yarıyı geçince post-stall rampası stall − 3°'den başlayıp k² ile `aMax`'a
  çıkıyor; iki bölge kesintisiz birleşiyor.
- **F-16 değişmiyor:** 25° < stall − 3° olduğundan F-16 bit-identical.
- **NF-5 stall uyarısı stall'dan önce:** yeni spec anahtarı `fcs.stallWarner: true` ve `shakerCL: 0.99` eklendi.
  `warnings.stall`, 737'nin stick shaker'ı gibi CL = 0,99 CLmax'ta yanıyor, yani stall'dan ≈ 2,3° önce. Bu
  eşik g komutunun tavanının (0,98) üstünde, bu yüzden yarım çubukla yapılan sert dönüş sessiz kalıyor. Uyarı
  çubuk ≈ 2/3'ü geçince geliyor.
- **Uyarıyla gelenler:** HUD'da kırmızı STALL, buffet sesi (0,55) ve kamera titreşimi (0,8). Bunların hepsi zaten
  `warnings.stall`'a bağlıydı.

Sonuç (NF-5, 60° yatış, tam gaz):

| Çubuk | Hız | Uyarı | Stall |
|---|---|---|---|
| 0,3 / 0,5 / 0,6 | 160–400 kt | yok | yok (AoA ≥ 2,3° altında) |
| 0,7 / 0,75 | 180–400 kt | var | yok |
| 1 (1 s rampa) | 160 / 250 / 400 kt | stall'dan 0,47 / 0,30 / 0,05 s önce | var |

400 kt'ta uyarı ile stall arasındaki süre kısa. Bunun nedeni hızlı çekişte AoA'nın 2,3°'lik payı çok çabuk
geçmesi. Uyarıya AoA hızına dayalı bir öncü terim eklemek ayrı bir iş olarak açık bırakıldı.

## CLmax ve kritik AoA

| Uçak | CLmax (temiz, düşük Mach) | stall AoA | Kaynak |
|---|---|---|---|
| F-16 | 1,74 | ≈ 36° | Stevens & Lewis rüzgar tüneli modeli (CL tepe ≈ 35–40°); FLCS sınırı 25° |
| NF-5 | 1,00 | ≈ 23° | flaplı stall 128 KIAS @5.206 kg'dan geri hesap [K5]; temiz değer kaynakta yok |
| F-22 | 1,90 | ≈ 37° | (değişmedi); post-stall sınırı 60° |

## Testler

`tests/fixedwing.test.mjs`, savaş uçakları:

- 60° yatış, tam gaz, 0,3 / 0,5 çubuk, 160 / 250 KIAS, 20 s: hiçbir savaş uçağında stall ve uyarı yok. Eskide
  F-22 (160 kt) ve NF-5 (250 kt) düşüyor.
- F-16, tam çekiş 200 / 250 / 350 KIAS, 20 s: stall yok, AoA stall'ın ≥ 4° altında. Bu bir regresyon koruması.
- NF-5, 1 s'de tam çekiş, 160 / 250 KIAS: stall var ve uyarı en az 0,2 s önce geliyor. 0,7 çubukta uyarı var,
  stall yok. Eskide düşüyor.

## Açık kalanlar

- Uyarıya AoA hızına dayalı öncü terim (yüksek hızda tam çekişte uyarı süresi kısa).
- Kamera titreşimi ve buffet sesi FDM'in kademeli `buffet` değerini (stall − 4°'den başlıyor) kullanmıyor; yalnız
  `stalled` / `warnings.stall` bayraklarını kullanıyor. Bu yüzden titreşim uyarı ile birlikte tek basamakta geliyor.
- `tools/qa/flight-audit.mjs`, NF-5 için tavan referansı olmadığından çöküyor (`refs.v`).
