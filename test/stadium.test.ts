import { expect, test } from "vitest";
import {
  getStadiumEvent,
  hasEventAccess,
  STADIUM_ACCESS_WEEKS,
  STADIUM_CAPACITY,
} from "../src/stadium";

test("even weeks are matches, odd weeks concerts", () => {
  expect(getStadiumEvent(0)).toBe("match");
  expect(getStadiumEvent(1)).toBe("concert");
  expect(getStadiumEvent(2)).toBe("match");
  expect(getStadiumEvent(7)).toBe("concert");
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
