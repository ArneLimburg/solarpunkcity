import { expect, test, vi } from "vitest";
import type { Scene } from "@babylonjs/core";

type FakeSprite = {
  manager: unknown;
  size: number;
  isPickable: boolean;
  position: { set: (x: number, y: number, z: number) => void; x: number };
  disposed: boolean;
  dispose: () => void;
};
const managers = vi.hoisted(() => [] as unknown[]);
const sprites = vi.hoisted(() => [] as unknown[]);

vi.mock("@babylonjs/core", async () => {
  const actual =
    await vi.importActual<typeof import("@babylonjs/core")>("@babylonjs/core");
  class SpriteManager {
    isPickable = true;
    constructor() {
      managers.push(this);
    }
  }
  class Sprite {
    size = 1;
    isPickable = true;
    disposed = false;
    position = {
      x: 0,
      y: 0,
      z: 0,
      set(x: number, y: number, z: number) {
        Object.assign(this, { x, y, z });
      },
    };
    manager: unknown;
    constructor(_name: string, manager: unknown) {
      this.manager = manager;
      sprites.push(this);
    }
    dispose() {
      this.disposed = true;
    }
  }
  return { ...actual, SpriteManager, Sprite };
});

import {
  SIGN_IMAGE,
  createPowerSignRenderer,
  getSignScale,
} from "../../../src/view/3d/PowerSignRenderer";
import { hexToPixel } from "../../../src/engine/hexGeometry";

function setup() {
  const callbacks: (() => void)[] = [];
  const scene = {
    onBeforeRenderObservable: {
      add: (callback: () => void) => callbacks.push(callback),
    },
  } as unknown as Scene;
  const state = { distance: 10 };
  const renderer = createPowerSignRenderer(scene, () => state.distance);
  return { renderer, state, frame: () => callbacks.forEach((c) => c()) };
}

test("the sign grows with the camera distance but never shrinks", () => {
  expect(getSignScale(5)).toBe(1);
  expect(getSignScale(48)).toBe(4);
});

test("one sprite manager draws all signs and none of them is pickable", () => {
  const { renderer } = setup();
  const manager = managers[managers.length - 1] as { isPickable: boolean };
  expect(manager.isPickable).toBe(false);
  expect(SIGN_IMAGE).toContain("image/svg+xml");
  expect(renderer.getStats()).toMatchObject({ centers: [], meshes: 0 });

  renderer.setCenters([
    { q: 3, r: 1 },
    { q: -2, r: 4 },
  ]);
  const first = sprites[sprites.length - 2] as FakeSprite;
  expect(first.manager).toBe(manager);
  expect(first.isPickable).toBe(false);
  expect(first.position.x).toBeCloseTo(hexToPixel(3, 1).x);
  expect(renderer.getStats()).toMatchObject({
    centers: [
      { q: 3, r: 1 },
      { q: -2, r: 4 },
    ],
    meshes: 1,
  });

  // new centers replace the old signs
  renderer.setCenters([{ q: 0, r: 0 }]);
  expect(first.disposed).toBe(true);
  expect(renderer.getStats().centers).toEqual([{ q: 0, r: 0 }]);
  renderer.setCenters([]);
  expect(renderer.getStats()).toMatchObject({ centers: [], meshes: 0 });
});

test("the signs stay readable when the camera moves away", () => {
  const { renderer, state, frame } = setup();
  renderer.setCenters([{ q: 1, r: 1 }]);
  const near = renderer.getStats().size;
  state.distance = 60;
  frame();
  expect(renderer.getStats().size).toBeGreaterThan(near);
});
