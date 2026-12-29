import puppeteer from "puppeteer-core";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = process.env.APP_URL || "http://127.0.0.1:3000";
const OUT = process.env.SHOT_DIR || "/cursor/stores/self/media";
const PREFIX = process.env.SHOT_PREFIX || "assist7";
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

const desktop = await fresh(1280, 900);
await clickText(desktop, "Samples");
await clickText(desktop, "Load Timeline sample");
await desktop.waitForSelector(".card.unnamed");
await new Promise((r) => setTimeout(r, 700));
await shot(desktop, "desktop-timeline");
await clickText(desktop, "Include day");
await new Promise((r) => setTimeout(r, 300));
await shot(desktop, "desktop-timeline-included");
const desktopPrompt = await desktop.evaluate(() => {
  const button = [...document.querySelectorAll("button")].find((b) => /Name unnamed visit/.test(b.textContent || "") && b.getBoundingClientRect().height > 0);
  const box = button?.getBoundingClientRect();
  return {
    text: button?.textContent || "",
    top: box ? Math.round(box.top) : null,
    hideQuiet: [...document.querySelectorAll(".card-actions button.quiet")].every((b) => b.textContent === "Hide"),
    includedHide: [...document.querySelectorAll("[data-record]")].filter((el) => /Included/.test(el.textContent || "")).some((el) => [...el.querySelectorAll("button")].some((b) => b.textContent === "Hide")),
    tripHide: [...document.querySelectorAll("[data-record]")].some((el) => /Walking trip/.test(el.textContent || "") && [...el.querySelectorAll("button")].some((b) => b.textContent === "Hide")),
  };
});
check("desktop included timeline offers name unnamed visit", /Name unnamed visit/.test(desktopPrompt.text) && (desktopPrompt.top ?? 999) < 280, JSON.stringify(desktopPrompt));
check("desktop included stops offer quiet Hide", desktopPrompt.hideQuiet && desktopPrompt.includedHide && desktopPrompt.tripHide, JSON.stringify(desktopPrompt));

await clickText(desktop, "Name unnamed visit");
await new Promise((r) => setTimeout(r, 250));
const focused = await desktop.evaluate(() => document.activeElement?.closest("[data-record]")?.className || "");
check("name unnamed visit focuses the open name field", /unnamed/.test(focused), focused);
await desktop.keyboard.type("Neighborhood studio", { delay: 4 });
await desktop.keyboard.press("Tab");
await new Promise((r) => setTimeout(r, 250));
await shot(desktop, "desktop-timeline-named");
const afterName = await desktop.evaluate(() => ({
  prompt: [...document.querySelectorAll("button")].some((b) => /Name unnamed visit/.test(b.textContent || "") && b.getBoundingClientRect().height > 0),
  title: document.querySelector(".card.unnamed")?.textContent || document.body.innerText,
}));
const desktopNamed = await desktop.evaluate(() => document.body.innerText);
check("naming clears the unnamed visit prompt", !afterName.prompt && /Neighborhood studio/.test(desktopNamed), JSON.stringify({ ...afterName, named: /Neighborhood studio/.test(desktopNamed) }));
const desktopCopied = await copiedHandoff(desktop);
check(
  "copied named timeline handoff keeps Home and the new place",
  desktopCopied.includes("Neighborhood studio") && desktopCopied.includes("Home") && !desktopCopied.includes("Unnamed visit"),
  desktopCopied,
);

const mobile = await fresh(390, 844);
await clickText(mobile, "Samples");
await clickText(mobile, "Load Timeline sample");
await mobile.waitForSelector(".card.unnamed");
await new Promise((r) => setTimeout(r, 600));
await clickText(mobile, "Include day");
await new Promise((r) => setTimeout(r, 300));
await shot(mobile, "mobile-timeline-included");
const mobilePrompt = await mobile.evaluate(() => {
  const button = [...document.querySelectorAll("button")].find((b) => /Name unnamed visit/.test(b.textContent || "") && b.getBoundingClientRect().height > 0);
  const box = button?.getBoundingClientRect();
  return {
    text: button?.textContent || "",
    top: box ? Math.round(box.top) : null,
    inView: Boolean(box && box.top < window.innerHeight - 80),
    firstCardTop: Math.round(document.querySelector("[data-record]")?.getBoundingClientRect().top || 0),
  };
});
check("mobile included timeline offers name unnamed visit", /Name unnamed visit/.test(mobilePrompt.text) && mobilePrompt.inView, JSON.stringify(mobilePrompt));
await clickText(mobile, "Write");
await new Promise((r) => setTimeout(r, 250));
await shot(mobile, "mobile-write-unnamed");
const writePrompt = await mobile.evaluate(() => {
  const field = document.querySelector("[data-handoff-name]");
  const box = field?.getBoundingClientRect();
  return {
    field: Boolean(field),
    height: box ? Math.round(box.height) : 0,
    button: [...document.querySelectorAll("button")].some((b) => /Name unnamed visit/.test(b.textContent || "") && b.getBoundingClientRect().height > 0),
  };
});
check("mobile write pane offers the unnamed visit name field", writePrompt.field && writePrompt.height >= 44 && !writePrompt.button, JSON.stringify(writePrompt));
await mobile.focus("[data-handoff-name]");
await new Promise((r) => setTimeout(r, 300));
await shot(mobile, "mobile-unnamed-focused");
const mobileFocused = await mobile.evaluate(() => ({
  pane: document.querySelector("[data-pane=timeline]")?.hidden ? "write" : "timeline",
  unnamed: Boolean(document.querySelector("[data-handoff-name]")),
  active: document.activeElement?.tagName || "",
  focusedName: document.activeElement?.getAttribute("data-handoff-name") || "",
  fieldHeight: Math.round(document.activeElement?.getBoundingClientRect().height || 0),
}));
check("mobile name field stays on Write", mobileFocused.pane === "write" && mobileFocused.unnamed && Boolean(mobileFocused.focusedName) && mobileFocused.fieldHeight >= 44, JSON.stringify(mobileFocused));
await mobile.keyboard.type("Corner cafe", { delay: 4 });
await mobile.keyboard.press("Tab");
await new Promise((r) => setTimeout(r, 250));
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

writeFileSync(`${OUT}/${PREFIX}-results.json`, JSON.stringify(results, null, 2));
await browser.close();
if (results.some((item) => !item.pass)) process.exit(1);
