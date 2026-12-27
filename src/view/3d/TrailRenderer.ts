import {
  Color3,
  Mesh,
  StandardMaterial,
  VertexData,
  type Scene,
} from "@babylonjs/core";
import { TILE_TOP } from "../../engine/hexGeometry";
import type { Trail } from "../walking/trails";
import {
  BIKE_PATH_LINE_RGB,
  BIKE_PATH_RGB,
  NARROW_TRAIL_RGB,
  WIDE_TRAIL_RGB,
  type Rgb,
} from "./groundColors";
import {
  LEVELS,
  TRAIL_LIFT,
  TRAIL_WIDTH,
  TRAIL_Z_OFFSET_UNITS,
  getTrailGeometry,
  getTrailMesh,
  type Level,
  type LevelGeometry,
} from "./trailGeometry";

export type TrailRenderer = {
  // the height and depth bias of the mesh of each level
  getLayers: () => Record<
    Level,
    { y: number; zOffset: number; zOffsetUnits: number }
  >;
  // shows the trails (rebuilds the merged meshes)
  setTrails: (trails: Trail[]) => void;
  // the trail edges per level and the number of meshes (draw calls)
  getStats: () => Record<Level, number> & { meshes: number };
};

const COLORS: Record<Level, Rgb> = {
  narrow: NARROW_TRAIL_RGB,
  wide: WIDE_TRAIL_RGB,
  bikePath: BIKE_PATH_RGB,
};

function createLevelMesh(scene: Scene, level: Level): Mesh {
  const mesh = new Mesh(`trail_${level}`, scene);
  const bikePath = level === "bikePath";
  const color = COLORS[level];
  const material = new StandardMaterial(`trail_${level}`, scene);
  material.diffuseColor = bikePath ? Color3.White() : new Color3(...color);
  material.specularColor = Color3.Black();
  material.backFaceCulling = false;
  // keeps the flat pieces from flickering against the ground
  material.zOffset = 0;
  material.zOffsetUnits = TRAIL_Z_OFFSET_UNITS[level];
  mesh.material = material;
  mesh.isPickable = false;
  // the geometry sits on a stretch of the board and has no useful bounds
  mesh.alwaysSelectAsActiveMesh = true;
  mesh.position.y = TILE_TOP + TRAIL_LIFT[level];
  return mesh;
}

// replaces the geometry of a level mesh with one merged geometry (the old buffers are disposed)
function applyLevel(mesh: Mesh, level: Level, geometry: LevelGeometry) {
  const bikePath = level === "bikePath";
  const { positions, indices, normals, lineVertices } = getTrailMesh(
    geometry,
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
      i < vertices - lineVertices
        ? [...COLORS[level], 1]
        : [...BIKE_PATH_LINE_RGB, 1],
    ).flat();
  }
  data.applyToMesh(mesh);
}

// the wear trails: one merged mesh per level (three draw calls)
export function createTrailRenderer(scene: Scene): TrailRenderer {
  const meshes: Record<Level, Mesh> = {
    narrow: createLevelMesh(scene, "narrow"),
    wide: createLevelMesh(scene, "wide"),
    bikePath: createLevelMesh(scene, "bikePath"),
  };
  const counts: Record<Level, number> = { narrow: 0, wide: 0, bikePath: 0 };
  const show = (trails: Trail[]) => {
    const geometry = getTrailGeometry(trails);
    for (const level of LEVELS) {
      applyLevel(meshes[level], level, geometry[level]);
      counts[level] = trails.filter((trail) => trail.level === level).length;
    }
  };
  show([]);
  return {
    setTrails: show,
    getLayers: () => {
      const layer = (level: Level) => ({
        y: meshes[level].position.y,
        zOffset: (meshes[level].material as StandardMaterial).zOffset,
        zOffsetUnits: (meshes[level].material as StandardMaterial).zOffsetUnits,
      });
      return {
        narrow: layer("narrow"),
        wide: layer("wide"),
        bikePath: layer("bikePath"),
      };
    },
    getStats: () => ({
      ...counts,
      meshes: Object.values(meshes).filter((mesh) => mesh.isEnabled()).length,
    }),
  };
}
