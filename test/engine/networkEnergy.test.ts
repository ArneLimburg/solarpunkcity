import { expect, test } from "vitest";
import {
  getEnergyReason,
  getNetworkListing,
  type NetworkSummary,
} from "../../src/engine/networkEnergy";

function summary(overrides: Partial<NetworkSummary>): NetworkSummary {
  return {
    produced: 5,
    used: 5,
    missing: 0,
    unpowered: 0,
    notConnected: false,
    hasProducer: true,
    hasConsumer: true,
    oldest: 0,
    ...overrides,
  };
}

test("the reason is not connected or the missing energy", () => {
  expect(getEnergyReason(summary({ notConnected: true }))).toEqual({
    kind: "notConnected",
  });
  expect(getEnergyReason(summary({ missing: 6 }))).toEqual({
    kind: "short",
    missing: 6,
  });
});

test("networks with missing energy come first, the most missing first", () => {
  const listing = getNetworkListing([
    summary({ oldest: 1 }),
    summary({ oldest: 2, missing: 2, unpowered: 1 }),
    summary({ oldest: 3, missing: 6, unpowered: 2 }),
    summary({ oldest: 0 }),
  ]);
  expect(listing.networks.map(({ oldest }) => oldest)).toEqual([3, 2, 0, 1]);
  expect(listing.visible).toBe(true);
});

test("networks without consumer and producer are left out", () => {
  const listing = getNetworkListing([
    summary({}),
    summary({ hasProducer: false, hasConsumer: false, oldest: 4 }),
  ]);
  expect(listing.networks).toHaveLength(1);
  expect(listing.visible).toBe(false);
});

test("unconnected networks are one line and count towards the list", () => {
  const listing = getNetworkListing([
    summary({}),
    summary({
      notConnected: true,
      unpowered: 2,
      hasProducer: false,
      oldest: 5,
    }),
    summary({
      notConnected: true,
      unpowered: 1,
      hasProducer: false,
      oldest: 6,
    }),
  ]);
  expect(listing.networks).toHaveLength(1);
  expect(listing.notConnected).toBe(3);
  expect(listing.visible).toBe(true);
});

test("a single network is hidden", () => {
  expect(getNetworkListing([summary({})]).visible).toBe(false);
  expect(getNetworkListing([]).visible).toBe(false);
});
