// Helpers of the save data (pure): a restore function checks all of its data
// with these before it changes any state and throws on impossible data.

export function check(condition: boolean, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Invalid save data: ${message}`);
  }
}

export function isInteger(value: unknown): value is number {
  return Number.isInteger(value);
}

export function isNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}
