import puppeteer from "puppeteer-core";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = process.env.APP_URL || "http://127.0.0.1:3000";
const OUT = process.env.SHOT_DIR || "/cursor/stores/self/media";
const PREFIX = process.env.SHOT_PREFIX || "assist5";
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
    [...document.querySelectorAll("button")].find((b) => b.textContent?.includes(label))?.click();
  }, text);
}

async function shot(page, name) {
  await page.screenshot({ path: `${OUT}/${PREFIX}-${name}.png` });
}

async function copiedHandoff(page) {
  const clickCopy = () =>
    page.evaluate(() => {
      const button = [...document.querySelectorAll("button")].find((item) => /Copy/.test(item.textContent || "") && item.getBoundingClientRect().height > 0);
      button?.click();
    });
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await clickCopy();
    await new Promise((r) => setTimeout(r, 250));
    const blocked = await page.evaluate(
      () => /Include remaining, then|Name the unnamed visit/.test(document.body.textContent || "") && !/Copied selected notes/.test(document.body.textContent || ""),
    );
    if (!blocked) break;
  }
  return page.evaluate(async () => {
    try {
      return await navigator.clipboard.readText();
    } catch (error) {
      return `clipboard error: ${error}`;
    }
  });
}

const desktop = await fresh(1280, 900);
await clickText(desktop, "Samples");
await clickText(desktop, "Load ordinary day");
await desktop.waitForSelector("[data-record='visit-1']");
await new Promise((r) => setTimeout(r, 700));
await shot(desktop, "desktop-ordinary");
const nearby = await desktop.$eval("[data-association]", (el) => el.textContent || "");
check("desktop nearby confirm includes without a second include tap", /Confirm/.test(nearby) && /Reject/.test(nearby) && !/Include nearby/.test(nearby), nearby);
check("desktop ordinary day offers include day", /Include day/.test(await desktop.$eval(".day-include", (el) => el.textContent || "")), "include day present");

await clickText(desktop, "Confirm");
await new Promise((r) => setTimeout(r, 300));
await shot(desktop, "desktop-nearby-confirmed");
const included = await desktop.$$eval("[data-record]", (els) =>
  els.filter((el) => /Included/.test(el.textContent || "")).map((el) => el.getAttribute("data-record")),
);
check(
  "confirm selects the nearby records",
  ["visit-1", "cal-1", "photo-1", "voice-1"].every((id) => included.includes(id)),
  JSON.stringify(included),
);
const grouped = await desktop.$eval("[data-association]", (el) => el.textContent || "");
check("confirm groups nearby and leaves later tasks out", /Grouped/.test(grouped) && !included.includes("task-1") && !included.includes("task-2"), `${grouped} || ${JSON.stringify(included)}`);
check("later tasks keep include remaining", /Include remaining/.test(await desktop.$eval(".day-include", (el) => el.textContent || "")), "include remaining present");

await clickText(desktop, "Include remaining");
await new Promise((r) => setTimeout(r, 250));
const afterRemaining = await desktop.$$eval("[data-record]", (els) =>
  els.filter((el) => /Included/.test(el.textContent || "")).map((el) => el.getAttribute("data-record")),
);
check("include remaining selects later tasks", afterRemaining.length >= 6, JSON.stringify(afterRemaining));
await desktop.focus("[data-testid=editor]");
await desktop.keyboard.type("Need the quieter sketch printed.", { delay: 3 });
const desktopCopied = await copiedHandoff(desktop);
check(
  "copied ordinary handoff keeps nearby items, later tasks, and scratch note",
  desktopCopied.includes("Need the quieter sketch printed.") &&
    desktopCopied.includes("Paper Studio") &&
    /looked at both sketches/.test(desktopCopied) &&
    /print request|File the sketch/.test(desktopCopied),
  desktopCopied,
);
await clickText(desktop, "Preview Markdown");
await desktop.waitForSelector("[data-testid=export-preview]");
await shot(desktop, "desktop-write-export");

const timeline = await fresh(1280, 900);
await clickText(timeline, "Samples");
await clickText(timeline, "Load Timeline sample");
await timeline.waitForSelector(".card.unnamed");
await new Promise((r) => setTimeout(r, 700));
await shot(timeline, "desktop-timeline");
const unnamed = await timeline.$eval(".card.unnamed", (el) => {
  const input = el.querySelector("input");
  const box = input?.getBoundingClientRect();
  return {
    height: Math.round(el.getBoundingClientRect().height),
    inputWidth: box ? Math.round(box.width) : 0,
    placeholder: input?.getAttribute("placeholder") || "",
  };
});
check("desktop unnamed visit still offers a wide name field", unnamed.inputWidth > 220 && /Studio, cafe, home/.test(unnamed.placeholder), JSON.stringify(unnamed));
await clickText(timeline, "Include day");
await new Promise((r) => setTimeout(r, 300));
await shot(timeline, "desktop-timeline-included");
const timelineIncluded = await timeline.$$eval("[data-record]", (els) =>
  els.filter((el) => /Included/.test(el.textContent || "")).map((el) => el.getAttribute("data-record")),
);
check("include day selects visits and leaves trips out", timelineIncluded.length >= 3 && !timelineIncluded.some((id) => /trip/.test(id)), JSON.stringify(timelineIncluded));
await timeline.focus("[data-testid=editor]");
await timeline.keyboard.type("Walked from home, then stopped without a place name.", { delay: 3 });
const timelineCopied = await copiedHandoff(timeline);
check(
  "copied timeline handoff keeps Home, unnamed visit, and scratch note",
  timelineCopied.includes("Walked from home, then stopped without a place name.") &&
    timelineCopied.includes("Home") &&
    timelineCopied.includes("Unnamed visit") &&
    !/\d+\.\d{3,}/.test(timelineCopied),
  timelineCopied,
);

const mobile = await fresh(390, 844);
await clickText(mobile, "Samples");
await clickText(mobile, "Load ordinary day");
await mobile.waitForSelector("[data-record='visit-1']");
await new Promise((r) => setTimeout(r, 500));
await shot(mobile, "mobile-ordinary");
const mobileNearby = await mobile.evaluate(() => {
  const assoc = document.querySelector("[data-association]");
  const box = assoc?.getBoundingClientRect();
  return {
    text: assoc?.textContent || "",
    top: box ? Math.round(box.top) : null,
    firstTop: Math.round(document.querySelector("[data-record]")?.getBoundingClientRect().top || 0),
    includeDay: document.querySelector(".day-include")?.textContent || "",
    chips: [...document.querySelectorAll(".assoc-chip")].map((el) => el.textContent),
  };
});
check("mobile nearby confirm and reject stay usable", /Confirm/.test(mobileNearby.text) && /Reject/.test(mobileNearby.text) && (mobileNearby.top ?? 999) < 360, JSON.stringify(mobileNearby));
check("mobile nearby items stay identifiable", ["Review cover sketches", "Two pencil sketches", "Paper Studio", "Voice note"].every((item) => mobileNearby.chips.includes(item)), JSON.stringify(mobileNearby.chips));
check("mobile ordinary day offers include day", /Include day/.test(mobileNearby.includeDay), mobileNearby.includeDay);

await clickText(mobile, "Confirm");
await new Promise((r) => setTimeout(r, 300));
await shot(mobile, "mobile-nearby-confirmed");
const mobileIncluded = await mobile.$$eval("[data-record]", (els) =>
  els.filter((el) => /Included/.test(el.textContent || "")).map((el) => el.getAttribute("data-record")),
);
check("mobile confirm selects grouped records", ["visit-1", "cal-1", "photo-1", "voice-1"].every((id) => mobileIncluded.includes(id)), JSON.stringify(mobileIncluded));
await clickText(mobile, "Copy for Day One");
await new Promise((r) => setTimeout(r, 250));
const remainingAsk = await mobile.evaluate(() => document.querySelector(".notice")?.textContent || "");
if (/Include remaining, then Copy for Day One/.test(remainingAsk)) {
  await clickText(mobile, "Copy for Day One");
  await new Promise((r) => setTimeout(r, 250));
}
const mobileCopied = await mobile.evaluate(async () => navigator.clipboard.readText());
check("mobile copy after confirm keeps Paper Studio and voice note", mobileCopied.includes("Paper Studio") && /looked at both sketches/.test(mobileCopied), mobileCopied);
await shot(mobile, "mobile-copied");

const mobileTimeline = await fresh(390, 844);
await clickText(mobileTimeline, "Samples");
await clickText(mobileTimeline, "Load Timeline sample");
await mobileTimeline.waitForSelector(".card.unnamed");
await new Promise((r) => setTimeout(r, 700));
await shot(mobileTimeline, "mobile-timeline");
const mobileUnnamed = await mobileTimeline.$eval(".card.unnamed", (el) => {
  const input = el.querySelector("input");
  const box = input?.getBoundingClientRect();
  return {
    height: Math.round(el.getBoundingClientRect().height),
    inputWidth: box ? Math.round(box.width) : 0,
    placeholder: input?.getAttribute("placeholder") || "",
  };
});
check("mobile unnamed visit name field is wide enough to type", mobileUnnamed.inputWidth > 180 && mobileUnnamed.height < 160, JSON.stringify(mobileUnnamed));
await clickText(mobileTimeline, "Include day");
await new Promise((r) => setTimeout(r, 300));
await shot(mobileTimeline, "mobile-timeline-included");
const mobileTimelineIncluded = await mobileTimeline.$$eval("[data-record]", (els) =>
  els.filter((el) => /Included/.test(el.textContent || "")).map((el) => el.getAttribute("data-record")),
);
check("mobile include day selects visits and leaves trips out", mobileTimelineIncluded.length >= 3 && !mobileTimelineIncluded.some((id) => /trip/.test(id)), JSON.stringify(mobileTimelineIncluded));
await clickText(mobileTimeline, "Write");
await mobileTimeline.focus("[data-testid=editor]");
await mobileTimeline.keyboard.type("Phone Timeline scratch note.", { delay: 3 });
const mobileTimelineCopied = await copiedHandoff(mobileTimeline);
check(
  "copied mobile timeline handoff keeps scratch, Home, and unnamed visit",
  mobileTimelineCopied.includes("Phone Timeline scratch note.") && mobileTimelineCopied.includes("Home") && mobileTimelineCopied.includes("Unnamed visit"),
  mobileTimelineCopied,
);
await shot(mobileTimeline, "mobile-timeline-handoff");

writeFileSync(`${OUT}/${PREFIX}-results.json`, JSON.stringify(results, null, 2));
await browser.close();
if (results.some((item) => !item.pass)) process.exit(1);
