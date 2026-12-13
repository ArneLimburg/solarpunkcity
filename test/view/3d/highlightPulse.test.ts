import { expect, test } from "vitest";
import {
  HIGHLIGHT_ALPHA_MAX,
  HIGHLIGHT_ALPHA_MIN,
  HIGHLIGHT_PERIOD_MS,
  getHighlightAlpha,
} from "../../../src/view/3d/highlightPulse";

test("the opacity pulses slowly between 35 % and 60 %", () => {
  const quarter = HIGHLIGHT_PERIOD_MS / 4;
  expect(getHighlightAlpha(quarter, false)).toBeCloseTo(HIGHLIGHT_ALPHA_MAX);
  expect(getHighlightAlpha(3 * quarter, false)).toBeCloseTo(
    HIGHLIGHT_ALPHA_MIN,
  );
  expect(getHighlightAlpha(0, false)).toBeCloseTo(0.475);
  for (let time = 0; time < 2 * HIGHLIGHT_PERIOD_MS; time += 100) {
    const alpha = getHighlightAlpha(time, false);
    expect(alpha).toBeGreaterThanOrEqual(HIGHLIGHT_ALPHA_MIN - 1e-9);
    expect(alpha).toBeLessThanOrEqual(HIGHLIGHT_ALPHA_MAX + 1e-9);
  }
});

test("with reduced motion the opacity is static", () => {
  const alphas = [0, 500, 1234, 99999].map((time) =>
    getHighlightAlpha(time, true),
  );
  expect(new Set(alphas).size).toBe(1);
  expect(alphas[0]).toBeCloseTo(0.475);
});
