import puppeteer from "puppeteer-core";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = process.env.APP_URL || "http://127.0.0.1:3000";
const OUT = process.env.SHOT_DIR || "/tmp/converter-shots";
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

async function clickText(page, text) {
  await page.evaluate((label) => {
    const buttons = [...document.querySelectorAll("button")].filter((b) => b.getBoundingClientRect().height > 0);
    const exact = buttons.find((b) => (b.textContent || "").trim() === label);
    (exact || buttons.find((b) => b.textContent?.includes(label)))?.click();
  }, text);
}

async function open(width, height) {
  const page = await browser.newPage();
  await page.setViewport({ width, height });
  const origin = new URL(BASE).origin;
  await page.browserContext().overridePermissions(origin, ["clipboard-read", "clipboard-write", "clipboard-sanitized-write"]);
  await page.goto(BASE, { waitUntil: "networkidle0", timeout: 60000 });
  await page.waitForFunction(() => document.body.textContent?.includes("Journal Pro"));
  await page.evaluate(() => document.fonts.ready);
  return page;
}

async function snapshot(page) {
  return page.evaluate(() => {
    const text = document.body.textContent || "";
    return {
      records: document.querySelectorAll("[data-record]").length,
      empty: /No records for this day|Choose files|Samples/.test(text) && document.querySelectorAll("[data-record]").length === 0,
      draftControls: ["Save draft", "Save cloud draft", "Resume cloud draft", "Delete draft", "Session only", "Session draft", "Cloud draft"].filter((label) => text.includes(label)),
      session: sessionStorage.getItem("journal-pro-session"),
      local: localStorage.getItem("journal-pro-session"),
      notice: document.querySelector(".notice")?.textContent || "",
      date: document.querySelector('input[type="date"]')?.value || "",
    };
  });
}

async function runFlow(label, width, height) {
  const page = await open(width, height);
  const start = await snapshot(page);
  check(`${label} starts empty`, start.records === 0 && start.draftControls.length === 0 && !start.session && !start.local, JSON.stringify(start));
  await page.screenshot({ path: `${OUT}/${label}-empty.png` });

  await clickText(page, "Samples");
  await clickText(page, "Load ordinary day");
  await page.waitForSelector("[data-record='visit-1']");
  const loaded = await snapshot(page);
  check(`${label} loads ordinary sample`, loaded.records > 0, JSON.stringify(loaded));
  await page.screenshot({ path: `${OUT}/${label}-sample.png` });

  await clickText(page, "Include day");
  await new Promise((r) => setTimeout(r, 300));
  await page.screenshot({ path: `${OUT}/${label}-included.png` });

  await page.evaluate(() => navigator.clipboard.writeText(""));
  await clickText(page, "Copy for Day One");
  await new Promise((r) => setTimeout(r, 400));
  const copied = await page.evaluate(async () => navigator.clipboard.readText());
  check(`${label} copies Day One handoff`, copied.includes("Paper Studio") && copied.includes("Review cover sketches"), copied.slice(0, 240));
  await page.screenshot({ path: `${OUT}/${label}-copied.png` });

  await clickText(page, "Download Markdown");
  await new Promise((r) => setTimeout(r, 400));
  const afterDownload = await snapshot(page);
  check(`${label} downloads Markdown`, /Downloaded selected notes/.test(afterDownload.notice), afterDownload.notice);
  await page.screenshot({ path: `${OUT}/${label}-downloaded.png` });

  await page.reload({ waitUntil: "networkidle0", timeout: 60000 });
  await page.waitForFunction(() => document.body.textContent?.includes("Journal Pro"));
  const refreshed = await snapshot(page);
  check(`${label} refresh clears the day`, refreshed.records === 0 && refreshed.draftControls.length === 0 && !refreshed.session && !refreshed.local, JSON.stringify(refreshed));
  await page.screenshot({ path: `${OUT}/${label}-refreshed.png` });
  await page.close();
}

async function tripRule(label, width, height) {
  const page = await open(width, height);
  await clickText(page, "Samples");
  await clickText(page, "Load Timeline sample");
  await page.waitForSelector(".card.unnamed");
  await clickText(page, "Include day");
  await new Promise((r) => setTimeout(r, 300));
  await clickText(page, "Copy for Day One");
  await new Promise((r) => setTimeout(r, 300));
  const ask = await snapshot(page);
  check(`${label} copy asks to name unnamed visit`, /Name the unnamed visit/.test(ask.notice), ask.notice);
  await page.keyboard.type("Corner cafe", { delay: 4 });
  await page.keyboard.press("Tab");
  await new Promise((r) => setTimeout(r, 300));
  await page.evaluate(() => navigator.clipboard.writeText(""));
  await clickText(page, "Copy for Day One");
  await new Promise((r) => setTimeout(r, 400));
  const named = await page.evaluate(async () => navigator.clipboard.readText());
  check(`${label} Include day leaves trips out`, named.includes("Corner cafe") && !named.includes("Walking trip") && !named.includes("Driving trip"), named.slice(0, 280));
  await page.evaluate(() => {
    for (const card of document.querySelectorAll("[data-record]")) {
      const title = card.querySelector("h3, .title-rename")?.textContent || "";
      if (title === "Walking trip") [...card.querySelectorAll("button")].find((b) => b.textContent === "Include")?.click();
    }
  });
  await new Promise((r) => setTimeout(r, 2200));
  await page.evaluate(() => navigator.clipboard.writeText(""));
  await clickText(page, "Copy for Day One");
  await new Promise((r) => setTimeout(r, 400));
  const trip = await page.evaluate(async () => navigator.clipboard.readText());
  check(`${label} trip can be included by hand`, trip.includes("Walking trip") && !trip.includes("Driving trip"), trip.slice(0, 280));
  await page.screenshot({ path: `${OUT}/${label}-trip.png` });
  await page.close();
}

await runFlow("desktop", 1280, 900);
await runFlow("phone", 390, 844);
await tripRule("desktop", 1280, 900);
await tripRule("phone", 390, 844);

writeFileSync(`${OUT}/converter-results.json`, JSON.stringify(results, null, 2));
await browser.close();
if (results.some((item) => !item.pass)) process.exit(1);
