import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

const require = createRequire(import.meta.url);

async function loadChrome() {
  try {
    return require("puppeteer-core");
  } catch {
    return null;
  }
}

const BASE = process.env.APP_URL || "http://127.0.0.1:3000";

async function waitForServer() {
  for (let i = 0; i < 40; i += 1) {
    try {
      const res = await fetch(`${BASE}/api/health`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await delay(500);
  }
  throw new Error("server did not start");
}

async function main() {
  await waitForServer();
  const puppeteer = await loadChrome();
  if (!puppeteer) {
    console.log("UI_SKIP puppeteer-core not installed");
    return;
  }
  const browser = await puppeteer.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: "new",
    args: ["--no-sandbox", "--disable-gpu"],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });
  const results = [];
  const check = (name, pass, detail) => {
    results.push({ name, pass, detail });
    console.log(`${pass ? "PASS" : "FAIL"} ${name}: ${detail}`);
  };

  await page.goto(BASE, { waitUntil: "networkidle0" });
  await page.waitForSelector("input[type=date]");
  await page.waitForFunction(() => !document.body.textContent?.includes("Checking sign-in"));
  check("opens to date picker", Boolean(await page.$("input[type=date]")), "date input present");

  await page.evaluate(() => {
    [...document.querySelectorAll("button")].find((b) => b.textContent?.includes("Load ordinary day"))?.click();
  });
  await page.waitForSelector("[data-record='visit-1']", { timeout: 8000 });
  const ordinary = await page.$eval("[data-testid=timeline]", (el) => el.textContent || "");
  check(
    "ordinary day timeline",
    ["8:57", "9:00", "9:12", "9:44"].every((part) => ordinary.includes(part) || ordinary.includes(part.replace(":00", ":00"))),
    ordinary.slice(0, 400),
  );

  await page.evaluate(() => {
    [...document.querySelectorAll("button")].find((b) => b.textContent?.includes("Reject association"))?.click();
  });
  await page.reload({ waitUntil: "networkidle0" });
  await page.evaluate(() => {
    [...document.querySelectorAll("button")].find((b) => b.textContent?.includes("Load ordinary day"))?.click();
  });
  await delay(800);
  const afterReject = await page.$$("[data-association]");
  check("rejected association persists", afterReject.length === 0, `association cards: ${afterReject.length}`);

  await page.evaluate(() => {
    [...document.querySelectorAll("button")].find((b) => b.textContent?.includes("Load clock-change day"))?.click();
  });
  await page.waitForSelector("[data-record='p1']");
  const clock = await page.content();
  check("clock change shows both 1:30 photos", clock.includes("p1") && clock.includes("p2") && clock.includes("1:30"), "p1 and p2 present");
  check("cancelled meeting is context only", clock.includes("Cancelled plan"), "cancelled context shown");

  await page.evaluate(() => {
    const write = [...document.querySelectorAll("button")].find((b) => b.textContent === "Write");
    write?.click();
  });
  await page.waitForSelector("[data-testid=editor]");
  await page.focus("[data-testid=editor]");
  await page.keyboard.type("I, um, looked at both sketches. I liked the quieter one. I still want to see it printed.", { delay: 5 });
  await page.evaluate(() => {
    [...document.querySelectorAll("button")].find((b) => b.textContent?.includes("Clean filler"))?.click();
  });
  await delay(300);
  const editorValue = await page.$eval("[data-testid=editor]", (el) => el.value);
  check(
    "filler cleanup",
    editorValue.includes("I looked at both sketches. I liked the quieter one. I still want to see it printed."),
    editorValue,
  );

  await page.evaluate(() => {
    const mic = [...document.querySelectorAll("button")].find((b) => b.textContent === "Record");
    mic?.click();
  });
  await delay(500);
  const editorStill = await page.$("[data-testid=editor]");
  check("typing remains after mic attempt", Boolean(editorStill), "editor still available");

  await page.evaluate(() => {
    [...document.querySelectorAll("button")].find((b) => b.textContent?.includes("Local photos"))?.click();
  });
  const status = await page.$eval("[data-testid=day-state]", (el) => el.textContent || "");
  check("connector off is unavailable not empty", /unavailable|Partial/i.test(status), status);

  await browser.close();
  if (results.some((item) => !item.pass)) process.exit(1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
