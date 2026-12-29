import puppeteer from "puppeteer-core";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = process.env.APP_URL || "http://127.0.0.1:3000";
const OUT = process.env.SHOT_DIR || "/cursor/stores/self/media";
const PREFIX = process.env.SHOT_PREFIX || "assist22";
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

async function handoffLook(page) {
  return page.evaluate(() => {
    const visible = (label) => [...document.querySelectorAll("button")].find((b) => (b.textContent || "").trim() === label && b.getBoundingClientRect().height > 0);
    const copy = visible("Copy for Day One") || visible("Copied");
    const include = document.querySelector("[data-include-day]");
    const download = visible("Download Markdown");
    const box = (el) => {
      const r = el?.getBoundingClientRect();
      return r ? { top: Math.round(r.top), height: Math.round(r.height), width: Math.round(r.width) } : null;
    };
    return {
      copyPrimary: copy?.classList.contains("primary") || false,
      includePrimary: include?.classList.contains("primary") || false,
      include: include?.textContent?.trim() || "",
      copy: box(copy),
      download: box(download),
      notice: document.querySelector(".notice")?.textContent || "",
      overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    };
  });
}

const mobile = await fresh(390, 844);
await clickText(mobile, "Samples");
await clickText(mobile, "Load ordinary day");
await mobile.waitForSelector("[data-record='visit-1']");
await new Promise((r) => setTimeout(r, 500));
const mobileBefore = await handoffLook(mobile);
check(
  "phone Copy for Day One stays quiet until the day is included",
  !mobileBefore.copyPrimary && mobileBefore.includePrimary && mobileBefore.include === "Include day" && (mobileBefore.copy?.width ?? 0) > 150 && Math.abs((mobileBefore.copy?.top ?? 0) - (mobileBefore.download?.top ?? 99)) <= 4 && !mobileBefore.overflowX,
  JSON.stringify(mobileBefore),
);
await shot(mobile, "mobile-ordinary");
await clickText(mobile, "Include day");
await new Promise((r) => setTimeout(r, 280));
const mobileIncluded = await handoffLook(mobile);
check("phone Copy for Day One becomes primary after Include day", mobileIncluded.copyPrimary && !mobileIncluded.include, JSON.stringify(mobileIncluded));
await shot(mobile, "mobile-ordinary-included");
await mobile.evaluate(() => navigator.clipboard.writeText(""));
await clickText(mobile, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const ordinaryClip = await mobile.evaluate(async () => navigator.clipboard.readText());
check("copy after Include day keeps the ordinary stops", ordinaryClip.includes("Paper Studio") && ordinaryClip.includes("Review cover sketches"), ordinaryClip);
await shot(mobile, "mobile-ordinary-copied");

const timeline = await fresh(390, 844);
await clickText(timeline, "Samples");
await clickText(timeline, "Load Timeline sample");
await timeline.waitForSelector(".card.unnamed");
await new Promise((r) => setTimeout(r, 600));
const timelineBefore = await handoffLook(timeline);
check("phone Timeline Copy stays quiet before Include day", !timelineBefore.copyPrimary && timelineBefore.include === "Include day", JSON.stringify(timelineBefore));
await shot(timeline, "mobile-timeline");
await clickText(timeline, "Include day");
await new Promise((r) => setTimeout(r, 280));
await clickText(timeline, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const copyAsk = await timeline.evaluate(() => document.querySelector(".notice")?.textContent || "");
check("first phone copy still asks to name the unnamed visit", /Name the unnamed visit, then Copy for Day One/.test(copyAsk), copyAsk);
await timeline.keyboard.type("Corner cafe", { delay: 4 });
await timeline.keyboard.press("Tab");
await new Promise((r) => setTimeout(r, 280));
await timeline.evaluate(() => navigator.clipboard.writeText(""));
await clickText(timeline, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const namedClip = await timeline.evaluate(async () => navigator.clipboard.readText());
check("named copy still omits walking and driving trips", namedClip.includes("Corner cafe") && !namedClip.includes("Walking trip") && !namedClip.includes("Driving trip"), namedClip);
await shot(timeline, "mobile-timeline-named");
await timeline.evaluate(() => {
  for (const card of document.querySelectorAll("[data-record]")) {
    const title = card.querySelector("h3, .title-rename")?.textContent || "";
    if (title === "Walking trip") [...card.querySelectorAll("button")].find((b) => b.textContent === "Include")?.click();
  }
});
await new Promise((r) => setTimeout(r, 250));
await new Promise((r) => setTimeout(r, 2100));
await clickText(timeline, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const tripClip = await timeline.evaluate(async () => navigator.clipboard.readText());
check("a trip can still be included by hand", tripClip.includes("Walking trip") && !tripClip.includes("Driving trip"), tripClip);
await shot(timeline, "mobile-trip-included");
await clickText(timeline, "Download Markdown");
await new Promise((r) => setTimeout(r, 280));
const downloaded = await timeline.evaluate(() => document.querySelector(".notice")?.textContent || "");
check("download after naming still works from the phone Timeline", /Downloaded selected notes/.test(downloaded), downloaded);
await shot(timeline, "mobile-downloaded-named");

const scratch = await fresh(1280, 900);
await clickText(scratch, "Samples");
await clickText(scratch, "Load ordinary day");
await scratch.waitForSelector("[data-record='visit-1']");
await new Promise((r) => setTimeout(r, 400));
const desktopBefore = await handoffLook(scratch);
check("desktop Copy stays quiet before Include day", !desktopBefore.copyPrimary && desktopBefore.includePrimary, JSON.stringify(desktopBefore));
await shot(scratch, "desktop-ordinary");
await scratch.evaluate(() => {
  const area = document.querySelector("textarea");
  const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value").set;
  setter.call(area, "Need the quieter sketch printed.");
  area.dispatchEvent(new Event("input", { bubbles: true }));
});
await new Promise((r) => setTimeout(r, 200));
const scratchLook = await handoffLook(scratch);
check("scratch notes make Copy for Day One primary before Include day", scratchLook.copyPrimary, JSON.stringify(scratchLook));
await scratch.evaluate(() => navigator.clipboard.writeText(""));
await clickText(scratch, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const scratchClip = await scratch.evaluate(async () => navigator.clipboard.readText());
check("scratch-only copy still works before Include day", scratchClip.includes("Need the quieter sketch printed.") && !scratchClip.includes("Paper Studio"), scratchClip);
await shot(scratch, "desktop-scratch-copied");

const desktop = await fresh(1280, 900);
await clickText(desktop, "Samples");
await clickText(desktop, "Load ordinary day");
await desktop.waitForSelector("[data-record='visit-1']");
await new Promise((r) => setTimeout(r, 400));
await clickText(desktop, "Include day");
await new Promise((r) => setTimeout(r, 280));
const desktopIncluded = await handoffLook(desktop);
check("desktop Copy for Day One becomes primary after Include day", desktopIncluded.copyPrimary, JSON.stringify(desktopIncluded));
await shot(desktop, "desktop-ordinary-included");

writeFileSync(`${OUT}/${PREFIX}-results.json`, JSON.stringify(results, null, 2));
await browser.close();
if (results.some((item) => !item.pass)) process.exit(1);
