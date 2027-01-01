import { combatLoop } from '../audio/combat-loop.js';

// This mode only recognises the range's powered target drones.
export const infrared = id => id === 'aim9x' || id === 'aim9m' || id === 'bozdogan';

export function seekerAudio(audio) {
  const loop = combatLoop(audio);
  return { update: mode => loop.update(mode && 'seeker-'+mode), stop:loop.stop };
}
