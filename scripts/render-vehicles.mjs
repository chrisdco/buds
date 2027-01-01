// The cars and scooters people turn into on the map (docs/car-view.md):
// seen from above, pointing north, one per member color because the map
// can't tint a picture that has windows and lights.
//
// Usage: node scripts/render-vehicles.mjs  (after editing a shape or the palette)

import { Resvg } from "@resvg/resvg-js";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "assets", "map", "vehicles");
const theme = fs.readFileSync(path.join(root, "src/constants/theme.ts"), "utf8");
const palette = theme.match(/memberPalette[^[]*\[([^\]]+)\]/)[1].match(/#[0-9A-Fa-f]{6}/g);

/** Width at @1x (dp); both drawings are 48 x 72 units. */
const WIDTH = 32;

const SHADOW = `<ellipse cx="24" cy="38" rx="15" ry="30" fill="#000" opacity=".18"/>`;
const car = (c) => `${SHADOW}
  <rect x="9" y="17" width="4" height="10" rx="2" fill="#16181D"/><rect x="35" y="17" width="4" height="10" rx="2" fill="#16181D"/>
  <rect x="9" y="47" width="4" height="10" rx="2" fill="#16181D"/><rect x="35" y="47" width="4" height="10" rx="2" fill="#16181D"/>
  <path d="M24 5c8 0 12.5 3 13 9l.5 17v24c0 7-4 11-13.5 11S10.5 62 10.5 55V31L11 14c.5-6 5-9 13-9Z" fill="${c}" stroke="#fff" stroke-width="2.5"/>
  <path d="M13.5 27c6-4 15-4 21 0l-2 8c-5-2-12-2-17 0Z" fill="#16181D" opacity=".85"/>
  <path d="M15.5 54c5 2 12 2 17 0l1.5 5c-6 3-14 3-20 0Z" fill="#16181D" opacity=".7"/>
  <rect x="15.5" y="36.5" width="17" height="16" rx="4" fill="#fff" opacity=".22"/>
  <path d="M13 12.5c1-2.5 3-4 5-4.5l-.5 3.5ZM35 12.5c-1-2.5-3-4-5-4.5l.5 3.5Z" fill="#FFF6D6"/>
  <rect x="13" y="62" width="6" height="2.2" rx="1" fill="#D7263D"/><rect x="29" y="62" width="6" height="2.2" rx="1" fill="#D7263D"/>`;
const two = (c) => `<ellipse cx="24" cy="38" rx="10" ry="28" fill="#000" opacity=".18"/>
  <rect x="20.5" y="6" width="7" height="16" rx="3.5" fill="#16181D"/><rect x="20.5" y="51" width="7" height="16" rx="3.5" fill="#16181D"/>
  <path d="M10 22c4-3.5 9-4.5 14-4.5S34 18.5 38 22" fill="none" stroke="#fff" stroke-width="6.5" stroke-linecap="round"/>
  <path d="M10 22c4-3.5 9-4.5 14-4.5S34 18.5 38 22" fill="none" stroke="#16181D" stroke-width="3.5" stroke-linecap="round"/>
  <path d="M24 13c5 0 7 4 7 9l1 22c0 9-2 16-8 16s-8-7-8-16l1-22c0-5 2-9 7-9Z" fill="${c}" stroke="#fff" stroke-width="2.5"/>
  <rect x="19" y="42" width="10" height="14" rx="4.5" fill="#16181D" opacity=".75"/>
  <path d="M14.5 36c0-5 4-7 9.5-7s9.5 2 9.5 7-4 6.5-9.5 6.5-9.5-1.5-9.5-6.5Z" fill="#16181D"/>
  <circle cx="24" cy="33.5" r="6.5" fill="#fff"/><circle cx="24" cy="33.5" r="4.700" fill="${c}"/>`;

fs.mkdirSync(out, { recursive: true });
let bytes = 0;
for (const [name, draw] of Object.entries({ car, two })) {
  palette.forEach((color, i) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 72">${draw(color)}</svg>`;
    for (const scale of [1, 2, 3]) {
      const png = new Resvg(svg, { fitTo: { mode: "width", value: WIDTH * scale } }).render().asPng();
      fs.writeFileSync(path.join(out, `${name}-${i}${scale === 1 ? "" : `@${scale}x`}.png`), png);
      bytes += png.length;
    }
  });
}
console.log(`${palette.length} colors, ${Math.round(bytes / 1024)} KB`);
