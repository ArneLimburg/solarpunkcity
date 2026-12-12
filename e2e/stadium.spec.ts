import { test, expect } from "./fixtures";
import { modelDrawCalls } from "./helpers";

test("a stadium shows the pitch in a match week and the stage in a concert week", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  const at = { q: 0, r: -6 };
  expect(await modelDrawCalls(page, "Stadium")).toBe(0);
  await page.evaluate((c) => window.__solarpunk?.showStadium(c), at);
  expect(
    await page.evaluate((c) => window.__solarpunk?.getModelCount(c), at),
  ).toBe(1);
  const triangles = await page.evaluate(
    (c) => window.__solarpunk?.getModelTriangleCount(c),
    at,
  );
  expect(triangles).toBeGreaterThan(0);
  expect(triangles).toBeLessThan(19000);
  // only the skin of the week is drawn: at most 3 draw calls for the model
  const one = await modelDrawCalls(page, "Stadium");
  expect(one).toBeGreaterThan(0);
  expect(one).toBeLessThanOrEqual(3);

  // the skins alternate every four weeks (about four seconds), so both show up
  const skin = () =>
    page.evaluate((c) => window.__solarpunk?.getModelSkin(c), at);
  await expect.poll(skin, { timeout: 30_000 }).toBe("pitch");
  await expect.poll(skin, { timeout: 30_000 }).toBe("stage");
  await expect.poll(skin, { timeout: 30_000 }).toBe("pitch");
  expect(errors).toEqual([]);
});
