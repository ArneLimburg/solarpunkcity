import { part, type FarmPart, type PaletteColor } from "./farms";

const HOUSE_X = 0; // center of the house, the door faces +Z
const HOUSE_Z = -0.22;
const HOUSE_WIDTH = 0.76;
const HOUSE_DEPTH = 0.3;
const WALL_HEIGHT = 0.17;
const FRONT_Z = HOUSE_Z + HOUSE_DEPTH / 2; // z of the front wall
const GARDEN_X = 0.42; // the fenced garden spans +-GARDEN_X
const GARDEN_BACK = FRONT_Z + 0.04;
const GARDEN_FRONT = 0.5;
const FENCE_HEIGHT = 0.07;
const WINDOW_COLORS: PaletteColor[] = ["poppy", "sunflower", "lavender"];
const BOOT_COLORS: PaletteColor[] = ["poppy", "sunflower", "lavender", "moss"];

// a round window: a colored frame ring behind a disc of glass
function roundWindow(x: number, color: PaletteColor): FarmPart[] {
  const z = FRONT_Z;
  return [
    part(
      "log",
      color,
      [x, 0.1, z + 0.004],
      [0.11, 0.012, 0.11],
      0,
      Math.PI / 2,
    ),
    part(
      "log",
      "glass",
      [x, 0.1, z + 0.01],
      [0.08, 0.012, 0.08],
      0,
      Math.PI / 2,
    ),
  ];
}

// the low timber house: solid walls, a green roof with two solar panels, three
// round windows in different colors and a door with a green frame
function house(): FarmPart[] {
  const panel = (dx: number) =>
    part(
      "box",
      "solar",
      [HOUSE_X + dx, WALL_HEIGHT + 0.055, HOUSE_Z - 0.03],
      [0.22, 0.01, 0.12],
      0,
      -0.3,
    );
  return [
    part(
      "box",
      "wood",
      [HOUSE_X, WALL_HEIGHT / 2, HOUSE_Z],
      [HOUSE_WIDTH, WALL_HEIGHT, HOUSE_DEPTH],
    ),
    part(
      "box",
      "plant",
      [HOUSE_X, WALL_HEIGHT + 0.015, HOUSE_Z],
      [HOUSE_WIDTH + 0.06, 0.03, HOUSE_DEPTH + 0.06],
    ),
    panel(-0.17),
    panel(0.17),
    part("box", "moss", [HOUSE_X, 0.07, FRONT_Z + 0.002], [0.1, 0.14, 0.01]),
    part("box", "plank", [HOUSE_X, 0.065, FRONT_Z + 0.006], [0.08, 0.13, 0.01]),
    ...roundWindow(-0.27, WINDOW_COLORS[0]),
    ...roundWindow(-0.14, WINDOW_COLORS[1]),
    ...roundWindow(0.17, WINDOW_COLORS[2]),
    ...roundWindow(0.3, WINDOW_COLORS[0]),
  ];
}

// a row of small rubber boots by the door
function boots(): FarmPart[] {
  return BOOT_COLORS.flatMap((color, i) => {
    const x = (i < 2 ? -0.1 : 0.1) + (i % 2 === 0 ? -0.025 : 0.025) * 1.4;
    return [
      part("box", color, [x, 0.025, FRONT_Z + 0.03], [0.025, 0.05, 0.03]),
      part("box", color, [x, 0.01, FRONT_Z + 0.04], [0.025, 0.02, 0.05]),
    ];
  });
}

// the fence around the garden: posts every 0.14 on the front and sides with
// a rail on top; the house closes the back
function fence(): FarmPart[] {
  const length = GARDEN_FRONT - GARDEN_BACK;
  const midZ = (GARDEN_FRONT + GARDEN_BACK) / 2;
  const frontPosts = [-3, -2, -1, 0, 1, 2, 3].map((i) =>
    part(
      "box",
      i % 2 === 0 ? "sunflower" : "wood",
      [i * (GARDEN_X / 3), FENCE_HEIGHT / 2, GARDEN_FRONT],
      [0.025, FENCE_HEIGHT, 0.025],
    ),
  );
  const sidePosts = [-1, 1].flatMap((side) =>
    [1, 2, 3].map((i) =>
      part(
        "box",
        "wood",
        [side * GARDEN_X, FENCE_HEIGHT / 2, GARDEN_BACK + (i * length) / 4],
        [0.025, FENCE_HEIGHT, 0.025],
      ),
    ),
  );
  return [
    ...frontPosts,
    ...sidePosts,
    part(
      "box",
      "plank",
      [0, FENCE_HEIGHT - 0.01, GARDEN_FRONT],
      [GARDEN_X * 2, 0.012, 0.012],
    ),
    ...[-1, 1].map((side) =>
      part(
        "box",
        "plank",
        [side * GARDEN_X, FENCE_HEIGHT - 0.01, midZ],
        [0.012, 0.012, length],
      ),
    ),
  ];
}

// a sandpit with a timber border
function sandpit(): FarmPart[] {
  const x = -0.2;
  const z = 0.27;
  const width = 0.28;
  const depth = 0.2;
  return [
    part("box", "sawdust", [x, 0.012, z], [width, 0.024, depth]),
    part("box", "wood", [x, 0.017, z - depth / 2], [width + 0.02, 0.034, 0.02]),
    part("box", "wood", [x, 0.017, z + depth / 2], [width + 0.02, 0.034, 0.02]),
    part("box", "wood", [x - width / 2, 0.017, z], [0.02, 0.034, depth]),
    part("box", "wood", [x + width / 2, 0.017, z], [0.02, 0.034, depth]),
    // a bucket
    part("box", "poppy", [x + 0.05, 0.04, z + 0.02], [0.03, 0.03, 0.03]),
  ];
}

// a tiny slide: a platform on four posts and a sloped chute down to the lawn
function slide(): FarmPart[] {
  const x = 0.25;
  const platformZ = 0.15;
  const platformY = 0.09;
  const length = 0.22;
  const post = (dx: number, dz: number) =>
    part(
      "box",
      "darkWood",
      [x + dx, platformY / 2, platformZ + dz],
      [0.015, platformY, 0.015],
    );
  return [
    post(-0.03, -0.03),
    post(0.03, -0.03),
    post(-0.03, 0.03),
    post(0.03, 0.03),
    part("box", "sunflower", [x, platformY, platformZ], [0.08, 0.012, 0.08]),
    part(
      "box",
      "lavender",
      [x, platformY / 2 + 0.005, platformZ + 0.04 + length / 2],
      [0.06, 0.012, length],
      0,
      Math.atan(platformY / length),
    ),
  ];
}

// the gravel yard below everything and the lawn of the garden
function ground(): FarmPart[] {
  return [
    part("box", "gravel", [0, 0.005, 0], [1, 0.01, 0.7]),
    part(
      "box",
      "plant",
      [0, 0.012, (GARDEN_FRONT + GARDEN_BACK) / 2],
      [GARDEN_X * 2, 0.004, GARDEN_FRONT - GARDEN_BACK],
    ),
  ];
}

// Parts of the daycare relative to its tile: a low, colorful timber house with
// a green roof, two solar panels and round windows with frames in different
// colors, a row of rubber boots by the door and in front a small fenced garden
// with a sandpit and a tiny slide. Pure and deterministic. hexSize is the side
// length of a hex; the parts are designed for 1.
export function getDaycareLayout(hexSize: number): FarmPart[] {
  return [
    ...ground(),
    ...house(),
    ...boots(),
    ...fence(),
    ...sandpit(),
    ...slide(),
  ].map((p) => ({
    ...p,
    x: p.x * hexSize,
    y: p.y * hexSize,
    z: p.z * hexSize,
    width: p.width * hexSize,
    height: p.height * hexSize,
    depth: p.depth * hexSize,
  }));
}
