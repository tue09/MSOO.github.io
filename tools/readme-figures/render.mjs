// Capture README figures for github.com/tue09/MSOO from this project page.
//   cd tools && npm install
//   node readme-figures/render.mjs <out-dir>          (default: readme-figures/out)
// Result figures are NOT redrawn: the README uses the paper's own figures (static/images/paper_fig*.png).
import puppeteer from "puppeteer-core";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(process.argv[2] || resolve(here, "out"));
mkdirSync(out, { recursive: true });
const chrome = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const browser = await puppeteer.launch({ executablePath: chrome, headless: "new", args: ["--hide-scrollbars", "--allow-file-access-from-files"] });
async function open(file, width, dsf) {
  const page = await browser.newPage();
  await page.setViewport({ width, height: 1000, deviceScaleFactor: dsf });
  await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
  await page.goto(pathToFileURL(file).href, { waitUntil: "networkidle0", timeout: 90000 });
  await page.evaluate(() => document.fonts.ready);
  await new Promise((r) => setTimeout(r, 900));
  return page;
}
async function shoot(page, selector, name, pad = 14) {
  const b = await page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, width: r.width, height: r.height }; }, selector);
  await page.screenshot({ path: resolve(out, name), captureBeyondViewport: true, clip: { x: Math.max(0, b.x - pad), y: b.y - pad, width: b.width + 2 * pad, height: b.height + 2 * pad } });
  console.log("wrote", name);
}
// 1) banner (transparent rounded corners)
{
  const page = await open(resolve(here, "banner.html"), 1700, 1.5);
  const el = await page.$("#banner");
  await el.screenshot({ path: resolve(out, "banner.png"), omitBackground: true });
  console.log("wrote banner.png");
}
// 2) method overview straight from the project page
{
  const page = await open(resolve(here, "../../index.html"), 1240, 2);
  await page.evaluate(() => {
    document.querySelectorAll(".reveal").forEach((e) => e.classList.add("in"));
    document.querySelector(".nav").style.display = "none";
    document.querySelector(".atmosphere").style.display = "none";
  });
  await new Promise((r) => setTimeout(r, 900));
  await shoot(page, "#pipe", "overview.png");
}
await browser.close();
