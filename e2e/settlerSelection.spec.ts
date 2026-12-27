import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import {
  buildingAt,
  grantWood,
  installClockWithNativeFrames,
  keepFed,
  seedRandom,
  selectBuilding,
} from "./helpers";

const profile = (page: Page) => page.getByTestId("settler-profile");
const marker = (page: Page) =>
  page.evaluate(() => window.__solarpunk!.getSettlerMarker());
const getSettlers = (page: Page) =>
  page.evaluate(() => window.__solarpunk!.getSettlers());
const ringTile = (page: Page) =>
  page.evaluate(() => window.__solarpunk!.getRingTile());

// page position of the head or the body of a settler right now
async function settlerPosition(
  page: Page,
  id: number,
  part: "head" | "body" = "body",
) {
  const box = (await page.locator("main canvas").boundingBox())!;
  const position = await page.evaluate(
    ([i, p]) => window.__solarpunk!.settlerToScreen(i as number, p as never),
    [id, part] as const,
  );
  if (!position) {
    throw new Error(`settler ${id} is not visible`);
  }
  return { x: box.x + position.x, y: box.y + position.y };
}

// Pauses are random and the walk only advances with the frames, which are slow
// on CI runners. With seed 2 a settler pauses within its first tile (see
// settlers.spec.ts); seed 4 does so as well, which the touch test needs. Wood
// storages (grantWood) send the settlers on long walks, so no test waits for a
// pause after that.
async function start(page: Page, seed = 2) {
  await seedRandom(page, seed);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  await expect(page.getByTestId("status-population")).toContainText("2");
  // the settlement has no food source and the polls are long: without feeding
  // it, the newest residents would leave in a famine
  await page.evaluate(() => {
    const feed = () => window.__solarpunk!.addResources({ food: 1000 });
    feed();
    (window as unknown as { feeding: number }).feeding = window.setInterval(
      feed,
      200,
    );
  });
}

const stopFeeding = (page: Page) =>
  page.evaluate(() =>
    window.clearInterval((window as unknown as { feeding: number }).feeding),
  );

// the ID of a settler that stands still right now (pauses last 1 to 3 seconds)
async function waitForPause(page: Page) {
  let id: number | null = null;
  await expect
    .poll(
      async () => {
        const found = (await getSettlers(page)).find(
          (s) => s.pausing && !s.walking,
        );
        id = found?.id ?? null;
        return id;
      },
      { timeout: 120_000, intervals: [100] },
    )
    .not.toBeNull();
  return id as unknown as number;
}

// clicks the settler where it is until the marker is on it (it keeps walking)
async function clickUntilSelected(
  page: Page,
  id: number,
  part: "head" | "body",
  tap: (x: number, y: number) => Promise<void>,
) {
  await expect
    .poll(
      async () => {
        const { x, y } = await settlerPosition(page, id, part);
        target = { id, part };
        await tap(x, y);
        return (await marker(page)).id;
      },
      { timeout: 120_000, intervals: [300] },
    )
    .toBe(id);
}

// the settler that clickUntilSelected is after right now
let target: { id: number; part: "head" | "body" } = { id: 0, part: "body" };

// Moving and clicking the mouse take seconds while the profile's live preview
// renders (software GL on CI), long enough for the settler to walk away from
// the position that was measured before. So the click is a pair of pointer
// events dispatched in the page, at the position of the settler at that very
// moment; a card or dropdown above the canvas swallows it as with a real mouse.
const mouseClick = async (page: Page, ...measured: number[]) => {
  void measured; // stale by now, see above
  await page.evaluate(({ id, part }) => {
    const canvas = document.querySelector<HTMLCanvasElement>("main canvas")!;
    const position = window.__solarpunk!.settlerToScreen(id, part);
    if (!position) {
      return;
    }
    const box = canvas.getBoundingClientRect();
    const x = box.x + position.x;
    const y = box.y + position.y;
    if (document.elementFromPoint(x, y) !== canvas) {
      return;
    }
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
  }, target);
};

test("a click on a settler opens the profile, marks them and follows them", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await start(page);
  // slow runners tick many weeks meanwhile: no famine may send a settler away
  await keepFed(page);
  const [first, second] = await getSettlers(page);
  const click = (x: number, y: number) => mouseClick(page, x, y);

  await clickUntilSelected(page, first.id, "head", click);
  await expect(profile(page)).toBeVisible();
  expect(await marker(page)).toEqual({ id: first.id, visible: true });
  const name = (await page.getByTestId("settler-name").textContent())!;
  const subline = page.getByTestId("settler-subline");
  const born = (await subline.textContent())!;
  expect(born).toMatch(
    /^\d+ · (Child|Adult|Retired) · born \d{1,2} [A-Z][a-z]{2} \d{4}$/,
  );
  await expect(page.getByTestId("settler-activity-icon")).toHaveText(/\w+/);
  await expect(page.getByTestId("settler-occupation")).toHaveText(
    /^Occupation: /,
  );
  await expect(page.getByTestId("settler-hobby")).toHaveText(
    "Hobby: Gardening",
  );
  // occupation, hobby and home are listed in this order
  const order = await page
    .getByTestId("settler-profile")
    .locator(
      "[data-testid='settler-occupation'], [data-testid='settler-hobby'], [data-testid='settler-home']",
    )
    .evaluateAll((nodes) => nodes.map((n) => n.getAttribute("data-testid")));
  expect(order).toEqual([
    "settler-occupation",
    "settler-hobby",
    "settler-home",
  ]);
  await expect(page.getByTestId("settler-activity")).toHaveText(
    /^(Walking|Working|Idle|Gardening|Observing a butterfly|Going home|At home)$/,
  );

  // the marker stays on the settler while the settler moves
  const before = (await getSettlers(page)).find((s) => s.id === first.id)!;
  await expect
    .poll(
      async () => {
        const now = (await getSettlers(page)).find((s) => s.id === first.id)!;
        return now.x !== before.x || now.z !== before.z;
      },
      { timeout: 60_000, intervals: [200] },
    )
    .toBe(true);

  // another settler: same card, new contents, one marker
  await clickUntilSelected(page, second.id, "body", click);
  await expect(profile(page)).toHaveCount(1);
  expect(await marker(page)).toEqual({ id: second.id, visible: true });
  await expect(page.getByTestId("settler-name")).not.toHaveText(name);
  await expect(subline).not.toHaveText(born);
  await expect(page.getByTestId("settler-activity")).toHaveText(/\w+/);
  await expect(page.getByTestId("settler-occupation")).toHaveText(
    /^Occupation: /,
  );
  await expect(page.getByTestId("settler-home")).toContainText("Home:");

  // the close button closes card and marker; the first one is the same again
  // (the card re-renders while the slow runner ticks, so the button is never
  // "stable" for Playwright's click: dispatch the click event instead)
  await expect(async () => {
    await page
      .getByRole("button", { name: "Close settler profile" })
      .dispatchEvent("click", undefined, { timeout: 5_000 });
    await expect(profile(page)).toHaveCount(0, { timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  expect(await marker(page)).toEqual({ id: undefined, visible: false });
  await clickUntilSelected(page, first.id, "body", click);
  await expect(page.getByTestId("settler-name")).toHaveText(name);
  // the age may have risen by a birthday meanwhile: compare the rest
  const rest = (text: string) => text.replace(/^\d+/, "");
  await expect(subline).toHaveText(
    new RegExp(`^\\d+${rest(born).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`),
  );
  await expect(page.getByTestId("settler-hobby")).toHaveText(
    "Hobby: Gardening",
  );

  // the activity follows the settler: it is one of the leisure activities (the
  // pauses are covered by unit tests, their timing is random and depends on the
  // frame rate of the runner; Idle is only the moment between two of them)
  await expect(page.getByTestId("settler-activity")).toHaveText(
    /^(Walking|Gardening|Observing a butterfly|Going home|At home|Hiking)$/,
    { timeout: 120_000 },
  );

  // keyboard: the close button works with Enter, Escape closes as well
  await page.getByRole("button", { name: "Close settler profile" }).focus();
  await page.keyboard.press("Enter");
  await expect(profile(page)).toHaveCount(0);
  await clickUntilSelected(page, first.id, "body", click);
  await page.keyboard.press("Escape");
  await expect(profile(page)).toHaveCount(0);
  expect(await marker(page)).toEqual({ id: undefined, visible: false });
});

test("the profile and the marker go when the resident leaves", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await start(page);
  const newest = (await getSettlers(page)).at(-1)!;
  // a famine keeps one unit, the orphaned children, so the leaver must be an adult
  await page.evaluate(
    (id) => window.__solarpunk!.setResidentAge(id, 30),
    newest.id,
  );
  await expect
    .poll(
      async () =>
        (await getSettlers(page)).find((s) => s.id === newest.id)?.appearance
          .scale,
      { timeout: 60_000 },
    )
    .toBe(1);
  await clickUntilSelected(page, newest.id, "body", (x, y) =>
    mouseClick(page, x, y),
  );
  await expect(profile(page)).toBeVisible();
  // famine: the adult leaves with the next weekly tick
  await stopFeeding(page);
  // one unit always stays, so make sure that there is another one besides
  // the selected adult, and keep emptying the stock until the tick has run
  await page.evaluate(() => window.__solarpunk!.addResidents(2));
  await expect(async () => {
    await page.evaluate(() =>
      window.__solarpunk!.addResources({ food: -100000 }),
    );
    await expect(profile(page)).toHaveCount(0, { timeout: 2_000 });
  }).toPass({ timeout: 120_000 });
  expect((await marker(page)).visible).toBe(false);
});

test("the profile and the marker go when the resident dies of old age", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await start(page);
  const [first] = await getSettlers(page);
  await clickUntilSelected(page, first.id, "body", (x, y) =>
    mouseClick(page, x, y),
  );
  await expect(profile(page)).toBeVisible();
  await page.evaluate((id) => window.__solarpunk!.expireResident(id), first.id);
  // the resident dies with the next weekly tick (slow on busy runners)
  await expect(profile(page)).toHaveCount(0, { timeout: 120_000 });
  expect((await marker(page)).visible).toBe(false);
});

test("an open profile shows the new age on the birthday", async ({ page }) => {
  // up to 52 weekly ticks, each one slow on busy runners
  test.setTimeout(480_000);
  await installClockWithNativeFrames(page); // the weekly ticks are run by hand
  await start(page);
  const [first] = await getSettlers(page);
  await clickUntilSelected(page, first.id, "body", (x, y) =>
    mouseClick(page, x, y),
  );
  const age = page.getByTestId("settler-subline");
  await expect(age).toHaveText(/^\d+ · /);
  const subline = (await age.textContent())!;
  const years = Number(subline.split(" · ")[0]);
  const born = subline.split(" · born ")[1];
  const today = (await page.getByTestId("hud-date-text").textContent())!;
  const day = 24 * 60 * 60 * 1000;
  const birth = new Date(`${born} UTC`);
  // the next birthday (29 February counts as 28 February in other years)
  const year = new Date(`${today} UTC`).getUTCFullYear();
  let birthday = Date.UTC(year, birth.getUTCMonth(), birth.getUTCDate());
  if (new Date(birthday).getUTCMonth() !== birth.getUTCMonth()) {
    birthday -= day;
  }
  const ticks = (from: string, to: number) =>
    Math.ceil((to - new Date(`${from} UTC`).getTime()) / (7 * day));
  let weeks = ticks(today, birthday);
  if (weeks <= 0) {
    // the birthday of this year has passed: the next one is in the next year
    const next = new Date(birthday);
    birthday = Date.UTC(year + 1, next.getUTCMonth(), next.getUTCDate());
    weeks = ticks(today, birthday);
  }
  expect(weeks).toBeGreaterThan(0);

  // the tick before the birthday keeps the age, the next one is older
  if (weeks > 1) {
    await page.clock.runFor((weeks - 1) * 1000);
  }
  await expect(age).toHaveText(new RegExp(`^${years} · `));
  await page.clock.runFor(1000);
  await expect(age).toHaveText(new RegExp(`^${years + 1} · `));
  await expect(profile(page)).toBeVisible();
});

test("dragging does not select a settler, the build mode does not either", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await start(page);
  await grantWood(page);
  const [{ id }] = await getSettlers(page);
  const { x, y } = await settlerPosition(page, id, "body");

  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 60, y + 10, { steps: 5 });
  await page.mouse.up();
  await expect(profile(page)).toHaveCount(0);

  // a placement with a settler over the target tile builds, one click
  await selectBuilding(page, "Farming", "Organic homestead");
  await page.getByTestId("building-details").click();
  // the settler may stand over the camp or another building: hover settlers
  // until one is over a free forest tile, and click again if a click is
  // swallowed under CI load
  let built: string | null | undefined = null;
  await expect
    .poll(
      async () => {
        for (const { id: target } of await getSettlers(page)) {
          const spot = await settlerPosition(page, target, "body");
          await page.mouse.move(spot.x, spot.y, { steps: 3 });
          const tile = await ringTile(page);
          if (tile && (await buildingAt(page, tile)) === "Forest") {
            await page.mouse.click(spot.x, spot.y);
            built = await buildingAt(page, tile);
            if (built === "OrganicHomestead") {
              return built;
            }
          }
        }
        return built;
      },
      { timeout: 30_000 },
    )
    .toBe("OrganicHomestead");
  await expect(profile(page)).toHaveCount(0);
  expect((await marker(page)).id).toBeUndefined();
});

test.describe("touch", () => {
  test.use({ hasTouch: true });

  test("a tap selects a settler, in the build mode two taps place", async ({
    page,
  }) => {
    // several polls of up to two minutes each run one after the other on slow
    // CI shards, so the test needs more than the default of the other tests
    test.setTimeout(480_000);
    // a settler that stands still is hit by the tap; when the slow frames let
    // none pause within a minute, the next seed starts the game afresh, and
    // when no seed shows a pause, any settler will do (clickUntilSelected
    // taps it again and again while it walks)
    let first = 0;
    for (const seed of [4, 2, 6]) {
      await start(page, seed);
      await expect
        .poll(
          async () =>
            (await getSettlers(page)).find((s) => s.pausing && !s.walking)?.id,
          { timeout: 60_000, intervals: [100] },
        )
        .toBeDefined()
        .then(
          async () => {
            first = await waitForPause(page);
          },
          () => undefined,
        );
      if (first !== 0) {
        break;
      }
    }
    if (first === 0) {
      await expect
        .poll(async () => (await getSettlers(page))[0]?.id, {
          timeout: 30_000,
        })
        .toBeDefined();
      first = (await getSettlers(page))[0].id;
    }
    expect(first).not.toBe(0);
    await clickUntilSelected(page, first, "head", (x, y) =>
      page.touchscreen.tap(x, y),
    );
    await expect(profile(page)).toBeVisible();
    // The page is busy with the live preview (software GL on CI), so a tap on
    // the button never finds it stable. The click is dispatched in the page.
    await expect
      .poll(
        async () => {
          await page.evaluate(() =>
            document
              .querySelector<HTMLButtonElement>(
                "button[aria-label='Close settler profile']",
              )
              ?.click(),
          );
          return profile(page).count();
        },
        { timeout: 60_000, intervals: [300] },
      )
      .toBe(0);

    // entering the build mode closes the profile
    await clickUntilSelected(page, await waitForPause(page), "body", (x, y) =>
      page.touchscreen.tap(x, y),
    );
    await grantWood(page);
    await selectBuilding(page, "Farming", "Organic homestead");
    await expect(profile(page)).toHaveCount(0);
    await page.getByTestId("building-details").tap();

    // the first tap previews although a settler stands there, the second builds
    // not on the camp tile, which is no forest and where the camp's worker stands
    let target = 0;
    await expect(async () => {
      const found = (await getSettlers(page)).find(
        ({ tile }) => tile.q !== 0 || tile.r !== 0,
      );
      expect(found).toBeDefined();
      target = found!.id;
    }).toPass({ timeout: 30_000 });
    const spot = await settlerPosition(page, target, "body");
    await page.touchscreen.tap(spot.x, spot.y);
    await expect.poll(() => ringTile(page)).not.toBeNull();
    const tile = (await ringTile(page))!;
    expect(await buildingAt(page, tile)).toBe("Forest");
    expect((await marker(page)).id).toBeUndefined();
    await page.waitForTimeout(500);
    await page.touchscreen.tap(spot.x, spot.y);
    await expect.poll(() => buildingAt(page, tile)).toBe("OrganicHomestead");
  });
});

for (const size of [
  { width: 1280, height: 720 },
  { width: 375, height: 812 },
]) {
  test(`the profile fits the ${size.width} x ${size.height} viewport and shields the map behind it`, async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await page.setViewportSize(size);
    await start(page);
    const [first] = await getSettlers(page);
    await clickUntilSelected(page, first.id, "body", (x, y) =>
      mouseClick(page, x, y),
    );
    const card = profile(page);
    await expect(card).toBeVisible();
    // the menu may still wrap or grow after a tick (resources appear), so the layout settles first
    let box = (await card.boundingBox())!;
    await expect(async () => {
      box = (await card.boundingBox())!;
      const menu = (await page.locator(".hud-top").boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(size.width);
      expect(box.y).toBeGreaterThanOrEqual(menu.y + menu.height - 1);
      expect(box.y + box.height).toBeLessThanOrEqual(size.height);
    }).toPass({ timeout: 45_000 });
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      ),
    ).toBe(true);
    await expect(page.getByTestId("status-population")).toBeVisible();
    // the exposed map is the canvas, the card is not
    const top = (x: number, y: number) =>
      page.evaluate(
        ([px, py]) => document.elementFromPoint(px, py)?.tagName,
        [x, y],
      );
    const inCard = (x: number, y: number) =>
      page.evaluate(
        ([px, py]) =>
          !!document
            .elementFromPoint(px, py)
            ?.closest("[data-testid='settler-profile']"),
        [x, y],
      );
    expect(await inCard(box.x + box.width / 2, box.y + box.height / 2)).toBe(
      true,
    );
    await expect
      .poll(() => top(size.width / 2, size.height / 2), { timeout: 15_000 })
      .toBe("CANVAS");

    // a click on the card reaches neither the map nor a building
    const marked = await marker(page);
    await page.mouse.click(box.x + 4, box.y + box.height - 4);
    await expect(profile(page)).toBeVisible();
    expect(await marker(page)).toEqual(marked);
    await expect(page.getByTestId("building-info")).toHaveCount(0);
  });
}
