// Shared by the menu (registry entry) and the game (loaded aircraft spec).
// The two airshow builds use the fighter handling class for flight only.
export const hasFlares = aircraft => aircraft?.category === 'fighter' && aircraft.id !== 'kaan' && aircraft.id !== 'f35';
