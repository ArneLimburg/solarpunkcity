import {
  ArcRotateCamera,
  Color3,
  CubeTexture,
  Engine,
  HemisphericLight,
  MeshBuilder,
  Scene,
  StandardMaterial,
  Texture,
  Vector3,
} from "@babylonjs/core";
import { getBoardBounds } from "../../engine/board";
import { gameGuard } from "../errorGuard";
import {
  clampCameraTarget,
  MAX_CAMERA_BETA,
  maxCameraBeta,
} from "./cameraLimits";
import { MapPointersInput } from "./MapPointersInput";
import { FOREST_FLOOR_COLOR, makeMaterial } from "./TileRenderer";

const SKYBOX_FILES = [
  "skybox/daylight-box-right.png",
  "skybox/daylight-box-top.png",
  "skybox/daylight-box-front.png",
  "skybox/daylight-box-left.png",
  "skybox/daylight-box-bottom.png",
  "skybox/daylight-box-back.png",
];

// light haze: linear fog, everything beyond the full haze is clipped by the camera
export const FOG_START = 150;
export const FOG_END = 450;
// matches the lower skybox
export const FOG_COLOR = new Color3(0.78, 0.86, 0.93);

export function createSkybox(scene: Scene) {
  // the box stays inside the camera's far plane (corner distance 433 < FOG_END)
  const skybox = MeshBuilder.CreateBox("skyBox", { size: 500.0 }, scene);
  // the skybox itself has no fog
  skybox.applyFog = false;
  // the box follows the camera, so it never cuts off the board, mountains or sea
  skybox.infiniteDistance = true;

  // Create the skybox material
  const skyboxMaterial = new StandardMaterial("skyBoxMaterial", scene);
  skyboxMaterial.backFaceCulling = false;
  skyboxMaterial.disableLighting = true;

  // Create a CubeTexture with explicit file list
  const reflectionTexture = CubeTexture.CreateFromImages(SKYBOX_FILES, scene);
  reflectionTexture.coordinatesMode = Texture.SKYBOX_MODE;

  skyboxMaterial.reflectionTexture = reflectionTexture;
  skybox.material = skyboxMaterial;
  skybox.isPickable = false;
}

// engine, scene, camera, light, skybox and background ground, render loop and resizing
export function setupScene(canvas: HTMLCanvasElement) {
  const engine = new Engine(canvas, true);
  const scene = new Scene(engine);
  createSkybox(scene);

  const camera = new ArcRotateCamera(
    "camera",
    Math.PI / 4,
    Math.PI / 3,
    30,
    Vector3.Zero(),
    scene,
  );
  camera.inputs.removeByType("ArcRotateCameraPointersInput");
  camera.inputs.add(new MapPointersInput());
  camera.attachControl(canvas, true);
  camera.lowerRadiusLimit = 2;
  camera.upperRadiusLimit = 90;
  camera.lowerBetaLimit = 0;
  camera.upperBetaLimit = MAX_CAMERA_BETA;
  camera.minZ = 0.1;
  camera.maxZ = FOG_END;
  scene.fogMode = Scene.FOGMODE_LINEAR;
  scene.fogStart = FOG_START;
  scene.fogEnd = FOG_END;
  scene.fogColor = FOG_COLOR;
  // all layers, also the one of the selection marker that the preview leaves out
  camera.layerMask = 0xffffffff;

  // keep the camera over the board and above the ground: clamp the pan target and beta
  scene.onBeforeRenderObservable.add(() => {
    const maxBeta = maxCameraBeta(camera.radius);
    if (camera.beta > maxBeta) {
      camera.beta = maxBeta;
    }
    const clamped = clampCameraTarget(camera.target, getBoardBounds());
    const { target } = camera;
    if (
      clamped.x !== target.x ||
      clamped.y !== target.y ||
      clamped.z !== target.z
    ) {
      // keep alpha, beta and radius, so the camera moves with the target
      camera.setTarget(
        new Vector3(clamped.x, clamped.y, clamped.z),
        false,
        false,
        true,
      );
    }
  });

  new HemisphericLight("hemi", new Vector3(0, 1, 0), scene);

  const ground = MeshBuilder.CreateGround(
    "ground",
    { width: 4000, height: 4000 },
    scene,
  );
  ground.material = makeMaterial("land", FOREST_FLOOR_COLOR, scene);
  ground.isPickable = false;

  // the map is not drawn before the caller says so (the loading screen covers it)
  const startRendering = () =>
    engine.runRenderLoop(() => {
      // Cached texture bindings can go stale in the embedded browser.
      // an error must never end the loop: the next frame is requested after this returns
      gameGuard.run(() => {
        engine.resetTextureCache();
        scene.render();
      });
    });

  const resizeObserver = new ResizeObserver(() => engine.resize());
  resizeObserver.observe(canvas);

  const dispose = () => {
    resizeObserver.disconnect();
    try {
      scene.dispose();
      engine.dispose();
    } catch (e) {
      console.error(e);
      // swallow errors during fast HMR / dev shutdown
    }
  };
  return { engine, scene, camera, dispose, startRendering };
}
