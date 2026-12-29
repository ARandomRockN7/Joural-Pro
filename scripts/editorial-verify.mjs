import puppeteer from "puppeteer-core";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = process.env.APP_URL || "http://127.0.0.1:3000";
const OUT = process.env.SHOT_DIR || "/cursor/stores/self/media";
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
  await page.evaluate(() => document.fonts.ready);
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
  await page.screenshot({ path: `${OUT}/editorial-${name}.png` });
}

async function look(page) {
  return page.evaluate(() => {
    const body = getComputedStyle(document.body);
    const time = document.querySelector(".card-time");
    const copy = [...document.querySelectorAll("button")].find((b) => /Copy for Day One|Copied/.test(b.textContent || "") && b.getBoundingClientRect().height > 0);
    const include = document.querySelector("[data-include-day]");
    const hide = [...document.querySelectorAll("button")].find((b) => (b.textContent || "").trim() === "Hide" && b.getBoundingClientRect().height > 0);
    const box = (el) => {
      const r = el?.getBoundingClientRect();
      return r ? { height: Math.round(r.height), width: Math.round(r.width), top: Math.round(r.top) } : null;
    };
    return {
      font: body.fontFamily,
      size: body.fontSize,
      color: body.color,
      background: body.backgroundColor,
      timeFont: time ? getComputedStyle(time).fontFamily : "",
      copy: box(copy),
      include: box(include),
      hide: box(hide),
      firstCardTop: Math.round(document.querySelector("[data-record]")?.getBoundingClientRect().top || 0),
      overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      notice: document.querySelector(".notice")?.textContent || "",
    };
  });
}

const mobile = await fresh(390, 844);
await clickText(mobile, "Samples");
await clickText(mobile, "Load ordinary day");
await mobile.waitForSelector("[data-record='visit-1']");
await new Promise((r) => setTimeout(r, 500));
const mobileOrdinary = await look(mobile);
check(
  "phone ordinary day uses Gelasio and keeps Include day reachable",
  /Gelasio/.test(mobileOrdinary.font) && mobileOrdinary.include?.height >= 44 && !mobileOrdinary.overflowX,
  JSON.stringify(mobileOrdinary),
);
await shot(mobile, "mobile-ordinary");
await clickText(mobile, "Include day");
await new Promise((r) => setTimeout(r, 280));
const mobileIncluded = await look(mobile);
check("phone Include day keeps Copy for Day One at least 44px", (mobileIncluded.copy?.height ?? 0) >= 44 && !mobileIncluded.overflowX, JSON.stringify(mobileIncluded));
await shot(mobile, "mobile-ordinary-included");
await mobile.evaluate(() => {
  [...document.querySelectorAll("[data-record='visit-1'] button")].find((b) => b.textContent === "Hide")?.click();
});
await new Promise((r) => setTimeout(r, 280));
const hidden = await mobile.evaluate(() => ({
  text: document.querySelector(".hidden-list")?.textContent || "",
  visitGone: !document.querySelector("[data-record='visit-1']"),
}));
check("phone Hide still removes the included stop", /Paper Studio/.test(hidden.text) && /Show/.test(hidden.text) && hidden.visitGone, JSON.stringify(hidden));
await shot(mobile, "mobile-ordinary-hidden");
await mobile.evaluate(() => navigator.clipboard.writeText(""));
await clickText(mobile, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const ordinaryClip = await mobile.evaluate(async () => navigator.clipboard.readText());
check("phone copy after Hide leaves Paper Studio out", !ordinaryClip.includes("Paper Studio") && ordinaryClip.includes("Review cover sketches"), ordinaryClip);
await shot(mobile, "mobile-ordinary-copied");

const timeline = await fresh(390, 844);
await clickText(timeline, "Samples");
await clickText(timeline, "Load Timeline sample");
await timeline.waitForSelector(".card.unnamed");
await new Promise((r) => setTimeout(r, 600));
const timelineBefore = await look(timeline);
check("phone Timeline sample uses Ubuntu Mono for times", /Ubuntu Mono/.test(timelineBefore.timeFont) && !timelineBefore.overflowX, JSON.stringify(timelineBefore));
await shot(timeline, "mobile-timeline");
await clickText(timeline, "Include day");
await new Promise((r) => setTimeout(r, 280));
await shot(timeline, "mobile-timeline-included");
await clickText(timeline, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const copyAsk = await timeline.evaluate(() => document.querySelector(".notice")?.textContent || "");
check("first phone copy still asks to name the unnamed visit", /Name the unnamed visit, then Copy for Day One/.test(copyAsk), copyAsk);
await shot(timeline, "mobile-copy-asks-name");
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

const desktop = await fresh(1280, 900);
await clickText(desktop, "Samples");
await clickText(desktop, "Load ordinary day");
await desktop.waitForSelector("[data-record='visit-1']");
await new Promise((r) => setTimeout(r, 500));
const desktopOrdinary = await look(desktop);
check("desktop ordinary day uses Gelasio and Editorial text color", /Gelasio/.test(desktopOrdinary.font) && desktopOrdinary.color === "rgb(17, 24, 39)" && !desktopOrdinary.overflowX, JSON.stringify(desktopOrdinary));
await shot(desktop, "desktop-ordinary");
await clickText(desktop, "Include day");
await new Promise((r) => setTimeout(r, 280));
await shot(desktop, "desktop-ordinary-included");
await desktop.evaluate(() => navigator.clipboard.writeText(""));
await clickText(desktop, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const desktopClip = await desktop.evaluate(async () => navigator.clipboard.readText());
check("desktop copy after Include day keeps the ordinary stops", desktopClip.includes("Paper Studio") && desktopClip.includes("Review cover sketches"), desktopClip);
await shot(desktop, "desktop-ordinary-copied");

const desktopTimeline = await fresh(1280, 900);
await clickText(desktopTimeline, "Samples");
await clickText(desktopTimeline, "Load Timeline sample");
await desktopTimeline.waitForSelector(".card.unnamed");
await new Promise((r) => setTimeout(r, 600));
await clickText(desktopTimeline, "Include day");
await new Promise((r) => setTimeout(r, 280));
await shot(desktopTimeline, "desktop-timeline-included");
await clickText(desktopTimeline, "Download Markdown");
await new Promise((r) => setTimeout(r, 280));
await desktopTimeline.keyboard.type("Neighborhood studio", { delay: 4 });
await desktopTimeline.keyboard.press("Tab");
await new Promise((r) => setTimeout(r, 280));
await clickText(desktopTimeline, "Download Markdown");
await new Promise((r) => setTimeout(r, 280));
const desktopDownload = await desktopTimeline.evaluate(() => document.querySelector(".notice")?.textContent || "");
check("desktop download after naming still works", /Downloaded selected notes/.test(desktopDownload), desktopDownload);
await shot(desktopTimeline, "desktop-timeline-named");

const focus = await fresh(1280, 900);
await clickText(focus, "Samples");
await clickText(focus, "Load ordinary day");
await focus.waitForSelector("[data-include-day]");
await focus.keyboard.press("Tab");
const focusRing = await focus.evaluate(() => {
  const el = document.activeElement;
  const style = el ? getComputedStyle(el) : null;
  return { tag: el?.tagName || "", outline: style?.outlineStyle || "", width: style?.outlineWidth || "" };
});
check("keyboard focus stays visible", focusRing.outline !== "none" && focusRing.width !== "0px", JSON.stringify(focusRing));

writeFileSync(`${OUT}/editorial-results.json`, JSON.stringify(results, null, 2));
await browser.close();
if (results.some((item) => !item.pass)) process.exit(1);
