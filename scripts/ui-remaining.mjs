import puppeteer from "puppeteer-core";
import { writeFileSync, mkdirSync } from "node:fs";

const BASE = "http://127.0.0.1:3000";
const results = [];
const check = (name, pass, detail) => {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}: ${detail}`);
};

const browser = await puppeteer.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: "new",
  args: ["--no-sandbox", "--disable-gpu"],
});

async function freshPage(width, height) {
  const page = await browser.newPage();
  await page.setViewport({ width, height });
  await page.goto(BASE, { waitUntil: "networkidle0" });
  await page.evaluate(() => sessionStorage.clear());
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForFunction(() => !document.body.textContent?.includes("Checking sign-in"));
  return page;
}

const desktop = await freshPage(1280, 900);
const panes = await desktop.$$eval(".pane", (els) =>
  els.map((el) => ({ pane: el.getAttribute("data-pane"), display: getComputedStyle(el).display })),
);
check("desktop side by side", panes.every((pane) => pane.display !== "none"), JSON.stringify(panes));

await desktop.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent?.includes("Load ordinary day"))?.click());
await desktop.waitForSelector("[data-record='voice-1']");
await desktop.evaluate(() => {
  const card = document.querySelector("[data-record='voice-1']");
  [...(card?.querySelectorAll("button") ?? [])].find((b) => b.textContent === "Include")?.click();
});
await desktop.waitForFunction(() => JSON.parse(sessionStorage.getItem("journal-pro-session") || "{}").draft?.selectedIds?.includes("voice-1"));
await desktop.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent?.includes("Preview Markdown"))?.click());
await desktop.waitForSelector("[data-testid=export-preview]");
const ordinaryExport = await desktop.$eval("[data-testid=export-preview]", (el) => el.textContent || "");
check(
  "ordinary export omits unselected evidence",
  !/Two pencil sketches|Paper Studio|visit-1|photo-1|What still feels unresolved/.test(ordinaryExport),
  ordinaryExport,
);

await desktop.evaluate(() => sessionStorage.clear());
await desktop.reload({ waitUntil: "networkidle0" });
await desktop.waitForFunction(() => !document.body.textContent?.includes("Checking sign-in"));
await desktop.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent?.includes("Load clock-change day"))?.click());
await desktop.waitForSelector("[data-record='v1']");
const clocks = await desktop.$$eval("[data-record='p1'], [data-record='p2']", (els) => els.map((el) => el.textContent));
check("both 1:30 photos distinguishable", clocks.length === 2 && clocks[0] !== clocks[1] && clocks.every((text) => text.includes("1:30")), clocks.join(" || "));
await desktop.evaluate(() => {
  const card = document.querySelector("[data-record='v1']");
  [...(card?.querySelectorAll("button") ?? [])].find((b) => b.textContent === "Include")?.click();
});
await desktop.waitForFunction(() => JSON.parse(sessionStorage.getItem("journal-pro-session") || "{}").draft?.selectedIds?.includes("v1"));
await desktop.evaluate(() => {
  [...document.querySelectorAll("button")].find((b) => b.textContent?.includes("Preview text"))?.click();
});
await desktop.waitForSelector("[data-testid=export-preview]");
const clockExport = await desktop.$eval("[data-testid=export-preview]", (el) => el.textContent || "");
check(
  "clock export v1 only",
  clockExport.includes("unsure") && !/Studio review|Blue notebook|Green notebook|Desk lamp/.test(clockExport),
  clockExport,
);

const icsPage = await freshPage(1280, 900);
await icsPage.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent?.includes("Load sample calendar"))?.click());
await icsPage.waitForSelector("[data-record]");
const icsText = await icsPage.$eval("[data-testid=timeline]", (el) => el.textContent || "");
const icsAll = await icsPage.content();
check("ics overlap and all-day", icsAll.includes("Late sketch session") && icsAll.includes("Check print samples"), icsText.slice(0, 300));
const activeIcs = await icsPage.$$eval(".card:not(.cancelled) [data-record], .card:not(.cancelled)", (els) => els.map((el) => el.textContent || "").join("\n"));
check("ics cancelled out of active timeline", !activeIcs.includes("Studio appointment") && icsAll.includes("Supporting context") && icsAll.includes("Studio appointment"), activeIcs.slice(0, 240));
await icsPage.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent?.includes("Load sample calendar"))?.click());
await new Promise((r) => setTimeout(r, 500));
const icsCount = await icsPage.$$eval("[data-record]", (els) => els.length);
check("ics reimport safe", icsCount === 3, `records after reimport: ${icsCount}`);

const filePage = await freshPage(1280, 900);
const unknown = "/tmp/unknown-export.json";
writeFileSync(unknown, JSON.stringify({ mystery: true }));
const input = await filePage.$("input[type=file]");
await input.uploadFile(unknown);
await filePage.waitForSelector("[data-testid=import-preview]");
const unknownText = await filePage.$eval("[data-testid=import-preview]", (el) => el.textContent || "");
check("unknown schema asks clarification", /unknown|clarif|not a recognized/i.test(unknownText), unknownText);

const mobile = await freshPage(390, 844);
const mobileBefore = await mobile.$eval("[data-pane=write]", (el) => getComputedStyle(el).display);
await mobile.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent === "Write")?.click());
const mobileAfter = await mobile.evaluate(() => ({
  timeline: getComputedStyle(document.querySelector("[data-pane=timeline]")).display,
  write: getComputedStyle(document.querySelector("[data-pane=write]")).display,
}));
check("mobile timeline write switch", mobileBefore === "none" && mobileAfter.write !== "none" && mobileAfter.timeline === "none", JSON.stringify({ mobileBefore, mobileAfter }));

mkdirSync("/tmp/journal-shots", { recursive: true });
await desktop.screenshot({ path: "/tmp/journal-shots/clock-day.png" });
await icsPage.screenshot({ path: "/tmp/journal-shots/ics-day.png" });
await mobile.screenshot({ path: "/tmp/journal-shots/mobile-write.png" });

await Promise.race([browser.close(), new Promise((resolve) => setTimeout(resolve, 3000))]);
if (results.some((item) => !item.pass)) process.exit(1);
process.exit(0);
