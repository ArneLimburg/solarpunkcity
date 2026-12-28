import type { PlacedBuilding } from "./board";
import type { NetworkEnergyReport } from "./productionTick";
import { hasNoSource } from "./powerSigns";

// a power network with its energy of the last week and whether it is connected
// to a source (same rule as the sign on the map)
export type NetworkSummary = {
  produced: number;
  used: number;
  missing: number;
  unpowered: number; // buildings without energy
  notConnected: boolean;
  hasProducer: boolean;
  hasConsumer: boolean;
  oldest: number; // sequence of the oldest building
};

// why a building has no energy
export type EnergyReason =
  | { kind: "notConnected" }
  | { kind: "short"; missing: number };

export type NetworkListing = {
  // connected networks with a consumer or a producer, those with missing
  // energy first
  networks: NetworkSummary[];
  // buildings without energy in networks that are not connected
  notConnected: number;
  // the list is shown only with more than one network
  visible: boolean;
};

export function summarizeNetwork(
  report: NetworkEnergyReport,
  isSupplyingNow: (placed: PlacedBuilding) => boolean,
  energyAchieved: boolean,
): NetworkSummary {
  return {
    produced: report.produced,
    used: report.used,
    missing: report.deficit,
    unpowered: report.unpowered.length,
    notConnected:
      energyAchieved && hasNoSource(report.buildings, isSupplyingNow),
    hasProducer: report.produced > 0,
    hasConsumer: report.hasConsumer,
    oldest: Math.min(...report.buildings.map(({ sequence }) => sequence)),
  };
}

// the reason of a building without energy
export function getEnergyReason(network: NetworkSummary): EnergyReason {
  return network.notConnected
    ? { kind: "notConnected" }
    : { kind: "short", missing: network.missing };
}

// the networks for the energy page: networks with a consumer or a producer,
// missing energy first, then by age; not connected networks are summed up
export function getNetworkListing(summaries: NetworkSummary[]): NetworkListing {
  const relevant = summaries.filter(
    (network) => network.hasConsumer || network.hasProducer,
  );
  const notConnected = relevant
    .filter((network) => network.notConnected)
    .reduce((sum, network) => sum + network.unpowered, 0);
  const networks = relevant
    .filter((network) => !network.notConnected)
    .sort(
      (a, b) =>
        Number(b.missing > 0) - Number(a.missing > 0) ||
        b.missing - a.missing ||
        a.oldest - b.oldest,
    );
  return {
    networks,
    notConnected,
    visible: networks.length + (notConnected > 0 ? 1 : 0) > 1,
  };
}
