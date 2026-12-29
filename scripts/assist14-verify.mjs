import puppeteer from "puppeteer-core";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = process.env.APP_URL || "http://127.0.0.1:3000";
const OUT = process.env.SHOT_DIR || "/cursor/stores/self/media";
const PREFIX = process.env.SHOT_PREFIX || "assist14";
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

async function clipboard(page) {
  return page.evaluate(async () => {
    try {
      return await navigator.clipboard.readText();
    } catch (error) {
      return `clipboard error: ${error}`;
    }
  });
}

async function loadIncludedDay(page) {
  await clickText(page, "Samples");
  await clickText(page, "Load Timeline sample");
  await page.waitForSelector(".card.unnamed");
  await new Promise((r) => setTimeout(r, 600));
  await clickText(page, "Include day");
  await new Promise((r) => setTimeout(r, 280));
}

const desktopDownloadThenCopy = await fresh(1280, 900);
await loadIncludedDay(desktopDownloadThenCopy);
await desktopDownloadThenCopy.evaluate(() => navigator.clipboard.writeText(""));
await clickText(desktopDownloadThenCopy, "Download Markdown");
await new Promise((r) => setTimeout(r, 280));
const desktopDownloadAsk = await notice(desktopDownloadThenCopy);
check(
  "first desktop download still asks to name the unnamed visit",
  /Name the unnamed visit, then download/.test(desktopDownloadAsk) && !/Downloaded selected notes/.test(desktopDownloadAsk),
  desktopDownloadAsk,
);
await clickText(desktopDownloadThenCopy, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const desktopCopyAfterDownload = await notice(desktopDownloadThenCopy);
const desktopCopyAfterDownloadClip = await clipboard(desktopDownloadThenCopy);
check(
  "copy after a download prompt still asks to name the unnamed visit",
  /Name the unnamed visit, then Copy for Day One/.test(desktopCopyAfterDownload) && desktopCopyAfterDownloadClip === "",
  `${desktopCopyAfterDownload} | ${desktopCopyAfterDownloadClip}`,
);
await shot(desktopDownloadThenCopy, "desktop-download-then-copy-asks");
await clickText(desktopDownloadThenCopy, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const desktopSecondCopyClip = await clipboard(desktopDownloadThenCopy);
check(
  "second copy still keeps Unnamed visit when naming is skipped",
  desktopSecondCopyClip.includes("Unnamed visit") && !desktopSecondCopyClip.includes("Walking trip") && !desktopSecondCopyClip.includes("Driving trip"),
  desktopSecondCopyClip,
);

const desktopCopyThenDownload = await fresh(1280, 900);
await loadIncludedDay(desktopCopyThenDownload);
await clickText(desktopCopyThenDownload, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const desktopCopyAsk = await notice(desktopCopyThenDownload);
check(
  "first desktop copy still asks to name the unnamed visit",
  /Name the unnamed visit, then Copy for Day One/.test(desktopCopyAsk),
  desktopCopyAsk,
);
await clickText(desktopCopyThenDownload, "Download Markdown");
await new Promise((r) => setTimeout(r, 280));
const desktopDownloadAfterCopy = await notice(desktopCopyThenDownload);
check(
  "download after a copy prompt still asks to name the unnamed visit",
  /Name the unnamed visit, then download/.test(desktopDownloadAfterCopy) && !/Downloaded selected notes/.test(desktopDownloadAfterCopy),
  desktopDownloadAfterCopy,
);
await shot(desktopCopyThenDownload, "desktop-copy-then-download-asks");
await clickText(desktopCopyThenDownload, "Download Markdown");
await new Promise((r) => setTimeout(r, 280));
const desktopSecondDownload = await notice(desktopCopyThenDownload);
check(
  "second download still keeps Unnamed visit when naming is skipped",
  /Downloaded selected notes/.test(desktopSecondDownload),
  desktopSecondDownload,
);

const named = await fresh(1280, 900);
await loadIncludedDay(named);
await clickText(named, "Download Markdown");
await new Promise((r) => setTimeout(r, 280));
await named.keyboard.type("Neighborhood studio", { delay: 4 });
await named.keyboard.press("Tab");
await new Promise((r) => setTimeout(r, 280));
const namedNotice = await notice(named);
check(
  "naming after a download prompt still points to Copy for Day One",
  /Visit named/.test(namedNotice) && /Copy for Day One/.test(namedNotice),
  namedNotice,
);
await named.evaluate(() => navigator.clipboard.writeText(""));
await clickText(named, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const namedClip = await clipboard(named);
check(
  "named copy still omits walking and driving trips",
  namedClip.includes("Neighborhood studio") && !namedClip.includes("Unnamed visit") && !namedClip.includes("Walking trip") && !namedClip.includes("Driving trip"),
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
const tripClip = await clipboard(named);
check("a trip can still be included by hand", tripClip.includes("Walking trip") && !tripClip.includes("Driving trip"), tripClip);
await shot(named, "desktop-trip-included");

const mobile = await fresh(390, 844);
await loadIncludedDay(mobile);
await clickText(mobile, "Write");
await new Promise((r) => setTimeout(r, 200));
await clickText(mobile, "Download Markdown");
await new Promise((r) => setTimeout(r, 280));
const mobileDownloadAsk = await notice(mobile);
check(
  "first mobile download still asks to name the unnamed visit",
  /Name the unnamed visit, then Copy for Day One/.test(mobileDownloadAsk) && /Open Write/.test(mobileDownloadAsk),
  mobileDownloadAsk,
);
await clickText(mobile, "Timeline");
await new Promise((r) => setTimeout(r, 200));
await mobile.evaluate(() => navigator.clipboard.writeText(""));
await clickText(mobile, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const mobileCopyAfterDownload = await notice(mobile);
const mobileCopyAfterDownloadClip = await clipboard(mobile);
check(
  "mobile copy after a download prompt still asks to name the unnamed visit",
  /Name the unnamed visit, then Copy for Day One/.test(mobileCopyAfterDownload) && mobileCopyAfterDownloadClip === "",
  `${mobileCopyAfterDownload} | ${mobileCopyAfterDownloadClip}`,
);
await shot(mobile, "mobile-download-then-copy-asks");
const mobileIncluded = await mobile.$$eval("[data-record]", (els) =>
  els.filter((el) => /Included/.test(el.textContent || "")).map((el) => el.querySelector("h3, .title-rename")?.textContent || ""),
);
check(
  "include day still leaves walking and driving trips out",
  mobileIncluded.includes("Home") && !mobileIncluded.some((title) => /Walking trip|Driving trip/.test(title)),
  JSON.stringify(mobileIncluded),
);
await shot(mobile, "mobile-timeline-included");

writeFileSync(`${OUT}/${PREFIX}-results.json`, JSON.stringify(results, null, 2));
await browser.close();
if (results.some((item) => !item.pass)) process.exit(1);
