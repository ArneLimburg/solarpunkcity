import type { Scene } from "@babylonjs/core";
import type { ExtensionType } from "../../engine/extensions";
import type {
  ConstructionRenderer,
  ConstructionSite,
} from "./ConstructionRenderer";
import type { ExtensionBlueprint } from "./extensionBlueprints";

export type ExtensionSiteRenderer = {
  // makes the blueprints match the sites: new ones are shown, the progress of
  // the others moves on, blueprints without a site are removed
  sync: (blueprints: readonly ExtensionBlueprint[]) => void;
  // the fill and visibility of the blueprints of a host, by extension and tile
  getSites: (host: string) => {
    extension: ExtensionType;
    tile: number;
    fill: number;
    enabled: boolean;
    center: { x: number; z: number };
  }[];
};

const keyOf = ({ host, extension, tile }: ExtensionBlueprint) =>
  `${host}/${extension}/${tile}`;

// Shows the blueprints of extensions under construction. A blueprint is one
// construction site of the skin template (shared geometry, nothing is rebuilt
// per site or per frame). While the host is shown with its far model the
// blueprint is hidden. getLod gives the level of detail of the model on a
// host tile.
export function createExtensionSiteRenderer(
  scene: Scene,
  construction: ConstructionRenderer,
  getLod: (host: string) => "full" | "far" | undefined,
): ExtensionSiteRenderer {
  const shown = new Map<
    string,
    { blueprint: ExtensionBlueprint; site: ConstructionSite }
  >();
  scene.onBeforeRenderObservable.add(() => {
    for (const { blueprint, site } of shown.values()) {
      const near = getLod(blueprint.host) !== "far";
      if (near !== site.isEnabled()) {
        site.setEnabled(near);
      }
    }
  });
  return {
    sync: (blueprints) => {
      const keys = new Set(blueprints.map(keyOf));
      for (const [key, { site }] of [...shown]) {
        if (!keys.has(key)) {
          site.dispose();
          shown.delete(key);
        }
      }
      for (const blueprint of blueprints) {
        const key = keyOf(blueprint);
        const existing = shown.get(key);
        if (existing) {
          existing.site.setProgress(blueprint.percent);
          continue;
        }
        const site = construction.createSkin(
          blueprint.type,
          blueprint.skin,
          blueprint.center,
        );
        site.setProgress(blueprint.percent);
        site.setEnabled(getLod(blueprint.host) !== "far");
        shown.set(key, { blueprint, site });
      }
    },
    getSites: (host) =>
      [...shown.values()]
        .filter(({ blueprint }) => blueprint.host === host)
        .map(({ blueprint, site }) => ({
          extension: blueprint.extension,
          tile: blueprint.tile,
          fill: site.getFill(),
          enabled: site.isEnabled(),
          center: blueprint.center,
        })),
  };
}
