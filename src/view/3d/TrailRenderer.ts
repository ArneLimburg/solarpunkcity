import {
  Color3,
  Matrix,
  Mesh,
  StandardMaterial,
  VertexData,
  type Scene,
} from "@babylonjs/core";
import { TILE_TOP } from "../../engine/hexGeometry";
import type { Trail, TrailLevel } from "../walking/trails";
import {
  BIKE_PATH_LINE_RGB,
  BIKE_PATH_RGB,
  NARROW_TRAIL_RGB,
  WIDE_TRAIL_RGB,
  type Rgb,
} from "./groundColors";
import { TRAIL_WIDTH, getTrailMesh, getTrailPiece } from "./trailGeometry";

// the trails lie just above the ground
const TRAIL_HEIGHT = TILE_TOP + 0.004;

type Level = Exclude<TrailLevel, "none">;

export type TrailRenderer = {
  // shows the trails (rebuilds the instances)
  setTrails: (trails: Trail[]) => void;
  // the instances per level and the number of meshes (draw calls)
  getStats: () => Record<Level, number> & { meshes: number };
};

function createLevelMesh(
  scene: Scene,
  level: Level,
  color: Rgb,
): { mesh: Mesh; material: StandardMaterial } {
  const mesh = new Mesh(`trail_${level}`, scene);
  const bikePath = level === "bikePath";
  const { positions, indices, normals, lineVertices } = getTrailMesh(
    TRAIL_WIDTH[level],
    bikePath,
  );
  const data = new VertexData();
  data.positions = positions;
  data.indices = indices;
  data.normals = normals;
  if (bikePath) {
    // vertex colors: the surface, and the center line on the last vertices
    const vertices = positions.length / 3;
    data.colors = Array.from({ length: vertices }, (_, i) =>
      i < vertices - lineVertices ? [...color, 1] : [...BIKE_PATH_LINE_RGB, 1],
    ).flat();
  }
  data.applyToMesh(mesh);
  const material = new StandardMaterial(`trail_${level}`, scene);
  material.diffuseColor = bikePath ? Color3.White() : new Color3(...color);
  material.specularColor = Color3.Black();
  material.backFaceCulling = false;
  // keeps the flat pieces from flickering against the ground
  material.zOffset = -2;
  mesh.material = material;
  mesh.isPickable = false;
  // the instances sit on a stretch of the board; the base mesh is never drawn alone
  mesh.alwaysSelectAsActiveMesh = true;
  mesh.thinInstanceCount = 0;
  return { mesh, material };
}

// the wear trails: one thin-instanced mesh per level (three draw calls)
export function createTrailRenderer(scene: Scene): TrailRenderer {
  const meshes: Record<Level, Mesh> = {
    narrow: createLevelMesh(scene, "narrow", NARROW_TRAIL_RGB).mesh,
    wide: createLevelMesh(scene, "wide", WIDE_TRAIL_RGB).mesh,
    bikePath: createLevelMesh(scene, "bikePath", BIKE_PATH_RGB).mesh,
  };
  const counts: Record<Level, number> = { narrow: 0, wide: 0, bikePath: 0 };
  return {
    setTrails: (trails) => {
      for (const level of ["narrow", "wide", "bikePath"] as const) {
        const edges = trails.filter((trail) => trail.level === level);
        const buffer = new Float32Array(edges.length * 16);
        edges.forEach(({ edge }, i) => {
          const piece = getTrailPiece(edge);
          Matrix.RotationY(piece.angle)
            .multiply(Matrix.Translation(piece.x, TRAIL_HEIGHT, piece.z))
            .copyToArray(buffer, i * 16);
        });
        meshes[level].thinInstanceSetBuffer("matrix", buffer, 16, true);
        meshes[level].thinInstanceCount = edges.length;
        counts[level] = edges.length;
      }
    },
    getStats: () => ({
      ...counts,
      meshes: Object.values(meshes).filter((mesh) => mesh.isEnabled()).length,
    }),
  };
}
