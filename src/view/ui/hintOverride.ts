import type { OverviewHint } from "../../stats/overview";

// Test seam of the dev hooks (pure): a hint that the satisfaction tile of the
// overview shows instead of the one of the rules, so that the e2e tests reach
// every kind of action.

let override: OverviewHint | undefined;

export function setHintOverride(hint: OverviewHint | undefined) {
  override = hint;
}

export function getHintOverride(): OverviewHint | undefined {
  return override;
}
