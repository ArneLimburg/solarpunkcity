import { afterEach, beforeEach, expect, test, vi } from "vitest";

type Pointer = { x: number; y: number; type: string } | null;

const base = vi.hoisted(() => ({
  attach: vi.fn(),
  detach: vi.fn(),
  down: vi.fn(),
  up: vi.fn(),
  touch: vi.fn(),
}));

vi.mock("@babylonjs/core", () => ({
  Vector3: class {
    x: number;
    y: number;
    z: number;
    constructor(x: number, y: number, z: number) {
      this.x = x;
      this.y = y;
      this.z = z;
    }
  },
  ArcRotateCameraPointersInput: class {
    camera: unknown;
    panningSensibility = 1000;
    _pointA: Pointer = null;
    _pointB: Pointer = null;
    attachControl(noPreventDefault?: boolean) {
      base.attach(noPreventDefault);
    }
    detachControl() {
      base.detach();
    }
    onButtonDown(evt: unknown) {
      base.down(evt);
    }
    onButtonUp(evt: unknown) {
      base.up(evt);
    }
    onTouch(...args: unknown[]) {
      base.touch(...args);
    }
  },
}));

import { MapPointersInput } from "../../../src/view/3d/MapPointersInput";
import { GLIDE_DURATION } from "../../../src/view/3d/cameraPan";

const rect = { left: 0, top: 0, width: 1280, height: 800 };

function setup() {
  let frame: undefined | (() => void);
  const observable = {
    add: vi.fn((callback: () => void) => {
      frame = callback;
      return "observer";
    }),
    remove: vi.fn(),
  };
  const engine = { getDeltaTime: vi.fn(() => 16) };
  const camera = {
    alpha: Math.PI / 4,
    beta: Math.PI / 3,
    radius: 30,
    fov: 0.8,
    target: { x: 0, y: 0.1, z: 0 },
    setTarget: vi.fn((target: { x: number; y: number; z: number }) => {
      camera.target = target;
    }),
    getScene: () => ({
      onBeforeRenderObservable: observable,
      getEngine: () => engine,
    }),
    getEngine: () => ({
      getInputElement: () => ({ getBoundingClientRect: () => rect }),
    }),
  };
  const input = new MapPointersInput();
  (input as unknown as { camera: unknown }).camera = camera;
  const pointers = input as unknown as { _pointA: Pointer; _pointB: Pointer };
  return {
    input,
    camera,
    observable,
    engine,
    pointers,
    frame: () => frame!(),
  };
}

let now = 0;
beforeEach(() => {
  now = 1000;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  Object.values(base).forEach((fn) => fn.mockClear());
});
afterEach(() => {
  vi.restoreAllMocks();
});

const touch = (x: number, y: number) => ({ x, y, type: "touch" });
const down = (button = 0, ctrlKey = false) =>
  ({ button, ctrlKey }) as PointerEvent;

test("the base pan is switched off and the frame observer is attached", () => {
  const { input, observable } = setup();
  expect(input.panningSensibility).toBe(0);
  input.attachControl(true);
  expect(base.attach).toHaveBeenCalledWith(true);
  expect(observable.add).toHaveBeenCalledTimes(1);
  input.detachControl();
  expect(observable.remove).toHaveBeenCalledWith("observer");
  expect(base.detach).toHaveBeenCalled();
});

test("a drag with the left button moves the target and keeps the angles", () => {
  const { input, camera, pointers } = setup();
  pointers._pointA = { x: 640, y: 400, type: "mouse" };
  input.onButtonDown(down());
  now += 16;
  pointers._pointA = { x: 740, y: 400, type: "mouse" };
  input.onTouch(pointers._pointA, 100, 0);
  expect(camera.setTarget).toHaveBeenCalledTimes(1);
  expect(camera.setTarget.mock.calls[0].slice(1)).toEqual([false, true, true]);
  expect(Math.hypot(camera.target.x, camera.target.z)).toBeGreaterThan(1);
  expect(camera.alpha).toBe(Math.PI / 4);
  expect(camera.beta).toBe(Math.PI / 3);
  expect(camera.radius).toBe(30);
  expect(base.touch).not.toHaveBeenCalled();
});

test("the right button, the middle button and Ctrl + left button rotate", () => {
  const { input, camera, pointers } = setup();
  for (const evt of [down(2), down(1), down(0, true)]) {
    pointers._pointA = { x: 640, y: 400, type: "mouse" };
    input.onButtonDown(evt);
    input.onTouch(pointers._pointA, 10, 5);
    input.onButtonUp(evt);
  }
  expect(base.touch).toHaveBeenCalledTimes(3);
  expect(camera.setTarget).not.toHaveBeenCalled();
  // without a point (pointer lock) the base input handles it
  input.onTouch(null, 1, 1);
  expect(base.touch).toHaveBeenCalledTimes(4);
});

test("a pan that is released while moving glides on and stops", () => {
  const { input, camera, pointers, frame, engine } = setup();
  input.attachControl();
  pointers._pointA = touch(640, 400);
  input.onButtonDown(down());
  now += 16;
  pointers._pointA = touch(700, 400);
  input.onTouch(pointers._pointA, 60, 0);
  now += 16;
  pointers._pointA = null;
  input.onButtonUp(down());
  const before = camera.target.x;
  const calls = camera.setTarget.mock.calls.length;
  for (let time = 0; time < GLIDE_DURATION + 0.1; time += 0.016) {
    frame();
  }
  expect(camera.target.x).not.toBe(before);
  const afterGlide = camera.setTarget.mock.calls.length;
  expect(afterGlide).toBeGreaterThan(calls);
  frame();
  expect(camera.setTarget.mock.calls.length).toBe(afterGlide);
  expect(engine.getDeltaTime).toHaveBeenCalled();
});

test("a pointer that rested before the release causes no glide, a new pointer stops it", () => {
  const { input, camera, pointers, frame } = setup();
  input.attachControl();
  pointers._pointA = touch(640, 400);
  input.onButtonDown(down());
  now += 16;
  pointers._pointA = touch(700, 400);
  input.onTouch(pointers._pointA, 60, 0);
  now += 500;
  pointers._pointA = null;
  input.onButtonUp(down());
  const calls = camera.setTarget.mock.calls.length;
  frame();
  expect(camera.setTarget.mock.calls.length).toBe(calls);

  // glide, then stopped by a new pointer down
  pointers._pointA = touch(640, 400);
  input.onButtonDown(down());
  now += 16;
  pointers._pointA = touch(700, 400);
  input.onTouch(pointers._pointA, 60, 0);
  now += 16;
  pointers._pointA = null;
  input.onButtonUp(down());
  frame();
  const gliding = camera.setTarget.mock.calls.length;
  pointers._pointA = touch(640, 400);
  input.onButtonDown(down());
  frame();
  expect(camera.setTarget.mock.calls.length).toBe(gliding);
});

test("the target stays on the board and dragging back moves it at once", () => {
  const { input, camera, pointers } = setup();
  pointers._pointA = touch(640, 400);
  input.onButtonDown(down());
  let x = 640;
  for (let i = 0; i < 80; i++) {
    now += 16;
    x -= 20;
    pointers._pointA = touch(x, 400);
    input.onTouch(pointers._pointA, -20, 0);
  }
  const edge = { ...camera.target };
  now += 16;
  x += 20;
  pointers._pointA = touch(x, 400);
  input.onTouch(pointers._pointA, 20, 0);
  expect(camera.target.x === edge.x && camera.target.z === edge.z).toBe(false);
});

test("a second finger ends the pan and the remaining finger goes on without a jump", () => {
  const { input, camera, pointers } = setup();
  pointers._pointA = touch(300, 400);
  input.onButtonDown(down());
  pointers._pointB = touch(500, 400);
  input.onButtonDown(down());
  input.onTouch(touch(300, 400), 5, 5);
  expect(camera.setTarget).not.toHaveBeenCalled();
  expect(base.touch).toHaveBeenCalled();
  // the first finger is lifted, the second becomes the only one
  pointers._pointA = pointers._pointB;
  pointers._pointB = null;
  input.onButtonUp(down());
  now += 16;
  pointers._pointA = touch(520, 400);
  input.onTouch(pointers._pointA, 20, 0);
  expect(camera.setTarget).toHaveBeenCalledTimes(1);
  expect(Math.hypot(camera.target.x, camera.target.z)).toBeLessThan(3);
});

test("two fingers zoom, rotate by twisting and tilt without moving the target", () => {
  const { input, camera } = setup();
  const a = { x: 400, y: 400 };
  const b = { x: 600, y: 400 };
  // first move after the second finger: nothing yet
  input.onMultiTouch(a, b, 0, 40000, null, { x: 500, y: 400 });
  expect(camera.radius).toBe(30);
  // fingers move apart (zoom in), twist by 0.2 rad and move up
  const c = { x: 390, y: 395 };
  const d = {
    x: 390 + 220 * Math.cos(0.2),
    y: 395 + 220 * Math.sin(0.2),
  };
  input.onMultiTouch(
    a,
    b,
    40000,
    220 * 220,
    { x: 500, y: 400 },
    { x: 500, y: 390 },
  );
  input.onMultiTouch(
    c,
    d,
    220 * 220,
    220 * 220,
    { x: 500, y: 390 },
    {
      x: 500,
      y: 390,
    },
  );
  expect(camera.radius).toBeCloseTo(30 * (200 / 220), 5);
  expect(camera.alpha).toBeCloseTo(Math.PI / 4 + 0.2, 5);
  expect(camera.beta).toBeCloseTo(Math.PI / 3 + 10 * 0.005, 5);
  expect(camera.setTarget).not.toHaveBeenCalled();
  // lifting a finger ends the gesture; a zero distance does not zoom
  input.onMultiTouch(c, null, 220 * 220, 0, { x: 500, y: 390 }, null);
  input.onMultiTouch(a, b, 0, 0, null, { x: 500, y: 400 });
  input.onMultiTouch(a, b, 100, 0, { x: 0, y: 0 }, { x: 500, y: 400 });
  expect(camera.radius).toBeCloseTo(30 * (200 / 220), 5);
});
