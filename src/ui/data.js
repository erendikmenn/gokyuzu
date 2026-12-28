// Player-facing reference data (Turkish): aircraft facts for the menu cards, loading tips, airport and
// landmark labels. Published figures (manufacturer / USAF / US Army fact sheets), rounded.
import { IS_MAC, THROTTLE_KEYS } from '../core/platform.js';
import { CAMERA_KEY_MOD } from './camera-modes.js';   // direct camera keys (loading tip)

export const AIRCRAFT_INFO = {
  f35: {
    short: 'F-35A',
    blurb: 'Ayaz 035, İrtifa için tasarlanan gri gösteri boyasıyla uçuyor. Panoramik ekranda araziyi ve uçuş bilgilerini yan yana izle.',
    specs: [
      ['Kokpit', 'Panoramik ekran'],
      ['Motor', 'Tek jet'],
      ['Görünüm', 'Ayaz 035'],
    ],
    extra: [['Göstergeler', 'Türkçe'], ['Kalkış', 'Pist'], ['Mürettebat', '1 pilot']],
    tags: ['Geniş ekran', 'Ayaz 035'],
  },
  kaan: {
    short: 'KAAN',
    blurb: 'Türkiye’nin çift motorlu jeti. İlk uçuşun gri boyası, ay yıldızlı çift kuyruğu ve Türkçe göstergelerle İrtifa’da.',
    specs: [
      ['Kokpit', 'Tek kişilik · geniş ekran'],
      ['Göstergeler', 'Uçuş, harita ve motor'],
      ['Görünüm', 'İlk uçuş renkleri'],
    ],
    extra: [['Kumanda', 'Yan lövye'], ['Motor', '2 jet'], ['Mürettebat', '1 pilot']],
    tags: ['Türkçe kokpit', 'Çift motor'],
  },
  f16: {
    short: 'F-16C',
    blurb: 'Çevik, tek motorlu çok rollü savaş uçağı. Fly-by-wire kontrol, 9 G manevra kabiliyeti.',
    specs: [
      ['Azami hız', '2.120 km/sa · Mach 2,05'],
      ['Menzil', '4.220 km · feribot'],
      ['Motor', '1 × GE F110‑GE‑129 · 131 kN (art yakıcılı)'],
    ],
    extra: [['Uzunluk', '15,1 m'], ['Kanat açıklığı', '9,96 m'], ['Mürettebat', '1 pilot']],
    tags: ['Art yakıcı', '9 G'],
  },
  f22: {
    short: 'F-22A',
    blurb: 'Radara az görünen hava üstünlük uçağı. İtki yönlendirmeli nozullar ve art yakıcısız süper seyir.',
    specs: [
      ['Azami hız', '2.410 km/sa · Mach 2,25'],
      ['Menzil', '2.960 km · feribot'],
      ['Motor', '2 × P&W F119‑PW‑100 · 2 × 156 kN'],
    ],
    extra: [['Uzunluk', '18,9 m'], ['Kanat açıklığı', '13,6 m'], ['Mürettebat', '1 pilot']],
    tags: ['İtki yönlendirme', 'Süper seyir'],
  },
  nf5: {
    short: 'NF-5A',
    blurb: 'Türk Yıldızları\'nın çift motorlu akrobasi jeti. Mekanik kumandalar, kırmızı-beyaz boya ve gösteri dumanı.',
    specs: [
      ['Azami hız', '1.489 km/sa · Mach 1,40'],
      ['Tavan', '15.240 m · 50.000 ft'],
      ['Motor', '2 × J85‑CAN‑15 · 2 × 19,1 kN'],
    ],
    extra: [['Uzunluk', '14,3 m'], ['Kanat açıklığı', '7,87 m'], ['Mürettebat', '1 pilot']],
    tags: ['Gösteri dumanı', '+7,33 G'],
  },
  f4: {
    short: 'F-4E 2020',
    blurb: 'Panterler’in iki kişilik Phantom’u. Ağır gövde, güçlü çift motor, dönüşte kendiliğinden açılan slatlar.',
    specs: [
      ['Azami hız', '2.370 km/sa'],
      ['Menzil', '3.185 km · feribot'],
      ['Motor', '2 × GE J79‑GE‑17 · 2 × 79,6 kN (art yakıcılı)'],
    ],
    extra: [['Uzunluk', '19,2 m'], ['Kanat açıklığı', '11,7 m'], ['Mürettebat', '2 kişi']],
    tags: ['Art yakıcı', '2 kişilik'],
  },
  a350: {
    short: 'A350-900',
    blurb: 'Uzun menzilli, geniş gövdeli yolcu uçağı. Türk Hava Yolları boyaması ve altı büyük kokpit ekranı.',
    specs: [
      ['Seyir hızı', 'Mach 0,85'],
      ['Kanat açıklığı', '64,75 m'],
      ['Motor', '2 × Trent XWB-84 · 2 × 374,5 kN'],
    ],
    extra: [['Uzunluk', '66,8 m'], ['Yükseklik', '17,26 m'], ['Azami kalkış ağırlığı', '283 t']],
    tags: ['Otopilot', 'CONF 1–FULL'],
  },
  a320neo: {
    short: 'A320neo',
    blurb: 'Yeni nesil motorlu dar gövde yolcu uçağı. Fly-by-wire yan çubuk, sharklet kanat uçları.',
    specs: [
      ['Seyir hızı', '830 km/sa · Mach 0,78'],
      ['Menzil', '6.300 km'],
      ['Motor', '2 × CFM LEAP‑1A · 2 × 121 kN'],
    ],
    extra: [['Uzunluk', '37,6 m'], ['Kanat açıklığı', '35,8 m'], ['Yolcu', '165–194']],
    tags: ['Otopilot', 'CONF 1–FULL'],
  },
  b737: {
    short: '737-800',
    blurb: 'Dünyanın en yaygın yolcu jeti ailesinden. Klasik boyunduruk, kanat ucu winglet’leri.',
    specs: [
      ['Seyir hızı', '842 km/sa · Mach 0,785'],
      ['Menzil', '5.440 km'],
      ['Motor', '2 × CFM56‑7B27 · 2 × 121 kN'],
    ],
    extra: [['Uzunluk', '39,5 m'], ['Kanat açıklığı', '35,8 m'], ['Yolcu', '162–189']],
    tags: ['Otopilot', 'Flap 1–40'],
  },
  uh60: {
    short: 'UH-60M',
    blurb: 'Dört palli, çift motorlu genel maksatlı helikopter. Havada asılı kalabilir, her yere iner.',
    specs: [
      ['Azami hız', '294 km/sa · 159 kt'],
      ['Menzil', '590 km · iç yakıtla'],
      ['Motor', '2 × GE T700‑GE‑701D · 2 × 1.490 kW'],
    ],
    extra: [['Uzunluk', '19,8 m'], ['Rotor çapı', '16,4 m'], ['Kabin', '11 asker']],
    tags: ['Havada asılı', 'Dikey iniş'],
  },
};

export const CATEGORY_LABEL = { fighter: 'Savaş uçağı', airliner: 'Yolcu uçağı', helicopter: 'Helikopter' };

export const BAY_AIRPORTS = {
  KSFO: { code: 'SFO', name: 'San Francisco Uluslararası', short: 'SFO' },
  KNGZ: { code: 'NGZ', name: 'Alameda Hava Üssü', short: 'Alameda' },
  KOAK: { code: 'OAK', name: 'Oakland Uluslararası', short: 'Oakland' },
};
export const AIRPORTS = { ...BAY_AIRPORTS };
export const AIRPORT_ORDER = ['KSFO', 'KNGZ', 'KOAK'];

// landmark ids from data/sf/landmarks.json → Turkish display names
export const LANDMARK_NAMES = {
  golden_gate_bridge: 'Golden Gate Köprüsü',
  bay_bridge_west: 'Bay Bridge',
  bay_bridge_east: 'Bay Bridge (doğu)',
  transamerica_pyramid: 'Transamerica Piramidi',
  salesforce_tower: 'Salesforce Kulesi',
  coit_tower: 'Coit Kulesi',
  ferry_building: 'Ferry Building',
  alcatraz: 'Alcatraz Adası',
  sutro_tower: 'Sutro Kulesi',
  palace_of_fine_arts: 'Güzel Sanatlar Sarayı',
  city_hall: 'Belediye Binası',
  oracle_park: 'Oracle Park',
  treasure_island: 'Treasure Island',
  yerba_buena_island: 'Yerba Buena Adası',
  angel_island: 'Angel Adası',
  twin_peaks: 'Twin Peaks',
  mount_davidson: 'Davidson Tepesi',
  san_bruno_mountain: 'San Bruno Dağı',
  chase_center: 'Chase Center',
  painted_ladies: 'Painted Ladies',
  fort_point: 'Fort Point',
  pier_39: 'Pier 39',
  lombard_street: 'Lombard Caddesi',
  port_of_oakland_cranes: 'Oakland Limanı',
  sfo_tower: 'SFO kulesi',
};

// Rotating loading-screen tips (controls + a little local colour).
export const TIPS = [
  'Kalkış: gazı tam aç (Shift veya X), kalkış hızına ulaşınca burnu yavaşça kaldır.',
  'C tuşu kamera açıları arasında geçiş yapar: Takip, Kanat, Serbest, Geçiş, Kule, Kuşbakışı ve Kokpit.',
  `Kameralara doğrudan geçmek için ${CAMERA_KEY_MOD} + 1 … 7 kullan; ${CAMERA_KEY_MOD} + 7 kuşbakışı görünümdür, tekrar basınca kuzey ya da uçuş yönü yukarı gelir.`,
  'Kuşbakışı görünümde tekerlekle yüksekliği değiştir, sürükleyerek görüntüyü kaydır; sağ üstteki kamera düğmeleriyle de geçebilirsin.',
  'T tuşu doğrudan kokpit ile dış görünüm arasında geçiş yapar.',
  'Kokpitte fareyle sürükleyerek etrafına bak, tekerlekle yakınlaştır. Çift tıklama bakışı ortalar.',
  'F-16 ve F-22’de gaz kolu MIL kademesinde durur; gaz tuşunu bırakıp yeniden basınca art yakıcı devreye girer.',
  'Yolcu uçaklarında O tuşu otopilotu ve otomatik gazı açar; iniş takımı inikken ILS yaklaşmasını uçar.',
  'Black Hawk’ta O tuşu “Askıda tut”u açar: helikopter olduğu yerde asılı kalır.',
  'Y tuşuyla arkaya bakabilir, virgül ve nokta ile kameralar arasında geri / ileri geçebilirsin.',
  'H tuşu göstergeleri Tam → Sade → Kapalı arasında değiştirir.',
  'İnişe geçmeden önce G ile iniş takımlarını indir ve flapleri (F) kademe kademe aç.',
  `Black Hawk’ta ${THROTTLE_KEYS} kolektifi kontrol eder: havada asılı kalmak için küçük dokunuşlarla ayarla.`,
  'Yolcu uçaklarında yaklaşma hızı ağırlığa göre değişir; hız bandındaki VREF işaretini takip et.',
  '“PULL UP” uyarısını duyduğunda gazı aç ve burnu hemen kaldır.',
  'Golden Gate Köprüsü’nün kuleleri deniz seviyesinden 227 metre yükselir.',
  'SFO’nun 28L ve 28R pistleri körfeze doğru uzanır; sık sık paralel iniş yapılır.',
  'Alcatraz Adası, Golden Gate ile Bay Bridge’in tam arasında yer alır.',
  'Sutro Kulesi, şehrin en yüksek tepelerinden birinin üstünde durur; alçak uçarken dikkat.',
  'San Francisco’nun ünlü sisi (Karl) yazın öğleden sonra Golden Gate’ten içeri süzülür.',
  'Serbest kamerada fareyle sürükleyerek uçağın etrafında dön, tekerlekle uzaklaş.',
  'P veya Esc oyunu duraklatır, F1 tüm kontrolleri gösterir.',
  'Her uçak türünün ilk uçuşunda adım adım eğitim seni yönlendirir. F1 ekranından istediğin zaman yeniden başlatabilirsin.',
  'Havada yavaşlamak için tekerlek freni (B) değil, hava freni (K) kullanılır; gazı da azaltmayı unutma.',
  'Yumuşak iniş için pist başında gazı kes ve burnu hafifçe kaldırarak alçalma hızını azalt.',
];

// Loading-screen tips on phones / tablets (touch controls, src/ui/touch.js).
export const TOUCH_TIPS = [
  'Kalkış: sağ başparmakla gaz sürgüsünü %90’a it, kalkış hızında sol çubukla burnu yavaşça kaldır.',
  'Sol çubuk parmağını koyduğun yerde belirir; bırakınca ortalanır. Küçük hareketler yeter.',
  'F-16 ve F-22’de gaz sürgüsü MIL çizgisinde durur; biraz daha yukarı itince art yakıcı yanar.',
  'Yolcu uçaklarında yerdeyken gaz sürgüsünü IDLE çizgisinin altına çekmek ters itkiyi açar.',
  'Black Hawk’ta sağdaki sürgü kolektiftir: yukarı it, helikopter yükselir. ASKIDA TUT onu olduğu yerde tutar.',
  'AP düğmesi otopilotu açar; iniş takımı inikken yolcu uçakları ILS yaklaşmasını kendisi uçar.',
  'KAMERA düğmesi kamera açılarını değiştirir; ekranın ortasında parmağını sürükleyerek etrafa bak.',
  'İki parmakla ekranın ortasında kıstırarak yakınlaştırabilirsin.',
  'Ayarlar’dan «Eğimle kumanda»yı açarsan telefonu direksiyon gibi çevirerek uçarsın.',
  'HARİTA düğmesiyle rota çiz: uçak otopilotla rotayı uçar.',
  'İnişe geçmeden önce TAKIM düğmesiyle iniş takımlarını indir ve FLAP ▼ ile flapleri kademe kademe aç.',
  '❚❚ duraklatır: oradan Ayarlar, tüm kontroller, yeniden başlama ve ana menü.',
  'Golden Gate Köprüsü’nün kuleleri deniz seviyesinden 227 metre yükselir.',
  'SFO’nun 28L ve 28R pistleri körfeze doğru uzanır; sık sık paralel iniş yapılır.',
  'Alcatraz Adası, Golden Gate ile Bay Bridge’in tam arasında yer alır.',
  'San Francisco’nun ünlü sisi (Karl) yazın öğleden sonra Golden Gate’ten içeri süzülür.',
];

// Controls summary for the menu (keys as shown on a Turkish-Q / US keyboard; the in-game help lists the live bindings)
export const MENU_CONTROLS = {
  common: [
    ['W / S', 'Burun'],
    ['A / D', 'Yatış'],
    ['Q / E', 'Dümen'],
    [THROTTLE_KEYS, 'Gaz'],
    ['C', 'Kamera'],
    ['T', 'Kokpit'],
    ['P', 'Duraklat'],
    ['F1', 'Tüm kontroller'],
  ],
  fighter: [['G', 'İniş takımı'], [IS_MAC ? '2× Shift' : '2× X', 'Art yakıcı']],
  airliner: [['G', 'İniş takımı'], ['F / V', 'Flap']],
  helicopter: [[THROTTLE_KEYS, 'Kolektif'], ['Q / E', 'Pedal'], ['W A S D', 'Cyclic']],
};
