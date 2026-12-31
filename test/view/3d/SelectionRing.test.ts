import { beforeEach, expect, test, vi } from "vitest";
import type { PointerInfo, Scene } from "@babylonjs/core";

type FakeMesh = {
  name: string;
  enabled: boolean;
  isPickable: boolean;
  material?: unknown;
  diameter: number;
  position: {
    x: number;
    y: number;
    set: (x: number, y: number, z: number) => void;
  };
  setEnabled: (enabled: boolean) => void;
};

const meshes: FakeMesh[] = [];

function fakeMesh(name: string, diameter: number): FakeMesh {
  const mesh: FakeMesh = {
    name,
    enabled: true,
    isPickable: true,
    diameter,
    position: {
      x: 0,
      y: 0,
      set: (x, y) => {
        mesh.position.x = x;
        mesh.position.y = y;
      },
    },
    setEnabled: (enabled) => {
      mesh.enabled = enabled;
    },
  };
  meshes.push(mesh);
  return mesh;
}

vi.mock("@babylonjs/core", () => ({
  Vector3: class {
    x: number;
    y: number;
    z: number;
    constructor(x = 0, y = 0, z = 0) {
      this.x = x;
      this.y = y;
      this.z = z;
    }
  },
  Color3: class {
    static Black = () => ({ black: true });
    r: number;
    g: number;
    b: number;
    constructor(r: number, g: number, b: number) {
      this.r = r;
      this.g = g;
      this.b = b;
    }
  },
  MeshBuilder: {
    CreateTorus: (name: string, options: { diameter: number }) =>
      fakeMesh(name, options.diameter),
  },
  PointerEventTypes: {
    POINTERDOWN: 1,
    POINTERUP: 2,
    POINTERMOVE: 4,
    POINTERTAP: 16,
    POINTERDOUBLETAP: 32,
  },
}));
vi.mock("../../../src/view/3d/TileRenderer", () => ({
  makeMaterial: (name: string, color: unknown) => ({
    name,
    color,
    alpha: 1,
  }),
}));

import { PointerEventTypes } from "@babylonjs/core";
import { getArea } from "../../../src/engine/areas";
import { GRID_RADIUS, getRiverCourse } from "../../../src/engine/board";
import { getMountainHeight } from "../../../src/view/3d/mountains";
import { SEA_Y } from "../../../src/engine/sea";
import {
  HEX_SIZE,
  TILE_TOP,
  hexToPixel,
} from "../../../src/engine/hexGeometry";
import { build, grantResources } from "../../../src/game/game";
import {
  createLeaveHandler,
  createPointerHandler,
  createPreview,
  createRing,
  isPrimaryTap,
} from "../../../src/view/3d/SelectionRing";

beforeEach(() => {
  meshes.length = 0;
});

test("the ring creates its tori lazily", () => {
  const ring = createRing({} as Scene);
  expect(meshes).toHaveLength(0);
  ring.show({ q: 0, r: 0 }, 1, false);
  expect(meshes).toHaveLength(1);
  expect(meshes[0].isPickable).toBe(false);
  expect(meshes[0].material).toMatchObject({
    name: "hexHighlight",
    alpha: 0.1,
  });
});

test("one ring is enabled and sized by the footprint radius", () => {
  const ring = createRing({} as Scene);
  ring.show({ q: 0, r: 0 }, 7, false);
  expect(ring.tile).toEqual({ q: 0, r: 0 });
  expect(ring.tiles).toHaveLength(7);
  expect(meshes).toHaveLength(1);
  expect(meshes[0].diameter).toBeCloseTo(2 * HEX_SIZE * (Math.sqrt(3) + 1));

  ring.show({ q: 0, r: 0 }, 1, false);
  expect(ring.tiles).toEqual([{ q: 0, r: 0 }]);
  expect(meshes).toHaveLength(2);
  expect(meshes[1].diameter).toBe(2);
  expect(meshes.filter((mesh) => mesh.enabled)).toEqual([meshes[1]]);

  ring.show({ q: 0, r: 0 }, 7, false); // cached
  expect(meshes).toHaveLength(2);
  expect(meshes.filter((mesh) => mesh.enabled)).toEqual([meshes[0]]);

  ring.hide();
  expect(ring.tile).toBeNull();
  expect(ring.tiles).toEqual([]);
  expect(meshes.some((mesh) => mesh.enabled)).toBe(false);
});

test("the ring is drawn completely at the board edge", () => {
  const ring = createRing({} as Scene);
  ring.show({ q: 30, r: 0 }, 7, true);
  expect(ring.tiles).toHaveLength(4);
  expect(meshes[0].enabled).toBe(true);
  expect(meshes[0].position.x).toBe(hexToPixel(30, 0).x);
});

test("a triangle is outlined tile by tile and remembers its orientation", () => {
  const ring = createRing({} as Scene);
  ring.show({ q: 0, r: 0 }, 3, false, "down");
  expect(ring.orientation).toBe("down");
  expect(ring.tiles).toEqual([
    { q: 0, r: 0 },
    { q: 1, r: 0 },
    { q: 0, r: 1 },
  ]);
  expect(meshes.filter((mesh) => mesh.enabled)).toHaveLength(3);
  ring.show({ q: 0, r: 0 }, 3, true, "up");
  expect(ring.tiles).toContainEqual({ q: 1, r: -1 });
  expect(meshes).toHaveLength(3); // cached
  ring.show({ q: 0, r: 0 }, 1, false);
  expect(ring.orientation).toBeNull();
  expect(meshes.filter((mesh) => mesh.enabled)).toHaveLength(1);
  ring.hide();
  expect(ring.orientation).toBeNull();
});

test("the ring of a triangle at the board edge keeps only tiles on the board", () => {
  const ring = createRing({} as Scene);
  ring.show({ q: 30, r: 0 }, 3, true, "down");
  expect(ring.tiles).toEqual([{ q: 30, r: 0 }]);
});

test("a blocked ring uses the red material", () => {
  const ring = createRing({} as Scene);
  ring.show({ q: 0, r: 0 }, 1, true);
  expect(ring.blocked).toBe(true);
  expect(meshes[0].material).toMatchObject({
    name: "hexBlocked",
    color: { r: 0.9, g: 0.2, b: 0.2 },
    alpha: 0.5,
  });
  ring.show({ q: 0, r: 0 }, 1, false);
  expect(ring.blocked).toBe(false);
  expect(meshes[0].material).toMatchObject({ name: "hexHighlight" });
  ring.show({ q: 0, r: 0 }, 1, true);
  ring.hide();
  expect(ring.blocked).toBe(false);
});

test("the preview follows the selected building type", () => {
  const selection: { type?: "Farm" } = {};
  const preview = createPreview(() => selection.type);
  expect(preview.getSize()).toBe(1);
  expect(preview.isBlocked({ q: 30, r: 0 })).toBe(false);
  selection.type = "Farm";
  expect(preview.getSize()).toBe(7);
  expect(preview.isBlocked({ q: 0, r: 0 })).toBe(false);
  expect(preview.isBlocked({ q: 30, r: 0 })).toBe(true);
  grantResources({ wood: 100 });
  build("Farm", { q: 0, r: 0 });
  expect(preview.isBlocked({ q: 1, r: 0 })).toBe(true);
});

test("the preview is not blocked when the cleared wood does not fit", () => {
  const preview = createPreview(() => "OrganicHomestead");
  grantResources({ wood: 10 }); // no storage: the cleared wood is lost
  expect(preview.isBlocked({ q: 20, r: 0 })).toBe(false);
});

test("leaving the canvas hides the ring except for touch pointers", () => {
  const ring = createRing({} as Scene);
  const onLeave = createLeaveHandler(ring);
  ring.show({ q: 0, r: 0 }, 1, false);
  onLeave({ pointerType: "touch" } as PointerEvent);
  expect(ring.tile).toEqual({ q: 0, r: 0 });
  onLeave({ pointerType: "mouse" } as PointerEvent);
  expect(ring.tile).toBeNull();
});

function setup(size = 1, target = hexToPixel(2, 1)) {
  const ring = createRing({} as Scene);
  const moved = { hit: true, pickedPoint: target };
  const scene = { pointerX: 1, pointerY: 2, pick: vi.fn(() => moved) };
  const onSelected = vi.fn();
  const handler = createPointerHandler(
    scene as unknown as Scene,
    ring,
    onSelected,
    () => size,
    () => false,
  );
  const send = (
    type: number,
    event: Partial<PointerEvent>,
    pickInfo: unknown = moved,
  ) => handler({ type, event, pickInfo } as unknown as PointerInfo);
  return { ring, scene, onSelected, send };
}

test("a mouse move picks and shows the ring without selecting", () => {
  const { ring, scene, onSelected, send } = setup();
  send(PointerEventTypes.POINTERMOVE, { pointerType: "mouse" });
  expect(scene.pick).toHaveBeenCalledWith(1, 2);
  expect(ring.tile).toEqual({ q: 2, r: 1 });
  expect(onSelected).not.toHaveBeenCalled();
});

test("a mouse tap shows the ring and selects the tile", () => {
  const { ring, onSelected, send } = setup();
  send(PointerEventTypes.POINTERTAP, { pointerType: "mouse", button: 0 });
  expect(ring.tile).toEqual({ q: 2, r: 1 });
  expect(onSelected).toHaveBeenCalledWith({ q: 2, r: 1 }, undefined);
});

test("the ring is refreshed after a selection changed the blocked state", () => {
  const ring = createRing({} as Scene);
  let blocked = false;
  const handler = createPointerHandler(
    {} as Scene,
    ring,
    () => {
      blocked = true; // the selection placed a building
    },
    () => 1,
    () => blocked,
  );
  const pickInfo = { hit: true, pickedPoint: hexToPixel(2, 1) };
  handler({
    type: PointerEventTypes.POINTERTAP,
    event: { pointerType: "mouse", button: 0 },
    pickInfo,
  } as unknown as PointerInfo);
  expect(ring.blocked).toBe(true);
});

test("a tapped tower selects its tile instead of the ground behind it", () => {
  const ring = createRing({} as Scene);
  const onSelected = vi.fn();
  const { x, z } = hexToPixel(0, -2);
  const handler = createPointerHandler(
    {} as Scene,
    ring,
    onSelected,
    () => 1,
    () => false,
    () => ({ x, y: 0, z }),
  );
  handler({
    type: PointerEventTypes.POINTERTAP,
    event: { pointerType: "mouse", button: 0 },
    pickInfo: { hit: true, pickedPoint: hexToPixel(2, 1) },
  } as unknown as PointerInfo);
  expect(onSelected).toHaveBeenCalledWith({ q: 0, r: -2 }, undefined);
});

test("a right click is ignored", () => {
  const { ring, onSelected, send } = setup();
  send(PointerEventTypes.POINTERTAP, { pointerType: "mouse", button: 2 });
  expect(ring.tile).toBeNull();
  expect(onSelected).not.toHaveBeenCalled();
});

test("other pointer events are ignored", () => {
  const { ring, onSelected, send } = setup();
  send(PointerEventTypes.POINTERDOWN, { pointerType: "mouse", button: 0 });
  expect(ring.tile).toBeNull();
  expect(onSelected).not.toHaveBeenCalled();
});

test("a touch move is ignored", () => {
  const { ring, scene, send } = setup();
  send(PointerEventTypes.POINTERMOVE, { pointerType: "touch" });
  expect(scene.pick).not.toHaveBeenCalled();
  expect(ring.tile).toBeNull();
});

test("the first touch tap only moves the ring, the second selects", () => {
  const { ring, onSelected, send } = setup();
  send(PointerEventTypes.POINTERTAP, { pointerType: "touch", button: 0 });
  expect(ring.tile).toEqual({ q: 2, r: 1 });
  expect(onSelected).not.toHaveBeenCalled();

  send(PointerEventTypes.POINTERTAP, { pointerType: "touch", button: 0 });
  expect(onSelected).toHaveBeenCalledWith({ q: 2, r: 1 }, undefined);
});

function setupBlocked(blocked: boolean) {
  const ring = createRing({} as Scene);
  const onSelected = vi.fn();
  const onBlocked = vi.fn();
  const handler = createPointerHandler(
    {
      pointerX: 1,
      pointerY: 2,
      pick: () => ({ hit: true, pickedPoint: hexToPixel(2, 1) }),
    } as unknown as Scene,
    ring,
    onSelected,
    () => 1,
    () => blocked,
    undefined,
    onBlocked,
  );
  const send = (type: number, pointerType: string) =>
    handler({
      type,
      event: { pointerType, button: 0 },
      pickInfo: { hit: true, pickedPoint: hexToPixel(2, 1) },
    } as unknown as PointerInfo);
  return { onSelected, onBlocked, send };
}

test("a mouse click on a blocked tile reports it", () => {
  const { onSelected, onBlocked, send } = setupBlocked(true);
  send(PointerEventTypes.POINTERTAP, "mouse");
  expect(onBlocked).toHaveBeenCalledTimes(1);
  expect(onBlocked).toHaveBeenCalledWith({ q: 2, r: 1 }, undefined);
  expect(onSelected).toHaveBeenCalledTimes(1);
});

test("only the second touch tap on a blocked tile reports it", () => {
  const { onSelected, onBlocked, send } = setupBlocked(true);
  send(PointerEventTypes.POINTERTAP, "touch");
  expect(onBlocked).not.toHaveBeenCalled();
  expect(onSelected).not.toHaveBeenCalled();
  send(PointerEventTypes.POINTERTAP, "touch");
  expect(onBlocked).toHaveBeenCalledTimes(1);
  expect(onSelected).toHaveBeenCalledTimes(1);
});

test("touch taps on two different blocked tiles report nothing", () => {
  const ring = createRing({} as Scene);
  const onBlocked = vi.fn();
  let tile = { q: 2, r: 1 };
  const handler = createPointerHandler(
    {} as unknown as Scene,
    ring,
    vi.fn(),
    () => 1,
    () => true,
    undefined,
    onBlocked,
  );
  const tap = () =>
    handler({
      type: PointerEventTypes.POINTERTAP,
      event: { pointerType: "touch", button: 0 },
      pickInfo: { hit: true, pickedPoint: hexToPixel(tile.q, tile.r) },
    } as unknown as PointerInfo);
  tap();
  tile = { q: 3, r: 1 };
  tap();
  expect(onBlocked).not.toHaveBeenCalled();
});

test("hovering and free tiles do not report a blocked tile", () => {
  const blocked = setupBlocked(true);
  blocked.send(PointerEventTypes.POINTERMOVE, "mouse");
  expect(blocked.onBlocked).not.toHaveBeenCalled();
  const free = setupBlocked(false);
  free.send(PointerEventTypes.POINTERTAP, "mouse");
  expect(free.onBlocked).not.toHaveBeenCalled();
});

test("a blocked tap without an onBlocked callback only selects", () => {
  const ring = createRing({} as Scene);
  const onSelected = vi.fn();
  const handler = createPointerHandler(
    {} as Scene,
    ring,
    onSelected,
    () => 1,
    () => true,
  );
  handler({
    type: PointerEventTypes.POINTERTAP,
    event: { pointerType: "mouse", button: 0 },
    pickInfo: { hit: true, pickedPoint: hexToPixel(2, 1) },
  } as unknown as PointerInfo);
  expect(onSelected).toHaveBeenCalledTimes(1);
});

test("only a primary click or tap counts as a settler selection", () => {
  const info = (type: number, button: number) =>
    ({ type, event: { button } }) as unknown as PointerInfo;
  expect(isPrimaryTap(info(PointerEventTypes.POINTERTAP, 0))).toBe(true);
  expect(isPrimaryTap(info(PointerEventTypes.POINTERDOUBLETAP, 0))).toBe(true);
  expect(isPrimaryTap(info(PointerEventTypes.POINTERTAP, 2))).toBe(false);
  expect(isPrimaryTap(info(PointerEventTypes.POINTERMOVE, 0))).toBe(false);
  expect(isPrimaryTap(info(PointerEventTypes.POINTERDOWN, 0))).toBe(false);
});

test("a double tap counts as a tap", () => {
  const { onSelected, send } = setup();
  send(PointerEventTypes.POINTERTAP, { pointerType: "touch", button: 0 });
  send(PointerEventTypes.POINTERDOUBLETAP, { pointerType: "touch", button: 0 });
  expect(onSelected).toHaveBeenCalledTimes(1);
});

test("the ring uses the footprint size of the selection", () => {
  const { ring, send } = setup(7);
  send(PointerEventTypes.POINTERMOVE, { pointerType: "mouse" });
  expect(ring.tiles).toHaveLength(7);
});

// a point 70 % of the way from tile (2, 1) to its corner 0
const nearCornerZero = {
  x: hexToPixel(2, 1).x + 0.7 * Math.cos(Math.PI / 6),
  z: hexToPixel(2, 1).z + 0.7 * Math.sin(Math.PI / 6),
};
const nearCornerFive = {
  x: hexToPixel(2, 1).x + 0.7 * Math.cos((11 * Math.PI) / 6),
  z: hexToPixel(2, 1).z + 0.7 * Math.sin((11 * Math.PI) / 6),
};

test("a size 3 ring follows the three tiles nearest to the pointer", () => {
  const { ring, onSelected, send } = setup(3, nearCornerZero);
  send(PointerEventTypes.POINTERMOVE, { pointerType: "mouse" });
  expect(ring.tile).toEqual({ q: 2, r: 1 });
  expect(ring.orientation).toBe("down");
  expect(ring.tiles).toEqual([
    { q: 2, r: 1 },
    { q: 3, r: 1 },
    { q: 2, r: 2 },
  ]);
  send(PointerEventTypes.POINTERTAP, { pointerType: "mouse", button: 0 });
  expect(onSelected).toHaveBeenCalledWith({ q: 2, r: 1 }, "down");
});

test("a touch tap on another corner of the tile moves the triangle", () => {
  const { ring, onSelected, scene, send } = setup(3, nearCornerZero);
  send(PointerEventTypes.POINTERTAP, { pointerType: "touch", button: 0 });
  expect(ring.orientation).toBe("down");
  scene.pick.mockReturnValue({ hit: true, pickedPoint: nearCornerFive });
  send(
    PointerEventTypes.POINTERTAP,
    { pointerType: "touch", button: 0 },
    {
      hit: true,
      pickedPoint: nearCornerFive,
    },
  );
  expect(ring.orientation).toBe("up");
  expect(onSelected).not.toHaveBeenCalled();
  send(
    PointerEventTypes.POINTERTAP,
    { pointerType: "touch", button: 0 },
    {
      hit: true,
      pickedPoint: nearCornerFive,
    },
  );
  expect(onSelected).toHaveBeenCalledWith({ q: 2, r: 1 }, "up");
});

test("the ring shows over a sea tile on the water and over a mountain tile on the ground", () => {
  const { ring, send } = setup();
  const tap = (point: { x: number; z: number }) =>
    send(
      PointerEventTypes.POINTERTAP,
      { pointerType: "mouse", button: 0 },
      { hit: true, pickedPoint: { ...point, y: TILE_TOP } },
    );
  const seaTile = { q: -(GRID_RADIUS + 20) / 2, r: GRID_RADIUS + 20 };
  expect(getArea(seaTile)).toBe("sea");
  tap(hexToPixel(seaTile.q, seaTile.r));
  expect(ring.tile).toEqual(seaTile);
  expect(meshes.find((mesh) => mesh.enabled)!.position.y).toBe(SEA_Y);

  const mountainTile = { q: 5, r: -GRID_RADIUS - 1 };
  expect(getArea(mountainTile)).toBe("mountain");
  tap(hexToPixel(mountainTile.q, mountainTile.r));
  expect(ring.tile).toEqual(mountainTile);
  expect(meshes.find((mesh) => mesh.enabled)!.position.y).toBeGreaterThan(
    TILE_TOP,
  );

  // on the third mountain row the ground is flat, the ring still lies above it
  const thirdRow = { q: 5, r: -GRID_RADIUS - 3 };
  expect(getArea(thirdRow)).toBe("mountain");
  tap(hexToPixel(thirdRow.q, thirdRow.r));
  const center = hexToPixel(thirdRow.q, thirdRow.r);
  const terrain = getMountainHeight(
    center.x,
    center.z - HEX_SIZE,
    GRID_RADIUS,
    getRiverCourse(GRID_RADIUS),
    0,
  );
  expect(meshes.find((mesh) => mesh.enabled)!.position.y).toBeGreaterThan(
    terrain,
  );

  // the beach in front of the sea is no tile
  tap(hexToPixel(0, GRID_RADIUS + 1));
  expect(ring.tile).toBeNull();
});

test("a pointer outside the board or without a hit hides the ring", () => {
  const { ring, onSelected, send } = setup();
  send(PointerEventTypes.POINTERMOVE, { pointerType: "mouse" });
  expect(ring.tile).not.toBeNull();

  const far = { hit: true, pickedPoint: hexToPixel(100, 0) };
  send(PointerEventTypes.POINTERTAP, { pointerType: "mouse", button: 0 }, far);
  expect(ring.tile).toBeNull();

  send(PointerEventTypes.POINTERMOVE, { pointerType: "mouse" });
  send(
    PointerEventTypes.POINTERTAP,
    { pointerType: "mouse", button: 0 },
    { hit: false, pickedPoint: null },
  );
  expect(ring.tile).toBeNull();

  send(PointerEventTypes.POINTERMOVE, { pointerType: "mouse" });
  send(
    PointerEventTypes.POINTERTAP,
    { pointerType: "mouse", button: 0 },
    { hit: true, pickedPoint: null },
  );
  expect(ring.tile).toBeNull();

  send(PointerEventTypes.POINTERMOVE, { pointerType: "mouse" });
  send(PointerEventTypes.POINTERTAP, { pointerType: "mouse", button: 0 }, null);
  expect(ring.tile).toBeNull();
  expect(onSelected).not.toHaveBeenCalled();
});
