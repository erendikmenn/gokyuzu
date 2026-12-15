# Uçak hareketleri ve mekanik sesler

Oyun mevcut ses dosyalarını kullanır. `src/audio/mechanics.js` hareketin hangi anda başladığını ve bittiğini belirler. `src/audio/index.js` aynı parçaya ait bekleyen ve çalan efektleri yönetir. `src/audio/profiles/common.js` kokpit ve dış kamera seviyelerini uygular.

| Durum | Beklenen davranış |
| --- | --- |
| İniş takımı | Uç konumdan ayrılınca kilit açılır. Motor hareket süresince çalışır. Yarıda yön değiştiğinde yalnızca ulaşılan konumun kilidi duyulur. |
| Flap ve slat | A320’de yalnızca slatların açıldığı ilk kademede ve 737’nin yavaş ilk kademelerinde motor duyulur. Kolun tıklaması yalnızca kokpitte duyulur. |
| Hava freni | Panel hareketi ses üretir. Yerde panel kapalıyken kolun hareketi ve eşik çevresindeki küçük salınımlar ikinci ses üretmez. Ters itişin ortak kilit sesi bir kez çalar. |
| İniş ve fren | Ana teker teması ve burun teması ayrı izlenir. İniş darbesi uçuş modelinin düşey hızına göre seçilir. Fren gıcırtısı için ana teker yükü, fren ve hareket gerekir. Durduğunda, suya indiğinde veya kaza ekranında teker sesleri söner. |
| Kanopi ve ışıklar | Kanopi yeniden açılırsa kapanış sesi iptal edilir. Otomatik lamba değişiklikleri sessizdir. Oyuncu ışık anahtarına bastığında kokpitte tek tık duyulur. |

Mobilde henüz kullanılmayan ortak döngüler beşinci saniyeye kadar bekler. Erken ihtiyaç duyulan bir motor, yuvarlanma veya fren sesi kendi dosyasını hemen ister. Arka plandaki yükleme aynı sesi ikinci kez başlatmaz. Ağ ve çözme süresi ilk sesi geciktirebilir. Yarım saniyeyi geçen tek seferlik efektler sonradan çalmaz.

## Tekrarlanabilir test

Kaynak dosyaları ve ses varlıkları bulunan bir çalışma kopyasında yerel sunucuyu çalıştırın.

```sh
node tools/serve.mjs 8000 --loopback
```

İkinci terminalde birim testlerini ve Playwright taramalarını çalıştırın. `--planes` verilmezse A320neo ve 737 sınanır. Listelenen uçakların ses profilleri ve uçuş tanımları çalışma kopyasında bulunmalıdır.

```sh
node tests/audio-mechanics.test.mjs
node tests/audio-pause.test.mjs
node tests/settings.test.mjs
node tools/audio/check_profiles.mjs
node tools/audio/mechanical.mjs http://127.0.0.1:8000/ --planes a320neo,b737,kaan,f35
node tools/audio/mechanical.mjs http://127.0.0.1:8000/ --planes a320neo,b737,kaan,f35 --engine webkit --phone
```

Tarayıcı testi, kontrollü uçuş durumlarını oyunun gerçek Web Audio grafiğine iletir. Çözülen dosyaları, kaynakların başlangıç ve bitişlerini, ses seviyelerini ve döngü sınırlarını denetler. Çıkış ölçümden sonra susturulur. Her uçak geçici bir tarayıcı profili kullanır. `--out sonuc.json` ile ölçümler saklanabilir. `--phone` Playwright’ın iPhone emülasyonudur. Donanımın hoparlör, sessiz anahtar ve Bluetooth davranışını ölçmez.

## Oyun içinde kontrol

1. Bir kalkış pistinde kokpite geçin. A320 ve 737 ile `V` ve `F` tuşlarını kullanarak kademeleri değiştirin. Motoru yüzey hareket ederken, kolu seçim anında dinleyin.
2. Havada `G` ile takım hareketini başlatın. Hareket sırasında yeniden `G` ile yön değiştirin. `T` ile kamera değiştirip `K` ile hava frenini deneyin. Uçuş yardımının yüksek hızda takımı otomatik topladığını dikkate alın.
3. Son yaklaşmada inişi izleyin. Ana teker sesinin ardından burun tekeri gerçekten piste ulaşana kadar ikinci temas sesi gelmemeli. `B` ile frenleyip tam duruşta teker seslerinin bittiğini kontrol edin.
4. Hareket sırasında `M`, `P` ve `R` işlemlerini ayrı ayrı deneyin. Sekmeyi gizleyip geri dönün. Bekleyen sesler yeni uçuşa taşınmamalı. Sessiz seçimi sayfa yenilendiğinde korunmalı.
