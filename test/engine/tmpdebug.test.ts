import { expect, test } from "vitest";
import * as areas from "../../src/engine/areas";
import * as board from "../../src/engine/board";

test("on the full board the sea reaches from the shore to the skybox wall", () => {
  for (let i = 0; i < board.MAX_EXPANSIONS; i++) {
    board.expandBoard();
  }
  const rows = new Set<number>();
  for (let r = 30; r <= 80; r++) {
    for (let q = -400; q <= 300; q++) {
      if (areas.getArea({ q, r }) === "sea") {
        rows.add(r);
      }
    }
  }
  // the shore of the bands lies at z = 55.2, the wall at z = 100
  expect(Math.min(...rows)).toBeGreaterThanOrEqual(36);
  expect(Math.max(...rows)).toBe(66);
});
