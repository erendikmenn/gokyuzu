// Handset landscape keeps the mode and aircraft on the left, the shared
// departure and primary action on the right. Narrow portrait stacks both.
import { INVITE_CSS } from './invite.js';

export const LOBBY_CSS = `
.gko-lobby{--mint:#80ecdc;--orange:#ffbc8d;--text:#c3d4e4;--rule:#304359;
  width:min(638px,94vw);max-width:none;max-height:94vh;max-height:94dvh;color-scheme:dark;
  color:#f4f8ff;margin:auto;padding:0;background:#0d1928;border:1px solid #496174;border-radius:22px;
  font:500 14px/1.4 var(--gk-sans);box-shadow:0 25px 120px #01040ed9;
  overflow:auto;overscroll-behavior:contain}
.gko-lobby::backdrop{background:rgba(3,10,21,.77)}
.gko-lobby *{box-sizing:border-box}
.gko-lobby [hidden]{display:none !important}
.gko-lobby :is(button,input,select):focus-visible{outline:3px solid #fff;outline-offset:2px}
.gko-lobby :is(button,select,input){touch-action:manipulation;font:inherit;color:inherit;
  border-radius:10px;border:1px solid #344c62;background:#15283a;padding:9px 12px;min-height:42px;max-width:100%}
.gko-lobby :is(button,select){cursor:pointer;font-weight:650}
.gko-lobby :is(button,select):not(:disabled):hover{background:#233e52;border-color:#608393}
.gko-lobby :disabled{opacity:.6;cursor:wait}
.gko-lobby-head{position:relative;isolation:isolate;overflow:hidden;padding:26px 27px 22px;
  background:linear-gradient(117deg,#183544,#133040 50%,#1a364a);
  border-bottom:1px solid #345363}
.gko-lobby-head svg{position:absolute;z-index:-1;right:0;top:0;width:60%;height:100%}
.gko-lobby-head h2{font:800 41px/1.12 var(--gk-display);letter-spacing:-1.6px;margin:6px 0 0;overflow-wrap:anywhere}
.gko-lobby-head .gko-x{padding:0;background:#0d1928cc;border-radius:50%;font:400 24px/1 var(--gk-sans);
  width:38px;min-height:38px;position:absolute;right:14px;top:13px}
.gko-lobby h3,.gko-lobby p,.gko-lobby fieldset{margin:0;padding:0;border:0;min-width:0}
.gko-label,.gko-lobby legend{display:block;color:#a0b8cc;font:700 11px/1.25 var(--gk-mono);letter-spacing:1.2px;padding:0;margin:0 0 7px}
.gko-lobby-head .gko-label{color:var(--mint);margin:0;letter-spacing:2px}
.gko-body{padding:21px 26px 25px}
.gko-body,.gko-edit,.gko-joined,.gko-zone,.gko-action{display:grid;grid-template-columns:minmax(0,1fr);gap:16px}
.gko-tabs,.gko-modes{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.gko-tabs{border-radius:13px;background:#09131f;border:1px solid #233548;gap:0;padding:4px}
.gko-tabs button{background:none;border-color:transparent;color:#a7bdcf;min-height:39px;padding:5px;font-weight:650}
.gko-tabs [aria-pressed=true]{background:#21394b;color:white;border-color:#3b546c;box-shadow:0 2px 5px #0002}
.gko-modes button{text-align:left;font-size:16px}
.gko-modes small{display:block;font-size:13px;line-height:1.2;margin-top:4px;font-weight:500;color:#becddd}
.gko-lobby .gko-modes [aria-pressed=true]{background:#143039;color:var(--mint);border-color:#59c8bf}
.gko-lobby .gko-modes [data-mode=tag][aria-pressed=true]{background:#32261f;color:var(--orange);border-color:#e3986a}
.gko-lobby .gko-explain{font-size:13px;color:var(--text);margin-top:8px}
.gko-plane{display:flex;gap:12px;align-items:center}
.gko-plane>img{display:block;border-radius:9px;width:22%;height:63px;object-fit:cover}
.gko-plane label{min-width:0;flex:1}
.gko-plane select,.gko-start select,.gko-route select{display:block;width:100%;text-overflow:ellipsis}
.gko-start{display:grid;grid-template-columns:1fr 2.2fr;gap:10px}
.gko-start label{min-width:0}
.gko-departure{display:none}
.gko-start .gko-label{display:flex;align-items:center;justify-content:space-between;gap:2px}
.gko-start .gko-label span{color:var(--orange);font-size:10px;letter-spacing:0}
.gko-code input{display:block;width:100%;background:#09131f;letter-spacing:2px;font:700 20px var(--gk-mono);
  text-transform:uppercase;color:var(--mint);user-select:text;-webkit-user-select:text}
.gko-code input[aria-invalid=true]{border-color:var(--orange)}
.gko-code input::placeholder{color:#7391ac}
.gko-action{gap:9px;align-self:end}
.gko-note{color:#aac2d7;font-size:13px;min-height:18px}
.gko-note[data-error]{color:#ffc19f}
.gko-lobby button.gko-primary{display:flex;align-items:center;justify-content:space-between;
  background:linear-gradient(100deg,#67e6d1,#9cf0d9);color:#082325;
  min-height:52px;padding:11px 18px;font:780 18px/1.12 var(--gk-display);border:0;border-radius:12px}
.gko-lobby button.gko-primary:not(:disabled):hover{background:#a2ffeb}
.gko-primary svg{width:23px;height:23px;flex:none}
.gko-summary{color:#bdcfe0;font-size:13px;line-height:1.4}
.gko-summary strong{display:block;color:white;font-size:18px;margin-bottom:3px}
.gko-seats{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}
.gko-pilot{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;padding:9px 11px;gap:2px 7px;
  border-radius:10px;background:#152638;border:1px solid #2b4256}
.gko-pilot b{color:var(--pilot)}
.gko-pilot small{color:var(--text);font-size:12px}
.gko-pilot span{font-size:12px;white-space:nowrap}
.gko-pilot b,.gko-pilot small{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gko-pilot span{grid-column:2;grid-row:1/3}
.gko-seats .gko-empty{border:1px dashed #486374;border-radius:10px;padding:12px;
  display:grid;place-items:center;text-align:center;color:#adc5d7;font-size:13px}
.gko-seat-head{display:flex;justify-content:space-between;gap:8px}
.gko-ping{letter-spacing:0;color:var(--mint)}
.gko-lobby button.gko-back{background:none;color:#b5cedf;border:none;padding:6px 14px;min-height:36px;justify-self:center}
${INVITE_CSS}
@media(max-width:510px) {
  .gko-lobby{border-radius:16px;width:95vw}
  .gko-lobby-head{padding:20px 14px 17px}
  .gko-lobby-head h2{font-size:31px;letter-spacing:-1px}
  .gko-lobby-head svg{width:49%;opacity:.75}
  .gko-lobby-head .gko-x{right:8px;top:8px}
  .gko-body{padding:15px 14px 18px}
  .gko-body,.gko-edit,.gko-joined,.gko-zone{gap:13px}
  .gko-start{grid-template-columns:1fr 1.45fr;gap:6px}
  .gko-lobby :is(button,select){padding-left:7px;padding-right:7px}
  .gko-modes button{font-size:14px}
  .gko-pilot{padding:7px}
  .gko-pilot span{grid-column:1;grid-row:3}
  .gko-pilot{grid-template-columns:minmax(0,1fr)}
  .gko-plane{gap:7px}
  .gko-lobby .gko-note{font-size:12px}
  .gko-lobby .gko-invite button{padding:5px}
}
@media(max-width:370px){
  .gko-invite input{flex:1 0 100%;letter-spacing:2px}
  .gko-invite button{flex:1 0 45%}
  .gko-lobby-head svg{opacity:.44}
  .gko-body,.gko-edit,.gko-joined,.gko-zone{gap:9px}
  .gko-lobby-head{padding:11px 13px}
  .gko-body{padding:9px 12px}
  .gko-lobby-head h2{font-size:26px}
}
@media(max-height:720px) and (min-width:511px){
  .gko-body,.gko-edit,.gko-joined,.gko-zone{gap:12px}
  .gko-lobby-head{padding:17px 25px}
  .gko-lobby-head h2{font-size:35px}
  .gko-body{padding:15px 24px}
}
@media(max-height:540px) and (min-width:550px){
  .gko-lobby{width:min(880px,95vw);max-height:96dvh;border-radius:14px}
  .gko-body{padding:10px 14px 12px;grid-template-columns:1fr 1fr;gap:9px 16px}
  .gko-lobby-head{display:flex;align-items:center;gap:14px;padding:11px 15px}
  .gko-lobby-head .gko-label{font-size:10px}
  .gko-lobby-head h2{font-size:23px;letter-spacing:-.6px;margin:0}
  .gko-lobby-head svg{width:34%}
  .gko-lobby-head .gko-x{width:33px;min-height:33px;right:7px;top:7px}
  .gko-edit:not([hidden]),.gko-joined:not([hidden]){display:contents}
  .gko-zone:first-child{grid-column:1;grid-row:1/3;align-self:start}
  .gko-zone{gap:8px}
  .gko-action{grid-column:2;gap:6px}
  .gko-start{grid-template-columns:1fr 1.4fr;gap:7px}
  .gko-departure{display:block;align-self:start;font-size:12px}
  .gko-zone:has(.gko-route:not([hidden])) .gko-departure{display:none}
  .gko-label,.gko-lobby legend{margin-bottom:4px;font-size:10px}
  .gko-lobby .gko-explain,.gko-lobby .gko-note{font-size:12px}
  .gko-lobby :is(button,select){font-size:13px;padding:7px;min-height:37px}
  .gko-modes small{font-size:12px}
  .gko-tabs button{min-height:33px}
  .gko-lobby button.gko-primary{min-height:44px;font-size:16px}
  .gko-pilot{padding:5px}
  .gko-pilot span{font-size:11px}
  .gko-pilot b{font-size:12px}
  .gko-seats{gap:5px;max-height:115px;overflow:auto}
}
`;
