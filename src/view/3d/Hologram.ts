import {
  Color3,
  StandardMaterial,
  TransformNode,
  type Scene,
} from "@babylonjs/core";
import type { BuildingType } from "../../engine/gameDefinitions";
import { isModelType, type FarmRenderer } from "./FarmRenderer";
import type { WoodStorageRenderer } from "./WoodStorageRenderer";
import { TILE_TOP, hexToPixel } from "../../engine/hexGeometry";
import { canPlace, getExtensionTarget } from "../../game/game";
import {
  getTriangle,
  type HexCoordinates,
  type Orientation,
} from "../../engine/board";

export type Hologram = {
  // shows the translucent model of the type on the tile, or hides it when
  // there is no type or tile
  update: (
    type: BuildingType | undefined,
    tile: HexCoordinates | null,
    orientation?: Orientation,
  ) => void;
};

// the translucent blue material of blueprints
export function createHologramMaterial(
  name: string,
  scene: Scene,
): StandardMaterial {
  const material = new StandardMaterial(name, scene);
  material.diffuseColor = new Color3(0.2, 0.55, 1);
  material.emissiveColor = new Color3(0.2, 0.55, 1);
  material.specularColor = Color3.Black();
  material.backFaceCulling = false;
  material.alpha = 0.45;
  return material;
}

// A single translucent blue copy of the selected building that follows the
// cursor. The clones share the geometry of the building templates and are not
// pickable, so the map input passes through.
export function createHologram(
  scene: Scene,
  farms: FarmRenderer,
  woodStorage: WoodStorageRenderer,
): Hologram {
  const material = createHologramMaterial("hologram", scene);

  // by building type; "field" is the panels over one field of a farm
  const roots: Partial<Record<string, TransformNode>> = {};
  let current: TransformNode | undefined;

  const getRoot = (type: BuildingType | "field"): TransformNode => {
    const existing = roots[type];
    if (existing) {
      return existing;
    }
    const root = new TransformNode(`${type}Hologram`, scene);
    root.setEnabled(false);
    const templates =
      type === "field"
        ? farms.getMeshes("Farm", "field")
        : type === "WoodStorage"
          ? woodStorage.meshes
          : isModelType(type)
            ? farms.getMeshes(type)
            : [];
    for (const template of templates) {
      const clone = template.clone(`${template.name}_hologram`, root);
      clone.isVisible = true;
      clone.isPickable = false;
      clone.material = material;
    }
    return (roots[type] = root);
  };

  return {
    update: (type, tile, orientation) => {
      // a type that extends the building under the tile shows the panels of
      // one field there (a facility its normal model), and nothing where the
      // order is not possible
      const extending = type && tile && getExtensionTarget(type, tile);
      const root =
        type && tile
          ? extending
            ? canPlace(type, tile)
              ? getRoot(extending.extension === "FieldSolar" ? "field" : type)
              : undefined
            : getRoot(type)
          : undefined;
      if (current !== root) {
        current?.setEnabled(false);
        root?.setEnabled(true);
        current = root;
      }
      if (root && tile) {
        // a triangle stands on the middle of its three tiles, pointing the
        // way of its orientation
        const points = (
          orientation ? getTriangle(tile, orientation) : [tile]
        ).map((t) => hexToPixel(t.q, t.r));
        root.position.set(
          points.reduce((sum, p) => sum + p.x, 0) / points.length,
          TILE_TOP,
          points.reduce((sum, p) => sum + p.z, 0) / points.length,
        );
        root.rotation.y = orientation === "up" ? Math.PI : 0;
      }
    },
  };
}
