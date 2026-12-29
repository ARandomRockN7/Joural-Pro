import puppeteer from "puppeteer-core";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = process.env.APP_URL || "http://127.0.0.1:3000";
const OUT = process.env.SHOT_DIR || "/cursor/stores/self/media";
const PREFIX = process.env.SHOT_PREFIX || "assist12";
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
    [...document.querySelectorAll("button")].find((b) => b.textContent?.includes(label) && b.getBoundingClientRect().height > 0)?.click();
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

const desktop = await fresh(1280, 900);
await clickText(desktop, "Samples");
await clickText(desktop, "Load Timeline sample");
await desktop.waitForSelector(".card.unnamed");
await new Promise((r) => setTimeout(r, 700));
await clickText(desktop, "Include day");
await new Promise((r) => setTimeout(r, 300));
await shot(desktop, "desktop-timeline-included");
const desktopIncluded = await desktop.$$eval("[data-record]", (els) =>
  els.filter((el) => /Included/.test(el.textContent || "")).map((el) => el.querySelector("h3, .title-rename")?.textContent || ""),
);
check(
  "include day still leaves walking and driving trips out",
  desktopIncluded.includes("Home") && !desktopIncluded.some((title) => /Walking trip|Driving trip/.test(title)),
  JSON.stringify(desktopIncluded),
);
await desktop.evaluate(() => navigator.clipboard.writeText(""));
await clickText(desktop, "Copy");
await new Promise((r) => setTimeout(r, 280));
const desktopAsk = await notice(desktop);
check("first desktop copy still asks to name the unnamed visit", /Name the unnamed visit, then Copy for Day One/.test(desktopAsk), desktopAsk);
await desktop.keyboard.type("Neighborhood studio", { delay: 4 });
await desktop.keyboard.press("Tab");
await new Promise((r) => setTimeout(r, 280));
await shot(desktop, "desktop-timeline-named");
const desktopNamedNotice = await notice(desktop);
const desktopNamedTitle = await desktop.evaluate(() => document.querySelector("[data-record*='timeline-visit-3'] .title-rename, [data-record*='timeline-visit-3'] h3")?.textContent || "");
check(
  "naming clears the stale copy prompt",
  desktopNamedTitle === "Neighborhood studio" && /Visit named/.test(desktopNamedNotice) && /Copy for Day One/.test(desktopNamedNotice) && !/Name the unnamed visit/.test(desktopNamedNotice),
  JSON.stringify({ desktopNamedNotice, desktopNamedTitle }),
);
await clickText(desktop, "Copy");
await new Promise((r) => setTimeout(r, 280));
const desktopNamedCopy = await clipboard(desktop);
check(
  "copy after naming uses the place name and leaves trips out",
  desktopNamedCopy.includes("Neighborhood studio") && !desktopNamedCopy.includes("Unnamed visit") && !desktopNamedCopy.includes("Walking trip"),
  desktopNamedCopy,
);
await shot(desktop, "desktop-copied-named");

const download = await fresh(1280, 900);
await clickText(download, "Samples");
await clickText(download, "Load Timeline sample");
await download.waitForSelector(".card.unnamed");
await new Promise((r) => setTimeout(r, 600));
await clickText(download, "Include day");
await new Promise((r) => setTimeout(r, 250));
await clickText(download, "Download Markdown");
await new Promise((r) => setTimeout(r, 280));
await download.keyboard.type("Neighborhood studio", { delay: 4 });
await download.keyboard.press("Tab");
await new Promise((r) => setTimeout(r, 280));
const downloadNamedNotice = await notice(download);
check(
  "naming after a download prompt also points to the handoff",
  /Visit named/.test(downloadNamedNotice) && !/Name the unnamed visit/.test(downloadNamedNotice),
  downloadNamedNotice,
);
await shot(download, "desktop-download-named");

const mobile = await fresh(390, 844);
await clickText(mobile, "Samples");
await clickText(mobile, "Load Timeline sample");
await mobile.waitForSelector(".card.unnamed");
await new Promise((r) => setTimeout(r, 600));
await clickText(mobile, "Include day");
await new Promise((r) => setTimeout(r, 300));
await shot(mobile, "mobile-timeline-included");
await clickText(mobile, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const mobileAsk = await notice(mobile);
check("first mobile copy still asks to name the unnamed visit", /Name the unnamed visit, then Copy for Day One/.test(mobileAsk), mobileAsk);
await mobile.keyboard.type("Corner cafe", { delay: 4 });
await mobile.keyboard.press("Tab");
await new Promise((r) => setTimeout(r, 280));
await shot(mobile, "mobile-timeline-named");
const mobileNamedNotice = await notice(mobile);
const mobileNamed = await mobile.evaluate(() => ({
  title: document.querySelector("[data-record*='timeline-visit-3'] .title-rename, [data-record*='timeline-visit-3'] h3")?.textContent || "",
  prompt: [...document.querySelectorAll("button")].some((b) => /Name unnamed visit/.test(b.textContent || "") && b.getBoundingClientRect().height > 0),
  chips: [...document.querySelectorAll(".place-chip")].map((el) => el.textContent),
}));
check(
  "mobile naming clears the stale copy prompt",
  mobileNamed.title === "Corner cafe" && !mobileNamed.prompt && /Visit named/.test(mobileNamedNotice) && !/Name the unnamed visit/.test(mobileNamedNotice),
  JSON.stringify({ mobileNamedNotice, mobileNamed }),
);
await clickText(mobile, "Write");
await new Promise((r) => setTimeout(r, 200));
await mobile.focus("[data-testid=editor]");
await mobile.keyboard.type("Phone Timeline scratch note.", { delay: 3 });
await clickText(mobile, "Copy");
await new Promise((r) => setTimeout(r, 280));
const mobileNamedCopy = await clipboard(mobile);
check(
  "copied mobile named handoff keeps scratch, Home, and the place",
  mobileNamedCopy.includes("Phone Timeline scratch note.") && mobileNamedCopy.includes("Corner cafe") && mobileNamedCopy.includes("Home") && !mobileNamedCopy.includes("Unnamed visit") && !mobileNamedCopy.includes("Walking trip"),
  mobileNamedCopy,
);
await shot(mobile, "mobile-write-named");

await clickText(mobile, "Timeline");
await new Promise((r) => setTimeout(r, 200));
await mobile.evaluate(() => {
  for (const card of document.querySelectorAll("[data-record]")) {
    const title = card.querySelector("h3, .title-rename")?.textContent || "";
    if (title === "Walking trip") [...card.querySelectorAll("button")].find((b) => b.textContent === "Include")?.click();
  }
});
await new Promise((r) => setTimeout(r, 250));
await clickText(mobile, "Write");
await new Promise((r) => setTimeout(r, 200));
await new Promise((r) => setTimeout(r, 2100));
await clickText(mobile, "Copy");
await new Promise((r) => setTimeout(r, 280));
const mobileTripCopy = await clipboard(mobile);
check("a trip can still be included by hand", mobileTripCopy.includes("Walking trip") && mobileTripCopy.includes("Corner cafe") && !mobileTripCopy.includes("Driving trip"), mobileTripCopy);
await shot(mobile, "mobile-trip-included");

writeFileSync(`${OUT}/${PREFIX}-results.json`, JSON.stringify(results, null, 2));
await browser.close();
if (results.some((item) => !item.pass)) process.exit(1);
