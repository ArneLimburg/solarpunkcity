import { test, expect } from "./fixtures";
import type { Page } from "@playwright/test";
import { installClockWithNativeFrames } from "./helpers";

// an achievement dialog pauses the weekly tick and covers the map: close it
async function closeDialog(page: Page) {
  const ok = page.getByRole("dialog").getByRole("button");
  if (await ok.isVisible()) {
    await ok.click();
  }
}

const workshop = { q: -2, r: 0 }; // next to the camp, where the residents live

test("a resident with bike reach cycles to work and the profile says so", async ({
  page,
}) => {
  test.setTimeout(600_000);
  // no week is calculated until the test runs one by hand
  await installClockWithNativeFrames(page);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await page.evaluate((coords) => {
    window.__solarpunk!.addBikeWorkshop(coords);
  }, workshop);

  // the weekly tick staffs the workshop: its neighbors get bike reach and the
  // staff cycles there (the settlers do not move before they are advanced)
  const cyclistId = await expect
    .poll(
      async () => {
        await closeDialog(page);
        await page.clock.runFor(1000);
        return page.evaluate(() => {
          const hooks = window.__solarpunk!;
          const bikers = hooks.getBikeResidents();
          return (
            hooks
              .getSettlers()
              .find(
                (s) =>
                  bikers.includes(s.id) &&
                  s.cycling &&
                  hooks.getSettlerActivity(s.id) === "Cycling to work",
              )?.id ?? null
          );
        });
      },
      { timeout: 300_000, intervals: [500] },
    )
    .not.toBeNull()
    .then(() =>
      page.evaluate(() => {
        const hooks = window.__solarpunk!;
        const bikers = hooks.getBikeResidents();
        return hooks
          .getSettlers()
          .find(
            (s) =>
              bikers.includes(s.id) &&
              hooks.getSettlerActivity(s.id) === "Cycling to work",
          )!.id;
      }),
    );
  expect(
    (await page.evaluate(() => window.__solarpunk!.getSettlers())).find(
      (s) => s.id === cyclistId,
    )?.cycling,
  ).toBe(true);

  const canvas = (await page.locator("canvas").boundingBox())!;
  // the bicycle and other figures can cover the body: vary part and spot per try
  const offsets = [
    [0, 0],
    [0, -3],
    [0, 3],
    [-2, 0],
    [2, 0],
  ];
  let attempt = 0;
  await expect
    .poll(
      async () => {
        await closeDialog(page);
        const part = attempt % 2 === 0 ? "body" : "head";
        const [dx, dy] = offsets[attempt % offsets.length];
        attempt += 1;
        const position = await page.evaluate(
          ([id, p]) =>
            window.__solarpunk!.settlerToScreen(
              id as number,
              p as "body" | "head",
            ),
          [cyclistId, part] as const,
        );
        if (position) {
          const x = canvas.x + position.x + dx;
          const y = canvas.y + position.y + dy;
          await page.mouse.move(x, y);
          await page.mouse.click(x, y);
        }
        return (
          await page.evaluate(() => window.__solarpunk!.getSettlerMarker())
        ).id;
      },
      { timeout: 120_000, intervals: [300] },
    )
    .toBe(cyclistId);
  const activity = page.getByTestId("settler-activity");
  await expect(activity).toHaveText("Cycling to work");

  // at the workplace the resident gets off the bicycle
  await expect
    .poll(
      async () => {
        await page.evaluate(() => window.__solarpunk!.advanceSettlers(30));
        await page.clock.runFor(200);
        return activity.textContent();
      },
      { timeout: 180_000 },
    )
    .toBe("Working");
  expect(
    (await page.evaluate(() => window.__solarpunk!.getSettlers())).find(
      (s) => s.id === cyclistId,
    )?.cycling,
  ).toBe(false);
});
