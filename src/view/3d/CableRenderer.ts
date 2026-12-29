import {
  Color3,
  Mesh,
  StandardMaterial,
  VertexData,
  type Scene,
} from "@babylonjs/core";
import { TILE_TOP } from "../../engine/hexGeometry";
import { getCableGeometry, getCables, type Cable, type Point } from "./cables";

type Tile = { q: number; r: number };

export type CableRenderer = {
  // shows the cables between the finished pylons; the merged mesh is rebuilt
  // only when the pylons differ from the last call
  setPylons: (pylons: Tile[]) => void;
  // shows exactly these cables (the preview of a new pylon); rebuilt only when
  // they differ from the last call
  setCables: (cables: Cable[]) => void;
  // the cables shown and the number of meshes (draw calls)
  getStats: () => { cables: number; meshes: number };
};

const CABLE_COLOR = new Color3(0.12, 0.12, 0.14);
// the cables of the preview glow in the blue of the blueprints
const PREVIEW_COLOR = new Color3(0.2, 0.55, 1);

// all cables of the map: one merged mesh, one draw call; the preview cables
// use a renderer of their own
export function createCableRenderer(
  scene: Scene,
  preview = false,
  // sea cables: the points of a cable, instead of hanging between pylons
  getPoints?: (cable: Cable) => Point[],
): CableRenderer {
  const name = `${getPoints ? "sea-" : ""}${preview ? "cable-preview" : "cables"}`;
  const mesh = new Mesh(name, scene);
  const material = new StandardMaterial(name, scene);
  material.diffuseColor = preview ? PREVIEW_COLOR : CABLE_COLOR;
  material.emissiveColor = preview ? PREVIEW_COLOR : Color3.Black();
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
  const show = (key: string, next: Cable[]) => {
    if (key === shown) {
      return;
    }
    shown = key;
    cables = next;
    if (cables.length > 0) {
      const { positions, normals, indices } = getCableGeometry(
        cables,
        getPoints,
      );
      const data = new VertexData();
      data.positions = positions;
      data.normals = normals;
      data.indices = indices;
      data.applyToMesh(mesh);
    }
    // without cables the mesh is hidden (it may still hold the old ones)
    mesh.setEnabled(cables.length > 0);
  };
  const keyOf = (tiles: Tile[]) =>
    tiles.map(({ q, r }) => `${q},${r}`).join(";");
  return {
    setPylons: (pylons) => show(keyOf(pylons), getCables(pylons)),
    setCables: (next) =>
      show(next.map(({ from, to }) => keyOf([from, to])).join("|"), next),
    getStats: () => ({
      cables: cables.length,
      meshes: mesh.isEnabled() ? 1 : 0,
    }),
  };
}
