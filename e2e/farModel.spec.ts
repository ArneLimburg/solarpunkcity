import { test, expect } from "./fixtures";

test("a building shows its full model at distance 30 and its far model at 90", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  const garden = { q: -2, r: 3 };
  await page.evaluate((c) => window.__solarpunk!.addCommunityGarden(c), garden);
  await page.evaluate((c) => window.__solarpunk!.setCameraTarget(c), garden);
  const lod = () =>
    page.evaluate((c) => window.__solarpunk!.getModelLod(c), garden);

  await page.evaluate(() => window.__solarpunk!.setCameraRadius(30));
  await expect.poll(lod).toBe("full");

  // set the distance again on every attempt (the camera may be moved by the
  // game or the load of a shared runner may delay the level switch)
  await expect
    .poll(
      async () => {
        await page.evaluate(() => window.__solarpunk!.setCameraRadius(90));
        return lod();
      },
      { timeout: 30_000 },
    )
    .toBe("far");

  // set the distance again on every attempt, so that a camera that was
  // moved in the meantime cannot keep the far level
  await expect
    .poll(
      async () => {
        await page.evaluate(() => window.__solarpunk!.setCameraRadius(30));
        return lod();
      },
      { timeout: 30_000 },
    )
    .toBe("full");
  expect(errors).toEqual([]);
});
