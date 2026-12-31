import { buildingKey, type BuildingType } from "../../engine/gameDefinitions";
import type { PlacementObstacle } from "../../game/game";
import type { Translate } from "./demolishText";

// "{{building}} cannot be built here"
export function placementTitle(t: Translate, type: BuildingType): string {
  return t("placement.title", { building: t(buildingKey(type, "name")) });
}

// the one reason why the building cannot stand there
export function placementReason(
  t: Translate,
  type: BuildingType,
  obstacle: PlacementObstacle,
): string {
  switch (obstacle.kind) {
    case "area":
      return t(`placement.area.${obstacle.area}`, { count: obstacle.count });
    case "riverOnly":
      return t("buildingDetails.riverOnly");
    case "bridgeSite":
      return t("buildingDetails.bridgeSite");
    case "mineSite":
      return t(
        obstacle.type === "Quarry"
          ? "buildingDetails.quarrySite"
          : "buildingDetails.mineSite",
      );
    case "waterworksSite":
      return t("placement.waterworksSite");
    case "occupied":
      return t("placement.occupied", {
        names: obstacle.buildings
          .map(({ type: other, site }) => {
            const name = t(buildingKey(other, "name"));
            return site ? `${name} ${t("placement.siteSuffix")}` : name;
          })
          .join(", "),
      });
    case "river":
      return t("placement.river");
    case "extension":
      return t(`placement.extension.${obstacle.reason}`);
    case "distance":
      return t("placement.distance", {
        distance: obstacle.distance,
        building: t(buildingKey(type, "name")),
      });
  }
}
