import { Sprite, SpriteManager, type Scene } from "@babylonjs/core";
import type { HexCoordinates } from "../../engine/board";
import { hexToPixel } from "../../engine/hexGeometry";

// the signs float above the buildings
const SIGN_HEIGHT = 2.6;
// size of a sign at the nearest zoom; it grows with the camera distance so that
// it stays readable from afar
const SIGN_SIZE = 0.9;
const MAX_SIGNS = 256;
// below this camera distance a sign keeps its base size
const NEAR_DISTANCE = 12;

// a yellow lightning bolt on a dark disc, crossed out in red
const SIGN_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">' +
  '<circle cx="64" cy="64" r="58" fill="#263238" fill-opacity="0.85" stroke="#ffffff" stroke-width="4"/>' +
  '<path d="M74 14 L36 72 H58 L50 114 L92 52 H68 Z" fill="#ffd600" stroke="#795548" stroke-width="3" stroke-linejoin="round"/>' +
  '<path d="M26 26 L102 102" stroke="#e53935" stroke-width="12" stroke-linecap="round"/>' +
  "</svg>";

export const SIGN_IMAGE = `data:image/svg+xml;utf8,${encodeURIComponent(SIGN_SVG)}`;

// the size factor of the signs at this distance of the camera from its target
export function getSignScale(distance: number): number {
  return Math.max(1, distance / NEAR_DISTANCE);
}

export type PowerSignRenderer = {
  // one sign above each of these building centers
  setCenters: (centers: HexCoordinates[]) => void;
  // the centers with a sign, the sprite size and the draw calls (managers)
  getStats: () => { centers: HexCoordinates[]; size: number; meshes: number };
};

// The "no power connection" signs: sprites of one sprite manager, so they face
// the camera, cost one draw call however many there are, and are not pickable
// (a tap goes through to the building below).
export function createPowerSignRenderer(
  scene: Scene,
  getDistance: () => number,
): PowerSignRenderer {
  const manager = new SpriteManager(
    "powerSigns",
    SIGN_IMAGE,
    MAX_SIGNS,
    128,
    scene,
  );
  manager.isPickable = false;
  let marked: HexCoordinates[] = [];
  let sprites: Sprite[] = [];
  const getSize = () => SIGN_SIZE * getSignScale(getDistance());
  const resize = () => {
    for (const sprite of sprites) {
      sprite.size = getSize();
    }
  };
  scene.onBeforeRenderObservable.add(resize);
  return {
    setCenters: (centers) => {
      for (const sprite of sprites) {
        sprite.dispose();
      }
      marked = centers.slice(0, MAX_SIGNS).map((center) => ({ ...center }));
      sprites = marked.map((center) => {
        const sprite = new Sprite("powerSign", manager);
        const { x, z } = hexToPixel(center.q, center.r);
        sprite.position.set(x, SIGN_HEIGHT, z);
        sprite.size = getSize();
        sprite.isPickable = false;
        return sprite;
      });
    },
    getStats: () => ({
      centers: marked.map((center) => ({ ...center })),
      size: sprites.length > 0 ? sprites[0].size : getSize(),
      meshes: sprites.length > 0 ? 1 : 0,
    }),
  };
}
