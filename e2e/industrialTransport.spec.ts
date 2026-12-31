import { test, expect } from "./fixtures";
import { closeDropdown, openDropdown, tilePosition } from "./helpers";

type HexTile = { q: number; r: number };

async function select(
  page: import("@playwright/test").Page,
  tile: HexTile,
  testId: string,
) {
  const info = page.getByTestId("building-info");
  await expect(async () => {
    await page.keyboard.press("Escape");
    const { x, y } = await tilePosition(page, tile);
    await page.mouse.move(x, y);
    await page.mouse.click(x, y);
    await expect(info).toHaveAttribute("data-center", `${tile.q},${tile.r}`, {
      timeout: 2000,
    });
    await expect(info.getByTestId(testId)).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 30_000 });
  return info;
}

async function start(page: import("@playwright/test").Page) {
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
}

test("the steel panel of the status bar shows the steel on the way", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await start(page);
  const steelworks = { q: -5, r: 0 };
  const site = { q: 7, r: -3 };
  await page.evaluate(
    ({ steelworks, site }) => {
      const hooks = window.__solarpunk!;
      hooks.addSteelworks(steelworks);
      // the steel lies in the storage of the steelworks
      hooks.addResources({ steel: 100 });
      hooks.addConstructionSite("HydrogenStorage", site);
      // carriers are free workers
      hooks.addResidents(10);
    },
    { steelworks, site },
  );
  const panel = await openDropdown(page, "steel");
  await expect(panel.getByTestId("row-On the way")).toHaveText(
    /^On the way\d+(\.\d)?$/,
    { timeout: 60_000 },
  );
  await closeDropdown(page, "steel");
  expect(errors).toEqual([]);
});

test("the panel of a steelworks shows its ore supply and the next delivery", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await start(page);
  const mine = { q: 7, r: -3 };
  const steelworks = { q: -5, r: 0 };
  await page.evaluate(
    ({ mine, steelworks }) => {
      const hooks = window.__solarpunk!;
      hooks.addMine(mine);
      hooks.addSteelworks(steelworks);
      // the ore lies in the storage of the mine
      hooks.addResources({ ore: 100 });
      hooks.addResidents(10);
    },
    { mine, steelworks },
  );
  const info = await select(page, steelworks, "info-plant-supply");
  await expect(info.getByTestId("info-plant-supply")).toHaveText(
    /^Ore supply: \d+(\.\d)?$/,
  );
  await expect(info.getByTestId("info-delivery")).toHaveText(
    /^\d+(\.\d)? ore in \d+ weeks?$/,
    { timeout: 60_000 },
  );
  expect(errors).toEqual([]);
});

test("the panel of a site that waits for concrete names concrete as missing", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await start(page);
  const site = { q: -6, r: 4 };
  await page.evaluate((tile) => {
    const hooks = window.__solarpunk!;
    hooks.addConstructionSite("ResidentialTower", tile, "up");
    hooks.addResidents(10);
  }, site);
  const info = await select(page, site, "info-construction");
  await expect(info.getByTestId("info-waiting")).toHaveText(/concrete/, {
    timeout: 60_000,
  });
  expect(errors).toEqual([]);
});
