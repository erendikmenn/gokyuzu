// Shared by the menu (registry entry) and the game (loaded aircraft spec).
// The two airshow builds use the fighter handling class for flight only.
export const hasFlares = aircraft => aircraft?.category === 'fighter' && aircraft.id !== 'kaan' && aircraft.id !== 'f35';
/** Weapons under the wings (../weapons/mounts.js): not on the display team's aircraft. */
export const carriesStores = (id, livery = '') => (id === 'f16' || id === 'f22' || id === 'f35' || id === 'f4' || id === 'kaan') && !/^soloturk/.test(livery || '');
/** Where the menu keeps the load chosen last for each aircraft (an invitation into an online room starts with it too). */
export const storesKey = (id) => `gokyuzu-sf.menu.stores.${id}`;
/** Whether the cockpit's switching display shows the stores (key F6; ../avionics/stores-page.js) or its map; off again at every new flight. */
export const storesPage = { on: false };
