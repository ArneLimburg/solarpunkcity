import {
  Color3,
  Mesh,
  StandardMaterial,
  VertexData,
  type Scene,
} from "@babylonjs/core";
import { hexToPixel, TILE_TOP } from "../../engine/hexGeometry";
import { buildGeometry } from "./farmGeometry";
import type { FarmPart } from "./farms";
import { getDoubleTrackLayout } from "./doubleTrack";
import type { TrackShape } from "./track";

export type TrackStats = {
  tiles: number;
  // the meshes shown: all tracks together are one mesh, one draw call
  meshes: number;
  // the different shapes built so far (each is built once)
  shapes: number;
  // the triangles of the largest tile and of all tiles
  maxTriangles: number;
  triangles: number;
};

export type TrackRenderer = {
  // shows these tracks; the merged mesh is rebuilt only when the shapes
  // differ from the last call
  setTracks: (shapes: TrackShape[]) => void;
  getStats: () => TrackStats;
};

const shapeKey = ({ mask, station, bridge }: TrackShape) =>
  `${mask}${station ? "s" : ""}${bridge ? "b" : ""}`;

// all tracks of the map: one merged mesh; the layout and the triangle count
// of every shape are made once
export function createTrackRenderer(
  scene: Scene,
  hexSize: number,
): TrackRenderer {
  const mesh = new Mesh("tracks", scene);
  const material = new StandardMaterial("tracksMaterial", scene);
  material.specularColor = Color3.Black();
  material.backFaceCulling = false;
  mesh.material = material;
  mesh.isPickable = false;
  mesh.position.y = TILE_TOP;
  // the tracks span a stretch of the board and have no useful bounds
  mesh.alwaysSelectAsActiveMesh = true;
  mesh.setEnabled(false);
  const layouts = new Map<string, { parts: FarmPart[]; triangles: number }>();
  const getShape = (shape: TrackShape) => {
    const key = shapeKey(shape);
    let built = layouts.get(key);
    if (!built) {
      const parts = getDoubleTrackLayout(
        hexSize,
        shape.mask,
        shape.station,
        shape.bridge,
      );
      built = {
        parts,
        triangles: buildGeometry(parts).indices.length / 3,
      };
      layouts.set(key, built);
    }
    return built;
  };
  let shown = "";
  let stats: TrackStats = {
    tiles: 0,
    meshes: 0,
    shapes: 0,
    maxTriangles: 0,
    triangles: 0,
  };
  return {
    setTracks: (shapes) => {
      const signature = shapes
        .map((shape) => `${shape.tile.q},${shape.tile.r}:${shapeKey(shape)}`)
        .join(";");
      if (signature === shown) {
        return;
      }
      shown = signature;
      const built = shapes.map(getShape);
      if (shapes.length > 0) {
        const parts = shapes.flatMap(({ tile }, i) => {
          const { x, z } = hexToPixel(tile.q, tile.r);
          return built[i].parts.map((p) => ({
            ...p,
            x: p.x + x,
            z: p.z + z,
          }));
        });
        const geometry = buildGeometry(parts);
        const data = new VertexData();
        data.positions = geometry.positions;
        data.normals = geometry.normals;
        data.colors = geometry.colors;
        data.indices = geometry.indices;
        data.applyToMesh(mesh);
      }
      mesh.setEnabled(shapes.length > 0);
      stats = {
        tiles: shapes.length,
        meshes: shapes.length > 0 ? 1 : 0,
        shapes: layouts.size,
        maxTriangles: Math.max(0, ...built.map(({ triangles }) => triangles)),
        triangles: built.reduce((sum, { triangles }) => sum + triangles, 0),
      };
    },
    getStats: () => stats,
  };
}
