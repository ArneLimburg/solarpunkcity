import { expect, test } from "vitest";
import {
  getLoadingPercent,
  runInSlices,
  type LoadingStep,
} from "../../src/view/loading";

test("the steps lead from 20 to 100 percent and never fall", () => {
  const steps: LoadingStep[] = [
    { step: "scene" },
    ...[0, 1, 2, 3, 4].map((placed) => ({
      step: "buildings" as const,
      placed,
      total: 4,
    })),
    { step: "residents" },
    { step: "drawn" },
  ];
  const percents = steps.map(getLoadingPercent);
  expect(percents).toEqual([20, 20, 38, 55, 73, 90, 95, 100]);
  expect([...percents].sort((a, b) => a - b)).toEqual(percents);
});

test("the buildings share the range in proportion to their number", () => {
  const at = (placed: number, total: number) =>
    getLoadingPercent({ step: "buildings", placed, total });
  expect(at(5, 10)).toBe(55);
  expect(at(50, 100)).toBe(55);
  // more placed than counted and negative values stay in the range
  expect(at(12, 10)).toBe(90);
  expect(at(-1, 10)).toBe(20);
});

test("without buildings the range is passed at once", () => {
  expect(getLoadingPercent({ step: "buildings", placed: 0, total: 0 })).toBe(
    90,
  );
});

function slicing(budget: number, cancelAfterSlices = Infinity) {
  let time = 0;
  const log: string[] = [];
  let slices = 0;
  return {
    log,
    options: {
      budget,
      now: () => time,
      pause: async () => {
        log.push("pause");
      },
      onSlice: (done: number) => {
        slices += 1;
        log.push(`slice ${done}`);
      },
      isCancelled: () => slices >= cancelAfterSlices,
    },
    // every item takes 10 ms
    work: (item: number) => {
      time += 10;
      log.push(`item ${item}`);
    },
  };
}

test("a list is processed completely and in order, paused when the budget is used up", async () => {
  const run = slicing(25);
  const finished = await runInSlices([1, 2, 3, 4, 5], run.work, run.options);
  expect(finished).toBe(true);
  expect(run.log).toEqual([
    "item 1",
    "item 2",
    "item 3",
    "slice 3",
    "pause",
    "item 4",
    "item 5",
    "slice 5",
  ]);
});

test("every slice works on at least one item", async () => {
  const run = slicing(0);
  await runInSlices([1, 2], run.work, run.options);
  expect(run.log).toEqual(["item 1", "slice 1", "pause", "item 2", "slice 2"]);
});

test("an empty list is done at once", async () => {
  const run = slicing(25);
  expect(await runInSlices([], run.work, run.options)).toBe(true);
  expect(run.log).toEqual([]);
});

test("a cancelled run stops after the current slice", async () => {
  const run = slicing(0, 2);
  const finished = await runInSlices([1, 2, 3, 4], run.work, run.options);
  expect(finished).toBe(false);
  expect(run.log).toEqual([
    "item 1",
    "slice 1",
    "pause",
    "item 2",
    "slice 2",
    "pause",
  ]);
});

test("a run cancelled in its last slice is no success", async () => {
  const run = slicing(100, 1);
  expect(await runInSlices([1, 2], run.work, run.options)).toBe(false);
});
