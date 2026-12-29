import puppeteer from "puppeteer-core";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = process.env.APP_URL || "http://127.0.0.1:3000";
const OUT = process.env.SHOT_DIR || "/cursor/stores/self/media";
const PREFIX = process.env.SHOT_PREFIX || "assist13";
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

async function copyButton(page) {
  return page.evaluate(() => {
    const button = [...document.querySelectorAll("button")].find((b) => /Copy for Day One|Copied/.test(b.textContent || "") && b.getBoundingClientRect().height > 0);
    const box = button?.getBoundingClientRect();
    return {
      text: button?.textContent || "",
      height: box ? Math.round(box.height) : null,
      width: box ? Math.round(box.width) : null,
    };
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
const desktopCopy = await copyButton(desktop);
check("desktop handoff button says Copy for Day One", desktopCopy.text === "Copy for Day One" && (desktopCopy.height ?? 0) >= 44, JSON.stringify(desktopCopy));
await clickText(desktop, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
await desktop.keyboard.type("Neighborhood studio", { delay: 4 });
await desktop.keyboard.press("Tab");
await new Promise((r) => setTimeout(r, 280));
await shot(desktop, "desktop-timeline-named");
const desktopNamed = await desktop.evaluate(() => ({
  notice: document.querySelector(".notice")?.textContent || "",
  copy: [...document.querySelectorAll("button")].find((b) => /Copy for Day One/.test(b.textContent || "") && b.getBoundingClientRect().height > 0)?.textContent || "",
}));
check(
  "desktop named notice matches the Copy for Day One button",
  /Visit named/.test(desktopNamed.notice) && /Copy for Day One/.test(desktopNamed.notice) && desktopNamed.copy === "Copy for Day One",
  JSON.stringify(desktopNamed),
);
await desktop.evaluate(() => navigator.clipboard.writeText(""));
await clickText(desktop, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const desktopClip = await desktop.evaluate(async () => navigator.clipboard.readText());
check(
  "desktop copy after naming keeps the place and leaves trips out",
  desktopClip.includes("Neighborhood studio") && !desktopClip.includes("Unnamed visit") && !desktopClip.includes("Walking trip"),
  desktopClip,
);
await shot(desktop, "desktop-copied-named");

const mobile = await fresh(390, 844);
await clickText(mobile, "Samples");
await clickText(mobile, "Load Timeline sample");
await mobile.waitForSelector(".card.unnamed");
await new Promise((r) => setTimeout(r, 600));
await clickText(mobile, "Include day");
await new Promise((r) => setTimeout(r, 300));
await clickText(mobile, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
await mobile.keyboard.type("Corner cafe", { delay: 4 });
await mobile.keyboard.press("Tab");
await new Promise((r) => setTimeout(r, 280));
await clickText(mobile, "Write");
await new Promise((r) => setTimeout(r, 250));
await shot(mobile, "mobile-write-named");
const mobileWrite = await mobile.evaluate(() => {
  const button = [...document.querySelectorAll("button")].find((b) => /Copy for Day One/.test(b.textContent || "") && b.getBoundingClientRect().height > 0);
  const box = button?.getBoundingClientRect();
  return {
    notice: document.querySelector(".notice")?.textContent || "",
    copy: button?.textContent || "",
    height: box ? Math.round(box.height) : null,
    width: box ? Math.round(box.width) : null,
    overflowX: document.documentElement.scrollWidth > window.innerWidth + 2,
  };
});
check(
  "mobile write notice matches the Copy for Day One button",
  /Visit named/.test(mobileWrite.notice) && mobileWrite.copy === "Copy for Day One" && (mobileWrite.height ?? 0) >= 44 && !mobileWrite.overflowX,
  JSON.stringify(mobileWrite),
);
await mobile.focus("[data-testid=editor]");
await mobile.keyboard.type("Phone Timeline scratch note.", { delay: 3 });
await mobile.evaluate(() => navigator.clipboard.writeText(""));
await clickText(mobile, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const mobileClip = await mobile.evaluate(async () => navigator.clipboard.readText());
check(
  "mobile copy after naming keeps scratch, Home, and the place",
  mobileClip.includes("Phone Timeline scratch note.") && mobileClip.includes("Corner cafe") && mobileClip.includes("Home") && !mobileClip.includes("Walking trip"),
  mobileClip,
);
await shot(mobile, "mobile-copied-named");

await clickText(mobile, "Timeline");
await new Promise((r) => setTimeout(r, 200));
const mobileIncluded = await mobile.$$eval("[data-record]", (els) =>
  els.filter((el) => /Included/.test(el.textContent || "")).map((el) => el.querySelector("h3, .title-rename")?.textContent || ""),
);
check(
  "include day still leaves walking and driving trips out",
  mobileIncluded.includes("Home") && mobileIncluded.includes("Corner cafe") && !mobileIncluded.some((title) => /Walking trip|Driving trip/.test(title)),
  JSON.stringify(mobileIncluded),
);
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
await clickText(mobile, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const tripClip = await mobile.evaluate(async () => navigator.clipboard.readText());
check("a trip can still be included by hand", tripClip.includes("Walking trip") && tripClip.includes("Corner cafe") && !tripClip.includes("Driving trip"), tripClip);
await shot(mobile, "mobile-trip-included");

writeFileSync(`${OUT}/${PREFIX}-results.json`, JSON.stringify(results, null, 2));
await browser.close();
if (results.some((item) => !item.pass)) process.exit(1);
