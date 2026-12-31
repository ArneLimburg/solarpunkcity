import {
  Color3,
  MeshBuilder,
  PointerEventTypes,
  type AbstractMesh,
  type PointerInfo,
  type Scene,
} from "@babylonjs/core";
import { getArea } from "../../engine/areas";
import { SEA_Y } from "../../engine/sea";
import { getMountainHeight } from "./mountains";
import {
  EXPANSION_STEP,
  GRID_RADIUS,
  getBuildingFootprint,
  getExpansions,
  getFootprintRadius,
  getRiverCourse,
  isOnBoard,
  type HexCoordinates,
  type Orientation,
} from "../../engine/board";
import {
  BuildingDefinition,
  type BuildingType,
} from "../../engine/gameDefinitions";
import { canPlace } from "../../game/game";
import {
  HEX_SIZE,
  TILE_TOP,
  getNearestTriangle,
  hexToPixel,
  pixelToHex,
} from "../../engine/hexGeometry";
import { makeMaterial } from "./TileRenderer";

export type Ring = {
  tile: HexCoordinates | null; // the hovered center tile
  orientation: Orientation | null; // size 3 only: how the triangle points
  tiles: HexCoordinates[]; // footprint tiles on the board
  blocked: boolean; // the ring uses the red material
  // size 3 outlines the three tiles of the triangle at the center
  show: (
    coordinates: HexCoordinates,
    size: number,
    blocked: boolean,
    orientation?: Orientation,
  ) => void;
  hide: () => void;
};

const RING_SAMPLES = 12;

// height of a ring on a mountain tile: the highest terrain under the ring (center and
// 12 points of its outer edge), so that the foothills do not cover it
export function getRingHeight(
  center: { x: number; z: number },
  radius: number,
): number {
  const course = getRiverCourse(GRID_RADIUS);
  const edgeExtension = getExpansions() * EXPANSION_STEP;
  const reach = HEX_SIZE * (Math.sqrt(3) * radius + 1) + 0.05;
  let height = getMountainHeight(
    center.x,
    center.z,
    GRID_RADIUS,
    course,
    edgeExtension,
  );
  for (let i = 0; i < RING_SAMPLES; i++) {
    const angle = (2 * Math.PI * i) / RING_SAMPLES;
    height = Math.max(
      height,
      getMountainHeight(
        center.x + reach * Math.cos(angle),
        center.z + reach * Math.sin(angle),
        GRID_RADIUS,
        course,
        edgeExtension,
      ),
    );
  }
  return Math.max(TILE_TOP, height) + 0.05;
}

export function createRing(scene: Scene): Ring {
  const highlightMaterial = makeMaterial("hexHighlight", Color3.Black(), scene);
  highlightMaterial.alpha = 0.1;
  const blockedMaterial = makeMaterial(
    "hexBlocked",
    new Color3(0.9, 0.2, 0.2),
    scene,
  );
  blockedMaterial.alpha = 0.5;
  const meshes: Record<string, AbstractMesh> = {}; // one torus per radius
  const getMesh = (key: string, radius: number) => {
    meshes[key] ??= MeshBuilder.CreateTorus(
      `ring_${key}`,
      {
        thickness: 0.1,
        diameter: 2 * HEX_SIZE * (Math.sqrt(3) * radius + 1),
        tessellation: 64,
      },
      scene,
    );
    meshes[key].isPickable = false;
    return meshes[key];
  };
  const hideMeshes = () =>
    Object.values(meshes).forEach((mesh) => mesh.setEnabled(false));
  const ring: Ring = {
    tile: null,
    orientation: null,
    tiles: [],
    blocked: false,
    show: (coordinates, size, blocked, orientation) => {
      hideMeshes();
      // a round footprint is one ring, a triangle one ring per tile
      const footprint = getBuildingFootprint(size, coordinates, orientation);
      const rings =
        size === 3
          ? footprint.map((tile, i) => ({
              key: `tile_${i}`,
              radius: 0,
              tile,
            }))
          : [
              {
                key: `${getFootprintRadius(size)}`,
                radius: getFootprintRadius(size),
                tile: coordinates,
              },
            ];
      for (const { key, radius, tile } of rings) {
        const mesh = getMesh(key, radius);
        const center = hexToPixel(tile.q, tile.r);
        const area = getArea(tile);
        mesh.position.set(
          center.x,
          area === "sea"
            ? SEA_Y
            : area === "mountain"
              ? getRingHeight(center, radius)
              : TILE_TOP,
          center.z,
        );
        mesh.material = blocked ? blockedMaterial : highlightMaterial;
        mesh.setEnabled(true);
      }
      ring.tiles = footprint.filter(isOnBoard);
      ring.blocked = blocked;
      ring.tile = { q: coordinates.q, r: coordinates.r };
      ring.orientation = orientation ?? null;
    },
    hide: () => {
      hideMeshes();
      ring.tiles = [];
      ring.blocked = false;
      ring.tile = null;
      ring.orientation = null;
    },
  };
  return ring;
}

// footprint size and blocked state of the selected building type; without
// selection the ring is the single-tile ring and never blocked
export function createPreview(getType: () => BuildingType | undefined) {
  return {
    getSize: () => {
      const type = getType();
      return type ? BuildingDefinition[type].size : 1;
    },
    isBlocked: (coordinates: HexCoordinates, orientation?: Orientation) => {
      const type = getType();
      return type ? !canPlace(type, coordinates, orientation) : false;
    },
  };
}

export function createLeaveHandler(ring: Ring): (event: PointerEvent) => void {
  return (event) => {
    // a touch pointer always leaves the canvas after the finger is lifted
    if (event.pointerType !== "touch") {
      ring.hide();
    }
  };
}

// a click or single tap with the primary button (Babylon sends a second tap
// within DoubleClickDelay only as POINTERDOUBLETAP)
export function isPrimaryTap(pointerInfo: PointerInfo): boolean {
  return (
    (pointerInfo.type === PointerEventTypes.POINTERTAP ||
      pointerInfo.type === PointerEventTypes.POINTERDOUBLETAP) &&
    (pointerInfo.event as PointerEvent).button === 0
  );
}

export function createPointerHandler(
  scene: Scene,
  ring: Ring,
  onSelected: (coordinates: HexCoordinates, orientation?: Orientation) => void,
  getSize: () => number,
  isBlocked: (
    coordinates: HexCoordinates,
    orientation?: Orientation,
  ) => boolean,
  // the ground point of a tall model under the pointer, which the ground
  // picking would miss
  pickTower: () => { x: number; y: number; z: number } | undefined = () =>
    undefined,
  // a click, or on touch the second tap on the same place, with a red ring
  onBlocked: (
    coordinates: HexCoordinates,
    orientation?: Orientation,
  ) => void = () => undefined,
): (pointerInfo: PointerInfo) => void {
  return (pointerInfo: PointerInfo) => {
    // Babylon sends a second tap within DoubleClickDelay only as POINTERDOUBLETAP
    const type =
      pointerInfo.type === PointerEventTypes.POINTERDOUBLETAP
        ? PointerEventTypes.POINTERTAP
        : pointerInfo.type;
    if (
      type !== PointerEventTypes.POINTERMOVE &&
      type !== PointerEventTypes.POINTERTAP
    ) {
      return;
    }
    const event = pointerInfo.event as PointerEvent;
    const isTouch = event.pointerType === "touch";
    if (type === PointerEventTypes.POINTERMOVE && isTouch) {
      return; // touch only moves the ring by tapping
    }
    if (type === PointerEventTypes.POINTERTAP && event.button !== 0) {
      return;
    }

    // Babylon does not pick on pointer move, so pick explicitly
    const pick =
      type === PointerEventTypes.POINTERMOVE
        ? scene.pick(scene.pointerX, scene.pointerY)
        : pointerInfo.pickInfo;
    const point =
      pickTower() ?? (pick && pick.hit ? pick.pickedPoint : undefined);
    const hovered = point ? pixelToHex(point) : undefined;
    // the ring also shows over sea and mountain tiles (red there), not over the beach
    if (!point || !hovered || getArea(hovered) === undefined) {
      ring.hide();
      return;
    }
    // a size 3 footprint is the three tiles nearest to the pointer, the others
    // are centered on the hovered tile
    const size = getSize();
    const { center: coordinates, orientation } =
      size === 3
        ? getNearestTriangle(point)
        : { center: hovered, orientation: undefined };
    const show = () =>
      ring.show(
        coordinates,
        size,
        isBlocked(coordinates, orientation),
        orientation,
      );

    if (type === PointerEventTypes.POINTERMOVE) {
      show();
      return;
    }

    const ringIsHere =
      ring.tile?.q === coordinates.q &&
      ring.tile?.r === coordinates.r &&
      (ring.orientation ?? undefined) === orientation;
    const blocked = isBlocked(coordinates, orientation);
    show();
    if (!isTouch || ringIsHere) {
      if (blocked) {
        onBlocked(coordinates, orientation);
      }
      onSelected(coordinates, orientation);
      // a placement changes whether the tiles are blocked
      show();
    }
  };
}
