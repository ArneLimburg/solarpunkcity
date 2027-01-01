import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { selectBuilding, tilePosition } from "./helpers";

const SIZES = [
  { name: "phone", width: 360, height: 740 },
  { name: "desktop", width: 1280, height: 800 },
];

// two pylons out of reach of each other (distance 6) and a tile that is
// within reach of both (distance 3)
const LEFT = { q: -3, r: 2 };
const RIGHT = { q: 3, r: -2 };
const MIDDLE = { q: 0, r: 1 };

const tint = (page: Page) =>
  page.evaluate(() => window.__solarpunk!.getNetworkTintStats());
const preview = (page: Page) =>
  page.evaluate(() => window.__solarpunk!.getCablePreviewStats());

for (const { name, width, height } of SIZES) {
  test(`the pylon tints the networks and previews its cables at ${name} size`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize({ width, height });
    await page.goto("./");
    await page.waitForFunction(() => window.__solarpunk !== undefined);
    await page.evaluate(
      ([left, right]) => {
        window.__solarpunk!.addPylon(left);
        window.__solarpunk!.addPylon(right);
        window.__solarpunk!.addResources({ wood: 4 });
      },
      [LEFT, RIGHT],
    );

    // without the pylon selected nothing is tinted
    expect(await tint(page)).toEqual({ tiles: 0, colors: [], meshes: 0 });

    await selectBuilding(page, "Energy", "Pylon");
    const hide = page.getByRole("button", { name: "Hide building details" });
    if ((await hide.count()) > 0) {
      await hide.click();
    }

    // the camp and the two pylons are three networks in different colors,
    // drawn with one mesh
    await expect
      .poll(async () => (await tint(page)).colors.length)
      .toBeGreaterThanOrEqual(3);
    expect((await tint(page)).meshes).toBe(1);

    // the cables of a pylon on the tile under the ring
    await expect(async () => {
      const { x, y } = await tilePosition(page, MIDDLE);
      await page.mouse.move(x, y, { steps: 5 });
      expect(
        await page.evaluate(() => window.__solarpunk?.getRingTile()),
      ).toEqual(MIDDLE);
    }).toPass({ timeout: 45_000 });
    await expect
      .poll(() => preview(page))
      .toMatchObject({ cables: 2, meshes: 1 });

    // placing it: the construction site joins the networks in the preview
    await expect(async () => {
      const { x, y } = await tilePosition(page, MIDDLE);
      await page.mouse.click(x, y);
      expect(
        await page.evaluate(
          (c) => window.__solarpunk?.getBuildingType(c),
          MIDDLE,
        ),
      ).toBe("Pylon");
    }).toPass({ timeout: 15_000 });
    await expect
      .poll(async () => (await tint(page)).colors, { timeout: 20_000 })
      .toEqual([0]);

    // leaving the build mode removes tint and preview (retried: the key press
    // can be lost while the page is busy rendering)
    await expect(async () => {
      await page.keyboard.press("Escape");
      expect(await tint(page)).toMatchObject({ tiles: 0, meshes: 0 });
    }).toPass({ timeout: 20_000 });
    await expect
      .poll(() => preview(page), { timeout: 20_000 })
      .toEqual({ cables: 0, groundCables: 0, meshes: 0 });
    expect(errors).toEqual([]);
  });
}
