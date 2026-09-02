#!/usr/bin/env node

import { copyFile, mkdir } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const repositoryRoot = path.resolve(scriptDirectory, "../..");
const outputDirectory = path.resolve(process.argv[2] ?? path.join(repositoryRoot, "outputs", "videos", "vyoma-challenged-booking-2026-09-01"));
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
    .recording-focus {
      outline: 3px solid #45b9b0 !important;
      outline-offset: 3px !important;
      transition: outline-color 220ms ease !important;
    }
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
  await delay(900);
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

async function prepareCase(page, baseUrl) {
  await page.goto(baseUrl, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /Plan this trip/ }).click();
  await page.getByRole("heading", { name: "The cheapest resilient trip" }).waitFor();
  await page.getByRole("button", { name: "Approve offer boundary" }).click();
  await page.getByRole("heading", { name: "Authority recorded" }).waitFor();
  await page.getByRole("button", { name: "Recourse" }).click();
  await page.getByRole("button", { name: /Build operator case file/ }).click();
  await page.getByRole("heading", { name: "Traveler vs. installed agent publisher" }).waitFor();
  return { url: page.url(), mission: await missionView(page) };
}

await mkdir(outputDirectory, { recursive: true });
const rawDirectory = path.join(outputDirectory, "raw");
await mkdir(rawDirectory, { recursive: true });

const browser = await chromium.launch({ executablePath: chromeExecutable, headless: true, args: ["--hide-scrollbars", "--disable-infobars", "--font-render-hinting=none"] });
let leftPath;
let rightPath;

try {
  // Prepare the identical travel workflow before recording. The film can then
  // open directly on the challenged booking, matching the evidence-first Apta cut.
  const setupLeftContext = await browser.newContext({ viewport: { width: 960, height: 1034 }, colorScheme: "light" });
  const setupRightContext = await browser.newContext({ viewport: { width: 960, height: 1034 }, colorScheme: "light" });
  const setupLeft = await setupLeftContext.newPage();
  const setupRight = await setupRightContext.newPage();
  setupLeft.setDefaultTimeout(90_000);
  setupRight.setDefaultTimeout(90_000);
  const [preparedLeft, preparedRight] = await Promise.all([
    prepareCase(setupLeft, leftUrl),
    prepareCase(setupRight, rightUrl),
  ]);

  if (preparedLeft.mission.plan.cost.trueCostCents !== preparedRight.mission.plan.cost.trueCostCents
    || preparedLeft.mission.tasks.length !== preparedRight.mission.tasks.length
    || preparedLeft.mission.handoffs.length !== preparedRight.mission.handoffs.length) {
    throw new Error("The two lanes did not produce the same travel workflow");
  }
  if ((preparedLeft.mission.receipts ?? []).length !== 0) {
    throw new Error("The conventional lane leaked a receipt");
  }
  const initialReceipt = preparedRight.mission.receipts[0];
  if (preparedRight.mission.receipts.length !== 1
    || !initialReceipt?.transactionTicket
    || initialReceipt.chainStatus !== "Finalized"
    || !(initialReceipt.blockHeight > 0)) {
    throw new Error("The Weilliptic lane did not persist a finalized receipt");
  }
  if (!initialReceipt.tcrypt?.fields?.length
    || !initialReceipt.tcrypt.fields.every((field) => field.roundtripVerified)) {
    throw new Error("The Weilliptic lane did not complete the TCrypt round trip");
  }
  if (initialReceipt.cerebrum?.status !== "Pending") {
    throw new Error("The Weilliptic lane did not stop at the traveler remedy boundary");
  }
  await Promise.all([setupLeftContext.close(), setupRightContext.close()]);

  const videoOptions = { dir: rawDirectory, size: { width: 960, height: 1034 } };
  const leftContext = await browser.newContext({ viewport: { width: 960, height: 1034 }, recordVideo: videoOptions, colorScheme: "light" });
  const rightContext = await browser.newContext({ viewport: { width: 960, height: 1034 }, recordVideo: videoOptions, colorScheme: "light" });
  const left = await leftContext.newPage();
  const right = await rightContext.newPage();
  left.setDefaultTimeout(90_000);
  right.setDefaultTimeout(90_000);
  const leftVideo = left.video();
  const rightVideo = right.video();

  try {
    await Promise.all([
      left.goto(preparedLeft.url, { waitUntil: "networkidle" }),
      right.goto(preparedRight.url, { waitUntil: "networkidle" }),
    ]);
    await Promise.all([installRecordingStyles(left), installRecordingStyles(right)]);
    await Promise.all([
      left.getByRole("button", { name: "Recourse" }).click(),
      right.getByRole("button", { name: "Recourse" }).click(),
    ]);
    await Promise.all([
      left.getByRole("heading", { name: "Traveler vs. installed agent publisher" }).waitFor(),
      right.getByRole("heading", { name: "Traveler vs. installed agent publisher" }).waitFor(),
    ]);

    await Promise.all([reveal(left.locator(".recourse-head")), reveal(right.locator(".recourse-head"))]);
    await delay(14_000);
    await Promise.all([reveal(left.locator(".case-sequence")), reveal(right.locator(".case-sequence"))]);
    await delay(18_000);
    await Promise.all([reveal(left.locator(".record-contrast")), reveal(right.locator(".record-contrast"))]);
    await delay(22_000);
    await Promise.all([reveal(left.locator(".recourse-next").first()), reveal(right.locator(".recourse-next").first())]);
    await delay(15_000);

    await right.getByRole("button", { name: "Void this ticket →" }).click();
    await right.getByText(/Your void instruction has been recorded/).waitFor();
    const rightAuthorized = await missionView(right);
    if (rightAuthorized.receipts[0]?.cerebrum?.status !== "Done") {
      throw new Error("The traveler remedy decision did not resume the protected workflow");
    }
    await Promise.all([focus(left.locator(".recourse-next").first()), focus(right.locator(".recourse-next").first())]);
    await delay(14_000);

    await Promise.all([reveal(left.locator(".record-contrast")), reveal(right.locator(".record-contrast"))]);
    await delay(11_000);
    await Promise.all([
      left.getByRole("button", { name: /Let the vendor rewrite this log/ }).click(),
      right.getByRole("button", { name: /Let the vendor rewrite this log/ }).click(),
    ]);
    await Promise.all([
      left.getByText("Record rewritten", { exact: true }).waitFor(),
      right.getByText("Tampering exposed: the case no longer matches", { exact: true }).waitFor(),
    ]);
    const [leftAfter, rightAfter] = await Promise.all([missionView(left), missionView(right)]);
    if (!leftAfter.operatorCaseFiles[0]?.rewritten || (leftAfter.receipts ?? []).length !== 0) {
      throw new Error("The conventional rewrite test did not remain receipt-free");
    }
    if (rightAfter.receipts[0]?.tamperVerdict !== "Mismatch"
      || rightAfter.receipts[0]?.operatorCaseHash === rightAfter.operatorCaseFiles[0]?.currentHash) {
      throw new Error("The Weilliptic receipt did not expose the rewritten case hash");
    }
    await Promise.all([focus(left.locator(".record-contrast")), focus(right.locator(".record-contrast"))]);
    await delay(31_000);
  } finally {
    await Promise.all([left.close(), right.close()]);
    [leftPath, rightPath] = await Promise.all([leftVideo.path(), rightVideo.path()]);
    await Promise.all([leftContext.close(), rightContext.close()]);
  }
} finally {
  await browser.close();
}

await copyFile(leftPath, path.join(outputDirectory, "vyoma-conventional.webm"));
await copyFile(rightPath, path.join(outputDirectory, "vyoma-weilliptic.webm"));
console.log(JSON.stringify({
  outputDirectory,
  conventional: path.join(outputDirectory, "vyoma-conventional.webm"),
  weilliptic: path.join(outputDirectory, "vyoma-weilliptic.webm"),
}, null, 2));
