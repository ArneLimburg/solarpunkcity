import { getPlacedFootprint, type PlacedBuilding } from "../../engine/board";

// the tints of the power networks as RGB tuples; with more networks than
// colors, the colors repeat
export const NETWORK_COLORS: [number, number, number][] = [
  [0.95, 0.75, 0.1],
  [0.2, 0.6, 1],
  [0.9, 0.3, 0.6],
  [0.4, 0.85, 0.4],
  [0.7, 0.45, 0.95],
  [1, 0.55, 0.15],
];

export type TintedTile = { q: number; r: number; color: number };

// every footprint tile of every network with the index of its color in
// NETWORK_COLORS (network i gets color i modulo the number of colors)
export function getNetworkTints(networks: PlacedBuilding[][]): TintedTile[] {
  return networks.flatMap((network, index) =>
    network.flatMap((placed) =>
      getPlacedFootprint(placed).map(({ q, r }) => ({
        q,
        r,
        color: index % NETWORK_COLORS.length,
      })),
    ),
  );
}
