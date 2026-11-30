import {
  Color3,
  Matrix,
  MeshBuilder,
  Quaternion,
  StandardMaterial,
  Vector3,
  type Mesh,
  type Scene,
} from "@babylonjs/core";
import type { HexCoordinates } from "./board";
import {
  CONIFER_HEIGHT,
  DECIDUOUS_RADIUS,
  TRUNK_HEIGHT,
  getCrownCenterHeight,
  SAPLING_SCALE,
  TREES_PER_TILE,
  getTreePlacements,
  getTreeStates,
  type TreeKind,
} from "./forest";
import { TILE_TOP } from "./hexGeometry";

const HIDDEN = Matrix.Compose(
  Vector3.Zero(),
  Quaternion.Identity(),
  Vector3.Zero(),
);
const TRUNK_COLOR = new Color3(0.4, 0.26, 0.13);
const CONIFER_COLOR = new Color3(0.1, 0.4, 0.2);
const DECIDUOUS_COLOR = new Color3(0.45, 0.75, 0.3);

type Center = { x: number; z: number };

// one thin instance of a base mesh (index into its matrix buffer)
type Instance = { mesh: Mesh; index: number };

// the matrix buffers of a base mesh, 16 floats per instance
type Buffer = { mesh: Mesh; matrices: number[] };

// a tree placement of a tile: its instances and the matrices of trunk and crown
// as mature tree and as sapling
type Tree = {
  trunk: Instance;
  crown: Instance;
  grown: Matrix[];
  sapling: Matrix[];
};

export type ForestRenderer = {
  // hides all trees of a tile
  clearTile: (coords: HexCoordinates) => void;
  // shows the trees and saplings of a tile for its mature and sapling stands;
  // rewrites the buffers only if the tile shows something else
  setStands: (coords: HexCoordinates, mature: number, saplings: number) => void;
  // number of visible mature trees of a tile
  getTreeCount: (coords: HexCoordinates) => number;
  // number of visible saplings of a tile
  getSaplingCount: (coords: HexCoordinates) => number;
};

function makeMaterial(name: string, color: Color3, scene: Scene) {
  const material = new StandardMaterial(name, scene);
  material.diffuseColor = color;
  material.specularColor = Color3.Black();
  return material;
}

function createBaseMesh(mesh: Mesh, color: Color3, scene: Scene): Buffer {
  mesh.material = makeMaterial(`${mesh.name}Material`, color, scene);
  mesh.isPickable = false;
  return { mesh, matrices: [] };
}

// Draws a forest of 5 trees on each given tile with exactly 3 base meshes
// (trunk, cone crown, sphere crown) that use thin instances.
export function createForest(
  scene: Scene,
  tiles: HexCoordinates[],
  hexSize: number,
  getCenter: (coords: HexCoordinates) => Center,
): ForestRenderer {
  const trunk = createBaseMesh(
    MeshBuilder.CreateCylinder(
      "treeTrunk",
      { height: TRUNK_HEIGHT, diameter: 0.1, tessellation: 6 },
      scene,
    ),
    TRUNK_COLOR,
    scene,
  );
  const crowns: Record<TreeKind, Buffer> = {
    conifer: createBaseMesh(
      MeshBuilder.CreateCylinder(
        "treeConifer",
        {
          height: CONIFER_HEIGHT,
          diameterTop: 0,
          diameterBottom: 0.4,
          tessellation: 6,
        },
        scene,
      ),
      CONIFER_COLOR,
      scene,
    ),
    deciduous: createBaseMesh(
      MeshBuilder.CreateIcoSphere(
        "treeDeciduous",
        { radius: DECIDUOUS_RADIUS, subdivisions: 1, flat: true },
        scene,
      ),
      DECIDUOUS_COLOR,
      scene,
    ),
  };

  // the placements of a tile with their trunk and crown instances
  const trees: Record<string, Tree[]> = {};
  // what each tile shows: mature trees and saplings
  const shown: Record<string, { trees: number; saplings: number }> = {};
  const key = (coords: HexCoordinates) => `${coords.q},${coords.r}`;

  const compose = (
    center: Center,
    offset: number, // height of the mesh center above the tile top
    placement: { x: number; z: number; rotation: number },
    scale: number,
  ) =>
    Matrix.Compose(
      new Vector3(scale, scale, scale),
      Quaternion.RotationAxis(Vector3.Up(), placement.rotation),
      new Vector3(
        center.x + placement.x,
        TILE_TOP + offset * scale,
        center.z + placement.z,
      ),
    );

  const addInstance = (buffer: Buffer, matrix: Matrix): Instance => {
    const instance = { mesh: buffer.mesh, index: buffer.matrices.length / 16 };
    buffer.matrices.push(...matrix.asArray());
    return instance;
  };

  for (const coords of tiles) {
    const tile = key(coords);
    const center = getCenter(coords);
    trees[tile] = getTreePlacements(coords, hexSize).map((placement) => {
      const crownOffset = getCrownCenterHeight(placement.kind);
      const matrices = (scale: number) => [
        compose(center, TRUNK_HEIGHT / 2, placement, scale),
        compose(center, crownOffset, placement, scale),
      ];
      const [trunkMatrix, crownMatrix] = matrices(placement.scale);
      return {
        trunk: addInstance(trunk, trunkMatrix),
        crown: addInstance(crowns[placement.kind], crownMatrix),
        grown: matrices(placement.scale),
        sapling: matrices(SAPLING_SCALE),
      };
    });
    shown[tile] = { trees: TREES_PER_TILE, saplings: 0 };
  }

  const buffers = [trunk, crowns.conifer, crowns.deciduous];
  for (const { mesh, matrices } of buffers) {
    mesh.thinInstanceSetBuffer("matrix", new Float32Array(matrices), 16, false);
    mesh.thinInstanceRefreshBoundingInfo(true);
  }

  const setStands = (coords: HexCoordinates, mature: number, young: number) => {
    const tile = key(coords);
    const states = getTreeStates(mature, young);
    const current = shown[tile];
    const count = (state: string) => states.filter((s) => s === state).length;
    const next = { trees: count("tree"), saplings: count("sapling") };
    if (
      current === undefined ||
      (current.trees === next.trees && current.saplings === next.saplings)
    ) {
      return;
    }
    shown[tile] = next;
    const touched = new Set<Mesh>();
    trees[tile].forEach((tree, i) => {
      // a matrix scaled to 0 is invisible
      const [trunkMatrix, crownMatrix] =
        states[i] === "tree"
          ? tree.grown
          : states[i] === "sapling"
            ? tree.sapling
            : [HIDDEN, HIDDEN];
      tree.trunk.mesh.thinInstanceSetMatrixAt(
        tree.trunk.index,
        trunkMatrix,
        false,
      );
      tree.crown.mesh.thinInstanceSetMatrixAt(
        tree.crown.index,
        crownMatrix,
        false,
      );
      touched.add(tree.trunk.mesh).add(tree.crown.mesh);
    });
    touched.forEach((mesh) => mesh.thinInstanceBufferUpdated("matrix"));
  };

  return {
    clearTile: (coords) => setStands(coords, 0, 0),
    setStands,
    getTreeCount: (coords) => shown[key(coords)]?.trees ?? 0,
    getSaplingCount: (coords) => shown[key(coords)]?.saplings ?? 0,
  };
}
