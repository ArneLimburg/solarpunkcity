import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import {
  finishConstruction,
  grantWood,
  keepFed,
  tilePosition,
} from "./helpers";

// between the 320 px wide panels at the left and the right of the 800x600 viewport
const highRise = { q: -1, r: 0 };

async function select(page: Page) {
  const { x, y } = await tilePosition(page, highRise);
  await page.mouse.move(x, y);
  await page.mouse.click(x, y);
  await expect(page.getByTestId("building-info")).toBeVisible();
}

const labels = (page: Page) =>
  page.evaluate(() => window.__solarpunk!.getProgressLabels());

test("a house with two facilities under construction shows a label at each wing", async ({
  page,
}) => {
  test.setTimeout(360_000);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await grantWood(page);
  await keepFed(page);
  await page.evaluate((c) => {
    const hooks = window.__solarpunk!;
    hooks.unlockAll();
    hooks.addResources({ planks: 200, concrete: 200, steel: 50 });
    hooks.addConstructionSite("HighRise", c);
    hooks.showSettlers(0);
  }, highRise);
  await finishConstruction(page);
  await page.evaluate((c) => {
    const hooks = window.__solarpunk!;
    hooks.startExtension(c, "Supermarket", 5);
    hooks.startExtension(c, "Club", 0);
  }, highRise);
  await expect
    .poll(() => page.evaluate(() => window.__solarpunk!.getBarriers().length))
    .toBe(2);
  await select(page);
  await expect.poll(async () => (await labels(page)).length).toBe(2);

  // every label stands in front of the boards of its own wing
  const boards = await page.evaluate(() => window.__solarpunk!.getBarriers());
  const shown = await labels(page);
  const near = (
    a: { x: number; z: number },
    b: { x: number; z: number },
  ): number => Math.hypot(a.x - b.x, a.z - b.z);
  for (const board of boards) {
    const distances = shown.map((label) => near(label, board));
    expect(Math.min(...distances)).toBeLessThan(0.5);
  }
  expect(near(shown[0], shown[1])).toBeGreaterThan(0.5);
  for (const { text } of shown) {
    expect(text).toMatch(/^\d+%$/);
  }

  // cancelling one facility removes its label only
  const cancelled = await page.evaluate(
    (c) => window.__solarpunk!.cancelExtension(c, "Supermarket"),
    highRise,
  );
  expect(cancelled).toBe(true);
  await expect.poll(async () => (await labels(page)).length).toBe(1);
});

test("a construction site shows one label and closing the panel hides it", async ({
  page,
}) => {
  test.setTimeout(360_000);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await page.evaluate((c) => {
    const hooks = window.__solarpunk!;
    hooks.unlockAll();
    hooks.addResources({ planks: 200, concrete: 200, steel: 50 });
    hooks.addConstructionSite("HighRise", c);
    hooks.showSettlers(0);
  }, highRise);
  await select(page);
  await expect.poll(async () => (await labels(page)).length).toBe(1);
  await page.getByRole("button", { name: "Close building info" }).click();
  await expect.poll(async () => (await labels(page)).length).toBe(0);
});
