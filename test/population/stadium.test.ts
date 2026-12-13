import { expect, test } from "vitest";
import {
  getStadiumEvent,
  hasEventAccess,
  STADIUM_ACCESS_WEEKS,
  STADIUM_BLOCK_WEEKS,
  STADIUM_CAPACITY,
} from "../../src/population/stadium";

test("matches and concerts alternate in four-week blocks", () => {
  for (const week of [0, 3, 8, 11]) {
    expect(getStadiumEvent(week)).toBe("match");
  }
  for (const week of [4, 7, 12]) {
    expect(getStadiumEvent(week)).toBe("concert");
  }
  expect(STADIUM_BLOCK_WEEKS).toBe(4);
  expect(STADIUM_CAPACITY).toBe(200);
  expect(STADIUM_ACCESS_WEEKS).toBe(2);
});

test("access lasts for the week of the event and the following one", () => {
  expect(hasEventAccess(undefined, 5)).toBe(false);
  expect(hasEventAccess(4, 3)).toBe(false);
  expect(hasEventAccess(4, 4)).toBe(true);
  expect(hasEventAccess(4, 5)).toBe(true);
  expect(hasEventAccess(4, 6)).toBe(false);
});
