#!/usr/bin/env node

import process from "node:process";

const conventionalUrl = process.env.VYOMA_CONVENTIONAL_URL ?? "http://localhost:4420";
const weillipticUrl = process.env.VYOMA_WEILLIPTIC_URL ?? "http://localhost:4421";

async function get(base, path) {
  const response = await fetch(`${base}${path}`);
  const body = await response.json();
  if (!response.ok) throw new Error(`${base}${path} returned HTTP ${response.status}`);
  return body;
}

const [left, right] = await Promise.all([
  get(conventionalUrl, "/api/preflight"),
  get(weillipticUrl, "/api/preflight"),
]);

if (left.database !== "ready" || right.database !== "ready") throw new Error("Both D1-backed applications must be ready");
if (left.weilliptic === "configured") throw new Error("The conventional lane must not have a Weilliptic wallet");
if (right.weilliptic !== "configured") throw new Error("The receipt-backed lane must use the designated Weilliptic wallet");

console.log(JSON.stringify({
  result: "PASS",
  conventional: { url: conventionalUrl, database: left.database, weilliptic: left.weilliptic },
  weilliptic: { url: weillipticUrl, database: right.database, weilliptic: right.weilliptic },
}, null, 2));
