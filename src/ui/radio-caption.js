// Radio caption line: a short subtitle of each ATC transmission while it plays (src/audio/radio.js onCaption, wired by
// src/app/main.js through audio.onRadioCaption). Fast, run-together radio speech is hard to follow; the line shows who
// is talking ("ATC", "Siz" for the player's read-back, "Trafik" for the background) and the words in short ICAO form.
// It sits in the HUD root (hidden with the HUD), above the bottom controls, and never takes pointer events.

const CSS = `
.radio-cap{position:absolute;left:50%;bottom:calc(18% + env(safe-area-inset-bottom,0px));transform:translateX(-50%);
  max-width:min(720px,86vw);padding:6px 12px;border-radius:8px;background:rgba(8,12,18,.62);color:#e8eef5;
  font:500 13px/1.35 system-ui,-apple-system,"Segoe UI",sans-serif;letter-spacing:.01em;text-align:center;
  pointer-events:none;opacity:0;transition:opacity .25s ease;z-index:6;-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px)}
.radio-cap.on{opacity:1}
.radio-cap b{font-weight:700;margin-right:6px;color:#9fd3ff;font-size:11px;letter-spacing:.06em}
.radio-cap.you b{color:#a7f3c0}
.radio-cap.bg{opacity:0}.radio-cap.bg.on{opacity:.72}
.radio-cap.bg b{color:#c9d3de}
@media (prefers-reduced-motion:reduce){.radio-cap{transition:none}}
@media (max-width:640px){.radio-cap{font-size:12px;bottom:calc(24% + env(safe-area-inset-bottom,0px))}}
`;
const WHO = { atc: 'ATC', you: 'Siz', bg: 'Trafik' };

export function createRadioCaption(root, { visible = () => true } = {}) {
  if (!root || typeof document === 'undefined') return { show() {}, clear() {} };
  if (!document.getElementById('radio-cap-css')) {
    const st = document.createElement('style'); st.id = 'radio-cap-css'; st.textContent = CSS; document.head.appendChild(st);
  }
  const el = document.createElement('div');
  el.className = 'radio-cap';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  const who = document.createElement('b');
  const txt = document.createElement('span');
  el.append(who, txt);
  root.appendChild(el);
  let timer = 0;
  return {
    /** { who: 'atc' | 'you' | 'bg', text, dur (s), kind: 'player' | 'bg' }; null: clear (a transmission was cut) */
    show(c) {
      if (!c) { clearTimeout(timer); el.classList.remove('on'); return; }
      const { who: w = 'atc', text = '', dur = 3, kind = 'player' } = c;
      if (!text || !visible()) return;                      // (HUD off: no caption either)
      who.textContent = WHO[w] || WHO.atc;
      txt.textContent = text;
      el.classList.toggle('you', w === 'you');
      el.classList.toggle('bg', w === 'bg' || kind === 'bg');   // the background traffic, controller lines too: dimmed
      el.classList.add('on');
      clearTimeout(timer);
      timer = setTimeout(() => el.classList.remove('on'), Math.max(1500, dur * 1000 + 900));
    },
    clear() { clearTimeout(timer); el.classList.remove('on'); },
  };
}
