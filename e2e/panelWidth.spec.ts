import type { Locator, Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import de from "../src/view/ui/locales/de.json" with { type: "json" };
import { tilePosition } from "./helpers";

// like `openCategory` of the helpers, with the German texts
async function openCategory(page: Page, category: string) {
  if ((page.viewportSize()?.width ?? 1280) < 600) {
    const build = page.getByRole("button", {
      name: new RegExp(`^${de.menu.build}`),
    });
    if ((await build.getAttribute("aria-expanded")) !== "true") {
      await build.click();
    }
  }
  const button = page.getByRole("button", { name: category, exact: true });
  if ((await button.getAttribute("aria-expanded")) !== "true") {
    await button.click();
  }
}

test.use({ locale: "de-DE" });

const noSidewaysScroll = (panel: Locator) =>
  expect
    .poll(() => panel.evaluate((el) => el.scrollWidth - el.clientWidth), {
      timeout: 30_000,
    })
    .toBeLessThanOrEqual(0);

async function start(page: Page, width: number) {
  await page.setViewportSize({ width, height: 800 });
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await page.evaluate(() => window.__solarpunk?.unlockAll());
}

for (const width of [320, 360, 412]) {
  test(`the inspector and the build menu fit the width at ${width} px`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await start(page, width);

    // the build menu with every category open
    for (const category of Object.values(de.category)) {
      await openCategory(page, category);
      await noSidewaysScroll(page.locator(".hud-panel").last());
    }
    await page.keyboard.press("Escape");

    // the inspector of the settlers' camp: close button inside the viewport
    await expect(async () => {
      await page.keyboard.press("Escape");
      const { x, y } = await tilePosition(page, { q: 0, r: 0 });
      await page.mouse.move(x, y, { steps: 5 });
      await page.mouse.click(x, y);
      await expect(page.getByTestId("building-info")).toBeVisible({
        timeout: 3_000,
      });
    }).toPass({ timeout: 60_000 });
    const info = page.getByTestId("building-info");
    await noSidewaysScroll(info);
    const close = info.getByRole("button", { name: de.buildingInfo.close });
    const box = (await close.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
  });
}

for (const width of [360, 1280]) {
  test(`the name of the pumped storage plant takes at most two lines at ${width} px`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await start(page, width);
    const name = de.building.PumpedStorage.label;
    await openCategory(page, de.category.ENERGY);
    await page.getByRole("button", { name, exact: true }).click();
    const details = page.getByTestId("building-details");
    const heading = details.getByRole("heading", { name });
    await expect(heading).toBeVisible();
    await noSidewaysScroll(details);
    // "normal" line heights are no number: allow 1.5 times the font size per line
    const lines = await heading.evaluate((el) => {
      const style = getComputedStyle(el);
      const line =
        parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.5;
      return el.getBoundingClientRect().height / line;
    });
    expect(lines).toBeLessThanOrEqual(2.05);
  });
}
