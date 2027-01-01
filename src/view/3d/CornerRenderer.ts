import {
  Color3,
  Matrix,
  MeshBuilder,
  Quaternion,
  Vector3,
  type Mesh,
  type Scene,
} from "@babylonjs/core";
import type { HexCoordinates } from "../../engine/board";
import {
  createCornerPiece,
  getCornerRotation,
  getTileCorners,
  getVertexCorners,
  getVertexFill,
  type TileCorner,
} from "./hexCorners";
import {
  HEX_SIZE,
  TILE_TOP,
  WATER_DEPTH,
  hexToPixel,
  tileKey,
} from "../../engine/hexGeometry";
import { makeMaterial, type GroundMaterials } from "./TileRenderer";

const MIXED_COLOR = new Color3(0.25, 0.2, 0.15);
const MIXED = "cornerMixed";

export type CornerRenderer = {
  // re-evaluates all vertices of the given tiles
  update: (tiles: HexCoordinates[]) => void;
  // adds the pieces of tiles the board gained (as forest) and fills their vertices
  addTiles: (tiles: HexCoordinates[]) => void;
  // name of the material that fills the vertex of a tile corner
  getMaterialName: (corner: TileCorner) => string | undefined;
};

const pieceKey = ({ tile, corner }: TileCorner) => `${tileKey(tile)}:${corner}`;

// Fills the gaps that the rounded corners of the hex tiles leave: one base mesh per material,
// the pieces are thin instances of it.
export function createCornerRenderer(
  scene: Scene,
  materials: GroundMaterials,
  tiles: HexCoordinates[],
  getGround: (coords: HexCoordinates) => string,
): CornerRenderer {
  const shape = createCornerPiece(HEX_SIZE).map(
    (point) => new Vector3(point.x, 0, point.z),
  );
  const meshes: Record<string, Mesh> = {};
  for (const material of [
    ...Object.values(materials),
    makeMaterial(MIXED, MIXED_COLOR, scene),
  ]) {
    const mesh = MeshBuilder.ExtrudePolygon(
      `corner_${material.name}`,
      { shape, depth: 0.2 },
      scene,
    );
    mesh.material = material;
    mesh.position.y = material === materials.water ? -WATER_DEPTH : 0;
    mesh.isPickable = false;
    meshes[material.name] = mesh;
  }

  // the matrix of every piece, and the material that currently fills it
  const matrices: Record<string, number[]> = {};
  const fills: Record<string, string | undefined> = {};
  const addMatrices = (added: HexCoordinates[]) => {
    for (const tile of added) {
      const center = hexToPixel(tile.q, tile.r);
      for (const corner of getTileCorners(tile)) {
        matrices[pieceKey(corner)] = Matrix.Compose(
          Vector3.One(),
          Quaternion.RotationAxis(
            Vector3.Up(),
            getCornerRotation(corner.corner),
          ),
          new Vector3(center.x, TILE_TOP, center.z),
        ).asArray() as number[];
      }
    }
  };
  addMatrices(tiles);

  const evaluate = (corner: TileCorner) =>
    getVertexFill(
      getVertexCorners(corner).map((shared) => getGround(shared.tile)),
      MIXED,
    );

  // only the buffers of materials that gained or lost a piece are rebuilt
  const dirty = new Set<string>(Object.keys(meshes));
  const refresh = () => {
    for (const name of dirty) {
      const mesh = meshes[name];
      const buffer: number[] = [];
      for (const [key, fill] of Object.entries(fills)) {
        if (fill === name) buffer.push(...matrices[key]);
      }
      // without instances the buffer is removed, there are no bounds to compute
      mesh.thinInstanceSetBuffer(
        "matrix",
        buffer.length > 0 ? new Float32Array(buffer) : null,
        16,
        false,
      );
      if (buffer.length > 0) mesh.thinInstanceRefreshBoundingInfo(true);
    }
    dirty.clear();
  };

  for (const tile of tiles) {
    for (const corner of getTileCorners(tile)) {
      fills[pieceKey(corner)] = evaluate(corner);
    }
  }
  refresh();

  const update = (changed: HexCoordinates[]) => {
    const changedFills = new Set<string | undefined>();
    for (const tile of changed) {
      for (const corner of getTileCorners(tile)) {
        for (const shared of getVertexCorners(corner)) {
          const key = pieceKey(shared);
          const fill = evaluate(shared);
          if (fills[key] === fill) continue;
          changedFills.add(fills[key]);
          changedFills.add(fill);
          fills[key] = fill;
        }
      }
    }
    // pieces without a fill (rim of the board) have no mesh
    changedFills.delete(undefined);
    for (const name of changedFills) dirty.add(name as string);
  };

  // many updates between two pictures rebuild each buffer once, before the next picture
  scene.onBeforeRenderObservable.add(() => {
    if (dirty.size > 0) refresh();
  });

  return {
    update,
    // the rim tiles of the old board get their fills now that they have neighbors
    addTiles: (added) => {
      addMatrices(added);
      update(added);
    },
    getMaterialName: (corner) => fills[pieceKey(corner)],
  };
}
