// stands of a forest tile (pure): every forest tile has STANDS_PER_TILE stands,
// each worth one wood when mature. A stand that was cut stores the week of the
// cut; it is a sapling from SAPLING_WEEKS and mature again after
// REGROWTH_WEEKS. A stand without a stored week is mature.

export const STANDS_PER_TILE = 3;
export const SAPLING_WEEKS = 8;
export const REGROWTH_WEEKS = 26;

// the part of a placed forest or cleared tile that belongs to the stands
export type StandTile = {
  // weeks of the cuts of the stands that were cut (at most STANDS_PER_TILE)
  cutWeeks?: number[];
};

export type StandState = {
  mature: number;
  saplings: number;
  // weeks until each stand that is still growing is mature, soonest first
  timers: number[];
};

// whether a stand cut in `cutWeek` is mature in `week`
function isMature(cutWeek: number, week: number): boolean {
  return week - cutWeek >= REGROWTH_WEEKS;
}

// the weeks of the stands that have not grown back
function growingWeeks(tile: StandTile, week: number): number[] {
  return (tile.cutWeeks ?? []).filter((cutWeek) => !isMature(cutWeek, week));
}

export function getMatureStands(tile: StandTile, week: number): number {
  return STANDS_PER_TILE - growingWeeks(tile, week).length;
}

export function getStandState(tile: StandTile, week: number): StandState {
  const growing = growingWeeks(tile, week);
  return {
    mature: STANDS_PER_TILE - growing.length,
    saplings: growing.filter((cutWeek) => week - cutWeek >= SAPLING_WEEKS)
      .length,
    timers: growing
      .map((cutWeek) => cutWeek + REGROWTH_WEEKS - week)
      .sort((a, b) => a - b),
  };
}

// increases with every cut, so that caches of the ecology notice it
let standsVersion = 0;

export function getStandsVersion(): number {
  return standsVersion;
}

// the tiles whose stands were cut since the board last asked (the board keeps
// the ecology per tile and looks only at these)
let cutTiles: StandTile[] = [];

export function takeCutTiles(): StandTile[] {
  const taken = cutTiles;
  cutTiles = [];
  return taken;
}

// cuts up to `count` mature stands of the tile in `week`; returns how many
export function cutStands(tile: StandTile, week: number, count: number) {
  standsVersion++;
  cutTiles.push(tile);
  const cut = Math.min(count, getMatureStands(tile, week));
  const cutWeeks = growingWeeks(tile, week);
  for (let i = 0; i < cut; i++) {
    cutWeeks.push(week);
  }
  tile.cutWeeks = cutWeeks;
  return cut;
}

// all stands freshly cut in `week` (for cleared land that became forest)
export function freshlyCut(week: number): number[] {
  return Array.from({ length: STANDS_PER_TILE }, () => week);
}

// ecology of a forest tile: 0.5 without a mature stand, 1 with all of them
export function getForestEcology(mature: number): number {
  return 0.5 + (0.5 * mature) / STANDS_PER_TILE;
}
