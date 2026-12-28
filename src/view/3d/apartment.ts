import { deciduousTree, part, rotateY, type FarmPart } from "./farms";

const STORIES = 5;
const STORY_HEIGHT = 0.3;
const TOWER = 0.8;
const HEIGHT = STORIES * STORY_HEIGHT;
const FACE = TOWER / 2 + 0.01; // distance of facade details from the center
const ROOF_HEIGHT = 0.2;
const ROOF_TILT = Math.atan(ROOF_HEIGHT / (TOWER / 2 + 0.02));

// the four sides of the tower, the front side looks towards +Z
const SIDES = [0, 1, 2, 3].map((side) => (side * Math.PI) / 2);

function windows(shopFront = false): FarmPart[] {
  const parts: FarmPart[] = [];
  for (const rotation of SIDES) {
    for (let story = 0; story < STORIES; story++) {
      // the shop window replaces the windows of the ground floor in front
      if (shopFront && rotation === 0 && story === 0) {
        continue;
      }
      for (const offset of [-0.2, 0.2]) {
        const { x, z } = rotateY({ x: offset, z: FACE }, rotation);
        const y = story * STORY_HEIGHT + 0.17;
        parts.push(
          part("box", "darkGlass", [x, y, z], [0.14, 0.12, 0.02], rotation),
        );
      }
    }
  }
  return parts;
}

// wooden slab around the tower with a plant strip as railing
function balcony(story: number): FarmPart[] {
  const floor = story * STORY_HEIGHT;
  const edge = 0.46;
  return [
    part("box", "wood", [0, floor + 0.02, 0], [0.96, 0.04, 0.96]),
    part("box", "plant", [0, floor + 0.08, edge], [0.96, 0.08, 0.04]),
    part("box", "plant", [0, floor + 0.08, -edge], [0.96, 0.08, 0.04]),
    part("box", "plant", [edge, floor + 0.08, 0], [0.04, 0.08, 0.88]),
    part("box", "plant", [-edge, floor + 0.08, 0], [0.04, 0.08, 0.88]),
  ];
}

function climbingPlants(): FarmPart[] {
  return [
    part("box", "plant", [-0.35, 0.6, FACE + 0.005], [0.06, 1.0, 0.02]),
    part("box", "plant", [0.35, 0.9, FACE + 0.005], [0.06, 1.2, 0.02]),
    part("box", "plant", [FACE + 0.005, 0.7, 0.15], [0.02, 1.0, 0.06]),
  ];
}

// mono-pitch roof: a prism with the solar side towards +Z
function roof(): FarmPart[] {
  const sin = Math.sin(ROOF_TILT);
  const cos = Math.cos(ROOF_TILT);
  return [
    part(
      "prism",
      "roof",
      [0, HEIGHT + ROOF_HEIGHT / 2, 0],
      [TOWER + 0.04, ROOF_HEIGHT, TOWER + 0.04],
    ),
    part(
      "box",
      "solar",
      [
        0,
        HEIGHT + ROOF_HEIGHT / 2 + 0.018 * cos,
        TOWER / 4 + 0.01 + 0.018 * sin,
      ],
      [TOWER, 0.03, 0.4],
      0,
      ROOF_TILT,
    ),
  ];
}

const HUB: [number, number, number] = [0.3, HEIGHT + ROOF_HEIGHT + 0.5, 0.05];

// small rooftop turbines spin faster than the wind turbines
export const APARTMENT_ROTOR_RPM = 60;

// The axis of the rooftop rotor (parallel to X): its height and Z offset
// relative to the tile top and center.
export function getApartmentHubPosition(hexSize: number) {
  return { y: HUB[1] * hexSize, z: HUB[2] * hexSize };
}

// the mast of the rooftop turbine
function mast(): FarmPart[] {
  return [
    part(
      "cylinder",
      "concrete",
      [HUB[0], HEIGHT + ROOF_HEIGHT + 0.25, HUB[2]],
      [0.04, 0.5, 0.04],
    ),
  ];
}

const scale = (parts: FarmPart[], hexSize: number): FarmPart[] =>
  parts.map((p) => ({
    ...p,
    x: p.x * hexSize,
    y: p.y * hexSize,
    z: p.z * hexSize,
    width: p.width * hexSize,
    height: p.height * hexSize,
    depth: p.depth * hexSize,
  }));

// The three blades of the rooftop turbine at angle 0. Pure and deterministic.
// The apartment renderer turns them around the axis through the hub.
export function getApartmentRotorLayout(hexSize: number): FarmPart[] {
  const length = 0.28;
  return scale(
    [0, 1, 2].map((i) => {
      const angle = (i * 2 * Math.PI) / 3;
      return part(
        "box",
        "concrete",
        [
          HUB[0] + 0.03,
          HUB[1] + (Math.cos(angle) * length) / 2,
          HUB[2] + (Math.sin(angle) * length) / 2,
        ],
        [0.01, length, 0.04],
        0,
        angle,
      );
    }),
    hexSize,
  );
}

// where the visitors of a facility stand (tile-relative, hexSize 1): in two
// rows in front of the house, outside its walls (the front wall is at z = 0.4,
// the awning reaches to 0.6) and inside the tile
export type VisitorSpot = { x: number; z: number };
export const VISITOR_SPOTS: readonly VisitorSpot[] = [
  { x: -0.3, z: 0.64 },
  { x: 0, z: 0.64 },
  { x: 0.3, z: 0.64 },
  { x: -0.25, z: 0.8 },
  { x: 0, z: 0.8 },
  { x: 0.25, z: 0.8 },
];

// the facilities that change the ground floor of the house
export const APARTMENT_FACILITIES = [
  "Supermarket",
  "RetroArcade",
  "MusicSchool",
  "Club",
  "BikeWorkshop",
] as const;
export type ApartmentFacility = (typeof APARTMENT_FACILITIES)[number];

// all facility parts stay below the first floor (y < STORY_HEIGHT)
const SHOP_FRONT = FACE + 0.005;

// wide shop window with a timber frame and an awning over it
function shopFront(awning: "awning" | "darkWood" | "plank"): FarmPart[] {
  return [
    part("box", "darkWood", [0, 0.12, SHOP_FRONT], [0.64, 0.22, 0.02]),
    part("box", "glass", [0, 0.12, SHOP_FRONT + 0.01], [0.56, 0.17, 0.02]),
    part("box", awning, [0, 0.275, SHOP_FRONT + 0.09], [0.76, 0.03, 0.18]),
  ];
}

const FRONTS: Record<ApartmentFacility, () => FarmPart[]> = {
  // crates of fruit and vegetables in front of the window
  Supermarket: () => [
    ...shopFront("awning"),
    part("box", "wood", [-0.22, 0.04, 0.5], [0.2, 0.08, 0.14]),
    part("box", "wood", [0.02, 0.04, 0.5], [0.2, 0.08, 0.14]),
    part("box", "wood", [0.26, 0.04, 0.5], [0.2, 0.08, 0.14]),
    part("box", "poppy", [-0.22, 0.09, 0.5], [0.17, 0.03, 0.11]),
    part("box", "plant", [0.02, 0.09, 0.5], [0.17, 0.03, 0.11]),
    part("box", "sunflower", [0.26, 0.09, 0.5], [0.17, 0.03, 0.11]),
  ],
  // glowing sign over the window
  RetroArcade: () => [
    ...shopFront("darkWood"),
    part("box", "glow", [0, 0.24, SHOP_FRONT + 0.03], [0.5, 0.05, 0.02]),
    part(
      "box",
      "glowCyan",
      [-0.28, 0.12, SHOP_FRONT + 0.03],
      [0.02, 0.16, 0.02],
    ),
    part(
      "box",
      "glowCyan",
      [0.28, 0.12, SHOP_FRONT + 0.03],
      [0.02, 0.16, 0.02],
    ),
  ],
  Club: () => [
    ...shopFront("darkWood"),
    part("box", "glowYellow", [0, 0.24, SHOP_FRONT + 0.03], [0.5, 0.05, 0.02]),
    part(
      "box",
      "glowCyan",
      [-0.28, 0.12, SHOP_FRONT + 0.03],
      [0.02, 0.16, 0.02],
    ),
    part("box", "glow", [0.28, 0.12, SHOP_FRONT + 0.03], [0.02, 0.16, 0.02]),
  ],
  // a music note over the window: head, stem and flag
  MusicSchool: () => [
    ...shopFront("plank"),
    part(
      "box",
      "darkWood",
      [-0.03, 0.07, SHOP_FRONT + 0.03],
      [0.07, 0.04, 0.02],
    ),
    part(
      "box",
      "darkWood",
      [0.01, 0.125, SHOP_FRONT + 0.03],
      [0.015, 0.1, 0.02],
    ),
    part(
      "box",
      "darkWood",
      [0.03, 0.17, SHOP_FRONT + 0.03],
      [0.04, 0.02, 0.02],
    ),
  ],
  // a bike rack with two bikes beside the door
  BikeWorkshop: () => [
    ...shopFront("plank"),
    part("box", "stone", [0, 0.025, 0.52], [0.5, 0.03, 0.04]),
    part(
      "cylinder",
      "darkGlass",
      [-0.1, 0.07, 0.52],
      [0.12, 0.02, 0.12],
      0,
      Math.PI / 2,
    ),
    part(
      "cylinder",
      "darkGlass",
      [0.1, 0.07, 0.52],
      [0.12, 0.02, 0.12],
      0,
      Math.PI / 2,
    ),
    part("box", "stone", [0, 0.1, 0.52], [0.22, 0.015, 0.015]),
  ],
};

// the front of a facility on its own, relative to the outer face of the wall
// it stands on (z = 0 in the wall, growing outwards, hexSize 1); the high-rise
// puts it on one of its wings
export function getFacilityFront(facility: ApartmentFacility): FarmPart[] {
  return FRONTS[facility]().map((p) => ({ ...p, z: p.z - TOWER / 2 }));
}

// Static parts of the apartment building (without the rotor) relative to its
// tile. Pure and deterministic. hexSize is the side length of a hex; the parts
// are designed for 1. A facility replaces the front of the ground floor (its
// windows and the door); everything above stays as it is.
export function getApartmentLayout(
  hexSize: number,
  facility?: ApartmentFacility,
): FarmPart[] {
  const parts = [
    part("box", "ochre", [0, HEIGHT / 2, 0], [TOWER, HEIGHT, TOWER]),
    ...windows(facility !== undefined),
    ...balcony(1),
    ...balcony(3),
    ...climbingPlants(),
    ...(facility
      ? FRONTS[facility]()
      : [part("box", "plant", [0, 0.12, FACE + 0.005], [0.16, 0.24, 0.02])]),
    ...roof(),
    ...deciduousTree(-0.25, HEIGHT + 0.06, -0.28),
    ...deciduousTree(0.05, HEIGHT + 0.06, -0.28),
    ...mast(),
  ];
  return scale(parts, hexSize);
}
