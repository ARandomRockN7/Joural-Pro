import puppeteer from "puppeteer-core";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = process.env.APP_URL || "http://127.0.0.1:3000";
const OUT = process.env.SHOT_DIR || "/cursor/stores/self/media";
const PREFIX = process.env.SHOT_PREFIX || "assist19";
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

async function associationState(page) {
  return page.evaluate(() => {
    const card = document.querySelector("[data-association]");
    const buttons = [...(card?.querySelectorAll("button") || [])].filter((b) => b.getBoundingClientRect().height > 0).map((b) => (b.textContent || "").trim());
    return {
      text: card?.textContent || "",
      buttons,
      reject: buttons.some((label) => /Reject/.test(label)),
      confirm: buttons.includes("Confirm"),
      includeGrouped: buttons.includes("Include grouped"),
      overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    };
  });
}

const mobile = await fresh(390, 844);
await clickText(mobile, "Samples");
await clickText(mobile, "Load ordinary day");
await mobile.waitForSelector("[data-record='visit-1']");
await new Promise((r) => setTimeout(r, 500));
const mobileNearby = await associationState(mobile);
check("mobile nearby still offers Confirm and Reject", mobileNearby.confirm && mobileNearby.reject, JSON.stringify(mobileNearby));
await shot(mobile, "mobile-ordinary");
await clickText(mobile, "Include day");
await new Promise((r) => setTimeout(r, 300));
const mobileGrouped = await associationState(mobile);
check(
  "mobile grouped stops no longer ask Reject after Include day",
  /Grouped/.test(mobileGrouped.text) && !mobileGrouped.reject && !mobileGrouped.confirm && !mobileGrouped.includeGrouped && !mobileGrouped.overflowX,
  JSON.stringify(mobileGrouped),
);
await shot(mobile, "mobile-ordinary-included");
await mobile.evaluate(() => {
  [...document.querySelectorAll("[data-record='visit-1'] button")].find((b) => b.textContent === "Included")?.click();
});
await new Promise((r) => setTimeout(r, 250));
const leftOut = await associationState(mobile);
check("leaving a grouped stop out keeps Grouped quiet", /Grouped/.test(leftOut.text) && !leftOut.includeGrouped && !leftOut.reject, JSON.stringify(leftOut));
await clickText(mobile, "Include remaining");
await new Promise((r) => setTimeout(r, 250));
const regrouped = await associationState(mobile);
check("Include remaining puts the grouped stop back and keeps Grouped quiet", /Grouped/.test(regrouped.text) && !regrouped.reject && !regrouped.includeGrouped, JSON.stringify(regrouped));

const rejectPage = await fresh(390, 844);
await clickText(rejectPage, "Samples");
await clickText(rejectPage, "Load ordinary day");
await rejectPage.waitForSelector("[data-record='visit-1']");
await new Promise((r) => setTimeout(r, 400));
await clickText(rejectPage, "Reject");
await new Promise((r) => setTimeout(r, 280));
const afterReject = await rejectPage.evaluate(() => document.querySelectorAll("[data-association]").length);
check("Reject still dismisses Nearby before Include day", afterReject === 0, String(afterReject));
await shot(rejectPage, "mobile-nearby-rejected");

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
const mobileClip = await timeline.evaluate(async () => navigator.clipboard.readText());
check(
  "named copy still omits walking and driving trips",
  mobileClip.includes("Corner cafe") && !mobileClip.includes("Walking trip") && !mobileClip.includes("Driving trip"),
  mobileClip,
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

const download = await fresh(390, 844);
await clickText(download, "Samples");
await clickText(download, "Load Timeline sample");
await download.waitForSelector(".card.unnamed");
await new Promise((r) => setTimeout(r, 600));
await clickText(download, "Include day");
await new Promise((r) => setTimeout(r, 280));
await clickText(download, "Download Markdown");
await new Promise((r) => setTimeout(r, 280));
await download.keyboard.type("Corner cafe", { delay: 4 });
await download.keyboard.press("Tab");
await new Promise((r) => setTimeout(r, 280));
await clickText(download, "Download Markdown");
await new Promise((r) => setTimeout(r, 280));
const downloaded = await download.evaluate(() => document.querySelector(".notice")?.textContent || "");
check("download after naming still works from the phone Timeline", /Downloaded selected notes/.test(downloaded), downloaded);
await shot(download, "mobile-downloaded-named");

const desktop = await fresh(1280, 900);
await clickText(desktop, "Samples");
await clickText(desktop, "Load ordinary day");
await desktop.waitForSelector("[data-record='visit-1']");
await new Promise((r) => setTimeout(r, 500));
await clickText(desktop, "Include day");
await new Promise((r) => setTimeout(r, 280));
const desktopGrouped = await associationState(desktop);
check("desktop grouped stops no longer ask Reject after Include day", /Grouped/.test(desktopGrouped.text) && !desktopGrouped.reject && !desktopGrouped.confirm, JSON.stringify(desktopGrouped));
await shot(desktop, "desktop-ordinary-included");
await clickText(desktop, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const desktopClip = await desktop.evaluate(async () => navigator.clipboard.readText());
check("desktop copy after Include day keeps the ordinary stops", desktopClip.includes("Paper Studio") && desktopClip.includes("Review cover sketches"), desktopClip);

writeFileSync(`${OUT}/${PREFIX}-results.json`, JSON.stringify(results, null, 2));
await browser.close();
if (results.some((item) => !item.pass)) process.exit(1);
