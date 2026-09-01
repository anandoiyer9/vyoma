#!/usr/bin/env node

import { copyFile, mkdir } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const repositoryRoot = path.resolve(scriptDirectory, "../..");
const outputDirectory = path.resolve(process.argv[2] ?? path.join(repositoryRoot, "outputs", "videos", "vyoma-dual-recourse-2026-08-31"));
const chromeExecutable = process.env.CHROME_EXECUTABLE ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const leftUrl = process.env.VYOMA_CONVENTIONAL_URL ?? "http://localhost:4420/";
const rightUrl = process.env.VYOMA_WEILLIPTIC_URL ?? "http://localhost:4421/";
const delay = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

async function installRecordingStyles(page) {
  await page.addStyleTag({ content: `
    html { scroll-behavior: smooth !important; }
    body { cursor: default !important; }
    * { scrollbar-width: none !important; }
    *::-webkit-scrollbar { display: none !important; }
    .recording-focus { outline: 3px solid #45b9b0 !important; outline-offset: 3px !important; }
  ` });
}

async function focus(locator) {
  await locator.evaluate((element) => {
    document.querySelectorAll(".recording-focus").forEach((candidate) => candidate.classList.remove("recording-focus"));
    element.classList.add("recording-focus");
  });
}

async function reveal(locator) {
  await locator.scrollIntoViewIfNeeded();
  await delay(650);
  await focus(locator);
}

async function missionView(page) {
  return page.evaluate(async () => {
    const missionId = new URLSearchParams(location.search).get("mission");
    if (!missionId) throw new Error("mission query parameter is missing");
    const response = await fetch(`/api/missions/${missionId}`);
    if (!response.ok) throw new Error(`mission read returned ${response.status}`);
    return response.json();
  });
}

await mkdir(outputDirectory, { recursive: true });
const rawDirectory = path.join(outputDirectory, "raw");
await mkdir(rawDirectory, { recursive: true });

const browser = await chromium.launch({ executablePath: chromeExecutable, headless: true, args: ["--hide-scrollbars", "--disable-infobars", "--font-render-hinting=none"] });
const videoOptions = { dir: rawDirectory, size: { width: 960, height: 1034 } };
const leftContext = await browser.newContext({ viewport: { width: 960, height: 1034 }, recordVideo: videoOptions, colorScheme: "light" });
const rightContext = await browser.newContext({ viewport: { width: 960, height: 1034 }, recordVideo: videoOptions, colorScheme: "light" });
const left = await leftContext.newPage();
const right = await rightContext.newPage();
left.setDefaultTimeout(40_000);
right.setDefaultTimeout(40_000);
const leftVideo = left.video();
const rightVideo = right.video();
let leftPath;
let rightPath;

try {
  await Promise.all([left.goto(leftUrl, { waitUntil: "networkidle" }), right.goto(rightUrl, { waitUntil: "networkidle" })]);
  await Promise.all([installRecordingStyles(left), installRecordingStyles(right)]);
  await Promise.all([focus(left.locator(".mission-composer")), focus(right.locator(".mission-composer"))]);
  await delay(7_000);

  await Promise.all([
    left.getByRole("button", { name: /Plan this trip/ }).click(),
    right.getByRole("button", { name: /Plan this trip/ }).click(),
  ]);
  await Promise.all([
    left.getByRole("heading", { name: "The cheapest resilient trip" }).waitFor(),
    right.getByRole("heading", { name: "The cheapest resilient trip" }).waitFor(),
  ]);
  const [leftMission, rightMission] = await Promise.all([missionView(left), missionView(right)]);
  if (leftMission.plan.cost.trueCostCents !== rightMission.plan.cost.trueCostCents || leftMission.tasks.length !== rightMission.tasks.length || leftMission.handoffs.length !== rightMission.handoffs.length) {
    throw new Error("The two lanes did not produce the same travel workflow");
  }
  await Promise.all([focus(left.locator(".mission-bar")), focus(right.locator(".mission-bar"))]);
  await delay(7_000);
  await Promise.all([reveal(left.locator(".itinerary-card")), reveal(right.locator(".itinerary-card"))]);
  await delay(7_000);
  await Promise.all([reveal(left.locator(".trip-grid")), reveal(right.locator(".trip-grid"))]);
  await delay(7_000);
  await Promise.all([
    left.getByRole("button", { name: "Approve offer boundary" }).click(),
    right.getByRole("button", { name: "Approve offer boundary" }).click(),
  ]);
  await Promise.all([
    left.getByRole("heading", { name: "Authority recorded" }).waitFor(),
    right.getByRole("heading", { name: "Authority recorded" }).waitFor(),
  ]);
  await delay(6_000);

  await Promise.all([
    left.getByRole("button", { name: "Agent network" }).click(),
    right.getByRole("button", { name: "Agent network" }).click(),
  ]);
  await Promise.all([reveal(left.locator(".agent-grid")), reveal(right.locator(".agent-grid"))]);
  await delay(8_000);
  await Promise.all([reveal(left.locator(".handoff-panel")), reveal(right.locator(".handoff-panel"))]);
  await delay(10_000);

  await Promise.all([
    left.getByRole("button", { name: /Evidence/ }).click(),
    right.getByRole("button", { name: /Evidence/ }).click(),
  ]);
  await Promise.all([reveal(left.locator(".evidence-metrics")), reveal(right.locator(".evidence-metrics"))]);
  await delay(7_000);
  await Promise.all([reveal(left.locator(".timeline-panel")), reveal(right.locator(".timeline-panel"))]);
  await delay(9_000);

  await Promise.all([
    left.getByRole("button", { name: "Recourse" }).click(),
    right.getByRole("button", { name: "Recourse" }).click(),
  ]);
  await Promise.all([reveal(left.locator(".case-grid")), reveal(right.locator(".case-grid"))]);
  await delay(8_000);
  await Promise.all([
    left.getByRole("button", { name: /Build operator case file/ }).click(),
    right.getByRole("button", { name: /Build operator case file/ }).click(),
  ]);
  await Promise.all([
    left.getByRole("heading", { name: "Traveler vs. installed agent publisher" }).waitFor(),
    right.getByRole("heading", { name: "Traveler vs. installed agent publisher" }).waitFor(),
  ]);
  const [leftCase, rightCase] = await Promise.all([missionView(left), missionView(right)]);
  if ((leftCase.receipts ?? []).length !== 0) throw new Error("The conventional lane leaked a receipt");
  if (rightCase.receipts.length !== 1 || !rightCase.receipts[0].transactionTicket) throw new Error("The Weilliptic lane did not persist its receipt ticket");
  await Promise.all([reveal(left.locator(".case-sequence")), reveal(right.locator(".case-sequence"))]);
  await delay(12_000);
  await Promise.all([reveal(left.locator(".record-contrast")), reveal(right.locator(".record-contrast"))]);
  await delay(13_000);

  await Promise.all([
    left.getByRole("button", { name: /Let the vendor rewrite this log/ }).click(),
    right.getByRole("button", { name: /Let the vendor rewrite this log/ }).click(),
  ]);
  await Promise.all([
    left.getByText("Record rewritten", { exact: true }).waitFor(),
    right.getByText("Tampering exposed: the case no longer matches", { exact: true }).waitFor(),
  ]);
  const [leftAfter, rightAfter] = await Promise.all([missionView(left), missionView(right)]);
  if (!leftAfter.operatorCaseFiles[0]?.rewritten || (leftAfter.receipts ?? []).length !== 0) throw new Error("The conventional rewrite test did not remain receipt-free");
  if (rightAfter.receipts[0]?.tamperVerdict !== "Mismatch" || rightAfter.receipts[0]?.operatorCaseHash === rightAfter.operatorCaseFiles[0]?.currentHash) throw new Error("The Weilliptic receipt did not expose the rewritten case hash");
  await Promise.all([focus(left.locator(".record-contrast")), focus(right.locator(".record-contrast"))]);
  await delay(24_000);
  await Promise.all([reveal(left.locator(".recourse-next").first()), reveal(right.locator(".recourse-next").first())]);
  await delay(8_000);
} finally {
  await Promise.all([left.close(), right.close()]);
  [leftPath, rightPath] = await Promise.all([leftVideo.path(), rightVideo.path()]);
  await Promise.all([leftContext.close(), rightContext.close()]);
  await browser.close();
}

await copyFile(leftPath, path.join(outputDirectory, "vyoma-conventional.webm"));
await copyFile(rightPath, path.join(outputDirectory, "vyoma-weilliptic.webm"));
console.log(JSON.stringify({ outputDirectory, conventional: path.join(outputDirectory, "vyoma-conventional.webm"), weilliptic: path.join(outputDirectory, "vyoma-weilliptic.webm") }, null, 2));
