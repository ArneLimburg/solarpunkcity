// Layout of the bicycle that a cycling settler rides (pure, rendered by
// SettlerRenderer.ts as one thin-instanced mesh). Local coordinates: the
// bicycle stands on y = 0 and points to +z (heading 0), x is to the right.
// Scene units, designed for a settler of scale 1.

import { TILE_TOP } from "../../engine/hexGeometry";
import { SETTLER_LIFT } from "./trailGeometry";

export type BicyclePart =
  | {
      shape: "wheel"; // flat ring standing in the YZ plane
      x: number;
      y: number;
      z: number;
      diameter: number; // of the ring's center line
      thickness: number;
    }
  | {
      shape: "box"; // bar along Z, pitched around X
      x: number;
      y: number;
      z: number;
      width: number;
      height: number;
      depth: number;
      pitch: number;
    };

export const BICYCLE_COLOR = "#2b2f33"; // neutral dark
export const WHEEL_DIAMETER = 0.14;
export const WHEEL_THICKNESS = 0.02;
export const WHEEL_BASE = 0.2; // distance of the hubs
// the saddle (and so the pawn) sits behind the middle of the bicycle
export const SADDLE_Z = -WHEEL_BASE / 2 + 0.05;
// the pawn sits at saddle height while cycling
export const SADDLE_HEIGHT = 0.1;
// tessellation of the ring: segments around and around the tube
export const WHEEL_SEGMENTS = 8;
export const WHEEL_TUBE_SEGMENTS = 3;
const BAR = 0.012;

export const MAX_BICYCLE_TRIANGLES = 150;

// a bar between two points of the YZ plane
function bar(y1: number, z1: number, y2: number, z2: number): BicyclePart {
  const dy = y2 - y1;
  const dz = z2 - z1;
  return {
    shape: "box",
    x: 0,
    y: (y1 + y2) / 2,
    z: (z1 + z2) / 2,
    width: BAR,
    height: BAR,
    depth: Math.hypot(dy, dz),
    pitch: -Math.atan2(dy, dz),
  };
}

export function getBicycleLayout(): BicyclePart[] {
  const hubY = WHEEL_DIAMETER / 2; // the wheels stand on the ground
  const rear = -WHEEL_BASE / 2;
  const front = WHEEL_BASE / 2;
  const headY = hubY + 0.075;
  const headZ = front - 0.03;
  return [
    {
      shape: "wheel",
      x: 0,
      y: hubY,
      z: rear,
      diameter: WHEEL_DIAMETER,
      thickness: WHEEL_THICKNESS,
    },
    {
      shape: "wheel",
      x: 0,
      y: hubY,
      z: front,
      diameter: WHEEL_DIAMETER,
      thickness: WHEEL_THICKNESS,
    },
    // frame from the rear hub up to the head, fork down to the front hub
    bar(hubY, rear, headY, headZ),
    bar(headY, headZ, hubY, front),
    // handlebar across the top of the fork
    {
      shape: "box",
      x: 0,
      y: headY + BAR,
      z: headZ,
      width: 0.1,
      height: BAR,
      depth: BAR,
      pitch: 0,
    },
    // saddle above the rear part of the frame
    {
      shape: "box",
      x: 0,
      y: SADDLE_HEIGHT - 0.008,
      z: SADDLE_Z,
      width: 0.03,
      height: 0.016,
      depth: 0.06,
      pitch: 0,
    },
  ];
}

// height of the ground under settlers: TILE_TOP plus the shared lift, plus the elevation
export function getStandingHeight(elevation: number): number {
  return TILE_TOP + SETTLER_LIFT + elevation;
}

// height of the pawn's feet above the ground
export function getPawnLift(cycling: boolean): number {
  return cycling ? SADDLE_HEIGHT : 0;
}

// the bob of a walking pawn: none while cycling (the bicycle rolls smoothly)
export function getPawnBob(
  cycling: boolean,
  walking: boolean,
  phase: number,
  height: number,
): number {
  return walking && !cycling ? Math.abs(Math.sin(phase)) * height : 0;
}

type Vec = [number, number, number];

export type BicycleGeometry = {
  positions: number[]; // flat shaded: three vertices per triangle
  normals: number[];
  indices: number[];
};

// Adds a triangle whose front side faces away from `inside` (Babylon's front
// faces are clockwise in its left-handed system).
function addTriangle(
  geometry: BicycleGeometry,
  a: Vec,
  b: Vec,
  c: Vec,
  inside: Vec,
) {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  let cross = [
    u[1] * v[2] - u[2] * v[1],
    u[2] * v[0] - u[0] * v[2],
    u[0] * v[1] - u[1] * v[0],
  ];
  const away = [
    (a[0] + b[0] + c[0]) / 3 - inside[0],
    (a[1] + b[1] + c[1]) / 3 - inside[1],
    (a[2] + b[2] + c[2]) / 3 - inside[2],
  ];
  const corners = [a, b, c];
  if (cross[0] * away[0] + cross[1] * away[1] + cross[2] * away[2] > 0) {
    corners[1] = c;
    corners[2] = b;
    cross = cross.map((value) => -value);
  }
  // the normal points away from the inside, against the cross product
  const length = Math.hypot(cross[0], cross[1], cross[2]);
  const first = geometry.positions.length / 3;
  for (const corner of corners) {
    geometry.positions.push(...corner);
    geometry.normals.push(
      -cross[0] / length,
      -cross[1] / length,
      -cross[2] / length,
    );
  }
  geometry.indices.push(first, first + 1, first + 2);
}

// a box pitched around X: rotation as Babylon's RotationX
function addBox(
  geometry: BicycleGeometry,
  part: BicyclePart & { shape: "box" },
) {
  const sin = Math.sin(part.pitch);
  const cos = Math.cos(part.pitch);
  const corner = (sx: number, sy: number, sz: number): Vec => {
    const y = (sy * part.height) / 2;
    const z = (sz * part.depth) / 2;
    return [
      part.x + (sx * part.width) / 2,
      part.y + y * cos - z * sin,
      part.z + y * sin + z * cos,
    ];
  };
  const center: Vec = [part.x, part.y, part.z];
  const quad = (a: Vec, b: Vec, c: Vec, d: Vec) => {
    addTriangle(geometry, a, b, c, center);
    addTriangle(geometry, a, c, d, center);
  };
  quad(
    corner(-1, -1, -1),
    corner(-1, 1, -1),
    corner(1, 1, -1),
    corner(1, -1, -1),
  );
  quad(corner(-1, -1, 1), corner(1, -1, 1), corner(1, 1, 1), corner(-1, 1, 1));
  quad(
    corner(-1, -1, -1),
    corner(-1, -1, 1),
    corner(-1, 1, 1),
    corner(-1, 1, -1),
  );
  quad(corner(1, -1, -1), corner(1, 1, -1), corner(1, 1, 1), corner(1, -1, 1));
  quad(
    corner(-1, -1, -1),
    corner(1, -1, -1),
    corner(1, -1, 1),
    corner(-1, -1, 1),
  );
  quad(corner(-1, 1, -1), corner(-1, 1, 1), corner(1, 1, 1), corner(1, 1, -1));
}

// a flat ring in the YZ plane (a torus with a small tube)
function addWheel(
  geometry: BicycleGeometry,
  part: BicyclePart & { shape: "wheel" },
) {
  const tube = part.thickness / 2;
  const radius = part.diameter / 2 - tube;
  const point = (i: number, j: number): Vec => {
    const u = (i / WHEEL_SEGMENTS) * Math.PI * 2;
    const v = (j / WHEEL_TUBE_SEGMENTS) * Math.PI * 2;
    const reach = radius + tube * Math.cos(v);
    return [
      part.x + tube * Math.sin(v),
      part.y + reach * Math.sin(u),
      part.z + reach * Math.cos(u),
    ];
  };
  for (let i = 0; i < WHEEL_SEGMENTS; i++) {
    const u = ((i + 0.5) / WHEEL_SEGMENTS) * Math.PI * 2;
    const inside: Vec = [
      part.x,
      part.y + radius * Math.sin(u),
      part.z + radius * Math.cos(u),
    ];
    for (let j = 0; j < WHEEL_TUBE_SEGMENTS; j++) {
      addTriangle(
        geometry,
        point(i, j),
        point(i + 1, j),
        point(i + 1, j + 1),
        inside,
      );
      addTriangle(
        geometry,
        point(i, j),
        point(i + 1, j + 1),
        point(i, j + 1),
        inside,
      );
    }
  }
}

function buildGeometry(parts: BicyclePart[]): BicycleGeometry {
  const geometry: BicycleGeometry = { positions: [], normals: [], indices: [] };
  for (const part of parts) {
    if (part.shape === "wheel") {
      addWheel(geometry, part);
    } else {
      addBox(geometry, part);
    }
  }
  return geometry;
}

// the triangles of the whole bicycle (one mesh)
export function getBicycleGeometry(): BicycleGeometry {
  return buildGeometry(getBicycleLayout());
}

// The cargo bike of a carrier: the bicycle with a loading platform with two
// side boards over the front wheel.
export const MAX_CARGO_BIKE_TRIANGLES = 200;
export const CARGO_PLATFORM_Z = WHEEL_BASE / 2;
export const CARGO_PLATFORM_TOP = WHEEL_DIAMETER + 0.018;

export function getCargoBikeLayout(): BicyclePart[] {
  const box = (x: number, y: number, width: number, height: number) =>
    ({
      shape: "box",
      x,
      y,
      z: CARGO_PLATFORM_Z,
      width,
      height,
      depth: 0.1,
      pitch: 0,
    }) as const;
  return [
    ...getBicycleLayout(),
    box(0, CARGO_PLATFORM_TOP - 0.006, 0.09, 0.012),
    box(-0.045, CARGO_PLATFORM_TOP + 0.014, 0.008, 0.04),
    box(0.045, CARGO_PLATFORM_TOP + 0.014, 0.008, 0.04),
  ];
}

export function getCargoBikeGeometry(): BicycleGeometry {
  return buildGeometry(getCargoBikeLayout());
}

// the crate a carrier brings: a box around its own center
export const CRATE_COLOR = "#a8793f"; // timber
export const CRATE_SIZE = 0.05;

export function getCrateGeometry(): BicycleGeometry {
  return buildGeometry([
    {
      shape: "box",
      x: 0,
      y: 0,
      z: 0,
      width: CRATE_SIZE,
      height: CRATE_SIZE,
      depth: CRATE_SIZE,
      pitch: 0,
    },
  ]);
}

export function getBicycleTriangleCount(): number {
  return getBicycleGeometry().indices.length / 3;
}

// the extent of the geometry (scene units, scale 1)
export function getBicycleBounds() {
  const { positions } = getBicycleGeometry();
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) {
    min[i % 3] = Math.min(min[i % 3], positions[i]);
    max[i % 3] = Math.max(max[i % 3], positions[i]);
  }
  return { min, max };
}
