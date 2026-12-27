import { expect, test } from "vitest";
import {
  ROUTE_BUDGET_MS,
  planWithinBudget,
} from "../../../src/view/walking/routeQueue";

function setup(cost: number, count: number) {
  let time = 0;
  const queue = Array.from({ length: count }, (_, i) => i);
  const planned: number[] = [];
  const plan = (item: number) => {
    planned.push(item);
    time += cost;
  };
  return { queue, planned, plan, now: () => time };
}

test("planning stops after 4 ms and the rest keeps its order", () => {
  const { queue, planned, plan, now } = setup(1.5, 10);
  planWithinBudget(queue, plan, now);
  expect(ROUTE_BUDGET_MS).toBe(4);
  expect(planned).toEqual([0, 1, 2]);
  expect(queue).toEqual([3, 4, 5, 6, 7, 8, 9]);
});

test("at least one route is planned per frame", () => {
  const { queue, planned, plan, now } = setup(50, 3);
  planWithinBudget(queue, plan, now);
  expect(planned).toEqual([0]);
  expect(queue).toEqual([1, 2]);
});

test("every waiting settler gets a route in queue order", () => {
  const { queue, planned, plan, now } = setup(1.5, 10);
  let frames = 0;
  while (queue.length > 0) {
    planWithinBudget(queue, plan, now);
    frames++;
  }
  expect(planned).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  expect(frames).toBe(4);
  // an empty queue plans nothing
  planWithinBudget(queue, plan, now);
  expect(planned).toHaveLength(10);
});
