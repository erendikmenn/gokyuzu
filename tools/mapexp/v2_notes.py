# Writes .cache/v2/notes.json for make_page.mjs --set v2 (texts of the v2 comparison page).
# usage: python3 tools/mapexp/v2_notes.py [fable.html]
import json, os, sys

R = '.cache/v2/run'
POSES = ['sultanahmet-300', 'sultanahmet-1000', 'sultanahmet-3000', 'sultanahmet-cockpit']
LBL = {'a': 'A mevcut', 'a2': 'A2 tekrar', 'g0': 'G0 taslak', 'g1': 'G1 GPT stilize', 'g2': 'G2 GPT foto'}


def perf_table(profile):
    rows = []
    for v in LBL:
        f = f'{R}/{profile}/{v}/result.json'
        if not os.path.exists(f):
            continue
        r = json.load(open(f))
        P = r['poses']
        cells = ''.join(f"<td>{P[k]['gpuMs']:.1f} / {P[k]['cpuMs']:.2f}<br><span class=mut>{P[k]['calls']} çağrı · {P[k]['tris'] // 1000}k üçgen</span></td>" for k in POSES if k in P)
        mem = max(P[k]['gpuMB'] for k in P)
        rows.append(f"<tr><th>{LBL[v]}</th>{cells}<td>{mem} MB</td><td>{r['startBytes']['mb']:.1f} MB<br><span class=mut>deney {r['startBytes']['expMb']:.1f}</span></td><td>{r['tour']['mb']:.1f} MB</td></tr>")
    return ('<table><tr><th></th><th>300 m</th><th>1.000 m</th><th>3.000 m</th><th>Kokpit</th><th>GPU bellek</th><th>Açılış indirmesi</th><th>43 s tur</th></tr>'
            + ''.join(rows) + '</table><p class=mut>Hücre: GPU ms / CPU ms (kare başına). A ile A2 aynı yapı; aradaki fark ölçüm gürültüsüdür (özellikle kokpit).</p>')


def gpt_stats(style):
    d = json.load(open(f'.cache/v2/gpt/{style}_stats.json'))
    t = [x for x in d['tiles'].values() if 'road' in x]
    m = lambda k: sum(x[k] for x in t) / len(t)
    return f"{len(t)} karo · yol {m('road'):.3f} · çatı {m('roof'):.3f} · {d['per_tile_s']} s/karo · {d['retries']} tekrar"


fable = open(sys.argv[1]).read() if len(sys.argv) > 1 and os.path.exists(sys.argv[1]) else '<p>(Fable değerlendirmesi eklenecek)</p>'

S = []
S.append(('Özet', f"""
<p>Sultanahmet / Tarihi Yarımada çevresinde ~2×2 km'lik alan (yerel x −900…1148, z 900…2948; 0,5 m/px, 4096² zemin). Hepsi URL bayrağı arkasında; bayraksız açılış değişmedi.</p>
<ul>
<li><b>A</b>: mevcut harita. <b>A2</b>: aynı yapının tekrar ölçümü (gürültü tabanı).</li>
<li><b>G0</b> (<code>?mapexp=g0</code>): OSM'den kural tabanlı taslak zemin, AI yok. Kontrol kolu.</li>
<li><b>G1</b> (<code>?mapexp=g1</code>): taslağın GPT Image ile stilize yeniden çizimi. {gpt_stats('g1')}.</li>
<li><b>G2</b> (<code>?mapexp=g2</code>): taslağın GPT Image ile foto-gerçekçi yeniden çizimi. {gpt_stats('g2')}.</li>
<li>Üç G varyantında da binalar aynı: İstanbul kural setinden 4.851 bina, 186k üçgen (3.059 kırma çatı, 1.792 düz, 1.655 cumbalı). Çatı rengi zemin görüntüsünden projekte ediliyor; alandaki eski binalar gizleniyor.</li>
</ul>
<p><b>Karar (kullanıcı, 2026-12-07):</b> gerçekçi yön. Şehir geneli G0 taban, alçak uçuş bölgelerinde kademeli G2; G1 şehir ölçeğine gitmiyor. Ayrıntı ve uygulama planı: <code>docs/map/harita-v2.md</code>.</p>
<p><b>Öneri (karar öncesi):</b> şehir geneli G0 (AI'sız kural taslağı + kural binaları) taban olsun. G2 (foto) yalnız alçak uçulan bölgelere kademeli üretilsin: tarihi çekirdek, Boğaz kıyısı, pist yaklaşmaları. G1 şehir ölçeğine gitmesin; ancak bütün dünya stilize edilirse anlamlı. Şehir ölçeği yolu (Image API / Codex / yerel) kullanıcının kararı; seçenekler ve maliyetler aşağıda.</p>
<p class=mut>Yol/çatı oranları zayıf metriklerdir: yol = OSM yol piksellerinde gri oranı, çatı = bina izinde çatı rengi oranı. Görsel kıyas esas.</p>"""))

S.append(('2B zemin kıyası', """
<h3>Merkez 512 m: taslak · GPT G1 · GPT G2</h3><img src="files/montage_center.jpg" style="width:100%">
<h3>Sol üst karo: taslak · Z-Image G2 · GPT G2 · Z-Image G1 · GPT G1</h3><img src="files/montage_t0.jpg" style="width:100%">
<p>Tam zeminler: <a href="files/g1_ground.jpg">G1 4096²</a> · <a href="files/g2_ground.jpg">G2 4096²</a> · <a href="files/g0_ground.jpg">G0 taslak</a></p>"""))

S.append(('Uçuş videoları (1280×720, 5 s yörünge)', """
<p>2×2: sol üst A · sağ üst G0 · sol alt G1 · sağ alt G2</p>
<video src="files/grid.mp4" controls loop muted playsinline style="width:100%"></video>
<p>Tek tek: <a href="files/fly_a.mp4">A</a> · <a href="files/fly_g0.mp4">G0</a> · <a href="files/fly_g1.mp4">G1</a> · <a href="files/fly_g2.mp4">G2</a></p>"""))

S.append(('Ölçümler: masaüstü (1920×1080, high)', perf_table('desktop')))
S.append(('Ölçümler: telefon profili (915×412 yatay, düşük kalite)', perf_table('phone') + "<p class=mut>Uyarı: telefon profili aynı Mac GPU'sunda küçük viewport ve telefon kalite ayarıyla ölçüldü; gerçek cihaz değil. Telefonda <code>&amp;device=phone</code> 2048² küçük zemini yükler.</p>"))

S.append(('Karo başına bayt', """
<table><tr><th></th><th>2×2 km (4096², 0,5 m)</th><th>512 m karo başına (0,5 m)</th><th>Telefon (2048², 1 m)</th></tr>
<tr><th>G0 zemin WebP q88</th><td>2,2 MB</td><td>~0,14 MB</td><td>0,82 MB</td></tr>
<tr><th>G1 zemin WebP q88</th><td>3,7 MB</td><td>~0,23 MB</td><td>1,26 MB</td></tr>
<tr><th>G2 zemin WebP q88</th><td>4,7 MB</td><td>~0,30 MB</td><td>1,26 MB</td></tr>
<tr><th>Binalar (bin+json)</th><td>19,0 MB ham · 2,75 MB gzip</td><td>~0,17 MB gzip</td><td>aynı</td></tr></table>
<p>İndirme ölçümü tel üstü bayttır; yerel <code>serve.mjs</code> sıkıştırmasız sunduğu için tablodaki "deney" payında binalar 19 MB ham sayıldı. gzip/brotli sunan CDN'de bu pay ~14–17 MB olur.</p><p>GPU tarafı: 4096² RGBA8 + mip ≈ 85 MB (masaüstü GPU belleği A'ya göre ~+270 MB; zemin + bina + şehir genelinde açılan İstanbul atlası). Telefon 2048² ≈ 21 MB. ASTC/BasisU ile ~4–8× küçülür; örnekte sıkıştırılmış doku kullanılmadı.</p>"""))

S.append(('Model seçimi, lisans ve koşullar', """
<ul>
<li><b>GPT Image</b> (Codex 0.155.1, ChatGPT Pro hesabı, <code>-m gpt-6-sol</code>): G1 ve G2'nin tamamı. OpenAI Kullanım Koşulları (1 Ocak 2026), "Content" bölümü: çıktının hakları kullanıcıya devredilir. Kısıtlar: çıktı benzersiz değildir; IP tazminatı yoktur (AS IS); çıktı insan yapımı gibi sunulamaz; Kullanım Politikaları geçerlidir. Koşullar "Output'u otomatik ya da programatik olarak çıkarmayı" yasaklıyor; Codex CLI ile toplu üretim bu maddeye takılabilir. Bu not ana oturum üzerinden kullanıcıya iletildi; kullanıcı açık kaynak ve ticari olmayan proje için kullanımı onayladı. Codex'in bu koşullar kapsamında olduğu benim çıkarımım.</li>
<li>OpenAI'ye yalnızca açık veri gönderildi: OSM'den üretilmiş taslak (ODbL) ve kendi render'larımız.</li>
<li><b>Z-Image-Turbo</b> (Apache-2.0) + <b>ControlNet Union 2.1</b> (Apache-2.0), <b>mflux</b> 0.24 (MIT), yerelde M4 Max: kısmi kıyas. Kullanıcı isteğiyle tam üretim durduruldu; biten 16 karo diske yazılmadığı için kayboldu (betik artık her karoyu kaydediyor).</li>
<li>Veri: © OpenStreetMap katkıcıları, ODbL. Yükseklik ve kıyı mevcut hattan.</li>
</ul>"""))

S.append(('Şehir ölçeği tahmini', """
<p>Varsayım: İstanbul ~14.900 adet 512 m karo; ~8.000'i kara, ~5.700'ü kentsel. 1024² karo 768 adımla bindirilince çağrı sayısı ×1,78. Tümü 0,5 m kara: ~14.200 çağrı. %20 yeniden üretimle <b>stil başına ~17.000 çağrı</b>; iki stil ~34.000.</p>
<table><tr><th>Yol</th><th>Stil başına süre</th><th>Stil başına maliyet</th><th>Not</th></tr>
<tr><td colspan=4 class=mut>Yalnız kentsel 5.700 karo (Fable F1): ~10.100 üretim; Codex seri ~240 saat; API medium ≈ $540, high ≈ $2.140; Batch ile yarısı. Önerilen kapsam: G0 taban + yalnız alçak uçuş bölgelerinde G2.</td></tr><tr><th>Codex / ChatGPT planı (bu örnek)</th><td>70–104 s/karo, seri → 330–490 saat (~14–20 gün kesintisiz)</td><td>Ek ücret yok; plan kotası belirleyici</td><td>Seri çalışmak zorunlu (paralelde karo karıştı). Haftalık kota sınırına takılınca durur. Koşulların "programatik çıkarma" maddesi bu yolu riskli kılıyor.</td></tr>
<tr><th>OpenAI Image API (gpt-image-2, 1024²)</th><td>Paralel; birkaç saat–1 gün (hız sınırına bağlı)</td><td>medium ≈ $0,053 + girdi ~$0,01 → ~$1,1k · high ≈ $0,21 + girdi → ~$3,8k. Batch ile yarısı.</td><td>Ayrı API anahtarı ve kredi gerekir. Programatik kullanım için doğru kanal.</td></tr>
<tr><th>Yerel Z-Image (M4 Max)</th><td>~75 s/karo → ~350 saat (~15 gün) tek makine</td><td>Elektrik dışında yok</td><td>Apache-2.0, tam kontrol; kalite GPT'nin gerisinde (çatı oranı 0,65–0,71; foto görünüm zayıf).</td></tr></table>
<p><b>Depolama:</b> 0,5 m WebP 512 m karo başına ~0,23–0,30 MB → tüm kara 0,5 m ise stil başına ~2–2,4 GB. Katmanlı (0,5 m tarihi merkez/kent çekirdeği, 1 m kent, 2–4 m kırsal) ~0,8–1,2 GB. Binalar şehir geneli gzip ~1–1,5 GB tahmini (bina sayısıyla doğrusal).</p>
<p><b>Dikiş ve tutarlılık:</b> 2×2 km'de feather + düşük frekans renk kilidi (σ 60 px, taslağa) görünür dikişi gidermeye yetti. Şehir ölçeğinde bölge kenarları, stil kayması (aynı istem farklı paletler), karo karışması (paralel üretimde yaşandı; konum doğrulaması şart) ve OSM'si zayıf bölgeler (taslak boşsa model uydurur) asıl riskler.</p>"""))

S.append(('Fable değerlendirmesi (ekranlar ve performans)', fable))

S.append(('Fable önerileri: uygulananlar ve uygulanmayanlar', """
<h3>Tasarım öncesi</h3>
<ul><li>Uygulandı: alan seçimi ve 0,5 m çözünürlük; deterministik kural seti (seed'li, OSM etiketine dayalı); AI'nin yalnızca zemini yeniden çizmesi, geometrinin kuraldan gelmesi; G0 kontrol kolu; şehir ölçeği katmanları (0,5 / 1 / 2–4 m) ve ×1,6–2 bindirme payı.</li></ul>
<h3>Diff incelemesi (shader / bake kodu, commit öncesi)</h3>
<ul>
<li>Uygulandı: yeniden ankraj döngüsü dispose ile temizleniyor; uCityNight ve atlas ortak malzemeden paylaşılıyor; ağırlık merkezi alan içinde olmayan bina eleniyor; çatı testi vNormal ile; su, renk kilidinden önce ve sonra taslaktan; etek/ankraj (BELOW 8 m, en düşük köşe); etiketli kırma çatı avlulu veya düzensiz izde düz çatıya düşüyor; avlular zemin; cumba yüksekliği zemin katın üstünde; en iyi deneme saklanıyor.</li>
<li>Uygulanmadı (örnek için kabul): telefon tespiti URL ile (<code>&amp;device=phone</code>), gerçek cihaz algılaması yok; sadakat metriği zayıf; alan içinde engel rasterları ve canlı ağaçlar güncellenmiyor; 85 m'lik tek bina düzeltilmedi; bitmap yüklemeden sonra kapatılmıyor; 186k üçgen için LOD yok; feather bölgesinde hafif hayalet; alan kenarında LOD1 kayması. Hepsi şehir ölçeğinde ele alınmalı.</li>
</ul>
<h3>Ekran ve performans değerlendirmesi (F1–F16)</h3>
<ul>
<li>Uygulandı (bu sayfada): F9–F16 uyarılarının hepsi. F8'in bayt kısmı: tel üstü ölçüm kontrol edildi; yerel sunucunun sıkıştırmasız sunduğu yazıldı. Karar bölümü Fable'ın önerisi (G0 taban, G2 kademeli, G1 hayır) olarak aktarıldı. Şehir ölçeği tablosuna yalnız kentsel kapsam eklendi (F1).</li>
<li>Uygulanmadı (şehir ölçeği işi; örnekte gerekmiyor): F1 Batch/A-B testi, F2 manifest ve hash, F3 referans karo ve LAB kontrolü, F4 düşük yoğunlukta AI kapatma ve yeni metrik, F5 KTX2 ve akış, F6 kenar alfa ve histogram eşleme, F7 çatı çeşitliliği ve anıt maskesi, F8 5+ tekrarlı yeniden ölçüm. F8'in yeniden ölçümü, altyapı oturumunun sessiz ölçüm penceresi sırasında yerel GPU kullanmamak için yapılmadı.</li>
</ul>"""))

S.append(('Bilinen sorunlar ve olaylar', """
<ul>
<li><b>Karo karışması:</b> G1'in ilk geçişinde 3 paralel Codex işi çıktıları karıştırdı; 5 karo başka bölgelerin görüntüsünü aldı. Düzeltme: her karo, 25 kontrol kırpıntısına kenar korelasyonuyla eşleniyor (<code>placed_at</code>); eşleşmeyen reddediliyor; işler seri. 5 karo yeniden üretildi. G2'nin 25 karosu doğrulandı.</li>
<li><b>Telefon dikey çekim:</b> ilk telefon çekimleri dikeydi ve oyun "telefonu yan çevir" ekranında duruyordu; profil 915×412 yataya çevrilip yeniden ölçüldü.</li>
<li><b>Z-Image karoları:</b> durdurulan üretimin biten 16 karosu bellekte tutulduğu için kayboldu; yalnızca ilk karo testleri sayfada.</li>
</ul>"""))

notes = {
    'title': 'Harita v2 örneği: Sultanahmet 2×2 km',
    'sections': [{'title': t, 'html': h} for t, h in S],
    'files': {
        'montage_center.jpg': '.cache/v2/cmp/montage_center.jpg',
        'montage_t0.jpg': '.cache/v2/cmp/montage_t0.jpg',
        'g0_ground.jpg': '.cache/v2/cmp/full_g0.jpg',
        'g1_ground.jpg': '.cache/v2/cmp/full_g1.jpg',
        'g2_ground.jpg': '.cache/v2/cmp/full_g2.jpg',
        'grid.mp4': '.cache/v2/fly/grid.mp4',
        'fly_a.mp4': '.cache/v2/fly/a.mp4',
        'fly_g0.mp4': '.cache/v2/fly/g0.mp4',
        'fly_g1.mp4': '.cache/v2/fly/g1.mp4',
        'fly_g2.mp4': '.cache/v2/fly/g2.mp4',
    },
}
json.dump(notes, open('.cache/v2/notes.json', 'w'), ensure_ascii=False, indent=1)
print('wrote .cache/v2/notes.json')
