import { test, expect } from "./fixtures";
import { closeDropdown, openDropdown, tilePosition } from "./helpers";

type HexTile = { q: number; r: number };

async function select(
  page: import("@playwright/test").Page,
  tile: HexTile,
  testId: string,
) {
  const info = page.getByTestId("building-info");
  let attempt = 0;
  await expect(async () => {
    await page.keyboard.press("Escape");
    const { x, y } = await tilePosition(page, tile);
    // a walking figure on the tile takes the tap (it selects the settler), so
    // every attempt taps another spot of the tile
    const angle = attempt * 2.4;
    const radius = attempt === 0 ? 0 : 12;
    attempt += 1;
    const tapX = x + Math.cos(angle) * radius;
    const tapY = y + Math.sin(angle) * radius;
    await page.mouse.move(tapX, tapY);
    await page.mouse.click(tapX, tapY);
    await expect(info).toHaveAttribute("data-center", `${tile.q},${tile.r}`, {
      timeout: 2000,
    });
    await expect(info.getByTestId(testId)).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 30_000 });
  return info;
}

test("a site with a delivery under way shows amount and weeks, the status bar lists the goods on the way", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  const site = { q: 7, r: -3 };
  // the camp keeps its yard full while the site orders; the granted wood is
  // taken away so that only the camp can supply the site (all in one step, so
  // that no weekly tick uses the granted wood first)
  await page.evaluate((tile) => {
    const hooks = window.__solarpunk!;
    const fill = () => {
      hooks.setYardWood({ q: 0, r: 0 }, 10);
      const { wood } = hooks.getResources();
      if (wood > 0) {
        hooks.addResources({ wood: -wood });
      }
    };
    fill();
    // 15 wood take several trips one after the other, so a delivery is under
    // way for a while
    hooks.addConstructionSite("Sawmill", tile);
    // a carrier is a free worker
    hooks.addResidents(10);
    window.setInterval(fill, 200);
  }, site);
  // the site is selected first: it is only there until it is finished
  const info = await select(page, site, "info-construction");
  await expect(info.getByTestId("info-delivery")).toHaveText(
    /^\d+(\.\d)? wood in \d+ weeks?$/,
    { timeout: 30_000 },
  );
  const panel = await openDropdown(page, "wood");
  await expect(panel.getByTestId("row-On the way")).toHaveText(
    /^On the way\d+(\.\d)?$/,
    { timeout: 60_000 },
  );
  await closeDropdown(page, "wood");
  expect(errors).toEqual([]);
});

test("a woodcutter without free workers shows that it waits for carriers", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  const cutter = { q: 3, r: -3 };
  const site = { q: 7, r: -3 };
  await page.evaluate(
    ({ cutter, site }) => {
      const hooks = window.__solarpunk!;
      hooks.setCarriersAvailable(false);
      hooks.addWoodcutter(cutter);
      hooks.addConstructionSite("OrganicHomestead", site);
      const fill = () => {
        hooks.setYardWood(cutter, 10);
        // the camp has nothing to give, so the woodcutter is the source
        hooks.setYardWood({ q: 0, r: 0 }, 0);
      };
      fill();
      window.setInterval(fill, 200);
    },
    { cutter, site },
  );
  const info = await select(page, cutter, "info-yard");
  await expect(info.getByTestId("info-yard-stock")).toHaveText(
    /^Yard: \d+ \/ 10$/,
  );
  await expect(info.getByTestId("info-waiting-carriers")).toHaveText(
    "Waiting for carriers",
    { timeout: 30_000 },
  );
  expect(errors).toEqual([]);
});
