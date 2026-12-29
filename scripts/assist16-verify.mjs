import puppeteer from "puppeteer-core";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = process.env.APP_URL || "http://127.0.0.1:3000";
const OUT = process.env.SHOT_DIR || "/cursor/stores/self/media";
const PREFIX = process.env.SHOT_PREFIX || "assist16";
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

async function handoffButtons(page) {
  return page.evaluate(() => {
    const visible = (label) => [...document.querySelectorAll("button")].some((b) => (b.textContent || "").trim() === label && b.getBoundingClientRect().height > 0);
    const download = [...document.querySelectorAll(".pane-handoff button")].find((b) => (b.textContent || "").trim() === "Download Markdown");
    const box = download?.getBoundingClientRect();
    return {
      copy: visible("Copy for Day One") || visible("Copied"),
      download: visible("Download Markdown"),
      downloadHeight: box ? Math.round(box.height) : null,
      overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      pane: document.querySelector("[data-pane=timeline]")?.hidden ? "write" : "timeline",
    };
  });
}

const mobile = await fresh(390, 844);
await loadIncludedDay(mobile);
const mobileIncluded = await handoffButtons(mobile);
check(
  "mobile Timeline shows Download Markdown beside Copy for Day One",
  mobileIncluded.copy && mobileIncluded.download && (mobileIncluded.downloadHeight ?? 0) >= 44 && !mobileIncluded.overflowX,
  JSON.stringify(mobileIncluded),
);
await shot(mobile, "mobile-timeline-included");
await clickText(mobile, "Download Markdown");
await new Promise((r) => setTimeout(r, 280));
const mobileAsk = await notice(mobile);
const mobileAskView = await handoffButtons(mobile);
check(
  "first mobile Timeline download asks to name the unnamed visit",
  /Name the unnamed visit, then Download Markdown/.test(mobileAsk) && !/Downloaded selected notes/.test(mobileAsk) && mobileAskView.pane === "timeline" && mobileAskView.download,
  `${mobileAsk} | ${JSON.stringify(mobileAskView)}`,
);
await shot(mobile, "mobile-download-asks-name");
await mobile.keyboard.type("Corner cafe", { delay: 4 });
await mobile.keyboard.press("Tab");
await new Promise((r) => setTimeout(r, 280));
const mobileNamed = await notice(mobile);
check(
  "naming after a phone download ask points to Download Markdown",
  /Visit named/.test(mobileNamed) && /Download Markdown/.test(mobileNamed) && !/Name the unnamed visit/.test(mobileNamed),
  mobileNamed,
);
await shot(mobile, "mobile-timeline-named");
await clickText(mobile, "Download Markdown");
await new Promise((r) => setTimeout(r, 280));
const mobileDownloaded = await notice(mobile);
check("download after naming works from the phone Timeline", /Downloaded selected notes/.test(mobileDownloaded), mobileDownloaded);
await shot(mobile, "mobile-downloaded-named");
const included = await mobile.$$eval("[data-record]", (els) =>
  els.filter((el) => /Included/.test(el.textContent || "")).map((el) => el.querySelector("h3, .title-rename")?.textContent || ""),
);
check(
  "include day still leaves walking and driving trips out",
  included.includes("Home") && included.includes("Corner cafe") && !included.some((title) => /Walking trip|Driving trip/.test(title)),
  JSON.stringify(included),
);
await mobile.evaluate(() => {
  for (const card of document.querySelectorAll("[data-record]")) {
    const title = card.querySelector("h3, .title-rename")?.textContent || "";
    if (title === "Walking trip") [...card.querySelectorAll("button")].find((b) => b.textContent === "Include")?.click();
  }
});
await new Promise((r) => setTimeout(r, 250));
await clickText(mobile, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const tripClip = await mobile.evaluate(async () => navigator.clipboard.readText());
check("a trip can still be included by hand", tripClip.includes("Walking trip") && tripClip.includes("Corner cafe") && !tripClip.includes("Driving trip"), tripClip);
await shot(mobile, "mobile-trip-included");

const desktop = await fresh(1280, 900);
await loadIncludedDay(desktop);
const desktopButtons = await desktop.evaluate(() => ({
  timelineDownload: [...document.querySelectorAll(".pane-handoff button")].some((b) => (b.textContent || "").trim() === "Download Markdown" && b.getBoundingClientRect().height > 0),
  writeDownload: [...document.querySelectorAll(".export-actions button")].some((b) => (b.textContent || "").trim() === "Download Markdown" && b.getBoundingClientRect().height > 0),
}));
check(
  "desktop keeps Download Markdown on the handoff pane",
  !desktopButtons.timelineDownload && desktopButtons.writeDownload,
  JSON.stringify(desktopButtons),
);
await clickText(desktop, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
await desktop.keyboard.type("Neighborhood studio", { delay: 4 });
await desktop.keyboard.press("Tab");
await new Promise((r) => setTimeout(r, 280));
const desktopNamed = await notice(desktop);
check("desktop naming still points to Copy for Day One", /Visit named/.test(desktopNamed) && /Copy for Day One/.test(desktopNamed), desktopNamed);
await desktop.evaluate(() => navigator.clipboard.writeText(""));
await clickText(desktop, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const desktopClip = await desktop.evaluate(async () => navigator.clipboard.readText());
check(
  "named copy still omits walking and driving trips",
  desktopClip.includes("Neighborhood studio") && !desktopClip.includes("Walking trip") && !desktopClip.includes("Driving trip"),
  desktopClip,
);
await shot(desktop, "desktop-copied-named");

writeFileSync(`${OUT}/${PREFIX}-results.json`, JSON.stringify(results, null, 2));
await browser.close();
if (results.some((item) => !item.pass)) process.exit(1);
