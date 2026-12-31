// Published field elevations (m), for LBPG the terrain's own, where the OurAirports record has none or one far off its surroundings.
// A runway there would lie in the air or under its own terrain. The game's own terrain at the field agrees within 12 m.
export const FIELD_ELEVATIONS = {
  ZSTX: 134,    // Huangshan Tunxi, no record: https://en.wikipedia.org/wiki/Huangshan_Tunxi_International_Airport
  ZGOW: 16,     // Jieyang Chaoshan, no record: http://www.gcmap.com/airport/SWA
  ZGDY: 217,    // Zhangjiajie Hehua, record 2600 m: https://skyvector.com/airport/ZGDY/Zhangjiajie-Hehua-Airport
  SLUY: 3665,   // Uyuni Joya Andina, record 3394 m: AIP Bolivia, SLUY AD 2.2
  LBPG: 197,    // Graf Ignatievo, record 58 m (190 m taken as feet): the game's own terrain there
};
