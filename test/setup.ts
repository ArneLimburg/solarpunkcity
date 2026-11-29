import { beforeEach, vi } from "vitest";

// The game draws its seeds (weather, roster with the ages of the residents) from
// Math.random when its module loads. A fixed value makes every game the same,
// so the life stages of the residents cannot make a test flaky.
beforeEach(() => {
  vi.spyOn(Math, "random").mockReturnValue(0.5);
});
