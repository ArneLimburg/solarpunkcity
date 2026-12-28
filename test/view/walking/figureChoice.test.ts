import { expect, test } from "vitest";
import {
  MAX_FIGURES,
  NEAR_SELECTED,
  chooseFigures,
  getFigureAreas,
  type FigureCandidate,
} from "../../../src/view/walking/figureChoice";

// residents on a line: resident i stands at x = i
function line(count: number, shown: (id: number) => boolean = () => false) {
  return Array.from(
    { length: count },
    (_, id): FigureCandidate => ({
      id,
      x: id,
      z: 0,
      shown: shown(id),
      inView: shown(id),
    }),
  );
}

const origin = { x: 0, z: 0 };

test("up to the limit everybody has a figure", () => {
  expect(chooseFigures(line(MAX_FIGURES), undefined, origin).size).toBe(
    MAX_FIGURES,
  );
  expect(chooseFigures(line(3), 1, origin)).toEqual(new Set([0, 1, 2]));
});

test("above the limit exactly 1,000 have a figure, the nearest to the camera", () => {
  const chosen = chooseFigures(line(1500), undefined, { x: 0, z: 0 });
  expect(chosen.size).toBe(MAX_FIGURES);
  expect(chosen.has(999)).toBe(true);
  expect(chosen.has(1000)).toBe(false);
  const other = chooseFigures(line(1500), undefined, { x: 1500, z: 0 });
  expect(other.has(500)).toBe(true);
  expect(other.has(499)).toBe(false);
});

test("the selected resident and the 200 nearest to it come first", () => {
  const chosen = chooseFigures(line(3000), 2000, origin);
  expect(chosen.size).toBe(MAX_FIGURES);
  expect(chosen.has(2000)).toBe(true);
  // 100 on each side of the selected resident
  expect(chosen.has(1900)).toBe(true);
  expect(chosen.has(2100)).toBe(true);
  expect(chosen.has(1899)).toBe(false);
  expect(chosen.has(2101)).toBe(false);
  // the camera group fills the rest: 799 residents nearest to the camera
  expect(chosen.has(798)).toBe(true);
  expect(chosen.has(799)).toBe(false);
  expect(NEAR_SELECTED).toBe(200);
});

test("a resident in both groups counts once, the free slot goes to the camera", () => {
  // the selected resident and its neighbours are next to the camera as well
  const chosen = chooseFigures(line(3000), 10, origin);
  expect(chosen.size).toBe(MAX_FIGURES);
  expect([...chosen].every((id) => id < MAX_FIGURES)).toBe(true);
  expect(chosen.has(999)).toBe(true);
});

test("ties go to the lower ID", () => {
  const candidates = [5, 3, 4, 1, 2, 0].map(
    (id): FigureCandidate => ({
      id,
      x: 1,
      z: 0,
      shown: false,
      inView: false,
    }),
  );
  expect(chooseFigures(candidates, undefined, origin, 3)).toEqual(
    new Set([0, 1, 2]),
  );
  expect(chooseFigures(candidates, 5, origin, 3, 1)).toEqual(
    new Set([5, 0, 1]),
  );
});

test("figures in view stay, the others are swapped", () => {
  // 1,100 residents; the figures of 1,000..1,099 are in view, far from the camera
  const candidates = line(1500, (id) => id >= 1000 && id < 1100);
  const chosen = chooseFigures(candidates, undefined, origin);
  expect(chosen.size).toBe(MAX_FIGURES);
  for (let id = 1000; id < 1100; id++) {
    expect(chosen.has(id)).toBe(true);
  }
  expect(chosen.has(899)).toBe(true);
  expect(chosen.has(900)).toBe(false);
  // a figure out of view is swapped
  const out = candidates.map((c) =>
    c.id === 1050 ? { ...c, inView: false } : c,
  );
  expect(chooseFigures(out, undefined, origin).has(1050)).toBe(false);
});

test("a selection takes the slots of the figures in view that are farthest from the camera", () => {
  // every figure is in view, the selected resident has none
  const candidates = line(1500, (id) => id < MAX_FIGURES);
  const chosen = chooseFigures(candidates, 1400, origin);
  expect(chosen.size).toBe(MAX_FIGURES);
  expect(chosen.has(1400)).toBe(true);
  expect(chosen.has(1300)).toBe(true);
  expect(chosen.has(1500 - 1)).toBe(true);
  // 201 residents around 1,400, the 799 figures nearest to the camera stay
  expect(chosen.has(798)).toBe(true);
  expect(chosen.has(799)).toBe(false);
});

test("the areas are the camera group and the selected group", () => {
  const figures = [0, 1, 2, 3, 4].map((id) => ({ id, x: id * 10, z: 0 }));
  const camera = { x: 0, z: 0 };
  expect(getFigureAreas(figures, undefined, camera)).toEqual([
    { x: 0, z: 0, radius: 40 },
  ]);
  expect(getFigureAreas(figures, 4, camera, 1)).toEqual([
    { x: 40, z: 0, radius: 10 },
    { x: 0, z: 0, radius: 20 },
  ]);
  expect(getFigureAreas(figures, 4, camera)).toEqual([
    { x: 40, z: 0, radius: 40 },
  ]);
  // equal distances: the lower ID joins the selected group first
  const tied = [
    { id: 5, x: 10, z: 0 },
    { id: 1, x: -10, z: 0 },
    { id: 9, x: 0, z: 0 },
  ];
  expect(getFigureAreas(tied, 9, camera, 1)).toEqual([
    { x: 0, z: 0, radius: 10 },
    { x: 0, z: 0, radius: 10 },
  ]);
});
