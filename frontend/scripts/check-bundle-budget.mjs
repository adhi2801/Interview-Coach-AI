// frontend/scripts/check-bundle-budget.mjs
//
//   node scripts/check-bundle-budget.mjs           # after `npm run build`: fail if any route is over budget
//   node scripts/check-bundle-budget.mjs --update  # rewrite perf-budget.json from this build (+10% headroom)
//
// For every route, the JavaScript a first visit downloads before the page can
// render (the entry chunk, its imports, and the route's own chunks), gzipped.
// Byte counts are deterministic, unlike timings on a shared CI machine, so
// this gate can run on every push; the timing comparison (e2e/baseline.spec.js
// with scripts/compare-baseline.py) is run before a merge on a quiet machine.
import { readFileSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const DIST = new URL("../build/", import.meta.url);
const BUDGET = new URL("../perf-budget.json", import.meta.url);
const { entry, routes } = JSON.parse(readFileSync(new URL("route-chunks.json", DIST), "utf8"));
const gz = (file) => gzipSync(readFileSync(new URL(file, DIST))).length;

const measured = {};
for (const side of Object.keys(routes)) {
  for (const [path, files] of Object.entries(routes[side])) {
    measured[`${side === "in" ? "signed-in" : "signed-out"} ${path}`] = [...new Set([...entry, ...files])].reduce((n, f) => n + gz(f), 0);
  }
}
const kb = (b) => (b / 1024).toFixed(1);

if (process.argv.includes("--update")) {
  const budget = Object.fromEntries(Object.entries(measured).map(([k, v]) => [k, Math.ceil((v * 1.1) / 1024)]));
  writeFileSync(BUDGET, JSON.stringify({ _about: "Max gzipped JS (KiB) per route on a first visit. Raise only with a reason in the commit.", ...budget }, null, 2) + "\n");
  console.log("perf-budget.json updated");
  process.exit(0);
}

const budget = JSON.parse(readFileSync(BUDGET, "utf8"));
let over = 0;
for (const [route, bytes] of Object.entries(measured)) {
  const limit = budget[route];
  const bad = limit == null || bytes / 1024 > limit;
  over += bad;
  console.log(`${bad ? "OVER" : "ok  "}  ${route.padEnd(28)} ${kb(bytes).padStart(7)} KiB  / ${limit ?? "no budget"}`);
}
if (over) {
  console.error(`\n${over} route(s) over budget (or without one). Shrink the code, or raise the budget with a reason.`);
  process.exit(1);
}
