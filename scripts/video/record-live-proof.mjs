#!/usr/bin/env node

import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { chromium } from "playwright-core";
import { resolvePublicReceipt } from "./public-receipt-client.mjs";

function option(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

const outputDirectory = path.resolve(option("--output") ?? "outputs/videos/vyoma-live-proof-2026-09-02");
const phase = option("--phase") ?? "execution";
const baseUrl = process.env.VYOMA_PROOF_URL ?? "http://localhost:4461";
const auditorContractId = process.env.WEILLIPTIC_AUDITOR_CONTRACT_ID
  ?? "aaaaaa4rintgvrrdsjkz4funp535bni4k4oiapl4fdkekimmal5zxmmu6y";
const sentinelUrl = process.env.WEILLIPTIC_SENTINEL_URL ?? "https://sentinel.weilliptic.ai";
const chromeExecutable = process.env.CHROME_EXECUTABLE ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const metadataPath = path.join(outputDirectory, "proof-metadata.json");
const delay = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

async function installRecordingLayer(page) {
  await page.addStyleTag({ content: `
    html { scroll-behavior: smooth !important; }
    * { scrollbar-width: none !important; }
    *::-webkit-scrollbar { display: none !important; }
    .proof-focus { outline: 3px solid #22a59d !important; outline-offset: 4px !important; }
    #proof-cursor {
      background: #10202b;
      border: 3px solid white;
      border-radius: 999px;
      box-shadow: 0 3px 12px #0005;
      height: 17px;
      left: 0;
      pointer-events: none;
      position: fixed;
      top: 0;
      transform: translate(-40px, -40px);
      transition: transform 520ms cubic-bezier(.2,.8,.2,1);
      width: 17px;
      z-index: 2147483647;
    }
    #proof-cursor.clicking { background: #e46f35; transform-origin: center; }
  ` });
  await page.evaluate(() => {
    const cursor = document.createElement("div");
    cursor.id = "proof-cursor";
    document.body.append(cursor);
  });
}

async function pointTo(locator) {
  await locator.scrollIntoViewIfNeeded();
  await delay(500);
  await locator.evaluate((element) => {
    document.querySelectorAll(".proof-focus").forEach((item) => item.classList.remove("proof-focus"));
    element.classList.add("proof-focus");
    const box = element.getBoundingClientRect();
    const cursor = document.querySelector("#proof-cursor");
    if (cursor) {
      cursor.classList.remove("clicking");
      cursor.style.transform = `translate(${Math.round(box.x + box.width / 2)}px, ${Math.round(box.y + box.height / 2)}px)`;
    }
  });
  await delay(650);
}

async function click(locator) {
  await pointTo(locator);
  await locator.evaluate(() => document.querySelector("#proof-cursor")?.classList.add("clicking"));
  await locator.click({ force: true });
  await delay(220);
}

async function clickAndWaitForApi(page, locator, pathnameSuffix) {
  const responsePromise = page.waitForResponse((response) => (
    response.request().method() === "POST"
    && new URL(response.url()).pathname.endsWith(pathnameSuffix)
  ));
  await click(locator);
  const response = await responsePromise;
  if (!response.ok()) throw new Error(`api_action_failed_${response.status()}`);
}

async function missionView(page) {
  return page.evaluate(async () => {
    const missionId = new URLSearchParams(location.search).get("mission");
    if (!missionId) throw new Error("mission_query_missing");
    const response = await fetch(`/api/missions/${missionId}`);
    if (!response.ok) throw new Error(`mission_read_failed_${response.status}`);
    return response.json();
  });
}

async function resolveWithRetry(receipt) {
  let failure;
  for (let attempt = 0; attempt < 12; attempt += 1) {
    try {
      return await resolvePublicReceipt({ receipt, auditorContractId, sentinelUrl });
    } catch (error) {
      failure = error;
      await delay(1_000);
    }
  }
  throw failure;
}

await mkdir(outputDirectory, { recursive: true });
const rawDirectory = path.join(outputDirectory, "raw");
await mkdir(rawDirectory, { recursive: true });
const browser = await chromium.launch({
  executablePath: chromeExecutable,
  headless: true,
  args: ["--hide-scrollbars", "--disable-infobars", "--font-render-hinting=none"],
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 810 },
  recordVideo: { dir: rawDirectory, size: { width: 1440, height: 810 } },
  colorScheme: "light",
});
const page = await context.newPage();
page.setDefaultTimeout(120_000);
const video = page.video();
let finalPath;

try {
  if (phase === "execution") {
    await page.goto(baseUrl, { waitUntil: "networkidle" });
    await installRecordingLayer(page);
    await delay(4_000);
    await click(page.getByRole("button", { name: /Plan this trip/ }));
    await page.getByRole("heading", { name: "The cheapest resilient trip" }).waitFor();
    await delay(5_000);

    await click(page.getByRole("button", { name: "Agent network" }));
    await page.getByRole("heading", { name: /Twelve specialists/ }).waitFor();
    await pointTo(page.locator(".agent-grid"));
    await delay(8_000);
    await pointTo(page.locator(".handoff-panel"));
    await delay(8_000);

    await page.reload({ waitUntil: "networkidle" });
    await installRecordingLayer(page);
    await page.getByRole("heading", { name: "The cheapest resilient trip" }).waitFor();
    await pointTo(page.locator(".mission-bar"));
    await delay(6_000);

    await clickAndWaitForApi(page, page.getByRole("button", { name: "Approve offer boundary" }), "/approve");
    await page.getByRole("heading", { name: "Authority recorded" }).waitFor();
    await delay(4_000);
    await click(page.getByRole("button", { name: "Recourse" }));
    await page.getByRole("heading", { name: "When the traveler and agent maker disagree" }).waitFor();
    await delay(1_000);
    await clickAndWaitForApi(page, page.getByRole("button", { name: /Build operator case file/ }), "/incidents");
    await page.getByRole("heading", { name: "Traveler vs. installed agent publisher" }).waitFor();
    await pointTo(page.locator(".record-contrast"));

    const mission = await missionView(page);
    const incident = mission.incidents.find((item) => item.kind === "installed_agent_intent_drift");
    const receipt = mission.receipts.find((item) => item.incidentId === incident?.id);
    const caseFile = mission.operatorCaseFiles.find((item) => item.incidentId === incident?.id);
    if (!incident || !receipt || !caseFile) throw new Error("receipt_case_not_created");
    if (mission.tasks.length < 8 || mission.handoffs.length < 6) throw new Error("agent_execution_incomplete");
    if (receipt.chainStatus !== "Finalized" || receipt.operatorCaseHash !== caseFile.currentHash) {
      throw new Error("receipt_not_finalized_or_case_mismatch");
    }
    if (!receipt.tcrypt?.fields?.every((field) => field.roundtripVerified)) throw new Error("tcrypt_roundtrip_incomplete");
    if (receipt.cerebrum?.status !== "Pending") throw new Error("cerebrum_checkpoint_missing");
    const publicProof = await resolveWithRetry(receipt);
    if (publicProof.envelope.subject_hash !== receipt.subjectHash) throw new Error("public_subject_mismatch");

    await writeFile(metadataPath, JSON.stringify({
      application: "Vyoma",
      baseUrl,
      missionId: mission.mission.id,
      incidentId: incident.id,
      auditorContractId,
      sentinelUrl,
      explorerTransactionId: publicProof.transaction.txn_id,
      applicationReceiptTicket: receipt.transactionTicket,
      receiptBlock: receipt.blockHeight,
      receiptBatch: receipt.batchId,
    }, null, 2));
    await delay(15_000);
  } else if (phase === "tamper") {
    const metadata = JSON.parse(await readFile(metadataPath, "utf8"));
    await page.goto(`${baseUrl}/?mission=${metadata.missionId}`, { waitUntil: "networkidle" });
    await installRecordingLayer(page);
    await click(page.getByRole("button", { name: "Recourse" }));
    await page.getByRole("heading", { name: "Traveler vs. installed agent publisher" }).waitFor();
    await pointTo(page.locator(".record-contrast"));
    await delay(6_000);
    await clickAndWaitForApi(page, page.getByRole("button", { name: /Let the vendor rewrite this log/ }), "/incidents/rewrite");
    await page.getByText("Tampering exposed: the case no longer matches", { exact: true }).waitFor();
    const mission = await missionView(page);
    const receipt = mission.receipts.find((item) => item.incidentId === metadata.incidentId);
    const caseFile = mission.operatorCaseFiles.find((item) => item.incidentId === metadata.incidentId);
    if (receipt?.tamperVerdict !== "Mismatch" || receipt.operatorCaseHash === caseFile?.currentHash) {
      throw new Error("tamper_mismatch_not_detected");
    }
    await pointTo(page.locator(".record-contrast"));
    await delay(15_000);
  } else {
    throw new Error("phase_must_be_execution_or_tamper");
  }
} finally {
  await page.close();
  await context.close();
  finalPath = await video.path();
  await browser.close();
}

const segmentName = phase === "execution" ? "vyoma-live-execution.webm" : "vyoma-live-tamper.webm";
await copyFile(finalPath, path.join(outputDirectory, segmentName));
console.log(JSON.stringify({ phase, segment: path.join(outputDirectory, segmentName), metadataPath }, null, 2));
