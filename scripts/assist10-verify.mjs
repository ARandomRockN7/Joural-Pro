import puppeteer from "puppeteer-core";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = process.env.APP_URL || "http://127.0.0.1:3000";
const OUT = process.env.SHOT_DIR || "/cursor/stores/self/media";
const PREFIX = process.env.SHOT_PREFIX || "assist10";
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

async function clickCopy(page) {
  await page.evaluate(() => {
    const button = [...document.querySelectorAll("button")].find((item) => /^(Copy|Copied)/.test(item.textContent || "") && item.getBoundingClientRect().height > 0);
    button?.click();
  });
  await new Promise((r) => setTimeout(r, 280));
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

async function notice(page) {
  return page.evaluate(() => document.querySelector(".notice")?.textContent || "");
}

async function includedTitles(page) {
  return page.$$eval("[data-record]", (els) =>
    els
      .filter((el) => /Included/.test(el.textContent || ""))
      .map((el) => el.querySelector("h3, .title-rename")?.textContent || el.getAttribute("data-record") || ""),
  );
}

const desktop = await fresh(1280, 900);
await clickText(desktop, "Samples");
await clickText(desktop, "Load Timeline sample");
await desktop.waitForSelector(".card.unnamed");
await new Promise((r) => setTimeout(r, 700));
await clickText(desktop, "Include day");
await new Promise((r) => setTimeout(r, 300));
await shot(desktop, "desktop-timeline-included");
const desktopIncluded = await includedTitles(desktop);
const desktopVisible = await desktop.$$eval("[data-record]", (els) =>
  els.map((el) => el.querySelector("h3, .title-rename")?.textContent || ""),
);
check(
  "include day leaves walking and driving trips out and keeps them visible",
  !desktopIncluded.some((title) => /Walking trip|Driving trip/.test(title)) &&
    desktopVisible.some((title) => /Walking trip/.test(title)) &&
    desktopVisible.some((title) => /Driving trip/.test(title)) &&
    desktopIncluded.some((title) => /Home/.test(title)),
  JSON.stringify({ desktopIncluded, desktopVisible }),
);
await desktop.evaluate(() => navigator.clipboard.writeText(""));
await clickCopy(desktop);
const desktopFirstNotice = await notice(desktop);
const desktopFirstClip = await clipboard(desktop);
const desktopFocus = await desktop.evaluate(() => {
  const input = document.querySelector(".card.unnamed input");
  return {
    focused: document.activeElement === input,
    value: input instanceof HTMLInputElement ? input.value : null,
  };
});
check(
  "first desktop copy asks to name the unnamed visit",
  /Name the unnamed visit/.test(desktopFirstNotice) && !/Copied selected notes/.test(desktopFirstNotice),
  desktopFirstNotice,
);
check("first desktop copy leaves the clipboard empty", desktopFirstClip === "", desktopFirstClip);
check("first desktop copy focuses the unnamed name field", desktopFocus.focused && desktopFocus.value === "", JSON.stringify(desktopFocus));
await shot(desktop, "desktop-copy-asks-name");
await clickCopy(desktop);
const desktopSecondNotice = await notice(desktop);
const desktopSecondClip = await clipboard(desktop);
check(
  "second desktop copy keeps Unnamed visit and leaves trips out",
  /Copied selected notes/.test(desktopSecondNotice) &&
    desktopSecondClip.includes("Unnamed visit") &&
    desktopSecondClip.includes("Home") &&
    !desktopSecondClip.includes("Walking trip") &&
    !desktopSecondClip.includes("Driving trip"),
  desktopSecondClip,
);
await shot(desktop, "desktop-copied-unnamed");

const named = await fresh(1280, 900);
await clickText(named, "Samples");
await clickText(named, "Load Timeline sample");
await named.waitForSelector(".card.unnamed");
await new Promise((r) => setTimeout(r, 600));
await clickText(named, "Include day");
await new Promise((r) => setTimeout(r, 250));
await named.evaluate(() => navigator.clipboard.writeText(""));
await clickCopy(named);
await named.keyboard.type("Neighborhood studio", { delay: 4 });
await named.keyboard.press("Tab");
await new Promise((r) => setTimeout(r, 250));
await clickCopy(named);
const namedClip = await clipboard(named);
check(
  "copy after naming uses the place name and leaves trips out",
  namedClip.includes("Neighborhood studio") && !namedClip.includes("Unnamed visit") && !namedClip.includes("Walking trip") && !namedClip.includes("Driving trip"),
  namedClip,
);
await named.evaluate(() => {
  for (const card of document.querySelectorAll("[data-record]")) {
    const title = card.querySelector("h3, .title-rename")?.textContent || "";
    if (title === "Walking trip") {
      [...card.querySelectorAll("button")].find((b) => b.textContent === "Include")?.click();
    }
  }
});
await new Promise((r) => setTimeout(r, 250));
await clickCopy(named);
const tripClip = await clipboard(named);
check("a trip can still be included by hand", tripClip.includes("Walking trip") && !tripClip.includes("Driving trip"), tripClip);
await shot(named, "desktop-trip-included-by-hand");
await shot(named, "desktop-copied-named");

const mobile = await fresh(390, 844);
await clickText(mobile, "Samples");
await clickText(mobile, "Load Timeline sample");
await mobile.waitForSelector(".card.unnamed");
await new Promise((r) => setTimeout(r, 600));
await clickText(mobile, "Include day");
await new Promise((r) => setTimeout(r, 300));
await shot(mobile, "mobile-timeline-included");
const mobileIncluded = await includedTitles(mobile);
const mobileVisible = await mobile.$$eval("[data-record]", (els) =>
  els.map((el) => el.querySelector("h3, .title-rename")?.textContent || ""),
);
check(
  "mobile include day leaves walking and driving trips out and keeps them visible",
  !mobileIncluded.some((title) => /Walking trip|Driving trip/.test(title)) &&
    mobileVisible.some((title) => /Walking trip/.test(title)) &&
    mobileVisible.some((title) => /Driving trip/.test(title)),
  JSON.stringify({ mobileIncluded, mobileVisible }),
);
await mobile.evaluate(() => navigator.clipboard.writeText(""));
await clickText(mobile, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const mobileFirstNotice = await notice(mobile);
const mobileFirstClip = await clipboard(mobile);
const mobileFocus = await mobile.evaluate(() => document.activeElement === document.querySelector(".card.unnamed input"));
check(
  "first mobile copy asks to name the unnamed visit",
  /Name the unnamed visit/.test(mobileFirstNotice) && !/Copied selected notes/.test(mobileFirstNotice),
  mobileFirstNotice,
);
check("first mobile copy leaves the clipboard empty", mobileFirstClip === "", mobileFirstClip);
check("first mobile copy focuses the unnamed name field", mobileFocus, String(mobileFocus));
await shot(mobile, "mobile-copy-asks-name");
await clickText(mobile, "Write");
await mobile.focus("[data-testid=editor]");
await mobile.keyboard.type("Phone Timeline scratch note.", { delay: 3 });
await clickText(mobile, "Copy");
await new Promise((r) => setTimeout(r, 280));
const mobileSecondClip = await clipboard(mobile);
check(
  "second mobile copy keeps scratch, Home, and unnamed visit, and leaves trips out",
  mobileSecondClip.includes("Phone Timeline scratch note.") &&
    mobileSecondClip.includes("Home") &&
    mobileSecondClip.includes("Unnamed visit") &&
    !mobileSecondClip.includes("Walking trip") &&
    !mobileSecondClip.includes("Driving trip"),
  mobileSecondClip,
);
await shot(mobile, "mobile-copied-unnamed");

const ordinary = await fresh(390, 844);
await clickText(ordinary, "Samples");
await clickText(ordinary, "Load ordinary day");
await ordinary.waitForSelector("[data-record='visit-1']");
await new Promise((r) => setTimeout(r, 500));
await clickText(ordinary, "Include day");
await new Promise((r) => setTimeout(r, 300));
await ordinary.evaluate(() => navigator.clipboard.writeText(""));
await clickText(ordinary, "Copy for Day One");
await new Promise((r) => setTimeout(r, 280));
const ordinaryNotice = await notice(ordinary);
const ordinaryClip = await clipboard(ordinary);
check(
  "ordinary day copy still works on the first tap",
  /Copied selected notes/.test(ordinaryNotice) && /Paper Studio/.test(ordinaryClip),
  ordinaryClip,
);
await shot(ordinary, "mobile-ordinary-copied");

writeFileSync(`${OUT}/${PREFIX}-results.json`, JSON.stringify(results, null, 2));
await browser.close();
if (results.some((item) => !item.pass)) process.exit(1);
