import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { keepFed, seasonGroupTile, seedRandom } from "./helpers";

const profile = (page: Page) => page.getByTestId("settler-profile");
const preview = (page: Page) => page.getByTestId("settler-preview");
const stats = (page: Page) =>
  page.evaluate(() => window.__solarpunk!.getPreviewStats());
const marker = (page: Page) =>
  page.evaluate(() => window.__solarpunk!.getSettlerMarker());
const getSettlers = (page: Page) =>
  page.evaluate(() => window.__solarpunk!.getSettlers());
const frameStats = (page: Page) =>
  page.evaluate(() => window.__solarpunk!.getFrameStats());
async function start(page: Page) {
  await seedRandom(page, 2);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await expect(page.getByTestId("status-population")).toContainText("2");
}

// clicks the settler where it is until the profile shows them
// (the ID is chosen again on every try: a resident may have left meanwhile)
async function select(
  page: Page,
  wanted: (attempt: number) => Promise<number | undefined>,
) {
  let selected: number | undefined;
  let attempt = 0;
  await expect
    .poll(
      async () => {
        const id = await wanted(attempt++);
        if (id === undefined) {
          return false;
        }
        const box = (await page.locator("main canvas").boundingBox())!;
        // the settler may have left since the ID was chosen: choose again
        const position = await page
          .evaluate((i) => window.__solarpunk!.settlerToScreen(i, "head"), id)
          .catch(() => null);
        // a click under the open profile card would hit the card, not the settler
        const covered = await page.evaluate(
          ({ x, y }) => {
            const card = document
              .querySelector('[data-testid="settler-profile"]')
              ?.getBoundingClientRect();
            return (
              card !== undefined &&
              x >= card.left &&
              x <= card.right &&
              y >= card.top &&
              y <= card.bottom
            );
          },
          { x: box.x + (position?.x ?? 0), y: box.y + (position?.y ?? 0) },
        );
        if (position && !covered) {
          await page.mouse.click(box.x + position.x, box.y + position.y);
        }
        selected = id;
        return (await marker(page)).id === id;
      },
      { timeout: 120_000, intervals: [300] },
    )
    .toBe(true);
  return selected!;
}

// the settler with this ID while they live, else any other one
// (after ten tries without success the others are tried in turn: the wanted
// one may stand where a click cannot reach it, e.g. behind the profile card)
const settlerOf =
  (page: Page, id: number, exclude?: number) =>
  async (attempt = 0) => {
    const ids = (await getSettlers(page)).map((s) => s.id);
    const others = ids.filter((i) => i !== exclude);
    if (attempt >= 10 && others.length > 0) {
      return others[attempt % others.length];
    }
    return ids.includes(id) ? id : others[0];
  };

// the number of frames the engine rendered since the call
async function frames(page: Page, count: number) {
  await page.evaluate(async (count) => {
    for (let i = 0; i < count; i++) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
  }, count);
}

// the layout settles a moment after a resize (the card and the canvas are
// measured one after the other): retry until both boxes belong together
async function expectInsideCard(page: Page) {
  await expect(async () => {
    // both boxes in one call: the card may change its height between two calls
    const { card, canvas } = await page.evaluate(() => {
      const box = (id: string) => {
        const r = document
          .querySelector(`[data-testid="${id}"]`)!
          .getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height };
      };
      return { card: box("settler-profile"), canvas: box("settler-preview") };
    });
    expect(canvas.x).toBeGreaterThanOrEqual(card.x - 0.5);
    expect(canvas.x + canvas.width).toBeLessThanOrEqual(
      card.x + card.width + 0.5,
    );
    expect(canvas.y).toBeGreaterThanOrEqual(card.y - 0.5);
    expect(canvas.y + canvas.height).toBeLessThanOrEqual(
      card.y + card.height + 0.5,
    );
    expect(canvas.width / canvas.height).toBeCloseTo(4 / 3, 1);
  }).toPass({ timeout: 45_000 });
}

test("the preview follows the selected settler without touching the map camera", async ({
  page,
}) => {
  // many selections on a slow runner (each waits for the settler to be clickable)
  test.setTimeout(540_000);
  await start(page);
  // slow runners tick many weeks meanwhile: no famine may send a settler away
  await keepFed(page);
  const [first, second] = await getSettlers(page);
  const closed = await stats(page);
  expect(closed).toMatchObject({ views: 0, cameras: 0 });
  await frames(page, 3);
  const before = await frameStats(page);
  const snowTiles = [0, 1, 2, 3].map(seasonGroupTile);
  // the snow of the four season groups: the forest draws one mesh more per chunk with snow
  const snowState = () =>
    page.evaluate(
      (tiles) =>
        tiles
          .map((tile) => window.__solarpunk!.getForestSeason(tile).snow)
          .join(),
      snowTiles,
    );
  const beforeSnow = await snowState();
  expect(before.passes).toBe(1);

  const firstId = await select(page, settlerOf(page, first.id));
  await expect(preview(page)).toBeVisible();
  await expectInsideCard(page);
  // the preview is set up after the card shows; a slow runner takes a while
  await expect
    .poll(async () => (await stats(page)).views, { timeout: 30_000 })
    .toBe(1);
  let open = await stats(page);
  expect(open.cameras).toBe(1);
  expect(open.mainCamera).toEqual(closed.mainCamera);
  // the marker is drawn by the map, not by the preview, the route by both
  expect(open).toMatchObject({
    markerOnMain: true,
    markerOnPreview: false,
    routeOnMain: true,
    routeOnPreview: true,
  });

  // the camera looks at the settler
  await expect
    .poll(
      async () => {
        const target = (await stats(page)).target;
        const settler = (await getSettlers(page)).find((s) => s.id === firstId);
        return (
          target !== undefined &&
          settler !== undefined &&
          Math.hypot(target.x - settler.x, target.z - settler.z)
        );
      },
      { timeout: 60_000 },
    )
    .toBeLessThan(1.5);
  // a preview frame costs at most as many draw calls as the map
  // (the preview renders every other frame: look at a few of them)
  // (the forest changes its look in the weekly tick, which moves draw calls between
  // frames: measure both numbers in the same few frames and try again if a tick came between)
  await expect(async () => {
    const { total, mapCalls } = await page.evaluate(async () => {
      let best = window.__solarpunk!.getFrameStats();
      for (let i = 0; i < 6; i++) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
        const now = window.__solarpunk!.getFrameStats();
        if (now.passes > best.passes) {
          best = now;
        }
      }
      return {
        total: best,
        mapCalls: window.__solarpunk!.getSettlerStats().drawCalls,
      };
    });
    expect(total.passes).toBe(2);
    // the close-up camera sees other tiles than the map (more near-level forest
    // and snow layers), so the preview may cost a quarter more than the map
    expect(total.drawCalls).toBeLessThanOrEqual(Math.ceil(2.25 * mapCalls));
  }).toPass({ timeout: 30_000 });

  // a click on the preview selects nobody and places nothing
  const ring = await page.evaluate(() => window.__solarpunk!.getRingTile());
  await preview(page).click();
  expect((await marker(page)).id).toBe(firstId);
  // the pointer left the map, so the ring is gone or unchanged, never moved
  expect([null, ring]).toContainEqual(
    await page.evaluate(() => window.__solarpunk!.getRingTile()),
  );

  // another settler: one view, one camera, the camera moves to them
  // (selected by the dev hook: the first click path is covered above, and a click
  // on a slow runner may hit the open card or miss a walking figure for minutes)
  const otherId = await settlerOf(page, second.id, firstId)();
  await page.evaluate((id) => window.__solarpunk!.selectSettler(id!), otherId);
  await expect.poll(async () => (await marker(page)).id).toBe(otherId);
  await expect(profile(page)).toHaveCount(1);
  // the preview is set up again for them; a slow runner takes a while
  await expect
    .poll(async () => (await stats(page)).views, { timeout: 30_000 })
    .toBe(1);
  open = await stats(page);
  expect(open.cameras).toBe(1);
  expect(open.mainCamera).toEqual(closed.mainCamera);

  // closing leaves nothing behind: one pass again, the same draw calls
  // (dispatched: with the map and the preview rendering, a slow runner may not
  // reach the frames that Playwright's actionability checks of a real click wait for)
  await page
    .getByRole("button", { name: "Close settler profile" })
    .dispatchEvent("click");
  await expect(profile(page)).toHaveCount(0);
  await expect.poll(async () => (await stats(page)).views).toBe(0);
  const after = await stats(page);
  expect(after.cameras).toBe(0);
  expect(after.observers).toBe(closed.observers);
  expect(after.mainCamera).toEqual(closed.mainCamera);
  // a real click would have moved the pointer off the map; without that the
  // hover ring over the last clicked settler stays and costs a draw call
  const hud = (await page.getByTestId("status-population").boundingBox())!;
  await page.mouse.move(hud.x + hud.width / 2, hud.y + hud.height / 2);
  await expect
    .poll(() => page.evaluate(() => window.__solarpunk!.getRingTile()))
    .toBeNull();
  await frames(page, 3);
  // the snow floor adds draw calls: a slow runner may cross a season boundary
  // meanwhile, then the draw calls cannot be compared
  await expect
    .poll(async () => {
      const snow = await snowState();
      const stats = await page.evaluate(() =>
        window.__solarpunk!.getFrameStats(),
      );
      return {
        passes: stats.passes,
        drawCalls: snow === beforeSnow ? stats.drawCalls : before.drawCalls,
      };
    })
    .toEqual(before);

  // opening, switching and closing again and again accumulates nothing
  for (let i = 0; i < 3; i++) {
    const one = await select(page, settlerOf(page, first.id));
    await select(page, settlerOf(page, second.id, one));
    await page.keyboard.press("Escape");
    await expect(profile(page)).toHaveCount(0);
  }
  const end = await stats(page);
  expect(end).toMatchObject({ views: 0, cameras: 0 });
  expect(end.observers).toBe(closed.observers);
  expect(end.mainCamera).toEqual(closed.mainCamera);
});

test("the preview keeps its shape at 375 × 812 and after a resize", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 375, height: 812 });
  await start(page);
  const [first] = await getSettlers(page);
  await select(page, settlerOf(page, first.id));
  await expect(preview(page)).toBeVisible();
  await expectInsideCard(page);
  await page.setViewportSize({ width: 320, height: 600 });
  await expectInsideCard(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await expectInsideCard(page);
  const canvas = (await preview(page).boundingBox())!;
  expect(canvas.width).toBeLessThan(400);
  // the map still fills the viewport and works
  expect(await page.locator("main canvas").boundingBox()).toMatchObject({
    width: 1280,
  });
});

test("the profile works without the preview when it cannot be set up", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await start(page);
  const [first] = await getSettlers(page);
  await page.evaluate(() => window.__solarpunk!.failPreviews(true));
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push(message.text());
    }
  });
  await select(page, settlerOf(page, first.id));
  await expect(profile(page)).toBeVisible();
  await expect(preview(page)).toBeHidden();
  await expect(page.getByTestId("settler-name")).toBeVisible();
  expect((await stats(page)).views).toBe(0);
  expect((await stats(page)).cameras).toBe(0);
  expect(errors.join("\n")).toContain("preview failed on purpose");
  // the map keeps rendering
  await frames(page, 3);
  expect((await frameStats(page)).passes).toBe(1);
});
