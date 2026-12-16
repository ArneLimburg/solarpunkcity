import { test, expect } from "./fixtures";

test("a music school can be placed and shows up as a finished building", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  const coords = { q: 6, r: -2 };
  await page.evaluate((c) => window.__solarpunk!.addMusicSchool(c), coords);
  await expect
    .poll(() =>
      page.evaluate((c) => window.__solarpunk!.getBuildingType(c), coords),
    )
    .toBe("MusicSchool");
  expect(
    await page.evaluate(
      (c) => window.__solarpunk!.isUnderConstruction(c),
      coords,
    ),
  ).toBe(false);
  expect(errors).toEqual([]);
});
