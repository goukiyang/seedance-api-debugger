// Editorial placeholder artwork: crisp vector "design plates" drawn inline, so
// the feed, skill covers and sample assets read as real design work instead of
// blurred gradients. Original shapes only — no reference-site photos.

const serif = 'Georgia,"Times New Roman",serif';
const sans = 'Helvetica,Arial,"PingFang SC","Microsoft YaHei",sans-serif';

const label = (x, y, text, size, fill, opts = {}) => {
  const { family = sans, weight = 600, spacing = 0, anchor = 'start', opacity = 1 } = opts;
  const content = String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  return `<text x="${x}" y="${y}" font-family='${family}' font-size="${size}" font-weight="${weight}" letter-spacing="${spacing}" text-anchor="${anchor}" fill="${fill}" opacity="${opacity}">${content}</text>`;
};

const star4 = (x, y, r, fill, opacity = 1) =>
  `<path d="M${x} ${y - r} Q${x + r * 0.16} ${y - r * 0.16} ${x + r} ${y} Q${x + r * 0.16} ${y + r * 0.16} ${x} ${y + r} Q${x - r * 0.16} ${y + r * 0.16} ${x - r} ${y} Q${x - r * 0.16} ${y - r * 0.16} ${x} ${y - r}Z" fill="${fill}" opacity="${opacity}"/>`;

const sprig = (x, y, scale, color, rotate = 0) => `<g transform="translate(${x} ${y}) rotate(${rotate}) scale(${scale})">
  <path d="M0 0 Q6 -60 2 -128" stroke="${color}" stroke-width="5" fill="none" stroke-linecap="round"/>
  ${Array.from({ length: 9 }, (_, i) => {
    const t = i / 8;
    const py = -16 - t * 104;
    const len = 46 - t * 16;
    const side = i % 2 ? 1 : -1;
    return `<path d="M3 ${py} Q${side * (len * 0.6)} ${py - 8} ${side * len} ${py - 22} Q${side * (len * 0.5)} ${py + 6} 3 ${py + 2}Z" fill="${color}" opacity="${0.85 - t * 0.15}"/>`;
  }).join('')}
</g>`;

const plates = [
  // 0 — deep-green holiday brand plate
  () => `
    <defs>
      <linearGradient id="g0" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#0d2f26"/><stop offset="1" stop-color="#18483b"/>
      </linearGradient>
      <radialGradient id="r0" cx=".78" cy=".24" r=".55">
        <stop offset="0" stop-color="#c9a24b" stop-opacity=".5"/><stop offset="1" stop-color="#c9a24b" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="700" height="700" fill="url(#g0)"/>
    <rect width="700" height="700" fill="url(#r0)"/>
    <circle cx="540" cy="176" r="214" fill="none" stroke="#c9a24b" stroke-width="2" opacity=".45"/>
    <circle cx="540" cy="176" r="164" fill="none" stroke="#c9a24b" stroke-width="1" opacity=".3"/>
    ${[0, 1, 2].map((i) => `<line x1="${168 + i * 92}" y1="64" x2="${168 + i * 92}" y2="${104 + (i % 2) * 18}" stroke="#c9a24b" stroke-width="1.5" opacity=".55"/>
      <circle cx="${168 + i * 92}" cy="${122 + (i % 2) * 18}" r="${11 + i * 3}" fill="${i === 1 ? '#f4ead2' : '#b8332b'}"/>
      <circle cx="${168 + i * 92}" cy="${122 + (i % 2) * 18}" r="${11 + i * 3}" fill="none" stroke="#c9a24b" stroke-width="1.4" opacity=".8"/>`).join('')}
    ${label(56, 452, 'NOËL', 128, '#f6eed9', { family: serif, weight: 400, spacing: 2 })}
    <line x1="60" y1="486" x2="360" y2="486" stroke="#c9a24b" stroke-width="2"/>
    ${label(60, 528, 'MAISON  ·  HOLIDAY  2025', 19, '#d8bd7a', { spacing: 5, weight: 500 })}
    ${label(60, 566, 'Brand visual  /  packaging  /  campaign', 15, '#8fb3a4', { weight: 400, spacing: 1.4 })}
    <path d="M-30 620C170 544 452 686 730 566" fill="none" stroke="#c9a24b" stroke-width="24" opacity=".9"/>
    <path d="M-30 656C170 580 452 722 730 602" fill="none" stroke="#c9a24b" stroke-width="4" opacity=".55"/>
    ${star4(628, 470, 20, '#f4ead2', 0.9)}
    ${star4(92, 236, 12, '#c9a24b', 0.9)}
    <circle cx="352" cy="330" r="74" fill="#0b241e" stroke="#c9a24b" stroke-width="1.6"/>
    ${label(352, 352, 'N', 62, '#f4ead2', { family: serif, weight: 400, anchor: 'middle' })}
  `,

  // 1 — cream poster with a red arch
  () => `
    <rect width="700" height="700" fill="#f4ecdd"/>
    <rect x="26" y="26" width="648" height="648" fill="none" stroke="#c4b89f" stroke-width="1.5"/>
    <path d="M170 700V318A180 180 0 0 1 530 318V700Z" fill="#b0342b"/>
    <path d="M170 700V318A180 180 0 0 1 530 318V700Z" fill="none" stroke="#8f251f" stroke-width="1.5"/>
    ${label(350, 258, 'Merry', 78, '#f6eee0', { family: serif, weight: 400, anchor: 'middle' })}
    ${label(350, 344, 'Christmas', 78, '#f6eee0', { family: serif, weight: 400, anchor: 'middle', spacing: 1 })}
    <line x1="296" y1="384" x2="404" y2="384" stroke="#e6c98f" stroke-width="1.5"/>
    ${label(350, 420, '2025', 22, '#e6c98f', { spacing: 7, anchor: 'middle', weight: 500 })}
    ${label(350, 522, 'Open house', 25, '#f6eee0', { family: serif, weight: 400, anchor: 'middle' })}
    ${label(350, 556, 'DEC 24 · 18:00', 15, '#e6c98f', { spacing: 4, anchor: 'middle', weight: 500 })}
    ${star4(350, 106, 20, '#b0342b')}
    ${star4(350, 106, 8, '#f4ecdd')}
    ${sprig(596, 640, 0.9, '#2f5342', 18)}
    ${sprig(104, 650, 0.75, '#2f5342', -14)}
    ${label(56, 88, 'WINTER  /  N° 24', 13, '#8e836d', { spacing: 3 })}
    ${label(644, 88, 'A2', 13, '#8e836d', { anchor: 'end', spacing: 2 })}
  `,

  // 2 — amber campaign with bottle and gift
  () => `
    <defs>
      <radialGradient id="g2" cx=".5" cy=".34" r=".78">
        <stop offset="0" stop-color="#f7d59a"/><stop offset="1" stop-color="#c9822d"/>
      </radialGradient>
    </defs>
    <rect width="700" height="700" fill="url(#g2)"/>
    <circle cx="350" cy="290" r="212" fill="#f8ead0" opacity=".55"/>
    <circle cx="350" cy="290" r="212" fill="none" stroke="#a9631c" stroke-width="1.5" opacity=".45"/>
    ${label(52, 76, 'HOLIDAY EDITION', 14, '#5d3413', { spacing: 4 })}
    ${label(648, 76, 'No. 04', 14, '#5d3413', { spacing: 2, anchor: 'end' })}
    <rect x="300" y="356" width="106" height="228" rx="16" fill="#12352b"/>
    <rect x="333" y="290" width="40" height="76" fill="#12352b"/>
    <rect x="327" y="264" width="52" height="30" rx="6" fill="#c9a24b"/>
    <rect x="313" y="418" width="80" height="104" fill="#f6efdf"/>
    ${label(353, 452, 'GIFT', 15, '#12352b', { anchor: 'middle', spacing: 3, weight: 700 })}
    <line x1="325" y1="466" x2="381" y2="466" stroke="#b0342b" stroke-width="1.5"/>
    ${star4(353, 496, 12, '#b0342b')}
    <rect x="108" y="470" width="132" height="132" fill="#9c2a22"/>
    <rect x="164" y="470" width="20" height="132" fill="#f6efdf"/>
    <rect x="108" y="524" width="132" height="20" fill="#f6efdf"/>
    <path d="M174 470C152 432 116 438 126 466C132 484 156 476 174 470ZM174 470C196 432 232 438 222 466C216 484 192 476 174 470Z" fill="#f6efdf"/>
    ${sprig(602, 668, 1.05, '#1d3f30', 8)}
    ${label(52, 664, 'SEASONAL SET', 13, '#5d3413', { spacing: 4, weight: 600 })}
  `,

  // 3 — 2×2 social kit cards
  () => `
    <rect width="700" height="700" fill="#efe8dc"/>
    ${label(34, 46, 'SOCIAL KIT', 13, '#8d8168', { spacing: 3 })}
    ${label(666, 46, '4 ASSETS', 13, '#8d8168', { spacing: 3, anchor: 'end' })}
    ${[
      ['#fffdf8', 34, 66],
      ['#fbf6ea', 356, 66],
      ['#fdf8f0', 34, 372],
      ['#fffdf8', 356, 372],
    ].map(([fill, x, y]) => `<rect x="${x}" y="${y}" width="290" height="290" rx="14" fill="${fill}" stroke="#e2d9c6"/>`).join('')}

    <g transform="translate(179 210)">
      <path d="M0 -96 L62 -28 H38 L70 40 H30 L84 112 H-84 L-30 40 H-70 L-38 -28 H-62 Z" fill="#1c4436"/>
      <rect x="-14" y="112" width="28" height="26" fill="#5c3a20"/>
      ${star4(0, -118, 16, '#c9a24b')}
      ${[0, 1, 2].map((i) => `<circle cx="${-56 + i * 56}" cy="${150 - (i % 2) * 16}" r="6" fill="${['#b0342b', '#c9a24b', '#f6efdf'][i]}"/>`).join('')}
    </g>

    <g transform="translate(501 212)">
      <rect x="-88" y="-58" width="176" height="146" fill="#b0342b"/>
      <rect x="-14" y="-58" width="28" height="146" fill="#f6efdf"/>
      <rect x="-88" y="4" width="176" height="26" fill="#f6efdf"/>
      <path d="M0 -58C-34 -104 -84 -96 -70 -62C-58 -34 -20 -48 0 -58ZM0 -58C34 -104 84 -96 70 -62C58 -34 20 -48 0 -58Z" fill="#f6efdf"/>
      ${label(0, 128, 'GIFT SET', 13, '#8d2a22', { anchor: 'middle', spacing: 3 })}
    </g>

    <g transform="translate(179 470)">
      <circle r="96" fill="none" stroke="#2f5342" stroke-width="16"/>
      ${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
        const a = (i * Math.PI) / 4;
        return `<ellipse cx="${Math.cos(a) * 96}" cy="${Math.sin(a) * 96}" rx="20" ry="12" transform="rotate(${(a * 180) / Math.PI} ${Math.cos(a) * 96} ${Math.sin(a) * 96})" fill="${i % 2 ? '#2f5342' : '#3f6b56'}"/>
        <circle cx="${Math.cos(a + 0.4) * 96}" cy="${Math.sin(a + 0.4) * 96}" r="6" fill="#b0342b"/>`;
      }).join('')}
      ${label(0, 10, 'JOY', 30, '#2f5342', { family: serif, weight: 400, anchor: 'middle', spacing: 3 })}
    </g>

    <g transform="translate(501 470)">
      <rect x="-96" y="-104" width="192" height="208" fill="#1c1c1c"/>
      ${label(0, 74, '25', 168, '#f4ead2', { family: serif, weight: 400, anchor: 'middle' })}
      ${label(0, 116, 'DECEMBER', 13, '#c9a24b', { anchor: 'middle', spacing: 5 })}
      ${star4(0, -128, 14, '#f4ead2')}
    </g>
  `,

  // 4 — rose social set, three vertical cards
  () => `
    <rect width="700" height="700" fill="#f6d9d4"/>
    <circle cx="350" cy="128" r="150" fill="#e8a49c" opacity=".55"/>
    ${label(350, 74, 'HOLIDAY SOCIAL', 22, '#7d2f2b', { family: serif, weight: 400, anchor: 'middle', spacing: 2 })}
    ${[0, 1, 2].map((i) => {
      const x = 66 + i * 196;
      const y = 196 + (i === 1 ? 0 : 22);
      const tone = ['#b8473f', '#3f6b56', '#a8803a'][i];
      return `<g transform="translate(${x} ${y})">
        <rect width="174" height="330" rx="14" fill="#fffaf4" stroke="#e9c7c1"/>
        <rect x="0" y="0" width="174" height="196" rx="14" fill="${['#f3e6d6', '#e7efe6', '#f6e7d8'][i]}"/>
        <circle cx="87" cy="98" r="62" fill="none" stroke="${tone}" stroke-width="8"/>
        ${[0, 1, 2, 3, 4, 5].map((k) => {
          const a = (k * Math.PI) / 3;
          return `<ellipse cx="${87 + Math.cos(a) * 62}" cy="${98 + Math.sin(a) * 62}" rx="13" ry="8" transform="rotate(${(a * 180) / Math.PI} ${87 + Math.cos(a) * 62} ${98 + Math.sin(a) * 62})" fill="${tone}"/>`;
        }).join('')}
        ${label(87, 108, ['25', '★', 'NY'][i], 40, tone, { family: serif, weight: 400, anchor: 'middle' })}
        ${label(18, 238, ['Holiday sale', 'Gift guide', 'New year'][i], 14, '#5c3a36', { weight: 700 })}
        <rect x="18" y="252" width="120" height="7" rx="3.5" fill="#d9b9b3"/>
        <rect x="18" y="268" width="86" height="7" rx="3.5" fill="#e7cfca"/>
        <rect x="18" y="296" width="76" height="22" rx="11" fill="${tone}"/>
        ${label(56, 311, 'SHOP', 10, '#fffaf4', { anchor: 'middle', spacing: 2 })}
      </g>`;
    }).join('')}
    ${label(66, 588, 'STORY  /  POST  /  BANNER', 12, '#8c4a45', { spacing: 3 })}
    ${label(634, 588, '2025', 12, '#8c4a45', { spacing: 3, anchor: 'end' })}
  `,

  // 5 — warm holiday portrait
  () => `
    <defs>
      <linearGradient id="g5" x1="0" y1="0" x2=".3" y2="1">
        <stop offset="0" stop-color="#e8c1a3"/><stop offset=".55" stop-color="#c98f74"/><stop offset="1" stop-color="#7d4a3b"/>
      </linearGradient>
      <radialGradient id="v5" cx=".5" cy=".44" r=".72">
        <stop offset=".55" stop-color="#2a1410" stop-opacity="0"/><stop offset="1" stop-color="#2a1410" stop-opacity=".34"/>
      </radialGradient>
    </defs>
    <rect width="700" height="700" fill="url(#g5)"/>
    <circle cx="486" cy="196" r="120" fill="#f6e3c4" opacity=".45"/>
    <path d="M118 700C118 548 240 470 350 470C460 470 582 548 582 700Z" fill="#2c2b33"/>
    <path d="M292 452H408V540C408 574 292 574 292 540Z" fill="#b98066"/>
    <path d="M228 700C248 618 296 580 350 580C404 580 452 618 472 700Z" fill="#efe6d6"/>
    <ellipse cx="350" cy="300" rx="92" ry="108" fill="#c08a6e"/>
    <path d="M256 282C256 216 296 186 350 186C404 186 444 216 444 282C420 256 396 244 350 244C304 244 280 256 256 282Z" fill="#8c3a2e"/>
    <path d="M246 286C246 272 260 262 276 268L424 274C440 274 452 286 452 300L446 318C424 306 396 300 350 300C304 300 276 306 254 318Z" fill="#a84434"/>
    <circle cx="350" cy="176" r="26" fill="#f4ead2"/>
    ${Array.from({ length: 26 }, (_, i) => {
      const x = 60 + ((i * 137) % 580);
      const y = 70 + ((i * 211) % 560);
      return `<circle cx="${x}" cy="${y}" r="${1.4 + (i % 3)}" fill="#fff6e6" opacity="${0.35 + (i % 4) * 0.15}"/>`;
    }).join('')}
    <rect width="700" height="700" fill="url(#v5)"/>
    ${label(56, 76, 'PORTRAIT  /  WINTER', 12, '#5a2d22', { spacing: 3, weight: 600 })}
    ${label(56, 664, 'Soft light, warm skin, quiet mood.', 13, '#f1ddc4', { weight: 400, opacity: 0.85 })}
  `,

  // 6 — invitation card with wreath
  () => `
    <rect width="700" height="700" fill="#e9e2d3"/>
    <rect x="140" y="120" width="420" height="500" rx="6" fill="#c9bda6" opacity=".5"/>
    <g transform="rotate(-3 350 350)">
      <rect x="132" y="102" width="420" height="500" rx="6" fill="#fdfaf1"/>
      <rect x="148" y="118" width="388" height="468" fill="none" stroke="#d6c9ad" stroke-width="1.5"/>
      <rect x="156" y="126" width="372" height="452" fill="none" stroke="#d6c9ad" stroke-width="0.8"/>
      <g transform="translate(342 322)">
        <circle r="112" fill="none" stroke="#2f5342" stroke-width="1" opacity=".35"/>
        ${Array.from({ length: 22 }, (_, i) => {
          const a = (i * Math.PI * 2) / 22;
          const x = Math.cos(a) * 112;
          const y = Math.sin(a) * 112;
          const leaf = i % 2 === 0 ? '#3f6b56' : '#2f5342';
          return `<ellipse cx="${x}" cy="${y}" rx="17" ry="9" transform="rotate(${(a * 180) / Math.PI} ${x} ${y})" fill="${leaf}"/>
          <circle cx="${Math.cos(a + 0.12) * 122}" cy="${Math.sin(a + 0.12) * 122}" r="4.5" fill="${i % 4 === 0 ? '#b0342b' : '#c9a24b'}"/>`;
        }).join('')}
        ${label(0, 16, 'A & J', 52, '#2f2a24', { family: serif, weight: 400, anchor: 'middle' })}
        <line x1="-42" y1="36" x2="42" y2="36" stroke="#c9a24b" stroke-width="1.4"/>
      </g>
      ${label(342, 486, 'YOU ARE INVITED', 13, '#5f5545', { anchor: 'middle', spacing: 4, weight: 600 })}
      ${label(342, 520, 'DEC 24 · 2025 · 18:00', 12, '#8a7c63', { anchor: 'middle', spacing: 2 })}
      ${label(342, 552, 'The Garden House', 15, '#2f5342', { family: serif, weight: 400, anchor: 'middle' })}
    </g>
    ${sprig(596, 680, 0.8, '#2f5342', 24)}
    ${label(40, 56, 'INVITATION', 11, '#8a7c63', { spacing: 3 })}
  `,

  // 7 — mobile app visual direction
  () => `
    <rect width="700" height="700" fill="#15171d"/>
    <rect x="60" y="60" width="580" height="580" fill="none" stroke="#272b34"/>
    ${label(78, 92, 'APP  /  UI', 11, '#7f8796', { spacing: 3 })}
    ${label(622, 92, '01 — DIRECTION', 11, '#7f8796', { spacing: 3, anchor: 'end' })}
    ${[0, 1].map((i) => {
      const x = i ? 388 : 122;
      const y = i ? 154 : 104;
      const accent = i ? '#c7ee4a' : '#f0b95e';
      return `<g transform="translate(${x} ${y})">
        <rect width="196" height="430" rx="30" fill="#0b0d11" stroke="#333845" stroke-width="2"/>
        <rect x="10" y="10" width="176" height="410" rx="22" fill="#191c23"/>
        <rect x="72" y="18" width="52" height="9" rx="4.5" fill="#0b0d11"/>
        <rect x="24" y="44" width="58" height="10" rx="5" fill="#3a3f4b"/>
        <rect x="148" y="42" width="24" height="24" rx="12" fill="#2a2e39"/>
        <rect x="24" y="70" width="148" height="132" rx="14" fill="${accent}"/>
        <path d="M36 178L74 132L104 160L132 126L164 172V190H36Z" fill="#0b0d11" opacity=".18"/>
        <rect x="24" y="214" width="104" height="12" rx="6" fill="#e8eaee"/>
        <rect x="24" y="234" width="148" height="8" rx="4" fill="#4a4f5c"/>
        <rect x="24" y="248" width="118" height="8" rx="4" fill="#3a3f4b"/>
        <rect x="24" y="274" width="70" height="24" rx="12" fill="${accent}"/>
        <rect x="24" y="316" width="148" height="54" rx="12" fill="#22262f"/>
        <circle cx="46" cy="343" r="12" fill="${accent}" opacity=".8"/>
        <rect x="68" y="336" width="70" height="7" rx="3.5" fill="#5a6070"/>
        <rect x="68" y="349" width="48" height="6" rx="3" fill="#3a3f4b"/>
        <rect x="24" y="388" width="148" height="22" rx="11" fill="#2a2e39"/>
        ${[0, 1, 2, 3].map((k) => `<circle cx="${48 + k * 33}" cy="${399}" r="${k === 0 ? 5 : 4}" fill="${k === 0 ? accent : '#4a4f5c'}"/>`).join('')}
      </g>`;
    }).join('')}
    ${label(350, 646, 'design system  ·  screens  ·  components', 13, '#6d7484', { anchor: 'middle', spacing: 1.5 })}
    <circle cx="592" cy="112" r="9" fill="#c7ee4a"/>
  `,

  // 8 — birthday album, violet and vinyl
  () => `
    <defs>
      <linearGradient id="g8" x1="0" y1="0" x2=".7" y2="1">
        <stop offset="0" stop-color="#8a72e8"/><stop offset=".55" stop-color="#5a46b8"/><stop offset="1" stop-color="#241c4c"/>
      </linearGradient>
    </defs>
    <rect width="700" height="700" fill="url(#g8)"/>
    ${label(56, 92, 'HAPPY  BIRTHDAY', 15, '#efe9ff', { spacing: 5, weight: 500 })}
    ${label(56, 176, 'B-DAY', 96, '#f6f1ff', { family: serif, weight: 400, spacing: 2 })}
    ${label(58, 208, 'the album  ·  side A', 13, '#c8bcf6', { weight: 400, spacing: 2 })}
    <circle cx="368" cy="418" r="196" fill="#14111f"/>
    ${[184, 160, 136, 112, 88].map((r) => `<circle cx="368" cy="418" r="${r}" fill="none" stroke="#3b3557" stroke-width="1"/>`).join('')}
    <circle cx="368" cy="418" r="66" fill="#f0e7ff"/>
    ${label(368, 410, 'B', 44, '#5a46b8', { family: serif, weight: 400, anchor: 'middle' })}
    ${label(368, 434, 'DAY', 12, '#5a46b8', { anchor: 'middle', spacing: 2 })}
    ${star4(590, 214, 18, '#f6f1ff', 0.9)}
    ${star4(612, 330, 10, '#c7ee4a', 0.95)}
    ${star4(120, 560, 12, '#f6f1ff', 0.6)}
    <g transform="translate(56 320)">
      ${['01 first light', '02 sugar rush', '03 midnight cake'].map((line, i) => `<rect x="0" y="${i * 34}" width="196" height="26" rx="6" fill="#f6f1ff" opacity="${0.1 + i * 0.02}"/>
        ${label(12, i * 34 + 18, line, 11, '#e4dcff', { weight: 400, spacing: 1 })}`).join('')}
    </g>
    ${label(56, 656, 'LIMITED  ·  VINYL  EDITION', 12, '#c8bcf6', { spacing: 3 })}
  `,

  // 9 — gemstone engraving
  () => `
    <defs>
      <linearGradient id="g9" x1="0" y1="0" x2=".8" y2="1">
        <stop offset="0" stop-color="#cfe6e2"/><stop offset=".45" stop-color="#6fb0ab"/><stop offset="1" stop-color="#1d4a4c"/>
      </linearGradient>
    </defs>
    <rect width="700" height="700" fill="#0b1a25"/>
    <circle cx="350" cy="308" r="228" fill="none" stroke="#d5b36a" stroke-width="1" opacity=".5"/>
    <circle cx="350" cy="308" r="252" fill="none" stroke="#d5b36a" stroke-width="0.6" opacity=".28"/>
    <path d="M350 96L470 210L428 430L272 430L230 210Z" fill="url(#g9)"/>
    <path d="M350 96L470 210L350 268Z" fill="#e7f2ef" opacity=".55"/>
    <path d="M350 96L230 210L350 268Z" fill="#9ccfc9" opacity=".7"/>
    <path d="M350 268L470 210L428 430Z" fill="#2e6f70" opacity=".55"/>
    <path d="M350 268L230 210L272 430Z" fill="#3d8785" opacity=".6"/>
    <path d="M350 268L272 430L428 430Z" fill="#7bbdb8" opacity=".55"/>
    <path d="M350 96V268M230 210H470M272 430L350 268L428 430" stroke="#0b1a25" stroke-width="1.2" opacity=".55" fill="none"/>
    ${label(350, 508, 'FACET', 54, '#f2e6cd', { family: serif, weight: 400, anchor: 'middle', spacing: 8 })}
    <line x1="286" y1="532" x2="414" y2="532" stroke="#d5b36a" stroke-width="1"/>
    ${label(350, 560, 'STONE  STUDY  07', 12, '#d5b36a', { anchor: 'middle', spacing: 4 })}
    ${label(56, 92, 'CARVED  /  GEM', 11, '#7f9aa2', { spacing: 3 })}
    ${label(644, 92, 'MMXXV', 11, '#7f9aa2', { spacing: 3, anchor: 'end' })}
    ${label(56, 648, 'light  ·  refraction  ·  shadow', 12, '#7f9aa2', { weight: 400 })}
  `,

  // 10 — design playbook grid
  () => `
    <rect width="700" height="700" fill="#f2eee4"/>
    ${label(34, 48, 'PLAYBOOK', 13, '#6e6552', { spacing: 3 })}
    ${label(666, 48, '12 WAYS', 13, '#6e6552', { spacing: 3, anchor: 'end' })}
    ${[
      ['#e3562f', 34, 70], ['#f5d9a6', 242, 70], ['#2f6b52', 450, 70],
      ['#7a63c9', 34, 278], ['#191919', 242, 278], ['#e8a6a0', 450, 278],
      ['#d99a3c', 34, 486], ['#6fb0ab', 242, 486], ['#d8d3c6', 450, 486],
    ].map(([fill, x, y]) => `<rect x="${x}" y="${y}" width="196" height="196" rx="4" fill="${fill}"/>`).join('')}
    <circle cx="132" cy="168" r="46" fill="#f7efdf"/>
    <path d="M242 168L340 168L291 96Z" fill="#b0342b"/>
    ${label(548, 190, 'A', 110, '#f6efdf', { family: serif, weight: 400, anchor: 'middle' })}
    <circle cx="132" cy="376" r="54" fill="none" stroke="#f0e7ff" stroke-width="10"/>
    ${label(340, 404, 'Bb', 118, '#f6efdf', { family: serif, weight: 400, anchor: 'middle' })}
    ${[0, 1, 2].map((i) => `<rect x="${76 + i * 30}" y="${524}" width="14" height="92" rx="7" fill="#8c3a2e"/>`).join('')}
    <path d="M242 584Q291 500 340 584T438 584" fill="none" stroke="#12352b" stroke-width="12"/>
    ${[0, 1, 2, 3].map((r) => [0, 1, 2, 3].map((c) => `<circle cx="${482 + c * 34}" cy="${524 + r * 34}" r="6" fill="#2f2a24" opacity="${0.9 - (r + c) * 0.06}"/>`).join('')).join('')}
    ${label(34, 668, 'SEEDREAM  ·  DESIGN  WAYS', 11, '#6e6552', { spacing: 3 })}
  `,

  // 11 — product film still
  () => `
    <defs>
      <radialGradient id="g11" cx=".5" cy=".3" r=".7">
        <stop offset="0" stop-color="#3a3a38"/><stop offset="1" stop-color="#0c0c0c"/>
      </radialGradient>
    </defs>
    <rect width="700" height="700" fill="url(#g11)"/>
    <rect x="28" y="28" width="644" height="644" fill="none" stroke="#e8dcc2" stroke-width="1" opacity=".4"/>
    <ellipse cx="350" cy="566" rx="214" ry="36" fill="#d9c9a8" opacity=".2"/>
    <rect x="272" y="548" width="156" height="22" rx="4" fill="#e8dcc2" opacity=".22"/>
    <circle cx="350" cy="246" r="150" fill="#f2e6cd" opacity=".07"/>
    <rect x="302" y="330" width="96" height="224" rx="14" fill="#16352c"/>
    <rect x="334" y="268" width="32" height="72" fill="#16352c"/>
    <rect x="328" y="246" width="44" height="26" rx="5" fill="#c9a24b"/>
    <rect x="314" y="398" width="72" height="92" fill="#e8dcc2" opacity=".92"/>
    ${label(350, 434, 'FORM', 17, '#16352c', { anchor: 'middle', spacing: 3, weight: 700 })}
    <line x1="326" y1="450" x2="374" y2="450" stroke="#b0342b" stroke-width="1.2"/>
    ${label(350, 470, 'No. 01', 11, '#16352c', { anchor: 'middle', spacing: 1 })}
    ${label(52, 96, 'CAMPAIGN  /  01', 12, '#cabfa6', { spacing: 3 })}
    <circle cx="628" cy="88" r="6" fill="#b0342b"/>
    ${label(644, 92, 'REC', 11, '#cabfa6', { spacing: 2, anchor: 'end' })}
    ${label(52, 610, 'THE OBJECT', 34, '#efe3ca', { family: serif, weight: 400, spacing: 3 })}
    ${label(52, 640, '00:12:04:18', 12, '#8d8677', { spacing: 2 })}
    ${label(644, 640, '35 MM', 12, '#8d8677', { spacing: 2, anchor: 'end' })}
  `,

  // 12 — white e-commerce hero
  () => `
    <rect width="700" height="700" fill="#f8f7f3"/>
    ${[140, 260, 380, 500].map((x) => `<line x1="${x}" y1="70" x2="${x}" y2="630" stroke="#e7e4dc" stroke-width="1"/>`).join('')}
    ${[180, 340, 500].map((y) => `<line x1="60" y1="${y}" x2="640" y2="${y}" stroke="#e7e4dc" stroke-width="1"/>`).join('')}
    <ellipse cx="350" cy="486" rx="150" ry="22" fill="#dcd8cd" opacity=".55"/>
    <rect x="250" y="268" width="200" height="208" rx="8" fill="#df5a2e"/>
    <rect x="250" y="268" width="200" height="44" fill="#c24a24"/>
    <path d="M250 312H450V316H250Z" fill="#f2e6cd" opacity=".4"/>
    ${label(350, 300, 'OBJECT', 22, '#f8f2e6', { anchor: 'middle', spacing: 4 })}
    ${label(350, 420, '04', 64, '#f6eee0', { family: serif, weight: 400, anchor: 'middle' })}
    <line x1="292" y1="444" x2="408" y2="444" stroke="#f2e6cd" stroke-width="1.2"/>
    ${label(350, 462, 'STUDIO SERIES', 10, '#f6eee0', { anchor: 'middle', spacing: 2 })}
    <circle cx="590" cy="132" r="46" fill="#191919"/>
    ${label(590, 139, '¥199', 17, '#f8f2e6', { anchor: 'middle' })}
    <rect x="88" y="96" width="66" height="24" rx="12" fill="#191919"/>
    ${label(121, 112, 'NEW', 11, '#f8f2e6', { anchor: 'middle', spacing: 2 })}
    ${label(60, 628, 'PRODUCT  /  MAIN  IMAGE', 11, '#9b968a', { spacing: 3 })}
    ${label(640, 628, '1:1', 11, '#9b968a', { anchor: 'end', spacing: 1 })}
  `,

  // 13 — detail page mock
  () => `
    <rect width="700" height="700" fill="#e9e4d9"/>
    <rect x="188" y="52" width="360" height="620" rx="8" fill="#cdc6b6" opacity=".45"/>
    <rect x="172" y="36" width="360" height="624" rx="8" fill="#fffdf8"/>
    <rect x="172" y="36" width="360" height="208" fill="#e8b45e"/>
    <rect x="306" y="132" width="76" height="112" rx="10" fill="#16352c"/>
    <rect x="328" y="100" width="32" height="40" fill="#16352c"/>
    <rect x="324" y="86" width="40" height="18" rx="4" fill="#c9a24b"/>
    ${label(196, 80, 'HOLIDAY', 10, '#7d4a1e', { spacing: 3 })}
    ${label(196, 282, 'Gift set  /  no. 04', 20, '#2b2620', { family: serif, weight: 400 })}
    <rect x="196" y="300" width="240" height="9" rx="4.5" fill="#3a352d"/>
    <rect x="196" y="320" width="286" height="7" rx="3.5" fill="#cfc9bc"/>
    <rect x="196" y="336" width="250" height="7" rx="3.5" fill="#cfc9bc"/>
    <rect x="196" y="352" width="268" height="7" rx="3.5" fill="#e0dbd0"/>
    ${[0, 1, 2].map((i) => `<rect x="${196 + i * 92}" y="382" width="76" height="76" rx="6" fill="${['#f2d9ac', '#e8c9c4', '#d9e3d6'][i]}"/>
      <circle cx="${234 + i * 92}" cy="420" r="18" fill="#fffdf8" opacity=".7"/>`).join('')}
    <rect x="196" y="486" width="312" height="1" fill="#e3ddd0"/>
    ${[['Material', 'Stoneware, matte glaze'], ['Size', '320 ml · 11 cm'], ['Care', 'Hand wash']].map(([k, v], i) => `${label(196, 518 + i * 26, k, 11, '#8a8375')}${label(508, 518 + i * 26, v, 11, '#3a352d', { anchor: 'end' })}`).join('')}
    <rect x="196" y="586" width="312" height="40" rx="20" fill="#191919"/>
    ${label(352, 611, 'ADD  TO  BAG', 12, '#fffdf8', { anchor: 'middle', spacing: 3 })}
    ${label(40, 72, 'TAOBAO', 12, '#8a8375', { spacing: 3 })}
    ${label(40, 92, 'DETAIL', 12, '#8a8375', { spacing: 3 })}
    ${label(660, 648, 'P. 01 / 03', 11, '#8a8375', { anchor: 'end', spacing: 2 })}
  `,
];

const cache = new Map();

export function artUri(variant = 0) {
  const key = Math.floor(Math.abs(Number(variant) || 0)) % plates.length;
  if (cache.has(key)) return cache.get(key);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="700" height="700" viewBox="0 0 700 700">${plates[key]()}</svg>`;
  const uri = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  cache.set(key, uri);
  return uri;
}

export function Art({ variant = 0, className = '', style, children }) {
  return (
    <div className={`art ${className}`} style={style} aria-hidden="true">
      <img className="art-img" src={artUri(variant)} alt="" />
      {children}
    </div>
  );
}
