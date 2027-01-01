// the wood and planks that lie in the finished buildings with a storage (pure):
// every such building has its own stock up to its own capacity; the game state
// holds the sum, what is above all capacities (granted material) is a
// remainder that belongs to no building and that every consumer can use
import type { HexCoordinates, PlacedBuilding } from "./board";
import { getExtensionCapacityFactor } from "./extensions";
import { hexDistance } from "./hexGeometry";

// the materials that orders move between buildings
export const ORDER_MATERIALS = [
  "wood",
  "planks",
  "ore",
  "stone",
  "steel",
  "concrete",
] as const;

export type OrderMaterial = (typeof ORDER_MATERIALS)[number];

// food lies in the buildings too, but no order moves it yet
export const STOCK_MATERIALS = [...ORDER_MATERIALS, "food"] as const;

export type StockMaterial = (typeof STOCK_MATERIALS)[number];

const EPSILON = 1e-9;

// the food capacity of a building: two weeks of the full harvest of a producer
// (extra floors scale it), the storage of a supermarket
export function getFoodCapacity(placed: PlacedBuilding): number {
  return (
    (placed.building.storage?.food ?? 0) *
    getExtensionCapacityFactor(placed.extensions, placed.building.type)
  );
}

// the capacity of a building for a material
function getStockCapacity(
  placed: PlacedBuilding,
  material: StockMaterial,
): number {
  return material === "food"
    ? getFoodCapacity(placed)
    : (placed.building.storage?.[material] ?? 0);
}

// the stock a building holds
export function getStock(
  placed: PlacedBuilding,
  material: StockMaterial,
): number {
  return placed.stock?.[material] ?? 0;
}

function setStock(
  placed: PlacedBuilding,
  material: StockMaterial,
  value: number,
) {
  placed.stock = {
    ...placed.stock,
    [material]: Math.max(0, value),
  };
}

// the finished buildings with a storage for the material, in placement order
export function getStorages(
  finished: PlacedBuilding[],
  material: StockMaterial,
): PlacedBuilding[] {
  return finished
    .filter((placed) => getStockCapacity(placed, material) > 0)
    .sort((a, b) => a.sequence - b.sequence);
}

// the sum of the stocks
export function getTotalStock(
  storages: PlacedBuilding[],
  material: StockMaterial,
): number {
  return storages.reduce((sum, placed) => sum + getStock(placed, material), 0);
}

// puts material into the storages: the producer first if it is one, then the
// others in placement order, each up to its capacity; returns what fits nowhere
export function addToStocks(
  storages: PlacedBuilding[],
  material: StockMaterial,
  amount: number,
  producer?: PlacedBuilding,
): number {
  const ordered = [
    ...storages.filter((placed) => placed === producer),
    ...storages.filter((placed) => placed !== producer),
  ];
  let rest = amount;
  for (const placed of ordered) {
    const free =
      getStockCapacity(placed, material) - getStock(placed, material);
    const added = Math.min(rest, Math.max(0, free));
    setStock(placed, material, getStock(placed, material) + added);
    rest -= added;
  }
  return Math.max(0, rest);
}

// takes material from the nearest storage first (hex distance, ties in
// placement order); returns what was taken, which is less than the amount if
// the storages hold less (the rest comes from the remainder)
export function takeFromStocks(
  storages: PlacedBuilding[],
  material: StockMaterial,
  amount: number,
  from: HexCoordinates,
): number {
  const nearest = [...storages].sort(
    (a, b) =>
      hexDistance(a.center, from) - hexDistance(b.center, from) ||
      a.sequence - b.sequence,
  );
  let rest = amount;
  for (const placed of nearest) {
    const taken = Math.min(rest, getStock(placed, material));
    setStock(placed, material, getStock(placed, material) - taken);
    rest -= taken;
  }
  return amount - rest;
}

// takes material from the storages in the order given (placement order);
// returns what was taken
export function takeInOrder(
  storages: PlacedBuilding[],
  material: StockMaterial,
  amount: number,
): number {
  let rest = amount;
  for (const placed of storages) {
    rest -= takeFromStock(placed, material, rest);
  }
  return amount - rest;
}

// takes material from one building; returns what was taken
export function takeFromStock(
  placed: PlacedBuilding,
  material: StockMaterial,
  amount: number,
): number {
  const taken = Math.min(amount, getStock(placed, material));
  setStock(placed, material, getStock(placed, material) - taken);
  return taken;
}

// the stock of buildings that go away moves into the free space of the others;
// returns what is lost
export function relocateStock(
  removed: PlacedBuilding[],
  others: PlacedBuilding[],
  material: StockMaterial,
): number {
  let lost = 0;
  for (const placed of removed) {
    lost += addToStocks(others, material, getStock(placed, material));
    setStock(placed, material, 0);
  }
  return lost;
}

// makes the stocks add up to at most the total of the game state: the excess
// is taken from the storages nearest to the place of the change
export function trimStocks(
  storages: PlacedBuilding[],
  material: StockMaterial,
  total: number,
  from: HexCoordinates,
) {
  const excess = getTotalStock(storages, material) - total;
  if (excess > EPSILON) {
    takeFromStocks(storages, material, excess, from);
  }
}
