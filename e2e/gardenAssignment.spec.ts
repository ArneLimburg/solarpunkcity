import { test, expect } from "./fixtures";
import { keepFed } from "./helpers";

test("a gardener visits the garden the rules assigned, not the nearer one", async ({
  page,
}) => {
  test.setTimeout(600_000);
  await page.goto("./");
  await page.waitForFunction(() => window.__solarpunk !== undefined);
  const [first] = await page.evaluate(() => window.__solarpunk!.getSettlers());
  const assigned = { q: -2, r: 3 };
  const nearer = { q: -1, r: 1 };
  await keepFed(page);
  await page.evaluate(
    (garden) => window.__solarpunk!.addCommunityGarden(garden),
    assigned,
  );
  const siteOf = () =>
    page.evaluate(
      (id) =>
        window
          .__solarpunk!.getLeisureAssignments()
          .find(([i]) => i === id)?.[1],
      first.id,
    );
  await expect.poll(siteOf, { timeout: 60_000 }).toEqual(assigned);

  // a nearer garden does not change the assignment: the rules keep the garden
  await page.evaluate(
    (garden) => window.__solarpunk!.addCommunityGarden(garden),
    nearer,
  );
  await expect
    .poll(
      async () => {
        const state = await page.evaluate((id) => {
          const hooks = window.__solarpunk!;
          return {
            activity: hooks.getSettlerActivity(id),
            tile: hooks.getSettlers().find((s) => s.id === id)?.tile,
            site: hooks.getLeisureAssignments().find(([i]) => i === id)?.[1],
          };
        }, first.id);
        return state.activity === "Gardening" ||
          state.activity === "Tending the community garden"
          ? { ...state, activity: "Gardening" }
          : state;
      },
      { timeout: 300_000, intervals: [500] },
    )
    .toEqual({ activity: "Gardening", tile: assigned, site: assigned });
});
