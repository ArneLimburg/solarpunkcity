import {
  Color3,
  Mesh,
  StandardMaterial,
  VertexData,
  type Scene,
} from "@babylonjs/core";
import { GRID_RADIUS, getRiverCourse } from "../../engine/board";
import { getExtentX } from "./meshExtent";
import { createMountainData } from "./mountains";

export type MountainRenderer = {
  getStats: () => {
    meshes: number; // meshes named "mountains" in the scene
    triangles: number;
    pickable: boolean;
    inView: boolean; // inside the frustum of the active camera
    minX: number; // west and east end of the mesh
    maxX: number;
  };
  // rebuilds the mesh for a longer mountain edge
  setEdgeExtension: (edgeExtension: number) => void;
};

// Builds the mountains beyond the mountain edge once: one mesh, one material, not pickable.
// `edgeExtension`: tiles added at each end of the mountain edge (see mountains.ts).
export function createMountainRenderer(
  scene: Scene,
  edgeExtension = 0,
): MountainRenderer {
  const material = new StandardMaterial("mountainsMaterial", scene);
  material.specularColor = Color3.Black();
  material.backFaceCulling = false;
  const build = () => {
    const { positions, normals, colors, indices } = createMountainData(
      GRID_RADIUS,
      getRiverCourse(GRID_RADIUS),
      edgeExtension,
    );
    const mesh = new Mesh("mountains", scene);
    const data = new VertexData();
    data.positions = positions;
    data.normals = normals;
    data.colors = colors;
    data.indices = indices;
    data.applyToMesh(mesh);
    mesh.material = material;
    mesh.isPickable = false;
    return { mesh, triangles: indices.length / 3 };
  };
  let current = build();
  return {
    getStats: () => ({
      meshes: scene.meshes.filter((other) => other.name === "mountains").length,
      triangles: current.triangles,
      pickable: current.mesh.isPickable,
      inView: scene.activeCamera!.isInFrustum(current.mesh),
      ...getExtentX(current.mesh),
    }),
    setEdgeExtension: (extension) => {
      edgeExtension = extension;
      current.mesh.dispose();
      current = build();
    },
  };
}
