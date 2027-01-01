import { afterEach, expect, test, vi } from "vitest";

const state = vi.hoisted(() => ({
  renderLoop: undefined as undefined | (() => void),
  beforeRender: undefined as undefined | (() => void),
  engine: undefined as undefined | Record<string, ReturnType<typeof vi.fn>>,
  scene: undefined as undefined | Record<string, ReturnType<typeof vi.fn>>,
  meshes: [] as { name: string; material?: unknown; isPickable: boolean }[],
}));

vi.mock("@babylonjs/core", () => {
  class Vector3 {
    static Zero = () => new Vector3();
    x: number;
    y: number;
    z: number;
    constructor(x = 0, y = 0, z = 0) {
      this.x = x;
      this.y = y;
      this.z = z;
    }
  }
  class Engine {
    resize = vi.fn();
    resetTextureCache = vi.fn();
    dispose = vi.fn();
    runRenderLoop = vi.fn((loop: () => void) => {
      state.renderLoop = loop;
    });
    constructor() {
      state.engine = this as never;
    }
  }
  class Scene {
    render = vi.fn();
    dispose = vi.fn();
    onBeforeRenderObservable = {
      add: vi.fn((callback: () => void) => {
        state.beforeRender = callback;
      }),
    };
    constructor() {
      state.scene = this as never;
    }
  }
  class ArcRotateCamera {
    attachControl = vi.fn();
    inputs = { removeByType: vi.fn(), add: vi.fn() };
    target = new Vector3();
    radius = 30;
    setTarget = vi.fn((target: Vector3) => {
      this.target = target;
    });
    lowerRadiusLimit = 0;
    upperRadiusLimit = 0;
    lowerBetaLimit = 0;
    upperBetaLimit = 0;
    beta = 1;
    minZ = 1;
    layerMask = 0;
  }
  const mesh = (name: string) => {
    const result = { name, material: undefined, isPickable: true };
    state.meshes.push(result);
    return result;
  };
  return {
    Vector3,
    Engine,
    Scene,
    ArcRotateCamera,
    HemisphericLight: class {},
    Color3: class {},
    StandardMaterial: class {
      name: string;
      constructor(name: string) {
        this.name = name;
      }
    },
    Texture: { SKYBOX_MODE: 5 },
    CubeTexture: { CreateFromImages: (files: string[]) => ({ files }) },
    MeshBuilder: {
      CreateBox: (name: string) => mesh(name),
      CreateGround: (name: string) => mesh(name),
    },
  };
});
vi.mock("../../../src/view/3d/TileRenderer", () => ({
  makeMaterial: (name: string, color: unknown) => ({ name, color }),
  FOREST_FLOOR_COLOR: { forest: true },
}));

vi.mock("../../../src/view/3d/MapPointersInput", () => ({
  MapPointersInput: class {},
}));

import {
  MAX_CAMERA_BETA,
  maxCameraBeta,
} from "../../../src/view/3d/cameraLimits";
import { TILE_TOP } from "../../../src/engine/hexGeometry";
import { setupScene } from "../../../src/view/3d/sceneSetup";

afterEach(() => {
  vi.restoreAllMocks();
  state.meshes.length = 0;
});

const observer = {
  callback: undefined as undefined | (() => void),
  observe: vi.fn(),
  disconnect: vi.fn(),
};

function stubResizeObserver() {
  observer.observe = vi.fn();
  observer.disconnect = vi.fn();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        observer.callback = callback;
      }
      observe = observer.observe;
      disconnect = observer.disconnect;
    },
  );
}

test("the scene has a skybox, a camera, a background ground and a render loop", () => {
  stubResizeObserver();
  const canvas = {} as HTMLCanvasElement;
  const { camera, engine, scene, startRendering } = setupScene(canvas);
  // nothing is drawn before the caller starts the loop
  expect(state.renderLoop).toBeUndefined();
  startRendering();
  expect(camera.attachControl).toHaveBeenCalledWith(canvas, true);
  // the map pointers input replaces the default one
  expect(camera.inputs.removeByType).toHaveBeenCalledWith(
    "ArcRotateCameraPointersInput",
  );
  expect(camera.inputs.add).toHaveBeenCalledTimes(1);
  expect(camera.upperRadiusLimit).toBe(90);
  expect(camera.upperBetaLimit).toBe(MAX_CAMERA_BETA);
  expect(camera.minZ).toBe(0.1);
  // all layers: the main map also draws the selection marker
  expect(camera.layerMask).toBe(0xffffffff);
  expect(state.meshes.map((mesh) => mesh.name)).toEqual(["skyBox", "ground"]);
  expect(state.meshes[1].material).toEqual({
    name: "land",
    color: { forest: true },
  });
  // the skybox follows the camera
  expect(state.meshes[0]).toMatchObject({ infiniteDistance: true });
  // only the pick plane of the tile renderer is pickable
  expect(state.meshes.map((mesh) => mesh.isPickable)).toEqual([false, false]);

  state.renderLoop!();
  expect(engine.resetTextureCache).toHaveBeenCalledBefore(state.scene!.render);
  expect((scene as never as { render: unknown }).render).toHaveBeenCalled();
  expect(engine).toBe(state.engine);
  vi.unstubAllGlobals();
});

test("the camera target is clamped before every render", () => {
  stubResizeObserver();
  const { camera } = setupScene({} as HTMLCanvasElement);
  const mock = camera as unknown as {
    target: { x: number; y: number; z: number };
    radius: number;
    setTarget: ReturnType<typeof vi.fn>;
  };

  // inside the limit: untouched
  mock.target = { x: 10, y: TILE_TOP, z: 0 };
  state.beforeRender!();
  expect(mock.setTarget).not.toHaveBeenCalled();

  // beyond the east edge of the board: pulled back onto it, angles kept
  mock.target = { x: 200, y: 0, z: 0 };
  mock.radius = 90;
  state.beforeRender!();
  expect(mock.setTarget).toHaveBeenCalledWith(
    expect.objectContaining({ x: 30 * Math.sqrt(3), y: TILE_TOP, z: 0 }),
    false,
    false,
    true,
  );

  // off the ground: y is reset
  mock.setTarget.mockClear();
  mock.target = { x: 0, y: 3, z: 0 };
  state.beforeRender!();
  expect(mock.setTarget).toHaveBeenCalledWith(
    expect.objectContaining({ x: 0, y: TILE_TOP, z: 0 }),
    false,
    false,
    true,
  );
  vi.unstubAllGlobals();
});

test("the camera beta is lowered when it would put the camera too low", () => {
  stubResizeObserver();
  const { camera } = setupScene({} as HTMLCanvasElement);
  const mock = camera as unknown as { beta: number; radius: number };

  // steeper than allowed at the closest zoom: lowered
  mock.radius = 2;
  mock.beta = 1.5;
  state.beforeRender!();
  expect(mock.beta).toBe(maxCameraBeta(2));

  // within the limit: unchanged
  mock.beta = 1;
  state.beforeRender!();
  expect(mock.beta).toBe(1);
  vi.unstubAllGlobals();
});

test("a canvas size change resizes the engine until the scene is disposed", () => {
  stubResizeObserver();
  const canvas = {} as HTMLCanvasElement;
  const { dispose } = setupScene(canvas);
  expect(observer.observe).toHaveBeenCalledWith(canvas);
  observer.callback!();
  expect(state.engine!.resize).toHaveBeenCalled();

  dispose();
  expect(observer.disconnect).toHaveBeenCalled();
  expect(state.scene!.dispose).toHaveBeenCalled();
  expect(state.engine!.dispose).toHaveBeenCalled();
  vi.unstubAllGlobals();
});

test("errors while disposing are logged and swallowed", () => {
  stubResizeObserver();
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const { dispose } = setupScene({} as HTMLCanvasElement);
  const failure = new Error("boom");
  state.scene!.dispose.mockImplementation(() => {
    throw failure;
  });
  expect(() => dispose()).not.toThrow();
  expect(error).toHaveBeenCalledWith(failure);
  expect(state.engine!.dispose).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});
