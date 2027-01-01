# Şehir ölçümleri, 31 Aralık 2026 – 1 Ocak 2027

Mac mini ile Windows'ta (AMD tümleşik ve NVIDIA) yapılan şehir ve PR ölçümlerinin özeti. Ham kayıtlar, resimler ve test sürümleri silindi.

- `2026-12-31_2027-01-01.jsonl.gz`: her iş için bir satır (makine, sürümler, harita, kart, kalite), ardından ölçülen her dilim için bir satır (kare/sn, en uzun kare, 33/50/100 ms'yi aşan kare, işlemci ve kart süresi, yükleme, bina sayısı). `tools/perf/city/cozum/ozet.mjs` ile üretildi.
- `isler.json.gz`: bütün iş tanımları (şehirler, uçuşlar, sürümler). Bir iş `tools/perf/city/job.mjs` ile yeniden koşar; sürüm `version.sh <commit> <ad>` ile yeniden kurulur.
- Dilim adı `<şehir>-<sürüm><tur>/<uçuş>`; A taban, B denenen sürüm.

## Öne çıkan sonuçlar

| Konu | Sonuç |
|---|---|
| PR 90, 68b1a6bb, mini | 60 kare/sn, 33 ms'yi aşan kare yok, binalar azalmadı |
| PR 90, 68b1a6bb, AMD, Yüksek | 58,2–59,0 kare/sn (taban 59,3–59,5); 33 ms'yi aşan kare dört uçuşta toplam 8 → 58, 50 ms'yi aşan yok |
| PR 90, 68b1a6bb, AMD, Orta, Luanda | 59,9 kare/sn, tabanla aynı; 1–3 km'de mahalleler seyrek, delik yok |
| PR 90, hafif sahne, AMD | Hiç açılmadı, yalnız çözünürlük %78–90'a indi |
| PR 90 paketi | Luanda'nın dolgusu doğuda 13,27–13,28° boylamında keskin bitiyor |
| PR 94, 59728e86, NVIDIA | Açılış 1,3 sn erken; ilk saniyede 33 ms'yi aşan kare açılış başına 1,3 → 7. İstanbul'da %2–4 yavaş |
| PR 91 ve PR 87 | İki makinede de hız uygun |
| PR 79 | Tabanla fark yok |

Çözünürlük `pin: 1` olan işlerde sabittir; oyunun çözünürlük düşürmesi ve hafif sahnesi orada çalışmaz.
