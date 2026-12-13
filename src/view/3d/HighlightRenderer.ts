import {
  Color3,
  Matrix,
  Mesh,
  MeshBuilder,
  StandardMaterial,
  Vector3,
  type Scene,
} from "@babylonjs/core";
import type { HexCoordinates } from "../../engine/board";
import { HEX_SIZE, TILE_TOP, hexToPixel } from "../../engine/hexGeometry";
import { getHighlightTiles } from "../../stats/highlight";
import { createRoundedHexOutline } from "./hexCorners";
import { getHighlightAlpha } from "./highlightPulse";

// the marks lie just above the ground
const HIGHLIGHT_HEIGHT = TILE_TOP + 0.02;
// the red of the blocked tiles (SelectionRing.ts)
const HIGHLIGHT_RED = new Color3(0.9, 0.2, 0.2);
// slightly emissive: stays visible at night and on snow
const HIGHLIGHT_GLOW = new Color3(0.3, 0.06, 0.06);

export type HighlightRenderer = {
  // marks every footprint tile of the buildings with these centers
  setCenters: (centers: HexCoordinates[]) => void;
  // what is marked now: the centers, the tiles, the current opacity and the
  // number of meshes that are drawn (draw calls)
  getStats: () => {
    centers: HexCoordinates[];
    tiles: number;
    alpha: number;
    meshes: number;
  };
};

// The red marks: one flat rounded hex as a thin-instanced mesh (one draw call
// however many tiles are marked), created once. The opacity pulses in the
// render loop.
export function createHighlightRenderer(
  scene: Scene,
  isReducedMotion: () => boolean,
  now: () => number,
): HighlightRenderer {
  const shape = createRoundedHexOutline(HEX_SIZE).map(
    (point) => new Vector3(point.x, 0, point.z),
  );
  const mesh = MeshBuilder.CreatePolygon(
    "highlight",
    { shape, sideOrientation: Mesh.DOUBLESIDE },
    scene,
  );
  const material = new StandardMaterial("highlight", scene);
  material.diffuseColor = HIGHLIGHT_RED;
  material.emissiveColor = HIGHLIGHT_GLOW;
  material.specularColor = Color3.Black();
  material.backFaceCulling = false;
  // keeps the flat marks from flickering against the ground
  material.zOffset = -2;
  mesh.material = material;
  mesh.isPickable = false;
  // the instances sit on a stretch of the board and have no useful bounds
  mesh.alwaysSelectAsActiveMesh = true;
  mesh.setEnabled(false);

  let marked: HexCoordinates[] = [];
  let tileCount = 0;
  const setAlpha = () => {
    material.alpha = getHighlightAlpha(now(), isReducedMotion());
  };
  setAlpha();
  scene.onBeforeRenderObservable.add(setAlpha);

  return {
    setCenters: (centers) => {
      marked = centers.map((center) => ({ ...center }));
      const tiles = getHighlightTiles(centers);
      tileCount = tiles.length;
      const matrices = new Float32Array(tiles.length * 16);
      tiles.forEach((tile, index) => {
        const { x, z } = hexToPixel(tile.q, tile.r);
        Matrix.Translation(x, HIGHLIGHT_HEIGHT, z).copyToArray(
          matrices,
          index * 16,
        );
      });
      mesh.thinInstanceSetBuffer("matrix", matrices, 16, true);
      // an empty mesh would be drawn once as a plain mesh at the origin
      mesh.setEnabled(tiles.length > 0);
    },
    getStats: () => ({
      centers: marked.map((center) => ({ ...center })),
      tiles: tileCount,
      alpha: material.alpha,
      meshes: mesh.isEnabled() ? 1 : 0,
    }),
  };
}
