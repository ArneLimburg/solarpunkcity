import { expect } from "./fixtures";
import type { Page } from "@playwright/test";
import {
  GRID_RADIUS,
  isOnBoard,
  type HexCoordinates,
} from "../src/engine/board";
import { getSeasonGroup } from "../src/view/3d/seasons";
import type { BuildingType } from "../src/engine/gameDefinitions";
import en from "../src/view/ui/locales/en.json" with { type: "json" };

// English texts of the build menu (the e2e tests run with the en-US locale)
export function buildingLabel(type: BuildingType): string {
  return en.building[type].label;
}
export function categoryLabel(category: string): string {
  return en.category[category as keyof typeof en.category];
}

// a forest tile of the start board in a season group, away from the settlers' camp
export function seasonGroupTile(group: number): HexCoordinates {
  for (let q = -GRID_RADIUS; q <= GRID_RADIUS; q++) {
    for (let r = -GRID_RADIUS; r <= GRID_RADIUS; r++) {
      const far = Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) >= 12;
      if (far && isOnBoard({ q, r }) && getSeasonGroup(q, r) === group) {
        return { q, r };
      }
    }
  }
  throw new Error(`no tile in season group ${group}`);
}

// pixel position of a tile in page coordinates
export async function tilePosition(page: Page, coords: HexCoordinates) {
  const box = await page.locator("main canvas").boundingBox();
  const position = await page.evaluate(
    (c) => window.__solarpunk?.tileToScreen(c),
    coords,
  );
  if (!box || !position) {
    throw new Error(`tile ${coords.q},${coords.r} is not visible`);
  }
  return { x: box.x + position.x, y: box.y + position.y };
}

// opens the list of a category (on phones via the Build menu) if it is not open yet
export async function openCategory(page: Page, category: string) {
  const { width, height } = page.viewportSize() ?? { width: 1280, height: 800 };
  if (width < 600 || height < 500) {
    // with a blueprint the round button is "Cancel placement": the menu needs a clean slate
    const cancel = page.getByRole("button", { name: "Cancel placement" });
    if ((await cancel.count()) > 0) {
      await cancel.click();
    }
    const build = page.getByRole("button", { name: /^Build/ });
    if ((await build.getAttribute("aria-expanded")) !== "true") {
      await build.click();
    }
  }
  const button = page.getByRole("button", { name: category, exact: true });
  if ((await button.getAttribute("aria-expanded")) !== "true") {
    await button.click();
  }
}

// opens the category if needed and clicks a building (again: deselects it)
export async function selectBuilding(
  page: Page,
  category: string,
  label: string,
) {
  await openCategory(page, category);
  await page.getByRole("button", { name: label, exact: true }).click();
}

type HudDropdown =
  | "workers"
  | "population"
  | "food"
  | "wood"
  | "planks"
  | "stone"
  | "concrete"
  | "ore"
  | "steel"
  | "water"
  | "energy"
  | "construction"
  | "more"
  | "date";

// opens a HUD dropdown (an entry of the row, the date or the arrow) and returns its panel
export async function openDropdown(page: Page, id: HudDropdown) {
  const panel = page.getByTestId(`hud-${id}`);
  await expect(async () => {
    if ((await panel.count()) > 0) return;
    const button = page.getByTestId(`hud-${id}-button`);
    if ((await button.count()) > 0) {
      // a warning entry pulses and is never "stable", so the click skips that check
      await button.click({ force: true, timeout: 20_000 });
    } else {
      const entry = page.getByTestId(`hud-list-${id}`);
      if ((await entry.count()) === 0)
        await page.getByTestId("hud-more-button").click({ timeout: 20_000 });
      await entry.click({ timeout: 20_000 });
    }
    await expect(panel).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 90_000 });
  return panel;
}

// closes the dropdown of an entry, also one that is hidden in the list
export async function closeDropdown(page: Page, id: HudDropdown) {
  const panel = page.getByTestId(`hud-${id}`);
  const own = page.getByTestId(`hud-${id}-button`);
  if ((await own.count()) > 0) {
    // a warning entry pulses and is never "stable", so the click skips that check
    await own.click({ force: true, timeout: 20_000 });
  } else {
    // opens the list instead of the hidden entry, then closes the list
    await page.getByTestId("hud-more-button").click();
    await page.getByTestId("hud-more-button").click();
  }
  await expect(panel).toHaveCount(0);
}

// the stock row ("12 / 100") of a resource: the row shows only the number, the
// capacity is in the dropdown, which is closed again
export async function expectStock(page: Page, id: HudDropdown, text: RegExp) {
  const panel = await openDropdown(page, id);
  await expect(panel.getByTestId("row-Stock")).toHaveText(text, {
    timeout: 15_000,
  });
  await closeDropdown(page, id);
}

// room for 300 wood (three wood storages far away from the tiles the tests
// use) and 100 wood on top of the 9 wood from clearing the storage tiles
export async function grantWood(page: Page) {
  await page.evaluate(() => {
    for (const r of [2, 4, 6]) {
      window.__solarpunk?.addWoodStorage({ q: -8, r });
    }
    window.__solarpunk?.addResources({ wood: 100 });
  });
}

// The weekly tick caps the food stock at the storage capacity, so a single grant
// does not last: slow runners tick many weeks and famine would send a settler
// away. Refill the stock for the rest of the page's life.
export async function keepFed(page: Page) {
  await page.evaluate(() => {
    const feed = () => window.__solarpunk?.addResources({ food: 1000 });
    feed();
    setInterval(feed, 100);
  });
}

// The draw calls of the full model of a building type (template meshes with an enabled
// instance). Independent of settlers, weather and the rest of the scene, so the budget
// of a model can be asserted exactly: at most 3 for one placement, none more for the next.
export const modelDrawCalls = (page: Page, type: BuildingType) =>
  page.evaluate((t) => window.__solarpunk!.getModelDrawCalls(t), type);

// skips the weeks of construction work
export const finishConstruction = (page: Page) =>
  page.evaluate(() => window.__solarpunk?.finishConstruction());

export const isUnderConstruction = (page: Page, coords: HexCoordinates) =>
  page.evaluate((c) => window.__solarpunk?.isUnderConstruction(c), coords);

export const buildingAt = (page: Page, coords: HexCoordinates) =>
  page.evaluate((c) => window.__solarpunk?.getBuildingType(c), coords);

type NativeFrames = {
  __nativeRequestAnimationFrame: typeof requestAnimationFrame;
  __nativeCancelAnimationFrame: typeof cancelAnimationFrame;
};

// Freezes the timers (no week is calculated) but keeps the browser's own animation frames.
// The fake requestAnimationFrame of page.clock fires every 16 ms whether or not the GPU has
// finished the last frame; with software rendering the frames pile up until the page no longer
// responds and closing it times out.
export async function installClockWithNativeFrames(page: Page) {
  await page.addInitScript(() => {
    const native = window as unknown as NativeFrames;
    native.__nativeRequestAnimationFrame =
      window.requestAnimationFrame.bind(window);
    native.__nativeCancelAnimationFrame =
      window.cancelAnimationFrame.bind(window);
  });
  await page.clock.install({ time: 0 });
  // install() lets the fake time flow; pausing stops the weekly interval for good
  await page.clock.pauseAt(1000);
  await page.addInitScript(() => {
    const native = window as unknown as NativeFrames;
    window.requestAnimationFrame = native.__nativeRequestAnimationFrame;
    window.cancelAnimationFrame = native.__nativeCancelAnimationFrame;
  });
}

// Replaces Math.random by a seeded generator (mulberry32) before the page
// loads, so the settler roster and their walks are the same in every run.
export const seedRandom = (page: Page, seed: number) =>
  page.addInitScript((initial) => {
    let state = initial;
    Math.random = () => {
      state = (state + 0x6d2b79f5) | 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }, seed);
