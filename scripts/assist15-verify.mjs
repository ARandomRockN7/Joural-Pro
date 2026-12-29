import puppeteer from "puppeteer-core";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = process.env.APP_URL || "http://127.0.0.1:3000";
const OUT = process.env.SHOT_DIR || "/cursor/stores/self/media";
const PREFIX = process.env.SHOT_PREFIX || "assist15";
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
  const origin = new URL(BASE).origin;
  await page.browserContext().overridePermissions(origin, ["clipboard-read", "clipboard-write", "clipboard-sanitized-write"]);
  return page;
}

async function clickText(page, text) {
  await page.evaluate((label) => {
    const buttons = [...document.querySelectorAll("button")].filter((b) => b.getBoundingClientRect().height > 0);
    const exact = buttons.find((b) => (b.textContent || "").trim() === label);
    (exact || buttons.find((b) => b.textContent?.includes(label)))?.click();
  }, text);
}

async function shot(page, name) {
  await page.screenshot({ path: `${OUT}/${PREFIX}-${name}.png` });
}

async function notice(page) {
  return page.evaluate(() => document.querySelector(".notice")?.textContent || "");
}

async function loadIncludedDay(page) {
  await clickText(page, "Samples");
  await clickText(page, "Load Timeline sample");
  await page.waitForSelector(".card.unnamed");
  await new Promise((r) => setTimeout(r, 600));
  await clickText(page, "Include day");
  await new Promise((r) => setTimeout(r, 280));
}

const mobile = await fresh(390, 844);
await loadIncludedDay(mobile);
await clickText(mobile, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const mobileCopyAsk = await notice(mobile);
const mobileCopyButton = await mobile.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Copy for Day One/.test(b.textContent || "") && b.getBoundingClientRect().height > 0)?.textContent || "");
check(
  "mobile copy ask names the Copy for Day One button",
  /Name the unnamed visit, then Copy for Day One/.test(mobileCopyAsk) && /Copy for Day One again/.test(mobileCopyAsk) && mobileCopyButton === "Copy for Day One",
  `${mobileCopyAsk} | ${mobileCopyButton}`,
);
await shot(mobile, "mobile-copy-asks-name");
await mobile.keyboard.type("Corner cafe", { delay: 4 });
await mobile.keyboard.press("Tab");
await new Promise((r) => setTimeout(r, 280));
const mobileNamed = await notice(mobile);
check("naming still points to Copy for Day One", /Visit named/.test(mobileNamed) && /Copy for Day One/.test(mobileNamed), mobileNamed);
await shot(mobile, "mobile-timeline-named");

const mobileDownload = await fresh(390, 844);
await loadIncludedDay(mobileDownload);
await clickText(mobileDownload, "Write");
await new Promise((r) => setTimeout(r, 200));
await clickText(mobileDownload, "Download Markdown");
await new Promise((r) => setTimeout(r, 280));
const mobileDownloadAsk = await notice(mobileDownload);
const mobileDownloadView = await mobileDownload.evaluate(() => ({
  pane: document.querySelector("[data-pane=timeline]")?.hidden ? "write" : "timeline",
  copy: [...document.querySelectorAll("button")].find((b) => /Copy for Day One/.test(b.textContent || "") && b.getBoundingClientRect().height > 0)?.textContent || "",
  downloadVisible: [...document.querySelectorAll("button")].some((b) => (b.textContent || "").trim() === "Download Markdown" && b.getBoundingClientRect().height > 0),
  overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  focused: document.activeElement === document.querySelector(".card.unnamed input"),
}));
check(
  "mobile download ask points to Copy for Day One and Write",
  /Name the unnamed visit, then Copy for Day One/.test(mobileDownloadAsk) && /Open Write/.test(mobileDownloadAsk) && !/Downloaded selected notes/.test(mobileDownloadAsk),
  mobileDownloadAsk,
);
check(
  "mobile download ask lands on Timeline with Copy for Day One visible",
  mobileDownloadView.pane === "timeline" && mobileDownloadView.copy === "Copy for Day One" && !mobileDownloadView.downloadVisible && mobileDownloadView.focused && !mobileDownloadView.overflowX,
  JSON.stringify(mobileDownloadView),
);
await shot(mobileDownload, "mobile-download-asks-name");
await clickText(mobileDownload, "Write");
await new Promise((r) => setTimeout(r, 200));
await clickText(mobileDownload, "Download Markdown");
await new Promise((r) => setTimeout(r, 280));
const mobileSecondDownload = await notice(mobileDownload);
check("second mobile download still keeps Unnamed visit when naming is skipped", /Downloaded selected notes/.test(mobileSecondDownload), mobileSecondDownload);

const desktop = await fresh(1280, 900);
await loadIncludedDay(desktop);
await clickText(desktop, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const desktopCopyAsk = await notice(desktop);
check(
  "desktop copy ask names the Copy for Day One button",
  /Name the unnamed visit, then Copy for Day One/.test(desktopCopyAsk) && /Copy for Day One again/.test(desktopCopyAsk),
  desktopCopyAsk,
);
await shot(desktop, "desktop-copy-asks-name");
await clickText(desktop, "Download Markdown");
await new Promise((r) => setTimeout(r, 280));
const desktopDownloadAsk = await notice(desktop);
check(
  "desktop download ask still names Download Markdown",
  /Name the unnamed visit, then download/.test(desktopDownloadAsk) && /Download Markdown again/.test(desktopDownloadAsk),
  desktopDownloadAsk,
);
await shot(desktop, "desktop-download-asks-name");

const named = await fresh(1280, 900);
await loadIncludedDay(named);
await clickText(named, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
await named.keyboard.type("Neighborhood studio", { delay: 4 });
await named.keyboard.press("Tab");
await new Promise((r) => setTimeout(r, 280));
await named.evaluate(() => navigator.clipboard.writeText(""));
await clickText(named, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const namedClip = await named.evaluate(async () => navigator.clipboard.readText());
check(
  "named copy still omits walking and driving trips",
  namedClip.includes("Neighborhood studio") && !namedClip.includes("Walking trip") && !namedClip.includes("Driving trip"),
  namedClip,
);
await shot(named, "desktop-copied-named");
await named.evaluate(() => {
  for (const card of document.querySelectorAll("[data-record]")) {
    const title = card.querySelector("h3, .title-rename")?.textContent || "";
    if (title === "Walking trip") [...card.querySelectorAll("button")].find((b) => b.textContent === "Include")?.click();
  }
});
await new Promise((r) => setTimeout(r, 250));
await new Promise((r) => setTimeout(r, 2100));
await clickText(named, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const tripClip = await named.evaluate(async () => navigator.clipboard.readText());
check("a trip can still be included by hand", tripClip.includes("Walking trip") && !tripClip.includes("Driving trip"), tripClip);
await shot(named, "desktop-trip-included");

const included = await mobile.$$eval("[data-record]", (els) =>
  els.filter((el) => /Included/.test(el.textContent || "")).map((el) => el.querySelector("h3, .title-rename")?.textContent || ""),
);
check(
  "include day still leaves walking and driving trips out",
  included.includes("Home") && included.includes("Corner cafe") && !included.some((title) => /Walking trip|Driving trip/.test(title)),
  JSON.stringify(included),
);

writeFileSync(`${OUT}/${PREFIX}-results.json`, JSON.stringify(results, null, 2));
await browser.close();
if (results.some((item) => !item.pass)) process.exit(1);
