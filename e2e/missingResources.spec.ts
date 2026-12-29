import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { finishConstruction, keepFed, tilePosition } from "./helpers";

type HexTile = { q: number; r: number };

async function select(page: Page, tile: HexTile, testId: string) {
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

const noSidewaysScroll = (page: Page) =>
  page
    .getByTestId("building-info")
    .evaluate((element) => element.scrollWidth - element.clientWidth);

test("on a phone a sawmill without wood and a waiting site name what is missing", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 375, height: 812 });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  const sawmill = { q: -1, r: 0 };
  const site = { q: 1, r: -1 };
  await keepFed(page);
  await page.evaluate((tile) => {
    const hooks = window.__solarpunk!;
    // nothing delivers wood or planks: the camp's yard stays empty and the
    // granted wood is taken away
    const drain = () => {
      hooks.setYardWood({ q: 0, r: 0 }, 0);
      hooks.addResources({ wood: -hooks.getResources().wood });
      hooks.setPopulation(40);
    };
    drain();
    window.setInterval(drain, 100);
    hooks.addConstructionSite("Sawmill", tile);
  }, sawmill);
  await finishConstruction(page);

  // the sawmill has no wood of its own: it names the wood with its amount
  const info = await select(page, sawmill, "info-status");
  await expect(info.getByTestId("info-status")).toHaveText(
    /^Missing: (\d+(\.\d)? \w+, )*\d+(\.\d)? wood(, \d+(\.\d)? \w+)*$/,
    { timeout: 60_000 },
  );
  expect(await noSidewaysScroll(page)).toBeLessThanOrEqual(0);

  // a site that waits for material names it with the amount
  await page.keyboard.press("Escape");
  await page.evaluate(
    (tile) => window.__solarpunk!.addConstructionSite("OrganicHomestead", tile),
    site,
  );
  const siteInfo = await select(page, site, "info-construction");
  await expect(siteInfo.getByTestId("info-waiting")).toHaveText(
    /^Waiting for materials: \d+(\.\d)? (wood|planks) missing$/,
    { timeout: 60_000 },
  );
  expect(await noSidewaysScroll(page)).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});
