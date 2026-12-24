// The landing page says its study paths are the product's own. Hold it to that.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { KNOWLEDGE_CATEGORIES } from "./content";
import { NEEDS, layoutPath, studyPath } from "./topicGraph";

const seed = readFileSync("../backend/scripts/seed_topics.py", "utf8");
const SEEDED = { "ML Basics": "machine_learning_basics", CNNs: "cnn", RNNs: "rnn", Transformers: "transformer_architecture" };
const id = (name) => SEEDED[name] ?? name.replace("&", "and").replace(/[ -]/g, "_").toLowerCase();

describe("landing topic graph", () => {
  it("has the same topics as the seeded graph", () => {
    const seeded = [...seed.matchAll(/"name": "(\w+)"/g)].map((m) => m[1]).sort();
    expect(KNOWLEDGE_CATEGORIES.flatMap((c) => c.nodes.map((n) => id(n.name))).sort()).toEqual(seeded);
  });
  it("has the same links as the seeded graph", () => {
    const block = seed.slice(seed.indexOf("PREREQUISITES = {"), seed.indexOf("def seed_topics"));
    const seeded = Object.fromEntries([...block.matchAll(/"(\w+)": \[([^\]]*)\]/g)].map(([, t, list]) => [t, [...list.matchAll(/"(\w+)"/g)].map((m) => m[1])]));
    expect(Object.fromEntries(Object.entries(NEEDS).map(([t, needs]) => [id(t), needs.map(id)]))).toEqual(seeded);
  });
  it("puts every topic after what it needs, and draws needs lower down", () => {
    for (const topic of Object.keys(NEEDS)) {
      const path = studyPath(topic);
      expect(path.at(-1)).toBe(topic);
      expect(new Set(path).size).toBe(path.length);
      path.forEach((t, i) => (NEEDS[t] ?? []).forEach((n) => expect(path.indexOf(n)).toBeLessThan(i)));
      layoutPath(topic).links.forEach((l) => expect(l.to.row).toBeGreaterThan(l.from.row));
    }
  });
});
