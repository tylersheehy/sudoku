// Draws the extension's icons (icons/), the iPhone app's icon and the store's small promo tile (dist/store-art/).
//   node tools/draw-icons.mjs
// The picture is one Sudoku box on paper, with a cell filled in, in the colours of shared/theme.css.
import fs from 'node:fs';
import { chromium } from '@playwright/test';

const PAPER = '#f1eadb', RIM = '#d8cfbb', INK = '#1d1b18', PEN = '#1f4fb8';

// Whole pixels, so the lines stay sharp: the paper, the outer line, the inner lines and a cell.
const SIZES = {
  16: { paper: 15, outer: 1, inner: 1, cell: 3 },
  32: { paper: 32, outer: 2, inner: 1, cell: 6 },
  48: { paper: 48, outer: 3, inner: 2, cell: 8 },
  128: { paper: 96, outer: 5, inner: 3, cell: 16 }, // the store asks for an empty border around this one
};
const width = ({ outer, inner, cell }) => 2 * outer + 2 * inner + 3 * cell;

function box({ outer, inner, cell }) {
  const all = width({ outer, inner, cell }), round = Math.round(all / 9), inside = Math.max(0, round - outer + 1);
  const cells = Array.from({ length: 9 }, (_, i) => {
    const x = outer + (i % 3) * (cell + inner), y = outer + Math.floor(i / 3) * (cell + inner);
    return `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" fill="${i === 4 ? PEN : PAPER}"/>`;
  });
  return `<clipPath id="inside"><rect x="${outer}" y="${outer}" width="${all - 2 * outer}" height="${all - 2 * outer}" rx="${inside}"/></clipPath>
    <rect width="${all}" height="${all}" rx="${round}" fill="${INK}"/><g clip-path="url(#inside)">${cells.join('')}</g>`;
}

function icon(size) {
  const look = SIZES[size], { paper } = look, edge = size === 128 ? 16 : 0, at = (paper - width(look)) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><g transform="translate(${edge} ${edge})">
    <rect x=".5" y=".5" width="${paper - 1}" height="${paper - 1}" rx="${paper * 0.21}" fill="${PAPER}" stroke="${RIM}"/>
    <g transform="translate(${at} ${at})">${box(look)}</g></g></svg>`;
}

// The iPhone rounds the corners itself, so its icon is a plain square without any see-through parts.
const phone = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"><rect width="1024" height="1024" fill="${PAPER}"/>
  <g transform="translate(192 192) scale(10)">${box(SIZES[128])}</g></svg>`;

const promo = `<svg xmlns="http://www.w3.org/2000/svg" width="440" height="280"><rect width="440" height="280" fill="${PAPER}"/>
  <g transform="translate(44 76) scale(2)">${box(SIZES[128])}</g><g font-family="Georgia, serif">
  <text x="200" y="146" font-size="50" font-weight="700" fill="${INK}">Sudoku</text><text x="201" y="186" font-size="30" fill="${PEN}">for Fun</text></g></svg>`;

const browser = await chromium.launch({ channel: 'chromium' });
const page = await browser.newPage();
async function save(svg, w, h, path, omitBackground = true) {
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(`<style>body{margin:0}svg{display:block}</style>${svg}`);
  await page.screenshot({ path, omitBackground });
}
for (const size of Object.keys(SIZES).map(Number)) await save(icon(size), size, size, `icons/icon${size}.png`);
await save(phone, 1024, 1024, 'ios/ios/Assets.xcassets/AppIcon.appiconset/icon-1024.png', false);
fs.mkdirSync('dist/store-art', { recursive: true });
fs.copyFileSync('icons/icon128.png', 'dist/store-art/store-icon-128x128.png');
await save(promo, 440, 280, 'dist/store-art/small-promo-tile-440x280.png');
await browser.close();
