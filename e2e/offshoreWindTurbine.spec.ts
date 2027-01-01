import { test, expect } from "./fixtures";
import { selectBuilding, tilePosition } from "./helpers";

test("two turbines and a pylon on the coast show their sea cables in one mesh", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await page.evaluate(() => {
    window.__solarpunk!.addPylon({ q: -15, r: 29 });
    window.__solarpunk!.addOffshoreWindTurbine({ q: -18, r: 36 });
    window.__solarpunk!.addOffshoreWindTurbine({ q: -20, r: 40 });
  });
  await expect
    .poll(() => page.evaluate(() => window.__solarpunk!.getSeaCableStats()))
    .toEqual({ cables: 2, groundCables: 0, meshes: 1 });
  expect(errors).toEqual([]);
});

test("two offshore wind turbines turn their rotors and show their sea cable; tapping one opens its panel", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  // tiles in the middle of the sea, where the camera can reach them
  const first = { q: -30, r: 60 };
  const second = { q: -26, r: 60 };
  const cables = () =>
    page.evaluate(() => window.__solarpunk!.getSeaCableStats());
  expect(await cables()).toEqual({
    cables: 0,
    groundCables: 0,
    meshes: 0,
  });

  await page.evaluate(
    ([a, b]) => {
      window.__solarpunk!.addOffshoreWindTurbine(a);
      window.__solarpunk!.addOffshoreWindTurbine(b);
    },
    [first, second],
  );
  await expect.poll(cables).toEqual({ cables: 1, groundCables: 0, meshes: 1 });

  const matrix = (tile: typeof first) =>
    page.evaluate((c) => window.__solarpunk?.getRotorMatrix(c), tile);
  for (const tile of [first, second]) {
    const before = await matrix(tile);
    expect(before).toHaveLength(16);
    // 8 turns per minute: a visible change within a few seconds
    await expect
      .poll(async () => (await matrix(tile))?.join(), { timeout: 30_000 })
      .not.toBe(before?.join());
  }

  // the camera target reaches the tile before it is tapped
  await page.evaluate((c) => window.__solarpunk!.setCameraTarget(c), first);
  const center = {
    x: Math.sqrt(3) * (first.q + first.r / 2),
    z: 1.5 * first.r,
  };
  await expect
    .poll(async () => {
      const target = await page.evaluate(() =>
        window.__solarpunk!.getCameraTarget(),
      );
      return Math.hypot(target.x - center.x, target.z - center.z);
    })
    .toBeLessThan(1);
  await expect(async () => {
    await page.keyboard.press("Escape");
    const { x, y } = await tilePosition(page, first);
    await page.mouse.move(x + 2, y, { steps: 5 });
    await page.mouse.move(x, y, { steps: 5 });
    await page.mouse.click(x, y);
    await expect(page.getByTestId("building-info")).toBeVisible({
      timeout: 3_000,
    });
  }).toPass({ timeout: 60_000 });

  // planning a pylon between the turbines previews its sea cables
  const middle = { q: -28, r: 60 };
  await page.evaluate(() => {
    window.__solarpunk!.addPylon({ q: 0, r: 0 });
    window.__solarpunk!.addResources({ wood: 4 });
  });
  await page.keyboard.press("Escape");
  await selectBuilding(page, "Energy", "Pylon");
  const hide = page.getByRole("button", { name: "Hide building details" });
  if ((await hide.count()) > 0) {
    await hide.click();
  }
  await expect(async () => {
    const { x, y } = await tilePosition(page, middle);
    await page.mouse.move(x + 2, y, { steps: 5 });
    await page.mouse.move(x, y, { steps: 5 });
    expect(
      await page.evaluate(() => window.__solarpunk?.getRingTile()),
    ).toEqual(middle);
  }).toPass({ timeout: 45_000 });
  await expect
    .poll(() =>
      page.evaluate(() => window.__solarpunk!.getSeaCablePreviewStats()),
    )
    .toEqual({ cables: 2, groundCables: 0, meshes: 1 });
  expect(errors).toEqual([]);
});
