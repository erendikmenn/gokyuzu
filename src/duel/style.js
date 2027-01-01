export const DUEL_CSS=`
.gd{--phosphor:#97ff9b;--chalk:#e5eee6;--amber:#ffcd73;--hot:#ff7957;--metal:#111d21;--line:#435357;--stroke:0 1px 2px #000,0 0 4px #00150a;
 position:fixed;inset:0;pointer-events:none;z-index:12;overflow:hidden;user-select:none;color:var(--chalk);font:500 14px/1.35 var(--gk-sans)}
.gd *{box-sizing:border-box}
.gd[hidden],.gd [hidden],body:has(.gd) .gkh-crash{display:none!important}
.gd button{color:inherit;font:600 13px var(--gk-mono);background:transparent;border:0;min-height:42px;padding:8px 15px;cursor:pointer;pointer-events:auto;touch-action:manipulation}
.gd button:focus-visible{outline:2px solid white;outline-offset:-2px}
@media(hover:hover){.gd button:enabled:hover{background-color:#ffffff21}}
.gd-flight{font:600 13px/1.18 var(--gk-mono);text-shadow:var(--stroke);text-transform:uppercase}
.gd-flight svg{display:block;fill:none;stroke:currentColor;stroke-width:1.65;stroke-linejoin:miter;filter:drop-shadow(0 1px 1px #00170c)}
.gd-score,.gd-event,.gd-count{position:absolute;left:50%;transform:translateX(-50%)}
.gd-score{top:52px;display:flex;gap:14px;align-items:center;color:var(--chalk);white-space:nowrap}
.gd-side{display:flex;gap:7px;align-items:center;font-size:11px;letter-spacing:.05em}
.gd-side strong{font-weight:500}
.gd-side span{--ink:var(--phosphor);width:88px;color:var(--ink);text-align:right;font-size:12px;padding-bottom:6px;position:relative}
.gd-foe span{--ink:var(--amber);text-align:left}
.gd-side span.gd-critical{--ink:var(--hot)}
.gd-side span::after{content:'';position:absolute;bottom:0;left:0;width:100%;height:4px;box-shadow:0 0 2px #000;background:linear-gradient(to right,var(--ink) var(--hp),#142328c9 var(--hp))}
.gd-me::after{transform:scaleX(-1)}
.gd-nose,.gd-mark,.gd-edge{position:absolute;left:0;top:0;will-change:transform;color:var(--phosphor)}
.gd-nose svg{width:20px;margin:-5px -10px}
.gd-nose.gd-aim svg{display:none}
.gd-nose.gd-aim::after{content:'';position:absolute;width:4px;height:4px;background:var(--phosphor);border-radius:50%;margin:-2px;box-shadow:0 0 3px #061108}
.gd button.gd-firing{color:var(--phosphor)}
.gd-mark{color:var(--chalk);--size:42px}
.gd-mark svg{width:var(--size);margin:calc(var(--size) * -.5);overflow:visible}
.gd-mark path{vector-effect:non-scaling-stroke}
.gd-mark .gd-acquire,.gd-mark .gd-track,.gd-mark .gd-seeker,.gd-in .gd-contact,.gd-active .gd-acquire{display:none}
.gd-in .gd-mark{color:var(--phosphor)}
.gd-in:not(.gd-active) .gd-acquire{display:block;transform:scale(var(--capture))}
.gd-active .gd-track,.gd-ready .gd-seeker{display:block}
.gd-mark span{position:absolute;top:0;transform:translateY(-50%);left:calc(var(--size) * .68);white-space:pre}
.gd-left span{left:auto;right:calc(var(--size) * .68);text-align:right}
.gd-edge b{position:absolute;width:22px;height:20px;margin:-10px -11px}
.gd-edge span{position:absolute;top:18px;white-space:nowrap;transform:translateX(-50%)}
.gd-threat{position:absolute;display:flex;align-items:center;gap:10px;left:21%;top:26%;color:var(--amber)}
.gd-threat svg{width:62px;flex:none}
.gd-threat .gd-vector{fill:currentColor}
.gd-threat b,.gd-threat span,.gd-threat em{display:block;white-space:pre}
.gd-threat b{font-size:15px;letter-spacing:.06em}
.gd-threat span{font-size:12px;margin:2px 0;color:var(--chalk)}
.gd-threat em{font:inherit;letter-spacing:.06em}
.gd-incoming{color:var(--hot)}
.gd-event{top:calc(50% + 88px);color:var(--phosphor);letter-spacing:.07em;white-space:nowrap}
.gd-event.lost{color:var(--hot)}
.gd-dock{display:flex;align-items:stretch;position:absolute;bottom:max(16px,env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);background:#0a1519cf;border-block:1px solid #bdc9c85c}
.gd-dock button{display:flex;align-items:center;justify-content:center;gap:8px;white-space:nowrap;font:600 12px var(--gk-mono);letter-spacing:.04em}
.gd-dock button+button{border-left:1px solid #abbcb536}
.gd-dock kbd{font:500 11px var(--gk-mono);color:#b9c8c6;letter-spacing:.02em}
.gd-dock kbd{text-transform:uppercase}
.gd button.gd-fire:enabled{color:var(--phosphor)}
.gd-dock button:disabled{cursor:default;color:#99aaa9}
.gd-dock span{color:var(--chalk)}
.gd button.gd-urgent{color:var(--amber);box-shadow:inset 0 -2px var(--amber)}
.gd-count{top:30%;font:600 46px var(--gk-mono);text-shadow:var(--stroke);color:var(--phosphor)}
.gd-cover{position:absolute;inset:0;display:grid;place-items:center;background:#080f1466;pointer-events:auto;padding:10px}
.gd-card{width:min(478px,94vw);max-height:94dvh;overflow:auto;padding:22px 24px;background:#101a1ef7;border:1px solid #637579;border-radius:3px;box-shadow:0 12px 32px #0004}
.gd-kicker{font:600 11px var(--gk-mono);letter-spacing:.08em;color:#aec1bd}
.gd-kicker span{float:right}
.gd-card h1{font:650 27px/1.16 var(--gk-sans);margin:15px 0 4px;letter-spacing:-.02em}
.gd-card p{color:#bacbc8;margin:0;font-size:14px}
.gd-match{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:16px;border-block:1px solid var(--line);margin:18px 0 12px;padding:9px 0;font:600 15px var(--gk-mono);text-transform:uppercase}
.gd-match b{color:var(--chalk);font-size:14px}.gd-match span{color:var(--phosphor)}.gd-match span:last-child{text-align:right;color:var(--amber)}
.gd-brief div{display:flex;align-items:baseline;gap:12px;padding:5px 0;color:var(--chalk);font:400 14px/1.4 var(--gk-sans)}
.gd-brief b{white-space:nowrap;min-width:94px;color:#aec1bd;font:600 13px var(--gk-mono)}
.gd-brief .gd-awards{flex-wrap:wrap;gap:12px;margin-top:7px}
.gd-awards span{font:600 12px var(--gk-mono);color:#b7cac4}.gd-awards .fresh{color:var(--amber)}
.gd-buttons{margin-top:18px;display:flex;gap:8px}
.gd-buttons button{border:1px solid var(--line);border-radius:2px}
.gd button.gd-play{margin-left:auto;color:#0b1912;background:#b5e0bf;border-color:#b5e0bf;min-width:34%}
.gd button.gd-play:hover{background:#d0f0d6}
@media(max-height:570px),(max-width:800px){
 .gd-flight,.gd-threat b{font-size:11px}.gd-score{top:44px;gap:9px}.gd-side{font-size:10px;gap:5px}.gd-side span{width:56px;font-size:10px}
 .gd-threat{gap:4px;left:15%;top:24%}.gd-threat svg{width:40px}.gd-threat span,.gd-threat em{font-size:10px}
 .gd-mark{--size:34px}.gd-event{top:66%;font-size:11px}
 .gd-dock button{font-size:11px;padding-inline:7px;gap:4px}
 .gd-dock kbd{font-size:10px}
 .gd-card{padding:14px 18px}.gd-card h1{font-size:22px;margin:7px 0 3px}.gd-card p{font-size:12px}
 .gd-match{margin:9px 0;padding:6px 0;font-size:13px}.gd-brief div{font-size:12px;padding:3px 0}
 .gd-buttons{margin-top:10px}.gd-count{font-size:36px}
}
body:has(.gd-touch) .gkx-stick em{top:10%;bottom:auto;transform:translateX(-50%)}
.gd-touch .gd-score{top:var(--gkx-top,60px)}
.gd-touch.gd-deck .gd-score{top:calc(var(--gkx-top,60px)*.5);transform:translate(-50%,-50%);gap:6px}
.gd-touch.gd-deck .gd-threat{top:var(--gkx-top,60px);left:calc(env(safe-area-inset-left) + 9px)}
.gd-touch .gd-dock{display:contents}
.gd-touch .gd-dock button{position:absolute;border:0}
.gd-touch .gd-dock button{padding:3px;display:flex;flex-direction:column;gap:3px;min-height:44px;min-width:44px;background:#0d1923c9;border:1px solid #c0d3ce50;border-radius:6px}
.gd-touch kbd{display:none}
.gd-touch .gd-gun,.gd-touch .gd-fire,.gd-touch .gd-flare{bottom:max(8px,var(--gkx-mid-b,0px),env(safe-area-inset-bottom));width:62px;height:54px}
.gd-touch .gd-gun{right:calc(100% - var(--gkx-mid-x,50%) + 37px)}
.gd-touch .gd-fire{left:calc(var(--gkx-mid-x,50%) - 31px)}
.gd-touch .gd-flare{left:calc(var(--gkx-mid-x,50%) + 37px)}
.gd-touch .gd-event{top:auto;bottom:calc(max(8px,var(--gkx-mid-b,0px),env(safe-area-inset-bottom)) + 63px)}
@media(max-width:710px){.gd-touch.gd-deck .gd-side strong{display:none}.gd-touch.gd-deck .gd-score{left:53%}}
@media(max-width:640px){.gd-threat{top:calc(var(--gkx-top,48px) + 22px);left:12%}}
@media(max-width:490px){.gd-dock kbd{display:none}.gd .gd-buttons button{font-size:12px;padding-inline:7px}.gd-card{padding-inline:13px}}
@media(max-height:355px) and (min-width:500px){
 .gd-card{width:min(614px,95vw);padding:10px 18px}.gd-card .gd-match{margin:7px 0}.gd-card .gd-brief div{padding:1px 0}
 .gd-card .gd-buttons{margin-top:8px}
}
`;
