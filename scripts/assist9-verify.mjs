import puppeteer from "puppeteer-core";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = process.env.APP_URL || "http://127.0.0.1:3000";
const OUT = process.env.SHOT_DIR || "/cursor/stores/self/media";
const PREFIX = process.env.SHOT_PREFIX || "assist9";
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

async function copiedHandoff(page) {
  const clickCopy = () =>
    page.evaluate(() => {
      const button = [...document.querySelectorAll("button")].find((item) => /Copy/.test(item.textContent || "") && item.getBoundingClientRect().height > 0);
      button?.click();
    });
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await clickCopy();
    await new Promise((r) => setTimeout(r, 250));
    const blocked = await page.evaluate(
      () => /Include remaining, then|Name the unnamed visit/.test(document.body.textContent || "") && !/Copied selected notes/.test(document.body.textContent || ""),
    );
    if (!blocked) break;
  }
  return page.evaluate(async () => {
    try {
      return await navigator.clipboard.readText();
    } catch (error) {
      return `clipboard error: ${error}`;
    }
  });
}

async function unnamedMetrics(page) {
  return page.evaluate(() => {
    const card = document.querySelector(".card.unnamed");
    const title = card?.querySelector("h3");
    const badge = [...(card?.querySelectorAll(".badge") || [])].find((el) => el.getBoundingClientRect().height > 0);
    const hide = card?.querySelector("button.quiet");
    const titleBox = title?.getBoundingClientRect();
    const badgeBox = badge?.getBoundingClientRect();
    const hideStyle = hide ? getComputedStyle(hide) : null;
    return {
      height: card ? Math.round(card.getBoundingClientRect().height) : null,
      titleTop: titleBox ? Math.round(titleBox.top) : null,
      badgeTop: badgeBox ? Math.round(badgeBox.top) : null,
      sameRow: Boolean(titleBox && badgeBox && Math.abs(titleBox.top - badgeBox.top) < 8),
      hideText: hide?.textContent || "",
      hideBorder: hideStyle?.borderTopColor || "",
      hideWidth: hide ? Math.round(hide.getBoundingClientRect().width) : null,
      nameField: Boolean(card?.querySelector("input")),
    };
  });
}

const desktop = await fresh(1280, 900);
await clickText(desktop, "Samples");
await clickText(desktop, "Load Timeline sample");
await desktop.waitForSelector(".card.unnamed");
await new Promise((r) => setTimeout(r, 700));
await shot(desktop, "desktop-timeline");
await clickText(desktop, "Include day");
await new Promise((r) => setTimeout(r, 300));
await shot(desktop, "desktop-timeline-included");
const desktopUnnamed = await unnamedMetrics(desktop);
check("desktop unnamed visit keeps title and type on one row", desktopUnnamed.sameRow && desktopUnnamed.nameField && desktopUnnamed.hideText === "Hide" && /rgba\(\s*0,\s*0,\s*0,\s*0\s*\)/.test(desktopUnnamed.hideBorder), JSON.stringify(desktopUnnamed));
const desktopTripHide = await desktop.evaluate(() => {
  const card = [...document.querySelectorAll("[data-record]")].find((el) => /Walking trip/.test(el.textContent || ""));
  const hide = card?.querySelector("button.quiet");
  const hideStyle = hide ? getComputedStyle(hide) : null;
  return { hideText: hide?.textContent || "", hideBorder: hideStyle?.borderTopColor || "" };
});
check("desktop hide stays available and quiet on a trip left out", desktopTripHide.hideText === "Hide" && /rgba\(\s*0,\s*0,\s*0,\s*0\s*\)/.test(desktopTripHide.hideBorder), JSON.stringify(desktopTripHide));

const mobile = await fresh(390, 844);
await clickText(mobile, "Samples");
await clickText(mobile, "Load Timeline sample");
await mobile.waitForSelector(".card.unnamed");
await new Promise((r) => setTimeout(r, 600));
await shot(mobile, "mobile-timeline");
await clickText(mobile, "Include day");
await new Promise((r) => setTimeout(r, 300));
await shot(mobile, "mobile-timeline-included");
const mobileUnnamed = await unnamedMetrics(mobile);
check(
  "mobile unnamed visit keeps title, duration, and type on one row",
  mobileUnnamed.nameField && (mobileUnnamed.badgeTop ?? 0) > 0 && (mobileUnnamed.height ?? 999) < 160,
  JSON.stringify(mobileUnnamed),
);
const mobileTripHide = await mobile.evaluate(() => {
  const card = [...document.querySelectorAll("[data-record]")].find((el) => /Walking trip/.test(el.textContent || ""));
  const hide = card?.querySelector("button.quiet");
  const hideStyle = hide ? getComputedStyle(hide) : null;
  return { hideText: hide?.textContent || "", hideBorder: hideStyle?.borderTopColor || "", unnamedHide: mobileUnnamedHide() };
  function mobileUnnamedHide() {
    return document.querySelector(".card.unnamed button.quiet")?.textContent || "";
  }
});
check("mobile hide stays available and quiet on a trip left out", mobileTripHide.hideText === "Hide" && mobileTripHide.unnamedHide === "Hide" && /rgba\(\s*0,\s*0,\s*0,\s*0\s*\)/.test(mobileTripHide.hideBorder), JSON.stringify(mobileTripHide));

await clickText(mobile, "Name unnamed visit");
await new Promise((r) => setTimeout(r, 250));
await mobile.keyboard.type("Corner cafe", { delay: 4 });
await mobile.keyboard.press("Tab");
await new Promise((r) => setTimeout(r, 250));
await shot(mobile, "mobile-timeline-named");
await clickText(mobile, "Write");
await mobile.focus("[data-testid=editor]");
await mobile.keyboard.type("Phone Timeline scratch note.", { delay: 3 });
const mobileCopied = await copiedHandoff(mobile);
check(
  "copied mobile timeline handoff keeps scratch, Home, and the named visit",
  mobileCopied.includes("Phone Timeline scratch note.") && mobileCopied.includes("Home") && mobileCopied.includes("Corner cafe") && !mobileCopied.includes("Unnamed visit"),
  mobileCopied,
);
await shot(mobile, "mobile-timeline-handoff");

const ordinary = await fresh(390, 844);
await clickText(ordinary, "Samples");
await clickText(ordinary, "Load ordinary day");
await ordinary.waitForSelector("[data-record='visit-1']");
await new Promise((r) => setTimeout(r, 500));
await clickText(ordinary, "Include day");
await new Promise((r) => setTimeout(r, 300));
await shot(ordinary, "mobile-ordinary-included");
await ordinary.evaluate(() => {
  [...document.querySelectorAll("[data-record='visit-1'] button")].find((b) => b.textContent === "Included")?.click();
});
await new Promise((r) => setTimeout(r, 200));
await ordinary.evaluate(() => {
  [...document.querySelectorAll("[data-record='visit-1'] button")].find((b) => b.textContent === "Hide")?.click();
});
await new Promise((r) => setTimeout(r, 300));
await shot(ordinary, "mobile-ordinary-hidden");
const hidden = await ordinary.evaluate(() => ({
  text: document.querySelector(".hidden-list")?.textContent || "",
  visitGone: !document.querySelector("[data-record='visit-1']"),
}));
check("quiet hide still removes the visit and keeps Show reachable", /Paper Studio/.test(hidden.text) && /Show/.test(hidden.text) && hidden.visitGone, JSON.stringify(hidden));

writeFileSync(`${OUT}/${PREFIX}-results.json`, JSON.stringify(results, null, 2));
await browser.close();
if (results.some((item) => !item.pass)) process.exit(1);
