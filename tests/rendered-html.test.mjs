import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";

async function filesUnder(url) {
  const entries = await readdir(url, { withFileTypes: true });
  const nested = await Promise.all(entries.map((entry) => {
    const child = new URL(entry.name + (entry.isDirectory() ? "/" : ""), url);
    return entry.isDirectory() ? filesUnder(child) : [child];
  }));
  return nested.flat();
}

test("production output contains Vyoma and its purchase boundaries", async () => {
  const roots = [new URL("../dist/client/", import.meta.url), new URL("../dist/server/", import.meta.url)];
  const files = (await Promise.all(roots.map(filesUnder))).flat().filter((file) => /\.(js|json)$/.test(file.pathname));
  const output = (await Promise.all(files.map((file) => readFile(file, "utf8")))).join("\n");
  assert.match(output, /Every fare has/);
  assert.match(output, /True trip cost/);
  assert.match(output, /Agent network/);
  assert.match(output, /Evidence workbench/);
  assert.match(output, /api\/missions\/\$\{.*mission\.mission\.id.*\}\/revalidate/);
  assert.match(output, /api\/stripe\/webhook/);
  assert.doesNotMatch(output, /Your site is taking shape|react-loading-skeleton/);
});
