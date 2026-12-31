import { expect, test } from "vitest";
import {
  PART_BICYCLE,
  PART_CARGO_BIKE,
  PART_CRATE,
  PART_HAIR,
  getAccessoryGeometry,
} from "../../../src/view/3d/settlerAccessories";

test("the geometry holds all shapes, every vertex knows its part", () => {
  const triangle = (offset: number) => ({
    positions: [offset, 0, 0, offset + 1, 0, 0, offset, 1, 0],
    normals: [0, 0, 1, 0, 0, 1, 0, 0, 1],
    indices: [0, 1, 2],
  });
  const geometry = getAccessoryGeometry(
    triangle(0),
    triangle(5),
    triangle(10),
    triangle(15),
  );
  expect(geometry.positions).toHaveLength(36);
  expect(geometry.normals).toHaveLength(36);
  // the indices of every shape follow the vertices of the shapes before it
  expect(geometry.indices).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  expect(geometry.kinds).toEqual([
    ...[PART_HAIR, PART_HAIR, PART_HAIR],
    ...[PART_BICYCLE, PART_BICYCLE, PART_BICYCLE],
    ...[PART_CARGO_BIKE, PART_CARGO_BIKE, PART_CARGO_BIKE],
    ...[PART_CRATE, PART_CRATE, PART_CRATE],
  ]);
  expect(
    new Set([PART_HAIR, PART_BICYCLE, PART_CARGO_BIKE, PART_CRATE]).size,
  ).toBe(4);
});
