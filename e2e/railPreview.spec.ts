import { test, expect } from "./fixtures";
import { selectBuilding, tilePosition } from "./helpers";

// land west of the river, in the upper half of the screen (the camera looks at
// a tile further south, the phone panels cover the lower half)
const first = { q: 1, r: -1 };
const second = { q: 2, r: -1 };
const next = { q: 3, r: -1 };

test("on a phone the next track tile shows the network and a finished track its network", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await page.evaluate(
    ([a, b]) => {
      window.__solarpunk!.unlockAll();
      window.__solarpunk!.addTrack(a);
      window.__solarpunk!.addTrack(b);
      window.__solarpunk!.setCameraTarget({ q: 1, r: 2 });
    },
    [first, second],
  );

  // without the track selected nothing is marked
  expect(
    await page.evaluate(() => window.__solarpunk!.getStationMarkStats()),
  ).toMatchObject({ tiles: 0 });

  await selectBuilding(page, "Mobility", "Track");
  // the tile under the ring: three tiles, a station on each end, one train
  await expect(async () => {
    const { x, y } = await tilePosition(page, next);
    await page.mouse.move(x, y, { steps: 5 });
    expect(
      await page.evaluate(() => window.__solarpunk?.getRingTile()),
    ).toEqual(next);
    await expect(page.getByTestId("rail-preview-length")).toContainText("3");
  }).toPass({ timeout: 45_000 });
  await expect(page.getByTestId("rail-preview-stations")).toContainText("2");
  await expect(page.getByTestId("rail-preview-trains")).toContainText("1");
  // the future stations are marked on the map
  await expect
    .poll(() => page.evaluate(() => window.__solarpunk!.getStationMarkStats()))
    .toMatchObject({ tiles: 2, meshes: 1 });
  // and the buildings within 8 steps of them (the camp next to the track)
  await expect
    .poll(() => page.evaluate(() => window.__solarpunk!.getStationReachStats()))
    .toMatchObject({ meshes: 1 });

  // a finished track shows its network
  await expect(async () => {
    await page.keyboard.press("Escape");
    const { x, y } = await tilePosition(page, second);
    await page.mouse.move(x, y, { steps: 5 });
    await page.mouse.click(x, y);
    await expect(page.getByTestId("info-rail")).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: 45_000 });
  await expect(page.getByTestId("info-rail-length")).toContainText("2");
  await expect(page.getByTestId("info-rail-stations")).toContainText("2");
  await expect(page.getByTestId("info-rail-trains")).toContainText("0 / 1");
  await expect(page.getByTestId("info-rail-delivered")).toContainText("0");
  // the passengers of the last week, once a weekly tick has run
  await expect(page.getByTestId("info-rail-passengers")).toContainText(
    "places",
    { timeout: 30_000 },
  );
  await expect(page.getByTestId("info-rail-groups")).toContainText("School");
  expect(errors).toEqual([]);
});
