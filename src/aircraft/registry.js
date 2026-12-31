// Lead-owned: the playable aircraft. Each entry loads its model (aircraft agent) and spec (physics agent) lazily.
import { loadCode } from '../core/load-code.js';
import { $t } from '../i18n/index.js';

export const AIRCRAFT = [
  { id: 'f16', name: 'F-16C Fighting Falcon', role: $t('Savaş uçağı'), category: 'fighter', defaultSpawn: 'KNGZ-24' },
  { id: 'f22', name: 'F-22A Raptor', role: $t('Hava üstünlük uçağı'), category: 'fighter', defaultSpawn: 'KNGZ-24' },
  { id: 'a320neo', name: 'Airbus A320neo', role: $t('Yolcu uçağı'), category: 'airliner', defaultSpawn: 'KSFO-28R' },
  { id: 'b737', name: 'Boeing 737-800', role: $t('Yolcu uçağı'), category: 'airliner', defaultSpawn: 'KSFO-28L' },
  { id: 'nf5', name: 'NF-5A 2000', role: $t('Akrobasi uçağı (Türk Yıldızları)'), category: 'fighter', defaultSpawn: 'KNGZ-24' },
  { id: 'uh60', name: 'UH-60M Black Hawk', role: $t('Helikopter'), category: 'helicopter', defaultSpawn: 'KNGZ-24' },
  { id: 'kaan', name: 'TUSAŞ KAAN', role: $t('Millî jet'), category: 'fighter', defaultSpawn: 'KNGZ-24' },
  { id: 'f35', name: 'F-35A Lightning II', role: $t('Gösteri jeti'), category: 'fighter', defaultSpawn: 'KNGZ-24' },
  { id: 'f4', name: 'F-4E 2020 Terminator', role: $t('Savaş uçağı (Panterler)'), category: 'fighter', defaultSpawn: 'KNGZ-24' },
];

if (globalThis.irtifaStageGame === true) {
  AIRCRAFT.push({ id: 'a350', name: 'Airbus A350-900', role: $t('Geniş gövdeli yolcu uçağı'), category: 'airliner', defaultSpawn: 'KSFO-28R' });
}

export async function loadAircraftDefinition(id) {
  const entry = AIRCRAFT.find((a) => a.id === id);
  if (!entry) throw new Error(`unknown aircraft ${id}`);
  const [modelMod, specMod] = await Promise.all([loadCode(() => import(`./${id}/model.js`)), loadCode(() => import(`./${id}/spec.js`))]);
  return { ...entry, model: modelMod.model, createRig: modelMod.createRig, spec: specMod.default, stores: modelMod.stores };
}
