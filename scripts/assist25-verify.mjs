import puppeteer from "puppeteer-core";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = process.env.APP_URL || "http://127.0.0.1:3000";
const OUT = process.env.SHOT_DIR || "/cursor/stores/self/media";
const PREFIX = process.env.SHOT_PREFIX || "assist25";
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

async function cardState(page, id) {
  return page.evaluate((recordId) => {
    const card = document.querySelector(`[data-record="${recordId}"]`);
    const hide = card?.querySelector("button.quiet");
    const hideStyle = hide ? getComputedStyle(hide) : null;
    return {
      present: Boolean(card),
      buttons: [...(card?.querySelectorAll("button") || [])].map((b) => (b.textContent || "").trim()),
      hideQuiet: Boolean(hide && hide.textContent === "Hide" && /rgba\(\s*0,\s*0,\s*0,\s*0\s*\)/.test(hideStyle?.borderTopColor || "")),
      hidden: document.querySelector(".hidden-list")?.textContent || "",
      remaining: [...document.querySelectorAll("button")].some((b) => b.textContent === "Include remaining" && b.getBoundingClientRect().height > 0),
      overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    };
  }, id);
}

const mobile = await fresh(390, 844);
await clickText(mobile, "Samples");
await clickText(mobile, "Load ordinary day");
await mobile.waitForSelector("[data-record='visit-1']");
await new Promise((r) => setTimeout(r, 500));
await clickText(mobile, "Include day");
await new Promise((r) => setTimeout(r, 280));
const included = await cardState(mobile, "visit-1");
check(
  "phone included stop offers quiet Hide beside Included",
  included.present && included.buttons.includes("Included") && included.buttons.includes("Hide") && included.hideQuiet && !included.overflowX,
  JSON.stringify(included),
);
await shot(mobile, "mobile-ordinary-included");
await mobile.evaluate(() => {
  [...document.querySelectorAll("[data-record='visit-1'] button")].find((b) => b.textContent === "Hide")?.click();
});
await new Promise((r) => setTimeout(r, 280));
const hidden = await cardState(mobile, "visit-1");
check(
  "one Hide tap removes the included stop and keeps Show reachable",
  !hidden.present && /Paper Studio/.test(hidden.hidden) && /Show/.test(hidden.hidden),
  JSON.stringify(hidden),
);
await shot(mobile, "mobile-ordinary-hidden");
await mobile.evaluate(() => navigator.clipboard.writeText(""));
await clickText(mobile, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const hiddenClip = await mobile.evaluate(async () => navigator.clipboard.readText());
check("copy after one-tap Hide leaves Paper Studio out", !hiddenClip.includes("Paper Studio") && hiddenClip.includes("Review cover sketches"), hiddenClip);
await shot(mobile, "mobile-ordinary-copied");

const leftOut = await fresh(390, 844);
await clickText(leftOut, "Samples");
await clickText(leftOut, "Load ordinary day");
await leftOut.waitForSelector("[data-record='visit-1']");
await new Promise((r) => setTimeout(r, 400));
await clickText(leftOut, "Include day");
await new Promise((r) => setTimeout(r, 280));
await leftOut.evaluate(() => {
  [...document.querySelectorAll("[data-record='visit-1'] button")].find((b) => b.textContent === "Included")?.click();
});
await new Promise((r) => setTimeout(r, 250));
const leftOutCard = await cardState(leftOut, "visit-1");
check("leaving a stop out still offers Include and Hide", leftOutCard.buttons.includes("Include") && leftOutCard.buttons.includes("Hide"), JSON.stringify(leftOutCard));
await leftOut.evaluate(() => {
  [...document.querySelectorAll("[data-record='visit-1'] button")].find((b) => b.textContent === "Hide")?.click();
});
await new Promise((r) => setTimeout(r, 280));
const leftOutHidden = await cardState(leftOut, "visit-1");
check("Hide still removes a stop that was already left out", !leftOutHidden.present && /Paper Studio/.test(leftOutHidden.hidden), JSON.stringify(leftOutHidden));

const desktop = await fresh(1280, 900);
await clickText(desktop, "Samples");
await clickText(desktop, "Load Timeline sample");
await desktop.waitForSelector(".card.unnamed");
await new Promise((r) => setTimeout(r, 600));
await clickText(desktop, "Include day");
await new Promise((r) => setTimeout(r, 280));
const desktopHome = await desktop.evaluate(() => {
  const card = [...document.querySelectorAll("[data-record]")].find((el) => /Home/.test(el.querySelector("h3, .title-rename")?.textContent || ""));
  return [...(card?.querySelectorAll("button") || [])].map((b) => (b.textContent || "").trim());
});
check("desktop included Home offers Hide", desktopHome.includes("Included") && desktopHome.includes("Hide"), JSON.stringify(desktopHome));
await shot(desktop, "desktop-timeline-included");
await desktop.evaluate(() => {
  const card = [...document.querySelectorAll("[data-record]")].find((el) => (el.querySelector("h3, .title-rename")?.textContent || "") === "Home");
  [...(card?.querySelectorAll("button") || [])].find((b) => b.textContent === "Hide")?.click();
});
await new Promise((r) => setTimeout(r, 280));
await clickText(desktop, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
await desktop.keyboard.type("Neighborhood studio", { delay: 4 });
await desktop.keyboard.press("Tab");
await new Promise((r) => setTimeout(r, 280));
await desktop.evaluate(() => navigator.clipboard.writeText(""));
await clickText(desktop, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const namedClip = await desktop.evaluate(async () => navigator.clipboard.readText());
check(
  "named copy still omits walking and driving trips after hiding Home",
  namedClip.includes("Neighborhood studio") && !namedClip.includes("Home") && !namedClip.includes("Walking trip") && !namedClip.includes("Driving trip"),
  namedClip,
);
await shot(desktop, "desktop-timeline-named");
await desktop.evaluate(() => {
  for (const card of document.querySelectorAll("[data-record]")) {
    const title = card.querySelector("h3, .title-rename")?.textContent || "";
    if (title === "Walking trip") [...card.querySelectorAll("button")].find((b) => b.textContent === "Include")?.click();
  }
});
await new Promise((r) => setTimeout(r, 250));
await new Promise((r) => setTimeout(r, 2100));
await clickText(desktop, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const tripClip = await desktop.evaluate(async () => navigator.clipboard.readText());
check("a trip can still be included by hand", tripClip.includes("Walking trip") && !tripClip.includes("Driving trip"), tripClip);
await shot(desktop, "desktop-trip-included");
await clickText(desktop, "Download Markdown");
await new Promise((r) => setTimeout(r, 280));
const downloaded = await desktop.evaluate(() => document.querySelector(".notice")?.textContent || "");
check("download after naming still works", /Downloaded selected notes/.test(downloaded), downloaded);

writeFileSync(`${OUT}/${PREFIX}-results.json`, JSON.stringify(results, null, 2));
await browser.close();
if (results.some((item) => !item.pass)) process.exit(1);
