import { part, type FarmPart } from "./farms";
import { getStadiumEvent, type StadiumEvent } from "../../population/stadium";

// The stadium stands on 19 tiles (center, first and second ring). Distances
// are in units of the hex side length; the tile centers are generated from the
// axial offsets like on the board.
export const TILE_CENTERS: readonly { x: number; z: number }[] = (() => {
  const centers: { x: number; z: number }[] = [];
  for (let dq = -2; dq <= 2; dq++) {
    for (let dr = -2; dr <= 2; dr++) {
      if (Math.abs(dq + dr) <= 2) {
        centers.push({
          x: Math.sqrt(3) * dq + (Math.sqrt(3) / 2) * dr,
          z: 1.5 * dr,
        });
      }
    }
  }
  return centers;
})();

// the two looks of the field: a pitch for matches, a stage for concerts
export type StadiumSkin = "pitch" | "stage";

const SKIN_OF_EVENT: Record<StadiumEvent, StadiumSkin> = {
  match: "pitch",
  concert: "stage",
};

// the skin of the field in the given week
export function getStadiumSkin(week: number): StadiumSkin {
  return SKIN_OF_EVENT[getStadiumEvent(week)];
}

// the field inside the stands (center tile and first ring)
export const FIELD = { width: 2.5, depth: 1.5 };
const FX = FIELD.width / 2;
const FZ = FIELD.depth / 2;

const TIERS = 3;
const TIER_WIDTH = 0.25;
const TIER_HEIGHT = 0.14;
const SX = FX + TIERS * TIER_WIDTH; // outer edge of the stands
const SZ = FZ + TIERS * TIER_WIDTH;
const SIDES_OF_FIELD = [-1, 1] as const;
const CORNER = 0.6; // radius of the rounded corners
const FACADE = 0.08; // distance of the facade from the stands
const FACADE_HEIGHT = 0.7;
const ROOF_WIDTH = 0.7;
const ROOF_Y = 0.67;
const ROOF_TILT = -0.14; // outer edge up, inner edge down

// where a visitor stands (tile-relative, hexSize 1; scaled like the parts)
export type VisitorSpot = { x: number; z: number };
export type VisitorSpots = {
  players: VisitorSpot[]; // on the pitch, 11 per half
  musicians: VisitorSpot[]; // on the stage
  crew: VisitorSpot[]; // at the speaker towers and the edge of the field
  audience: VisitorSpot[]; // on the field in front of the stage
};

// a seat in the stands: the height of its tier and the heading toward the
// center of the field (radians around y, 0 looks to +z)
export type StandSpot = VisitorSpot & { y: number; heading: number };

const STAND_COUNTS = [7, 7, 6]; // per long side and tier, 20 per side

// the 40 seats of the match visitors on the two long sides, spread over the
// three tiers
export const STAND_SPOTS: StandSpot[] = SIDES_OF_FIELD.flatMap((s) =>
  STAND_COUNTS.flatMap((count, tier) => {
    const z = s * (FZ + tier * TIER_WIDTH + TIER_WIDTH / 2);
    return Array.from({ length: count }, (_, index) => {
      const x = -FX + 0.3 + ((FIELD.width - 0.6) * index) / (count - 1);
      return {
        x,
        z,
        y: TIER_HEIGHT * (tier + 1),
        heading: Math.atan2(-x, -z),
      };
    });
  }),
);

const STAGE_X = -FX + 0.25;

// the 11 players of the team in the left half (1-4-4-2, goalkeeper first); the
// right half mirrors them
const TEAM: VisitorSpot[] = [
  [-1.1, [0]],
  [-0.85, [-0.5, -0.17, 0.17, 0.5]],
  [-0.5, [-0.5, -0.17, 0.17, 0.5]],
  [-0.15, [-0.2, 0.2]],
].flatMap(([x, zs]) => (zs as number[]).map((z) => ({ x: x as number, z })));

export const VISITOR_SPOTS: VisitorSpots = {
  players: [...TEAM, ...TEAM.map(({ x, z }) => ({ x: -x, z }))],
  musicians: [-0.4, -0.15, 0.15, 0.4].map((z) => ({ x: STAGE_X, z })),
  crew: [
    // beside the speaker towers
    ...[-0.65, -0.5, -0.35].flatMap((x) =>
      [-0.68, 0.68].map((z) => ({ x, z })),
    ),
    // along the long edges of the field
    ...[-0.2, 0.1, 0.4, 0.7, 1, 1.2].flatMap((x) =>
      [-0.68, 0.68].map((z) => ({ x, z })),
    ),
  ],
  audience: [-0.4, 0.1, 0.6, 1.1].flatMap((x) =>
    [-0.56, -0.28, 0, 0.28, 0.56].map((z) => ({ x, z })),
  ),
};

// the visitor spots of a tile with the given hex size, relative to the tile
export function getVisitorSpots(hexSize: number): VisitorSpots {
  const scale = (spots: VisitorSpot[]) =>
    spots.map(({ x, z }) => ({ x: x * hexSize, z: z * hexSize }));
  return {
    players: scale(VISITOR_SPOTS.players),
    musicians: scale(VISITOR_SPOTS.musicians),
    crew: scale(VISITOR_SPOTS.crew),
    audience: scale(VISITOR_SPOTS.audience),
  };
}

const SIDES = [-1, 1] as const;

// four closed stands with three rising tiers each, seats alternate green and
// white; the corners are rounded
function stands(): FarmPart[] {
  const parts: FarmPart[] = [];
  const along = (index: number) => (index % 2 === 0 ? "moss" : "white");
  for (const s of SIDES) {
    for (let i = 0; i < TIERS; i++) {
      const height = TIER_HEIGHT * (i + 1);
      const offset = i * TIER_WIDTH + TIER_WIDTH / 2;
      // long sides (north, south) and short sides (east, west)
      const zLength = 2 * (SX - CORNER);
      const xLength = 2 * (SZ - CORNER);
      parts.push(
        part(
          "box",
          "concrete",
          [0, height / 2, s * (FZ + offset)],
          [zLength, height, TIER_WIDTH],
        ),
        part(
          "box",
          "concrete",
          [s * (FX + offset), height / 2, 0],
          [TIER_WIDTH, height, xLength],
        ),
      );
      for (let k = 0; k < 6; k++) {
        const color = along(k + i);
        parts.push(
          part(
            "box",
            color,
            [
              -(zLength / 2) + (k + 0.5) * (zLength / 6),
              height + 0.01,
              s * (FZ + offset),
            ],
            [zLength / 6, 0.02, TIER_WIDTH * 0.8],
          ),
          part(
            "box",
            color,
            [
              s * (FX + offset),
              height + 0.01,
              -(xLength / 2) + (k + 0.5) * (xLength / 6),
            ],
            [TIER_WIDTH * 0.8, 0.02, xLength / 6],
          ),
        );
      }
    }
  }
  for (const sx of SIDES) {
    for (const sz of SIDES) {
      const x = sx * (SX - CORNER);
      const z = sz * (SZ - CORNER);
      const height = TIER_HEIGHT * TIERS;
      parts.push(
        part(
          "cylinder",
          "concrete",
          [x, height / 2, z],
          [2 * CORNER, height, 2 * CORNER],
        ),
        part(
          "cylinder",
          sx * sz > 0 ? "moss" : "white",
          [x, height + 0.01, z],
          [2 * CORNER, 0.02, 2 * CORNER],
        ),
      );
    }
  }
  return parts;
}

// dark blue solar panels over a white supporting structure with vertical
// struts all around the outside, a glazed band above the panels
function facade(): FarmPart[] {
  const parts: FarmPart[] = [];
  const fx = SX + FACADE;
  const fz = SZ + FACADE;
  const thickness = 0.06;
  const strut = (x: number, z: number) =>
    part(
      "box",
      "white",
      [x, FACADE_HEIGHT / 2, z],
      [0.05, FACADE_HEIGHT, 0.05 + thickness],
    );
  const wall = (
    x: number,
    z: number,
    length: number,
    rotation: number,
  ): FarmPart[] => [
    part("box", "white", [x, 0.05, z], [length, 0.1, thickness], rotation),
    part("box", "solar", [x, 0.35, z], [length, 0.5, thickness], rotation),
    part("box", "glass", [x, 0.64, z], [length, 0.08, thickness], rotation),
    part(
      "box",
      "white",
      [x, 0.69, z],
      [length, 0.03, thickness + 0.02],
      rotation,
    ),
  ];
  const zLength = 2 * (SX - CORNER);
  const xLength = 2 * (SZ - CORNER);
  for (const s of SIDES) {
    parts.push(
      ...wall(0, s * fz, zLength, 0),
      ...wall(s * fx, 0, xLength, Math.PI / 2),
    );
    for (let k = 0; k <= 8; k++) {
      parts.push(strut(-(zLength / 2) + (k * zLength) / 8, s * fz));
    }
    for (let k = 0; k <= 6; k++) {
      parts.push(
        part(
          "box",
          "white",
          [s * fx, FACADE_HEIGHT / 2, -(xLength / 2) + (k * xLength) / 6],
          [0.05 + thickness, FACADE_HEIGHT, 0.05],
        ),
      );
    }
  }
  // one panel on the tangent of each rounded corner
  const radius = CORNER + FACADE;
  const length = 2 * radius * Math.tan(Math.PI / 8) + thickness;
  const c = Math.SQRT1_2;
  for (const sx of SIDES) {
    for (const sz of SIDES) {
      const x = sx * (SX - CORNER) + sx * radius * c;
      const z = sz * (SZ - CORNER) + sz * radius * c;
      parts.push(...wall(x, z, length, (sx * sz * Math.PI) / 4));
    }
  }
  return parts;
}

// a continuous roof over the stands, sloping slightly inwards, with the
// floodlights as a light strip along its inner edge
function roof(): FarmPart[] {
  const parts: FarmPart[] = [];
  const outerX = SX + FACADE + 0.05;
  const outerZ = SZ + FACADE + 0.05;
  const zLength = 2 * (SX - CORNER);
  const xLength = 2 * (SZ - CORNER);
  const slope = ROOF_WIDTH / Math.cos(ROOF_TILT);
  for (const s of SIDES) {
    parts.push(
      part(
        "box",
        "white",
        [0, ROOF_Y, s * (outerZ - ROOF_WIDTH / 2)],
        [zLength, 0.03, slope],
        s > 0 ? 0 : Math.PI,
        ROOF_TILT,
      ),
      part(
        "box",
        "white",
        [s * (outerX - ROOF_WIDTH / 2), ROOF_Y, 0],
        [xLength, 0.03, slope],
        (s * Math.PI) / 2,
        ROOF_TILT,
      ),
      // light strip along the inner edges
      part(
        "box",
        "glow",
        [0, ROOF_Y - 0.06, s * (outerZ - ROOF_WIDTH)],
        [zLength, 0.03, 0.03],
      ),
      part(
        "box",
        "glow",
        [s * (outerX - ROOF_WIDTH), ROOF_Y - 0.06, 0],
        [0.03, 0.03, xLength],
      ),
    );
  }
  for (const sx of SIDES) {
    for (const sz of SIDES) {
      parts.push(
        part(
          "cylinder",
          "white",
          [sx * (SX - CORNER), ROOF_Y, sz * (SZ - CORNER)],
          [2 * (CORNER + FACADE + 0.05), 0.03, 2 * (CORNER + FACADE + 0.05)],
        ),
      );
    }
  }
  return parts;
}

// solar panels on the whole roof ring: six strips per side along the roof tilt
// with thin gaps (the white roof shows through as frame lines) and a round
// panel on each corner, a little above the roof surface
function roofPanels(): FarmPart[] {
  const parts: FarmPart[] = [];
  const outerX = SX + FACADE + 0.05;
  const outerZ = SZ + FACADE + 0.05;
  const zLength = 2 * (SX - CORNER);
  const xLength = 2 * (SZ - CORNER);
  const slope = (ROOF_WIDTH * 0.7) / Math.cos(ROOF_TILT);
  const y = ROOF_Y + 0.025;
  const segments = 6;
  const gap = 0.03;
  const strips = (length: number) =>
    Array.from(
      { length: segments },
      (_, k) => -length / 2 + ((k + 0.5) * length) / segments,
    );
  for (const s of SIDES) {
    for (const x of strips(zLength)) {
      parts.push(
        part(
          "box",
          "solar",
          [x, y, s * (outerZ - ROOF_WIDTH / 2)],
          [zLength / segments - gap, 0.01, slope],
          s > 0 ? 0 : Math.PI,
          ROOF_TILT,
        ),
      );
    }
    for (const z of strips(xLength)) {
      parts.push(
        part(
          "box",
          "solar",
          [s * (outerX - ROOF_WIDTH / 2), y, z],
          [xLength / segments - gap, 0.01, slope],
          (s * Math.PI) / 2,
          ROOF_TILT,
        ),
      );
    }
  }
  for (const sx of SIDES) {
    for (const sz of SIDES) {
      parts.push(
        part(
          "cylinder",
          "solar",
          [sx * (SX - CORNER), y, sz * (SZ - CORNER)],
          [1, 0.01, 1],
        ),
      );
    }
  }
  return parts;
}

function tree(x: number, z: number): FarmPart[] {
  return [
    part("cylinder", "bark", [x, 0.06, z], [0.05, 0.12, 0.05]),
    part("sphere", "plant", [x, 0.2, z], [0.22, 0.2, 0.22]),
  ];
}

// forecourt on the outer ring: gravel paths to the four entrances and trees
function forecourt(): FarmPart[] {
  const outer = TILE_CENTERS.filter(({ x, z }) => Math.hypot(x, z) > 2.9);
  const reachX = 3.4;
  const reachZ = 2.95;
  return [
    ...SIDES.flatMap((s) => [
      part(
        "box",
        "gravel",
        [(s * (SX + FACADE + reachX)) / 2, 0.005, 0],
        [reachX - SX - FACADE, 0.01, 0.2],
      ),
      part(
        "box",
        "gravel",
        [0, 0.005, (s * (SZ + FACADE + reachZ)) / 2],
        [0.2, 0.01, reachZ - SZ - FACADE],
      ),
    ]),
    ...outer.flatMap(({ x, z }) => tree(x, z)),
  ];
}

// grass, lines and two goals
function pitch(): FarmPart[] {
  const goal = (x: number): FarmPart[] => [
    part("box", "white", [x, 0.07, -0.12], [0.02, 0.14, 0.02]),
    part("box", "white", [x, 0.07, 0.12], [0.02, 0.14, 0.02]),
    part("box", "white", [x, 0.14, 0], [0.02, 0.02, 0.26]),
  ];
  return [
    part("box", "plant", [0, 0.01, 0], [FIELD.width, 0.02, FIELD.depth]),
    part("box", "white", [0, 0.022, 0], [0.02, 0.004, FIELD.depth - 0.08]),
    part("cylinder", "white", [0, 0.022, 0], [0.4, 0.004, 0.4]),
    part("cylinder", "plant", [0, 0.024, 0], [0.36, 0.004, 0.36]),
    ...SIDES.flatMap((s) => [
      part(
        "box",
        "white",
        [0, 0.022, s * (FZ - 0.04)],
        [FIELD.width - 0.08, 0.004, 0.02],
      ),
      part(
        "box",
        "white",
        [s * (FX - 0.04), 0.022, 0],
        [0.02, 0.004, FIELD.depth - 0.08],
      ),
      ...goal(s * (FX - 0.1)),
    ]),
  ];
}

// a roofed stage at the west end, two speaker towers, the audience area
function stage(): FarmPart[] {
  const posts = [-0.6, 0.6].flatMap((z) =>
    [STAGE_X - 0.22, STAGE_X + 0.22].map((x) =>
      part("box", "darkWood", [x, 0.3, z], [0.03, 0.5, 0.03]),
    ),
  );
  const speakers = [-0.7, 0.7].map((z) =>
    part("box", "darkGlass", [STAGE_X + 0.1, 0.2, z], [0.1, 0.4, 0.1]),
  );
  return [
    part("box", "earth", [0, 0.01, 0], [FIELD.width, 0.02, FIELD.depth]),
    part("box", "wood", [STAGE_X, 0.06, 0], [0.5, 0.12, 1.4]),
    ...posts,
    part("prism", "roof", [STAGE_X, 0.58, 0], [1.5, 0.12, 0.5], Math.PI / 2),
    ...speakers,
  ];
}

// Parts of the stadium relative to its center tile: an arena with rounded
// corners (four stands, roof with a light strip, solar facade) and a
// forecourt, plus the field in the given skin (pitch or stage). Pure and
// deterministic. hexSize is the side length of a hex; the parts are designed
// for 1.
export function getStadiumLayout(
  hexSize: number,
  skin: StadiumSkin = "pitch",
): FarmPart[] {
  const parts: FarmPart[] = [
    ...stands(),
    ...facade(),
    ...roof(),
    ...roofPanels(),
    ...forecourt(),
    ...(skin === "pitch" ? pitch() : stage()),
  ];
  return parts.map((p) => ({
    ...p,
    x: p.x * hexSize,
    y: p.y * hexSize,
    z: p.z * hexSize,
    width: p.width * hexSize,
    height: p.height * hexSize,
    depth: p.depth * hexSize,
  }));
}
