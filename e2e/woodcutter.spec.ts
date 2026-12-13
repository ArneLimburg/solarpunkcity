import { test, expect } from "./fixtures";
import {
  buildingAt,
  finishConstruction,
  openCategory,
  selectBuilding,
  tilePosition,
} from "./helpers";

test("the menu offers the woodcutter under Production and its wood reaches the storage", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await openCategory(page, "Production");
  await expect(
    page.getByRole("button", { name: "Woodcutter's hut", exact: true }),
  ).toBeVisible();
  const place = async (
    label: string,
    category: string,
    tile: HexTile,
    type: string,
  ) => {
    // a click can miss while the scene is still settling: select and click again
    await expect(async () => {
      if ((await buildingAt(page, tile)) === type) return;
      await page.keyboard.press("Escape");
      await selectBuilding(page, category, label);
      const { x, y } = await tilePosition(page, tile);
      await page.mouse.move(x, y, { steps: 5 });
      await page.mouse.click(x, y);
      await expect
        .poll(() => buildingAt(page, tile), { timeout: 8000 })
        .toBe(type);
    }).toPass({ timeout: 60_000 });
  };
  const cutter = { q: -2, r: -2 };
  const storage = { q: -3, r: -2 };
  await place("Woodcutter's hut", "Production", cutter, "Woodcutter");
  await finishConstruction(page);
  await place("Log yard", "Storage", storage, "WoodStorage");
  // forest alone produces nothing: the stock only rises through the woodcutter
  const wood = page.getByTestId("status-wood");
  const stock = async () =>
    Number((await wood.innerText()).match(/(\d+(?:\.\d+)?) \//)?.[1]);
  const before = await stock();
  await expect.poll(stock, { timeout: 60_000 }).toBeGreaterThan(before);
  // the inspector matches the weekly report
  // the type stays selected after placing, Escape ends the build mode
  await page.keyboard.press("Escape");
  const { x, y } = await tilePosition(page, cutter);
  await page.mouse.move(x, y);
  await page.mouse.click(x, y);
  const info = page.getByTestId("building-info");
  await expect(info.getByTestId("info-workers")).toHaveText(
    /Workers [12] \/ 2$/,
    { timeout: 30_000 },
  );
  await expect(
    info.getByTestId("info-produced").getByTestId("info-wood"),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

type HexTile = { q: number; r: number };

test("a harvested forest tile shows fewer trees, then saplings, then full trees again", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  const tile = { q: 6, r: -3 };
  const shown = () =>
    page.evaluate(
      (c) => ({
        trees: window.__solarpunk!.getTreeCount(c),
        saplings: window.__solarpunk!.getSaplingCount(c),
      }),
      tile,
    );
  expect(await shown()).toEqual({ trees: 5, saplings: 0 });
  // the stands are cut as a woodcutter does it
  expect(
    await page.evaluate((c) => window.__solarpunk!.cutStands(c, 3), tile),
  ).toBe(3);
  await expect.poll(shown).toEqual({ trees: 0, saplings: 0 });
  // after the sapling time one sapling per stand
  await expect
    .poll(shown, { timeout: 30_000 })
    .toEqual({ trees: 0, saplings: 3 });
  // the full trees are back at maturity
  await expect
    .poll(shown, { timeout: 60_000 })
    .toEqual({ trees: 5, saplings: 0 });
  expect(errors).toEqual([]);
});

test("the inspector of the settlers' camp shows its forest section", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  const camp = { q: 0, r: 0 };
  await expect
    .poll(() => buildingAt(page, camp), { timeout: 30_000 })
    .toBe("SettlersCamp");
  const { x, y } = await tilePosition(page, camp);
  await page.mouse.move(x, y);
  await page.mouse.click(x, y);
  const info = page.getByTestId("building-info");
  await expect(info.getByTestId("info-forest")).toBeVisible({
    timeout: 30_000,
  });
  await expect(info.getByTestId("info-forest-tiles")).toHaveText(
    /^Forest tiles \d+$/,
  );
  await expect(info.getByTestId("info-forest-harvested")).toHaveText(
    /^Harvested last week \d+ wood$/,
  );
  expect(errors).toEqual([]);
});

test("the inspector of a woodcutter shows its forest and drops a tile when built on", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  const cutter = { q: 3, r: -4 };
  await page.evaluate((c) => window.__solarpunk?.addWoodcutter(c), cutter);
  // the forest tiles in reach and their stands, read from the game
  const forest = (center: HexTile) =>
    page.evaluate((c) => {
      const hooks = window.__solarpunk!;
      let tiles = 0;
      let mature = 0;
      let saplings = 0;
      for (let dq = -3; dq <= 3; dq++) {
        for (let dr = -3; dr <= 3; dr++) {
          if (Math.max(Math.abs(dq), Math.abs(dr), Math.abs(dq + dr)) > 3) {
            continue;
          }
          const state = hooks.getStandState({ q: c.q + dq, r: c.r + dr });
          if (state && (dq !== 0 || dr !== 0)) {
            tiles++;
            mature += state.mature;
            saplings += state.saplings;
          }
        }
      }
      return { tiles, mature, saplings };
    }, center);
  const { x, y } = await tilePosition(page, cutter);
  await page.mouse.move(x, y);
  await page.mouse.click(x, y);
  const info = page.getByTestId("building-info");
  // reads game and DOM back to back without auto-waiting, so that a weekly
  // tick between two assertions cannot make them disagree; toPass retries
  const expectForest = async (expected: {
    tiles: number;
    mature: number;
    saplings: number;
  }) => {
    const shown = await Promise.all(
      ["tiles", "mature", "saplings"].map((name) =>
        info.getByTestId(`info-forest-${name}`).textContent({ timeout: 1000 }),
      ),
    );
    expect(shown).toEqual([
      `Forest tiles ${expected.tiles}`,
      `Mature stands ${expected.mature}`,
      `Saplings ${expected.saplings}`,
    ]);
  };
  await expect(info.getByTestId("info-forest")).toBeVisible();
  await expect(info.getByTestId("info-forest-harvested")).toHaveText(
    /^Harvested last week \d+ wood$/,
  );
  // an eligible forest tile next to the woodcutter
  const neighbors = [
    { q: cutter.q + 1, r: cutter.r },
    { q: cutter.q - 1, r: cutter.r },
    { q: cutter.q, r: cutter.r + 1 },
    { q: cutter.q, r: cutter.r - 1 },
  ];
  const states = await Promise.all(
    neighbors.map((tile) =>
      page.evaluate((c) => window.__solarpunk?.getStandState(c), tile),
    ),
  );
  const target = neighbors[states.findIndex((state) => state !== undefined)];
  expect(target).toBeDefined();
  const before = await forest(cutter);
  await expect(info.getByTestId("info-forest-tiles")).toHaveText(
    `Forest tiles ${before.tiles}`,
  );
  // the target tile is no longer forest (cleared land elsewhere may regrow in
  // the meantime, so the tile count itself is compared with the game below);
  // building is repeated until the tile has changed, under load the first
  // call can be lost
  await expect
    .poll(
      () =>
        page.evaluate((c) => {
          const hooks = window.__solarpunk!;
          if (hooks.getStandState(c) !== undefined) {
            hooks.addWoodStorage(c);
          }
          return hooks.getStandState(c);
        }, target),
      { timeout: 15_000 },
    )
    .toBeUndefined();
  // the stands change with the weekly harvest, so compare with the game
  await expect(async () => {
    await expectForest(await forest(cutter));
  }).toPass({ timeout: 30_000 });
  expect(errors).toEqual([]);
});
