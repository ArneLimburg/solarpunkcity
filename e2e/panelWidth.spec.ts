import type { Locator, Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import de from "../src/view/ui/locales/de.json" with { type: "json" };
import { openDropdown, tilePosition } from "./helpers";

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
    await page.keyboard.press("Escape");

    // the build details of a long-named building
    await openCategory(page, de.category.ENERGY);
    await page
      .getByRole("button", {
        name: de.building.PumpedStorage.label,
        exact: true,
      })
      .click();
    await expect(page.getByTestId("building-details")).toBeVisible();
    await noSidewaysScroll(page.getByTestId("building-details"));
    await page.keyboard.press("Escape");
  });

  test(`the HUD dropdowns, the settler profile and the statistics fit the width at ${width} px`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await start(page, width);
    const inside = async (locator: Locator) => {
      const box = (await locator.boundingBox({ timeout: 5_000 }))!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    };

    // every HUD dropdown
    for (const id of [
      "workers",
      "population",
      "food",
      "wood",
      "planks",
      "energy",
      "date",
      "more",
    ] as const) {
      const button = page.getByTestId(`hud-${id}-button`);
      if ((await button.count()) === 0 || !(await button.isVisible())) {
        continue;
      }
      const panel = await openDropdown(page, id);
      await expect(panel).toBeVisible();
      await noSidewaysScroll(panel);
      await button.click();
      await expect(panel).toHaveCount(0);
    }

    // the settler profile: tap a settler until it opens (they keep walking)
    const profile = page.getByTestId("settler-profile");
    // the profile may close again on its own (the settler can leave), so the
    // whole sequence is repeated until the profile stays open for the checks
    await expect(async () => {
      await expect
        .poll(
          async () => {
            // pointer events dispatched in the page, at the position of each
            // settler at that very moment (real mouse moves take long enough
            // for the figure to walk away)
            await page.evaluate(() => {
              const canvas =
                document.querySelector<HTMLCanvasElement>("main canvas")!;
              const box = canvas.getBoundingClientRect();
              for (const s of window.__solarpunk!.getSettlers()) {
                // the body may be hidden behind a HUD panel while the head is not
                const at = (["body", "head"] as const)
                  .map((part) =>
                    window.__solarpunk!.settlerToScreen(s.id, part),
                  )
                  .find(
                    (p) =>
                      p &&
                      document.elementFromPoint(box.x + p.x, box.y + p.y) ===
                        canvas,
                  );
                if (!at) {
                  continue;
                }
                const x = box.x + at.x;
                const y = box.y + at.y;
                const init = {
                  bubbles: true,
                  clientX: x,
                  clientY: y,
                  button: 0,
                  pointerId: 1,
                  pointerType: "mouse",
                  isPrimary: true,
                };
                canvas.dispatchEvent(new PointerEvent("pointermove", init));
                canvas.dispatchEvent(
                  new PointerEvent("pointerdown", { ...init, buttons: 1 }),
                );
                canvas.dispatchEvent(new PointerEvent("pointerup", init));
                if (document.querySelector('[data-testid="settler-profile"]')) {
                  break;
                }
              }
            });
            return profile.count();
          },
          { timeout: 30_000, intervals: [300] },
        )
        .toBe(1);
      await noSidewaysScroll(profile);
      await inside(profile.getByRole("button", { name: de.settler.close }));
    }).toPass({ timeout: 120_000 });
    // the profile re-renders with every tick, so a real click may find the
    // button detached
    // (the settler may also have left already, then it is closed anyway)
    await expect(async () => {
      if ((await profile.count()) > 0) {
        await profile
          .getByRole("button", { name: de.settler.close })
          .dispatchEvent("click", undefined, { timeout: 2_000 });
      }
      await expect(profile).toHaveCount(0, { timeout: 2_000 });
    }).toPass({ timeout: 30_000 });

    // the statistics: overview and every detail page
    await page.getByTestId("satisfaction-badge").click();
    const view = page.getByTestId("statistics-view");
    await expect(view).toBeVisible();
    await expect(view).toHaveAttribute("data-page", "overview");
    await noSidewaysScroll(view);
    await inside(view.getByTestId("statistics-close"));
    const details = view.locator('button[data-testid^="detail-"]');
    const ids = await details.evaluateAll((items) =>
      items.map((item) => item.getAttribute("data-testid")!),
    );
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) {
      // the view re-renders with every tick, so clicks are dispatched
      await view.getByTestId(id).dispatchEvent("click");
      await expect(view).not.toHaveAttribute("data-page", "overview");
      await noSidewaysScroll(view);
      await inside(view.getByTestId("statistics-close"));
      await view.getByTestId("statistics-back").dispatchEvent("click");
      await expect(view).toHaveAttribute("data-page", "overview");
    }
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
    // the line clamp must not cut the name off
    expect(
      await heading.evaluate((el) => el.scrollHeight - el.clientHeight),
    ).toBeLessThanOrEqual(0);
  });
}
