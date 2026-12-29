import puppeteer from "puppeteer-core";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = process.env.APP_URL || "http://127.0.0.1:3000";
const OUT = process.env.SHOT_DIR || "/cursor/stores/self/media";
const PREFIX = process.env.SHOT_PREFIX || "assist8";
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

async function includedMetrics(page) {
  return page.evaluate(() => {
    const buttons = [...document.querySelectorAll(".included-btn")];
    const titles = [...document.querySelectorAll(".card.compact h3, .card.compact .title-rename")].map((el) => {
      const style = getComputedStyle(el);
      const line = Number.parseFloat(style.lineHeight) || Number.parseFloat(style.fontSize) * 1.2;
      return {
        text: el.textContent?.trim() || "",
        width: Math.round(el.getBoundingClientRect().width),
        wrapped: el.getBoundingClientRect().height > line + 4,
      };
    });
    return {
      count: buttons.length,
      styles: buttons.slice(0, 4).map((btn) => {
        const style = getComputedStyle(btn);
        return {
          text: btn.textContent,
          bg: style.backgroundColor,
          color: style.color,
          border: style.borderTopColor,
          width: Math.round(btn.getBoundingClientRect().width),
          pressed: btn.getAttribute("aria-pressed"),
        };
      }),
      hide: [...document.querySelectorAll("[data-record]")].filter((el) => /Included/.test(el.textContent || "")).every((el) => [...el.querySelectorAll("button")].some((b) => b.textContent === "Hide")),
      firstCardTop: Math.round(document.querySelector("[data-record]")?.getBoundingClientRect().top || 0),
      titles,
      wrappedTitles: titles.filter((item) => item.wrapped).map((item) => item.text),
    };
  });
}

const desktop = await fresh(1280, 900);
await clickText(desktop, "Samples");
await clickText(desktop, "Load ordinary day");
await desktop.waitForSelector("[data-record='visit-1']");
await new Promise((r) => setTimeout(r, 700));
await shot(desktop, "desktop-ordinary");
await clickText(desktop, "Include day");
await new Promise((r) => setTimeout(r, 300));
await shot(desktop, "desktop-ordinary-included");
const desktopIncluded = await includedMetrics(desktop);
check(
  "desktop included status stays quiet after include day",
  desktopIncluded.count === 6 && desktopIncluded.styles.every((item) => item.text === "Included" && item.pressed === "true" && item.bg === "rgba(0, 0, 0, 0)" && item.width < 96),
  JSON.stringify(desktopIncluded),
);
check("desktop included cards offer Hide", desktopIncluded.hide, JSON.stringify(desktopIncluded.hide));

await desktop.evaluate(() => {
  [...document.querySelectorAll("[data-record='visit-1'] button")].find((b) => b.textContent === "Included")?.click();
});
await new Promise((r) => setTimeout(r, 250));
await shot(desktop, "desktop-left-out");
const leftOut = await desktop.evaluate(() => ({
  visit: document.querySelector("[data-record='visit-1']")?.textContent || "",
  remaining: [...document.querySelectorAll("button")].some((b) => b.textContent === "Include remaining" && b.getBoundingClientRect().height > 0),
}));
const leftOutCopy = await copiedHandoff(desktop);
check("tapping included leaves that stop out of the handoff", /Include/.test(leftOut.visit) && leftOut.remaining && !/Paper Studio/.test(leftOutCopy) && /Review cover sketches/.test(leftOutCopy), JSON.stringify({ leftOut, leftOutCopy }));

const timeline = await fresh(1280, 900);
await clickText(timeline, "Samples");
await clickText(timeline, "Load Timeline sample");
await timeline.waitForSelector(".card.unnamed");
await new Promise((r) => setTimeout(r, 600));
await clickText(timeline, "Include day");
await new Promise((r) => setTimeout(r, 250));
await shot(timeline, "desktop-timeline-included");
const timelinePrompt = await timeline.evaluate(() => [...document.querySelectorAll("button")].some((b) => /Name unnamed visit/.test(b.textContent || "") && b.getBoundingClientRect().height > 0));
check("timeline still offers name unnamed visit after include", timelinePrompt, String(timelinePrompt));

const mobile = await fresh(390, 844);
await clickText(mobile, "Samples");
await clickText(mobile, "Load ordinary day");
await mobile.waitForSelector("[data-record='visit-1']");
await new Promise((r) => setTimeout(r, 500));
await shot(mobile, "mobile-ordinary");
await clickText(mobile, "Include day");
await new Promise((r) => setTimeout(r, 300));
await shot(mobile, "mobile-ordinary-included");
const mobileIncluded = await includedMetrics(mobile);
check(
  "mobile included status stays quiet and titles keep more of the card",
  mobileIncluded.count >= 5 && mobileIncluded.styles.every((item) => item.bg === "rgba(0, 0, 0, 0)" && item.width < 96) && mobileIncluded.firstCardTop < 520 && mobileIncluded.hide && mobileIncluded.wrappedTitles.length === 0,
  JSON.stringify(mobileIncluded),
);

const mobileTimeline = await fresh(390, 844);
await clickText(mobileTimeline, "Samples");
await clickText(mobileTimeline, "Load Timeline sample");
await mobileTimeline.waitForSelector(".card.unnamed");
await new Promise((r) => setTimeout(r, 600));
await clickText(mobileTimeline, "Include day");
await new Promise((r) => setTimeout(r, 250));
await shot(mobileTimeline, "mobile-timeline-included");
await clickText(mobileTimeline, "Name unnamed visit");
await new Promise((r) => setTimeout(r, 250));
await mobileTimeline.keyboard.type("Corner cafe", { delay: 4 });
await mobileTimeline.keyboard.press("Tab");
await new Promise((r) => setTimeout(r, 250));
await clickText(mobileTimeline, "Write");
await mobileTimeline.focus("[data-testid=editor]");
await mobileTimeline.keyboard.type("Phone Timeline scratch note.", { delay: 3 });
const mobileCopied = await copiedHandoff(mobileTimeline);
check(
  "copied mobile timeline handoff keeps scratch, Home, and the named visit",
  mobileCopied.includes("Phone Timeline scratch note.") && mobileCopied.includes("Home") && mobileCopied.includes("Corner cafe") && !mobileCopied.includes("Unnamed visit"),
  mobileCopied,
);
await shot(mobileTimeline, "mobile-timeline-handoff");

writeFileSync(`${OUT}/${PREFIX}-results.json`, JSON.stringify(results, null, 2));
await browser.close();
if (results.some((item) => !item.pass)) process.exit(1);
