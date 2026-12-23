// What the crash card says when something was hit: the dative of every kind of name the maps give (turkishDative, src/flight/fixedwing-util.js)
// and the whole sentences (src/ui/hints.js explainCrash). The codes of the statistics stay as they are.
// Run: node tests/crash-text.test.mjs
import { setupPage } from './small-dom.mjs';
setupPage();
const { turkishDative } = await import('../src/flight/fixedwing-util.js');
const { crashText } = await import('../src/flight/wasm-model.js');
const { explainCrash } = await import('../src/ui/hints.js');
let failed = 0, count = 0;
const check = (name, ok, detail = '') => { count++; if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  ${detail}`}`); };

const NAMES = {
  'bina': 'binaya', 'bina (SmartIST)': 'binaya (SmartIST)',
  'bina (Havacılık Endüstrileri Anonim Şirketi (HEAS))': 'binaya (Havacılık Endüstrileri Anonim Şirketi (HEAS))',
  'terminal binası (Uluslararası Terminal)': 'terminal binasına (Uluslararası Terminal)', 'terminal binası (Terminal 3)': 'terminal binasına (Terminal 3)',
  'terminal (Sabiha Gökçen Havalimanı Terminali)': 'terminale (Sabiha Gökçen Havalimanı Terminali)',
  'otopark binası (Domestic Garage)': 'otopark binasına (Domestic Garage)', 'hangar': 'hangara', 'hangar (Superbay)': 'hangara (Superbay)',
  'bakım hangarı': 'bakım hangarına', 'sığınak (HAS)': 'sığınağa (HAS)', 'itfaiye (ARFF)': 'itfaiyeye (ARFF)', 'otel (Grand Hyatt)': 'otele (Grand Hyatt)',
  'istasyon': 'istasyona', 'depo': 'depoya', 'revir': 'revire', 'koğuş': 'koğuşa', 'yemekhane': 'yemekhaneye', 'karargah': 'karargaha',
  'karargâh': 'karargâha', 'filo harekat': 'filo harekata', 'harekât binası': 'harekât binasına', 'güvenlik amirliği': 'güvenlik amirliğine',
  'patlama duvarı': 'patlama duvarına', 'yakıt tankı': 'yakıt tankına', 'yakıt ikmal': 'yakıt ikmale', 'motor test binası': 'motor test binasına',
  'kule': 'kuleye', 'radar kulesi': 'radar kulesine', 'yolcu köprüsü': 'yolcu köprüsüne', 'park halindeki uçak': 'park halindeki uçağa',
  'park halindeki helikopter': 'park halindeki helikoptere', 'ikmal uçağı': 'ikmal uçağına', 'SFO kulesi': 'SFO kulesine',
  'İstanbul Havalimanı kulesi': 'İstanbul Havalimanı kulesine', 'İstanbul Havalimanı kulesi 2': "İstanbul Havalimanı kulesi 2'ye",
  'Levent – Maslak gökdelenleri': 'Levent – Maslak gökdelenlerine', 'Esenyurt – Beylikdüzü kuleleri': 'Esenyurt – Beylikdüzü kulelerine',
  '15 Temmuz Şehitler Köprüsü': "15 Temmuz Şehitler Köprüsü'ne", 'Golden Gate Köprüsü': "Golden Gate Köprüsü'ne",
  'Salesforce Kulesi': "Salesforce Kulesi'ne", 'Galata Kulesi': "Galata Kulesi'ne", 'Rumeli Hisarı': "Rumeli Hisarı'na", 'Çamlıca Camii': "Çamlıca Camii'ne",
  'Yeni Cami': "Yeni Cami'ye", 'Aya İrini': "Aya İrini'ye", 'Beyoğlu': "Beyoğlu'na", 'Sirkeci ve Cağaloğlu': "Sirkeci ve Cağaloğlu'na",
  'Kara surları: Topkapı': "Kara surları: Topkapı'ya", 'Topkapı Sarayı': "Topkapı Sarayı'na", 'Kapalıçarşı': "Kapalıçarşı'ya", 'Atakule': "Atakule'ye",
  'Anıtkabir': "Anıtkabir'e", 'Alcatraz': "Alcatraz'a", 'Alma': "Alma'ya", 'RAMS Park': "RAMS Park'a", 'SFMOMA': "SFMOMA'ya",
  'de Young Müzesi': "de Young Müzesi'ne", 'Belediye Binası (City Hall)': "Belediye Binası'na (City Hall)",
  'Mihrimah Sultan Camii (Edirnekapı)': "Mihrimah Sultan Camii'ne (Edirnekapı)",
  'Dolmabahçe (Bezm-i Âlem Valide Sultan) Camii': "Dolmabahçe (Bezm-i Âlem Valide Sultan) Camii'ne", 'Pier 39 İskelesi': "Pier 39 İskelesi'ne",
};
const wrong = Object.entries(NAMES).filter(([n, d]) => turkishDative(n) !== d).map(([n, d]) => `${n}: ${turkishDative(n)} ≠ ${d}`);
check(`${Object.keys(NAMES).length} names in the dative`, !wrong.length, wrong.join(' | '));
check('a missing name', [undefined, null, '', '  '].every((n) => turkishDative(n) === 'bir engele'));

// CRASH_OBSTACLE = 19 (wasm-model.js), cause 0 none, 1 stall, 2 low energy
const SAID = [
  [0, 'bina', 'obstacle', 'Binaya çarptın.'], [0, 'terminal binası (Terminal 3)', 'obstacle', 'Terminal binasına (Terminal 3) çarptın.'], [0, 'park halindeki uçak', 'obstacle', 'Park halindeki uçağa çarptın.'],
  [0, 'Levent – Maslak gökdelenleri', 'obstacle', 'Levent – Maslak gökdelenlerine çarptın.'], [0, 'Golden Gate Köprüsü', 'obstacle', "Golden Gate Köprüsü'ne çarptın."], [0, 'motor test binası', 'obstacle', 'Motor test binasına çarptın.'],
  [1, 'hangar', 'stall', 'Hız çok düştü (stall): kanatlar uçağı taşıyamadı, uçak hangara çarptı.'], [2, 'motor test binası', 'lowspeed', 'Hız çok düştü: uçak irtifa kaybedip motor test binasına çarptı.'],
  [1, 'park halindeki uçak', 'stall', 'Hız çok düştü (stall): kanatlar uçağı taşıyamadı, uçak park halindeki uçağa çarptı.'], [1, 'Galata Kulesi', 'stall', "Hız çok düştü (stall): kanatlar uçağı taşıyamadı, uçak Galata Kulesi'ne çarptı."],
];
for (const [cause, name, code, text] of SAID) { const x = explainCrash(crashText(19, cause, name), 'airliner'); check(text, x.code === code && x.text === text, `${x.code}: ${x.text}`); }
// ground, water and the parts of the aircraft: not taken for something that was hit
for (const cause of [1, 2]) {
  const bad = [];
  for (let code = 1; code < 19; code++) { const r = crashText(code, cause, null); if (!r) continue; const x = explainCrash(r, 'airliner'); if (!/(yere (düştü|çarptı)|suya düştü)\.$/.test(x.text) && /^(stall|lowspeed)$/.test(x.code)) bad.push(`${r} → ${x.text}`); }
  check(`lost speed (${cause === 1 ? 'stall' : 'low energy'}) without an obstacle ends on the ground or in the water`, !bad.length, bad.join(' | '));
}
console.log(`\n${count - failed}/${count} passed`);
process.exit(failed ? 1 : 0);
