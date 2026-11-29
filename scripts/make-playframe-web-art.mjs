// Generates original cover + hero artwork for the Playframe mobile web app.
// Run: node scripts/make-playframe-web-art.mjs
// Output: playframe-web/dist/art/<id>.svg (portrait cover) and <id>-hero.svg (wide backdrop).
// No text is baked in: the app draws titles in Rajdhani, like the Windows version.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const out = join(dirname(fileURLToPath(import.meta.url)), "..", "playframe-web", "dist", "art");
mkdirSync(out, { recursive: true });

const star = (r, ri) =>
  Array.from({ length: 10 }, (_, i) => {
    const a = (Math.PI / 5) * i - Math.PI / 2;
    const rad = i % 2 ? ri : r;
    return `${(Math.cos(a) * rad).toFixed(1)},${(Math.sin(a) * rad).toFixed(1)}`;
  }).join(" ");

// Emblems are centred on 0,0 and roughly 300 units across.
const emblems = {
  roblox: `<path d="M0-150L150 0 0 150-150 0Z" fill="#fff" opacity=".14"/><path d="M0-98L98 0 0 98-98 0Z" fill="none" stroke="#fff" stroke-width="14" opacity=".92"/>`,
  minecraft: `<path d="M0-150L130-75 0 0-130-75Z" fill="#fff" opacity=".92"/><path d="M-130-75L0 0V150L-130 75Z" fill="#fff" opacity=".5"/><path d="M130-75L0 0V150L130 75Z" fill="#fff" opacity=".26"/>`,
  clashroyale: `<path d="M-140 92V-60L-70 10 0-112 70 10 140-60V92Z" fill="#fff" opacity=".92"/><path d="M-140 112H140V142H-140Z" fill="#fff" opacity=".5"/>`,
  clashofclans: `<path d="M0-150L132-100V22Q132 112 0 160-132 112-132 22V-100Z" fill="#fff" opacity=".92"/><path d="M0-98L82-68V20Q82 74 0 106-82 74-82 20V-68Z" fill="none" stroke="#0b1530" stroke-width="12" opacity=".55"/>`,
  brawlstars: `<polygon points="${star(155, 78)}" fill="#fff" opacity=".92"/><polygon points="${star(88, 44)}" fill="none" stroke="#0b1530" stroke-width="10" opacity=".4"/>`,
};

const games = {
  roblox: "#447dff",
  minecraft: "#5bcc8c",
  clashroyale: "#eab85d",
  clashofclans: "#e48758",
  brawlstars: "#c180ff",
};

const lines = (w, h) =>
  `<g opacity=".16" fill="none" stroke="#fff" stroke-width="2">${Array.from({ length: 9 }, (_, i) => {
    const x = -h + i * (w / 4);
    return `<path d="M${x} ${h}L${x + h} 0"/>`;
  }).join("")}</g>`;

for (const [id, color] of Object.entries(games)) {
  const cover = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800" viewBox="0 0 600 800"><defs><linearGradient id="b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${color}"/><stop offset=".62" stop-color="#18234a"/><stop offset="1" stop-color="#0b1020"/></linearGradient><radialGradient id="g" cx=".5" cy=".42" r=".5"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs><rect width="600" height="800" fill="url(#b)"/>${lines(600, 800)}<circle cx="300" cy="320" r="260" fill="url(#g)"/><g transform="translate(300 320)">${emblems[id]}</g></svg>`;
  const hero = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="b" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}"/><stop offset=".55" stop-color="#18234a"/><stop offset="1" stop-color="#0b1020"/></linearGradient><radialGradient id="g" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff" stop-opacity=".25"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs><rect width="1600" height="900" fill="url(#b)"/>${lines(1600, 900)}<circle cx="1120" cy="450" r="400" fill="url(#g)"/><circle cx="1120" cy="450" r="250" fill="none" stroke="#fff" stroke-opacity=".12" stroke-width="3"/><g transform="translate(1120 450) scale(1.15)">${emblems[id]}</g></svg>`;
  writeFileSync(join(out, `${id}.svg`), cover);
  writeFileSync(join(out, `${id}-hero.svg`), hero);
}
console.log("Wrote art for", Object.keys(games).join(", "));
