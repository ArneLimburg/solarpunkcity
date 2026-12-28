import { expect, test } from "vitest";
import {
  MAX_FIGURES,
  NEAR_SELECTED,
  chooseFigures,
  type FigureGroup,
  type ShownFigure,
} from "../../src/population/figureChoice";

// residents on a line, one home each: resident i lives at x = i
function line(count: number): FigureGroup[] {
  return Array.from({ length: count }, (_, id) => ({ x: id, z: 0, ids: [id] }));
}

// the figures of the residents for which `shown` is true; they stand at home
function figuresOf(
  count: number,
  shown: (id: number) => boolean,
): ShownFigure[] {
  return Array.from({ length: count }, (_, id) => id)
    .filter(shown)
    .map((id) => ({ id, x: id, z: 0, inView: true }));
}

const origin = { x: 0, z: 0 };
const at = (id: number) => ({ id, x: id, z: 0 });

test("up to the limit everybody has a figure", () => {
  expect(chooseFigures(line(MAX_FIGURES), undefined, [], origin).size).toBe(
    MAX_FIGURES,
  );
  expect(chooseFigures(line(3), at(1), [], origin)).toEqual(new Set([0, 1, 2]));
});

test("above the limit exactly 1,000 have a figure, the nearest to the camera", () => {
  const chosen = chooseFigures(line(1500), undefined, [], origin);
  expect(chosen.size).toBe(MAX_FIGURES);
  expect(chosen.has(999)).toBe(true);
  expect(chosen.has(1000)).toBe(false);
  const other = chooseFigures(line(1500), undefined, [], { x: 1500, z: 0 });
  expect(other.has(500)).toBe(true);
  expect(other.has(499)).toBe(false);
});

test("the selected resident and the 200 nearest to it come first", () => {
  const chosen = chooseFigures(line(3000), at(2000), [], origin);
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
  const chosen = chooseFigures(line(3000), at(10), [], origin);
  expect(chosen.size).toBe(MAX_FIGURES);
  expect([...chosen].every((id) => id < MAX_FIGURES)).toBe(true);
  expect(chosen.has(999)).toBe(true);
});

test("ties go to the older group, the residents of a home come together", () => {
  const groups: FigureGroup[] = [
    { x: 1, z: 0, ids: [5, 3] },
    { x: 1, z: 0, ids: [4] },
    { x: 1, z: 0, ids: [1, 2, 0] },
  ];
  expect(chooseFigures(groups, undefined, [], origin, 3)).toEqual(
    new Set([5, 3, 4]),
  );
  expect(
    chooseFigures(groups, { id: 0, x: 1, z: 0 }, [], origin, 3, 1),
  ).toEqual(new Set([0, 5, 3]));
});

test("figures in view stay, the others are swapped", () => {
  // the figures of 1,000..1,099 are in view, far from the camera
  const shown = figuresOf(1500, (id) => id >= 1000 && id < 1100);
  const chosen = chooseFigures(line(1500), undefined, shown, origin);
  expect(chosen.size).toBe(MAX_FIGURES);
  for (let id = 1000; id < 1100; id++) {
    expect(chosen.has(id)).toBe(true);
  }
  expect(chosen.has(899)).toBe(true);
  expect(chosen.has(900)).toBe(false);
  // a figure out of view is swapped
  const out = shown.map((figure) =>
    figure.id === 1050 ? { ...figure, inView: false } : figure,
  );
  expect(chooseFigures(line(1500), undefined, out, origin).has(1050)).toBe(
    false,
  );
});

test("a selection takes the slots of the figures in view that are farthest from the camera", () => {
  // every figure is in view, the selected resident has none
  const shown = figuresOf(1500, (id) => id < MAX_FIGURES);
  const chosen = chooseFigures(line(1500), at(1400), shown, origin);
  expect(chosen.size).toBe(MAX_FIGURES);
  expect(chosen.has(1400)).toBe(true);
  expect(chosen.has(1300)).toBe(true);
  expect(chosen.has(1500 - 1)).toBe(true);
  // 201 residents around 1,400, the 799 figures nearest to the camera stay
  expect(chosen.has(798)).toBe(true);
  expect(chosen.has(799)).toBe(false);
});

test("figures in view at the same distance: the lower ID first", () => {
  const groups: FigureGroup[] = [{ x: 0, z: 0, ids: [0, 1, 2, 3, 4] }];
  const shown = [4, 2, 3].map((id) => ({ id, x: 1, z: 0, inView: true }));
  expect(chooseFigures(groups, undefined, shown, origin, 2)).toEqual(
    new Set([2, 3]),
  );
});
