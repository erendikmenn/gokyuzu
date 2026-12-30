# A350-900 dış modeli

`build.py` varsayılan olarak İrtifa boyamasını üretir. Türk Hava Yolları seçeneği yalnızca yerel deneme içindir. Üretimde `IRTIFA_A350_THY=1` gerekir. `GOKYUZU_BRAND=off` ayarı bu seçimi kapatır. Menüde veya çalışma anında boyama seçimi yoktur.

## Yerel deneme

Proje kökünden çalıştırın. Çıktı klasörü `assets/aircraft/a350/` gerçek bir yerel dizin olmalıdır. İki boyama aynı dosya adlarını kullanır. Son üretim önizlemede görünür.

```sh
BLENDER=/Applications/Blender.app/Contents/MacOS/Blender
IRTIFA_A350_THY=1 "$BLENDER" -b -t 2 --factory-startup --python-exit-code 1 -P tools/assets/a350/exterior.py
IRTIFA_A350_THY=1 "$BLENDER" -b -t 2 --factory-startup --python-exit-code 1 -P blender/aircraft/a350/build.py
node tools/assets/a350/check.mjs
node tools/assets/a350/check-paint.mjs --thy
node tests/a350-rig.test.mjs
node tests/a350-flight.test.mjs
node tools/serve.mjs 5831 --loopback
```

[Apron](http://127.0.0.1:5831/src/aircraft/a350/preview.html?mute=1&telemetry=0) · [Burun](http://127.0.0.1:5831/src/aircraft/a350/preview.html?view=nose&mute=1&telemetry=0) · [Uzak model](http://127.0.0.1:5831/src/aircraft/a350/preview.html?lod=1&mute=1&telemetry=0) · [Uçuş](http://127.0.0.1:5831/src/aircraft/a350/preview.html?air=1&view=apron&mute=1&telemetry=0)

C kamera değiştirir. Dış kamerada fareyle sürükleyerek iki yanı inceleyin. Parkta U ile kapıları açıp kapatın. Havada Q ve E ile dümeni hareket ettirip amblemin hareketli bölümünü kontrol edin. Deneme sonunda sunucuyu Ctrl+C ile kapatın.

İrtifa boyamasına dönmek için üretimi `IRTIFA_A350_THY=1` olmadan tekrarlayın ve `node tools/assets/a350/check-paint.mjs` çalıştırın. Yerel boyamalı yakın ve uzak modeller GLB sahnesinde `localLivery` alanı taşır. Bu sayede mevcut genel paket marka taraması onları saptar. Üretilen dosyaları Git'e veya dağıtıma eklemeyin.

## Geometri ve kontrol

- [Airbus A350 ölçüleri, bölüm 2-2](https://www.aircraft.airbus.com/sites/g/files/jlcbta126/files/2023-02/Airbus-Commercial-Aircraft-AC-A350-900-1000.pdf) ve [ortak yerleşim](../../../src/aircraft/a350/layout.json) temel alınır. Açıklık 64,75 m, yükseklik 17,26 m, uzunluk 66,80 m. Son nokta yatay kuyruktadır. Burun kesitleri, cam çevresi, kabin dizilimi ve antenler oyun için yaklaşık modellenmiştir.
- [Rolls-Royce Trent XWB teknik verileri](https://www.rolls-royce.com/~/media/Files/R/Rolls-Royce/documents/civil-aerospace-downloads/High-Res-posters/High-Res-poster_Trent-XWB.pdf) doğrultusunda her dönen fanda 22 pala ve 118 inç çap kullanılır.
- [TC-LGA burun fotoğrafı](https://www.jetphotos.com/photo/11082653), [yan görünüş](https://www.fluggesellschaft.de/fluggesellschaften/6272-turkish-airlines) ve [THY'nin yaban kazı ambleminin öyküsü](https://blog.turkishairlines.com/en/mesut-manioglu-pioneer-of-modern-graphic-design/) görsel karşılaştırma için referanslardır. Yazılar ve amblem yerel geometriyle yeniden çizilmiştir. Resmî vektör, yazı tipi, fotoğraf dokusu veya haricî model kullanılmaz.
- `exterior.py` camların gövdeye oturmasını, kapı eşiklerini, fan çapını, kargo kapaklarına bağlı boyayı ve iki taraftaki amblem görünürlüğünü denetler. `check-paint.mjs` GLB üzerinde marka taramasını ve önceki modelin üçgen ve çizim çağrısı bütçelerini sınar. Uzak model park durumunda tek çizim çağrısıyla gösterilir.
