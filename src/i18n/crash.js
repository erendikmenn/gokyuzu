// Why the aircraft was lost, in the page's language. The flight model says it in Turkish wherever it runs (page, worker, WebAssembly) and
// bends the name of what was hit ("Galata Kulesi'ne çarptı"), so the name is found again by bending the names we know.
import { LANG, known, knownNames, tr } from './index.js';
import { turkishDative } from '../flight/fixedwing-util.js';

let bent = null;
function thing(dative) {
  if (dative === turkishDative('')) return 'an obstacle';
  bent ||= new Map(knownNames().filter((k) => k.length < 48 && !/[$.:{]/.test(k)).map((k) => [turkishDative(k), k]));
  const nameOf = (d) => bent.get(d) || bent.get(d.charAt(0).toLocaleLowerCase('tr') + d.slice(1));      // (the sentence begins with a capital)
  const whole = nameOf(dative);
  if (whole) return tr(whole);
  const [, name, note = ''] = /^(.*?)(\s*\(.*\))?$/s.exec(dative), plain = nameOf(name);
  if (plain) return tr(plain) + note;                                    // terminal binasına (Terminal 3)
  const proper = /^(.+)['’]\S{1,3}$/.exec(name);                         // Folkart Towers'a
  return proper ? tr(proper[1]) + note : 'an obstacle';
}
/** 'tree' → 'a tree', 'Galata Bridge' → 'the Galata Bridge', 'Çiğli hangar' → 'the Çiğli hangar'; 'Galata Tower' and 'Topkapı Palace' stay. */
const THE = new RegExp('(Bridge|Mosque|Fortress|Pyramid|Elevator|skyscrapers|towers|Maiden’s Tower|Eiffel Tower|Clock Tower|Ferry Building|Painted Ladies|Fine Arts|Lighthouse|Barracks'
  + '|Museum|Port of Oakland|Pavilion|Mansion|College|Consulate|Bazaar|Walls|Windmill|Hippodrome|Theatre|Patriarchate|Opera House|(Veterans|Federal) Building|Event Hall|Cultural Centre|Olympic Stadium'
  + '|Sinan Erdem Dome|(Claremont|Tarabya) Hotel|Military High School)$|^(Conservatory|Cathedral|Aqueduct|Obelisk|Column|Legion|California Academy) of '
  + '|^[^a-z].* (tower|hangar|crane|gate|piers|arts buildings)( \\d+)?$');
const article = (s) => (/^(an?|the) /i.test(s) ? s : THE.test(s.replace(/ \([^)]*\)$/, '')) ? `the ${s}` : /^[a-z]/.test(s) ? `${/^[aeiou]/.test(s) ? 'an' : 'a'} ${s}` : s);

// (what the helicopter hits with: src/flight/helicopter.js, wasm-model.js)
const PART = { 'Ana rotor': 'main rotor', 'Gövde': 'fuselage', 'Kuyruk': 'tail', 'Kuyruk rotoru': 'tail rotor' };

/** The name in the middle of an English sentence. */
export const withThe = (s) => (LANG === 'en' ? article(s) : s);

/** `reason`: flight.crashReason. */
export function crashText(reason) {
  if (LANG === 'tr' || !reason) return reason || '';
  const said = known(reason);
  if (said) return said;
  let m = /^(Hız çok düştü(?: \(stall\))?|Kolektif çok düşük), (.+)$/.exec(reason);
  if (m) {
    const why = crashText(m[2].charAt(0).toLocaleUpperCase('tr') + m[2].slice(1));
    return `${tr(m[1])} and ${why.charAt(0).toLowerCase()}${why.slice(1)}`;
  }
  m = /^([^:]+) çarpması: (.+)$/.exec(reason);
  if (m && PART[m[1]]) return `The ${PART[m[1]]} hit ${article(tr(m[2]))}`;
  m = /^(.+) çarptı$/.exec(reason);
  return m ? `The aircraft hit ${article(thing(m[1]))}` : reason;
}
