import {
  Color3,
  Mesh,
  StandardMaterial,
  VertexData,
  type Scene,
} from "@babylonjs/core";
import { TILE_TOP } from "../../engine/hexGeometry";
import {
  GROUND_CABLE_RADIUS,
  getCableGeometry,
  getCables,
  getGroundCablePoints,
  getGroundCables,
  type Cable,
  type Point,
} from "./cables";
import { SEA_CABLE_RADIUS, getSeaCableColor } from "./seaCables";

type Tile = { q: number; r: number };

export type CableRenderer = {
  // shows the cables between the finished pylons; the merged mesh is rebuilt
  // only when the pylons differ from the last call
  // (and the ground cables of the pylons, which depend on the neighbors)
  setPylons: (pylons: Tile[]) => void;
  // shows exactly these cables (the preview of a new pylon) and ground cables;
  // rebuilt only when they differ from the last call
  setCables: (cables: Cable[], ground?: Cable[]) => void;
  // the overhead cables and ground cables shown and the number of meshes
  // (draw calls)
  getStats: () => { cables: number; groundCables: number; meshes: number };
  // builds the geometry of the cables shown again (the points depend on
  // something else than the cables, e.g. the coast)
  refresh: () => void;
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
  // the sea cables show their colors per vertex (water and land)
  const colored = getPoints && !preview;
  material.diffuseColor = preview
    ? PREVIEW_COLOR
    : colored
      ? Color3.White()
      : CABLE_COLOR;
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
  let groundCables: Cable[] = [];
  const show = (key: string, next: Cable[], ground: Cable[]) => {
    if (key === shown) {
      return;
    }
    shown = key;
    cables = next;
    groundCables = ground;
    if (cables.length + groundCables.length > 0) {
      const { positions, normals, indices, colors } = getCableGeometry(
        cables,
        getPoints,
        getPoints ? SEA_CABLE_RADIUS : undefined,
        colored ? getSeaCableColor : undefined,
      );
      // the ground cables join the same mesh
      const offset = positions.length / 3;
      const low = getCableGeometry(
        groundCables,
        getGroundCablePoints,
        GROUND_CABLE_RADIUS,
      );
      positions.push(...low.positions);
      normals.push(...low.normals);
      indices.push(...low.indices.map((index) => index + offset));
      const data = new VertexData();
      data.positions = positions;
      data.normals = normals;
      data.indices = indices;
      if (colors) {
        data.colors = colors;
      }
      data.applyToMesh(mesh);
    }
    // without cables the mesh is hidden (it may still hold the old ones)
    mesh.setEnabled(cables.length + groundCables.length > 0);
  };
  const keyOf = (tiles: Tile[]) =>
    tiles.map(({ q, r }) => `${q},${r}`).join(";");
  const keyOfCables = (list: Cable[]) =>
    list.map(({ from, to }) => keyOf([from, to])).join("|");
  return {
    setPylons: (pylons) => {
      const ground = getGroundCables(pylons);
      show(
        `${keyOf(pylons)}/${keyOfCables(ground)}`,
        getCables(pylons),
        ground,
      );
    },
    setCables: (next, ground = []) =>
      show(`${keyOfCables(next)}/${keyOfCables(ground)}`, next, ground),
    refresh: () => {
      const key = shown;
      shown = "";
      show(key, cables, groundCables);
    },
    getStats: () => ({
      cables: cables.length,
      groundCables: groundCables.length,
      meshes: mesh.isEnabled() ? 1 : 0,
    }),
  };
}
