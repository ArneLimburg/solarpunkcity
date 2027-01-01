import { expect, test } from "vitest";
import {
  formatAmount,
  formatKwh,
  formatSigned,
  getAmountCount,
} from "../../../src/view/ui/numberFormat";

test("the default rounds to the nearest whole number, half away from zero", () => {
  expect(formatAmount(27.77777777777778)).toBe("28");
  expect(formatAmount(10.8)).toBe("11");
  expect(formatAmount(0.5)).toBe("1");
  expect(formatAmount(2.4)).toBe("2");
  expect(formatAmount(-0.5)).toBe("−1");
  expect(formatAmount(-2.4)).toBe("−2");
});

test("a stock is rounded down and a missing amount up", () => {
  expect(formatAmount(4.9, "floor")).toBe("4");
  expect(formatAmount(5.0000000001, "floor")).toBe("5");
  expect(formatAmount(4.9999999999999, "floor")).toBe("5");
  expect(formatAmount(0.2, "ceil")).toBe("1");
  expect(formatAmount(3, "ceil")).toBe("3");
  expect(formatAmount(3.0000000001, "ceil")).toBe("3");
});

test("a positive amount that rounds to 0 is <1", () => {
  expect(formatAmount(0.1)).toBe("<1");
  expect(formatAmount(0.4, "floor")).toBe("<1");
  expect(formatAmount(0.4)).toBe("<1");
  expect(formatAmount(-0.1)).toBe("−<1");
});

test("0 and floating point noise are 0", () => {
  expect(formatAmount(0)).toBe("0");
  expect(formatAmount(1e-12)).toBe("0");
  expect(formatAmount(-1e-12, "ceil")).toBe("0");
});

test("the thousands separator follows the language", () => {
  expect(formatAmount(27000, "round", "en")).toBe("27,000");
  expect(formatAmount(27000, "round", "de")).toBe("27.000");
});

test("a signed value has a sign and the nearest whole number", () => {
  expect(formatSigned(3.5)).toBe("+4");
  expect(formatSigned(-3.5)).toBe("−4");
  expect(formatSigned(-0.3)).toBe("−<1");
  expect(formatSigned(0.2)).toBe("+<1");
  expect(formatSigned(0.5)).toBe("+1");
  expect(formatSigned(-0.5)).toBe("−1");
  expect(formatSigned(0)).toBe("0");
  expect(formatSigned(1e-12)).toBe("0");
  expect(formatSigned(0, undefined, "±0")).toBe("±0");
  expect(formatSigned(-1e-12, undefined, "±0")).toBe("±0");
  expect(formatSigned(12000, "de")).toBe("+12.000");
});

test("the count of a plural is at least 1 for a positive amount", () => {
  expect(getAmountCount(0.1)).toBe(1);
  expect(getAmountCount(1.4)).toBe(1);
  expect(getAmountCount(2.5)).toBe(3);
  expect(getAmountCount(0)).toBe(0);
  expect(getAmountCount(1e-12)).toBe(0);
  expect(getAmountCount(4.9, "floor")).toBe(4);
});

test("energy is shown as kWh", () => {
  expect(formatKwh(0.335, "en")).toBe("335 kWh");
  expect(formatKwh(27, "en")).toBe("27,000 kWh");
  expect(formatKwh(27, "de")).toBe("27.000 kWh");
  expect(formatKwh(0)).toBe("0 kWh");
  expect(formatKwh(0.0004, "en")).toBe("<1 kWh");
  expect(formatKwh(0.0004, "en", "ceil")).toBe("1 kWh");
});
