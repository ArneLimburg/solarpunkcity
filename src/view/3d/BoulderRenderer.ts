import {
  Color3,
  Mesh,
  StandardMaterial,
  VertexData,
  type Scene,
} from "@babylonjs/core";
import { getBuilding, type HexCoordinates } from "../../engine/board";
import { tileKey } from "../../engine/hexGeometry";
import {
  BOULDER_TRIANGLES,
  getBoulderGeometry,
  getBoulderMatrix,
  getBoulders,
  getMountainTiles,
} from "./boulders";

export type BoulderRenderer = {
  // hides the boulders of tiles that a building covers, or shows them again
  setCovered: (tiles: HexCoordinates[], covered: boolean) => void;
  // draws the boulders of the mountain tiles the board gained (free ones only)
  addTiles: () => void;
  getStats: () => {
    tiles: number;
    boulders: number;
    triangles: number;
    meshes: number;
  };
};

// All boulders are thin instances of one faceted base mesh with one material and an instance
// color each; they are not pickable.
export function createBoulderRenderer(scene: Scene): BoulderRenderer {
  const mesh = new Mesh("boulders", scene);
  const data = new VertexData();
  const geometry = getBoulderGeometry();
  data.positions = geometry.positions;
  data.normals = geometry.normals;
  data.indices = geometry.indices;
  data.applyToMesh(mesh);
  const material = new StandardMaterial("boulders", scene);
  material.diffuseColor = Color3.White();
  material.specularColor = Color3.Black();
  material.backFaceCulling = false;
  mesh.material = material;
  mesh.isPickable = false;

  // the matrices and colors of the free mountain tiles
  const known = new Set<string>();
  const free = new Map<string, { matrices: number[]; colors: number[] }>();
  const layouts = (tile: HexCoordinates) => {
    const boulders = getBoulders(tile);
    return {
      matrices: boulders.flatMap((boulder) => getBoulderMatrix(tile, boulder)),
      colors: boulders.flatMap(({ shade }) => [shade, shade, shade * 0.95, 1]),
    };
  };

  const refresh = () => {
    const matrices = [...free.values()].flatMap((tile) => tile.matrices);
    const colors = [...free.values()].flatMap((tile) => tile.colors);
    mesh.thinInstanceSetBuffer(
      "matrix",
      matrices.length > 0 ? new Float32Array(matrices) : null,
      16,
      false,
    );
    mesh.thinInstanceSetBuffer(
      "color",
      colors.length > 0 ? new Float32Array(colors) : null,
      4,
      false,
    );
    if (matrices.length > 0) mesh.thinInstanceRefreshBoundingInfo(true);
    // an empty buffer would draw the base mesh once at the origin
    mesh.isVisible = matrices.length > 0;
  };

  const addTiles = () => {
    for (const tile of getMountainTiles()) {
      const key = tileKey(tile);
      if (known.has(key)) continue;
      known.add(key);
      if (getBuilding(tile) === undefined) {
        free.set(key, layouts(tile));
      }
    }
    refresh();
  };
  addTiles();

  return {
    addTiles,
    setCovered: (tiles, covered) => {
      for (const tile of tiles) {
        const key = tileKey(tile);
        // tiles of other areas have no boulders
        if (!known.has(key)) continue;
        if (covered) {
          free.delete(key);
        } else {
          free.set(key, layouts(tile));
        }
      }
      refresh();
    },
    getStats: () => {
      const boulders = [...free.values()].reduce(
        (sum, tile) => sum + tile.matrices.length / 16,
        0,
      );
      return {
        tiles: free.size,
        boulders,
        triangles: boulders * BOULDER_TRIANGLES,
        meshes: 1,
      };
    },
  };
}
