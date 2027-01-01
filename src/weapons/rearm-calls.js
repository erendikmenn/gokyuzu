import { $t } from '../i18n/index.js';

// Subtitles follow the actual English takes. The packing list stays separate.
const phrases = {
  ops: $t('Harekât, Falcon Bir. İkmal için dönüyorum.'),
  inbound: $t('Harekât, Falcon Bir. Mühimmatım bitti. İkmal için dönüyorum.'),
  repeat: $t('Önceki yükün aynısını istiyorum.'),
  request: $t('Talebim…'),
  amend: $t('Harekât, Falcon Bir. Yük talebimi değiştiriyorum.'),
  withdraw: $t('Harekât, Falcon Bir. İkmal talebimi iptal edin.'),
  park: $t('Harekât, Falcon Bir. Park ettim, ikmale hazırım.'),
  readback: $t('Falcon Bir, Harekât. Anlaşıldı.'),
  confirm: $t('Yük teyit edildi.'),
  hold: $t('Falcon Bir, konumunu koru. Mühimmat yükleniyor.'),
  ready: $t('Falcon Bir, ikmal tamam. Yer ekibi çekildi.'),
  cancel: $t('Anlaşıldı, talep iptal edildi.'),
};

// Read the same manifest in both directions. Counts include multi-bomb racks
// and combine identical stores from separate stations before reaching the radio.
function spokenList(list) {
  const words = [];
  for (const [index, item] of list.entries()) {
    if (index && index === list.length - 1) words.push('and');
    words.push(item.count, item.id);
  }
  return words;
}

export function exchange(event, order, parked = false, stores) {
  const field = order.base.icao;
  const turn = (role, key, list) => ({ role, field, keys:[key], list, text:phrases[key] });
  const ground = (key, list) => turn('Ground',key,list);
  const pilot = (key, list) => turn('Pilot',key,list);
  if (event === 'landing') {
    const {ident} = order.approach.end;
    // T marks a true bearing in the world data. Only parallel runway
    // suffixes are spoken as part of the number.
    const number = [...ident.replace(/T$/,'')];
    return [
      {role:'Pilot',field,tower:true,keys:['landing'],text:$t('Kule, Falcon Bir. Yaklaşıyorum, iniş izni istiyorum.')},
      {role:'Tower',field,tower:true,keys:['assign',...number.map(k=>'tower:'+k),'cleared'],
        text:$t`Falcon Bir, Kule. Pist ${ident}, iniş serbest.`},
      {role:'Pilot',field,tower:true,keys:['repeatLanding',...number.map(k=>'pilot:'+k),'sign'],
        text:$t`İniş serbest, ${ident}. Falcon Bir.`},
    ];
  }
  if (event === 'cancel') return [pilot('withdraw'), ground('cancel')];
  if (event === 'loading') return [ground('hold')];
  if (event === 'loaded') return [ground('ready',order.list)];
  if (event === 'failed') return [{role:'Ground',field,keys:[],text:$t('Yük takılamadı. Yerde durup tekrar dene.')}];
  const words = spokenList(order.list);
  const inbound = stores?.gun || stores?.selected ? 'ops' : 'inbound';
  const request = pilot(parked ? 'park' : order.updated ? 'amend' : inbound, order.list);
  if (request.keys[0] === 'ops') request.keys.push('return');
  const lead = order.same ? 'repeat' : 'request';
  request.keys.push(lead, ...words.map(word => 'p:' + word));
  request.text += ' ' + phrases[lead];
  const reply = ground('readback', order.list);
  reply.keys.push(...words.map(word => 'g:' + word), 'confirm');
  reply.confirm = phrases.confirm;
  reply.readback = true;
  return [request, reply];
}
