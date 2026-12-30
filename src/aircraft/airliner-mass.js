// kg. The World menu needs only the same limits as the flight model,
// without downloading the model or its flight tables during selection.
// Sources and variants are documented in each aircraft's spec.js.
export const AIRLINER_MASS = {
  a320neo: { empty: 44300, typical: 65000, mtow: 79000, mlw: 67400, mzfw: 64300, fuelCapacity: 19000, fuelTypical: 9000 },
  b737: { empty: 41413, typical: 65000, mtow: 79016, mlw: 66361, mzfw: 62732, fuelCapacity: 20894, fuelTypical: 9000 },
  a350: { empty: 142400, typical: 205000, mtow: 283000, mlw: 207000, mzfw: 195700, fuelCapacity: 108330, fuelTypical: 30000 },
};
