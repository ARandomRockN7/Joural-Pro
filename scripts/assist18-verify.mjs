import puppeteer from "puppeteer-core";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = process.env.APP_URL || "http://127.0.0.1:3000";
const OUT = process.env.SHOT_DIR || "/cursor/stores/self/media";
const PREFIX = process.env.SHOT_PREFIX || "assist18";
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

async function hideCounts(page) {
  return page.evaluate(() => {
    const cards = [...document.querySelectorAll("[data-record]")];
    return {
      hides: [...document.querySelectorAll("button")].filter((b) => (b.textContent || "").trim() === "Hide" && b.getBoundingClientRect().height > 0).length,
      includedWithHide: cards.filter((el) => /Included/.test(el.textContent || "") && [...el.querySelectorAll("button")].some((b) => b.textContent === "Hide")).map((el) => el.querySelector("h3, .title-rename")?.textContent || ""),
      leftOutWithHide: cards.filter((el) => [...el.querySelectorAll("button")].some((b) => b.textContent === "Include") && [...el.querySelectorAll("button")].some((b) => b.textContent === "Hide")).map((el) => el.querySelector("h3, .title-rename")?.textContent || ""),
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
const mobileIncluded = await hideCounts(mobile);
check(
  "mobile included stops no longer repeat Hide",
  mobileIncluded.includedWithHide.length === 0 && mobileIncluded.leftOutWithHide.includes("Walking trip") && mobileIncluded.leftOutWithHide.includes("Driving trip") && mobileIncluded.hides === 2 && !mobileIncluded.overflowX,
  JSON.stringify(mobileIncluded),
);
await shot(mobile, "mobile-timeline-included");
await clickText(mobile, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
await mobile.keyboard.type("Corner cafe", { delay: 4 });
await mobile.keyboard.press("Tab");
await new Promise((r) => setTimeout(r, 280));
await mobile.evaluate(() => navigator.clipboard.writeText(""));
await clickText(mobile, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const mobileClip = await mobile.evaluate(async () => navigator.clipboard.readText());
check(
  "named copy still omits walking and driving trips",
  mobileClip.includes("Corner cafe") && !mobileClip.includes("Walking trip") && !mobileClip.includes("Driving trip"),
  mobileClip,
);
await shot(mobile, "mobile-timeline-named");
await mobile.evaluate(() => {
  for (const card of document.querySelectorAll("[data-record]")) {
    const title = card.querySelector("h3, .title-rename")?.textContent || "";
    if (title === "Walking trip") [...card.querySelectorAll("button")].find((b) => b.textContent === "Include")?.click();
  }
});
await new Promise((r) => setTimeout(r, 250));
const afterTrip = await hideCounts(mobile);
check("including a trip by hand removes Hide from that trip", !afterTrip.leftOutWithHide.includes("Walking trip") && afterTrip.leftOutWithHide.includes("Driving trip"), JSON.stringify(afterTrip));
await new Promise((r) => setTimeout(r, 2100));
await clickText(mobile, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const tripClip = await mobile.evaluate(async () => navigator.clipboard.readText());
check("a trip can still be included by hand", tripClip.includes("Walking trip") && !tripClip.includes("Driving trip"), tripClip);
await shot(mobile, "mobile-trip-included");

const ordinary = await fresh(390, 844);
await clickText(ordinary, "Samples");
await clickText(ordinary, "Load ordinary day");
await ordinary.waitForSelector("[data-record='visit-1']");
await new Promise((r) => setTimeout(r, 500));
await clickText(ordinary, "Include day");
await new Promise((r) => setTimeout(r, 280));
const ordinaryIncluded = await hideCounts(ordinary);
check("ordinary included day no longer repeats Hide", ordinaryIncluded.hides === 0 && ordinaryIncluded.includedWithHide.length === 0 && !ordinaryIncluded.overflowX, JSON.stringify(ordinaryIncluded));
await shot(ordinary, "mobile-ordinary-included");
await ordinary.evaluate(() => {
  [...document.querySelectorAll("[data-record='visit-1'] button")].find((b) => b.textContent === "Included")?.click();
});
await new Promise((r) => setTimeout(r, 250));
const leftOut = await hideCounts(ordinary);
check("leaving a stop out brings Hide back on that card", leftOut.hides === 1 && leftOut.leftOutWithHide.includes("Paper Studio"), JSON.stringify(leftOut));
await ordinary.evaluate(() => {
  [...document.querySelectorAll("[data-record='visit-1'] button")].find((b) => b.textContent === "Hide")?.click();
});
await new Promise((r) => setTimeout(r, 280));
const hidden = await ordinary.evaluate(() => ({
  text: document.querySelector(".hidden-list")?.textContent || "",
  visitGone: !document.querySelector("[data-record='visit-1']"),
}));
check("Hide still removes the stop and keeps Show reachable", /Paper Studio/.test(hidden.text) && /Show/.test(hidden.text) && hidden.visitGone, JSON.stringify(hidden));
await shot(ordinary, "mobile-ordinary-hidden");

const desktop = await fresh(1280, 900);
await clickText(desktop, "Samples");
await clickText(desktop, "Load Timeline sample");
await desktop.waitForSelector(".card.unnamed");
await new Promise((r) => setTimeout(r, 600));
await clickText(desktop, "Include day");
await new Promise((r) => setTimeout(r, 280));
const desktopIncluded = await hideCounts(desktop);
check(
  "desktop included stops no longer repeat Hide",
  desktopIncluded.includedWithHide.length === 0 && desktopIncluded.hides === 2 && desktopIncluded.leftOutWithHide.includes("Walking trip"),
  JSON.stringify(desktopIncluded),
);
await clickText(desktop, "Download Markdown");
await new Promise((r) => setTimeout(r, 280));
await desktop.keyboard.type("Neighborhood studio", { delay: 4 });
await desktop.keyboard.press("Tab");
await new Promise((r) => setTimeout(r, 280));
await clickText(desktop, "Download Markdown");
await new Promise((r) => setTimeout(r, 280));
const downloaded = await desktop.evaluate(() => document.querySelector(".notice")?.textContent || "");
check("download after naming still works", /Downloaded selected notes/.test(downloaded), downloaded);
await shot(desktop, "desktop-timeline-named");

writeFileSync(`${OUT}/${PREFIX}-results.json`, JSON.stringify(results, null, 2));
await browser.close();
if (results.some((item) => !item.pass)) process.exit(1);
