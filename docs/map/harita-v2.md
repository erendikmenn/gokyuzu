# Harita v2

Örnek: Sultanahmet / Tarihi Yarımada çevresinde 2×2 km, `?map=ist&mapexp=g0|g1|g2` bayrağıyla açılır (dal `exp/harita-kiyas`).

| Varyant | İçerik |
|---|---|
| G0 | OSM'den kural tabanlı zemin taslağı + İstanbul kural setinden binalar, AI yok |
| G1 | G0 + GPT Image ile stilize yeniden çizilmiş zemin |
| G2 | G0 + GPT Image ile foto-gerçekçi yeniden çizilmiş zemin |

Araçlar `tools/mapexp/v2_*`; kıyas sayfası `tools/mapexp/make_page.mjs --set v2` ile `.cache/v2/compare/` altına üretilir (büyük görseller git dışında).

## Karar (kullanıcı, 2026-12-07)

Harita yönü **gerçekçi**:

- Şehir geneli taban **G0**.
- **G2** yalnız alçak uçulan bölgelerde, kademeli.
- **G1 şehir ölçeğine gitmiyor.**

Gerekçe (Fable'ın değerlendirmesi):

- Görsel kazancın çoğu AI'sız ve bedava olan G0'dan geliyor.
- G2 çevreye, cepheye ve ışığa uyuyor; sınırı gizlenebiliyor.
- G1, dünyanın geri kalanı stilize olmadıkça yama gibi duruyor.
