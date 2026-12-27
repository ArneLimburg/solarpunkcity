import {
  Color3,
  Mesh,
  StandardMaterial,
  VertexData,
  type Scene,
} from "@babylonjs/core";
import { TILE_TOP } from "../../engine/hexGeometry";
import { getCableGeometry, getCables, type Cable } from "./cables";

export type CableRenderer = {
  // shows the cables between the finished pylons; the merged mesh is rebuilt
  // only when the pylons differ from the last call
  setPylons: (pylons: { q: number; r: number }[]) => void;
  // the cables shown and the number of meshes (draw calls)
  getStats: () => { cables: number; meshes: number };
};

// all cables of the map: one merged mesh, one draw call
export function createCableRenderer(scene: Scene): CableRenderer {
  const mesh = new Mesh("cables", scene);
  const material = new StandardMaterial("cables", scene);
  material.diffuseColor = new Color3(0.12, 0.12, 0.14);
  material.specularColor = Color3.Black();
  material.backFaceCulling = false;
  mesh.material = material;
  mesh.isPickable = false;
  mesh.position.y = TILE_TOP;
  // the cables span a stretch of the board and have no useful bounds
  mesh.alwaysSelectAsActiveMesh = true;
  mesh.setEnabled(false);
  let shown = "";
  let cables: Cable[] = [];
  return {
    setPylons: (pylons) => {
      const key = pylons.map(({ q, r }) => `${q},${r}`).join(";");
      if (key === shown) {
        return;
      }
      shown = key;
      cables = getCables(pylons);
      if (cables.length > 0) {
        const { positions, normals, indices } = getCableGeometry(cables);
        const data = new VertexData();
        data.positions = positions;
        data.normals = normals;
        data.indices = indices;
        data.applyToMesh(mesh);
      }
      // without cables the mesh is hidden (it may still hold the old ones)
      mesh.setEnabled(cables.length > 0);
    },
    getStats: () => ({
      cables: cables.length,
      meshes: mesh.isEnabled() ? 1 : 0,
    }),
  };
}
