import { expect, it } from "vitest";
import { ANY, countBy, narrow } from "./problemFilters";

const ALL = [
  { id: 1, title: "Merge maintenance windows", difficulty: 5, topics: ["arrays", "intervals"] },
  { id: 2, title: "Best revenue streak", difficulty: 3, topics: ["arrays"] },
  { id: 3, title: "Route planner", difficulty: 8, topics: ["Graphs & BFS"] },
];
const done = { 2: { solved: true }, 3: { solved: false } };
const ids = (filters) => narrow(ALL, { ...ANY, ...filters }, done).map((p) => p.id);

it("narrows by words in any order, topic, level and what is left", () => {
  expect(ids({})).toEqual([2, 1, 3]);
  expect(ids({ text: "windows merge" })).toEqual([1]);
  expect(ids({ topic: "Arrays" })).toEqual([2, 1]);
  expect(ids({ level: "hard" })).toEqual([3]);
  expect(ids({ unsolved: true })).toEqual([1, 3]); // tried is not solved
});

it("counts what each option would leave, and keeps the chosen one", () => {
  expect(countBy(ALL, ANY, done, "topic")).toEqual([["Arrays", 2], ["BFS", 1], ["Graphs", 1], ["Intervals", 1]]);
  expect(countBy(ALL, { ...ANY, topic: "Arrays" }, done, "level")).toEqual([["easy", 1], ["medium", 1]]);
  expect(countBy(ALL, { ...ANY, topic: "Graphs", level: "easy" }, done, "topic")).toEqual([["Arrays", 1], ["Graphs", 0]]);
});
