import { expect, test } from "vitest";
import { getExtentX } from "../../../src/view/3d/meshExtent";

test("the extent is the west and east end of the bounding box", () => {
  const mesh = {
    getBoundingInfo: () => ({
      boundingBox: { minimumWorld: { x: -3 }, maximumWorld: { x: 7 } },
    }),
  };
  expect(getExtentX(mesh)).toEqual({ minX: -3, maxX: 7 });
});
