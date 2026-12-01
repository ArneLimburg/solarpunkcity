import { test, expect } from "./fixtures";

test("a stadium shows the pitch in a match week and the stage in a concert week", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  const at = { q: 0, r: -6 };
  const drawCalls = async () =>
    page.evaluate(async () => {
      for (let i = 0; i < 2; i++) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      return window.__solarpunk!.getBackdropStats().drawCalls;
    });
  const before = await drawCalls();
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
  expect((await drawCalls()) - before).toBeLessThanOrEqual(3);

  // the weeks alternate every second, so both skins show up
  const skin = () =>
    page.evaluate((c) => window.__solarpunk?.getModelSkin(c), at);
  await expect.poll(skin, { timeout: 30_000 }).toBe("pitch");
  await expect.poll(skin, { timeout: 30_000 }).toBe("stage");
  await expect.poll(skin, { timeout: 30_000 }).toBe("pitch");
  expect(errors).toEqual([]);
});
