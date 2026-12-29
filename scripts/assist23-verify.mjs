import puppeteer from "puppeteer-core";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = process.env.APP_URL || "http://127.0.0.1:3000";
const OUT = process.env.SHOT_DIR || "/cursor/stores/self/media";
const PREFIX = process.env.SHOT_PREFIX || "assist23";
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

async function nearbyLook(page) {
  return page.evaluate(() => {
    const card = document.querySelector("[data-association]");
    const confirm = [...(card?.querySelectorAll("button") || [])].find((b) => (b.textContent || "").trim() === "Confirm");
    const reject = [...(card?.querySelectorAll("button") || [])].find((b) => /Reject/.test(b.textContent || ""));
    const include = document.querySelector("[data-include-day]");
    const includeGrouped = [...document.querySelectorAll("button")].find((b) => (b.textContent || "").trim() === "Include grouped" && b.getBoundingClientRect().height > 0);
    return {
      nearby: card?.textContent || "",
      confirm: Boolean(confirm),
      confirmPrimary: confirm?.classList.contains("primary") || false,
      reject: Boolean(reject),
      include: include?.textContent?.trim() || "",
      includePrimary: include?.classList.contains("primary") || false,
      includeGrouped: Boolean(includeGrouped),
      includeGroupedPrimary: includeGrouped?.classList.contains("primary") || false,
      overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    };
  });
}

const mobile = await fresh(390, 844);
await clickText(mobile, "Samples");
await clickText(mobile, "Load ordinary day");
await mobile.waitForSelector("[data-record='visit-1']");
await new Promise((r) => setTimeout(r, 500));
const mobileBefore = await nearbyLook(mobile);
check(
  "phone Nearby Confirm stays quiet while Include day stays filled",
  mobileBefore.confirm && !mobileBefore.confirmPrimary && mobileBefore.reject && mobileBefore.include === "Include day" && mobileBefore.includePrimary && !mobileBefore.overflowX,
  JSON.stringify(mobileBefore),
);
await shot(mobile, "mobile-ordinary");
await clickText(mobile, "Confirm");
await new Promise((r) => setTimeout(r, 280));
const afterConfirm = await nearbyLook(mobile);
const confirmedIds = await mobile.evaluate(() => [...document.querySelectorAll("[data-record]")].filter((card) => [...card.querySelectorAll("button")].some((b) => b.textContent === "Included")).map((card) => card.getAttribute("data-record")));
check(
  "Confirm still includes the nearby cluster and leaves Include remaining",
  confirmedIds.includes("visit-1") && confirmedIds.includes("cal-1") && afterConfirm.include === "Include remaining" && afterConfirm.includePrimary,
  JSON.stringify({ afterConfirm, confirmedIds }),
);
await shot(mobile, "mobile-confirmed");
await mobile.evaluate(() => {
  [...document.querySelectorAll("[data-record='visit-1'] button")].find((b) => b.textContent === "Included")?.click();
});
await new Promise((r) => setTimeout(r, 250));
const leftOut = await nearbyLook(mobile);
check("leaving a grouped stop out keeps Include remaining and quiets Grouped", leftOut.include === "Include remaining" && leftOut.includePrimary && !leftOut.includeGrouped && !leftOut.reject, JSON.stringify(leftOut));
await shot(mobile, "mobile-left-out");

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

const desktop = await fresh(1280, 900);
await clickText(desktop, "Samples");
await clickText(desktop, "Load ordinary day");
await desktop.waitForSelector("[data-record='visit-1']");
await new Promise((r) => setTimeout(r, 500));
const desktopBefore = await nearbyLook(desktop);
check(
  "desktop Nearby Confirm stays quiet while Include day stays filled",
  desktopBefore.confirm && !desktopBefore.confirmPrimary && desktopBefore.reject && desktopBefore.includePrimary,
  JSON.stringify(desktopBefore),
);
await shot(desktop, "desktop-ordinary");
await clickText(desktop, "Include day");
await new Promise((r) => setTimeout(r, 280));
const desktopIncluded = await nearbyLook(desktop);
check("Include day still groups Nearby without Confirm or Reject", /Grouped/.test(desktopIncluded.nearby) && !desktopIncluded.confirm && !desktopIncluded.reject, JSON.stringify(desktopIncluded));
await shot(desktop, "desktop-ordinary-included");
await desktop.evaluate(() => navigator.clipboard.writeText(""));
await clickText(desktop, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const desktopClip = await desktop.evaluate(async () => navigator.clipboard.readText());
check("copy after Include day keeps the ordinary stops", desktopClip.includes("Paper Studio") && desktopClip.includes("Review cover sketches"), desktopClip);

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

writeFileSync(`${OUT}/${PREFIX}-results.json`, JSON.stringify(results, null, 2));
await browser.close();
if (results.some((item) => !item.pass)) process.exit(1);
