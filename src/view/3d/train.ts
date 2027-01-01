import { buildGeometry, type Geometry } from "./farmGeometry";
import { part, rotateY, type FarmPart } from "./farms";

// Train model (pure): a small electric locomotive in timber and green with two
// wagons of the same length. A freight wagon is an open flatbed with a stack of
// logs, a passenger wagon has a timber body with windows and a green roof with
// solar panels. A train can be put together as a freight train, a passenger
// train or a mixed train. Every car is built around its own center: X is the
// direction of travel, Y is measured from the top of the rails.

export type TrainKind = "freight" | "passenger" | "mixed";
export type CarType = "locomotive" | "freight" | "passenger";

export const TRAIN_KINDS: readonly TrainKind[] = [
  "freight",
  "passenger",
  "mixed",
];

// The wagons of the trains of a network: one passenger and one freight wagon if
// it carries goods and passengers, two passenger wagons without goods, freight
// wagons otherwise.
export function chooseTrainKind(
  goods: boolean,
  passengers: boolean,
): TrainKind {
  if (!passengers) {
    return "freight";
  }
  return goods ? "mixed" : "passenger";
}

// The wagons for what travels on a network now: `chooseTrainKind`, the freight
// wagons carry their logs only if there are goods. With neither goods nor
// passengers the train is a mixed train without load.
export function chooseWagons(
  goods: boolean,
  passengers: boolean,
): { kind: TrainKind; loaded: boolean } {
  if (!goods && !passengers) {
    return { kind: "mixed", loaded: false };
  }
  return { kind: chooseTrainKind(goods, passengers), loaded: goods };
}

export const CAR_GAP = 0.04;
const LOCOMOTIVE_LENGTH = 0.36;
const WAGON_LENGTH = 0.4;

// the cars of a train from the front: the locomotive and two wagons
export function getTrainCars(kind: TrainKind): CarType[] {
  return [
    "locomotive",
    kind === "passenger" ? "passenger" : "freight",
    kind === "freight" ? "freight" : "passenger",
  ];
}

export function getCarLength(type: CarType): number {
  return type === "locomotive" ? LOCOMOTIVE_LENGTH : WAGON_LENGTH;
}

// the length of the whole train
export function getTrainLength(kind: TrainKind): number {
  const cars = getTrainCars(kind);
  return (
    cars.reduce((sum, type) => sum + getCarLength(type), 0) +
    CAR_GAP * (cars.length - 1)
  );
}

// where the center of each car lies in front of (positive) or behind
// (negative) the center of the train
export function getCarOffsets(kind: TrainKind): number[] {
  let front = getTrainLength(kind) / 2;
  return getTrainCars(kind).map((type) => {
    const length = getCarLength(type);
    const center = front - length / 2;
    front -= length + CAR_GAP;
    return center;
  });
}

// two wheels on each side of the car, axles across
function wheels(span: number, y = 0.035): FarmPart[] {
  return [-span, span].flatMap((x) =>
    [-0.075, 0.075].map((z) =>
      part("cylinder", "steel", [x, y, z], [0.07, 0.02, 0.07], 0, Math.PI / 2),
    ),
  );
}

function locomotive(): FarmPart[] {
  return [
    part("box", "darkWood", [0, 0.05, 0], [0.36, 0.03, 0.14]),
    ...wheels(0.12),
    // the hood with a solar panel and the cab with its green roof
    part("box", "wood", [0.07, 0.11, 0], [0.2, 0.09, 0.15]),
    part("box", "solar", [0.07, 0.16, 0], [0.16, 0.01, 0.12]),
    part("box", "wood", [-0.09, 0.14, 0], [0.14, 0.15, 0.15]),
    part("box", "moss", [-0.09, 0.225, 0], [0.17, 0.025, 0.18]),
    part("box", "glass", [-0.09, 0.15, 0.077], [0.09, 0.07, 0.008]),
    part("box", "glass", [-0.09, 0.15, -0.077], [0.09, 0.07, 0.008]),
    part("box", "glass", [-0.018, 0.15, 0], [0.008, 0.07, 0.1]),
    part("box", "sunflower", [0.172, 0.1, 0.045], [0.012, 0.025, 0.025]),
    part("box", "sunflower", [0.172, 0.1, -0.045], [0.012, 0.025, 0.025]),
  ];
}

function freightWagon(loaded: boolean): FarmPart[] {
  const logs = (y: number, zs: number[]) =>
    zs.map((z) =>
      part(
        "log",
        "wood",
        [0, y, z],
        [0.05, 0.32, 0.05],
        Math.PI / 2,
        Math.PI / 2,
      ),
    );
  return [
    part("box", "darkWood", [0, 0.05, 0], [0.4, 0.03, 0.15]),
    ...wheels(0.13),
    // open sides and ends around the load
    ...[-0.07, 0.07].map((z) =>
      part("box", "plank", [0, 0.1, z], [0.4, 0.07, 0.012]),
    ),
    ...[-0.194, 0.194].map((x) =>
      part("box", "plank", [x, 0.1, 0], [0.012, 0.07, 0.15]),
    ),
    ...(loaded ? [...logs(0.095, [-0.04, 0.04]), ...logs(0.14, [0])] : []),
  ];
}

function passengerWagon(): FarmPart[] {
  return [
    part("box", "darkWood", [0, 0.05, 0], [0.4, 0.03, 0.15]),
    ...wheels(0.13),
    part("box", "wood", [0, 0.12, 0], [0.4, 0.11, 0.15]),
    part("box", "moss", [0, 0.185, 0], [0.43, 0.025, 0.18]),
    ...[-0.1, 0.1].map((x) =>
      part("box", "solar", [x, 0.2, 0], [0.16, 0.01, 0.12]),
    ),
    // four windows on each side and a door between the middle ones
    ...[-0.15, -0.09, 0.09, 0.15].flatMap((x) =>
      [-0.077, 0.077].map((z) =>
        part("box", "glass", [x, 0.135, z], [0.045, 0.05, 0.008]),
      ),
    ),
    ...[-0.077, 0.077].map((z) =>
      part("box", "darkWood", [0, 0.11, z], [0.05, 0.08, 0.008]),
    ),
  ];
}

// a freight wagon can also be built without its load
export function getCarLayout(type: CarType, loaded = true): FarmPart[] {
  if (type === "locomotive") {
    return locomotive();
  }
  return type === "freight" ? freightWagon(loaded) : passengerWagon();
}

type CarGeometry = { opaque: Geometry; glass: Geometry };

const geometries = new Map<string, CarGeometry>();

// the opaque and the glass geometry of a car, built once
export function getCarGeometry(type: CarType, loaded = true): CarGeometry {
  const key = `${type}${loaded}`;
  let built = geometries.get(key);
  if (!built) {
    const parts = getCarLayout(type, loaded);
    built = {
      opaque: buildGeometry(parts.filter(({ color }) => color !== "glass")),
      glass: buildGeometry(parts.filter(({ color }) => color === "glass")),
    };
    geometries.set(key, built);
  }
  return built;
}

// the triangles of a whole train
export function getTrainTriangles(kind: TrainKind): number {
  return getTrainCars(kind).reduce((sum, type) => {
    const { opaque, glass } = getCarGeometry(type);
    return sum + (opaque.indices.length + glass.indices.length) / 3;
  }, 0);
}

export type CarPlacement = {
  type: CarType;
  x: number;
  z: number;
  rotation: number; // around Y, turns local X onto the direction of travel
  loaded?: boolean; // a freight wagon with its logs (default) or without
};

const emptyGeometry = (): Geometry => ({
  positions: [],
  normals: [],
  colors: [],
  indices: [],
});

function append(target: Geometry, source: Geometry, car: CarPlacement) {
  const first = target.positions.length / 3;
  for (let i = 0; i < source.positions.length; i += 3) {
    const moved = rotateY(
      { x: source.positions[i], z: source.positions[i + 2] },
      car.rotation,
    );
    const turned = rotateY(
      { x: source.normals[i], z: source.normals[i + 2] },
      car.rotation,
    );
    target.positions.push(
      moved.x + car.x,
      source.positions[i + 1],
      moved.z + car.z,
    );
    target.normals.push(turned.x, source.normals[i + 1], turned.z);
  }
  target.colors.push(...source.colors);
  for (const index of source.indices) {
    target.indices.push(first + index);
  }
}

// the cars of all trains as one opaque and one glass geometry
export function composeCars(cars: readonly CarPlacement[]): CarGeometry {
  const composed = { opaque: emptyGeometry(), glass: emptyGeometry() };
  for (const car of cars) {
    const { opaque, glass } = getCarGeometry(car.type, car.loaded);
    append(composed.opaque, opaque, car);
    append(composed.glass, glass, car);
  }
  return composed;
}
