import {
  BoundingInfo,
  Color3,
  Matrix,
  MeshBuilder,
  Quaternion,
  RawTexture,
  StandardMaterial,
  Texture,
  Vector3,
  type Mesh,
  type Scene,
} from "@babylonjs/core";
import {
  GRID_RADIUS,
  getBoardBounds,
  getBuilding,
  isOnBoard,
  type HexCoordinates,
} from "../../engine/board";
import { MOUNTAIN_ROWS } from "../../engine/areas";
import { SEA_OUTER_DISTANCE } from "../../engine/sea";
import { getTileRotation } from "./forest";
import {
  FOREST_FLOOR_SIZE,
  SNOW_SHADES,
  createForestFloorPixels,
} from "./forestFloor";
import {
  FOREST_FLOOR_RGB,
  ROCK_RGB,
  WATER_RGB,
  type Rgb,
} from "./groundColors";
import { createRoundedHexOutline } from "./hexCorners";
import {
  HEX_SIZE,
  TILE_TOP,
  WATER_DEPTH,
  getChunkKey,
  hexToPixel,
  tileKey,
} from "../../engine/hexGeometry";

export const FOREST_FLOOR_COLOR = new Color3(...FOREST_FLOOR_RGB);
const MEADOW_COLOR = new Color3(0.55, 0.78, 0.4);
const FARMLAND_COLOR = new Color3(0.55, 0.45, 0.3);
const SOIL_COLOR = new Color3(0.4, 0.26, 0.15);
const GRAVEL_COLOR = new Color3(0.78, 0.7, 0.55);
const EARTH_COLOR = new Color3(0.5, 0.4, 0.28);
// the grey of the mountain rows (the mean of ROCK_COLORS in mountains.ts)
const ROCK_COLOR = new Color3(...ROCK_RGB);
export const WATER_COLOR = new Color3(...WATER_RGB);
const TILE_DEPTH = 0.2; // height of a tile below its top

export type GroundMaterials = {
  forestFloor: StandardMaterial;
  // the forest floor under snow (snow texture)
  forestFloorSnow: StandardMaterial;
  meadow: StandardMaterial;
  farmland: StandardMaterial;
  soil: StandardMaterial;
  gravel: StandardMaterial;
  earth: StandardMaterial; // compacted earth below production buildings
  rock: StandardMaterial; // grey rock below finished buildings in the mountains
  water: StandardMaterial;
};

export function makeMaterial(name: string, color: Color3, scene: Scene) {
  const m = new StandardMaterial(name, scene);
  m.diffuseColor = color;
  m.specularColor = Color3.Black();
  return m;
}

export function createGroundMaterials(scene: Scene): GroundMaterials {
  // the instance color of a forest tile multiplies the material color
  const floorMaterial = (
    name: string,
    color: Color3,
    shades?: typeof SNOW_SHADES,
  ) => {
    const material = makeMaterial(name, color, scene);
    material.diffuseTexture = RawTexture.CreateRGBATexture(
      createForestFloorPixels(shades),
      FOREST_FLOOR_SIZE,
      FOREST_FLOOR_SIZE,
      scene,
      true,
      false,
      Texture.BILINEAR_SAMPLINGMODE,
    );
    return material;
  };
  const water = makeMaterial("water", WATER_COLOR, scene);
  water.specularColor = new Color3(0.25, 0.25, 0.25); // slight highlight
  return {
    forestFloor: floorMaterial("forestFloor", FOREST_FLOOR_COLOR),
    forestFloorSnow: floorMaterial(
      "forestFloorSnow",
      Color3.White(),
      SNOW_SHADES,
    ),
    meadow: makeMaterial("meadow", MEADOW_COLOR, scene),
    farmland: makeMaterial("farmland", FARMLAND_COLOR, scene),
    soil: makeMaterial("soil", SOIL_COLOR, scene),
    gravel: makeMaterial("gravel", GRAVEL_COLOR, scene),
    earth: makeMaterial("earth", EARTH_COLOR, scene),
    rock: makeMaterial("rock", ROCK_COLOR, scene),
    water,
  };
}

export type TileRenderer = {
  // every tile of the board (axial coordinates)
  tiles: HexCoordinates[];
  // moves tiles to the instance buffer of another ground material; each touched buffer is
  // uploaded only once
  setGrounds: (coords: HexCoordinates[], material: StandardMaterial) => void;
  // sets the floor color and snow of forest tiles: tiles that show the forest floor move between
  // the plain and the snow material and get their instance color, the others keep the color
  // for later
  setFloorLooks: (
    looks: { coords: HexCoordinates; color: Rgb; snow: boolean }[],
  ) => void;
  // name of the current ground material of a tile
  getGround: (coords: HexCoordinates) => string | undefined;
  // thin instances over all layers and how many of their matrices consist of finite numbers only
  getInstanceStats: () => { instances: number; finiteMatrices: number };
  // draws the tiles the board gained since the last call (as forest), widens the pick plane and
  // returns them; existing tiles and chunks without new tiles are left alone
  addNewTiles: () => HexCoordinates[];
};

// the tiles of the board whose key is not in `known`
function getBoardTiles(known: Record<string, unknown>) {
  const { qMin, qMax } = getBoardBounds();
  const tiles: HexCoordinates[] = [];
  for (let q = qMin; q <= qMax; q++) {
    for (let r = -GRID_RADIUS; r <= GRID_RADIUS; r++) {
      if (isOnBoard({ q, r }) && !(tileKey({ q, r }) in known)) {
        tiles.push({ q, r });
      }
    }
  }
  return tiles;
}

// Draws the board with one base mesh per ground material; every tile is a thin instance of the
// base mesh of its material. One invisible plane at the height of the tile top is the only
// pickable mesh of the board.
export function createTileRenderer(
  scene: Scene,
  materials: GroundMaterials,
): TileRenderer {
  const tiles: HexCoordinates[] = [];
  // the matrix of every tile (16 floats)
  const matrices: Record<string, Float32Array> = {};

  const shape = createRoundedHexOutline(HEX_SIZE).map(
    (point) => new Vector3(point.x, 0, point.z),
  );
  // the geometry is created once; the bottom cap is never visible, so its triangles are dropped
  const template = MeshBuilder.ExtrudePolygon(
    "tileTemplate",
    { shape, depth: TILE_DEPTH },
    scene,
  );
  const capTriangles = (shape.length - 2) * 3;
  const indices = Array.from(template.getIndices()!);
  template.setIndices([
    ...indices.slice(0, capTriangles),
    ...indices.slice(2 * capTriangles),
  ]);
  template.isPickable = false;
  template.isVisible = false;

  // spatial chunks: Babylon culls a thin instance mesh as a whole, so one mesh per chunk and
  // ground material lets it skip the chunks outside the view
  const chunkOf: Record<string, string> = {};
  const chunkTiles: Record<string, HexCoordinates[]> = {};

  // per chunk and ground material: its mesh, its matrix buffer and the tiles in buffer order;
  // the forest floor layers also hold an instance color (4 floats) per slot
  type Layer = {
    mesh: Mesh;
    data: Float32Array;
    keys: string[];
    colors?: Float32Array;
  };
  const layers: Record<string, Layer> = {}; // by layerKey
  const layerKey = (material: string, chunk: string) => `${material}|${chunk}`;
  const grounds: Record<string, string> = {}; // material name per tile
  const slots: Record<string, number> = {}; // buffer slot per tile
  // the floor color of a forest tile, kept while it holds a building
  const floorColors: Record<string, Rgb> = {};
  const isForestFloorName = (name: string) =>
    name === materials.forestFloor.name ||
    name === materials.forestFloorSnow.name;

  // draws new tiles (all forest): chunks that gain tiles get larger buffers, other chunks and
  // layers stay as they are
  const addTiles = (added: HexCoordinates[]) => {
    const newKeys: Record<string, string[]> = {}; // by chunk
    for (const tile of added) {
      const key = tileKey(tile);
      const { x, z } = hexToPixel(tile.q, tile.r);
      const matrix = new Float32Array(16);
      Matrix.Compose(
        Vector3.One(),
        Quaternion.RotationAxis(Vector3.Up(), getTileRotation(tile)),
        new Vector3(x, TILE_TOP, z),
      ).copyToArray(matrix, 0);
      matrices[key] = matrix;
      const chunk = getChunkKey(x, z);
      chunkOf[key] = chunk;
      (chunkTiles[chunk] ??= []).push(tile);
      (newKeys[chunk] ??= []).push(key);
      tiles.push(tile);
    }
    for (const [chunk, keysToAdd] of Object.entries(newKeys)) {
      const chunkMembers = chunkTiles[chunk];
      const min = new Vector3(Infinity, TILE_TOP - TILE_DEPTH, Infinity);
      const max = new Vector3(-Infinity, TILE_TOP, -Infinity);
      for (const tile of chunkMembers) {
        const { x, z } = hexToPixel(tile.q, tile.r);
        min.x = Math.min(min.x, x - HEX_SIZE);
        min.z = Math.min(min.z, z - HEX_SIZE);
        max.x = Math.max(max.x, x + HEX_SIZE);
        max.z = Math.max(max.z, z + HEX_SIZE);
      }
      for (const material of Object.values(materials)) {
        let layer = layers[layerKey(material.name, chunk)];
        if (layer === undefined) {
          const mesh = template.clone(`tile_${material.name}_${chunk}`);
          // Babylon keeps the thin instance buffers in the geometry, so clones sharing one
          // geometry would overwrite each other's matrices; each layer gets its own copy of the
          // small template
          mesh.makeGeometryUnique();
          mesh.material = material;
          mesh.position.y = material === materials.water ? -WATER_DEPTH : 0;
          mesh.isPickable = false;
          mesh.doNotSyncBoundingInfo = true;
          layer = { mesh, data: new Float32Array(0), keys: [] };
          layers[layerKey(material.name, chunk)] = layer;
        }
        // room for every tile of the chunk, whatever the layer currently holds
        const data = new Float32Array(chunkMembers.length * 16);
        data.set(layer.data);
        layer.data = data;
        if (isForestFloorName(material.name)) {
          const colors = new Float32Array(chunkMembers.length * 4).fill(1);
          if (layer.colors) colors.set(layer.colors);
          layer.colors = colors;
        }
        if (material === materials.forestFloor) {
          for (const key of keysToAdd) {
            data.set(matrices[key], layer.keys.length * 16);
            slots[key] = layer.keys.length;
            grounds[key] = material.name;
            floorColors[key] = FOREST_FLOOR_RGB;
            layer.keys.push(key);
          }
        }
        layer.mesh.thinInstanceSetBuffer("matrix", data, 16, false);
        if (layer.colors) {
          layer.mesh.thinInstanceSetBuffer("color", layer.colors, 4, false);
        }
        // the bounds cover all tiles of the chunk
        layer.mesh.setBoundingInfo(new BoundingInfo(min, max));
        layer.mesh.thinInstanceCount = layer.keys.length;
        // an empty layer would be drawn once as a plain mesh at the origin
        layer.mesh.isVisible = layer.keys.length > 0;
      }
    }
  };
  addTiles(getBoardTiles(matrices));

  // covers the current board
  const createPickPlane = () => {
    const size =
      2 *
      (Math.max(...tiles.map((tile) => hexToPixel(tile.q, tile.r).x)) +
        HEX_SIZE * Math.sqrt(3));
    // from behind the last mountain row to the outer end of the sea
    const backZ = -(GRID_RADIUS + MOUNTAIN_ROWS + 1) * 1.5 * HEX_SIZE;
    const plane = MeshBuilder.CreateGround(
      "tilePickPlane",
      {
        width: Math.max(size, SEA_OUTER_DISTANCE),
        height: SEA_OUTER_DISTANCE - backZ,
      },
      scene,
    );
    plane.position.y = TILE_TOP;
    plane.position.z = (SEA_OUTER_DISTANCE + backZ) / 2;
    plane.visibility = 0; // invisible, but still hit by picking
    plane.isPickable = true;
    return plane;
  };
  let pickPlane = createPickPlane();

  // layers whose buffer changed and has not been uploaded yet
  const dirty = new Set<Layer>();
  const flush = () => {
    for (const { mesh, keys, colors } of dirty) {
      mesh.thinInstanceCount = keys.length;
      mesh.isVisible = keys.length > 0;
      mesh.thinInstanceBufferUpdated("matrix");
      if (colors) mesh.thinInstanceBufferUpdated("color");
    }
    dirty.clear();
  };

  // writes the floor color of a tile into the color buffer of its layer; the green floor
  // material is tinted already, so its instance color is relative to that tint
  const writeColor = (layer: Layer, key: string) => {
    const base =
      layer.mesh.material === materials.forestFloor
        ? FOREST_FLOOR_RGB
        : ([1, 1, 1] as Rgb);
    const [r, g, b] = floorColors[key];
    layer.colors!.set(
      [r / base[0], g / base[1], b / base[2], 1],
      slots[key] * 4,
    );
    dirty.add(layer);
  };

  const move = (coords: HexCoordinates, material: StandardMaterial) => {
    const key = tileKey(coords);
    const from = layers[layerKey(grounds[key], chunkOf[key])];
    const to = layers[layerKey(material.name, chunkOf[key])];
    if (from === to) return;
    // the last tile of the old buffer fills the gap (a no-op if it is the tile itself)
    const slot = slots[key];
    const lastKey = from.keys[from.keys.length - 1];
    from.data.copyWithin(
      slot * 16,
      slots[lastKey] * 16,
      slots[lastKey] * 16 + 16,
    );
    from.colors?.copyWithin(
      slot * 4,
      slots[lastKey] * 4,
      slots[lastKey] * 4 + 4,
    );
    from.keys[slot] = lastKey;
    slots[lastKey] = slot;
    from.keys.pop();

    slots[key] = to.keys.length;
    to.data.set(matrices[key], slots[key] * 16);
    to.keys.push(key);
    grounds[key] = material.name;
    if (to.colors) writeColor(to, key);
    dirty.add(from).add(to);
  };

  return {
    tiles,
    setGrounds: (coordinates, material) => {
      coordinates.forEach((coords) => move(coords, material));
      flush();
    },
    setFloorLooks: (looks) => {
      for (const { coords, color, snow } of looks) {
        const key = tileKey(coords);
        floorColors[key] = color;
        if (!isForestFloorName(grounds[key])) {
          continue; // the color waits until the tile shows the forest floor again
        }
        // the tile moves between the plain and the snow floor, its color follows
        move(coords, snow ? materials.forestFloorSnow : materials.forestFloor);
        writeColor(layers[layerKey(grounds[key], chunkOf[key])], key);
      }
      flush();
    },
    getGround: (coords) => grounds[tileKey(coords)],
    addNewTiles: () => {
      const added = getBoardTiles(matrices);
      if (added.length > 0) {
        addTiles(added);
        pickPlane.dispose();
        pickPlane = createPickPlane();
      }
      return added;
    },
    getInstanceStats: () => {
      let instances = 0;
      let finiteMatrices = 0;
      for (const { mesh, data } of Object.values(layers)) {
        instances += mesh.thinInstanceCount;
        for (let i = 0; i < mesh.thinInstanceCount; i++) {
          if (data.subarray(i * 16, i * 16 + 16).every(Number.isFinite)) {
            finiteMatrices++;
          }
        }
      }
      return { instances, finiteMatrices };
    },
  };
}

// the ground name with the snow floor counted as forest floor
export function toPlainFloor(name: string | undefined) {
  return name === "forestFloorSnow" ? "forestFloor" : name;
}

// the tiles that hold the river, also below a hydro power plant
export function getRiverTiles(coordinates: HexCoordinates[]) {
  return coordinates.filter((tile) => {
    const type = getBuilding(tile)?.type;
    return type === "River" || type === "HydroPowerPlant";
  });
}

// the tiles that currently hold a forest
export function getForestTiles(coordinates: HexCoordinates[]) {
  return coordinates.filter((tile) => getBuilding(tile)?.type === "Forest");
}
