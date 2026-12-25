// Recounts the ticks in AUDIT.md and rewrites its Counts section:
//   node docs/upgrade/count.mjs
import { readFileSync, writeFileSync } from "node:fs";

const file = new URL("./AUDIT.md", import.meta.url);
const lines = readFileSync(file, "utf8").replace(/\r\n/g, "\n").split("\n");
const total = { x: 0, "~": 0, " ": 0 };
const sections = new Map();
let section = "";
for (const line of lines) {
  if (line.startsWith("## ")) section = line.slice(3).replace(/ \(.*/, "");
  const mark = line.match(/^(?:\d+\.|-) \[([x~ ])\]/)?.[1];
  if (!mark) continue;
  if (!sections.has(section)) sections.set(section, { x: 0, "~": 0, " ": 0 });
  sections.get(section)[mark]++;
  total[mark]++;
}
const all = total.x + total["~"] + total[" "];
const percent = (n) => Math.round((100 * n) / all);
const row = (name, c) => `| ${name} | ${c.x} | ${c["~"]} | ${c[" "]} |`;
const summary = `${total.x} of ${all} are done and ${total["~"]} are in progress: ${percent(total.x)}% done, or ${percent(total.x + total["~"] / 2)}% if half credit is given for items in progress.`;
const from = lines.indexOf("## Counts");
const to = lines.findIndex((l) => l.startsWith("## Done before today"));
lines.splice(from, to - from, "## Counts", "",
  `Counted by \`docs/upgrade/count.mjs\` on the branch \`redesign/lit-desk\` (not live yet). Ticked: built, with a test or a measurement. In progress: part of the item is missing. ${summary} Items differ a lot in size.`, "",
  "| Section | Done | In progress | To do |", "|---|---|---|---|",
  ...[...sections].map(([name, c]) => row(name, c)), row("**All**", total), "");
writeFileSync(file, lines.join("\n"));
console.log(summary);
