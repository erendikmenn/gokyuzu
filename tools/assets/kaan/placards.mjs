// Original cockpit graphics. A single atlas carries the many small signs,
// embossed switch caps and bezels without one mesh or material per label.
import { svgPng } from '../lib/airframe.mjs';
import { panelGraphics, panelUV } from './panel-ink.mjs';

const labels = [
  'KAAN', 'GÖKYÜZÜ', 'TR • 01', 'SES', 'HARİTA', 'ROTA', 'PUSULA', 'SAAT',
  'UÇUŞ', 'KONUM', 'KAYIT', 'HAVA', 'YAKIT', 'MOTOR', 'GECE', 'IŞIK',
  'NAV', 'KABİN', 'TELSİZ', 'EKSEN', 'SİM', 'GÜÇ', 'GÖRÜŞ', 'GAZ',
  'SOL', 'SAĞ', 'HIZ', 'İRTİFA', 'İZ', 'EKRAN', 'ANA', 'YEDEK',
  'MFD', 'OTO', 'TAXI', 'FLAP', 'FREN', 'TEST', 'TRİM', 'AUX',
  'PANEL', 'TAKIM', 'RADYO', 'AYAR', 'AÇIK', 'KAPALI', 'MOD', 'YÖN',
];
const x0 = i => 256 * (i % 8);
const y0 = i => 120 * Math.floor(i / 8);

function graphic() {
  const artwork = labels.map((label, i) => {
    const size = Math.min(62, 327 / label.length);
    return `<g transform="translate(${x0(i)},${y0(i)})">
      <rect x="1" y="1" width="254" height="118" fill="#232b32"/>
      <rect x="9" y="14" width="238" height="91" rx="14" fill="#12191f" stroke="#4a5158" stroke-width="3"/>
      <path d="M20 18H236" stroke="#6d7675" stroke-width="2" opacity=".8"/>
      <text x="128" y="${60 + .354 * size}" font-size="${size}" fill="${i === 2 || i === 39 ? '#edbd71' : '#e2e5dc'}">${label}</text>
    </g>`;
  }).join('');
  const stripe = Array.from({ length: 20 }, (_, i) => `<path d="M${i * 56 - 61} 760h28l-64 166h-28Z" fill="#d7a32b"/>`).join('');
  const star = Array.from({ length: 10 }, (_, i) => {
    const r = i % 2 ? 9 : 22, a = i * Math.PI / 5;
    return (i ? 'L' : 'M') + (1469 + r * Math.cos(a)) + ' ' + (857 + r * Math.sin(a));
  }).join('');
  const marks = Array.from({ length: 25 }, (_, i) => {
    const angle = (i - 12) * 10;
    return `<g transform="rotate(${angle} 1880 863)">
      <path d="M1880 742v${i % 4 ? 12 : 25}" fill="none" stroke="#ced4d0" stroke-width="${i % 4 ? 3 : 6}"/>
    </g>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="2048" height="2048" font-family="sans-serif" font-weight="bold" text-anchor="middle">
    <rect width="2048" height="2048" fill="#202830"/>${artwork}
    ${stripe}
    <rect x="1062" y="754" width="560" height="225" rx="13" fill="#242c31" stroke="#697078" stroke-width="4"/>
    <rect x="1323" y="777" width="230" height="156" rx="3" fill="#b52237"/>
    <circle cx="1411" cy="857" r="43" fill="#fff"/>
    <circle cx="1424" cy="857" r="35" fill="#b52237"/>
    <path d="${star}Z" fill="#fff"/>
    <text x="1198" y="857" font-size="72" fill="#eef3f7">KAAN</text>
    <text x="1198" y="906" font-size="36" fill="#a7b7c0">GÖKYÜZÜ</text>
    ${marks}
    <path d="M1874 882L1880 818L1886 882Z" fill="#ffca70"/>
    <circle cx="1880" cy="883" r="12" fill="#bbc7ca"/>
    <text x="1880" y="955" font-size="32" fill="#baebd4">KABİN</text>
    ${panelGraphics()}
  </svg>`;
}

export async function placards(a) {
  a.paint('placards', { texture: await svgPng(graphic()), rough: .74, metal: .04 });
  const custom = {
    ...panelUV,
    stripes: [12, 776, 268, 124],
    nameplate: [1058, 748, 574, 240],
    dial: [1745, 730, 270, 270],
  };
  return (part, tag, corners) => {
    const i = labels.indexOf(tag);
    if (i < 0 && !custom[tag]) throw new Error('Unknown cockpit tag ' + tag);
    const [x, y, w, h] = custom[tag] || [x0(i) + 3, y0(i) + 4, 250, 112];
    const uv = (u, v) => [(x + u * w) / 2048, (y + v * h) / 2048];
    a.quad(part, 'placards', '#fff', corners, { uv: [uv(0, 1), uv(1, 1), uv(1, 0), uv(0, 0)] });
  };
}
