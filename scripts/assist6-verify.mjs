import puppeteer from "puppeteer-core";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = process.env.APP_URL || "http://127.0.0.1:3000";
const OUT = process.env.SHOT_DIR || "/cursor/stores/self/media";
const PREFIX = process.env.SHOT_PREFIX || "assist6";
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
await clickText(desktop, "Include day");
await new Promise((r) => setTimeout(r, 300));
await shot(desktop, "desktop-ordinary-included");
const desktopNearby = await desktop.$eval("[data-association]", (el) => el.textContent || "");
check("include day groups nearby without a leftover confirm", /Grouped/.test(desktopNearby) && !/Confirm/.test(desktopNearby) && !/Reject/.test(desktopNearby), desktopNearby);
const desktopIncluded = await desktop.$$eval("[data-record]", (els) =>
  els.filter((el) => /Included/.test(el.textContent || "")).map((el) => el.getAttribute("data-record")),
);
check("include day still selects ordinary records", ["visit-1", "cal-1", "photo-1", "voice-1", "task-1", "task-2"].every((id) => desktopIncluded.includes(id)), JSON.stringify(desktopIncluded));

await desktop.evaluate(() => {
  const card = document.querySelector("[data-record='visit-1']");
  [...(card?.querySelectorAll("button") || [])].find((b) => b.textContent === "Included")?.click();
});
await new Promise((r) => setTimeout(r, 200));
await desktop.evaluate(() => {
  [...document.querySelectorAll("[data-record='visit-1'] button")].find((b) => b.textContent === "Hide")?.click();
});
await new Promise((r) => setTimeout(r, 300));
await shot(desktop, "desktop-hidden");
const desktopHidden = await desktop.evaluate(() => {
  const list = document.querySelector(".hidden-list");
  const box = list?.getBoundingClientRect();
  return {
    text: list?.textContent || "",
    top: box ? Math.round(box.top) : null,
    nearby: document.querySelector("[data-association]")?.textContent || "",
    chips: [...document.querySelectorAll(".assoc-chip")].map((el) => el.textContent),
  };
});
check("hidden visit leaves nearby and stays restorable", /Paper Studio/.test(desktopHidden.text) && /Show/.test(desktopHidden.text) && !desktopHidden.chips.includes("Paper Studio"), JSON.stringify(desktopHidden));
const desktopCopied = await copiedHandoff(desktop);
check("copy after hide omits the hidden visit", !/Paper Studio/.test(desktopCopied) && /Review cover sketches/.test(desktopCopied), desktopCopied);

const timeline = await fresh(1280, 900);
await clickText(timeline, "Samples");
await clickText(timeline, "Load Timeline sample");
await timeline.waitForSelector(".card.unnamed");
await new Promise((r) => setTimeout(r, 600));
await clickText(timeline, "Include day");
await new Promise((r) => setTimeout(r, 250));
await timeline.evaluate(() => {
  const input = document.querySelector(".card.unnamed input");
  input?.focus();
});
await timeline.keyboard.type("Neighborhood studio", { delay: 4 });
await timeline.keyboard.press("Tab");
await new Promise((r) => setTimeout(r, 250));
await shot(timeline, "desktop-timeline-named");
const timelineCopied = await copiedHandoff(timeline);
check(
  "named timeline visit replaces Unnamed visit after include day",
  timelineCopied.includes("Neighborhood studio") && timelineCopied.includes("Home") && !timelineCopied.includes("Unnamed visit"),
  timelineCopied,
);

const mobile = await fresh(390, 844);
await clickText(mobile, "Samples");
await clickText(mobile, "Load ordinary day");
await mobile.waitForSelector("[data-record='visit-1']");
await new Promise((r) => setTimeout(r, 500));
await clickText(mobile, "Include day");
await new Promise((r) => setTimeout(r, 300));
await shot(mobile, "mobile-ordinary-included");
const mobileNearby = await mobile.$eval("[data-association]", (el) => el.textContent || "");
check("mobile include day groups nearby", /Grouped/.test(mobileNearby) && !/Confirm/.test(mobileNearby) && !/Reject/.test(mobileNearby), mobileNearby);
await mobile.evaluate(() => {
  const card = document.querySelector("[data-record='visit-1']");
  [...(card?.querySelectorAll("button") || [])].find((b) => b.textContent === "Included")?.click();
});
await new Promise((r) => setTimeout(r, 200));
await mobile.evaluate(() => {
  [...document.querySelectorAll("[data-record='visit-1'] button")].find((b) => b.textContent === "Hide")?.click();
});
await new Promise((r) => setTimeout(r, 300));
await shot(mobile, "mobile-hidden");
const mobileHidden = await mobile.evaluate(() => {
  const list = document.querySelector(".hidden-list");
  const box = list?.getBoundingClientRect();
  return {
    text: list?.textContent || "",
    top: box ? Math.round(box.top) : null,
    inView: Boolean(box && box.top < window.innerHeight - 80 && box.height > 0),
    chips: [...document.querySelectorAll(".assoc-chip")].map((el) => el.textContent),
    firstCardTop: Math.round(document.querySelector("[data-record]")?.getBoundingClientRect().top || 0),
  };
});
check("mobile hide keeps the remaining stops in place and Show reachable", mobileHidden.firstCardTop < 420 && /Show/.test(mobileHidden.text) && /Paper Studio/.test(mobileHidden.text), JSON.stringify(mobileHidden));
check("mobile nearby drops the hidden visit", !mobileHidden.chips.includes("Paper Studio"), JSON.stringify(mobileHidden.chips));
await clickText(mobile, "Show");
await new Promise((r) => setTimeout(r, 300));
await shot(mobile, "mobile-shown");
const restored = await mobile.$("[data-record='visit-1']");
check("show restores the hidden visit", Boolean(restored), restored ? "visit-1 restored" : "visit-1 missing");

const mobileTimeline = await fresh(390, 844);
await clickText(mobileTimeline, "Samples");
await clickText(mobileTimeline, "Load Timeline sample");
await mobileTimeline.waitForSelector(".card.unnamed");
await new Promise((r) => setTimeout(r, 600));
await clickText(mobileTimeline, "Include day");
await new Promise((r) => setTimeout(r, 250));
await shot(mobileTimeline, "mobile-timeline-included");
await clickText(mobileTimeline, "Write");
await mobileTimeline.focus("[data-testid=editor]");
await mobileTimeline.keyboard.type("Phone Timeline scratch note.", { delay: 3 });
const mobileCopied = await copiedHandoff(mobileTimeline);
check(
  "copied mobile timeline handoff keeps scratch, Home, and unnamed visit",
  mobileCopied.includes("Phone Timeline scratch note.") && mobileCopied.includes("Home") && mobileCopied.includes("Unnamed visit"),
  mobileCopied,
);
await shot(mobileTimeline, "mobile-timeline-handoff");

writeFileSync(`${OUT}/${PREFIX}-results.json`, JSON.stringify(results, null, 2));
await browser.close();
if (results.some((item) => !item.pass)) process.exit(1);
