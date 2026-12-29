import puppeteer from "puppeteer-core";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = process.env.APP_URL || "http://127.0.0.1:3000";
const OUT = process.env.SHOT_DIR || "/cursor/stores/self/media";
const PREFIX = process.env.SHOT_PREFIX || "assist17";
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

async function header(page) {
  return page.evaluate(() => {
    const head = document.querySelector(".timeline-pane .pane-head");
    const title = document.querySelector(".timeline-pane .pane-head h2");
    const world = [...document.querySelectorAll(".timeline-pane .world-toggle")].find((button) => button.getBoundingClientRect().height > 0);
    const include = document.querySelector("[data-include-day], .day-include button");
    const copy = [...document.querySelectorAll(".timeline-pane .pane-handoff button")].find((b) => /Copy for Day One|Copied/.test(b.textContent || ""));
    const download = [...document.querySelectorAll(".timeline-pane .pane-handoff button")].find((b) => (b.textContent || "").trim() === "Download Markdown");
    const box = (el) => {
      const r = el?.getBoundingClientRect();
      return r ? { top: Math.round(r.top), height: Math.round(r.height), width: Math.round(r.width), left: Math.round(r.left) } : null;
    };
    return {
      headHeight: head ? Math.round(head.getBoundingClientRect().height) : null,
      title: box(title),
      world: box(world),
      include: box(include),
      firstCardTop: Math.round(document.querySelector("[data-record]")?.getBoundingClientRect().top || 0),
      copy: box(copy),
      download: box(download),
      copyText: copy?.textContent || "",
      overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    };
  });
}

const mobile = await fresh(390, 844);
await clickText(mobile, "Samples");
await clickText(mobile, "Load Timeline sample");
await mobile.waitForSelector(".card.unnamed");
await new Promise((r) => setTimeout(r, 600));
await clickText(mobile, "Include day");
await new Promise((r) => setTimeout(r, 300));
const mobileHeader = await header(mobile);
const sameHandoffRow = mobileHeader.copy && mobileHeader.download && Math.abs(mobileHeader.copy.top - mobileHeader.download.top) <= 4;
const handoffBelowTitle = mobileHeader.copy && mobileHeader.title && mobileHeader.copy.top >= mobileHeader.title.top + mobileHeader.title.height - 2;
const worldReachable = Boolean(mobileHeader.world && mobileHeader.world.height >= 44);
check(
  "mobile Timeline keeps This day above both handoff buttons and World events reachable",
  sameHandoffRow && handoffBelowTitle && worldReachable && (mobileHeader.firstCardTop ?? 999) < 420 && !mobileHeader.overflowX && mobileHeader.copyText === "Copy for Day One",
  JSON.stringify(mobileHeader),
);
await shot(mobile, "mobile-timeline-included");
await clickText(mobile, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const mobileAsk = await notice(mobile);
check("first mobile copy still asks to name the unnamed visit", /Name the unnamed visit, then Copy for Day One/.test(mobileAsk), mobileAsk);
await mobile.keyboard.type("Corner cafe", { delay: 4 });
await mobile.keyboard.press("Tab");
await new Promise((r) => setTimeout(r, 280));
const mobileNamed = await notice(mobile);
check("naming still points to Copy for Day One", /Visit named/.test(mobileNamed) && /Copy for Day One/.test(mobileNamed), mobileNamed);
await shot(mobile, "mobile-timeline-named");
await mobile.evaluate(() => navigator.clipboard.writeText(""));
await clickText(mobile, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const mobileClip = await mobile.evaluate(async () => navigator.clipboard.readText());
check(
  "named copy still omits walking and driving trips",
  mobileClip.includes("Corner cafe") && !mobileClip.includes("Walking trip") && !mobileClip.includes("Driving trip"),
  mobileClip,
);
await shot(mobile, "mobile-copied-named");
await mobile.evaluate(() => {
  for (const card of document.querySelectorAll("[data-record]")) {
    const title = card.querySelector("h3, .title-rename")?.textContent || "";
    if (title === "Walking trip") [...card.querySelectorAll("button")].find((b) => b.textContent === "Include")?.click();
  }
});
await new Promise((r) => setTimeout(r, 250));
await new Promise((r) => setTimeout(r, 2100));
await clickText(mobile, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const tripClip = await mobile.evaluate(async () => navigator.clipboard.readText());
check("a trip can still be included by hand", tripClip.includes("Walking trip") && !tripClip.includes("Driving trip"), tripClip);
await shot(mobile, "mobile-trip-included");

const download = await fresh(390, 844);
await clickText(download, "Samples");
await clickText(download, "Load Timeline sample");
await download.waitForSelector(".card.unnamed");
await new Promise((r) => setTimeout(r, 600));
await clickText(download, "Include day");
await new Promise((r) => setTimeout(r, 280));
await clickText(download, "Download Markdown");
await new Promise((r) => setTimeout(r, 280));
const downloadAsk = await notice(download);
check("first mobile download still asks to name the unnamed visit", /Name the unnamed visit, then Download Markdown/.test(downloadAsk), downloadAsk);
await download.keyboard.type("Corner cafe", { delay: 4 });
await download.keyboard.press("Tab");
await new Promise((r) => setTimeout(r, 280));
const downloadNamed = await notice(download);
check("naming after a download ask still points to Download Markdown", /Visit named/.test(downloadNamed) && /Download Markdown/.test(downloadNamed), downloadNamed);
await clickText(download, "Download Markdown");
await new Promise((r) => setTimeout(r, 280));
const downloaded = await notice(download);
check("download after naming still works from the phone Timeline", /Downloaded selected notes/.test(downloaded), downloaded);
await shot(download, "mobile-downloaded-named");

const desktop = await fresh(1280, 900);
await clickText(desktop, "Samples");
await clickText(desktop, "Load Timeline sample");
await desktop.waitForSelector(".card.unnamed");
await new Promise((r) => setTimeout(r, 600));
await clickText(desktop, "Include day");
await new Promise((r) => setTimeout(r, 280));
const desktopButtons = await desktop.evaluate(() => ({
  timelineDownload: [...document.querySelectorAll(".pane-handoff button")].some((b) => (b.textContent || "").trim() === "Download Markdown" && b.getBoundingClientRect().height > 0),
  writeDownload: [...document.querySelectorAll(".export-actions button")].some((b) => (b.textContent || "").trim() === "Download Markdown" && b.getBoundingClientRect().height > 0),
  headHeight: Math.round(document.querySelector(".timeline-pane .pane-head")?.getBoundingClientRect().height || 0),
}));
check(
  "desktop keeps Download Markdown on the handoff pane",
  !desktopButtons.timelineDownload && desktopButtons.writeDownload && desktopButtons.headHeight <= 48,
  JSON.stringify(desktopButtons),
);
await clickText(desktop, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
await desktop.keyboard.type("Neighborhood studio", { delay: 4 });
await desktop.keyboard.press("Tab");
await new Promise((r) => setTimeout(r, 280));
await desktop.evaluate(() => navigator.clipboard.writeText(""));
await clickText(desktop, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const desktopClip = await desktop.evaluate(async () => navigator.clipboard.readText());
check(
  "desktop named copy still omits walking and driving trips",
  desktopClip.includes("Neighborhood studio") && !desktopClip.includes("Walking trip") && !desktopClip.includes("Driving trip"),
  desktopClip,
);
await shot(desktop, "desktop-copied-named");

writeFileSync(`${OUT}/${PREFIX}-results.json`, JSON.stringify(results, null, 2));
await browser.close();
if (results.some((item) => !item.pass)) process.exit(1);
