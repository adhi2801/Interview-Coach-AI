// frontend/scripts/generate-icons.mjs
//
//   node scripts/generate-icons.mjs
//
// Draws every icon file in public/ and the link-share image from the logo's
// one geometry (src/components/app/logoShapes.js), using the Chromium that
// Playwright already installs. Run it after changing the logo; the results
// are committed.
//
// Sizes follow https://evilmartians.com/chronicles/how-to-favicon-in-six-files-that-fit-most-needs
// and the maskable safe zone (a centred circle of radius 40%) in
// https://www.w3.org/TR/appmanifest/.
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import { LOGO, LOGO_TONES } from "../src/components/app/logoShapes.js";

const PUBLIC = new URL("../public/", import.meta.url);
const RED = LOGO_TONES.paper.line;
const { line: PAPER, bar: HIGHLIGHT } = LOGO_TONES.room;

const mark = (s, line, bar) =>
  `<path d="${s.loop}" fill="none" stroke="${line}" stroke-width="${s.weight}" stroke-linecap="round"/>` +
  `<path d="${s.tail}" fill="${line}" stroke="${line}" stroke-width=".8" stroke-linejoin="round"/>` +
  `<path d="${s.bar}" fill="${bar}" stroke="${bar}" stroke-width=".8" stroke-linejoin="round"/>`;

// The red tile. `radius` 0 where the system cuts its own corners.
const tile = (shape, scale, radius) => {
  const offset = (64 - 64 * scale) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="${radius}" fill="${RED}"/>` +
    `<g transform="translate(${(offset + 0.8).toFixed(2)} ${(offset - 0.6).toFixed(2)}) scale(${scale})">${mark(shape, PAPER, HIGHLIGHT)}</g></svg>`;
};

const font = (pkg, file) => `url(data:font/woff2;base64,${readFileSync(new URL(`../node_modules/${pkg}/files/${file}`, import.meta.url)).toString("base64")})`;

const shareImage = () => `<!doctype html><style>
@font-face{font-family:Head;src:${font("@fontsource-variable/bricolage-grotesque", "bricolage-grotesque-latin-wght-normal.woff2")};font-weight:200 800}
@font-face{font-family:Read;src:${font("@fontsource-variable/newsreader", "newsreader-latin-wght-normal.woff2")};font-weight:200 800}
@font-face{font-family:Hand;src:${font("@fontsource/gochi-hand", "gochi-hand-latin-400-normal.woff2")}}
*{box-sizing:border-box;margin:0}
body{width:1200px;height:630px;overflow:hidden;position:relative;color:#fff;font-family:Head;background:radial-gradient(900px 620px at 24% -10%,#5a4fa0 0,#2a1f63 52%,#17103d 100%)}
.name{position:absolute;left:64px;top:56px;display:flex;align-items:center;gap:16px;font-weight:800;font-size:40px;letter-spacing:-.035em}
h1{position:absolute;left:64px;top:206px;width:520px;font-weight:800;font-size:82px;line-height:.95;letter-spacing:-.045em}
.sheet{position:absolute;left:640px;top:78px;width:640px;height:640px;padding:58px 56px;background:#f7f7fc;color:#1b1938;border-radius:8px;transform:rotate(-3deg);box-shadow:-14px 10px 0 -2px #cfcbea,0 40px 90px rgb(4 0 30/.6)}
.q{font-weight:700;font-size:30px;letter-spacing:-.02em;margin-bottom:34px}
.a{font-family:Read;font-size:36px;line-height:1.62;width:470px}
.a b{font-weight:inherit;background:linear-gradient(#0000 14%,#ffe14d 14% 84%,#0000 84%)}
.note{position:absolute;left:56px;top:452px;font-family:Hand;font-size:42px;color:${RED}}
</style>
<div class="name"><svg width="60" height="60" viewBox="0 0 64 64">${mark(LOGO.regular, PAPER, HIGHLIGHT)}</svg>InterviewCoach</div>
<h1>Practice interviews, marked.</h1>
<div class="sheet"><p class="q">Design a rate limiter.</p>
<p class="a">I'd put a token bucket per API key in Redis, <b>100 requests a second</b> per key, and refill it by elapsed time.</p>
<p class="note">Why 100? Show the maths.</p></div>`;

// An .ico is a small directory followed by the PNG files themselves.
function ico(images) {
  const head = Buffer.alloc(6 + 16 * images.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach(({ size, png }, i) => {
    const at = 6 + 16 * i;
    head.writeUInt8(size, at);
    head.writeUInt8(size, at + 1);
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(png.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += png.length;
  });
  return Buffer.concat([head, ...images.map((i) => i.png)]);
}

const browser = await chromium.launch();
const page = await browser.newPage();
async function png(svg, size) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
  return page.screenshot({ omitBackground: true });
}
const save = (name, data) => writeFileSync(new URL(name, PUBLIC), data);

save("icon.svg", tile(LOGO.small, 0.84, 14) + "\n");
const icoImages = [];
for (const size of [16, 32, 48]) icoImages.push({ size, png: await png(tile(LOGO.small, size < 32 ? 0.88 : 0.84, 14), size) });
save("favicon.ico", ico(icoImages));
save("apple-touch-icon.png", await png(tile(LOGO.regular, 0.74, 0), 180));
save("icon-192.png", await png(tile(LOGO.regular, 0.78, 14.5), 192));
save("icon-512.png", await png(tile(LOGO.regular, 0.78, 14.5), 512));
save("icon-mask.png", await png(tile(LOGO.regular, 0.62, 0), 512));

await page.setViewportSize({ width: 1200, height: 630 });
await page.setContent(shareImage());
await page.evaluate(() => document.fonts.ready);
save("share.png", await page.screenshot());
await browser.close();
console.log("icons and share image written to public/");
