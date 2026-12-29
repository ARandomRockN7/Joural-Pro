import puppeteer from "puppeteer-core";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = process.env.APP_URL || "http://127.0.0.1:3000";
const OUT = process.env.SHOT_DIR || "/cursor/stores/self/media";
const PREFIX = process.env.SHOT_PREFIX || "assist20";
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

async function askMetrics(page) {
  return page.evaluate(() => {
    const notice = document.querySelector(".notice");
    const box = notice?.getBoundingClientRect();
    const name = document.querySelector(".card.unnamed input");
    const nameBox = name?.getBoundingClientRect();
    const copy = [...document.querySelectorAll("button")].find((b) => /Copy for Day One/.test(b.textContent || "") && b.getBoundingClientRect().height > 0);
    const download = [...document.querySelectorAll("button")].find((b) => (b.textContent || "").trim() === "Download Markdown" && b.getBoundingClientRect().height > 0);
    return {
      notice: notice?.textContent || "",
      noticeHeight: box ? Math.round(box.height) : 0,
      nameInView: Boolean(nameBox && nameBox.top >= 0 && nameBox.bottom <= window.innerHeight),
      focused: document.activeElement === name,
      copyTop: copy ? Math.round(copy.getBoundingClientRect().top) : null,
      downloadVisible: Boolean(download),
      thisDay: [...document.querySelectorAll("h2, strong, .pane-head *")].some((el) => {
        const box = el.getBoundingClientRect();
        return (el.textContent || "").trim() === "This day" && box.height > 0 && box.top >= 0 && box.bottom <= window.innerHeight;
      }),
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
await new Promise((r) => setTimeout(r, 280));
await clickText(mobile, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const copyAsk = await askMetrics(mobile);
check(
  "phone copy ask stays compact and keeps the name field in view",
  /Name the unnamed visit, then Copy for Day One/.test(copyAsk.notice) && /Again keeps Unnamed visit/.test(copyAsk.notice) && copyAsk.noticeHeight <= 72 && copyAsk.nameInView && copyAsk.focused && copyAsk.thisDay && copyAsk.downloadVisible && (copyAsk.copyTop ?? 999) < 260 && !copyAsk.overflowX,
  JSON.stringify(copyAsk),
);
await shot(mobile, "mobile-copy-asks-name");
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
await new Promise((r) => setTimeout(r, 2100));
await clickText(mobile, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const tripClip = await mobile.evaluate(async () => navigator.clipboard.readText());
check("a trip can still be included by hand", tripClip.includes("Walking trip") && !tripClip.includes("Driving trip"), tripClip);
await shot(mobile, "mobile-trip-included");

const download = await fresh(390, 844);
await clickText(download, "Samples");
await clickText(download, "Load Timeline sample");
await download.waitForSelector(".card.unnamed");
await new Promise((r) => setTimeout(r, 600));
await clickText(download, "Include day");
await new Promise((r) => setTimeout(r, 280));
await clickText(download, "Download Markdown");
await new Promise((r) => setTimeout(r, 280));
const downloadAsk = await askMetrics(download);
check(
  "phone download ask stays compact and keeps the name field in view",
  /Name the unnamed visit, then Download Markdown/.test(downloadAsk.notice) && /Again keeps Unnamed visit/.test(downloadAsk.notice) && downloadAsk.noticeHeight <= 72 && downloadAsk.nameInView && downloadAsk.focused && downloadAsk.thisDay && downloadAsk.downloadVisible && !downloadAsk.overflowX,
  JSON.stringify(downloadAsk),
);
await shot(download, "mobile-download-asks-name");
await download.keyboard.type("Corner cafe", { delay: 4 });
await download.keyboard.press("Tab");
await new Promise((r) => setTimeout(r, 280));
await clickText(download, "Download Markdown");
await new Promise((r) => setTimeout(r, 280));
const downloaded = await download.evaluate(() => document.querySelector(".notice")?.textContent || "");
check("download after naming still works from the phone Timeline", /Downloaded selected notes/.test(downloaded), downloaded);
await shot(download, "mobile-downloaded-named");

const skip = await fresh(390, 844);
await clickText(skip, "Samples");
await clickText(skip, "Load Timeline sample");
await skip.waitForSelector(".card.unnamed");
await new Promise((r) => setTimeout(r, 600));
await clickText(skip, "Include day");
await new Promise((r) => setTimeout(r, 280));
await clickText(skip, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
await skip.evaluate(() => navigator.clipboard.writeText(""));
await clickText(skip, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const skipClip = await skip.evaluate(async () => navigator.clipboard.readText());
check("second copy still keeps Unnamed visit when naming is skipped", skipClip.includes("Unnamed visit") && !skipClip.includes("Walking trip"), skipClip);

const desktop = await fresh(1280, 900);
await clickText(desktop, "Samples");
await clickText(desktop, "Load Timeline sample");
await desktop.waitForSelector(".card.unnamed");
await new Promise((r) => setTimeout(r, 600));
await clickText(desktop, "Include day");
await new Promise((r) => setTimeout(r, 280));
await clickText(desktop, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const desktopAsk = await askMetrics(desktop);
check(
  "desktop copy ask still names Copy for Day One",
  /Name the unnamed visit, then Copy for Day One/.test(desktopAsk.notice) && /Again keeps Unnamed visit/.test(desktopAsk.notice) && desktopAsk.nameInView && desktopAsk.focused,
  JSON.stringify(desktopAsk),
);
await shot(desktop, "desktop-copy-asks-name");

writeFileSync(`${OUT}/${PREFIX}-results.json`, JSON.stringify(results, null, 2));
await browser.close();
if (results.some((item) => !item.pass)) process.exit(1);
