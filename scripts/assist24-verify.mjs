import puppeteer from "puppeteer-core";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = process.env.APP_URL || "http://127.0.0.1:3000";
const OUT = process.env.SHOT_DIR || "/cursor/stores/self/media";
const PREFIX = process.env.SHOT_PREFIX || "assist24";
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
  return page.evaluate(() => ({
    notice: document.querySelector(".notice")?.textContent || "",
    quiet: [...document.querySelectorAll(".handoff-bar .quiet-meta, .write-pane .quiet-meta")].map((el) => el.textContent || "").find((text) => /Include/.test(text)) || "",
    pane: document.querySelector("[data-pane=timeline]")?.hidden ? "write" : "timeline",
    include: document.querySelector("[data-include-day]")?.textContent?.trim() || "",
    focused: document.activeElement === document.querySelector("[data-include-day]"),
    overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  }));
}

const desktop = await fresh(1280, 900);
await clickText(desktop, "Samples");
await clickText(desktop, "Load ordinary day");
await desktop.waitForSelector("[data-record='visit-1']");
await new Promise((r) => setTimeout(r, 500));
const desktopBefore = await emptyState(desktop);
check("desktop empty handoff still starts with Copy for Day One", desktopBefore.quiet === "Include day, then Copy for Day One.", JSON.stringify(desktopBefore));
await shot(desktop, "desktop-ordinary");
await clickText(desktop, "Download Markdown");
await new Promise((r) => setTimeout(r, 280));
const desktopDownload = await emptyState(desktop);
check(
  "desktop empty Download points the notice and Handoff pane at Download Markdown",
  desktopDownload.notice === "Include day, then Download Markdown." && desktopDownload.quiet === "Include day, then Download Markdown." && desktopDownload.focused && !desktopDownload.overflowX,
  JSON.stringify(desktopDownload),
);
await shot(desktop, "desktop-empty-download");
await clickText(desktop, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const desktopCopy = await emptyState(desktop);
check(
  "desktop empty Copy after Download points the Handoff pane back at Copy for Day One",
  desktopCopy.notice === "Include day, then Copy for Day One." && desktopCopy.quiet === "Include day, then Copy for Day One.",
  JSON.stringify(desktopCopy),
);
await shot(desktop, "desktop-empty-copy-after-download");

const mobile = await fresh(390, 844);
await clickText(mobile, "Samples");
await clickText(mobile, "Load ordinary day");
await mobile.waitForSelector("[data-record='visit-1']");
await new Promise((r) => setTimeout(r, 400));
await clickText(mobile, "Download Markdown");
await new Promise((r) => setTimeout(r, 280));
const mobileDownload = await emptyState(mobile);
check(
  "phone empty Download still names Download Markdown and focuses Include day",
  mobileDownload.notice === "Include day, then Download Markdown." && mobileDownload.focused && mobileDownload.pane === "timeline",
  JSON.stringify(mobileDownload),
);
await shot(mobile, "mobile-empty-download");
await clickText(mobile, "Write");
await new Promise((r) => setTimeout(r, 200));
const mobileWrite = await emptyState(mobile);
check(
  "phone Write after empty Download keeps Download Markdown in the Handoff pane",
  mobileWrite.notice === "Include day, then Download Markdown." && mobileWrite.quiet === "Include day, then Download Markdown." && mobileWrite.pane === "write",
  JSON.stringify(mobileWrite),
);
await shot(mobile, "mobile-write-after-download");

const write = await fresh(390, 844);
await clickText(write, "Samples");
await clickText(write, "Load ordinary day");
await write.waitForSelector("[data-record='visit-1']");
await new Promise((r) => setTimeout(r, 400));
await clickText(write, "Write");
await new Promise((r) => setTimeout(r, 200));
await clickText(write, "Download Markdown");
await new Promise((r) => setTimeout(r, 280));
await clickText(write, "Write");
await new Promise((r) => setTimeout(r, 200));
const writeReturn = await emptyState(write);
check(
  "phone Write Download before Include day keeps Download Markdown and Include day on the handoff",
  writeReturn.notice === "Include day, then Download Markdown." && writeReturn.quiet === "Include day, then Download Markdown." && writeReturn.pane === "write",
  JSON.stringify(writeReturn),
);
await shot(write, "mobile-write-return");

await clickText(write, "Timeline");
await new Promise((r) => setTimeout(r, 200));
await clickText(write, "Include day");
await new Promise((r) => setTimeout(r, 280));
await clickText(write, "Download Markdown");
await new Promise((r) => setTimeout(r, 280));
const includedDownload = await write.evaluate(() => document.querySelector(".notice")?.textContent || "");
check("download after Include day still works on the ordinary day", /Downloaded selected notes/.test(includedDownload), includedDownload);
await shot(write, "mobile-ordinary-downloaded");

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

writeFileSync(`${OUT}/${PREFIX}-results.json`, JSON.stringify(results, null, 2));
await browser.close();
if (results.some((item) => !item.pass)) process.exit(1);
