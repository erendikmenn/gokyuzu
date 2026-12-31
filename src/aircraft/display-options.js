// Shared by the menu (registry entry) and the game (loaded aircraft spec).
// The two airshow builds use the fighter handling class for flight only.
export const hasFlares = aircraft => aircraft?.category === 'fighter' && aircraft.id !== 'kaan' && aircraft.id !== 'f35';
/** Weapons under the wings, for the look (f16/stores.js): not on the display team's aircraft. */
export const carriesStores = (id, livery = '') => id === 'f16' && !/^soloturk/.test(livery || '');
/** Whether the cockpit's switching display shows the stores (key F6; ../avionics/stores-page.js) or its map; off again at every new flight. */
export const storesPage = { on: false };
