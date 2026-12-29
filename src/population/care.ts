import { random } from "./residents";

// Care at home (pure, no React and no Babylon): a share of the retirees that
// grows with age needs care; care workers of a care center within reach look
// after them.

// a care worker looks after this many residents; a care center has at most
// CARE_CAPACITY of them (its 10 workers)
export const CARE_PER_WORKER = 5;
export const CARE_CAPACITY = 50;

// the share of the residents who need care by age (65 to 90: Destatis for 2023
// at 70 to 74 and from 90, the rest is estimated); straight lines in between
const CARE_SHARES: readonly (readonly [age: number, share: number])[] = [
  [65, 0.05],
  [70, 0.1],
  [75, 0.18],
  [80, 0.33],
  [85, 0.55],
  [90, 0.87],
];

// the share of the residents of the age who need care: 0 before 65, 87 % from 90
export function getCareShare(age: number): number {
  const [firstAge] = CARE_SHARES[0];
  const [lastAge, lastShare] = CARE_SHARES[CARE_SHARES.length - 1];
  if (age < firstAge) {
    return 0;
  }
  if (age >= lastAge) {
    return lastShare;
  }
  const index = CARE_SHARES.findIndex(([from]) => from > age) - 1;
  const [from, low] = CARE_SHARES[index];
  const [to, high] = CARE_SHARES[index + 1];
  return low + ((high - low) * (age - from)) / (to - from);
}

// The fixed draw of a resident for the need of care, in [0, 1): derived from
// the roster seed and the resident ID only, so it never changes.
export function drawForCare(seed: number, residentId: number): number {
  return random({
    seed: seed ^ Math.imul(residentId, 0x9e3779b1) ^ 0x2c1b3c6d,
  });
}

// whether the resident needs care at the age: once the share of their age
// exceeds their draw, so whoever needs care keeps needing it
export function needsCare(
  seed: number,
  residentId: number,
  age: number,
): boolean {
  return getCareShare(age) > drawForCare(seed, residentId);
}

// the workers a care center with the given residents needs, at most `max`
export function getCareWorkersNeeded(residents: number, max: number): number {
  return Math.min(max, Math.ceil(residents / CARE_PER_WORKER));
}

// the residents a care center with the given workers looks after: the first
// (oldest) of those assigned
export function getCaredFor(residents: number[], workers: number): number[] {
  return residents.slice(0, workers * CARE_PER_WORKER);
}
