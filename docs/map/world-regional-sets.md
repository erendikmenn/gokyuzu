# Ülkelere özgü bina setleri

Dünya haritasında 38 metreden alçak sıradan yapılar, ülkesinin bir seti varsa San Francisco'nun ortak cepheleri yerine
o setin cephelerini giyer. Gökdelenler, fabrikalar, otoparklar ve seti olmayan ülkeler ortak dokuları kullanmayı
sürdürür. İlk set İtalya'nındır (Roma).

## Nasıl çalışır

- Bir set sekiz dokudur: **altı cephe, bir sokak katı, bir çatı.** Sıraları sabittir (`city-regions.js`, `fallbacks`).
- Ortak doku dizisinin sonunda (42 katman) sekiz yedek katman durur. Set gelene kadar yedek katmanlar benzer San
  Francisco dokularını gösterir, yani hiçbir an boş duvar görünmez.
- **Yalnız üzerinde uçulan ülkenin seti iner** (`city-regional.js`) ve yedek katmanların üstüne yazılır. Başka ülkenin
  setine geçilince aynı yere o yazılır. Shader, doku örneklemesi ve çizim çağrısı sayısı değişmez.
- Bedeli: 512'lik kalitede yaklaşık 11 MB ekran kartı belleği (sıkıştırılmış; ayarı düşük cihazda 3 MB) ve set başına
  yaklaşık 0,35 MB indirme.
- Uzak ufuk katmanı (`skyline.js`) aynı setle boyanır. WebGPU denemesinde set yüklenmez, benzer dokular kalır.

## Yeni bir ülke eklemek

1. `blender/city/regional/<id>.py`: `italy.py` örnek alınarak sekiz hücre çizilir, `CELLS` listesine **slot sırasıyla**
   (altı cephe, sokak katı, çatı) yazılır. Boyayla renk değiştirecek yüzeylerde `tint=1.0` ve açık renk kullanılır.
   Modül adı ülke kimliğidir. İki kutunun ön yüzü aynı düzlemde olmamalı, siyah kare çıkar.
2. `blender -b -P blender/city/regional_facades.py -- <id>` dokuları çizer (Mac mini'de bir buçuk dakika) ve
   `src/maps/world/regions/<id>/{512,256,128}/` altına yazar. Bu dosyalar git'e girer.
3. `src/maps/world/city-regions.js`, `regions` dizisine bir kayıt eklenir: ülkenin kaba sınırı (`lands`, [boylam,
   enlem]), hücrelerin metre cinsinden ölçüsü ve renkleri, hangi cephenin nerede kullanılacağı (`old`, `modern`,
   `houses`, `commerce`, `civic`), eski kent merkezleri (`cores`), kiremit oranı (`tiled`). Hücrenin ölçüsü aynı
   slottaki yedek dokunun ölçüsüne yakın olmalı (en fazla yaklaşık %30 fark), kat sayısı aynı olmalı.
4. `node tests/world-city-regions.test.mjs` dosyaları, ölçüleri, renkleri ve sınırları denetler. Teste ülkenin
   birkaç kenti ile sınırın dışında kalması gereken komşu kentler eklenir.
5. Dışarıdan alınan her doku için kaynak ve lisans `ASSETS-LICENSE.md` dosyasına yazılır. Depo herkese açık olduğundan
   yalnız yeniden dağıtıma izin veren lisanslar kullanılır (`photo.py` Poly Haven'dan CC0 fotoğraf alır).

## Hazır model araştırması (31 Aralık 2026)

Kolezyum, San Pietro ve Pantheon için Sketchfab'ın indirilebilir modelleri tarandı. Bir anıtın bütçesi yakında 12.000
üçgendir. CC BY lisanslı uygun adaylar 91.000 ile 1.500.000 üçgen arasında: Colosseum (vladicom08, 763.540; CMBC,
1.509.784), Pantheon (CMBC, 1.488.152; 3dfovea, 668.640). "Vatican and St. Peter Basilica" (gnaz, 109.803) Google
Maps'ten çıkarılmıştır, içeriği yeniden dağıtılamaz. CGTrader ve TurboSquid sonuçları ücretlidir veya dosyanın açık depoda
yayımlanmasına izin vermez. Bu yüzden anıtlar koddan kurulur, Poly Haven'ın CC0 sıva ve kiremit fotoğrafları kullanılır.
