// Player-facing reference data (Turkish): aircraft facts for the menu cards, loading tips, airport and
// landmark labels. Published figures (manufacturer / USAF / US Army fact sheets), rounded.
import { IS_MAC, THROTTLE_KEYS } from '../core/platform.js';
import { CAMERA_KEY_MOD } from './camera-modes.js';   // direct camera keys (loading tip)
import { $t } from '../i18n/index.js';

export const AIRCRAFT_INFO = {
  f35: {
    short: 'F-35A',
    blurb: $t('Ayaz 035, İrtifa için tasarlanan gri gösteri boyasıyla uçuyor. Panoramik ekranda araziyi ve uçuş bilgilerini yan yana izle.'),
    specs: [
      [$t('Kokpit'), $t('Panoramik ekran')],
      [$t('Motor'), $t('Tek jet')],
      [$t('Görünüm'), 'Ayaz 035'],
    ],
    extra: [[$t('Göstergeler'), $t('Türkçe')], [$t('Kalkış'), $t('Pist')], [$t('Mürettebat'), $t('1 pilot')]],
    tags: [$t('Geniş ekran'), 'Ayaz 035'],
  },
  kaan: {
    short: 'KAAN',
    blurb: $t('Türkiye’nin çift motorlu jeti. İlk uçuşun gri boyası, ay yıldızlı çift kuyruğu ve Türkçe göstergelerle İrtifa’da.'),
    specs: [
      [$t('Kokpit'), $t('Tek kişilik · geniş ekran')],
      [$t('Göstergeler'), $t('Uçuş, harita ve motor')],
      [$t('Görünüm'), $t('İlk uçuş renkleri')],
    ],
    extra: [[$t('Kumanda'), $t('Yan lövye')], [$t('Motor'), $t('2 jet')], [$t('Mürettebat'), $t('1 pilot')]],
    tags: [$t('Türkçe kokpit'), $t('Çift motor')],
  },
  f16: {
    short: 'F-16C',
    blurb: $t('Çevik, tek motorlu çok rollü savaş uçağı. Fly-by-wire kontrol, 9 G manevra kabiliyeti.'),
    specs: [
      [$t('Azami hız'), $t('2.120 km/sa · Mach 2,05')],
      [$t('Menzil'), $t('4.220 km · feribot')],
      [$t('Motor'), $t('1 × GE F110‑GE‑129 · 131 kN (art yakıcılı)')],
    ],
    extra: [[$t('Uzunluk'), $t('15,1 m')], [$t('Kanat açıklığı'), $t('9,96 m')], [$t('Mürettebat'), $t('1 pilot')]],
    tags: [$t('Art yakıcı'), '9 G'],
  },
  f22: {
    short: 'F-22A',
    blurb: $t('Radara az görünen hava üstünlük uçağı. İtki yönlendirmeli nozullar ve art yakıcısız süper seyir.'),
    specs: [
      [$t('Azami hız'), $t('2.410 km/sa · Mach 2,25')],
      [$t('Menzil'), $t('2.960 km · feribot')],
      [$t('Motor'), '2 × P&W F119‑PW‑100 · 2 × 156 kN'],
    ],
    extra: [[$t('Uzunluk'), $t('18,9 m')], [$t('Kanat açıklığı'), $t('13,6 m')], [$t('Mürettebat'), $t('1 pilot')]],
    tags: [$t('İtki yönlendirme'), $t('Süper seyir')],
  },
  nf5: {
    short: 'NF-5A',
    blurb: $t('Türk Yıldızları\'nın çift motorlu akrobasi jeti. Mekanik kumandalar, kırmızı-beyaz boya ve gösteri dumanı.'),
    specs: [
      [$t('Azami hız'), $t('1.489 km/sa · Mach 1,40')],
      [$t('Tavan'), $t('15.240 m · 50.000 ft')],
      [$t('Motor'), $t('2 × J85‑CAN‑15 · 2 × 19,1 kN')],
    ],
    extra: [[$t('Uzunluk'), $t('14,3 m')], [$t('Kanat açıklığı'), $t('7,87 m')], [$t('Mürettebat'), $t('1 pilot')]],
    tags: [$t('Gösteri dumanı'), $t('+7,33 G')],
  },
  f4: {
    short: 'F-4E 2020',
    blurb: $t('Panterler’in iki kişilik Phantom’u. Ağır gövde, güçlü çift motor, dönüşte kendiliğinden açılan slatlar.'),
    specs: [
      [$t('Azami hız'), $t('2.370 km/sa')],
      [$t('Menzil'), $t('3.185 km · feribot')],
      [$t('Motor'), $t('2 × GE J79‑GE‑17 · 2 × 79,6 kN (art yakıcılı)')],
    ],
    extra: [[$t('Uzunluk'), $t('19,2 m')], [$t('Kanat açıklığı'), $t('11,7 m')], [$t('Mürettebat'), $t('2 kişi')]],
    tags: [$t('Art yakıcı'), $t('2 kişilik')],
  },
  a350: {
    short: 'A350-900',
    blurb: $t('Uzun menzilli, geniş gövdeli yolcu uçağı. Türk Hava Yolları boyaması ve altı büyük kokpit ekranı.'),
    specs: [
      [$t('Seyir hızı'), $t('Mach 0,85')],
      [$t('Kanat açıklığı'), $t('64,75 m')],
      [$t('Motor'), $t('2 × Trent XWB-84 · 2 × 374,5 kN')],
    ],
    extra: [[$t('Uzunluk'), $t('66,8 m')], [$t('Yükseklik'), $t('17,26 m')], [$t('Azami kalkış ağırlığı'), '283 t']],
    tags: [$t('Otopilot'), 'CONF 1–FULL'],
  },
  a320neo: {
    short: 'A320neo',
    blurb: $t('Yeni nesil motorlu dar gövde yolcu uçağı. Fly-by-wire yan çubuk, sharklet kanat uçları.'),
    specs: [
      [$t('Seyir hızı'), $t('830 km/sa · Mach 0,78')],
      [$t('Menzil'), $t('6.300 km')],
      [$t('Motor'), '2 × CFM LEAP‑1A · 2 × 121 kN'],
    ],
    extra: [[$t('Uzunluk'), $t('37,6 m')], [$t('Kanat açıklığı'), $t('35,8 m')], [$t('Yolcu'), '165–194']],
    tags: [$t('Otopilot'), 'CONF 1–FULL'],
  },
  b737: {
    short: '737-800',
    blurb: $t('Dünyanın en yaygın yolcu jeti ailesinden. Klasik boyunduruk, kanat ucu winglet’leri.'),
    specs: [
      [$t('Seyir hızı'), $t('842 km/sa · Mach 0,785')],
      [$t('Menzil'), $t('5.440 km')],
      [$t('Motor'), '2 × CFM56‑7B27 · 2 × 121 kN'],
    ],
    extra: [[$t('Uzunluk'), $t('39,5 m')], [$t('Kanat açıklığı'), $t('35,8 m')], [$t('Yolcu'), '162–189']],
    tags: [$t('Otopilot'), 'Flap 1–40'],
  },
  uh60: {
    short: 'UH-60M',
    blurb: $t('Dört palli, çift motorlu genel maksatlı helikopter. Havada asılı kalabilir, her yere iner.'),
    specs: [
      [$t('Azami hız'), $t('294 km/sa · 159 kt')],
      [$t('Menzil'), $t('590 km · iç yakıtla')],
      [$t('Motor'), $t('2 × GE T700‑GE‑701D · 2 × 1.490 kW')],
    ],
    extra: [[$t('Uzunluk'), $t('19,8 m')], [$t('Rotor çapı'), $t('16,4 m')], [$t('Kabin'), $t('11 asker')]],
    tags: [$t('Havada asılı'), $t('Dikey iniş')],
  },
};

export const CATEGORY_LABEL = { fighter: $t('Savaş uçağı'), airliner: $t('Yolcu uçağı'), helicopter: $t('Helikopter') };

export const BAY_AIRPORTS = {
  KSFO: { code: 'SFO', name: $t('San Francisco Uluslararası'), short: 'SFO' },
  KNGZ: { code: 'NGZ', name: $t('Alameda Hava Üssü'), short: 'Alameda' },
  KOAK: { code: 'OAK', name: $t('Oakland Uluslararası'), short: 'Oakland' },
};
export const AIRPORTS = { ...BAY_AIRPORTS };
export const AIRPORT_ORDER = ['KSFO', 'KNGZ', 'KOAK'];

// landmark ids from data/sf/landmarks.json → Turkish display names
export const LANDMARK_NAMES = {
  golden_gate_bridge: $t('Golden Gate Köprüsü'),
  bay_bridge_west: 'Bay Bridge',
  bay_bridge_east: $t('Bay Bridge (doğu)'),
  transamerica_pyramid: $t('Transamerica Piramidi'),
  salesforce_tower: $t('Salesforce Kulesi'),
  coit_tower: $t('Coit Kulesi'),
  ferry_building: 'Ferry Building',
  alcatraz: $t('Alcatraz Adası'),
  sutro_tower: $t('Sutro Kulesi'),
  palace_of_fine_arts: $t('Güzel Sanatlar Sarayı'),
  city_hall: $t('Belediye Binası'),
  oracle_park: 'Oracle Park',
  treasure_island: 'Treasure Island',
  yerba_buena_island: $t('Yerba Buena Adası'),
  angel_island: $t('Angel Adası'),
  twin_peaks: 'Twin Peaks',
  mount_davidson: $t('Davidson Tepesi'),
  san_bruno_mountain: $t('San Bruno Dağı'),
  chase_center: 'Chase Center',
  painted_ladies: 'Painted Ladies',
  fort_point: 'Fort Point',
  pier_39: 'Pier 39',
  lombard_street: $t('Lombard Caddesi'),
  port_of_oakland_cranes: $t('Oakland Limanı'),
  sfo_tower: $t('SFO kulesi'),
};

// Rotating loading-screen tips (controls + a little local colour).
export const TIPS = [
  $t('Kalkış: gazı tam aç (Shift veya X), kalkış hızına ulaşınca burnu yavaşça kaldır.'),
  $t('C tuşu kamera açıları arasında geçiş yapar: Takip, Kanat, Serbest, Geçiş, Kule, Kuşbakışı ve Kokpit.'),
  $t`Kameralara doğrudan geçmek için ${CAMERA_KEY_MOD} + 1 … 7 kullan; ${CAMERA_KEY_MOD} + 7 kuşbakışı görünümdür, tekrar basınca kuzey ya da uçuş yönü yukarı gelir.`,
  $t('Kuşbakışı görünümde tekerlekle yüksekliği değiştir, sürükleyerek görüntüyü kaydır; sağ üstteki kamera düğmeleriyle de geçebilirsin.'),
  $t('T tuşu doğrudan kokpit ile dış görünüm arasında geçiş yapar.'),
  $t('Kokpitte fareyle sürükleyerek etrafına bak, tekerlekle yakınlaştır. Çift tıklama bakışı ortalar.'),
  $t('F-16 ve F-22’de gaz kolu MIL kademesinde durur; gaz tuşunu bırakıp yeniden basınca art yakıcı devreye girer.'),
  $t('Yolcu uçaklarında O tuşu otopilotu ve otomatik gazı açar; iniş takımı inikken ILS yaklaşmasını uçar.'),
  $t('Black Hawk’ta O tuşu “Askıda tut”u açar: helikopter olduğu yerde asılı kalır.'),
  $t('Y tuşuyla arkaya bakabilir, virgül ve nokta ile kameralar arasında geri / ileri geçebilirsin.'),
  $t('H tuşu göstergeleri Tam → Sade → Kapalı arasında değiştirir.'),
  $t('İnişe geçmeden önce G ile iniş takımlarını indir ve flapleri (F) kademe kademe aç.'),
  $t`Black Hawk’ta ${THROTTLE_KEYS} kolektifi kontrol eder: havada asılı kalmak için küçük dokunuşlarla ayarla.`,
  $t('Yolcu uçaklarında yaklaşma hızı ağırlığa göre değişir; hız bandındaki VREF işaretini takip et.'),
  $t('“PULL UP” uyarısını duyduğunda gazı aç ve burnu hemen kaldır.'),
  $t('Golden Gate Köprüsü’nün kuleleri deniz seviyesinden 227 metre yükselir.'),
  $t('SFO’nun 28L ve 28R pistleri körfeze doğru uzanır; sık sık paralel iniş yapılır.'),
  $t('Alcatraz Adası, Golden Gate ile Bay Bridge’in tam arasında yer alır.'),
  $t('Sutro Kulesi, şehrin en yüksek tepelerinden birinin üstünde durur; alçak uçarken dikkat.'),
  $t('San Francisco’nun ünlü sisi (Karl) yazın öğleden sonra Golden Gate’ten içeri süzülür.'),
  $t('Serbest kamerada fareyle sürükleyerek uçağın etrafında dön, tekerlekle uzaklaş.'),
  $t('P veya Esc oyunu duraklatır, F1 tüm kontrolleri gösterir.'),
  $t('Her uçak türünün ilk uçuşunda adım adım eğitim seni yönlendirir. F1 ekranından istediğin zaman yeniden başlatabilirsin.'),
  $t('Havada yavaşlamak için tekerlek freni (B) değil, hava freni (K) kullanılır; gazı da azaltmayı unutma.'),
  $t('Yumuşak iniş için pist başında gazı kes ve burnu hafifçe kaldırarak alçalma hızını azalt.'),
];

// Loading-screen tips on phones / tablets (touch controls, src/ui/touch.js).
export const TOUCH_TIPS = [
  $t('Kalkış: sağ başparmakla gaz sürgüsünü %90’a it, kalkış hızında sol çubukla burnu yavaşça kaldır.'),
  $t('Sol çubuk parmağını koyduğun yerde belirir; bırakınca ortalanır. Küçük hareketler yeter.'),
  $t('F-16 ve F-22’de gaz sürgüsü MIL çizgisinde durur; biraz daha yukarı itince art yakıcı yanar.'),
  $t('Yolcu uçaklarında yerdeyken gaz sürgüsünü IDLE çizgisinin altına çekmek ters itkiyi açar.'),
  $t('Black Hawk’ta sağdaki sürgü kolektiftir: yukarı it, helikopter yükselir. ASKIDA TUT onu olduğu yerde tutar.'),
  $t('AP düğmesi otopilotu açar; iniş takımı inikken yolcu uçakları ILS yaklaşmasını kendisi uçar.'),
  $t('KAMERA düğmesi kamera açılarını değiştirir; ekranın ortasında parmağını sürükleyerek etrafa bak.'),
  $t('İki parmakla ekranın ortasında kıstırarak yakınlaştırabilirsin.'),
  $t('Ayarlar’dan «Eğimle kumanda»yı açarsan telefonu direksiyon gibi çevirerek uçarsın.'),
  $t('HARİTA düğmesiyle rota çiz: uçak otopilotla rotayı uçar.'),
  $t('İnişe geçmeden önce TAKIM düğmesiyle iniş takımlarını indir ve FLAP ▼ ile flapleri kademe kademe aç.'),
  $t('❚❚ duraklatır: oradan Ayarlar, tüm kontroller, yeniden başlama ve ana menü.'),
  $t('Golden Gate Köprüsü’nün kuleleri deniz seviyesinden 227 metre yükselir.'),
  $t('SFO’nun 28L ve 28R pistleri körfeze doğru uzanır; sık sık paralel iniş yapılır.'),
  $t('Alcatraz Adası, Golden Gate ile Bay Bridge’in tam arasında yer alır.'),
  $t('San Francisco’nun ünlü sisi (Karl) yazın öğleden sonra Golden Gate’ten içeri süzülür.'),
];

// Controls summary for the menu (keys as shown on a Turkish-Q / US keyboard; the in-game help lists the live bindings)
export const MENU_CONTROLS = {
  common: [
    ['W / S', $t('Burun')],
    ['A / D', $t('Yatış')],
    ['Q / E', $t('Dümen')],
    [THROTTLE_KEYS, $t('Gaz')],
    ['C', $t('Kamera')],
    ['T', $t('Kokpit')],
    ['P', $t('Duraklat')],
    ['F1', $t('Tüm kontroller')],
  ],
  fighter: [['G', $t('İniş takımı')], [IS_MAC ? '2× Shift' : '2× X', $t('Art yakıcı')]],
  airliner: [['G', $t('İniş takımı')], ['F / V', $t('Flap')]],
  helicopter: [[THROTTLE_KEYS, $t('Kolektif')], ['Q / E', $t('Pedal')], ['W A S D', 'Cyclic']],
};
