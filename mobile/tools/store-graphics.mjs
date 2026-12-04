// Renders the store graphics into mobile/store/ from the brand kit only:
//   play-feature-graphic.png  1024 x 500, no alpha   (sage, kit wordmark, the kit's two-tone line)
//   play-icon-512.png         512 x 512, 32-bit       (the i+ monogram, same art as assets/images/icon.png)
//   apple-icon-1024.png       1024 x 1024, no alpha, square corners (Apple rounds it itself)
// Run from mobile/: EXE=<chromium path> node tools/store-graphics.mjs  (uses the web app's Playwright and sharp)
import { readFileSync, mkdirSync } from "node:fs";
import { chromium } from "../../node_modules/playwright/index.mjs";
import sharp from "../../node_modules/sharp/dist/index.cjs";

const kit = (p) => new URL(`../../brand/${p}`, import.meta.url);
const out = (p) => new URL(`../store/${p}`, import.meta.url).pathname;
mkdirSync(new URL("../store/", import.meta.url), { recursive: true });

const SAGE = "#E1E7E3";
const font = readFileSync(kit("fonts/InrangeText-Variable.woff2")).toString("base64");
const wordmark = readFileSync(kit("assets/inrange_wordmark_ink.svg"), "utf8").replace("<svg ", '<svg height="60" ');

// Same construction as tools/icons.mjs: the kit's i (ink) and plus (green) on a full-bleed sage square, no corner radius.
const iconSvg = readFileSync(kit("assets/inrange_app_icon_sage.svg"), "utf8");
const [iPath, plusPath] = iconSvg.match(/<path[^>]+>/g);
const icon =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024"><rect width="1024" height="1024" fill="${SAGE}"/>` +
  iPath.replace(/fill="[^"]+"/, 'fill="#111111"') + plusPath.replace(/fill="[^"]+"/, 'fill="#3DD17F"') + "</svg>";

const feature = `<!doctype html><html><head><style>
@font-face { font-family: T; src: url(data:font/woff2;base64,${font}) format("woff2"); font-weight: 45 930; }
html, body { margin: 0; width: 1024px; height: 500px; background: ${SAGE}; font-family: T, sans-serif; }
.c { box-sizing: border-box; height: 100%; padding: 64px 72px 68px; display: flex; flex-direction: column; justify-content: space-between; align-items: flex-start; }
svg { display: block; width: auto; margin-left: -3px; }
h1 { margin: 0; font-weight: 700; font-size: 84px; line-height: 1.0; letter-spacing: -0.045em; color: #111; }
h1 span { color: #747C77; display: block; }
</style></head><body><div class="c">${wordmark}<h1>see what's in range.<span>and what isn't.</span></h1></div></body></html>`;

const b = await chromium.launch(process.env.EXE ? { executablePath: process.env.EXE } : {});
const p = await b.newPage();

await p.setViewportSize({ width: 1024, height: 500 });
await p.setContent(feature);
await p.evaluate(() => document.fonts.ready);
const fg = await p.screenshot({ type: "png" });
await sharp(fg).flatten({ background: SAGE }).removeAlpha().png().toFile(out("play-feature-graphic.png"));

await p.setViewportSize({ width: 1024, height: 1024 });
await p.setContent(`<html><body style="margin:0">${icon}</body></html>`);
const ic = await p.screenshot({ type: "png" });
await sharp(ic).flatten({ background: SAGE }).removeAlpha().png().toFile(out("apple-icon-1024.png"));
// Play asks for a 32-bit PNG: keep an (opaque) alpha channel.
await sharp(ic).flatten({ background: SAGE }).resize(512, 512, { kernel: "lanczos3" }).ensureAlpha(1).png().toFile(out("play-icon-512.png"));

await b.close();
console.log("wrote mobile/store/play-feature-graphic.png, play-icon-512.png, apple-icon-1024.png");
