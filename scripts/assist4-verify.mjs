import puppeteer from "puppeteer-core";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = process.env.APP_URL || "http://127.0.0.1:3000";
const OUT = process.env.SHOT_DIR || "/cursor/stores/self/media";
const PREFIX = process.env.SHOT_PREFIX || "assist4";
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
check("desktop nearby offers confirm", /Confirm/.test(nearby) && /Reject/.test(nearby), nearby);

await clickText(desktop, "Copy");
await new Promise((r) => setTimeout(r, 250));
const emptyNotice = await desktop.$eval(".notice", (el) => el.textContent || "").catch(() => "");
const emptyCopy = await desktop.evaluate(async () => {
  try { return await navigator.clipboard.readText(); } catch { return ""; }
});
check("empty copy asks to include items first", /Include day, then Copy for Day One/.test(emptyNotice) && !/Paper Studio/.test(emptyCopy), `${emptyNotice} || ${emptyCopy}`);

await clickText(desktop, "Confirm");
await new Promise((r) => setTimeout(r, 300));
await shot(desktop, "desktop-nearby-included");
const included = await desktop.$$eval("[data-record]", (els) =>
  els.filter((el) => /Included/.test(el.textContent || "")).map((el) => el.getAttribute("data-record")),
);
check(
  "include nearby selects the grouped records",
  ["visit-1", "cal-1", "photo-1", "voice-1"].every((id) => included.includes(id)),
  JSON.stringify(included),
);
const grouped = await desktop.$eval("[data-association]", (el) => el.textContent || "");
check("nearby becomes grouped after include", /Grouped/.test(grouped) && !/Confirm/.test(grouped), grouped);

await desktop.focus("[data-testid=editor]");
await desktop.keyboard.type("Need the quieter sketch printed.", { delay: 3 });
const desktopCopied = await copiedHandoff(desktop);
check(
  "copied ordinary handoff keeps nearby items and scratch note",
  desktopCopied.includes("Need the quieter sketch printed.") &&
    desktopCopied.includes("Paper Studio") &&
    /looked at both sketches/.test(desktopCopied),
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
const unnamedHeight = await timeline.$eval(".card.unnamed", (el) => Math.round(el.getBoundingClientRect().height));
const namedHeight = await timeline.$eval("[data-record]", (el) => Math.round(el.getBoundingClientRect().height));
check("unnamed visit stays compact enough to scan", unnamedHeight < 150 && unnamedHeight > namedHeight, JSON.stringify({ unnamedHeight, namedHeight }));
check("unnamed visit still offers naming", /Name this place/.test(await timeline.$eval(".card.unnamed", (el) => el.textContent || "")), "name field present");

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
    height: box ? Math.round(box.height) : null,
    firstTop: Math.round(document.querySelector("[data-record]")?.getBoundingClientRect().top || 0),
    chips: [...document.querySelectorAll(".assoc-chip")].map((el) => el.textContent),
  };
});
check("mobile nearby include and reject stay usable", /Confirm/.test(mobileNearby.text) && /Reject/.test(mobileNearby.text) && (mobileNearby.top ?? 999) < 360, JSON.stringify(mobileNearby));
check("mobile nearby items stay identifiable", ["Review cover sketches", "Two pencil sketches", "Paper Studio", "Voice note"].every((item) => mobileNearby.chips.includes(item)), JSON.stringify(mobileNearby.chips));

await clickText(mobile, "Confirm");
await new Promise((r) => setTimeout(r, 300));
await shot(mobile, "mobile-nearby-included");
const mobileIncluded = await mobile.$$eval("[data-record]", (els) =>
  els.filter((el) => /Included/.test(el.textContent || "")).map((el) => el.getAttribute("data-record")),
);
check("mobile include nearby selects grouped records", ["visit-1", "cal-1", "photo-1", "voice-1"].every((id) => mobileIncluded.includes(id)), JSON.stringify(mobileIncluded));
const mobileHead = await mobile.evaluate(() => {
  const title = document.querySelector(".pane-head h2")?.getBoundingClientRect();
  const copy = [...document.querySelectorAll("button")].find((b) => /Copy for Day One/.test(b.textContent || "") && b.getBoundingClientRect().height > 0)?.getBoundingClientRect();
  return {
    titleHeight: title ? Math.round(title.height) : null,
    copyHeight: copy ? Math.round(copy.height) : null,
    copyText: [...document.querySelectorAll("button")].find((b) => /Copy/.test(b.textContent || "") && b.getBoundingClientRect().height > 0)?.textContent || "",
  };
});
check("mobile day header stays one line after confirm", (mobileHead.titleHeight ?? 99) < 32 && (mobileHead.copyHeight ?? 99) <= 44, JSON.stringify(mobileHead));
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
const mobileUnnamed = await mobileTimeline.$eval(".card.unnamed", (el) => Math.round(el.getBoundingClientRect().height));
check("mobile unnamed visit stays compact enough to scan", mobileUnnamed < 160, String(mobileUnnamed));
await mobileTimeline.evaluate(() => {
  for (const card of document.querySelectorAll("[data-record]")) {
    const title = card.querySelector("h3, .title-rename")?.textContent || "";
    if (title === "Home" || title.startsWith("Unnamed visit")) {
      [...card.querySelectorAll("button")].find((b) => b.textContent === "Include")?.click();
    }
  }
});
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
