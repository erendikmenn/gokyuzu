# Dünya uçuşunu kaydetme ve sürdürme

Dünya etkin olan staging sürümünde sabit kanatlı serbest uçuş, oyunun ortak seyir kaydını kullanır.
Uygun bir seyir durumunda duraklatma ekranından kayıt yapabilirsiniz. İlk hızlandırma seçimi de kaydı başlatabilir.
Aynı tarayıcıda ve aynı site adresinde oyunu açtığınızda uyumlu bir kayıt varsa devam etme seçeneği sunulur.
Kabul ederseniz uçuş duraklatılmış olarak 1× hızda açılır.

- Oyun kalkış ve varsa varış meydanını yeniden seçer. Konumun haritaya uygunluğunu denetler.
  Kayıt uçuş durumunu, yakıtı, rotayı, hava durumunu ve otopilot ayarlarını taşır. Pist geometrisi katalogdan gelir.
- Kayıt başladıktan sonra oyun görünür ve uçuş devam ediyorsa her 30 saniyede bir kaydetmeyi dener.
  Duraklatma, sayfanın gizlenmesi ve sayfadan ayrılma da kayıt denemesi yapar.
- Başka bir sekme daha yeni kayıt yaptıysa eski sekme bunu değiştiremez. Son veri bozuksa oyun aynı uçuşun
  önceki geçerli kaydını deneyebilir. İniş, kaza ve yeniden başlatma etkin kaydı sonlandırır.
- Uçak, harita veya başlangıç noktası uyuşmayan bağlantılar ile görev ve düello bağlantıları ayrı açılır.

## Kaynak ve testler

`src/app/main.js` haritayı ve meydanları yükler. `src/flight/long-haul-save.js` uçuşu denetler ve geri yükler.
`src/flight/long-haul-store.js` yerel `gokyuzu.long-haul` ve `gokyuzu.long-haul.previous` kayıtlarını yönetir.
Eski sayfanın kayıtları bu akışa taşınmaz veya silinmez.

Eski tarayıcı testi `tests/world-route-resume.mjs` ile kayıt testinin ortak senaryoları artık
`tests/world-route-save.test.mjs` içinde gerçek uçuş modeliyle çalışır. Kinematik yayın elle uçuş,
hedefe dönüş ve tarih çizgisi denetimleri `world-journey-resume` testinde korunur.

```sh
node tests/world-route-save.test.mjs
node tests/world-journey-resume.test.mjs
node tests/long-haul-save.test.mjs
node tests/long-haul-store.test.mjs
node tests/long-haul-panel.test.mjs
GK_FDM=wasm node tests/world-route-save.test.mjs
```

Son komut için [yerel WASM derlemesi](../arch/rust-core.md) gerekir.
