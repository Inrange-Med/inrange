#!/usr/bin/env node
/* Builds the share image (src/app/opengraph-image.png and twitter-image.png, 1200 x 630) from the brand kit:
   sage ground, the kit wordmark, and one of the kit's own lines in the two-tone headline style.
   Usage: node scripts/og-image.mjs   (needs Playwright's Chromium; set EXE to its path if not default) */
import { readFileSync, copyFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const font = readFileSync(join(root, "brand/fonts/InrangeText-Variable.woff2")).toString("base64");
const mark = readFileSync(join(root, "brand/assets/inrange_wordmark_ink.svg"), "utf8").replace("<svg ", '<svg height="76" ');
const html = `<!doctype html><html><head><style>
@font-face { font-family: T; src: url(data:font/woff2;base64,${font}) format("woff2"); font-weight: 45 930; }
html, body { margin: 0; width: 1200px; height: 630px; background: #E1E7E3; font-family: T, sans-serif; }
.c { box-sizing: border-box; height: 100%; padding: 72px 80px; display: flex; flex-direction: column; justify-content: space-between; align-items: flex-start; }
svg { display: block; width: auto; margin-left: -4px; }
h1 { margin: 0; font-weight: 700; font-size: 92px; line-height: 1.0; letter-spacing: -0.045em; color: #111; }
h1 span { color: #747C77; display: block; }
</style></head><body><div class="c">${mark}<h1>see what's in range.<span>and what isn't.</span></h1></div></body></html>`;

const browser = await chromium.launch(process.env.EXE ? { executablePath: process.env.EXE } : {});
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html);
await page.evaluate(() => document.fonts.ready);
const out = join(root, "src/app/opengraph-image.png");
await page.screenshot({ path: out });
copyFileSync(out, join(root, "src/app/twitter-image.png"));
await browser.close();
console.log("wrote src/app/opengraph-image.png and twitter-image.png");
