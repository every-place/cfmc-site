// Corner artwork for the gift certificate (/gift). Each drawing is made for the
// certificate's upper-RIGHT corner (200 x 200 box, art hugging the top-right);
// the page mirrors it for the upper-left corner.
// Themes and their artwork samples: `themes[occasion].art` lists the samples, and
// `themes[occasion].pick` is the one used (sample 1, 2 or 3). Preview any sample with
// /gift?...&art=2 (for testing only).

const C = {
  berry: '#93174c', rose: '#e8557a', blush: '#fbe6ea', pink: '#f6b8c8', plum: '#5a0a33',
  lav: '#8e6bb8', lavSoft: '#c9b3e6', lavPale: '#e9def6', gold: '#d4a24c', goldSoft: '#f1d79a',
  green: '#3f7d4e', greenSoft: '#79a96f', sage: '#a9c49a', blue: '#7fa7d9', white: '#ffffff',
};

const svg = (body: string) =>
  `<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">${body}</svg>`;

// ---------- shared shapes ----------
const hollyLeaf = (x: number, y: number, rot: number, s = 1, fill = C.green) =>
  `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${s})"><path d="M0 0 Q7 -11 15 -7 Q19 -16 28 -9 Q34 -18 42 -9 Q51 -15 62 0 Q51 15 42 9 Q34 18 28 9 Q19 16 15 7 Q7 11 0 0Z" fill="${fill}"/><path d="M2 0 L58 0" stroke="#2c5c38" stroke-width="1.4" fill="none"/></g>`;
const berry = (x: number, y: number, r = 6) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${C.berry}"/><circle cx="${x - r * 0.35}" cy="${y - r * 0.35}" r="${r * 0.3}" fill="#fff" opacity=".55"/>`;
const ornament = (x: number, y: number, len: number, r: number, fill: string, band: string) =>
  `<line x1="${x}" y1="${y}" x2="${x}" y2="${y + len}" stroke="${C.gold}" stroke-width="1.5"/>` +
  `<rect x="${x - r * 0.3}" y="${y + len - 2}" width="${r * 0.6}" height="${r * 0.35}" rx="1.5" fill="${C.gold}"/>` +
  `<circle cx="${x}" cy="${y + len + r}" r="${r}" fill="${fill}"/>` +
  `<path d="M${x - r} ${y + len + r} Q${x} ${y + len + r + r * 0.45} ${x + r} ${y + len + r}" stroke="${band}" stroke-width="${r * 0.28}" fill="none"/>` +
  `<circle cx="${x - r * 0.38}" cy="${y + len + r * 0.6}" r="${r * 0.22}" fill="#fff" opacity=".6"/>`;
const snowflake = (x: number, y: number, r: number, color = C.lav) => {
  let arms = '';
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const ex = x + r * Math.cos(a), ey = y + r * Math.sin(a);
    const mx = x + r * 0.6 * Math.cos(a), my = y + r * 0.6 * Math.sin(a);
    const b1 = a + 0.6, b2 = a - 0.6;
    arms += `<line x1="${x}" y1="${y}" x2="${ex.toFixed(1)}" y2="${ey.toFixed(1)}"/>` +
      `<line x1="${mx.toFixed(1)}" y1="${my.toFixed(1)}" x2="${(mx + r * 0.3 * Math.cos(b1)).toFixed(1)}" y2="${(my + r * 0.3 * Math.sin(b1)).toFixed(1)}"/>` +
      `<line x1="${mx.toFixed(1)}" y1="${my.toFixed(1)}" x2="${(mx + r * 0.3 * Math.cos(b2)).toFixed(1)}" y2="${(my + r * 0.3 * Math.sin(b2)).toFixed(1)}"/>`;
  }
  return `<g stroke="${color}" stroke-width="${Math.max(1.2, r / 9)}" stroke-linecap="round">${arms}</g>`;
};
const star = (x: number, y: number, r: number, fill: string) => {
  let d = '';
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    d += `${i ? 'L' : 'M'}${(x + rr * Math.cos(a)).toFixed(1)} ${(y + rr * Math.sin(a)).toFixed(1)} `;
  }
  return `<path d="${d}Z" fill="${fill}" stroke-linejoin="round"/>`;
};
const heart = (x: number, y: number, s: number, fill: string, rot = 0) =>
  `<path transform="translate(${x} ${y}) rotate(${rot}) scale(${s})" d="M0 6 C-10 -2 -10 -12 -4 -12 C-1 -12 0 -9 0 -8 C0 -9 1 -12 4 -12 C10 -12 10 -2 0 6Z" fill="${fill}"/>`;
const leaf = (x: number, y: number, rot: number, len: number, fill = C.greenSoft) =>
  `<path transform="translate(${x} ${y}) rotate(${rot})" d="M0 0 Q${len / 2} ${-len / 4} ${len} 0 Q${len / 2} ${len / 4} 0 0Z" fill="${fill}"/>`;
const bloom = (x: number, y: number, r: number, petals: number, fill: string, center: string, rot = 0) => {
  let p = '';
  for (let i = 0; i < petals; i++) {
    const a = rot + (i * 360) / petals;
    p += `<ellipse cx="0" cy="${-r * 0.55}" rx="${r * 0.42}" ry="${r * 0.6}" transform="rotate(${a})" fill="${fill}"/>`;
  }
  return `<g transform="translate(${x} ${y})">${p}<circle r="${r * 0.28}" fill="${center}"/></g>`;
};
const peony = (x: number, y: number, r: number, outer: string, inner: string) => {
  let p = '';
  for (let i = 0; i < 8; i++) p += `<ellipse cx="0" cy="${-r * 0.5}" rx="${r * 0.48}" ry="${r * 0.58}" transform="rotate(${i * 45})" fill="${outer}"/>`;
  for (let i = 0; i < 6; i++) p += `<ellipse cx="0" cy="${-r * 0.3}" rx="${r * 0.34}" ry="${r * 0.4}" transform="rotate(${i * 60 + 20})" fill="${inner}"/>`;
  return `<g transform="translate(${x} ${y})">${p}<circle r="${r * 0.22}" fill="${C.berry}" opacity=".85"/><circle r="${r * 0.1}" fill="${C.goldSoft}"/></g>`;
};
const butterfly = (x: number, y: number, s: number, wing: string, wing2: string, rot = 0) =>
  `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${s})">` +
  `<path d="M0 0 C-14 -20 -30 -14 -24 -2 C-20 6 -8 4 0 0Z" fill="${wing}"/>` +
  `<path d="M0 0 C14 -20 30 -14 24 -2 C20 6 8 4 0 0Z" fill="${wing}"/>` +
  `<path d="M0 1 C-10 6 -18 16 -10 18 C-4 19 -1 10 0 1Z" fill="${wing2}"/>` +
  `<path d="M0 1 C10 6 18 16 10 18 C4 19 1 10 0 1Z" fill="${wing2}"/>` +
  `<ellipse cx="0" cy="4" rx="1.8" ry="9" fill="${C.plum}"/>` +
  `<path d="M0 -4 Q-4 -14 -8 -16 M0 -4 Q4 -14 8 -16" stroke="${C.plum}" stroke-width="1.2" fill="none"/></g>`;
const balloon = (x: number, y: number, r: number, fill: string, string: string) =>
  `<path d="${string}" stroke="${C.plum}" stroke-width="1.2" fill="none" opacity=".7"/>` +
  `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r * 1.2}" fill="${fill}"/>` +
  `<path d="M${x - 3} ${y + r * 1.2 + 4} L${x} ${y + r * 1.2 - 1} L${x + 3} ${y + r * 1.2 + 4}Z" fill="${fill}"/>` +
  `<ellipse cx="${x - r * 0.38}" cy="${y - r * 0.45}" rx="${r * 0.2}" ry="${r * 0.32}" fill="#fff" opacity=".45" transform="rotate(-20 ${x - r * 0.38} ${y - r * 0.45})"/>`;
const confetti = (pts: [number, number, string, number][]) =>
  pts.map(([x, y, c, k], i) => (k === 0 ? `<circle cx="${x}" cy="${y}" r="3" fill="${c}"/>` : k === 1 ? `<rect x="${x}" y="${y}" width="7" height="3" rx="1" fill="${c}" transform="rotate(${i * 37} ${x} ${y})"/>` : star(x, y, 5, c))).join('');
const lavenderSprig = (x: number, y: number, rot: number, len: number) => {
  let buds = '';
  for (let i = 0; i < 9; i++) {
    const t = len * 0.35 + (i * len * 0.65) / 9;
    const side = i % 2 ? 1 : -1;
    buds += `<ellipse cx="${side * 2.6}" cy="${-t}" rx="3" ry="4.6" fill="${i % 3 ? C.lav : C.lavSoft}" transform="rotate(${side * 18} ${side * 2.6} ${-t})"/>`;
  }
  return `<g transform="translate(${x} ${y}) rotate(${rot})"><path d="M0 0 L0 ${-len}" stroke="${C.greenSoft}" stroke-width="1.8"/>${leaf(0, -len * 0.18, -120, 18, C.sage)}${leaf(0, -len * 0.25, -60, 16, C.sage)}${buds}</g>`;
};
const smallBloom = (x: number, y: number, r: number, fill: string) => bloom(x, y, r, 5, fill, C.goldSoft);

// ---------- Christmas ----------
const christmas1 = svg(
  `<path d="M200 0 Q150 30 118 22" stroke="${C.green}" stroke-width="2" fill="none"/>` +
  hollyLeaf(196, 6, 160, 1.15) + hollyLeaf(190, 10, 118, 1.05, C.greenSoft) + hollyLeaf(184, 4, 196, 0.95, '#2f6b40') +
  hollyLeaf(150, 22, 150, 0.7, C.greenSoft) + hollyLeaf(150, 22, 200, 0.62) +
  berry(176, 24, 7) + berry(166, 18, 6.5) + berry(170, 33, 6) + berry(132, 28, 5) + berry(124, 22, 4.5) +
  snowflake(118, 66, 9, C.lavSoft) + snowflake(160, 92, 6, C.lavSoft)
);
const christmas2 = svg(
  // pine bough along the top edge with hanging ornaments
  `<path d="M200 6 Q140 2 70 14" stroke="#6b4a2e" stroke-width="3" fill="none" stroke-linecap="round"/>` +
  Array.from({ length: 26 }, (_, i) => {
    const x = 196 - i * 5;
    const y = 6 + (i * i) / 85;
    const up = i % 2 ? -1 : 1;
    return `<path d="M${x} ${y} l${-8} ${up * 9}" stroke="${i % 3 ? C.green : '#2f6b40'}" stroke-width="2.4" stroke-linecap="round"/>` +
      `<path d="M${x - 2} ${y} l${-6} ${-up * 7}" stroke="${C.greenSoft}" stroke-width="2" stroke-linecap="round"/>`;
  }).join('') +
  ornament(176, 10, 22, 11, C.berry, C.goldSoft) + ornament(140, 9, 40, 9, C.lav, '#fff') + ornament(106, 12, 18, 8, C.rose, C.goldSoft) +
  berry(186, 14, 4) + berry(124, 12, 4) + snowflake(80, 60, 7, C.lavSoft)
);
const christmas3 = svg(
  `<line x1="170" y1="0" x2="170" y2="44" stroke="${C.gold}" stroke-width="1.5"/>` + star(170, 60, 18, C.gold) + star(170, 60, 9, C.goldSoft) +
  `<line x1="128" y1="0" x2="128" y2="22" stroke="${C.gold}" stroke-width="1.2"/>` + star(128, 32, 10, C.goldSoft) +
  snowflake(190, 104, 10) + snowflake(104, 58, 12, C.lavSoft) + snowflake(142, 96, 7, C.lav) + snowflake(88, 18, 6) +
  // ribbon bow
  `<g transform="translate(192 10)"><path d="M0 0 C-14 -12 -26 -2 -16 8 Z" fill="${C.berry}"/><path d="M0 0 C-4 16 -16 20 -12 8 Z" fill="${C.rose}"/><circle r="4" fill="${C.plum}"/></g>`
);

// ---------- Birthday ----------
const birthday1 = svg(
  balloon(172, 40, 20, C.berry, 'M172 68 Q160 96 174 120 Q184 140 170 160') +
  balloon(132, 30, 17, C.lav, 'M132 54 Q140 84 128 110 Q120 128 134 146') +
  balloon(160, 88, 14, C.rose, 'M160 108 Q150 128 162 148') +
  confetti([[100, 16, C.gold, 2], [110, 60, C.rose, 1], [96, 92, C.lavSoft, 0], [190, 92, C.gold, 1], [122, 92, C.berry, 0], [186, 128, C.lav, 2]])
);
const birthday2 = svg(
  `<g transform="translate(150 54)">` +
  `<rect x="-38" y="30" width="76" height="34" rx="6" fill="${C.pink}"/>` +
  `<path d="M-38 38 Q-29 46 -19 38 Q-10 46 0 38 Q9 46 19 38 Q28 46 38 38" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round"/>` +
  `<rect x="-26" y="4" width="52" height="28" rx="5" fill="${C.lavPale}"/>` +
  `<path d="M-26 12 Q-17 20 -9 12 Q0 20 9 12 Q17 20 26 12" stroke="${C.lav}" stroke-width="4" fill="none" stroke-linecap="round"/>` +
  `<ellipse cx="0" cy="66" rx="46" ry="5" fill="${C.berry}" opacity=".25"/>` +
  [-14, 0, 14].map((cx, i) => `<rect x="${cx - 2.5}" y="-12" width="5" height="17" rx="1.5" fill="${[C.rose, C.gold, C.berry][i]}"/><path d="M${cx} -14 C${cx - 5} -20 ${cx} -27 ${cx} -27 C${cx} -27 ${cx + 5} -20 ${cx} -14Z" fill="${C.gold}"/>`).join('') +
  `</g>` +
  confetti([[96, 20, C.rose, 1], [194, 22, C.lav, 0], [108, 52, C.gold, 2], [190, 150, C.rose, 1], [102, 120, C.lav, 1], [124, 10, C.berry, 0], [176, 14, C.gold, 2], [196, 70, C.berry, 1]])
);
const birthday3 = svg(
  // bunting flags draped from the corner
  `<path d="M200 6 Q150 52 86 10" stroke="${C.plum}" stroke-width="1.5" fill="none"/>` +
  [[188, 15, C.berry], [173, 27, C.lav], [157, 35, C.rose], [141, 37, C.gold], [125, 34, C.berry], [110, 27, C.lav], [97, 19, C.rose]]
    .map(([x, y, c], i) => `<path d="M${(x as number) - 7} ${(y as number) - 2} L${(x as number) + 7} ${(y as number) + 1} L${(x as number) - 1} ${(y as number) + 18}Z" fill="${c}" transform="rotate(${(i - 3) * -8} ${x} ${y})"/>`).join('') +
  `<path d="M200 62 Q160 92 120 72" stroke="${C.plum}" stroke-width="1.2" fill="none" opacity=".7"/>` +
  [[190, 70, C.gold], [174, 79, C.rose], [158, 83, C.lav], [142, 82, C.berry], [128, 77, C.gold]]
    .map(([x, y, c], i) => `<path d="M${(x as number) - 5} ${(y as number) - 1} L${(x as number) + 5} ${(y as number) + 1} L${(x as number) - 1} ${(y as number) + 13}Z" fill="${c}" transform="rotate(${(i - 2) * -9} ${x} ${y})"/>`).join('') +
  confetti([[92, 56, C.gold, 2], [110, 100, C.rose, 1], [176, 116, C.lav, 0], [150, 110, C.gold, 1], [196, 104, C.berry, 2], [80, 34, C.lav, 0]])
);

// ---------- Just Because ----------
const just1 = svg(
  leaf(166, 30, 160, 46) + leaf(164, 34, 220, 40, C.sage) + leaf(124, 22, 190, 34) + leaf(184, 76, 110, 36, C.sage) + leaf(128, 64, 200, 30) +
  peony(176, 26, 30, C.pink, C.blush) + peony(130, 34, 20, '#f39ab3', C.pink) + peony(178, 78, 16, C.lavSoft, C.lavPale) +
  smallBloom(108, 14, 7, C.lavSoft) + smallBloom(196, 112, 6, C.rose) + smallBloom(150, 70, 5, '#fff')
);
const just2 = svg(
  `<path d="M200 4 C170 20 160 50 172 80 C182 104 160 130 150 150" stroke="${C.greenSoft}" stroke-width="2" fill="none"/>` +
  `<path d="M196 2 C160 6 130 16 100 10" stroke="${C.greenSoft}" stroke-width="2" fill="none"/>` +
  leaf(176, 34, 150, 16) + leaf(174, 62, 30, 14, C.sage) + leaf(170, 98, 160, 14) + leaf(148, 10, 220, 14, C.sage) + leaf(118, 12, 150, 12) +
  heart(186, 22, 1.7, C.berry, 12) + heart(160, 50, 1.3, C.rose, -10) + heart(132, 22, 1.1, C.lav, 8) + heart(182, 86, 1.0, C.pink, 14) +
  heart(156, 122, 0.8, C.rose, -6) + heart(104, 22, 0.75, C.pink, 0) + heart(140, 82, 0.6, C.lavSoft, 10)
);
const just3 = svg(
  `<path d="M200 10 C176 18 150 14 128 24" stroke="${C.greenSoft}" stroke-width="1.8" fill="none"/>` +
  leaf(184, 14, 200, 18) + leaf(160, 16, 150, 16, C.sage) + leaf(140, 20, 210, 14) +
  smallBloom(192, 12, 11, C.pink) + smallBloom(168, 20, 9, C.lavSoft) + smallBloom(146, 18, 8, '#fff') + smallBloom(126, 26, 7, C.rose) +
  butterfly(160, 70, 1.3, C.rose, C.pink, 18) + butterfly(110, 54, 0.85, C.lav, C.lavSoft, -14) + butterfly(186, 118, 0.7, C.berry, C.rose, 30) +
  `<path d="M150 82 Q130 100 140 120 Q148 134 132 146" stroke="${C.plum}" stroke-width="1" stroke-dasharray="2 4" fill="none" opacity=".5"/>`
);

// ---------- Thinking of You ----------
const thinking1 = svg(
  lavenderSprig(192, 120, -24, 110) + lavenderSprig(182, 128, -48, 100) + lavenderSprig(196, 126, -6, 86) +
  `<path d="M178 118 C170 112 166 122 178 126 C190 122 186 112 178 118Z" fill="${C.berry}"/>` +
  `<path d="M178 122 C166 132 160 146 168 150 M178 122 C184 136 194 140 196 134" stroke="${C.berry}" stroke-width="2.4" fill="none" stroke-linecap="round"/>`
);
const thinking2 = svg(
  `<g transform="translate(152 96)">` +
  `<path d="M-34 -6 L34 -6 C34 22 20 36 0 36 C-20 36 -34 22 -34 -6Z" fill="${C.pink}"/>` +
  `<path d="M34 2 C48 0 50 18 32 20" stroke="${C.pink}" stroke-width="6" fill="none"/>` +
  `<ellipse cx="0" cy="-6" rx="34" ry="6" fill="${C.blush}" stroke="${C.pink}" stroke-width="2"/>` +
  `<ellipse cx="0" cy="40" rx="46" ry="6" fill="${C.lavSoft}"/>` +
  smallBloom(-14, 14, 7, '#fff') + smallBloom(12, 18, 5, C.lavPale) +
  `</g>` +
  `<path d="M146 80 C136 64 160 58 148 42 M162 80 C172 64 150 56 164 38" stroke="${C.lavSoft}" stroke-width="3" fill="none" stroke-linecap="round"/>` +
  heart(158, 30, 1.5, C.rose, 8) + heart(178, 12, 0.9, C.berry, -12) + heart(130, 22, 0.7, C.lav, 6) +
  lavenderSprig(198, 70, -10, 60)
);
const thinking3 = svg(
  `<path d="M200 4 C170 10 150 30 120 26 M200 4 C190 40 194 70 176 100" stroke="${C.greenSoft}" stroke-width="1.8" fill="none"/>` +
  leaf(156, 26, 200, 16) + leaf(134, 26, 150, 14, C.sage) + leaf(190, 50, 120, 16, C.sage) + leaf(184, 84, 60, 14) +
  [[186, 18, 9], [170, 30, 8], [192, 36, 7], [150, 20, 7], [176, 50, 6], [130, 30, 6], [190, 64, 6], [116, 22, 5], [180, 94, 5], [160, 40, 5]]
    .map(([x, y, r], i) => bloom(x, y, r, 5, i % 3 === 2 ? C.lavSoft : C.blue, i % 2 ? C.goldSoft : '#fff', i * 17)).join('') +
  heart(132, 64, 0.8, C.rose, -8)
);

export type Occasion = 'christmas' | 'birthday' | 'justbecause' | 'thinking';
// pick: one sample for both corners, or [left, right] for a different one in each.
export const themes: Record<Occasion, { label: string; art: string[]; pick: number | [number, number] }> = {
  christmas: { label: 'Merry Christmas', art: [christmas1, christmas2, christmas3], pick: 1 }, // chosen by Aaron + Kristen 2026-12-14
  birthday: { label: 'Happy Birthday', art: [birthday1, birthday2, birthday3], pick: [1, 2] }, // balloons left, cake right (Aaron 2026-12-14)
  justbecause: { label: 'Just Because', art: [just1, just2, just3], pick: 1 }, // peonies (Aaron 2026-12-14)
  thinking: { label: 'Thinking of You', art: [thinking1, thinking2, thinking3], pick: 1 }, // lavender (Aaron 2026-12-14)
};
export const artNames: Record<Occasion, string[]> = {
  christmas: ['Holly & berries', 'Pine bough & ornaments', 'Stars, snowflakes & bow'],
  birthday: ['Balloons', 'Birthday cake', 'Bunting & confetti'],
  justbecause: ['Peonies', 'Hearts on a vine', 'Butterflies & blooms'],
  thinking: ['Lavender bouquet', 'Teacup & hearts', 'Forget-me-nots'],
};
