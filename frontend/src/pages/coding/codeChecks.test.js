// Every problem's extra inputs, on the Python the browser uses: our own
// solution has to be right on all of them, or a right answer would be failed.
import { readdirSync, readFileSync } from "node:fs";
import { loadPyodide } from "pyodide";
import { expect, it } from "vitest";
import { runExample, sameOutput, SETUP } from "./pyExamples";

const DATA = "../backend/data";
const read = (name) => JSON.parse(readFileSync(`${DATA}/${name}`, "utf8"));

it("our solutions pass every small input, and the makers work", async () => {
  const checks = read("code_checks.json");
  const problems = readdirSync(DATA).filter((f) => /^verified_problems.*\.json$/.test(f)).flatMap(read);
  const python = await loadPyodide();
  python.runPython(SETUP);
  const make = python.globals.get("make_input");
  const wrong = [];
  for (const { slug, python_solution: code } of problems) {
    const { small, growth } = checks[slug];
    for (const { input, expected_output: expected } of small) {
      const ran = runExample(python, code, input);
      if (!ran.ok || !sameOutput(ran.stdout, expected)) wrong.push([slug, input, ran.stdout, ran.stderr.slice(-200)]);
    }
    if (growth) for (const n of [2, Math.min(growth.top, 400)]) {
      const ran = runExample(python, code, make(growth.make, n));
      if (!ran.ok || (n > 2 && !ran.stdout.trim())) wrong.push([slug, n, ran.stderr.slice(-200)]);
    }
  }
  expect(wrong).toEqual([]);
}, 120_000);
