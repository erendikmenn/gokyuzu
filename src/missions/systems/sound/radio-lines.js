// What is said on the radio in a mission (no DOM, no Web Audio): who speaks, every sentence there is, and which of them belong to what
// happens. radio.js decides when; tools/audio/missions/gen_radio.py speaks them (it reads this file). Everybody here is made up.
//
//   GROUPS  'speaker/what' → { sakin: […], telas: […], yuk: […] }   sentences that can stand for one another, by how they are said: calm ·
//           alarmed · straining against g. Each is one take of its own; nothing is made by speeding another one up.
//           Its file: missions/radio/<speaker>/<what>_<s|t|y><1…>
//   EVENTS  what happened → { prio, keep, rest, tell, turns }
//           prio   0 … 9: the higher one goes first; from 8 on it cuts a lesser one short
//           keep   seconds it may wait for the channel (2: afterwards it is old news); what stays true may wait longer
//           rest   seconds before the same event is worth another word
//           tell   the player has to know it: its words are shown even when nobody had the time to say them
//           turns  who speaks one after the other: groups; {dir} {clock} {n} from the event; 'a+b' one sentence of several takes, joined
//                  where a speaker breathes; '?' at the end: not every time
/** false: nobody has spoken them yet, the radio only writes. */
export const RECORDED = false;
export const SPEAKERS = { lider: 'Lider', iki: 'Sen', uc: 'Üç', dort: 'Dört', bhm: 'BHM', kule: 'Kule', hakem: 'Hakem', f4: 'Keşif' };
/** Who wears a mask (the others sit at a desk). */
export const MASKED = new Set(['lider', 'iki', 'uc', 'dort', 'f4']);
export const HOW = { sakin: 's', telas: 't', yuk: 'y' };

const s = (...l) => ({ sakin: l }), t = (...l) => ({ telas: l }), y = (...l) => ({ yuk: l });
const HOURS = ['bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz', 'on', 'on bir', 'on iki'];

export const GROUPS = {
  // ---- the flight's leader: full, calm, few words ----
  'lider/anlasildi': s('Poyraz Bir, anlaşıldı.', 'Anlaşıldı.', 'Poyraz, anlaşıldı.'),
  'lider/kalk': s('İki, ben havadayım. Kalk, arkama gel.', 'Bekliyorum İki. Kalk, yanıma gel.', 'İki, hadi. Tepende bekliyorum.'),
  'lider/kol': s('Seni gördüm İki. Sağımda kal.', 'Tamam İki, koldayız. Yakın dur.', 'Hoş geldin İki. Gözünü dört aç.', 'Güzel. Böyle kal İki.'),
  'lider/goruyorum': { ...s('Gördüm.', 'Ben de gördüm.'), ...t('Gördüm, gördüm!', 'Tamam, bende!') },
  'lider/bolus': s('Kilidim bir numarada.', 'Bir numara benim. İki senin.', 'Bölüşüyoruz. Bir numarayı ben aldım.', 'Ben öndekini alıyorum. Öteki sende.'),
  'lider/kilit': { ...s('Kilidim üstünde.', 'Arkasındayım. Bırakmıyorum.'), ...t('Aldım onu, arkasındayım!', 'Kilitledim, tutuyorum!') },
  'lider/kir-sag': t('İki, arkanda! Sağa kır, sağa kır!', 'Arkanda biri var! Sağa, sağa!', 'Saat altında! Sağa kır!', 'Bakma, kır! Sağa kır!'),
  'lider/kir-sol': t('İki, arkanda! Sola kır, sola kır!', 'Arkanda biri var! Sola, sola!', 'Saat altında! Sola kır!', 'Bakma, kır! Sola kır!'),
  'lider/yardim': { ...t('İki, arkamda biri var! Al şunu üstümden!', 'Sıkıştım! İki, yetiş!', 'Arkamdan ayrılmıyor! İki, neredesin?'), ...y('Üstümdeler! Yardım, yardım!', 'Tutamıyorum! İki, çabuk!') },
  'lider/kurtuldum': s('Bıraktı beni. Eline sağlık İki.', 'Kurtuldum. Sağ ol İki.', 'Arkam temiz. Devam ediyoruz.'),
  'lider/temizledim': t('Aldım onu arkandan! Toparlan.', 'Bıraktı seni. Düzelt, düzelt.', 'Arkan temiz İki. Nefes al.'),
  'lider/donuyor': t('Dönüyor, hatta kaçıyor! Bırakma peşini.', 'Vazgeçiyor! Üstüne git İki.', 'Çekiliyor! Baskıyı kesme.'),
  'lider/geri': t('Geri geliyor! Karşıla.', 'Pes etmedi, dönüyor! Dikkat.', 'Yine geliyor! Hazır ol İki.'),
  'lider/gecti-var': s('Biri hattı geçti. Bir tane daha var.', 'Biri çıktı. Öteki hâlâ içeride.', 'Bir numara gitti. Devam İki.'),
  'lider/gecti-son': s('Hattı geçti. Saha temiz.', 'Son uçak da çıktı. Gözün açık olsun.', 'Hepsi dışarıda. Bekliyoruz.'),
  'lider/gazi-kis': s('Duydum. Art yakıcıyı kapat.', 'Anlaşıldı. Gazı kıs, idareli git.', 'Tamam İki. Kalanı eve sakla.'),
  'lider/topla': t('İki, alçaksın! Çek, çek!', 'Topla, topla! Çok alçaksın!', 'Yere bak! Çek İki!', 'İrtifa! Topla İki!'),
  'lider/eve': s('Güzel işti İki. Eve gidiyoruz.', 'Üs göründü. İyi iş çıkardın.', 'Bugün iyiydin İki. Aferin.'),
  'lider/ayriliyor': s('Poyraz Bir ayrılıyor. Saha sende İki.', 'Benden bu kadar. Dikkat et kendine İki.'),
  'lider/yakin': s('Çok yakınsın İki. Biraz aç.', 'Aç biraz İki. Dibine girdin.', 'Mesafe İki, mesafe.'),
  'lider/yavas': s('Yavaşla İki. Arkada kalıyorlar.', 'Biraz bekle İki. Yetişemiyorlar.', 'Hızlısın. Gazı kıs.'),

  // ---- the player's own pilot: young, careful; short of breath under load ----
  'iki/anlasildi': s('Anlaşıldı.', 'Anlaşıldı komutanım.', 'Tamamdır komutanım.'),
  'iki/kalkiyorum': s('Serbest. Poyraz İki kalkıyor.', 'Anlaşıldı, kalkıyorum.', 'Geliyorum komutanım.'),
  'iki/yaninda': s('Sağındayım komutanım.', 'Buradayım komutanım.', 'Koldayım.'),
  ...Object.fromEntries(HOURS.map((h, i) => [`iki/temas-${i + 1}`, t(`Temas! Saat ${h}!`, `Gördüm! Saat ${h}!`)])),
  'iki/iki-bende': s('Tamamdır komutanım, iki bende.', 'İki numara bende.', 'Anlaşıldı, ötekini alıyorum.'),
  'iki/kilit': { ...t('Kilitledim!', 'Kilidim üstünde!', 'Arkasındayım, tutuyorum!', 'Tam önümde!'), ...y('Tutuyorum! Tutuyorum!', 'Kilit bende!') },
  'iki/kacti': { ...t('Kaçırdım! Dönüyorum.', 'Kilit gitti. Yeniden giriyorum.', 'Kurtuldu elimden!'), ...y('Kaçtı! Kaçtı!', 'Kaybettim onu!') },
  'iki/kirdi-sag': { ...t('Sağa kırdı!', 'Sağa dönüyor, peşindeyim!', 'Sağa, sağa gidiyor!'), ...y('Sağa kırdı! Bırakmam!', 'Sağa! Peşindeyim!') },
  'iki/kirdi-sol': { ...t('Sola kırdı!', 'Sola dönüyor, peşindeyim!', 'Sola, sola gidiyor!'), ...y('Sola kırdı! Bırakmam!', 'Sola! Peşindeyim!') },
  'iki/kirdi-asagi': { ...t('Aşağı daldı!', 'Dalıyor, iniyorum!', 'Alçağa kaçıyor!'), ...y('Dalıyor! Peşindeyim!', 'Aşağı! Aşağı gidiyor!') },
  'iki/kirdi-yukari': { ...t('Yukarı çekti!', 'Tırmanıyor, çıkıyorum!', 'Tepeye çıkıyor!'), ...y('Tırmanıyor! Peşindeyim!', 'Yukarı! Yukarı gidiyor!') },
  'iki/kiriyorum': { ...t('Kırıyorum!', 'Dönüyorum!', 'Nerede? Göremiyorum!'), ...y('Kırıyorum! Arkamda, arkamda!', 'Dönüyorum! Bırakmıyor!', 'Hâlâ arkamda! Hâlâ arkamda!') },
  'iki/geliyorum': { ...t('Geliyorum komutanım!', 'Dayan komutanım, geliyorum!', 'Yoldayım!'), ...y('Geliyorum! Dayan!', 'Dönüyorum sana! Dayan!') },
  'iki/kurtuldum': t('Kurtuldum. Sağ ol komutanım.', 'Temizim. Sağ olun komutanım.', 'Oh… Gitti. Sağ ol komutanım.'),
  'iki/bingo': s('Bingo. Yakıtım azaldı.', 'Komutanım, bingo.', 'Poyraz İki, bingo yakıt.'),
  'iki/sag-olun': s('Sağ olun komutanım.', 'Sayenizde komutanım.', 'Emredersiniz komutanım.'),
  'iki/inis': s('İniş serbest, Poyraz İki.', 'Anlaşıldı kule, iniyorum.', 'Poyraz İki, iniyorum.'),
  'iki/yerde': s('Sağ ol kule.', 'Poyraz İki yerde.', 'Hoş bulduk.'),
  'iki/okudum': s('Kuyruğunu okudum.', 'Yanındayım. Kuyruğunu okudum.', 'Kim olduğunu gördüm.'),
  'iki/gormediler': s('Görmediler. Yeniden sallıyorum.', 'Bizi görmedi. Biraz öne geçiyorum.', 'Cevap yok. Bir daha deniyorum.'),
  'iki/cevap': s('Cevap verdi! Kanat sallıyor.', 'Bizi gördüler. İzliyorlar.', 'Tamam, anladılar.'),
  'iki/yanasti': s('Tankerin arkasındayım.', 'Yaklaşıyorum. Bağlanmaya hazırım.'),
  'iki/yakit-tamam': s('Yakıt tamam. Ayrılıyorum.', 'Depo dolu. Sağ olun.'),

  // ---- the control and reporting centre: a woman; clear, no feelings, never in a hurry ----
  'bhm/alarm': s('Poyraz, BHM. Alarm kalkış. Alarm kalkış.', 'Poyraz, BHM. Derhâl kalkış. Tanımsız temas.', 'Poyraz, BHM. Alarm. Kalkın, kalkın.'),
  'bhm/yanlis-alarm': s('Poyraz, BHM. Yanlış alarm. Yerinizde kalın.', 'Poyraz, BHM. Temas tanındı. Kalkış iptal.', 'Poyraz, BHM. Alarm bitti. Beklemede kalın.'),
  'bhm/temas-tek': s('Poyraz, BHM. Bir tanımsız uçak.', 'Poyraz, BHM. Tek temas, tanımsız.'),
  'bhm/temas-iki': s('Poyraz, BHM. İki tanımsız uçak.', 'Poyraz, BHM. İki temas, tanımsız.'),
  'bhm/temas-uc': s('Poyraz, BHM. Üç tanımsız uçak.', 'Poyraz, BHM. Üç temas, tanımsız.'),
  'bhm/temas-cok': s('Poyraz, BHM. Tanımsız uçaklar, kalabalık.', 'Poyraz, BHM. Üçten çok tanımsız temas.'),
  'bhm/hatta': s('Hatta yaklaşıyorlar.', 'Sınıra geliyorlar.', 'Önleyin.'),
  'bhm/bakin': s('Kim olduğuna bakın.', 'Cevap vermiyor. Yanına gidin.', 'Tanıyın ve bildirin.'),
  'bhm/anlasildi': s('BHM, anlaşıldı.', 'Anlaşıldı Poyraz.', 'BHM, alındı.'),
  'bhm/hassas': s('Poyraz, BHM. Bir numara hassas bölgeye yaklaşıyor. Önünü kesin.', 'Poyraz, BHM. Hassas bölgeye az kaldı. Önünü kesin.', 'Poyraz, BHM. İçeri giriyorlar. Durdurun.'),
  'bhm/saha': s('Poyraz İki, BHM. Görev sahasının dışındasın. Geri dön.', 'Poyraz İki, BHM. Sahadan çıktın. Geri dön.'),
  'bhm/geri-don': s('Tanımsız uçakların sınır ihlal riski kalkmıştır. BHM talimatı: geri dönün.', 'Poyraz, BHM. Saha temiz. Sınır ihlal riski kalkmıştır. Geri dönün.', 'Poyraz, BHM. Tanımsız uçaklar ayrıldı. Göreviniz bitti, geri dönün.'),
  'bhm/getirin': s('Anlaşıldı Poyraz. Piste kadar getirin.', 'BHM, alındı. Önüne geçin, piste getirin.'),
  'bhm/ayrilin': s('Gerisi kulede. Ayrılabilirsiniz.', 'Teşekkürler Poyraz. Ayrılabilirsiniz.', 'BHM, tamam. Serbestsiniz Poyraz.'),

  // ---- the base's tower: another day at work ----
  'kule/kalkis': s('Poyraz İki, kule. Kalkış serbest.', 'Poyraz İki, pist senin. Kalkış serbest.', 'Kalkış serbest Poyraz İki. Kolay gelsin.'),
  'kule/inis': s('Poyraz İki, kule. İniş serbest. Hoş geldiniz.', 'Poyraz İki, pist senin. İniş serbest.', 'İniş serbest Poyraz İki. Pist boş.'),
  'kule/yerde': s('Hoş geldin Poyraz İki. Pisti boşalt.', 'Geçmiş olsun Poyraz İki.', 'Güzel iniş. Hoş geldin.'),

  // ---- the exercise's referee: official, brief ----
  'hakem/tur': s('Tur başladı. Serbestsiniz.', 'Yeni tur. Başlayın.', 'Mavi, kırmızı: başlayın.'),
  'hakem/mavi': s('Geçerli atış. Sayı mavinin.', 'Mavi, geçerli atış.', 'Atış geçerli. Mavi.'),
  'hakem/kirmizi': s('Geçerli atış. Sayı kırmızının.', 'Kırmızı, geçerli atış.', 'Atış geçerli. Kırmızı.'),
  'hakem/bolgeye-mavi': s('Mavi, bölgene dön.', 'Mavi, başlangıç bölgesine.'),
  'hakem/bolgeye-kirmizi': s('Kırmızı, bölgene dön.', 'Kırmızı, başlangıç bölgesine.'),
  'hakem/mavi-kazandi': s('Tatbikat bitti. Kazanan mavi.', 'Tamam. Mavi kazandı. Eve dönün.'),
  'hakem/kirmizi-kazandi': s('Tatbikat bitti. Kazanan kırmızı.', 'Tamam. Kırmızı kazandı. Eve dönün.'),
  'hakem/sure': s('Süre doldu. Herkes ayrılsın.', 'Süre bitti. Tatbikat sona erdi.'),

  // ---- the reconnaissance aircraft's pilot: has seen it all ----
  'f4/rotada': s('Poyraz, Keşif. Rotadayım. Fotoğraf çekiyorum, sallamayın.', 'Keşif rotada. Siz bakın, ben işime bakayım.', 'Poyraz, Keşif. Başlıyorum. Arkamı kollayın.'),
  'f4/misafir': s('Poyraz, Keşif. Arkamda misafir var. Acele ederseniz sevinirim.', 'Poyraz, Keşif. Biri fotoğrafa girmek istiyor.', 'Poyraz, Keşif. Yine geldiler. Hadi çocuklar.'),
  'f4/gitti': s('Gitti. Çaylar benden.', 'Tamam, bıraktı. Sağ olun gençler.', 'Oh. Devam ediyorum.'),
  'f4/bitti': s('Çekim tamam. Eve gidiyorum.', 'Keşif, işim bitti. Güzel çıktınız.', 'Film doldu. Dönüyorum.'),
};

export const EVENTS = {
  // on the way out
  alarm: { prio: 8, keep: 6, tell: 1, turns: ['bhm/alarm'] },
  'false-alarm': { prio: 8, keep: 6, tell: 1, turns: ['bhm/yanlis-alarm', 'iki/anlasildi?'] },
  takeoff: { prio: 6, keep: 4, turns: ['kule/kalkis', 'iki/kalkiyorum'] },
  'takeoff-lead': { prio: 6, keep: 4, turns: ['lider/kalk', 'iki/kalkiyorum'] },
  join: { prio: 4, keep: 4, turns: ['lider/kol', 'iki/yaninda'] },
  contact: { prio: 7, keep: 6, tell: 1, turns: ['bhm/temas-{n}+{brg}+{nm}+{kft}+bhm/hatta', 'lider/anlasildi'] },
  'contact-look': { prio: 7, keep: 6, tell: 1, turns: ['bhm/temas-tek+{brg}+{nm}+{kft}+bhm/bakin', 'iki/anlasildi'] },
  visual: { prio: 6, turns: ['iki/temas-{clock}', 'lider/goruyorum?'] },
  sort: { prio: 6, keep: 4, turns: ['lider/bolus', 'iki/iki-bende'] },
  // in the fight
  lock: { prio: 5, rest: 9, turns: ['{who}/kilit'] },
  'lock-lost': { prio: 5, rest: 9, turns: ['iki/kacti'] },
  breaks: { prio: 4, keep: 1, rest: 12, turns: ['iki/kirdi-{dir}'] },
  'check-six': { prio: 9, rest: 6, tell: 1, turns: ['lider/kir-{dir}', 'iki/kiriyorum?'] },
  help: { prio: 8, rest: 12, tell: 1, turns: ['lider/yardim', 'iki/geliyorum'] },
  saved: { prio: 7, keep: 3, tell: 1, turns: { lider: ['lider/kurtuldum'], iki: ['lider/temizledim', 'iki/kurtuldum'] } },
  turning: { prio: 7, keep: 3, rest: 6, tell: 1, turns: ['lider/donuyor'] },
  back: { prio: 8, keep: 3, rest: 6, tell: 1, turns: ['lider/geri'] },
  crossed: { prio: 7, keep: 4, tell: 1, turns: { more: ['lider/gecti-var', 'iki/anlasildi?'], last: ['lider/gecti-son'] } },
  low: { prio: 9, rest: 8, tell: 1, turns: ['lider/topla'] },
  bingo: { prio: 7, keep: 12, tell: 1, turns: ['iki/bingo', 'lider/gazi-kis'] },
  'key-near': { prio: 8, keep: 4, rest: 15, tell: 1, turns: ['bhm/hassas', 'iki/anlasildi?'] },
  edge: { prio: 7, keep: 4, rest: 12, tell: 1, turns: ['bhm/saha', 'iki/anlasildi?'] },
  'wing-out': { prio: 6, keep: 5, tell: 1, turns: ['lider/ayriliyor', 'iki/anlasildi?'] },
  // the reconnaissance aircraft
  'ward-start': { prio: 5, keep: 8, turns: ['f4/rotada', 'lider/anlasildi?'] },
  'ward-lock': { prio: 8, keep: 3, rest: 12, tell: 1, turns: ['f4/misafir', 'iki/geliyorum?'] },
  'ward-free': { prio: 5, keep: 3, rest: 12, turns: ['f4/gitti'] },
  'ward-home': { prio: 6, keep: 8, turns: ['f4/bitti'] },
  // the way home
  recall: { prio: 8, keep: 15, tell: 1, turns: ['bhm/geri-don', 'lider/anlasildi'] },
  home: { prio: 4, keep: 12, turns: ['lider/eve', 'iki/sag-olun'] },
  cleared: { prio: 6, keep: 12, turns: ['kule/inis', 'iki/inis'] },
  landed: { prio: 5, keep: 8, turns: ['kule/yerde', 'iki/yerde?'] },
  // the exercise
  round: { prio: 8, keep: 5, tell: 1, turns: ['hakem/tur'] },
  hit: { prio: 8, keep: 4, tell: 1, turns: { blue: ['hakem/mavi'], red: ['hakem/kirmizi'] } },
  regen: { prio: 6, keep: 6, tell: 1, turns: { blue: ['hakem/bolgeye-mavi'], red: ['hakem/bolgeye-kirmizi'] } },
  'match-won': { prio: 9, keep: 9, tell: 1, turns: ['hakem/mavi-kazandi'] },
  'match-lost': { prio: 9, keep: 9, tell: 1, turns: ['hakem/kirmizi-kazandi'] },
  'time-up': { prio: 9, keep: 9, tell: 1, turns: ['hakem/sure'] },
  // the alert force
  identified: { prio: 6, keep: 5, tell: 1, turns: ['iki/okudum', 'bhm/anlasildi'] },
  'no-answer': { prio: 6, keep: 3, rest: 8, tell: 1, turns: ['iki/gormediler'] },
  answer: { prio: 6, keep: 5, tell: 1, turns: ['iki/cevap', 'bhm/anlasildi?'] },
  'lead-in': { prio: 6, keep: 8, tell: 1, turns: ['iki/cevap', 'bhm/getirin'] },
  released: { prio: 6, keep: 10, tell: 1, turns: ['bhm/ayrilin', 'iki/anlasildi'] },
  'too-close': { prio: 7, rest: 8, tell: 1, turns: ['lider/yakin'] },
  behind: { prio: 5, rest: 9, tell: 1, turns: ['lider/yavas'] },
  'refuel-in': { prio: 5, keep: 5, turns: ['iki/yanasti'] },
  'refuel-done': { prio: 6, keep: 6, turns: ['iki/yakit-tamam'] },
};

// ---- numbers: a bearing, a distance and a height are each one take, spoken whole; the pauses between them are where they are joined ----
const ONES = ['sıfır', 'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz'], TENS = ['', 'on', 'yirmi', 'otuz', 'kırk', 'elli', 'altmış', 'yetmiş', 'seksen', 'doksan'];
/** 1 … 99 in words. */
export const words = (n) => [TENS[Math.floor(n / 10)], n % 10 || n < 10 ? ONES[n % 10] : ''].filter(Boolean).join(' ');
export const BEARINGS = Array.from({ length: 36 }, (_, i) => 10 * (i + 1));
export const MILES = [2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 22, 25, 30, 35, 40, 45, 50, 60];
export const HEIGHTS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 22, 25, 28, 30, 35, 40];          // thousand feet
const pad = (n) => String(n).padStart(3, '0');
const nearest = (list, v) => list.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
const NUMBERS = {
  yon: { list: BEARINGS, say: (n) => `İstikamet ${[...pad(n)].map((c) => ONES[c]).join(' ')},`, show: (n) => `İstikamet ${pad(n)},` },
  mil: { list: MILES, say: (n) => `${words(n)} mil,`, show: (n) => `${n} mil (${Math.round(n * 1.852)} km),` },
  irtifa: { list: HEIGHTS, say: (n) => `irtifa ${n === 1 ? '' : `${words(n)} `}bin.`, show: (n) => `irtifa ${n}.000 ft.` },
};
/** The take of a number: { file, text }; null when there is no number. */
function number(kind, v) {
  if (!Number.isFinite(v)) return null;
  const n = nearest(NUMBERS[kind].list, v), key = kind === 'yon' ? pad(n) : n;
  return { file: `missions/radio/bhm/${kind}-${key}`, text: NUMBERS[kind].show(n) };
}
const wrap = (deg) => { const b = Math.round((((deg % 360) + 360) % 360) / 10) * 10; return b || 360; };

/** 'lider/kol', 'sakin', 2 → its file. */
export const fileOf = (group, how, i) => `missions/radio/${group}_${HOW[how]}${i + 1}`;

/**
 * An event's turns with its values in them → [[part, …], …]; a part: a group's name, or { file, text } for a number. d: the event's values
 * (repel.js, combat/): who, dir, clock, n, brg (deg), km, ft. What is missing is left out; a turn without its key word is left out whole.
 */
export function turnsOf(name, d = {}, random = Math.random) {
  const E = EVENTS[name]; if (!E) return null;
  let turns = E.turns;
  if (!Array.isArray(turns)) turns = turns[d.who] || (name === 'crossed' ? (d.n > 0 ? turns.more : turns.last) : Object.values(turns)[0]);
  const out = [];
  for (let turn of turns) {
    if (turn.endsWith('?')) { if (random() > 0.6) continue; turn = turn.slice(0, -1); }
    const parts = [];
    for (const p of turn.split('+')) {
      if (p === '{brg}') { const n = Number.isFinite(d.brg) ? number('yon', wrap(d.brg)) : null; if (n) parts.push(n); continue; }
      if (p === '{nm}') { const n = d.km > 0 ? number('mil', d.km / 1.852) : null; if (n) parts.push(n); continue; }
      if (p === '{kft}') { const n = d.ft > 0 ? number('irtifa', d.ft / 1000) : null; if (n) parts.push(n); continue; }
      const g = p.replace('{who}', GROUPS[`${d.who}/kilit`] ? d.who : 'iki').replace('{dir}', d.dir).replace('{clock}', d.clock).replace('{n}', d.n > 3 ? 'cok' : d.n === 3 ? 'uc' : d.n === 2 ? 'iki' : 'tek');
      if (GROUPS[g]) parts.push(g); else { parts.length = 0; break; }
    }
    if (parts.length) out.push(parts); else if (!out.length) return null;                  // (an answer to nothing)
  }
  return out.length ? out : null;
}

/** Every take there is, for the generator and the tests → [{ file, who, how, text }] */
export function takes() {
  const all = [];
  for (const [g, by] of Object.entries(GROUPS)) for (const how in by) by[how].forEach((text, i) => all.push({ file: fileOf(g, how, i), who: g.split('/')[0], how, text }));
  for (const [kind, N] of Object.entries(NUMBERS)) for (const n of N.list) all.push({ file: number(kind, n).file, who: 'bhm', how: 'sakin', text: N.say(n), part: kind });
  return all;
}

const FLIGHT = ['takeoff', 'join', 'contact', 'visual', 'sort', 'lock', 'lock-lost', 'breaks', 'check-six', 'help', 'saved', 'turning', 'back', 'crossed', 'bingo', 'low', 'key-near', 'edge', 'wing-out', 'recall', 'home', 'cleared', 'landed'];
const WARD = ['ward-start', 'ward-lock', 'ward-free', 'ward-home'];
const MATCH = ['round', 'hit', 'regen', 'match-won', 'match-lost', 'time-up', 'lock', 'lock-lost', 'breaks', 'low', 'edge'];
const ALERT = ['alarm', 'false-alarm', 'takeoff', 'join', 'contact-look', 'identified', 'no-answer', 'answer', 'lead-in', 'released', 'too-close', 'behind', 'refuel-in', 'refuel-done', 'recall', 'home', 'cleared', 'landed'];
/** What may be said in a mission (its first words are fetched behind the loading screen). mission.radio: a list of its own, or false. */
export function eventsOf(mission) {
  if (!mission || mission.tribute || mission.radio === false) return [];
  if (Array.isArray(mission.radio)) return mission.radio.filter((e) => EVENTS[e]);
  const has = (id) => (mission.systems || []).includes(id), C = mission.combat || {};
  if (C.press) return (C.units || []).some((u) => u.ward) ? [...FLIGHT, ...WARD] : FLIGHT;
  if (C.first) return (C.units || []).some((u) => u.wing) ? [...MATCH, 'check-six', 'help', 'saved'] : MATCH;
  return has('air') && !has('combat') && !has('show') ? ALERT : [];
}
