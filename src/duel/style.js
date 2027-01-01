export const DUEL_CSS=`
.gd{--blue:#78ffad;--red:#ffad74;--panel:rgba(5,17,22,.89);position:fixed;inset:0;pointer-events:none;z-index:12;overflow:hidden;user-select:none;color:white;font:600 14px/1.3 var(--gk-sans)}
.gd *{box-sizing:border-box}.gd[hidden],.gd [hidden],body:has(.gd) .gkh-crash{display:none!important}
.gd button{color:white;background:#1a283a;border:1px solid #9bb0ca44;border-radius:11px;min-height:42px;padding:9px 18px;font:700 15px var(--gk-sans);cursor:pointer;pointer-events:auto;touch-action:manipulation}
.gd button:hover,.gd button:focus-visible{outline:2px solid white;outline-offset:2px}
.gd-score,.gd-status,.gd-event,.gd-threat{position:absolute;left:50%;transform:translateX(-50%);background:var(--panel);border:1px solid #aac4e638;border-radius:4px;text-align:center;box-shadow:0 2px 8px #03132230}
.gd-score{top:59px;display:flex;align-items:center;gap:13px;padding:7px 15px}
.gd-side{width:110px;display:flex;align-items:center;justify-content:space-between;gap:12px;color:var(--blue)}
.gd-foe{color:var(--red)}.gd-side strong{font-size:12px;text-transform:uppercase;letter-spacing:.7px}
.gd-side span{font:700 18px/1 var(--gk-mono)}
.gd-time{width:89px;border-inline:1px solid #49617c}
.gd-time small{display:block;font:650 9px var(--gk-sans);letter-spacing:1.25px;color:#b2c6d8}
.gd-time b{display:block;font:700 17px/1.1 var(--gk-mono)}
.gd-gate,.gd-mark,.gd-edge,.gd-hit{position:absolute;top:0;left:0;will-change:transform}
.gd-gate{color:#b9ffd188;width:200px;height:200px;margin:-100px;filter:drop-shadow(0 1px 1px #10203180)}
.gd-in .gd-gate,.gd-in .gd-mark{color:var(--blue)}
.gd-active .gd-gate{color:#a9fdeb}
.gd-mark{color:var(--red);filter:drop-shadow(0 1px 1px #000b)}
.gd-mark i{display:block;position:absolute;width:38px;height:38px;margin:-19px;border:2px dashed currentColor;box-shadow:0 0 0 1px #080f23aa,inset 0 0 0 1px #080f2377}
.gd-active .gd-mark i{border-style:solid}
.gd-active .gd-mark i::before,.gd-active .gd-mark i::after{content:'';position:absolute;top:50%;width:7px;height:2px;background:currentColor}
.gd-active .gd-mark i::before{right:100%}.gd-active .gd-mark i::after{left:100%}
.gd-mark span,.gd-edge span{position:absolute;white-space:nowrap;left:0;top:-51px;transform:translateX(-50%);border-radius:5px;padding:4px 7px;background:var(--panel);font:700 12px var(--gk-mono)}
.gd-edge b{display:block;font:800 32px/32px var(--gk-mono);color:var(--red);text-shadow:0 1px 4px #070b12;position:absolute;width:32px;text-align:center;margin:-16px}
.gd-edge span{top:24px}
.gd .gd-below span{top:29px}
.gd-threat{top:125px;color:#ffd1b6;background:#552616eb;width:218px;padding:8px;font-size:12px;letter-spacing:.7px}
.gd-threat b,.gd-threat span{display:block}.gd-threat span{font:600 12px var(--gk-mono)}
.gd-incoming{background:#7e1714f5;border-color:#ffcdb8;color:white}
.gd-threat i,.gd-status i{display:block;background:var(--red);height:4px;border-radius:3px;transform-origin:left}
.gd-threat i{margin-top:5px}
.gd-dock{position:absolute;bottom:max(18px,env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);width:380px;display:flex;gap:6px;align-items:center}
.gd-status{position:relative;left:auto;transform:none;flex:1;padding:8px 10px;min-width:0}
.gd-status>div{margin:5px 0;background:#58657578}.gd-status i{background:var(--blue)}
.gd-status small{display:block;color:#cad9ea;font:600 11px var(--gk-mono)}.gd-status strong{font-size:14px}
.gd-in .gd-status strong{color:var(--blue)}
.gd-flight button{min-width:90px;height:60px;background:var(--panel);border-color:#a9c9cd80;font:700 13px/1.2 var(--gk-mono);padding:5px 8px;border-radius:5px}
.gd-flight button span,.gd-flight kbd{display:block;font:600 11px/1.3 var(--gk-mono);color:#c5d6de}
.gd button.gd-radar{position:absolute;bottom:max(19px,env(safe-area-inset-bottom));right:calc(50% + 197px)}
.gd button.gd-radar[aria-pressed=true],.gd button.gd-fire:enabled{color:var(--blue);background:#09291ff0;border-color:var(--blue)}
.gd button.gd-fire:disabled,.gd button.gd-flare:disabled{color:#aab9c0;border-color:#adc4d94d;cursor:default}
.gd button.gd-urgent{color:#2f1806;background:#ffad68;border-color:white}
.gd button.gd-urgent span,.gd button.gd-urgent kbd{color:inherit}
.gd-risk{position:absolute;inset:0;box-shadow:inset 0 0 52px #fc7034cc;pointer-events:none;will-change:opacity}
.gd-hit{color:var(--blue);width:62px;height:62px;margin:-31px;border:2px solid;border-radius:50%;box-shadow:0 0 12px #60efcd88}
.gd-event{bottom:18%;color:var(--blue);font:800 21px var(--gk-display);padding:8px 18px;border-radius:12px}
.gd .lost{color:var(--red)}
.gd-count{position:absolute;left:50%;top:29%;transform:translate(-50%,-50%);font:800 82px var(--gk-display);text-shadow:0 3px 16px #0e2039}
.gd-cover{position:absolute;inset:0;display:grid;place-items:center;background:#050f1f87;pointer-events:auto;padding:12px}
.gd-card{width:min(445px,94vw);max-height:94dvh;overflow:auto;padding:26px;border:1px solid #577189;border-radius:19px;background:linear-gradient(155deg,#1a334c 0,#0d192a 42%,#091423 100%);box-shadow:0 16px 65px #0008}
.gd-kicker{font:750 11px var(--gk-mono);color:var(--blue);letter-spacing:2px}
.gd-kicker span{float:right;color:#b4cada}
.gd-card h1{font:800 33px/1.1 var(--gk-display);letter-spacing:-1px;margin:10px 0 5px}.gd-card p{color:#b8cbdc;margin:0;font-size:14px}
.gd-match{display:grid;grid-template-columns:1fr 96px 1fr;align-items:center;gap:6px;text-align:center;border-radius:11px;background:#070f1ab5;margin:21px 0;padding:12px 6px}
.gd-match b{font:800 26px var(--gk-display)}.gd-match span{color:var(--blue);font-size:16px}.gd-match span:last-child{color:var(--red)}
.gd-brief div{display:flex;align-items:baseline;gap:15px;padding:5px 0;font-weight:450;color:#d6e4f1;font-size:14px}
.gd-brief b{white-space:nowrap;min-width:79px;color:white;font:650 13px var(--gk-mono)}
.gd-buttons{margin-top:22px;display:flex;gap:10px}
.gd-buttons .gd-new{font-size:13px;padding-inline:10px}

.gd-brief .gd-awards{flex-wrap:wrap;gap:5px;margin-top:7px}
.gd-awards span{font:650 12px var(--gk-sans);color:#b7e6df;border-radius:7px;padding:5px 9px;background:#254141}
.gd-awards .fresh{background:#543b20;color:#ffdc96}
.gd button.gd-play{flex:1;padding:14px;background:linear-gradient(105deg,#ff7446,#ffad5a);color:#141b27;font-weight:820}
@media(max-height:570px),(max-width:800px){
.gd-score{top:48px;gap:7px;padding:4px 9px}.gd-side{width:88px;gap:5px}.gd-side strong{font-size:10.5px}.gd-side span{font-size:14px}.gd-time{width:64px}.gd-time b{font-size:14px}.gd-time small{display:none}
.gd-threat{top:85px;font-size:10px;padding:5px;max-width:182px}.gd-dock{width:min(54vw,304px);bottom:max(9px,env(safe-area-inset-bottom))}.gd-status{padding:6px 9px}.gd-status small{display:none}
.gd-status strong{font-size:12px}.gd-status>div{margin:4px 0 0}.gd-event{bottom:16%;font-size:14px}
.gd button.gd-radar{right:calc(50% + min(27vw,152px) + 6px);bottom:max(9px,env(safe-area-inset-bottom))}
.gd-flight button{font-size:12px;min-width:61px;height:51px;padding:3px}
.gd-mark i{width:29px;height:29px;margin:-14px}.gd-mark span,.gd-edge span{font-size:10px;top:-41px}.gd-edge span{top:24px}
.gd-card{padding:15px 21px}.gd-kicker{font-size:10px}.gd-card h1{font-size:25px;margin:4px 0}.gd-card p{font-size:12px}
.gd-match{padding:5px;margin:10px 0}.gd-match b{font-size:20px}.gd-brief div{font-size:12px;padding:3px}.gd-buttons{margin-top:12px}.gd button.gd-play{padding:9px}.gd-count{font-size:55px}
}
.gd-touch kbd{display:none}
.gd-touch button.gd-radar{left:var(--gkx-slot-l,10px);top:var(--gkx-slot-t,10px);bottom:auto;right:auto;min-width:46px;min-height:42px;
 width:var(--gkx-slot-s,48px);height:var(--gkx-slot-s,48px);text-transform:uppercase;font-size:10px;font-weight:800;padding:3px;line-height:1.15}
.gd-touch .gd-score{top:var(--gkx-top,60px)}
.gd-touch.gd-deck .gd-score{top:calc(var(--gkx-top,60px) * .5);transform:translate(-50%,-50%);gap:6px;padding:6px 9px}
.gd-touch.gd-deck .gd-threat{top:var(--gkx-top,60px);left:calc(env(safe-area-inset-left) + 9px);transform:none;width:clamp(92px,calc(50vw - 245px),160px);font-size:10px;line-height:1.2}
@media(max-width:800px){
 .gd-touch.gd-deck .gd-side{width:59px}
 .gd-touch.gd-deck .gd-side strong{font-size:9px}
}
@media(max-width:710px){
 .gd-touch.gd-deck .gd-score{left:53%;gap:4px}
 .gd-touch.gd-deck .gd-side{width:38px;justify-content:center}
 .gd-touch.gd-deck .gd-side strong{display:none}
}
.gd-touch .gd-threat{top:calc(var(--gkx-top,60px) + 53px)}
.gd-touch .gd-dock{width:min(332px,var(--gkx-mid-w,55vw));left:var(--gkx-mid-x,50%);bottom:max(8px,var(--gkx-mid-b,0px),env(safe-area-inset-bottom));justify-content:center}
.gd-touch .gd-status{padding:8px;max-width:195px}.gd-touch .gd-status small{display:none}
.gd-touch .gd-status strong{font-size:13px;line-height:1.1}
.gd-touch button.gd-fire,.gd-touch button.gd-flare{position:relative;left:auto;min-width:56px;width:58px;min-height:56px;height:56px;flex:none;gap:1px;flex-direction:column;border-radius:5px;font-size:12px;padding:3px 0}
.gd-touch .gd-event{bottom:calc(max(8px,var(--gkx-mid-b,0px),env(safe-area-inset-bottom)) + 61px);font-size:14px;padding:5px 11px;white-space:nowrap}
@media(max-height:570px),(max-width:800px){
 .gd-touch .gd-dock{gap:5px;max-width:278px}
 .gd-touch .gd-status{padding:5px 4px;max-width:166px;overflow-wrap:anywhere}.gd-touch .gd-status strong{font-size:12px}
 .gd-touch .gd-threat{top:calc(var(--gkx-top,60px) + 32px)}
 .gd-touch .gd-event{font-size:12px}
}
@media(max-width:400px){.gd-buttons{gap:6px}.gd .gd-buttons button{font-size:12px;padding-inline:7px}.gd-card{padding-inline:13px}}
@media(max-height:355px) and (min-width:500px){
  .gd-card{width:min(614px,95vw);padding:12px 18px}
  .gd-card .gd-match{margin:7px 0}.gd-card .gd-brief div{padding:1px 0}
  .gd-card .gd-buttons{margin-top:8px}
}
@media(max-width:640px){.gd-touch .gd-status{position:absolute;bottom:60px;width:126px}.gd-touch .gd-event{bottom:35%}}
@media(max-width:500px){.gd:not(.gd-touch) .gd-dock{width:68vw;left:60%}.gd:not(.gd-touch) button.gd-radar{left:4px;right:auto}}
html.gk-calm .gd-hit,html.gk-calm .gd-risk{display:none}
@media(prefers-reduced-motion:reduce){.gd-hit,.gd-risk{display:none}}
`;
