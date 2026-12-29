import puppeteer from "puppeteer-core";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = process.env.APP_URL || "http://127.0.0.1:3000";
const OUT = process.env.SHOT_DIR || "/cursor/stores/self/media";
const PREFIX = process.env.SHOT_PREFIX || "assist21";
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

async function emptyState(page) {
  return page.evaluate(() => {
    const include = document.querySelector("[data-include-day]");
    const box = include?.getBoundingClientRect();
    return {
      notice: document.querySelector(".notice")?.textContent || "",
      include: include?.textContent?.trim() || "",
      focused: document.activeElement === include,
      includeInView: Boolean(box && box.top >= 0 && box.bottom <= window.innerHeight),
      pane: document.querySelector("[data-pane=timeline]")?.hidden ? "write" : "timeline",
      quiet: [...document.querySelectorAll(".quiet-meta")].map((el) => el.textContent || "").find((text) => /Include/.test(text)) || "",
      overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    };
  });
}

const mobile = await fresh(390, 844);
await clickText(mobile, "Samples");
await clickText(mobile, "Load ordinary day");
await mobile.waitForSelector("[data-record='visit-1']");
await new Promise((r) => setTimeout(r, 500));
await shot(mobile, "mobile-ordinary");
const before = await emptyState(mobile);
check("ordinary day offers Include day before the handoff", before.include === "Include day" && /Include day, then Copy for Day One/.test(before.quiet), JSON.stringify(before));
await mobile.evaluate(() => navigator.clipboard.writeText(""));
await clickText(mobile, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const mobileCopy = await emptyState(mobile);
const mobileClip = await mobile.evaluate(async () => navigator.clipboard.readText());
check(
  "phone copy before Include day points to Include day and Copy for Day One",
  mobileCopy.notice === "Include day, then Copy for Day One." && mobileCopy.focused && mobileCopy.includeInView && mobileCopy.pane === "timeline" && !mobileClip && !mobileCopy.overflowX,
  JSON.stringify({ mobileCopy, mobileClip }),
);
await shot(mobile, "mobile-empty-copy");
await clickText(mobile, "Download Markdown");
await new Promise((r) => setTimeout(r, 280));
const mobileDownload = await emptyState(mobile);
check(
  "phone download before Include day points to Include day and Download Markdown",
  mobileDownload.notice === "Include day, then Download Markdown." && mobileDownload.focused && mobileDownload.includeInView,
  JSON.stringify(mobileDownload),
);
await shot(mobile, "mobile-empty-download");
await clickText(mobile, "Include day");
await new Promise((r) => setTimeout(r, 280));
await mobile.evaluate(() => navigator.clipboard.writeText(""));
await clickText(mobile, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const includedClip = await mobile.evaluate(async () => navigator.clipboard.readText());
check("copy after Include day keeps the ordinary stops", includedClip.includes("Paper Studio") && includedClip.includes("Review cover sketches"), includedClip);
await shot(mobile, "mobile-ordinary-copied");

const write = await fresh(390, 844);
await clickText(write, "Samples");
await clickText(write, "Load ordinary day");
await write.waitForSelector("[data-record='visit-1']");
await new Promise((r) => setTimeout(r, 400));
await clickText(write, "Write");
await new Promise((r) => setTimeout(r, 200));
await clickText(write, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const writeCopy = await emptyState(write);
const writeInclude = await write.evaluate(() => {
  const button = [...document.querySelectorAll("[data-include-handoff]")].find((item) => item.getBoundingClientRect().height > 0);
  return {
    text: button?.textContent?.trim() || "",
    focused: document.activeElement === button,
    height: button ? Math.round(button.getBoundingClientRect().height) : 0,
  };
});
check(
  "phone Write copy before Include day keeps Include day on the handoff",
  writeCopy.notice === "Include day, then Copy for Day One." && writeCopy.pane === "write" && writeCopy.quiet === "Include day, then Copy for Day One." && writeInclude.text === "Include day" && writeInclude.focused && writeInclude.height >= 44,
  JSON.stringify({ ...writeCopy, writeInclude }),
);
await shot(write, "mobile-write-empty-copy");

const timeline = await fresh(390, 844);
await clickText(timeline, "Samples");
await clickText(timeline, "Load Timeline sample");
await timeline.waitForSelector(".card.unnamed");
await new Promise((r) => setTimeout(r, 600));
await clickText(timeline, "Include day");
await new Promise((r) => setTimeout(r, 280));
await clickText(timeline, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
await timeline.keyboard.type("Corner cafe", { delay: 4 });
await timeline.keyboard.press("Tab");
await new Promise((r) => setTimeout(r, 280));
await timeline.evaluate(() => navigator.clipboard.writeText(""));
await clickText(timeline, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const namedClip = await timeline.evaluate(async () => navigator.clipboard.readText());
check(
  "named copy still omits walking and driving trips",
  namedClip.includes("Corner cafe") && !namedClip.includes("Walking trip") && !namedClip.includes("Driving trip"),
  namedClip,
);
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
await clickText(desktop, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const desktopCopy = await emptyState(desktop);
check(
  "desktop copy before Include day points to Include day and Copy for Day One",
  desktopCopy.notice === "Include day, then Copy for Day One." && desktopCopy.focused && /Include day, then Copy for Day One/.test(desktopCopy.quiet),
  JSON.stringify(desktopCopy),
);
await shot(desktop, "desktop-empty-copy");
await clickText(desktop, "Download Markdown");
await new Promise((r) => setTimeout(r, 280));
const desktopDownload = await emptyState(desktop);
check("desktop download before Include day points to Download Markdown", desktopDownload.notice === "Include day, then Download Markdown." && desktopDownload.focused, JSON.stringify(desktopDownload));
await shot(desktop, "desktop-empty-download");

writeFileSync(`${OUT}/${PREFIX}-results.json`, JSON.stringify(results, null, 2));
await browser.close();
if (results.some((item) => !item.pass)) process.exit(1);
