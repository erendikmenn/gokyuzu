// Arcade rules shared by the room and the sight. Stores are cosmetic in an
// online match. The server accepts button presses, never a claimed hit.
export const ACTION = 4, GUN = 1, MISSILE = 2, FLARE = 3;
export const GUN_MS = 100, RELOAD_MS = 5000, RETURN_MS = 5000;
export const GUN_RANGE = 1800, LOCK_RANGE = 6000, LOCK_COS = 0.94;
const jets = new Set(['f16', 'f4', 'f22', 'f35', 'kaan']);
export const fighter = (p) => !!p && jets.has(p.aircraft);
export const armed = (p) => fighter(p) && !!(p.bot || (p.combat && p.mode === 'armed'));
export const opponent = (p, o) => p !== o && armed(p) && armed(o) && (!p.team || p.team !== o.team);
export const TRACK_COS = Math.cos(Math.PI / 4) - 1e-10;  // include the 45° boundary after projection
export const PROTECTION_MS = 10000;
