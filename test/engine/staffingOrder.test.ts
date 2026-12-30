import { expect, test } from "vitest";
import {
  DEFAULT_STAFFING_ORDER,
  getPlaceOf,
  getPlacesInUse,
  getPlaceTypes,
  isDefaultOrder,
  moveDown,
  moveToTop,
  moveUp,
  type StaffingPlace,
} from "../../src/engine/staffingOrder";

const ORDER = DEFAULT_STAFFING_ORDER;
const all = () => true;
// the places without a finished building: only the mine and the quarry are used
const unused = new Set<StaffingPlace>(["Sawmill", "Woodcutter", "Mine"]);
const withoutUnused = (place: StaffingPlace) => !unused.has(place);

function expectComplete(order: readonly StaffingPlace[]) {
  expect([...order].sort()).toEqual([...ORDER].sort());
}

test("the start order has the 20 places once", () => {
  expect(ORDER).toHaveLength(20);
  expect(new Set(ORDER).size).toBe(20);
  expect(ORDER[0]).toBe("School");
  expect(ORDER[5]).toBe("Construction");
  expect(ORDER[19]).toBe("MusicSchool");
  expect(isDefaultOrder(ORDER)).toBe(true);
});

test("the large school shares the place of the school, a site has no type", () => {
  expect(getPlaceOf("LargeSchool")).toBe("School");
  expect(getPlaceOf("School")).toBe("School");
  expect(getPlaceOf("Quarry")).toBe("Quarry");
  expect(getPlaceOf("WindTurbine")).toBeUndefined();
  expect(getPlaceTypes("School")).toEqual(["School", "LargeSchool"]);
  expect(getPlaceTypes("Construction")).toEqual([]);
  expect(getPlaceTypes("Mine")).toEqual(["Mine"]);
});

test("a step up moves directly before the next place in use", () => {
  const order = moveUp(ORDER, "Quarry", all);
  expect(order.indexOf("Quarry")).toBe(ORDER.indexOf("Mine"));
  expect(order.indexOf("Mine")).toBe(ORDER.indexOf("Quarry"));
  expectComplete(order);
});

test("a step up jumps over unused places", () => {
  // the mine and the woodcutter are unused: the quarry goes before the construction sites
  const order = moveUp(ORDER, "Quarry", withoutUnused);
  expect(order.indexOf("Quarry")).toBe(ORDER.indexOf("Construction"));
  expect(order.indexOf("Construction")).toBe(ORDER.indexOf("Construction") + 1);
  expectComplete(order);
});

test("a step down moves directly after the next place in use", () => {
  const order = moveDown(ORDER, "Construction", all);
  expect(order.indexOf("Construction")).toBe(ORDER.indexOf("Mine"));
  expectComplete(order);
  // the mine is unused: the sites go after the quarry
  const jumped = moveDown(ORDER, "Construction", withoutUnused);
  expect(jumped.indexOf("Construction")).toBe(ORDER.indexOf("Quarry"));
  expectComplete(jumped);
});

test("to the top moves before the first place in use", () => {
  const order = moveToTop(ORDER, "Quarry", withoutUnused);
  expect(order[0]).toBe("Quarry");
  expectComplete(order);
  // the first places are unused: the place goes before the first one in use
  const none = (place: StaffingPlace) =>
    place === "Quarry" || place === "Club" || place === "Construction";
  const top = moveToTop(ORDER, "Club", none);
  expect(top.indexOf("Club")).toBe(ORDER.indexOf("Construction"));
  expectComplete(top);
});

test("both ends do nothing", () => {
  expect(moveUp(ORDER, "School", all)).toEqual(ORDER);
  expect(moveToTop(ORDER, "School", all)).toEqual(ORDER);
  expect(moveDown(ORDER, "MusicSchool", all)).toEqual(ORDER);
  // the last place in use
  const lastInUse = (place: StaffingPlace) => place !== "MusicSchool";
  expect(moveDown(ORDER, "Theater", lastInUse)).toEqual(ORDER);
  // the first place in use
  expect(moveUp(ORDER, "Daycare", (place) => place !== "School")).toEqual(
    ORDER,
  );
});

test("the places in use keep their order, the unused ones are left out", () => {
  expect(getPlacesInUse(ORDER, withoutUnused)).toHaveLength(17);
  expect(getPlacesInUse(ORDER, withoutUnused)).not.toContain("Mine");
});

test("every place stays in the list exactly once after many moves", () => {
  let order: readonly StaffingPlace[] = ORDER;
  for (let i = 0; i < 40; i++) {
    const place = order[(i * 7) % order.length];
    order = [moveUp, moveDown, moveToTop][i % 3](order, place, all);
    expectComplete(order);
  }
  expect(isDefaultOrder(order)).toBe(false);
});
