# Yer hizmetleri

Serbest uçuşta A350, A320neo ve 737-800 ile kullanılabilir. Yerel oyunda adrese
`groundOps=1` ekle. `irtifaStageGame` açıkken yer hizmetleri varsayılan olarak açık,
`groundOps=0` ile kapatılabilir. Görev ve düellolarda devre dışıdır.

**F8** veya **Yer hizmetleri** ile park yeri iste. İşlem sürerken **F8** paneli
gizler veya yeniden gösterir. **İptal** hizmeti sonlandırır. Bağlı araçlar varsa
önce uzaklaşmalarını bekle.

## Kapıdan kalkış

1. Kapıdan başlayan planlı uçuşta motorlar kapalıyken yer ekibini çağır.
   Planlanan yakıtı ve bagajı yükle. **Hızlı yükle** de aynı kalkış ağırlığını hazırlar.
   Normal yüklemede bant 60 bagajı yaklaşık 52 saniyede taşır. Daha az bagajla süre kısalır.
2. **Araçları gönder**. Çekici bağlanınca turuncu geri itme yolunu ve yeşil çıkış
   yönünü kontrol et. İki uygun çıkış varsa yönü seç. Yön değişirse yeniden izin iste.
3. **Geri itme izni iste** → **İzni tekrar et** → **Freni bırak ve geri it**.
   Teyitten sonra hareketi sen başlatırsın. Çekici ayrılıp fren çekilince motorları çalıştır.
4. Bağlantılı yol varsa yer kontrolünden taksi izni iste. **Otomatik taksiyi başlat**.
   Uçak virajlarda yavaşlar, bekleme noktasında durur. Başka bir pistin geçilmesi
   gerekiyorsa kuleden ayrı izin al. **Dur** ile frenle, **Taksiye devam et** ile aynı
   hattan ilerle. Yol kapanırsa paneldeki uyarıyı izle ve kontrolü devral.
5. Kalkış pistinin önünde kuleden piste giriş izni al. **Piste gir ve hizalan**.
   Uçak durup hizalandığında kalkış izni iste, teyit et ve **Kalkış kontrolünü al**.
   Gazı sen verirsin. Kalkıştan sonra kule ayrılış anonsu yapar.

## İnişten sonra

1. **Z** tuşunu basılı tutarak gazı azalt. **B** ile yavaşla. Ters itki açıksa
   **N** ile kapat. İniş kartında **Kapıya ilerle** seçeneğini kullan.
2. Taksi yolu mevcutsa 10 kt altına inip **Otomatik taksiyi hazırla**. Uçak
   durduğunda krokiyi kontrol et. Kuleden çıkış izni al, teyit et ve **Pisti terk et**.
   Pisti terk edince yer kontrolünden kapıya taksi izni iste. Turuncu çizgi bir sonraki
   duruş noktasını gösterir. Her pist geçişi için panelde belirtilen izni al.
3. Elle taksi için **Kontrolü devral**. Hareket sırasında yön, fren veya gaz kumandası
   da kontrolü sana verir. Kapın ayrılmış kalır. Teyit ettiğin bölüm yeşil görünür.
   Turuncu çizgide dur ve **Sonraki izni hazırla**. Gerekirse durup yeniden rota iste.
4. **Q / E** ile dön. İlk hareket için A350'de **3**, diğer uçaklarda **2** kullan.
   Hareket edince **2** veya **1** ile gazı azalt. **0** tam gaz verir.
   Hizalanınca son 20 metrede duruş desteği gazı kesip frenleyebilir. Direksiyon sende kalır.
5. Burun tekeri duruş çizgisindeyken park frenini çek ve motorları durdur.
   Köprüyü veya merdiveni ve bagaj aracını çağır. Bagaj indir, gerekiyorsa yakıt al
   ve bagaj yükle. Her bagaj 20 kg, üst sınır 60 adet. Yalnızca tamamlanan aktarımlar
   ağırlığa yansır. **Hizmeti izle** ile araçları takip edebilirsin.

### Yol, köprü ve ses

- LTFM D16'daki en yakın köprü başka bir duruş çizgisine bağlı. A350'nin 1L kapısına
  yandan ulaşamadığı için merdiven kullanılır. KSFO A7'de terminal ve uygun köprü
  başlığı yüklendiğinde köprü bağlanabilir.
- Kesintisiz hat yoksa taksi çizgilerini elle izle. Kapı yönü ve mesafesi kuş uçuşudur.
  LTFJ 14'te apronla taksi yolu arasında kaplama kesiliyor. SBGR 01'de geçici park
  alanı var. Bu iki örnekte uygun zeminde 52 m düz geri itmenin ardından **Serbest taksi**
  ile kontrolü alabilirsin. Park yeri bulunamazsa kontrol sende kalır.
- Kule ve yer kontrolü, oyun için sadeleştirilmiş İngilizce altyazı ve Türkçe işlem
  açıklaması kullanır. Tarayıcıda yerel İngilizce ses varsa konuşmalar seslendirilir.
  Kayıtlı ekip anonsları ve uçuş uyarıları önceliklidir. Sessizde altyazıyla aynı
  teyit ve hareket düğmelerini kullanabilirsin.

## Yerel deneme

Proje kökünde `node tools/serve.mjs 5816 --loopback` komutunu çalıştır.

- [KSFO 28R'den elle taksi](http://127.0.0.1:5816/?aircraft=a320neo&map=sf&spawn=KSFO-28R&groundOps=1&telemetry=0)
- [A320neo ile A15](http://127.0.0.1:5816/?aircraft=a320neo&map=sf&spawn=KSFO-28R&groundOps=1&groundStart=A15&telemetry=0)
- [737-800 ile G6](http://127.0.0.1:5816/?aircraft=b737&map=sf&spawn=KSFO-28R&groundOps=1&groundStart=G6&telemetry=0)
- [Merdivenli açık park yeri](http://127.0.0.1:5816/?aircraft=a320neo&map=sf&spawn=KSFO-28R&groundOps=1&groundStart=remote&telemetry=0)

`groundStart` yalnızca yerel adreste doğrudan başlatılan yeni bir uçuşu park çizgisinin 32 m gerisine yerleştirir.
Normal park talebinde uçak konumunu korur. **R** ilk pist başlangıcına döner.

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
for f in tests/ground-*.test.mjs; do node "$f" || exit 1; done
node tests/ground-manual-taxi.test.mjs
node tests/ground-taxi-pavement.test.mjs --all
node tests/ground-taxi-pavement.test.mjs --all --wasm
node tests/ground-world-flight.mjs LTFM KSFO
node tests/ground-world-flight.mjs KSFO LTFM --wasm
node tests/ground-world-flight.mjs LTFJ LTFM
node tests/ground-world-flight.mjs SBGR KJFK --wasm
node tests/ground-world-flight.mjs SBGR LTFM --arrival=17L
node tests/ground-panel-browser.mjs
```

Node testleri sessizdir. `--wasm` yerel bir WASM derlemesi gerektirir. Uçuş testi
`.cache/world-airports` kataloğunu kullanır. LTFM, KSFO, KJFK, LTFJ ve SBGR arasında
iki farklı kod seç. İlk üç meydanda uçuş kapıdan başlar, varışta ikinci yükleme
ve geri itmeye kadar ilerler. LTFJ ve SBGR'de kalkış doğrudan pistten başlar,
varışta elle devri doğruladıktan sonra test biter. Bu iki meydandaki ayrı park
ve geri itme denemeleri `ground-fallback.test.mjs` dosyasındadır. Meydan yükseklikleri
düz kabul edilir. Yol boyunca arazi veya kent çizilmez.

Uçuş testi varış pistini bölgesel paketteki iniş izniyle karşılaştırır. SBGR–LTFM
planı 09'u seçerse test durur. İstanbul paketinde 09/27 yalnız kalkışa açıktır.
`--arrival=17L` ile yapılan ayrı denemede pilot, varışa 410 km kala haritadaki
yaklaşma komutuyla 17L'yi seçer. Bu seçenek yalnızca test uçuşuna uygulanır.

`ground-panel-browser.mjs` sunucusuz, çevrimdışı, sesi ve GPU'su kapalı tek bir
Playwright tarayıcısında HUD düğmelerini ve krokiyi denetler. Tam sahne için ayrı
`ground-chrome.mjs` testi yerel sunucu kullanır. Elle WASM denemek için bağlantıya
`&fdm=wasm` ekle.
