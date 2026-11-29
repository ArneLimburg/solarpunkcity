import { test, expect } from "./fixtures";

test("a gardener without work walks to the community garden and tends a bed", async ({
  page,
}) => {
  test.setTimeout(600_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  // resident 1 has the hobby Gardening and no work: there is no workplace
  const [first] = await page.evaluate(() => window.__solarpunk!.getSettlers());
  await page.evaluate(
    (garden) => window.__solarpunk!.addCommunityGarden(garden),
    { q: -2, r: 3 },
  );
  // a large food stock keeps hunger from sending the resident away during the
  // long wait (an unknown resident has no activity)
  await page.evaluate(() =>
    window.__solarpunk!.addResources({ food: 100_000 }),
  );
  const activityOf = () =>
    page.evaluate((id) => window.__solarpunk!.getSettlerActivity(id), first.id);

  // The visit starts with the next week; the walk takes longer than real time
  // when the frame rate is low (the frame time is capped), so the test waits
  // for the state instead of a fixed time. The visit may be over and start
  // again in the meantime, so both stages count as walking there.
  await expect
    .poll(activityOf, { timeout: 120_000 })
    .toMatch(/^(Walking to|Tending) the community garden$/);
  await expect
    .poll(activityOf, { timeout: 240_000 })
    .toBe("Tending the community garden");

  // the settler stands still at the bed now: click it until the profile shows
  const box = (await page.locator("canvas").boundingBox())!;
  let attempt = 0;
  await expect
    .poll(
      async () => {
        // alternate head and body; on a slow runner the settler moves on
        // between reading its position and the click, so read it again
        const part =
          attempt++ % 2 === 0 ? ("head" as const) : ("body" as const);
        const read = () =>
          page.evaluate(
            ({ id, part }) => window.__solarpunk!.settlerToScreen(id, part),
            { id: first.id, part },
          );
        const target = await read();
        if (target) {
          await page.mouse.move(box.x + target.x, box.y + target.y);
          const position = await read();
          if (position) {
            await page.mouse.click(box.x + position.x, box.y + position.y);
          }
        }
        return (
          await page.evaluate(() => window.__solarpunk!.getSettlerMarker())
        ).id;
      },
      { timeout: 60_000, intervals: [300] },
    )
    .toBe(first.id);

  // the profile shows the activity; a visit that ended right before the click
  // comes back after the cooldown (the garden stays the nearest one)
  await expect(page.getByTestId("settler-activity")).toHaveText(
    "Tending the community garden",
    { timeout: 180_000 },
  );
  expect(errors).toEqual([]);
});
