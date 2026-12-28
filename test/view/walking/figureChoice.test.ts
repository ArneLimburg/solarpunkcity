import { expect, test } from "vitest";
import { getFigureAreas } from "../../../src/view/walking/figureChoice";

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
