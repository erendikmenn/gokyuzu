// What is said on the radio in a mission (no DOM, no Web Audio): who speaks, every sentence there is, and which of them belong to what
// happens. radio.js decides when; tools/audio/missions/gen_radio.py speaks them (it reads this file). Everybody here is made up.
//
//   GROUPS  'speaker/what' → { sakin: […], telas: […], yuk: […] }   sentences that can stand for one another, by how they are said: calm ·
//           alarmed · straining against g. Each is one take of its own; nothing is made by speeding another one up.
//           Its file: missions/radio/<speaker>/<what>_<s|t|y><1…>
//   EVENTS  what happened → { prio, keep, rest, tell, turns }
//           prio   0 … 9: the higher one goes first; from 8 on it cuts a lesser one short
//           keep   seconds it may wait for the channel (2: afterwards it is old news); what stays true may wait longer
//           ends   the event that is over with it: that one is not said any more (and this one not, if that one never was)
//           note   the score (d.blue, d.red) stands behind its words on the screen
//           rest   seconds before the same event is worth another word
//           tell   the player has to know it: its words are shown even when nobody had the time to say them (not a warning: a late one is wrong)
//           turns  who speaks one after the other: groups; {dir} {clock} {n} from the event; 'a+b' one sentence of several takes, joined
//                  where a speaker breathes; 'a|b' one or the other, a more often; '?' at the end: not every time
//           ref    the same where a referee counts (the exercise): there the other side talks as well · late  { who: keep } for one speaker
//   TEASE   what is only teasing: nobody does it twice running, never over a warning, and only in the exercise
import { $t } from '../../../i18n/index.js';
/** false: nobody has spoken them yet, the radio only writes. */
export const RECORDED = true;
export const SPEAKERS = { lider: 'Lider', iki: 'Sen', uc: 'Üç', dort: 'Dört', bhm: 'BHM', kule: 'Kule', hakem: 'Hakem', f4: 'Keşif', kirmizi: 'Kızıl Bir' };
/** Who wears a mask (the others sit at a desk). */
export const MASKED = new Set(['lider', 'iki', 'uc', 'dort', 'f4', 'kirmizi']);
/** Teasing: nobody does it twice running, and never over a warning (radio.js). */
export const TEASE = new Set(['iki/atisma', 'kirmizi/kovala', 'kirmizi/kacti', 'kirmizi/yakalandi', 'kirmizi/vuruldu', 'kirmizi/vurdu']);
export const HOW = { sakin: 's', telas: 't', yuk: 'y' };

const s = (...l) => ({ sakin: l }), t = (...l) => ({ telas: l }), y = (...l) => ({ yuk: l });
const HOURS = ['bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz', 'on', 'on bir', 'on iki'];

/** The second man in the air, where the player leads: one quick, one sober, in his own words (two people: radio.js never mixes them). */
const MATE = {
  uc: {
    havada: s('Poyraz Üç havada. Arkandayım.', 'Üç havada. Geliyorum.', 'Kalktım. Hemen yetişirim.'),
    kol: s('İki, yanındayım.', 'Üç kolda, hazırım.', 'Koldayım. Seni izliyorum.', 'Poyraz Üç, yanında.'),
    goruyorum: s('Gördüm, gördüm.', 'Ben de gördüm.', 'Evet, görüyorum.'),
    yakin: s('Çok yakınsın İki. Biraz aç.', 'Mesafe İki, mesafe.', 'Aç biraz İki. Dibine girdin.'),
    'yakin-300': s('Çok yakınsın İki. Üç yüz metre aç.', 'Mesafe İki. Üç yüz metreden uzak dur.', 'Dibine girdin İki. En az üç yüz metre.'),
    yavas: s('Yavaşla İki. Arkada kalıyorlar.', 'Hızlısın İki. Gazı kıs.', 'Bekle İki. Yetişemiyorlar.'),
    eve: s('Güzel işti İki. Dönelim.', 'Bitti. Eve gidelim İki.', 'Temiz iş. Arkandayım, dönüyoruz.'),
  },
  dort: {
    havada: s('Dört havada. Acele yok, geliyorum.', 'Kalktım, İki. Seni bulurum.', 'Poyraz Dört kalktı. Yoldayım.'),
    kol: s('Dört, yerimde.', 'Acele yok, İki. Buradayım.', 'Kanadındayım. Sen devam et.', 'Dört burada. Yol senin.'),
    goruyorum: s('Ben de görüyorum, İki.', 'Gördüm, İki. Sakin ol.', 'Tamam, gözüm onda.'),
    yakin: s('Çok sokuldun, İki. Uzaklaş biraz.', 'Yavaş, İki. Mesafeni koru.', 'O kadar yaklaşma, İki.'),
    'yakin-300': s('Çok sokuldun, İki. Üç yüz metre bırak.', 'Üç yüz metre, İki. Daha yakına girme.', 'Uzaklaş biraz, İki. En az üç yüz metre.'),
    yavas: s('Hızın fazla, İki. Onları bekle.', 'Geride kaldılar. Gazı kes, İki.', 'Ağır ol, İki. Yetişsinler.'),
    eve: s('Tamamdır, İki. Eve dönelim.', 'İş bitti. Sakin sakin dönelim.', 'Güzel. Önden git, İki. Arkandayım.'),
  },
};
const cast = (who, by) => Object.fromEntries(Object.entries(by).map(([what, how]) => [`${who}/${what}`, how]));

export const GROUPS = {
  // ---- the flight's leader: full, calm, few words ----
  'lider/anlasildi': s('Poyraz Bir, anlaşıldı.', 'Anlaşıldı.', 'Poyraz Bir, tamamdır.', 'Poyraz Bir, alındı.'),
  'lider/kalk': s('İki, ben havadayım. Kalk, arkama gel.', 'Bekliyorum İki. Kalk, yanıma gel.', 'Hadi İki. Yukarıda bekliyorum.'),
  'lider/kol': s('Seni gördüm İki. Yanımda kal.', 'Tamam İki, koldayız. Yakın dur.', 'Hoş geldin İki. Gözünü dört aç.', 'Güzel. Böyle kal İki.'),
  'lider/goruyorum': s('Gördüm onları.', 'Ben de gördüm.', 'Görüyorum onları.'),
  'lider/bolus': s('Kilidim bir numarada.', 'Bir numara benim. İki senin.', 'Bölüşüyoruz. Bir numarayı ben aldım.', 'Bir numaraya giriyorum. Öteki sende.'),
  'lider/kilit': s('Kilidim onun üstünde.', 'Arkasındayım. Bırakmıyorum.', 'Kilit bende. Baskıdayım.', 'Yakaladım. Tutuyorum.', 'Tam arkasındayım.', 'Kilitledim. Bu bende.'),
  'lider/kir-sag': t('İki, arkanda! Sağa kır, sağa kır!', 'Arkanda biri var! Sağa, sağa!', 'Kuyruğunda! Sağa kır!', 'Bakma, kır! Sağa kır!', 'Arkana geçti! Sağa kır!', 'Sağa kır İki! Hemen!'),
  'lider/kir-sol': t('İki, arkanda! Sola kır, sola kır!', 'Arkanda biri var! Sola, sola!', 'Kuyruğunda! Sola kır!', 'Bakma, kır! Sola kır!', 'Arkana geçti! Sola kır!', 'Hemen sola kır! Sola İki!'),
  'lider/alti-sag': t('Saat altıda! Sağa kır!', 'İki, saat altı! Sağa, sağa!', 'Tam arkanda, saat altı! Sağa kır!'),
  'lider/alti-sol': t('Saat altıda! Sola kır!', 'İki, saat altı! Sola, sola!', 'Tam arkanda, saat altı! Sola kır!'),
  'lider/yardim': { ...t('İki, arkamda biri var! Al şunu üstümden!', 'Sıkıştım! İki, yetiş!', 'Arkamdan ayrılmıyor! İki, neredesin?'), ...y('Üstümdeler! Yardım, yardım!', 'Dayanamıyorum! İki, çabuk!', 'Arkamda! Hâlâ arkamda!') },
  'lider/kurtuldum': s('Bıraktı beni. İyiyim.', 'Kurtuldum İki. Devam.', 'Arkam temiz. Devam ediyoruz.', 'Gitti. Üstümde kimse yok.'),
  'lider/temizledim': t('Aldım onu arkandan! Toparlan.', 'Bıraktı seni. Düzelt, düzelt.', 'Arkan temiz İki. Nefes al.', 'Üstünden aldım! Topla kendini.'),
  'lider/donuyor': t('Sınıra dönüyor! Bırakma peşini.', 'Vazgeçiyor! Üstüne git İki.', 'Çekiliyor! Baskıyı kesme.', 'Pes ediyor! Sınıra kadar sür.'),
  'lider/geri': t('Geri geliyor! Karşıla.', 'Pes etmedi, dönüyor! Dikkat.', 'Yine geliyor! Hazır ol İki.', 'Döndü, içeri giriyor! Önünü kes.'),
  'lider/gecti-var': s('Biri hattı geçti. İçeride biri daha var.', 'Biri çıktı. Öteki hâlâ içeride.', 'Bir tane gitti. Devam İki.'),
  'lider/gecti-son': s('Hattı geçti. Saha temiz.', 'Son uçak da çıktı. Gözün açık olsun.', 'Hepsi dışarıda. Bekliyoruz.'),
  'lider/gazi-kis': s('Duydum. Yakıtına dikkat et.', 'Anlaşıldı. Gazı kıs, idareli git.', 'Tamam İki. Kalanı eve sakla.'),
  'lider/topla': t('İki, alçaksın! Çek, çek!', 'Topla, topla! Çok alçaksın!', 'Yere dikkat! Çek, İki!', 'Alçaldın İki! Topla, topla!'),
  'lider/eve': s('Güzel işti İki. Eve gidiyoruz.', 'İyi iş çıkardın. Dönüyoruz.', 'Bugün iyiydin İki. Aferin.', 'Eline sağlık İki. Yolumuz eve.'),
  'lider/ayriliyor': s('Poyraz Bir ayrılıyor. Saha sende İki.', 'Benden bu kadar. Dikkat et kendine İki.', 'Ayrılmam lazım. Devam et İki.'),
  // at the tanker he goes first
  'lider/dolum': s('Dolumum tamam, ayrılıyorum. Sıra sende, İki.', 'Depom dolu, çıkıyorum. Yer senin, İki.', 'Ben doldum, İki. Ayrılıyorum, sen yanaş.'),
  // the exercise: who does what in the round
  'lider/gorev': s('Ben üsttekini alıyorum. İki, alttaki senin.', 'İki, onu bana doğru getir.', 'Sen kovala, İki. Ben önünü keserim.', 'Birini ben alıyorum. Öbürü sende, İki.', 'Ayrı girelim, İki. Arkanı ben kollarım.', 'Önce birini sıkıştıralım. Başla, İki.'),
  // the lesson: he is the one behind
  'lider/ders-basla': s('Arkandayım İki. Kurtul bakalım.', 'Ders başladı. Kilitliyorum İki.', 'Hazır ol İki. Üstüne geliyorum.'),
  'lider/ders-hala': s('Hâlâ arkandayım. Daha sert çek.', 'Kurtulamadın. Yana yat, çek.', 'Bırakmadım seni. Gaz ver, dön.'),
  'lider/ders-guzel': s('Güzel. Kaybettim seni.', 'Tamam, kurtuldun. Bir daha.', 'İşte böyle. Yeniden geliyorum.', 'İyi kırdın. Devam.'),
  'lider/ders-bitti': s('Ders bitti İki. Aferin.', 'Tamam, bu kadar. Öğrendin.', 'Yeter İki. Hazırsın.'),

  // ---- the second man where the player leads: 'uc' quick, 'dort' sober ----
  ...cast('uc', MATE.uc), ...cast('dort', MATE.dort),

  // ---- the player's own pilot: young, careful; short of breath under load ----
  'iki/anlasildi': s('Alındı, Poyraz İki.', 'Poyraz İki, anlaşıldı.', 'Tamamdır.', 'Anlaşıldı, uyguluyorum.'),
  'iki/komutanim': s('Anlaşıldı komutanım.', 'Tamamdır komutanım.', 'Anladım komutanım.'),
  'iki/kalkiyorum': s('Serbest. Poyraz İki kalkıyor.', 'Anlaşıldı, kalkıyorum.', 'Poyraz İki kalkışta.'),
  'iki/yaninda': s('Yanındayım komutanım.', 'Buradayım komutanım.', 'Koldayım komutanım.'),
  ...Object.fromEntries(HOURS.map((h, i) => [`iki/temas-${i + 1}`, t(`Temas, temas! Saat ${h}!`, `Gördüm! Saat ${h}!`, `Saat ${h}! Gördüm onu!`)])),
  'iki/iki-bende': s('Tamamdır komutanım, iki bende.', 'İki numara bende.', 'Anlaşıldı, ötekini alıyorum.', 'İki numaraya giriyorum komutanım.'),
  'iki/kilit': { ...t('Kilitledim!', 'Kilidim üstünde!', 'Arkasındayım, tutuyorum!', 'Tam önümde!', 'Kilit bende! Bırakmıyorum!', 'Yakaladım, yakaladım!'), ...y('Tutuyorum! Tutuyorum!', 'Kilit bende! Kilit bende!', 'Önümde! Tutuyorum!') },
  'iki/kacti': { ...t('Kaçırdım! Dönüyorum.', 'Kilit gitti. Yeniden giriyorum.', 'Kurtuldu elimden!', 'Kaybettim! Tekrar deniyorum.', 'Kilit koptu!', 'Kaçtı! Peşindeyim.'), ...y('Kaçtı elimden! Kaçtı!', 'Kaybettim! Kaybettim!', 'Kilit gitti! Dönüyorum!') },
  'iki/kirdi-sag': { ...t('Sağa kırdı!', 'Sağa dönüyor, peşindeyim!', 'Sağa, sağa gidiyor!', 'Sağa kaçıyor, sağa!'), ...y('Sağa kırdı! Bırakmam!', 'Sağa gidiyor! Sağa!', 'Sağa dönüyor! Tutuyorum!') },
  'iki/kirdi-sol': { ...t('Sola kırdı!', 'Sola dönüyor, peşindeyim!', 'Sola, sola gidiyor!', 'Sola kaçıyor!'), ...y('Sola kırdı! Bırakmam!', 'Sola gidiyor! Sola!', 'Sola dönüyor! Tutuyorum!') },
  'iki/kirdi-asagi': { ...t('Aşağı daldı!', 'Dalıyor, iniyorum!', 'Alçağa kaçıyor!', 'Aşağı gidiyor, peşindeyim!'), ...y('Dalıyor! Peşindeyim!', 'Aşağı basıyor!', 'Alçağa kaçıyor! Peşindeyim!') },
  'iki/kirdi-yukari': { ...t('Yukarı çekti, yukarı!', 'Tırmanıyor, çıkıyorum!', 'Tepeye çıkıyor, tepeye!', 'Yukarı gidiyor, peşindeyim!'), ...y('Tırmanıyor! Peşindeyim!', 'Yukarı gidiyor! Yukarı!', 'Tepeye çıkıyor! Bırakmam!') },
  'iki/kiriyorum': { ...t('Kırıyorum, kırıyorum!', 'Kırdım, kırdım! Dönüyorum!', 'Nerede? Göremiyorum!', 'Gördüm, gördüm! Kırıyorum!'), ...y('Kırıyorum! Arkamda!', 'Dönüyorum! Bırakmıyor!', 'Bırakmıyor beni! Bırakmıyor!', 'Çekiyorum! Çekiyorum!') },
  'iki/geliyorum': { ...t('Geliyorum komutanım!', 'Dayanın komutanım, geliyorum!', 'Yoldayım! Dayanın!'), ...y('Geliyorum! Dayanın!', 'Size dönüyorum! Dayanın!', 'Geliyorum! Geliyorum!') },
  'iki/kurtuldum': { ...t('Kurtuldum. Sağ olun komutanım.', 'Temizim. Sağ olun komutanım.', 'Oh… Gitti. Sağ olun komutanım.'), ...y('Kurtuldum! Arkam temiz!', 'Bıraktı! Bıraktı beni!') },
  'iki/bingo': s('Bingo. Yakıtım azaldı.', 'Komutanım, bingo.', 'Poyraz İki, bingo yakıt.'),
  'iki/sag-olun': s('Sağ olun komutanım.', 'Sayenizde komutanım.', 'Teşekkür ederim komutanım.'),
  'iki/inis': s('İniş serbest, Poyraz İki.', 'Anlaşıldı kule, iniyorum.', 'Poyraz İki, iniyorum.'),
  'iki/yerde': s('Sağ olun kule.', 'Poyraz İki yerde.', 'Hoş bulduk kule.'),
  'iki/okudum': s('Kuyruğunu okudum.', 'Yanındayım. Kuyruğunu okudum.', 'Kim olduğunu gördüm. Yazısı okunuyor.'),
  'iki/gormediler': s('Görmediler. Yeniden sallıyorum.', 'Bizi görmedi. Biraz öne geçiyorum.', 'Cevap yok. Bir daha deniyorum.'),
  'iki/cevap': s('Cevap verdi. Kanat sallıyor.', 'Kanat salladılar. Bizi gördüler.', 'Tamam, anladılar.'),
  'iki/izliyor': s('Arkamdan geliyorlar.', 'Bizi izliyorlar.', 'Peşimdeler, getiriyorum.'),
  'iki/yanasti': s('Tankerin arkasındayım.', 'Yaklaşıyorum. Bağlanmaya hazırım.', 'Boruyu gördüm. Yanaşıyorum.'),
  'iki/yakit-tamam': s('Yakıt tamam. Ayrılıyorum.', 'Depo dolu. Sağ olun.', 'Doldum. Ayrılıyorum.'),
  'iki/iha-gordum': s('Gördüm. İnsansız uçak, çok yavaş.', 'Yanındayım. İçinde kimse yok.', 'Görüyorum. Kendi başına uçuyor.'),
  // only against the red ones of the exercise
  'iki/atisma': { ...t('Gel, gel! İşte aynen böyle!', 'Kaçma ulan, kaçma!', 'Boşuna uğraşma, bırakmam!', 'Bu sefer kaçamazsın!', 'Nereye? Daha yeni başladık!', 'Kıvır bakalım! Arkandayım!'), ...y('Kaçamazsın! Kaçamazsın!', 'Gel! Gel buraya!', 'Arkandayım! Bırakmam!') },
  'iki/iha-indi': s('Düştü. Boş araziye indi.', 'Yerde. Çevresinde kimse yok.', 'İndi. Etrafı boş.'),

  // ---- the control and reporting centre: a woman; clear, no feelings, never in a hurry ----
  'bhm/alarm': s('Poyraz, BHM. Alarm kalkış. Alarm kalkış.', 'Poyraz, BHM. Derhâl kalkış. Tanımsız temas.', 'Poyraz, BHM. Alarm. Kalkın, kalkın.'),
  'bhm/yanlis-alarm': s('Poyraz, BHM. Yanlış alarm. Meydana dönün.', 'Poyraz, BHM. Temas tanındı. Geri dönün.', 'Poyraz, BHM. Orada kimse yok. Meydana dönün.'),
  'bhm/temas-tek': s('Poyraz, BHM. Bir tanımsız uçak.', 'Poyraz, BHM. Tek temas, tanımsız.', 'Poyraz, BHM. Tanımsız uçak, tek.'),
  'bhm/temas-iki': s('Poyraz, BHM. İki tanımsız uçak.', 'Poyraz, BHM. İki temas, tanımsız.', 'Poyraz, BHM. Tanımsız uçaklar, iki.'),
  'bhm/temas-uc': s('Poyraz, BHM. Üç tanımsız uçak.', 'Poyraz, BHM. Üç temas, tanımsız.', 'Poyraz, BHM. Tanımsız uçaklar, üç.'),
  'bhm/temas-cok': s('Poyraz, BHM. Üçten çok tanımsız uçak.', 'Poyraz, BHM. Çok sayıda tanımsız temas.', 'Poyraz, BHM. Tanımsız uçaklar, üçten fazla.'),
  'bhm/temas-var': s('Poyraz, BHM. Tanımsız temas.', 'Poyraz, BHM. Tanımsız uçak teması.', 'Poyraz, BHM. Kimliği belirsiz temas.'),
  'bhm/hatta': s('Sınıra yaklaşıyorlar.', 'Sınıra geliyorlar.', 'Önlerini kesin.'),
  'bhm/hatta-tek': s('Sınıra yaklaşıyor.', 'Sınıra geliyor.', 'Önünü kesin.'),
  'bhm/temas-yolcu': s('Poyraz, BHM. Bir yolcu uçağının telsizi sustu.', 'Poyraz, BHM. Yolcu uçağı, telsizi bozuk.', 'Poyraz, BHM. Bir yolcu uçağı cevap vermiyor.'),
  'bhm/bakin-yolcu': s('Yanına gidin.', 'Bulun, yanında durun.', 'Yanına gidip işaret verin.'),
  'bhm/bakin': s('Kim olduğuna bakın.', 'Cevap vermiyor. Yanına gidin.', 'Tanıyın ve bildirin.'),
  'bhm/anlasildi': s('BHM, anlaşıldı.', 'Anlaşıldı Poyraz.', 'BHM, alındı.'),
  'bhm/hassas': s('Poyraz, BHM. Bir uçak hassas bölgeye yaklaşıyor. Önünü kesin.', 'Poyraz, BHM. Hassas bölgeye doğru geliyor. Önünü kesin.', 'Poyraz, BHM. Hassas bölgeye yaklaşıyor. Durdurun.'),
  'bhm/saha': s('Poyraz İki, BHM. Görev sahasının dışındasın. Geri dön.', 'Poyraz İki, BHM. Sahadan çıktın. Geri dön.', 'Poyraz İki, BHM. Sahadan uzaklaşıyorsun. Dön.'),
  'bhm/geri-don': s('Tanımsız uçakların sınır ihlal riski kalkmıştır. BHM talimatı: geri dönün.', 'Poyraz, BHM. Saha temiz. Sınır ihlal riski kalkmıştır. Geri dönün.', 'Poyraz, BHM. Tanımsız uçaklar ayrıldı. Göreviniz bitti, geri dönün.'),
  'bhm/geri-don-tek': s('Tanımsız uçağın sınır ihlal riski kalkmıştır. BHM talimatı: geri dönün.', 'Poyraz, BHM. Tanımsız uçak ayrıldı. Göreviniz bitti, geri dönün.', 'Poyraz, BHM. Tanımsız uçak sahadan çıktı. Geri dönün.'),
  'bhm/getirin': s('Anlaşıldı Poyraz. Piste kadar getirin.', 'BHM, alındı. Önüne geçin, piste getirin.', 'Anlaşıldı. Meydan bekliyor, getirin.'),
  'bhm/ayrilin': s('Gerisi bizde. Ayrılabilirsiniz.', 'Teşekkürler Poyraz. Ayrılabilirsiniz.', 'BHM, tamam. Serbestsiniz Poyraz.'),
  'bhm/kal': s('Poyraz İki, BHM. Uçağın yanında kal.', 'Poyraz İki, BHM. Ayrılma, ona eşlik et.', 'Poyraz İki, BHM. Talimat gelene kadar yanında kal.'),
  'bhm/yakin-300': s('Poyraz İki, BHM. Çok yakınsın. Üç yüz metreden uzak dur.', 'Poyraz İki, BHM. Mesafeni aç, en az üç yüz metre.', 'Poyraz İki, BHM. Fazla yaklaştın. Üç yüz metre bırak.'),
  'bhm/yakin': s('Poyraz İki, BHM. Fazla yaklaştın. Mesafe bırak.', 'Poyraz İki, BHM. Çok yakınsın. Açıl.', 'Poyraz İki, BHM. Mesafeni aç.'),
  'bhm/yavas': s('Poyraz İki, BHM. Hızlısın. Arkanda kalıyorlar.', 'Poyraz İki, BHM. Yavaşla. Yetişemiyorlar.', 'Poyraz İki, BHM. Ara açılıyor. Hız kes.'),
  'bhm/topla': s('Poyraz İki, BHM. Alçaksın. Yüksel.', 'Poyraz İki, BHM. İrtifan düşük. Tırman.', 'Poyraz İki, BHM. Yere yaklaştın. Yüksel.'),
  'bhm/eve': s('Poyraz İki, BHM. Görev tamam. Dönebilirsin.', 'Poyraz İki, BHM. İşimiz bitti. Üsse dön.', 'Poyraz İki, BHM. Teşekkürler. Eve dönebilirsin.'),
  'bhm/alcak': s('Poyraz İki, BHM. Hedef uçağı alçaktan geliyor.', 'Poyraz İki, BHM. Alçakta yeni hedef.', 'Poyraz İki, BHM. Hedef, yere yakın.'),
  'bhm/sehir': s('Şehre varmadan yakala.', 'Şehre gidiyor. Önle.', 'Önünü kes.'),
  'bhm/alcak-bitti': s('Poyraz İki, BHM. Bütün hedefler tamam.', 'Poyraz İki, BHM. Hedef kalmadı. Güzel iş.', 'Poyraz İki, BHM. Hepsi durduruldu.'),
  'bhm/iha': s('Poyraz İki, BHM. İnsansız uçak, kontrolsüz.', 'Poyraz İki, BHM. Kontrolden çıkan bir insansız uçak.', 'Poyraz İki, BHM. İnsansız uçak, bağlantısı kopuk.'),
  'bhm/iha-kal': s('Yanından ayrılma.', 'Düşene kadar izle.', 'Gözünü ayırma.'),
  'bhm/iha-uzak': s('Poyraz İki, BHM. Uzaklaştın. Yanına dön.', 'Poyraz İki, BHM. Çok açıldın. Geri dön.', 'Poyraz İki, BHM. Gözden kaybetme. Yaklaş.'),

  // ---- the base's tower: another day at work ----
  'kule/kalkis': s('Poyraz İki, kule. Kalkış serbest.', 'Poyraz İki, pist senin. Kalkış serbest.', 'Kalkış serbest Poyraz İki. Kolay gelsin.'),
  'kule/inis': s('Poyraz İki, kule. İniş serbest. Hoş geldiniz.', 'Poyraz İki, pist senin. İniş serbest.', 'İniş serbest Poyraz İki. Pist boş.'),
  'kule/yerde': s('Hoş geldin Poyraz İki.', 'Tekrar hoş geldin Poyraz İki.', 'Poyraz İki, indiğini gördüm. Hoş geldin.'),

  // ---- the exercise's referee: official, brief ----
  'hakem/tur': s('Tur başladı. Serbestsiniz.', 'Yeni tur. Başlayın.', 'Mavi, kırmızı: başlayın.', 'Hazır. Tur başladı.'),
  'hakem/dondu': s('Kırmızı yeniden turda.', 'Kırmızı geri döndü. Devam.', 'Kırmızı bölgesinden çıktı. Devam edin.'),
  'hakem/mavi': s('Kırmızı, vuruldun. Sayı mavinin.', 'Mavi, sayı senin.', 'Hakem. Kırmızı vuruldu. Sayı mavinin.', 'Geçerli. Maviye bir sayı.'),
  'hakem/kirmizi': s('Mavi vuruldu. Sayı kırmızıya.', 'Kırmızı, sayı senin.', 'Hakem. Mavi vuruldu. Sayı kırmızının.', 'Geçerli. Kırmızıya bir sayı.'),
  'hakem/bolgeye-mavi': s('Mavi, bölgene dön.', 'Mavi, başlangıç bölgesine.', 'Mavi, tur dışısın. Bölgene git.'),
  'hakem/bolgeye-kirmizi': s('Kırmızı, bölgene dön.', 'Kırmızı, başlangıç bölgesine.', 'Kırmızı, tur dışısın. Bölgene git.'),
  'hakem/mavi-kazandi': s('Tatbikat bitti. Kazanan mavi.', 'Tamam. Mavi kazandı. Eve dönün.', 'Hakem. Tatbikat mavinin. Tebrikler.'),
  'hakem/kirmizi-kazandi': s('Tatbikat bitti. Kazanan kırmızı.', 'Tamam. Kırmızı kazandı. Eve dönün.', 'Hakem. Tatbikat kırmızının. Tebrikler.'),
  'hakem/berabere': s('Tatbikat bitti. Kazanan yok, berabere.', 'Hakem. Sayılar eşit. Berabere.', 'Tamam. Berabere bitti. Eve dönün.'),
  'hakem/sure': s('Süre doldu. Herkes ayrılsın.', 'Süre bitti. Tatbikat sona erdi.', 'Hakem. Süre tamam, bırakın.'),
  'hakem/topla': s('Mavi, alçaksın. Topla.', 'Mavi, irtifa. Yukarı çık.', 'Mavi, yere yaklaştın. Çek.'),
  'hakem/saha': s('Mavi, sahadan çıktın. Dön.', 'Mavi, saha sınırı. Geri dön.', 'Mavi, dışarıdasın. İçeri gir.'),

  // ---- the exercise's other side: never short of a word, a tease, not a bad man ----
  'kirmizi/kovala': { ...t('Boşuna uğraşıyorsun, mavi!', 'Kaçma ulan, kaçma!', 'Nereye, mavi? Buradayım!', 'Arkana bak, mavi! Ben geldim!', 'Dön bakalım, dön! Bırakmam!'), ...y('Kaçma! Kaçma ulan!', 'Nereye? Nereye, mavi?', 'Dön, dön! Yine buradayım!') },
  'kirmizi/kacti': { ...t('Hay aksi! Kaçırdım!', 'Kaydı elimden, kaydı!', 'Az kalmıştı! Az kalmıştı!', 'Dur, nereye? Bitmedi daha!'), ...y('Kaydı! Kaydı elimden!', 'Hay aksi! Nereye gitti?') },
  'kirmizi/yakalandi': { ...t('Yok artık! Yok artık!', 'Arkamdaki kim ya?', 'Hop, hop! Ne zaman geldin sen?', 'Tamam, gördüm seni! Bırak!', 'Dur, dur! Daha konuşuyorduk!'), ...y('Bırak yakamı! Bırak!', 'Yok artık! Yine mi sen?', 'Hâlâ mı arkamdasın?') },
  'kirmizi/vuruldu': s('Haydaa. Vurulduk.', 'Tamam tamam, vurulduk.', 'Eh, bu seferlik senin.', 'Güzeldi, mavi. Bir daha gel.', 'İzin verdim de oldu, mavi.'),
  'kirmizi/vurdu': s('İşte aynen böyle!', 'Gördün mü, mavi? Böyle olur.', 'Bir sayı bana. Devam mı?', 'Ben sana kaçma dedim, mavi.', 'Yaz hakem, yaz. Sayı benim.'),
  'kirmizi/kazandi': s('Demiştim. Çaylar senden, mavi.', 'Bugünlük bu kadar, mavi. Eline sağlık.', 'Kazandık. Duyan duymayana söylesin.', 'Üzülme, mavi. Yarın yine gel.'),
  'kirmizi/berabere': s('Berabere ha? Rövanş isterim, mavi.', 'Yenişemedik, mavi. Yarın devam.', 'Berabere. Çayları bölüşürüz, mavi.'),
  'kirmizi/kaybetti': s('Tamam, mavi. Çaylar benden.', 'Kabul. Bugün iyiydin, mavi.', 'Yarın rövanş, mavi. Kaçmak yok.', 'Yenildik. Ama güzel kovaladık.'),

  // ---- the reconnaissance aircraft's pilot: has seen it all ----
  'f4/rotada': s('Poyraz, Keşif. Rotadayım. Fotoğraf çekiyorum, sallamayın.', 'Keşif rotada. Siz bakın, ben işime bakayım.', 'Poyraz, Keşif. Başlıyorum. Arkamı kollayın.'),
  'f4/misafir': s('Poyraz, Keşif. Arkamda misafir var. Acele ederseniz sevinirim.', 'Poyraz, Keşif. Biri fotoğrafa girmek istiyor.', 'Poyraz, Keşif. Kuyruğumda biri var. Hadi çocuklar.', 'Poyraz, Keşif. Arkam kalabalık. Bir bakıverin.'),
  'f4/gitti': s('Gitti. Çaylar benden.', 'Tamam, bıraktı. Sağ olun gençler.', 'Oh. Devam ediyorum.', 'Rahatladım. Elinize sağlık.'),
  'f4/bitti': s('Çekim tamam. Eve gidiyorum.', 'Keşif, işim bitti. Güzel çıktınız.', 'Film doldu. Dönüyorum.'),
};

export const EVENTS = {
  // on the way out
  alarm: { prio: 8, keep: 6, tell: 1, turns: ['bhm/alarm'] },
  'false-alarm': { prio: 8, keep: 6, tell: 1, turns: ['bhm/yanlis-alarm', 'iki/anlasildi?'] },
  takeoff: { prio: 6, keep: 4, turns: ['kule/kalkis', 'iki/kalkiyorum'] },
  'takeoff-lead': { prio: 6, keep: 4, turns: ['lider/kalk', 'iki/kalkiyorum'] },
  'wing-up': { prio: 5, keep: 14, turns: ['mate/havada'] },
  join: { prio: 4, keep: 4, turns: ['lider/kol', 'iki/yaninda'] },
  contact: { prio: 7, keep: 6, tell: 1, turns: ['bhm/temas-{n}+{brg}+{nm}+{kft}+bhm/hatta{er}', 'lider/anlasildi'] },
  'contact-look': { prio: 7, keep: 6, tell: 1, turns: ['bhm/temas-{whom}+{brg}+{nm}+{kft}+bhm/bakin{liner}', 'iki/anlasildi'] },
  visual: { prio: 6, turns: ['iki/temas-{clock}', 'lider/goruyorum?'] },
  sort: { prio: 6, keep: 4, turns: ['lider/bolus', 'iki/iki-bende'] },
  // in the fight (two warnings at once: the second one lives until the first has been said, 2.7 s at most)
  lock: { prio: 5, rest: 9, late: { kirmizi: 5 }, turns: { lider: ['lider/kilit'], iki: ['iki/kilit'] }, ref: { lider: ['lider/kilit'], iki: ['iki/atisma|iki/kilit', 'kirmizi/yakalandi?'], kirmizi: ['kirmizi/kovala'] } },
  'lock-lost': { prio: 5, rest: 9, undo: 'lock', turns: { iki: ['iki/kacti'] }, ref: { iki: ['iki/kacti'], kirmizi: ['kirmizi/kacti'] } },
  breaks: { prio: 4, keep: 1, rest: 12, turns: ['iki/kirdi-{dir}'] },
  'check-six': { prio: 9, keep: 3.5, rest: 6, turns: ['lider/{six}-{dir}', 'iki/kiriyorum?'] },
  help: { prio: 8, rest: 12, tell: 1, turns: ['lider/yardim', 'iki/geliyorum'] },
  saved: { prio: 7, keep: 3, tell: 1, ends: { lider: 'help' }, turns: { lider: ['lider/kurtuldum'], iki: ['lider/temizledim', 'iki/kurtuldum'] } },
  turning: { prio: 7, keep: 3, rest: 6, tell: 1, turns: ['lider/donuyor'] },
  back: { prio: 8, keep: 3, rest: 6, tell: 1, turns: ['lider/geri'] },
  crossed: { prio: 7, keep: 4, tell: 1, turns: { more: ['lider/gecti-var', 'iki/komutanim?'], last: ['lider/gecti-son'] } },
  low: { prio: 9, keep: 3.5, rest: 8, turns: ['lider/topla'] },
  bingo: { prio: 7, keep: 12, tell: 1, turns: ['iki/bingo', 'lider/gazi-kis'] },
  'key-near': { prio: 8, keep: 4, rest: 15, tell: 1, turns: ['bhm/hassas', 'iki/anlasildi?'] },
  edge: { prio: 7, keep: 4, rest: 12, tell: 1, turns: ['bhm/saha', 'iki/anlasildi?'] },
  'wing-out': { prio: 6, keep: 5, tell: 1, turns: ['lider/ayriliyor', 'iki/komutanim?'] },
  // the reconnaissance aircraft
  'f4-start': { prio: 5, keep: 25, turns: ['f4/rotada', 'lider/anlasildi?'] },
  'f4-held': { prio: 8, keep: 3, rest: 12, tell: 1, turns: ['f4/misafir', 'iki/geliyorum?'] },
  'f4-free': { prio: 5, keep: 3, rest: 12, ends: 'f4-held', turns: ['f4/gitti'] },
  'f4-done': { prio: 6, keep: 8, turns: ['f4/bitti'] },
  // the way home
  recall: { prio: 8, keep: 15, tell: 1, turns: ['bhm/geri-don{one}', 'lider/anlasildi'] },
  home: { prio: 4, keep: 12, turns: ['lider/eve', 'iki/sag-olun'] },
  cleared: { prio: 6, keep: 12, turns: ['kule/inis', 'iki/inis'] },
  landed: { prio: 5, keep: 8, turns: ['kule/yerde', 'iki/yerde?'] },
  // the exercise (the referee does not cut anybody short, and a cry for help goes before him)
  'fight-on': { prio: 7.5, keep: 5, tell: 1, turns: ['hakem/{round}', 'lider/gorev'] },      // (against two a new round begins for him alone: the other one fights on; the work is handed out once, while everybody is there)
  hit: { prio: 7.5, keep: 7, tell: 1, note: 1, turns: { mavi: ['hakem/mavi', 'kirmizi/vuruldu?'], kirmizi: ['hakem/kirmizi', 'kirmizi/vurdu?'] } },
  regen: { prio: 6, keep: 6, tell: 1, turns: { mavi: ['hakem/bolgeye-mavi'], kirmizi: ['hakem/bolgeye-kirmizi'] } },
  over: { prio: 9, keep: 9, tell: 1, note: 1, turns: { mavi: ['hakem/mavi-kazandi', 'kirmizi/kaybetti'], kirmizi: ['hakem/kirmizi-kazandi', 'kirmizi/kazandi'], esit: ['hakem/berabere', 'kirmizi/berabere'] } },
  'time-up': { prio: 9, keep: 9, tell: 1, turns: ['hakem/sure'] },
  // the lesson, the low targets, the drone
  lesson: { prio: 7, keep: 6, tell: 1, turns: ['lider/ders-basla', 'iki/komutanim?'] },
  'lesson-held': { prio: 7, keep: 2, rest: 8, tell: 1, turns: ['lider/ders-hala'] },
  'lesson-free': { prio: 7, keep: 3, tell: 1, ends: 'lesson-held', turns: ['lider/ders-guzel'] },
  'lesson-done': { prio: 8, keep: 9, tell: 1, turns: ['lider/ders-bitti', 'iki/sag-olun'] },
  target: { prio: 7, keep: 6, tell: 1, turns: ['bhm/alcak+{brg}+{nm}+bhm/sehir', 'iki/anlasildi'] },
  'targets-done': { prio: 8, keep: 9, tell: 1, turns: ['bhm/alcak-bitti', 'iki/anlasildi?'] },
  drone: { prio: 7, keep: 6, tell: 1, turns: ['bhm/iha+{brg}+{nm}+bhm/iha-kal', 'iki/anlasildi'] },
  'drone-seen': { prio: 6, keep: 5, tell: 1, turns: ['iki/iha-gordum', 'bhm/anlasildi'] },
  'drone-far': { prio: 7, keep: 3, rest: 12, tell: 1, turns: ['bhm/iha-uzak', 'iki/anlasildi?'] },
  'drone-down': { prio: 8, keep: 9, tell: 1, turns: ['iki/iha-indi', 'bhm/anlasildi'] },
  // the alert force
  identified: { prio: 6, keep: 5, tell: 1, turns: ['iki/okudum', '{craft}', 'bhm/anlasildi'] },      // ({craft}: its type and registration, only written: no take could know them)
  'no-answer': { prio: 6, keep: 3, rest: 8, tell: 1, turns: ['iki/gormediler'] },
  answer: { prio: 6, keep: 5, tell: 1, turns: ['iki/cevap', 'bhm/anlasildi?'] },
  'lead-in': { prio: 6, keep: 8, tell: 1, turns: ['iki/izliyor', 'bhm/getirin'] },
  released: { prio: 6, keep: 10, tell: 1, turns: ['bhm/ayrilin', 'iki/anlasildi'] },
  stay: { prio: 6, keep: 6, tell: 1, turns: ['bhm/kal', 'iki/anlasildi?'] },
  'too-close': { prio: 7, rest: 8, tell: 1, turns: ['mate/yakin{far}'] },
  behind: { prio: 5, rest: 9, tell: 1, turns: ['mate/yavas'] },
  'refuel-next': { prio: 6, keep: 6, tell: 1, turns: ['lider/dolum', 'iki/komutanim?'] },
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
  yon: { list: BEARINGS, say: (n) => `İstikamet ${[...pad(n)].map((c) => ONES[c]).join(' ')},`, show: (n) => $t`İstikamet ${pad(n)},` },
  mil: { list: MILES, say: (n) => `${words(n)} mil,`, show: (n) => $t`${n} mil (${Math.round(n * 1.852)} km),` },
  irtifa: { list: HEIGHTS, say: (n) => `irtifa ${n === 1 ? '' : `${words(n)} `}bin.`, show: (n) => $t`irtifa ${n}.000 ft.` },
};
/** The take of a number: { file, text }; null when there is no number. */
function number(kind, v) {
  const L = NUMBERS[kind].list;
  if (!Number.isFinite(v) || v < 0.7 * L[0] || v > 1.15 * L[L.length - 1]) return null;      // (what there is no take for is not said)
  const n = nearest(L, v), key = kind === 'yon' ? pad(n) : n;
  return { file: `missions/radio/bhm/${kind}-${key}`, text: NUMBERS[kind].show(n) };
}
const wrap = (deg) => { const b = Math.round((((deg % 360) + 360) % 360) / 10) * 10; return b || 360; };

/** 'lider/kol', 'sakin', 2 → its file. */
export const fileOf = (group, how, i) => `missions/radio/${group}_${HOW[how]}${i + 1}`;

/**
 * Who is in the air with the player, and who listens: { lead: a flight leader, mate: 'uc' | 'dort' | null who follows him, ref: a referee }.
 * Nobody speaks who is not there: his words are another's of the same meaning (stand), or the turn is left out.
 */
export function castOf(mission) {
  const C = (mission && mission.combat) || {}, A = (mission && mission.air) || {}, units = C.units || [];
  return { lead: !!C.steps || A.refuel === 'lider' || units.some((u) => u.lead || u.wing || (u.side === 'tr' && !u.ward)), ref: !!C.shots, many: units.filter((u) => u.side === 'red').length > 1,
    liner: A.cast ? A.cast.some((c) => c.crew === 'airliner') : null,      // (null: it is not known before)
    mate: (A.cast || []).some((c) => c.wing) ? (mission.night || A.refuel ? 'dort' : 'uc') : null };
}
const FULL = { lead: true, mate: 'uc', ref: false };
const STAND = { 'lider/anlasildi': 'iki/anlasildi', 'iki/komutanim': 'iki/anlasildi' };
const teases = (g, tired) => !!tired && TEASE.has(g) && g.startsWith(`${tired}/`);
function stand(g, by) {
  if (g.startsWith('kirmizi/') && !by.ref) return null;
  const i = g.indexOf('/'), who = g.slice(0, i), what = g.slice(i + 1), or = (...l) => { for (const w of l) if (w && GROUPS[`${w}/${what}`]) return `${w}/${what}`; return null; };
  if (by.ref && (who === 'lider' || who === 'bhm') && GROUPS[`hakem/${what}`]) return `hakem/${what}`;
  if (who === 'mate') return or(by.lead && 'lider', by.mate, 'bhm');
  if (by.lead) return GROUPS[g] ? g : null;
  if (STAND[g]) return STAND[g];
  if (who === 'lider') return or(by.mate, 'bhm');
  return g === 'iki/yaninda' || g === 'iki/sag-olun' || !GROUPS[g] ? null : g;
}

/**
 * An event's turns with its values in them → [[part, …], …]; a part: a group's name, { file, text } for a number, or { who, text } for what is only written. d: the event's values
 * (systems/combat/radio.js): who, dir, clock, n, brg (deg), km, ft, craft (what an aircraft is, in words; written, not spoken). What is missing is left out; a turn without its key word is left out
 * whole, and without its first turn there is no exchange. 'a|b': one of the two, the first more often. tired: who must not tease now.
 */
export function turnsOf(name, d = {}, random = Math.random, by = FULL, tired = null) {
  const E = EVENTS[name]; if (!E) return null;
  let turns = (by.ref && E.ref) || E.turns;
  if (!Array.isArray(turns)) turns = name === 'crossed' ? (d.n > 0 ? turns.more : turns.last) : name === 'over' && Number.isFinite(d.blue) && d.blue === d.red ? turns.esit : turns[d.who];
  if (!turns) return null;
  const out = [], six = d.clock === 6 && random() < 0.6 ? 'alti' : 'kir', liner = d.liner ?? by.liner;
  for (let turn of turns) {
    if (turn.endsWith('?')) { if (random() > 0.6) continue; turn = turn.slice(0, -1); }
    if (turn === 'lider/gorev' && d.n > 1) continue;
    const parts = [];
    if (turn.includes('|')) { const [a, b] = turn.split('|'); turn = teases(a, tired) || random() > 0.65 ? b : a; }
    if (teases(turn, tired)) { if (out.length) continue; return null; }
    for (const p of turn.split('+')) {
      if (p === '{craft}') { if (d.craft) parts.push({ who: 'iki', text: d.craft }); continue; }
      if (p === '{brg}') { const n = Number.isFinite(d.brg) ? number('yon', wrap(d.brg)) : null; if (n) parts.push(n); continue; }
      if (p === '{nm}') { const n = d.km > 0 ? number('mil', d.km / 1.852) : null; if (n) parts.push(n); continue; }
      if (p === '{kft}') { const n = d.ft > 0 ? number('irtifa', d.ft / 1000) : null; if (n) parts.push(n); continue; }
      const g = stand(p.replace('{dir}', d.dir).replace('{clock}', d.clock).replace('{n}', d.n > 3 ? 'cok' : d.n === 3 ? 'uc' : d.n === 2 ? 'iki' : d.n === 1 ? 'tek' : 'var').replace('{er}', d.n > 1 ? '' : '-tek').replace('{one}', d.n === 1 ? '-tek' : '').replace('{six}', six).replace('{whom}', liner ? 'yolcu' : 'tek').replace('{liner}', liner ? '-yolcu' : '').replace('{round}', by.many && d.n > 1 ? 'dondu' : 'tur').replace('{far}', d.n >= 200 ? '-300' : ''), by);
      if (g) parts.push(g); else { parts.length = 0; break; }
    }
    for (let i = 1; i < parts.length; i++) if (typeof parts[i] === 'string' && parts[i - 1].file) parts[i - 1] = { ...parts[i - 1], text: parts[i - 1].text.replace(/,$/, '.') };      // (the last number: a full stop)
    if (parts.length) out.push(parts); else if (!out.length) return null;
  }
  return out.length ? out : null;
}

/** Where a take stands in a joined sentence: only its first one has the key's click before it, only its last one the end of the carrier. */
const EDGE = new Map();
for (const E of Object.values(EVENTS)) for (const l of Array.isArray(E.turns) ? [E.turns] : Object.values(E.turns)) for (const t of l) { const p = t.split('+'); if (p.length < 2) continue; for (const x of [p[0], p[p.length - 1]]) for (const n of x.includes('{n}') ? ['tek', 'iki', 'uc', 'cok', 'var'] : x.includes('{er}') ? ['', '-tek'] : x.includes('{whom}') ? ['tek', 'yolcu'] : x.includes('{liner}') ? ['', '-yolcu'] : ['']) EDGE.set(x.replace(/\{n\}|\{er\}|\{whom\}|\{liner\}/, n), x === p[0] ? 'first' : 'last'); }
/** Every take there is, for the generator and the tests → [{ file, group, who, how, text, edge: '' | 'first' | 'mid' | 'last' }] */
export function takes() {
  const all = [];
  for (const [g, by] of Object.entries(GROUPS)) for (const how in by) by[how].forEach((text, i) => all.push({ file: fileOf(g, how, i), group: g, who: g.split('/')[0], how, text, edge: EDGE.get(g) || '' }));
  for (const [kind, N] of Object.entries(NUMBERS)) for (const n of N.list) all.push({ file: number(kind, n).file, who: 'bhm', how: 'sakin', text: N.say(n), part: kind, edge: 'mid' });
  return all;
}

const FLIGHT = ['takeoff', 'join', 'contact', 'visual', 'sort', 'lock', 'lock-lost', 'breaks', 'check-six', 'help', 'saved', 'turning', 'back', 'crossed', 'bingo', 'low', 'key-near', 'edge', 'wing-out', 'recall', 'home', 'cleared', 'landed'];
const WARD = ['f4-start', 'f4-held', 'f4-free', 'f4-done'];
const MATCH = ['fight-on', 'hit', 'regen', 'over', 'time-up', 'lock', 'lock-lost', 'breaks', 'low', 'edge'];
const LESSON = ['lesson', 'lesson-held', 'lesson-free', 'lesson-done'];
const TARGETS = ['target', 'targets-done', 'lock', 'lock-lost', 'low', 'edge'];
const DRONE = ['drone', 'drone-seen', 'drone-far', 'drone-down'];
const ALERT = ['alarm', 'false-alarm', 'takeoff', 'wing-up', 'join', 'contact-look', 'identified', 'no-answer', 'answer', 'lead-in', 'released', 'stay', 'too-close', 'behind', 'refuel-in', 'refuel-done', 'recall', 'home', 'cleared', 'landed'];
/** What may be said in a mission (its first words are fetched behind the loading screen). mission.radio: a list of its own, or false. */
export function eventsOf(mission) {
  if (!mission || mission.tribute || mission.radio === false) return [];
  if (Array.isArray(mission.radio)) return mission.radio.filter((e) => EVENTS[e]);
  const has = (id) => (mission.systems || []).includes(id), C = mission.combat || {}, units = C.units || [];
  if (C.press) return units.some((u) => u.ward) ? [...FLIGHT, ...WARD] : FLIGHT;
  if (C.shots || C.first) return units.some((u) => u.wing) ? [...MATCH, 'check-six', 'help', 'saved'] : MATCH;
  if (C.steps) return LESSON;
  if (units.some((u) => u.low)) return TARGETS;
  if (units.some((u) => u.drift)) return DRONE;
  return has('air') && !has('combat') && !has('show') ? (mission.air && mission.air.refuel === 'lider' ? [...ALERT, 'refuel-next'] : ALERT) : [];
}
/** Every group these events may need, for whoever fetches or weighs them. */
export function groupsOf(events, by = FULL) {
  const all = new Set();
  for (const e of events) { const E = EVENTS[e]; if (!E) continue;
    const T = (by.ref && E.ref) || E.turns;
    for (const l of Array.isArray(T) ? [T] : Object.values(T)) for (const t of l) for (const p of t.replace('?', '').split(/[+|]/)) {
      if (/^\{/.test(p)) continue;
      const many = p.includes('{six}') ? ['kir-sag', 'kir-sol', 'alti-sag', 'alti-sol'].map((x) => p.replace('{six}-{dir}', x)) : p.includes('{er}') ? ['', '-tek'].map((x) => p.replace('{er}', x)) : p.includes('{one}') ? ['', '-tek'].map((x) => p.replace('{one}', x)) : p.includes('{whom}') ? (by.liner == null ? ['tek', 'yolcu'] : [by.liner ? 'yolcu' : 'tek']).map((x) => p.replace('{whom}', x)) : p.includes('{liner}') ? (by.liner == null ? ['', '-yolcu'] : [by.liner ? '-yolcu' : '']).map((x) => p.replace('{liner}', x)) : p.includes('{round}') ? ['tur', ...(by.many ? ['dondu'] : [])].map((x) => p.replace('{round}', x)) : p.includes('{far}') ? ['', '-300'].map((x) => p.replace('{far}', x)) : p.includes('{dir}') ? ['sag', 'sol', 'asagi', 'yukari'].map((x) => p.replace('{dir}', x)) : p.includes('{clock}') ? HOURS.map((h, i) => p.replace('{clock}', i + 1)) : p.includes('{n}') ? ['tek', 'iki', 'uc', 'cok', 'var'].map((x) => p.replace('{n}', x)) : [p];
      for (const g of many) { const h = stand(g, by); if (h) all.add(h); }
    } }
  return all;
}
