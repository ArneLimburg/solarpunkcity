import { test, expect } from "./fixtures";

test("the sea backdrop is two unpickable meshes and costs two draw calls", async ({
  page,
}) => {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  const frames = (count: number) =>
    page.evaluate(
      (n) =>
        new Promise<void>((resolve) => {
          let left = n;
          const tick = () =>
            --left <= 0 ? resolve() : requestAnimationFrame(tick);
          requestAnimationFrame(tick);
        }),
      count,
    );
  const stats = () =>
    page.evaluate(() => window.__solarpunk!.getBackdropStats());

  await frames(2);
  const shown = await stats();
  expect(shown.meshes).toEqual(["sea", "beach"]);
  expect(shown.pickable).toBe(0);

  // the draw calls of the rest of the scene change with the real-time game
  // (e.g. settlers, weather), so each comparison measures back to back and
  // retries until the scene was quiet between the two measurements
  await expect(async () => {
    await page.evaluate(() => window.__solarpunk!.setBackdropVisible(true));
    await frames(2);
    const visible = await stats();
    await page.evaluate(() => window.__solarpunk!.setBackdropVisible(false));
    await frames(2);
    const hidden = await stats();
    expect(visible.drawCalls - hidden.drawCalls).toBe(2);
  }).toPass();

  await page.evaluate(() => window.__solarpunk!.setBackdropVisible(true));
  await expect(async () => {
    await frames(2);
    const first = await stats();
    await page.evaluate(() => window.__solarpunk!.setBackdropVisible(false));
    await frames(2);
    const hidden = await stats();
    await page.evaluate(() => window.__solarpunk!.setBackdropVisible(true));
    await frames(2);
    expect((await stats()).drawCalls).toBe(hidden.drawCalls + 2);
    expect(first.meshes).toEqual(["sea", "beach"]);
  }).toPass();
});
