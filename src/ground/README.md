# Yer hizmetleri

Serbest uçuşta A320neo veya 737-800 ile `groundOps=1` kullan. Özellik varsayılan olarak kapalıdır.
Havaalanında **Yer hizmetleri** düğmesi veya **F8** ile park yeri iste. Tekrar **F8** işlemi iptal eder.

## Yerel deneme

Proje kökünde `node tools/serve.mjs 5816 --loopback` komutunu çalıştır.

- [KSFO 28R'den elle taksi](http://127.0.0.1:5816/?aircraft=a320neo&map=sf&spawn=KSFO-28R&groundOps=1&telemetry=0)
- [A320neo ile A15](http://127.0.0.1:5816/?aircraft=a320neo&map=sf&spawn=KSFO-28R&groundOps=1&groundStart=A15&telemetry=0)
- [737-800 ile G6](http://127.0.0.1:5816/?aircraft=b737&map=sf&spawn=KSFO-28R&groundOps=1&groundStart=G6&telemetry=0)
- [Merdivenli açık park yeri](http://127.0.0.1:5816/?aircraft=a320neo&map=sf&spawn=KSFO-28R&groundOps=1&groundStart=remote&telemetry=0)

`groundStart` yalnızca yerel adreste doğrudan başlatılan yeni bir uçuşu park çizgisinin 32 m gerisine yerleştirir.
Normal park talebinde uçak konumunu korur. **R** ilk pist başlangıcına döner.

1. **2** ile %20 gaz ver. **Q / E** ile yönlendir, **Z** ile gazı azalt, **B** ile frenle.
   Krokide beyaz ok uçağı, turuncu işaret park yerini gösterir. Taksi yollarını izle.
   Son 20 metrede hizalanınca durma desteği gazı kesip frenleyebilir. Direksiyon sende kalır.
2. Burun tekeri turuncu çizgide durunca park frenini çek ve motorları durdur.
   **⌥7** veya **Alt+7** ile kuşbakışı görünüme geçebilirsin.
3. Köprüyü veya merdiveni ve bagaj araçlarını çağır. Bagaj indir, istersen yakıt al ve bagaj yükle.
   Hizmet süreleri kısaltılmıştır. En fazla 60 adet 20 kg bagaj taşınır. İptal anına kadar
   taşınan bagaj ve aktarılan yakıt uçak ağırlığına yansır.
4. Araçları gönder ve çekiciyle 52 m düz geri it. Yol açık değilse uçak park freninde kalır.
   Motorları çalıştır. Önerilen yaklaşmayı seçersen mevcut rota değişir. **Serbest taksi** rotanı korur.

## Olay sözleşmesi

Gönderen, `window.dispatchEvent` dönüşü `false` olduğunda isteğin alındığını bilir.
Dinleyici yalnızca o anda uygun boş yer ayırabilirse aynı çağrıda `preventDefault()` uygular.
Alan kodu ve uçak kimliği mevcut uçuşla eşleşmelidir.

```js
const handled = !window.dispatchEvent(new CustomEvent('irtifa:gate-request', {
  cancelable: true, detail: { icao: 'KSFO', aircraft: 'a320neo' },
}));
```

## Testler

```sh
for f in tests/ground-{stands,guidance,model,turnaround,ramp,runtime}.test.mjs; do node "$f" || exit 1; done
node tests/ground-chrome.mjs
node tests/ground-chrome.mjs --remote
node tests/ground-chrome.mjs --wasm
```

Chrome testleri yerel sunucuyu kullanır. Tuş ve düğme girişleri tarayıcıda çalışır.
Test, taksi ve hizmet sürelerini aynı uçuş modeline ek simülasyon adımları vererek kısaltır.
WASM testi güncel bir yerel derleme gerektirir. Elle denemek için bağlantıya `&fdm=wasm` ekle.
