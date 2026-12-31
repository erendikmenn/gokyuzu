// Main menu on touch devices (src/ui/menu.js adds .gkm-touch in touch mode): no keyboard hints or controls card,
// finger-sized targets, and on phone-sized screens a compact layout. Landscape: the top bar, the chosen aircraft, a
// horizontally scrolling card strip and the missions row on the left; the start panel (map choice, the chosen start
// with day / night, the start list, a big "Uç") on the right. Portrait: one column, the start list taking the rest of
// the height and "Uç" at the bottom. The map preview is desktop-only. The menu's --u scale (min 0.66 of the 1440×900
// design) is pinned to ≈ 0.9 on phones so text stays legible. The data credits stay on screen (one small line).
export const MENU_TOUCH_CSS = `
.gkm.gkm-touch .gkm-card-key, .gkm.gkm-touch .gkm-fly-k kbd, .gkm.gkm-touch .gkm-ctrl, .gkm.gkm-touch .gkm-ctrl-btn { display: none; }
.gkm.gkm-touch .gkm-top-r button { min-height: 40px; }
.gkm.gkm-touch .gkm-spawn { min-height: 46px; }
.gkm.gkm-touch .gkm-spawns { -webkit-overflow-scrolling: touch; overscroll-behavior: contain; touch-action: pan-y; }
.gkm.gkm-touch .gkm-card:hover { border-color: rgba(255, 255, 255, .1); }
.gkm-touch-note { display: none; }

@media (max-height: 520px), (max-width: 560px) {
  .gkm.gkm-touch { --u: .9 !important; }
  .gkm.gkm-touch .gkm-ui { grid-template-columns: minmax(0, 1fr) minmax(250px, 42%); grid-template-rows: auto minmax(0, 1fr) auto;
    grid-template-areas: "top side" "main side" "credit credit"; column-gap: 14px; row-gap: 6px;
    padding: max(8px, env(safe-area-inset-top)) max(12px, env(safe-area-inset-right)) max(4px, env(safe-area-inset-bottom)) max(14px, env(safe-area-inset-left)); }
  .gkm.gkm-touch .gkm-top { gap: 10px; }
  .gkm.gkm-touch .gkm-brand { gap: 8px; }
  .gkm.gkm-touch .gkm-brand h1 { font-size: 20px; }
  .gkm.gkm-touch .gkm-sub { font-size: 9.5px; letter-spacing: .22em; }
  .gkm.gkm-touch .gkm-top-r { gap: 6px; }
  .gkm.gkm-touch .gkm-top-r button { min-height: 34px; padding: 4px 10px; font-size: 12px !important; }
  .gkm.gkm-touch .gkm-hero .gkm-chip { display: none; }
  .gkm.gkm-touch .gkm-hero h2 { margin: 2px 0 2px; font-size: 21px; }
  .gkm.gkm-touch .gkm-blurb { font-size: 12.5px; line-height: 1.4; -webkit-line-clamp: 1; }
  .gkm.gkm-touch .gkm-specs { display: none; }
  .gkm.gkm-touch .gkm-paint { margin-top: 4px; font-size: 11.5px; touch-action: pan-x; }
  .gkm.gkm-touch .gkm-paint > span:first-child { display: none; }
  .gkm.gkm-touch .gkm-paint button { min-height: 32px; padding: 3px 10px; }
  .gkm.gkm-touch .gkm-cards { margin-top: 8px; }
  .gkm.gkm-touch .gkm-cards-h { display: none; }
  /* the card strip scrolls sideways; the next card shows by half (there is more) */
  .gkm.gkm-touch .gkm-row { display: flex; gap: 8px; overflow-x: auto; overflow-y: hidden; scroll-snap-type: x proximity; padding: 2px; margin: -2px;
    scrollbar-width: none; touch-action: pan-x; -webkit-overflow-scrolling: touch; overscroll-behavior-x: contain; }
  .gkm.gkm-touch .gkm-row::-webkit-scrollbar { display: none; }
  .gkm.gkm-touch .gkm-card { flex: 0 0 clamp(118px, 38%, 160px); scroll-snap-align: start; border-radius: 10px; }
  .gkm.gkm-touch .gkm-card-body { padding: 5px 8px 6px; }
  .gkm.gkm-touch .gkm-card-name { font-size: 12.5px; }
  .gkm.gkm-touch .gkm-card-cat { font-size: 8.5px; top: 5px; right: 5px; padding: 2px 6px; }
  .gkm.gkm-touch .gkm-strip { padding-top: 8px; gap: 6px; overflow-x: auto; scrollbar-width: none; touch-action: pan-x; }
  .gkm.gkm-touch .gkm-strip::-webkit-scrollbar { display: none; }
  .gkm.gkm-touch .gkm-strip .gkmm-entry { flex: 0 0 auto; }
  .gkm.gkm-touch .gkm-strip .gkmm-eb { flex: 0 0 auto; max-width: min(240px, 70vw); }
  .gkm.gkm-touch .gkm-side { border-radius: 14px; }
  .gkm.gkm-touch .gkm-side-top { padding: 8px 10px 0; }
  .gkm.gkm-touch .gkm-side-body { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(96px, 1fr); gap: 6px; padding: 8px 10px 0; overflow-y: auto; }
  .gkm.gkm-touch .gkm-side-map { flex-direction: row; flex-wrap: wrap; align-items: center; gap: 6px 8px; }
  .gkm.gkm-touch .gkm-sets { flex: 1 1 100%; gap: 6px; }
  .gkm.gkm-touch .gkm-set { grid-template-columns: 44px minmax(0, 1fr); gap: 6px; }
  .gkm.gkm-touch .gkm-set > .gkm-h { font-size: 9px; letter-spacing: .14em; }
  .gkm.gkm-touch .gkm-set-n { display: none; }
  .gkm.gkm-touch .gkm-seg button { min-height: 34px; padding: 4px 8px; font-size: 12px !important; }
  .gkm.gkm-touch .gkm-side-map .gkm-map { display: none; }
  .gkm.gkm-touch .gkm-pick { flex: 1 1 auto; }
  .gkm.gkm-touch .gkm-pick .gkm-h { font-size: 9px; }
  .gkm.gkm-touch .gkm-sel { margin-top: 1px; font-size: 13.5px; -webkit-line-clamp: 1; }
  .gkm.gkm-touch .gkm-sel-d { display: none; }
  .gkm.gkm-touch .gkm-tod { flex: 0 0 auto; }
  .gkm.gkm-touch .gkm-tod button { min-height: 34px; padding: 4px 9px; font-size: 12px !important; }
  .gkm.gkm-touch .gkm-list > .gkm-h { display: none; }
  .gkm.gkm-touch .gkm-spawns { padding-bottom: 6px; }
  .gkm.gkm-touch .gkm-group-h { font-size: 11.5px; padding: 6px 6px 3px; }
  .gkm.gkm-touch .gkm-spawn { grid-template-columns: 40px minmax(0, 1fr); gap: 8px; min-height: 44px; padding: 4px 6px; }
  .gkm.gkm-touch .gkm-sp-id { height: 28px; font-size: 13px; }
  .gkm.gkm-touch .gkm-sp-txt { font-size: 13px; }
  .gkm.gkm-touch .gkm-sp-txt small { font-size: 11px; }
  .gkm.gkm-touch .gkm-fly-wrap { padding: 8px 10px 10px; }
  .gkm.gkm-touch .gkm-fly { height: 50px; border-radius: 12px; }
  .gkm.gkm-touch .gkm-fly-t { font-size: 24px; }
  .gkm.gkm-touch .gkm-fly-k svg { width: 24px; height: 24px; }
  .gkm.gkm-touch .gkm-credit { font-size: 9px; }
}
/* landscape phones: the start list shows the chosen start (highlighted, scrolled into view); day / night spans the panel */
@media (max-height: 520px) and (orientation: landscape) {
  .gkm.gkm-touch .gkm-pick { display: none; }
  .gkm.gkm-touch .gkm-tod { flex: 0 0 auto; }
  /* one row: day / night as icons, each setting as its icon + segment (the start list keeps its room) */
  .gkm.gkm-touch .gkm-tod button span { display: none; }
  .gkm.gkm-touch .gkm-tod button { padding: 4px 8px; }
  .gkm.gkm-touch .gkm-seg button { padding: 4px 5px; font-size: 11.5px !important; }
  .gkm.gkm-touch .gkm-sets { flex: 1 1 0; display: flex; flex-wrap: wrap; gap: 6px; }
  .gkm.gkm-touch .gkm-set { flex: 1 1 140px; grid-template-columns: auto minmax(0, 1fr); gap: 4px; }
  .gkm.gkm-touch .gkm-set > .gkm-h { display: none; }
  .gkm.gkm-touch .gkm-set-i { display: block; }
}
/* short landscape phones (browser bars: 667x323, 780x330, 658x320): no blurb */
@media (max-height: 400px) and (orientation: landscape) {
  .gkm.gkm-touch .gkm-blurb { display: none; }
}
@media (max-width: 560px) and (orientation: portrait) {
  .gkm.gkm-touch .gkm-ui { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto auto minmax(0, 1fr) auto;
    grid-template-areas: "top" "main" "side" "credit"; row-gap: 10px; padding-top: max(12px, env(safe-area-inset-top)); }
  .gkm.gkm-touch .gkm-brand h1 { font-size: 22px; }
  .gkm.gkm-touch .gkm-hero h2 { font-size: 24px; }
  .gkm.gkm-touch .gkm-blurb { -webkit-line-clamp: 2; }
  .gkm.gkm-touch .gkm-card { flex-basis: 40%; }
  /* the missions row: one line of short buttons (the room goes to the start list) */
  .gkm.gkm-touch .gkm-strip .gkmm-eb small { display: none; }
  .gkm.gkm-touch .gkm-strip .gkmm-eb { min-height: 38px; padding: 5px 11px; }
  .gkm.gkm-touch .gkm-touch-note { display: block; margin: -4px 14px 8px; font-size: 12px; font-weight: 650; text-align: center; color: var(--gk-teal); }
}
@media (max-width: 380px) and (orientation: portrait) {
  .gkm.gkm-touch .gkm-sub { display: none; }
}
@media (max-width: 560px) and (orientation: portrait) and (max-height: 760px) {
  .gkm.gkm-touch .gkm-blurb { display: none; }
}
@media (max-width: 560px) and (orientation: portrait) and (max-height: 680px) {
  .gkm.gkm-touch .gkm-touch-note { display: none; }
}
`;
