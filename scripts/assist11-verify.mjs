import puppeteer from "puppeteer-core";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = process.env.APP_URL || "http://127.0.0.1:3000";
const OUT = process.env.SHOT_DIR || "/cursor/stores/self/media";
const PREFIX = process.env.SHOT_PREFIX || "assist11";
mkdirSync(OUT, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: "new",
  args: ["--no-sandbox", "--disable-gpu"],
});

const results = [];
const check = (name, pass, detail) => {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}: ${detail}`);
};

async function fresh(width, height) {
  const page = await browser.newPage();
  await page.setViewport({ width, height });
  await page.goto(BASE, { waitUntil: "networkidle0", timeout: 60000 });
  await page.evaluate(() => sessionStorage.clear());
  await page.reload({ waitUntil: "networkidle0", timeout: 60000 });
  await page.waitForFunction(() => !document.body.textContent?.includes("Checking sign-in"));
  return page;
}

async function clickText(page, text) {
  await page.evaluate((label) => {
    [...document.querySelectorAll("button")].find((b) => b.textContent?.includes(label) && b.getBoundingClientRect().height > 0)?.click();
  }, text);
}

async function shot(page, name) {
  await page.screenshot({ path: `${OUT}/${PREFIX}-${name}.png` });
}

async function notice(page) {
  return page.evaluate(() => document.querySelector(".notice")?.textContent || "");
}

const desktop = await fresh(1280, 900);
await clickText(desktop, "Samples");
await clickText(desktop, "Load Timeline sample");
await desktop.waitForSelector(".card.unnamed");
await new Promise((r) => setTimeout(r, 700));
await clickText(desktop, "Include day");
await new Promise((r) => setTimeout(r, 300));
await clickText(desktop, "Download Markdown");
await new Promise((r) => setTimeout(r, 280));
const desktopFirstNotice = await notice(desktop);
const desktopFocus = await desktop.evaluate(() => document.activeElement === document.querySelector(".card.unnamed input"));
check(
  "first desktop download asks to name the unnamed visit",
  /Name the unnamed visit, then download/.test(desktopFirstNotice) && !/Downloaded selected notes/.test(desktopFirstNotice),
  desktopFirstNotice,
);
check("first desktop download focuses the unnamed name field", desktopFocus, String(desktopFocus));
await shot(desktop, "desktop-download-asks-name");
await clickText(desktop, "Download Markdown");
await new Promise((r) => setTimeout(r, 280));
const desktopSecondNotice = await notice(desktop);
check("second desktop download keeps Unnamed visit when naming is skipped", /Downloaded selected notes/.test(desktopSecondNotice), desktopSecondNotice);
await shot(desktop, "desktop-downloaded-unnamed");

const named = await fresh(1280, 900);
await clickText(named, "Samples");
await clickText(named, "Load Timeline sample");
await named.waitForSelector(".card.unnamed");
await new Promise((r) => setTimeout(r, 600));
await clickText(named, "Include day");
await new Promise((r) => setTimeout(r, 250));
await clickText(named, "Download Markdown");
await new Promise((r) => setTimeout(r, 280));
await named.keyboard.type("Neighborhood studio", { delay: 4 });
await named.keyboard.press("Tab");
await new Promise((r) => setTimeout(r, 250));
await clickText(named, "Download Markdown");
await new Promise((r) => setTimeout(r, 280));
const namedNotice = await notice(named);
const namedTitle = await named.evaluate(() => document.querySelector("[data-record*='timeline-visit-3'] .title-rename, [data-record*='timeline-visit-3'] h3")?.textContent || "");
check("download after naming uses the named visit", /Downloaded selected notes/.test(namedNotice) && namedTitle === "Neighborhood studio", JSON.stringify({ namedNotice, namedTitle }));
await shot(named, "desktop-downloaded-named");

const mobile = await fresh(390, 844);
await clickText(mobile, "Samples");
await clickText(mobile, "Load Timeline sample");
await mobile.waitForSelector(".card.unnamed");
await new Promise((r) => setTimeout(r, 600));
await clickText(mobile, "Include day");
await new Promise((r) => setTimeout(r, 300));
await clickText(mobile, "Write");
await new Promise((r) => setTimeout(r, 250));
await shot(mobile, "mobile-write-unnamed");
await clickText(mobile, "Download Markdown");
await new Promise((r) => setTimeout(r, 300));
const mobileFirstNotice = await notice(mobile);
const mobileFocus = await mobile.evaluate(() => ({
  pane: document.querySelector("[data-pane=timeline]")?.hidden ? "write" : "timeline",
  focused: document.activeElement === document.querySelector(".card.unnamed input"),
}));
check(
  "first mobile download asks to name the unnamed visit",
  /Name the unnamed visit, then Copy for Day One/.test(mobileFirstNotice) && /Open Write/.test(mobileFirstNotice) && !/Downloaded selected notes/.test(mobileFirstNotice),
  mobileFirstNotice,
);
check("first mobile download returns to the unnamed name field", mobileFocus.pane === "timeline" && mobileFocus.focused, JSON.stringify(mobileFocus));
await shot(mobile, "mobile-download-asks-name");
await clickText(mobile, "Write");
await new Promise((r) => setTimeout(r, 200));
await clickText(mobile, "Download Markdown");
await new Promise((r) => setTimeout(r, 280));
const mobileSecondNotice = await notice(mobile);
check("second mobile download keeps Unnamed visit when naming is skipped", /Downloaded selected notes/.test(mobileSecondNotice), mobileSecondNotice);
await shot(mobile, "mobile-downloaded-unnamed");

const ordinary = await fresh(390, 844);
await clickText(ordinary, "Samples");
await clickText(ordinary, "Load ordinary day");
await ordinary.waitForSelector("[data-record='visit-1']");
await new Promise((r) => setTimeout(r, 500));
await clickText(ordinary, "Include day");
await new Promise((r) => setTimeout(r, 300));
await clickText(ordinary, "Write");
await new Promise((r) => setTimeout(r, 200));
await clickText(ordinary, "Download Markdown");
await new Promise((r) => setTimeout(r, 280));
const ordinaryNotice = await notice(ordinary);
check("ordinary day download still works on the first tap", /Downloaded selected notes/.test(ordinaryNotice), ordinaryNotice);
await shot(ordinary, "mobile-ordinary-downloaded");

const included = await desktop.$$eval("[data-record]", (els) =>
  els.filter((el) => /Included/.test(el.textContent || "")).map((el) => el.querySelector("h3, .title-rename")?.textContent || ""),
);
check(
  "include day still leaves walking and driving trips out",
  !included.some((title) => /Walking trip|Driving trip/.test(title)),
  JSON.stringify(included),
);

writeFileSync(`${OUT}/${PREFIX}-results.json`, JSON.stringify(results, null, 2));
await browser.close();
if (results.some((item) => !item.pass)) process.exit(1);
