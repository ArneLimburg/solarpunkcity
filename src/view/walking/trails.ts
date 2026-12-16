// Wear trails (pure view state): every edge remembers how much settlers walked on it.
// Wear grows by one per completed edge and halves every HALF_LIFE seconds of the walker clock.

export type TrailLevel = "none" | "narrow" | "wide" | "bikePath";

export type Trail = { edge: string; wear: number; level: TrailLevel };

export const WEAR_PER_EDGE = 1;
// seconds of the walker clock (what `advanceWalker` gets) until the wear halves
export const HALF_LIFE = 120;
// entries with less wear are dropped
export const MIN_WEAR = 0.01;
// none -> narrow at this wear or more
export const NARROW_WEAR = 3;
// narrow -> wide at this wear or more
export const WIDE_WEAR = 12;
// wide -> narrow below this wear
export const WIDE_KEEP_WEAR = 6;
// narrow -> none below this wear
export const NARROW_KEEP_WEAR = 1.5;

// wide -> bike path at this wear or more
export const BIKE_PATH_WEAR = 30;
// bike path -> wide below this wear
export const BIKE_PATH_KEEP_WEAR = 20;

export function getLevel(wear: number, current: TrailLevel): TrailLevel {
  if (wear >= BIKE_PATH_WEAR) {
    return "bikePath";
  }
  if (current === "bikePath" && wear >= BIKE_PATH_KEEP_WEAR) {
    return "bikePath";
  }
  if (wear >= WIDE_WEAR) {
    return "wide";
  }
  if (current === "wide" && wear >= WIDE_KEEP_WEAR) {
    return "wide";
  }
  if (wear >= NARROW_WEAR) {
    return "narrow";
  }
  if (current !== "none" && wear >= NARROW_KEEP_WEAR) {
    return "narrow";
  }
  return "none";
}

// weight of a trail level when routes of equal length are compared
export const TRAIL_PREFERENCE: Record<TrailLevel, number> = {
  none: 0,
  narrow: 1,
  wide: 2,
  bikePath: 3,
};

export type Trails = {
  // one wear per completed edge (keys as `Walker.edges`)
  addEdges: (edges: string[]) => void;
  // lets the wear decay by the elapsed seconds
  advance: (seconds: number) => void;
  getTrails: () => Trail[];
  // the level of an edge (none without an entry)
  getEdgeLevel: (edge: string) => TrailLevel;
  // rises only when the level of an edge changes
  getVersion: () => number;
};

export function createTrails(): Trails {
  const entries = new Map<string, { wear: number; level: TrailLevel }>();
  let version = 0;

  const update = (edge: string, entry: { wear: number; level: TrailLevel }) => {
    const level = getLevel(entry.wear, entry.level);
    if (level !== entry.level) {
      entry.level = level;
      version++;
    }
    if (entry.wear < MIN_WEAR) {
      entries.delete(edge);
    }
  };

  return {
    addEdges: (edges) => {
      for (const edge of edges) {
        const entry = entries.get(edge) ?? { wear: 0, level: "none" };
        entry.wear += WEAR_PER_EDGE;
        entries.set(edge, entry);
        update(edge, entry);
      }
    },
    advance: (seconds) => {
      const factor = 0.5 ** (seconds / HALF_LIFE);
      for (const [edge, entry] of entries) {
        entry.wear *= factor;
        update(edge, entry);
      }
    },
    getTrails: () =>
      [...entries].map(([edge, { wear, level }]) => ({ edge, wear, level })),
    getEdgeLevel: (edge) => entries.get(edge)?.level ?? "none",
    getVersion: () => version,
  };
}
