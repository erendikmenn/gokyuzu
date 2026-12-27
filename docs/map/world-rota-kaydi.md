# Dünya rotasını kaydetme ve sürdürme

**Kaydet ve duraklat** uçuşu o anda durdurur ve bulunduğunuz noktayı bu tarayıcıya kaydeder. Aynı tarayıcı profili ve aynı site adresiyle Dünya ekranına dönün. Üst bölümde kayıtlı rota ile kalan mesafeyi göreceksiniz. **Kaydı aç** konumu, gerçek başı, irtifayı ve elle uçuş ya da rota takibi seçimini geri getirir. Uçuş 1× hızda duraklatılmış olarak açılır. **Devam et** ile hareket başlar.

- Tarayıcıda bir Dünya kaydı tutulur. Farklı bir rota bağlantısını açmak, o rotayı bitirmek veya başa almak bekleyen kaydı silmez. Bekleyen kayıt varken yeni uçuşu saklamak için **Üzerine kaydet** seçilir.
- Otomatik kayıt uçuşta her 15 etkin saniyede, duraklatınca, ilerleme çubuğunda seçim tamamlanınca, hedefe yönelince ve sekme gizlenir veya sayfa kapanırken yapılır. Sekme gizliyken ve sayfa kapalıyken süre ilerlemez. Tarayıcı zorla kapatılırsa son başarılı kayıttan sonraki adımlar kaybolabilir.
- Kaydedilmiş uçuşta **Başa dön** veya hedefe varış o uçuşun kaydını kaldırır. Rota değiştirmek önceki kaydı yeniden açma seçeneğini korur.
- Katalog kapalıysa veya kullanılamıyorsa harita kayıtlı iki meydanla çalışır. Katalog açıksa kod ve konumu aynı kalan meydanların pistleri arka planda yüklenir. 3B pist denemesi, kamera, harita izi ve yerel eksen sayacı saklanmaz.
- Bozuk ya da tanınmayan kayıt otomatik olarak değiştirilmez. Depolama engeli, dolu kota veya başka bir sekmede değiştirilmiş kayıt için ekranda uyarı gösterilir. Site verilerini silmek kaydı da siler.

## Teknik kapsam

`localStorage` anahtarı `gokyuzu.world-route`, sürüm 1, üst sınır 1024 karakter. Hazır rotalarda rota anahtarı, katalogda ayrıca iki meydanın kodları ve harita koordinatları kullanılır. Durum, yay üzerinde gidilen metreyi ve irtifayı taşır. Hedefe yeniden yönelindiğinde yeni yayın başlangıcı, elle uçuşta da uçak konumu ve gerçek baş saklanır. Bunlar yalnızca yerel simülasyon verileridir. Saat, kişi bilgisi, arama metni, meydan adı ve oturum kimliği saklanmaz.

`src/maps/world/demo.js` içindeki `resume.onclick` işleyicisinde `reset(saved)` tamamlandığında rota, kaynak, uçuş, duraklama ve 1× hız uygulanmış olur. Başarılı devam olayının bağlanacağı nokta bu çağrının hemen sonrasıdır. Normal duraklatma düğmesi ve ilk sayfa açılışı ayrı akışlardır. Bu değişiklik telemetri göndermez. Kayıt nesnesi ve koordinatlar olaylara aktarılmamalıdır.

## Yerel doğrulama

```sh
node tests/world-journey-resume.test.mjs
node tests/world-route-save.test.mjs
node tools/serve.mjs 5868 --loopback
```

Sunucu çalışırken ikinci terminalde `node tests/world-route-resume.mjs` çalıştırın. Test yalıtılmış Chrome profili, sentetik meydanlar ve denetimli saat kullanır. Yerel uygulama kodu dışında istekleri engeller veya sentetik yanıt verir. Test bitince sunucuyu kapatın.
