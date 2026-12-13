import { expect, test } from "vitest";
import {
  PART_BICYCLE,
  PART_HAIR,
  getAccessoryGeometry,
} from "../../../src/view/3d/settlerAccessories";

test("the geometry holds both shapes, every vertex knows its part", () => {
  const triangle = (offset: number) => ({
    positions: [offset, 0, 0, offset + 1, 0, 0, offset, 1, 0],
    normals: [0, 0, 1, 0, 0, 1, 0, 0, 1],
    indices: [0, 1, 2],
  });
  const geometry = getAccessoryGeometry(triangle(0), triangle(5));
  expect(geometry.positions).toHaveLength(18);
  expect(geometry.normals).toHaveLength(18);
  // the indices of the second shape follow the vertices of the first
  expect(geometry.indices).toEqual([0, 1, 2, 3, 4, 5]);
  expect(geometry.kinds).toEqual([
    PART_HAIR,
    PART_HAIR,
    PART_HAIR,
    PART_BICYCLE,
    PART_BICYCLE,
    PART_BICYCLE,
  ]);
  expect(PART_HAIR).not.toBe(PART_BICYCLE);
});
