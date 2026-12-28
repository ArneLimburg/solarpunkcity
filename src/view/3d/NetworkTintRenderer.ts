import {
  Color3,
  Matrix,
  Mesh,
  MeshBuilder,
  StandardMaterial,
  Vector3,
  type Scene,
} from "@babylonjs/core";
import { HEX_SIZE, TILE_TOP, hexToPixel } from "../../engine/hexGeometry";
import { createRoundedHexOutline } from "./hexCorners";
import { NETWORK_COLORS, type TintedTile } from "./networkTint";

// the tint lies just above the ground
const TINT_HEIGHT = TILE_TOP + 0.015;

export type NetworkTintRenderer = {
  // tints the tiles, each in the color of its network; no tiles hide the tint
  setTiles: (tiles: TintedTile[]) => void;
  // the tinted tiles, the colors used and the number of meshes drawn (draw calls)
  getStats: () => { tiles: number; colors: number[]; meshes: number };
};

// The tint of the power networks while the pylon is selected: one flat rounded
// hex as a thin-instanced mesh with a color per instance (one draw call however
// many tiles and networks), created once.
export function createNetworkTintRenderer(scene: Scene): NetworkTintRenderer {
  const shape = createRoundedHexOutline(HEX_SIZE).map(
    (point) => new Vector3(point.x, 0, point.z),
  );
  const mesh = MeshBuilder.CreatePolygon(
    "network-tint",
    { shape, sideOrientation: Mesh.DOUBLESIDE },
    scene,
  );
  const material = new StandardMaterial("network-tint", scene);
  material.diffuseColor = Color3.White();
  material.emissiveColor = new Color3(0.25, 0.25, 0.25);
  material.specularColor = Color3.Black();
  material.backFaceCulling = false;
  material.alpha = 0.55;
  // keeps the flat tint from flickering against the ground
  material.zOffset = -2;
  mesh.material = material;
  mesh.isPickable = false;
  // the instances sit on a stretch of the board and have no useful bounds
  mesh.alwaysSelectAsActiveMesh = true;
  mesh.setEnabled(false);

  let shown: TintedTile[] = [];
  return {
    setTiles: (tiles) => {
      shown = tiles;
      const matrices = new Float32Array(tiles.length * 16);
      const colors = new Float32Array(tiles.length * 4);
      tiles.forEach((tile, index) => {
        const { x, z } = hexToPixel(tile.q, tile.r);
        Matrix.Translation(x, TINT_HEIGHT, z).copyToArray(matrices, index * 16);
        colors.set([...NETWORK_COLORS[tile.color], 1], index * 4);
      });
      mesh.thinInstanceSetBuffer("matrix", matrices, 16, true);
      mesh.thinInstanceSetBuffer("color", colors, 4, true);
      // an empty mesh would be drawn once as a plain mesh at the origin
      mesh.setEnabled(tiles.length > 0);
    },
    getStats: () => ({
      tiles: shown.length,
      colors: [...new Set(shown.map(({ color }) => color))].sort(),
      meshes: mesh.isEnabled() ? 1 : 0,
    }),
  };
}
