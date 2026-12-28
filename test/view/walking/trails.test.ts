import { expect, test } from "vitest";
import {
  HALF_LIFE,
  MIN_WEAR,
  createTrails,
  getLevel,
} from "../../../src/view/walking/trails";

const EDGE = "0,0|1,0";

const walk = (trails: ReturnType<typeof createTrails>, times: number) =>
  trails.addEdges(Array<string>(times).fill(EDGE));

test("each traversal adds one wear", () => {
  const trails = createTrails();
  walk(trails, 2);
  trails.addEdges(["1,0|2,0"]);
  expect(trails.getTrails()).toEqual([
    { edge: EDGE, wear: 2, level: "none" },
    { edge: "1,0|2,0", wear: 1, level: "none" },
  ]);
});

test("the level of an edge is none without an entry", () => {
  const trails = createTrails();
  expect(trails.getEdgeLevel(EDGE)).toBe("none");
  walk(trails, 3);
  expect(trails.getEdgeLevel(EDGE)).toBe("narrow");
});

test("the wear halves after the half-life", () => {
  const trails = createTrails();
  walk(trails, 8);
  trails.advance(HALF_LIFE);
  expect(trails.getTrails()[0].wear).toBeCloseTo(4);
  trails.advance(HALF_LIFE / 2);
  expect(trails.getTrails()[0].wear).toBeCloseTo(4 * 0.5 ** 0.5);
});

test("only edges inside an area fade, the others keep wear and level", () => {
  const trails = createTrails();
  const far = "30,0|31,0";
  walk(trails, 8);
  trails.addEdges(Array<string>(8).fill(far));
  const area = { x: 0, z: 0, radius: 5 };
  trails.advance(HALF_LIFE, [area]);
  const wear = (edge: string) =>
    trails.getTrails().find((t) => t.edge === edge)!;
  expect(wear(EDGE).wear).toBeCloseTo(4);
  expect(wear(far)).toEqual({ edge: far, wear: 8, level: "narrow" });
  trails.advance(HALF_LIFE * 100, []);
  expect(wear(far).wear).toBe(8);
});

test("an edge that comes back into an area continues with its wear", () => {
  const trails = createTrails();
  walk(trails, 8);
  const away = { x: 100, z: 100, radius: 1 };
  trails.advance(HALF_LIFE * 5, [away]);
  expect(trails.getTrails()[0].wear).toBe(8);
  trails.advance(HALF_LIFE, [{ x: 0, z: 0, radius: 5 }]);
  expect(trails.getTrails()[0].wear).toBeCloseTo(4);
});

test("without areas every edge fades", () => {
  const trails = createTrails();
  walk(trails, 8);
  trails.advance(HALF_LIFE, undefined);
  expect(trails.getTrails()[0].wear).toBeCloseTo(4);
});

test("the levels change with hysteresis", () => {
  expect(getLevel(2.9, "none")).toBe("none");
  expect(getLevel(3, "none")).toBe("narrow");
  expect(getLevel(11.9, "narrow")).toBe("narrow");
  expect(getLevel(12, "narrow")).toBe("wide");
  expect(getLevel(6, "wide")).toBe("wide");
  expect(getLevel(5.9, "wide")).toBe("narrow");
  expect(getLevel(1.5, "narrow")).toBe("narrow");
  expect(getLevel(1.4, "narrow")).toBe("none");
  // no flicker: between the thresholds the level stays
  expect(getLevel(2, "none")).toBe("none");
  expect(getLevel(2, "narrow")).toBe("narrow");
  expect(getLevel(8, "narrow")).toBe("narrow");
  expect(getLevel(8, "wide")).toBe("wide");
  expect(getLevel(1.4, "wide")).toBe("none");
});

test("wide trails become bike paths with hysteresis", () => {
  expect(getLevel(29.9, "wide")).toBe("wide");
  expect(getLevel(30, "wide")).toBe("bikePath");
  expect(getLevel(20, "bikePath")).toBe("bikePath");
  expect(getLevel(19.9, "bikePath")).toBe("wide");
  expect(getLevel(25, "wide")).toBe("wide");
  expect(getLevel(25, "bikePath")).toBe("bikePath");
  expect(getLevel(5.9, "bikePath")).toBe("narrow");
});

test("the version rises when a bike path forms and fades", () => {
  const trails = createTrails();
  walk(trails, 12); // wide
  const wide = trails.getVersion();
  walk(trails, 18); // bike path
  expect(trails.getTrails()[0].level).toBe("bikePath");
  expect(trails.getVersion()).toBe(wide + 1);
  trails.advance(HALF_LIFE * 0.5); // 30 -> about 21: still a bike path
  expect(trails.getVersion()).toBe(wide + 1);
  trails.advance(HALF_LIFE * 0.2); // below 20
  expect(trails.getTrails()[0].level).toBe("wide");
  expect(trails.getVersion()).toBe(wide + 2);
});

test("trails grow, widen and fade again", () => {
  const trails = createTrails();
  walk(trails, 3);
  expect(trails.getTrails()[0].level).toBe("narrow");
  walk(trails, 9);
  expect(trails.getTrails()[0].level).toBe("wide");
  trails.advance(HALF_LIFE * 0.9); // 12 -> about 6.4
  expect(trails.getTrails()[0].level).toBe("wide");
  trails.advance(HALF_LIFE * 0.2);
  expect(trails.getTrails()[0].level).toBe("narrow");
  trails.advance(HALF_LIFE * 3);
  expect(trails.getTrails()[0].level).toBe("none");
});

test("tiny entries are dropped", () => {
  const trails = createTrails();
  walk(trails, 1);
  trails.advance(HALF_LIFE * Math.log2(1 / MIN_WEAR) + 1);
  expect(trails.getTrails()).toEqual([]);
});

test("the version rises only when a level changes", () => {
  const trails = createTrails();
  expect(trails.getVersion()).toBe(0);
  walk(trails, 2);
  expect(trails.getVersion()).toBe(0);
  walk(trails, 1); // narrow
  expect(trails.getVersion()).toBe(1);
  walk(trails, 2); // still narrow
  trails.advance(1);
  expect(trails.getVersion()).toBe(1);
  walk(trails, 8); // wide
  expect(trails.getVersion()).toBe(2);
  trails.advance(HALF_LIFE * 10); // none
  expect(trails.getVersion()).toBe(3);
  const version = trails.getVersion();
  trails.advance(10);
  expect(trails.getVersion()).toBe(version);
});
