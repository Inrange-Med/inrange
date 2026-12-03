// Renders the app icons from the kit's i+ monogram (brand/assets/inrange_app_icon_sage.svg).
// Run: EXE=<chromium path> node tools/icons.mjs  (uses the web app's Playwright)
import { readFileSync } from "node:fs";
import { chromium } from "../../node_modules/playwright/index.mjs";
const svg = readFileSync(new URL("../../brand/assets/inrange_app_icon_sage.svg", import.meta.url), "utf8");
const paths = svg.match(/<path[^>]+>/g); // [i (ink), plus (green)]
const make = (bg, iFill, plusFill) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">${bg ? `<rect width="1024" height="1024" fill="${bg}"/>` : ""}` +
  paths[0].replace(/fill="[^"]+"/, `fill="${iFill}"`) + paths[1].replace(/fill="[^"]+"/, `fill="${plusFill}"`) + "</svg>";
const out = {
  "icon.png": make("#E1E7E3", "#111111", "#3DD17F"),
  "android-icon-foreground.png": make(null, "#111111", "#3DD17F"),
  "android-icon-monochrome.png": make(null, "#000000", "#000000"),
  "splash-icon.png": make(null, "#111111", "#3DD17F"),
};
const b = await chromium.launch({ executablePath: process.env.EXE });
const p = await b.newPage({ viewport: { width: 1024, height: 1024 } });
for (const [name, markup] of Object.entries(out)) {
  await p.setContent(`<html><body style="margin:0;background:transparent">${markup}</body></html>`);
  await p.screenshot({ path: new URL(`../assets/images/${name}`, import.meta.url).pathname, omitBackground: true });
  console.log("wrote", name);
}
await b.close();
