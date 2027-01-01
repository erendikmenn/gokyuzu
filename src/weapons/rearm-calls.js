import { $t } from '../i18n/index.js';
import { requestLine } from './rearm-radio.js';

// Subtitles follow the actual English takes. The packing list stays separate.
const phrases = {
  inbound: $t('Harekât, Falcon Bir. Mühimmatım bitti. İkmal için dönüyorum.'),
  repeat: $t('Önceki yükün aynısını istiyorum.'),
  f16air: $t('Dört AMRAAM ve iki Sidewinder istiyorum.'),
  f16strike: $t('Altı Mk 82 ve dört hava-hava füzesi istiyorum.'),
  f4air: $t('Dört Sidewinder ve dört Sparrow istiyorum.'),
  f4strike: $t('Altı Mk 82 istiyorum.'),
  kaanair: $t('Yalnızca iç yuvalara sekiz hava-hava füzesi.'),
  kaanstrike: $t('Dört ağır bomba ve dört hava-hava füzesi istiyorum.'),
  amend: $t('Harekât, Falcon Bir. Yük talebimi değiştiriyorum.'),
  withdraw: $t('Harekât, Falcon Bir. İkmal talebimi iptal edin.'),
  park: $t('Harekât, Falcon Bir. Park ettim, ikmale hazırım.'),
  repeatCopy: $t('Falcon Bir, Harekât. Anlaşıldı, aynı yük. Ekip hazır bekliyor.'),
  airCopy: $t('Falcon Bir, hava-hava talebin alındı. Hazır edeceğiz.'),
  strikeCopy: $t('Falcon Bir, anlaşıldı. Karma yük onaylandı.'),
  copyAll: $t('Falcon Bir, Harekât. Yük talebin alındı. Ekip hazır bekliyor.'),
  hold: $t('Falcon Bir, konumunu koru. Mühimmat yükleniyor.'),
  ready: $t('Falcon Bir, ikmal tamam. Yer ekibi çekildi.'),
  air: $t('Hava-hava füzeleri istiyorum.'),
  mixed: $t('Bomba ve füze istiyorum.'),
  bomb: $t('Yalnızca bomba istiyorum.'),
  missile: $t('Yeni bir füze yükü istiyorum.'),
  cancel: $t('Anlaşıldı, talep iptal edildi.'),
};

export function exchange(event, order, parked = false) {
  const field = order.base.icao;
  const turn = (role, keys, list) => ({ role, field, keys, list, text:keys.map(k=>phrases[k]).join(' ') });
  const ground = (key, list) => turn('Ground',[key],list);
  const pilot = (keys, list) => turn('Pilot',keys,list);
  if (event === 'cancel') return [pilot(['withdraw']), ground('cancel')];
  if (event === 'loading') return [ground('hold')];
  if (event === 'loaded') return [ground('ready',order.list)];
  if (event === 'failed') return [{role:'Ground',field,keys:[],text:$t('Yük takılamadı. Yerde durup tekrar dene.')}];
  const load = requestLine(order);
  const answer = load === 'repeat' ? 'repeatCopy' :
    ['f16air','f4air','kaanair','air'].includes(load) ? 'airCopy' :
    ['f16strike','kaanstrike','mixed'].includes(load) ? 'strikeCopy' : 'copyAll';
  const request = pilot([parked ? 'park' : order.updated ? 'amend' : 'inbound',load],order.list);
  return [request,{...ground(answer,order.list),readback:true}];
}
