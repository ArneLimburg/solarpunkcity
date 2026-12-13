import {
  Color3,
  Matrix,
  Mesh,
  MeshBuilder,
  Quaternion,
  StandardMaterial,
  Vector3,
  VertexData,
  type Scene,
} from "@babylonjs/core";
import type { HexCoordinates } from "../../engine/board";
import {
  CONIFER_HEIGHT,
  DECIDUOUS_RADIUS,
  TRUNK_HEIGHT,
  getCanopyColor,
  getCanopyGeometry,
  getCanopyHeightFactor,
  getCrownCenterHeight,
  getTileRotation,
  SAPLING_SCALE,
  TREES_PER_TILE,
  getTreePlacements,
  getTreeStates,
  type TreeKind,
  type TreeState,
} from "./forest";
import type { Rgb } from "./groundColors";
import {
  TILE_TOP,
  getChunkCenter,
  getChunkKey,
} from "../../engine/hexGeometry";
import { isFarLevel } from "./lod";
import { PREVIEW_CAMERA_NAME } from "./settlerPreview";
import {
  CONIFER_RGB,
  DECIDUOUS_RGB,
  getForestSeasonLook,
  getSeasonGroup,
  getTileSeasonMonth,
} from "./seasons";

const HIDDEN = Matrix.Compose(
  Vector3.Zero(),
  Quaternion.Identity(),
  Vector3.Zero(),
);
const TRUNK_COLOR = new Color3(0.4, 0.26, 0.13);

type Center = { x: number; z: number };

// one thin instance of a base mesh (index into its matrix buffer)
type Instance = { mesh: Mesh; index: number };

// the matrix buffers of a base mesh, 16 floats per instance
type Buffer = { mesh: Mesh; matrices: number[] };

// a tree placement of a tile: its instances and the matrices of trunk and crown
// as mature tree and as sapling
type Tree = {
  kind: TreeKind;
  trunk: Instance;
  crown: Instance;
  grown: Matrix[];
  sapling: Matrix[];
};

export type ForestRenderer = {
  // adds the trees of tiles the board gained, shown as mature forest
  addTiles: (coords: HexCoordinates[]) => void;
  // hides all trees of a tile
  clearTile: (coords: HexCoordinates) => void;
  // shows the trees and saplings of a tile for its mature and sapling stands;
  // rewrites the buffers only if the tile shows something else
  setStands: (coords: HexCoordinates, mature: number, saplings: number) => void;
  // number of visible mature trees of a tile
  getTreeCount: (coords: HexCoordinates) => number;
  // number of visible saplings of a tile
  getSaplingCount: (coords: HexCoordinates) => number;
  // chooses trees or canopies per sector for a camera position (done before every frame)
  updateLod: (x: number, y: number, z: number) => void;
  // per sector: the camera distance at the last update and what it shows
  getSectors: () => {
    key: string;
    distance: number | undefined;
    trees: boolean;
    canopies: boolean;
  }[];
  // shows the look of the month every tile has in a week (see seasons.ts); only the tiles
  // whose month changed are touched
  setWeek: (week: number) => void;
  // the season group and the applied month of a tile (undefined before the first week),
  // whether its deciduous crowns are visible and whether its floor shows snow
  getSeason: (coords: HexCoordinates) => {
    group: number;
    month: number | undefined;
    deciduousVisible: boolean;
    snow: boolean;
  };
};

// what the floor of a tile shows, applied by the tile renderer
export type FloorLook = { coords: HexCoordinates; color: Rgb; snow: boolean };

function makeMaterial(name: string, color: Color3, scene: Scene) {
  const material = new StandardMaterial(name, scene);
  material.diffuseColor = color;
  material.specularColor = Color3.Black();
  return material;
}

// Draws a forest of 5 trees and one canopy on each given tile. Per sector (spatial chunk of
// the ground) there are 4 base meshes with thin instances (trunk, cone crown, sphere crown,
// canopy); a sector shows either the trees or, far from the camera, the canopies. The crown
// and canopy colors are instance colors and bare crowns are hidden per instance; the floor
// look of a tile is handed to `paintFloor` (instance color, snow material).
export function createForest(
  scene: Scene,
  tiles: HexCoordinates[],
  hexSize: number,
  getCenter: (coords: HexCoordinates) => Center,
  paintFloor: (looks: FloorLook[]) => void,
): ForestRenderer {
  const trunkMaterial = makeMaterial("treeTrunkMaterial", TRUNK_COLOR, scene);
  const crownMaterial = makeMaterial(
    "treeCrownMaterial",
    Color3.White(),
    scene,
  );
  const canopyMaterial = makeMaterial(
    "treeCanopyMaterial",
    Color3.White(),
    scene,
  );
  // the faces of the canopy have their own normals, the winding does not matter
  canopyMaterial.backFaceCulling = false;
  const canopyGeometry = getCanopyGeometry(hexSize);

  // one sector per spatial chunk of the ground: its own base meshes (so that Babylon culls
  // the sector as a whole) for the detailed trees and the canopy of its tiles; the level of
  // detail is chosen per sector
  type Sector = {
    key: string;
    center: Center;
    far: boolean;
    distance: number | undefined;
    trunk: Buffer;
    crowns: Record<TreeKind, Buffer>;
    canopy: Buffer;
  };
  const sectors: Record<string, Sector> = {};

  const createCanopyMesh = (name: string) => {
    const mesh = new Mesh(name, scene);
    const data = new VertexData();
    data.positions = canopyGeometry.positions;
    data.normals = canopyGeometry.normals;
    data.indices = canopyGeometry.indices;
    data.applyToMesh(mesh);
    mesh.material = canopyMaterial;
    mesh.isPickable = false;
    return { mesh, matrices: [] };
  };

  const createSector = (sectorKey: string): Sector => {
    const base = (mesh: Mesh, material: StandardMaterial): Buffer => {
      mesh.material = material;
      mesh.isPickable = false;
      return { mesh, matrices: [] };
    };
    return {
      key: sectorKey,
      center: getChunkCenter(sectorKey),
      far: false,
      distance: undefined,
      trunk: base(
        MeshBuilder.CreateCylinder(
          `treeTrunk_${sectorKey}`,
          { height: TRUNK_HEIGHT, diameter: 0.1, tessellation: 6 },
          scene,
        ),
        trunkMaterial,
      ),
      crowns: {
        conifer: base(
          MeshBuilder.CreateCylinder(
            `treeConifer_${sectorKey}`,
            {
              height: CONIFER_HEIGHT,
              diameterTop: 0,
              diameterBottom: 0.4,
              tessellation: 6,
            },
            scene,
          ),
          crownMaterial,
        ),
        deciduous: base(
          MeshBuilder.CreateIcoSphere(
            `treeDeciduous_${sectorKey}`,
            { radius: DECIDUOUS_RADIUS, subdivisions: 1, flat: true },
            scene,
          ),
          crownMaterial,
        ),
      },
      canopy: createCanopyMesh(`treeCanopy_${sectorKey}`),
    };
  };

  // shows the trees of a near sector and the canopies of a far one
  const applyLevel = (sector: Sector) => {
    sector.trunk.mesh.setEnabled(!sector.far);
    sector.crowns.conifer.mesh.setEnabled(!sector.far);
    sector.crowns.deciduous.mesh.setEnabled(!sector.far);
    sector.canopy.mesh.setEnabled(sector.far);
  };

  // the canopy of a tile: its instance and where it stands
  type Canopy = { instance: Instance; center: Center; rotation: number };
  const canopies: Record<string, Canopy> = {};
  const sectorOf: Record<string, Sector> = {};

  // the placements of a tile with their trunk and crown instances
  const trees: Record<string, Tree[]> = {};
  // what each tile shows: mature trees and saplings, and the state of every placement
  const shown: Record<
    string,
    { mature: number; trees: number; saplings: number; states: TreeState[] }
  > = {};
  // the month each tile shows (undefined before the first week) and whether its
  // deciduous crowns are bare
  const months: Record<string, number | undefined> = {};
  const bare: Record<string, boolean> = {};
  // the instance colors (4 floats per instance) of the crown meshes
  const colors = new Map<Mesh, number[]>();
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

  const addInstance = (
    buffer: Buffer,
    matrix: Matrix,
    color?: Rgb,
  ): Instance => {
    const instance = { mesh: buffer.mesh, index: buffer.matrices.length / 16 };
    buffer.matrices.push(...matrix.asArray());
    if (color) {
      const list = colors.get(buffer.mesh) ?? [];
      list.push(...color, 1);
      colors.set(buffer.mesh, list);
    }
    return instance;
  };

  // the instance color buffers as uploaded (they hold the current seasonal colors)
  const colorBuffers = new Map<Mesh, Float32Array>();
  const allTiles: HexCoordinates[] = [];

  // the matrix of the canopy of a tile for its mature stands (scaled to 0: hidden)
  const canopyMatrix = (center: Center, rotation: number, mature: number) => {
    const height = getCanopyHeightFactor(mature);
    return Matrix.Compose(
      new Vector3(mature > 0 ? 1 : 0, height, mature > 0 ? 1 : 0),
      Quaternion.RotationAxis(Vector3.Up(), rotation),
      new Vector3(center.x, TILE_TOP, center.z),
    );
  };

  // adds the trees and canopies of the tiles (three mature stands) to their sectors; the
  // buffers of the touched sectors are uploaded again, the instances of the other tiles keep
  // their index and color
  const addTiles = (added: HexCoordinates[]) => {
    const touchedSectors = new Set<Sector>();
    const knownTiles = allTiles.length;
    for (const coords of added) {
      const tile = key(coords);
      const center = getCenter(coords);
      const sectorKey = getChunkKey(center.x, center.z);
      if (!(sectorKey in sectors)) {
        sectors[sectorKey] = createSector(sectorKey);
        applyLevel(sectors[sectorKey]);
      }
      const sector = sectors[sectorKey];
      sectorOf[tile] = sector;
      touchedSectors.add(sector);
      const { trunk, crowns } = sector;
      allTiles.push(coords);
      const rotation = getTileRotation(coords);
      canopies[tile] = {
        instance: addInstance(
          sector.canopy,
          canopyMatrix(center, rotation, 3),
          getCanopyColor(5),
        ),
        center,
        rotation,
      };
      trees[tile] = getTreePlacements(coords, hexSize).map((placement) => {
        const crownOffset = getCrownCenterHeight(placement.kind);
        const matrices = (scale: number) => [
          compose(center, TRUNK_HEIGHT / 2, placement, scale),
          compose(center, crownOffset, placement, scale),
        ];
        const [trunkMatrix, crownMatrix] = matrices(placement.scale);
        return {
          kind: placement.kind,
          trunk: addInstance(trunk, trunkMatrix),
          crown: addInstance(
            crowns[placement.kind],
            crownMatrix,
            placement.kind === "conifer" ? CONIFER_RGB : DECIDUOUS_RGB,
          ),
          grown: matrices(placement.scale),
          sapling: matrices(SAPLING_SCALE),
        };
      });
      shown[tile] = {
        mature: 3,
        trees: TREES_PER_TILE,
        saplings: 0,
        states: trees[tile].map((): TreeState => "tree"),
      };
      bare[tile] = false;
    }
    for (const sector of touchedSectors) {
      for (const { mesh, matrices } of [
        sector.trunk,
        sector.crowns.conifer,
        sector.crowns.deciduous,
        sector.canopy,
      ]) {
        mesh.thinInstanceSetBuffer(
          "matrix",
          new Float32Array(matrices),
          16,
          false,
        );
        mesh.thinInstanceRefreshBoundingInfo(true);
        const list = colors.get(mesh);
        if (list) {
          const data = new Float32Array(list);
          const old = colorBuffers.get(mesh);
          if (old) data.set(old);
          colorBuffers.set(mesh, data);
          mesh.thinInstanceSetBuffer("color", data, 4, false);
        }
      }
    }
    // the upload starts from the full forest: tiles that were cut meanwhile show it again
    const rewritten = new Set<Mesh>();
    for (const coords of allTiles.slice(0, knownTiles)) {
      const tile = key(coords);
      if (
        touchedSectors.has(sectorOf[tile]) &&
        (shown[tile].trees !== TREES_PER_TILE || bare[tile])
      ) {
        writeTile(tile, rewritten);
      }
    }
    rewritten.forEach((mesh) => mesh.thinInstanceBufferUpdated("matrix"));
  };

  // writes the matrices of all trees of a tile for its states; bare deciduous
  // crowns stay hidden, the trunks stay visible
  const writeTile = (tile: string, touched: Set<Mesh>) => {
    const { states } = shown[tile];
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
        tree.kind === "deciduous" && bare[tile] ? HIDDEN : crownMatrix,
        false,
      );
      touched.add(tree.trunk.mesh).add(tree.crown.mesh);
    });
    // the canopy follows the mature stands
    const canopy = canopies[tile];
    canopy.instance.mesh.thinInstanceSetMatrixAt(
      canopy.instance.index,
      canopyMatrix(canopy.center, canopy.rotation, shown[tile].mature),
      false,
    );
    touched.add(canopy.instance.mesh);
  };
  addTiles(tiles);

  const setStands = (coords: HexCoordinates, mature: number, young: number) => {
    const tile = key(coords);
    const states = getTreeStates(mature, young);
    const current = shown[tile];
    const count = (state: string) => states.filter((s) => s === state).length;
    const next = {
      mature,
      trees: count("tree"),
      saplings: count("sapling"),
      states,
    };
    if (
      current === undefined ||
      (current.trees === next.trees && current.saplings === next.saplings)
    ) {
      return;
    }
    shown[tile] = next;
    const touched = new Set<Mesh>();
    writeTile(tile, touched);
    touched.forEach((mesh) => mesh.thinInstanceBufferUpdated("matrix"));
  };

  const setWeek = (week: number) => {
    const floors: FloorLook[] = [];
    const touched = new Set<Mesh>();
    const recolored = new Set<Mesh>();
    for (const coords of allTiles) {
      const tile = key(coords);
      const month = getTileSeasonMonth(week, coords.q, coords.r);
      if (months[tile] === month) continue;
      months[tile] = month;
      const look = getForestSeasonLook(month);
      for (const tree of trees[tile]) {
        const rgb = tree.kind === "conifer" ? look.conifer : look.deciduous;
        // bare crowns keep their last color, they are hidden
        if (rgb) {
          colorBuffers.get(tree.crown.mesh)!.set(rgb, tree.crown.index * 4);
          recolored.add(tree.crown.mesh);
        }
      }
      const { instance } = canopies[tile];
      colorBuffers
        .get(instance.mesh)!
        .set(getCanopyColor(month), instance.index * 4);
      recolored.add(instance.mesh);
      const isBare = look.deciduous === null;
      if (isBare !== bare[tile]) {
        bare[tile] = isBare;
        writeTile(tile, touched);
      }
      floors.push({ coords, color: look.floor, snow: look.snow });
    }
    touched.forEach((mesh) => mesh.thinInstanceBufferUpdated("matrix"));
    recolored.forEach((mesh) => mesh.thinInstanceBufferUpdated("color"));
    if (floors.length > 0) paintFloor(floors);
  };

  const updateLod = (x: number, y: number, z: number) => {
    for (const sector of Object.values(sectors)) {
      sector.distance = Math.hypot(
        x - sector.center.x,
        y - TILE_TOP,
        z - sector.center.z,
      );
      const far = isFarLevel(sector.far, sector.distance);
      if (far !== sector.far) {
        sector.far = far;
        applyLevel(sector);
      }
    }
  };
  scene.onBeforeRenderObservable.add(() => {
    const camera = scene.activeCamera;
    // the preview of a settler looks from elsewhere
    if (camera && camera.name !== PREVIEW_CAMERA_NAME) {
      updateLod(camera.position.x, camera.position.y, camera.position.z);
    }
  });

  return {
    setWeek,
    updateLod,
    getSectors: () =>
      Object.values(sectors).map((sector) => ({
        key: sector.key,
        distance: sector.distance,
        trees: sector.trunk.mesh.isEnabled(),
        canopies: sector.canopy.mesh.isEnabled(),
      })),
    getSeason: (coords) => {
      const month = months[key(coords)];
      return {
        group: getSeasonGroup(coords.q, coords.r),
        month,
        deciduousVisible: !bare[key(coords)],
        snow: month !== undefined && getForestSeasonLook(month).snow,
      };
    },
    addTiles,
    clearTile: (coords) => setStands(coords, 0, 0),
    setStands,
    getTreeCount: (coords) => shown[key(coords)]?.trees ?? 0,
    getSaplingCount: (coords) => shown[key(coords)]?.saplings ?? 0,
  };
}
