// Free flight and its published boards share one fleet. Keep the existing
// category order when new aircraft are appended to the playable registry.
import { AIRCRAFT } from '../aircraft/registry.js';

const order = ['fighter', 'airliner', 'helicopter'];
const byCategory = [...AIRCRAFT].sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category));
export const ALL = byCategory.map(a => a.id);
export const FIXED = byCategory.filter(a => a.category !== 'helicopter').map(a => a.id);
