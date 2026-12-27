import {
  ArcRotateCameraPointersInput,
  Vector3,
  type Nullable,
  type Observer,
  type Scene,
} from "@babylonjs/core";
import { getBoardBounds } from "../../engine/board";
import { clampCameraTarget } from "./cameraLimits";
import {
  getPanShift,
  getTwistAlphaDelta,
  getTwistAngle,
  startGlide,
  stepGlide,
  TILT_PER_PIXEL,
  updateVelocity,
  type CameraPose,
  type Glide,
  type Vec2,
} from "./cameraPan";

type Pointer = { x: number; y: number };

// Pointers input of the map camera: one finger or the left mouse button pans so that the ground
// point stays under the pointer, the right and middle button and Ctrl + left button rotate and
// tilt, two fingers zoom, rotate (twist) and tilt. A released pan glides on briefly.
export class MapPointersInput extends ArcRotateCameraPointersInput {
  private panning = false;
  private velocity: Vec2 | null = null;
  private lastMoveTime = 0;
  private glide: Glide | null = null;
  private twistAngle: number | null = null;
  private frameObserver: Nullable<Observer<Scene>> = null;

  constructor() {
    super();
    // the base input pans with this; panning is done here
    this.panningSensibility = 0;
  }

  override attachControl(noPreventDefault?: boolean) {
    super.attachControl(noPreventDefault);
    const scene = this.camera.getScene();
    this.frameObserver = scene.onBeforeRenderObservable.add(() => {
      if (this.glide) {
        const step = stepGlide(
          this.glide,
          scene.getEngine().getDeltaTime() / 1000,
        );
        this.glide = step.glide;
        this.moveTarget(step.move);
      }
    });
  }

  override detachControl() {
    this.camera.getScene().onBeforeRenderObservable.remove(this.frameObserver);
    this.frameObserver = null;
    this.glide = null;
    super.detachControl();
  }

  override onButtonDown(evt: PointerEvent) {
    super.onButtonDown(evt);
    this.glide = null;
    this.velocity = null;
    this.lastMoveTime = performance.now();
    this.twistAngle = null;
    // a second finger ends the pan
    this.panning =
      this.tracked._pointB === null && evt.button === 0 && !evt.ctrlKey;
  }

  override onButtonUp(evt: PointerEvent) {
    super.onButtonUp(evt);
    const wasPanning = this.panning;
    // the remaining finger of two goes on panning
    const { _pointA } = this.tracked;
    this.panning = _pointA !== null && _pointA.type === "touch";
    if (this.panning) {
      this.velocity = null;
    } else if (wasPanning) {
      this.glide = startGlide(
        this.velocity,
        (performance.now() - this.lastMoveTime) / 1000,
      );
    }
  }

  override onTouch(point: Nullable<Pointer>, offsetX: number, offsetY: number) {
    if (!this.panning || !point) {
      super.onTouch(point as never, offsetX, offsetY);
      return;
    }
    const shift = getPanShift(
      this.getPose(),
      this.getView(),
      { x: point.x - offsetX, y: point.y - offsetY },
      point,
    );
    const now = performance.now();
    this.velocity = updateVelocity(
      this.velocity,
      shift,
      (now - this.lastMoveTime) / 1000,
    );
    this.lastMoveTime = now;
    this.moveTarget(shift);
  }

  override onMultiTouch(
    pointA: Nullable<Pointer>,
    pointB: Nullable<Pointer>,
    previousPinchSquaredDistance: number,
    pinchSquaredDistance: number,
    previousMultiTouchPanPosition: Nullable<Pointer>,
    multiTouchPanPosition: Nullable<Pointer>,
  ) {
    if (!pointA || !pointB || !multiTouchPanPosition) {
      this.twistAngle = null;
      return;
    }
    const angle = getTwistAngle(pointA, pointB);
    const { camera } = this;
    if (
      previousPinchSquaredDistance > 0 &&
      pinchSquaredDistance > 0 &&
      previousMultiTouchPanPosition &&
      this.twistAngle !== null
    ) {
      camera.radius *= Math.sqrt(
        previousPinchSquaredDistance / pinchSquaredDistance,
      );
      camera.alpha += getTwistAlphaDelta(this.twistAngle, angle);
      camera.beta -=
        (multiTouchPanPosition.y - previousMultiTouchPanPosition.y) *
        TILT_PER_PIXEL;
    }
    this.twistAngle = angle;
  }

  // the pointers the base input tracks (private in its typings)
  private get tracked() {
    return this as unknown as {
      _pointA: { type: string } | null;
      _pointB: object | null;
    };
  }

  private getPose(): CameraPose {
    const { camera } = this;
    return {
      alpha: camera.alpha,
      beta: camera.beta,
      radius: camera.radius,
      target: { x: camera.target.x, z: camera.target.z },
      fov: camera.fov,
    };
  }

  private getView() {
    const rect = this.camera
      .getEngine()
      .getInputElement()!
      .getBoundingClientRect();
    return {
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
    };
  }

  // moves the target within the board and keeps alpha, beta and radius
  private moveTarget(shift: Vec2) {
    const { target } = this.camera;
    const next = clampCameraTarget(
      { x: target.x + shift.x, y: target.y, z: target.z + shift.z },
      getBoardBounds(),
    );
    this.camera.setTarget(
      new Vector3(next.x, next.y, next.z),
      false,
      true,
      true,
    );
  }
}
