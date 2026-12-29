import type { TFunction } from "i18next";
import { buildingKey } from "../../engine/gameDefinitions";
import type { LeisureOfferId } from "../../population/leisure";
import type {
  OverviewHint,
  OverviewStatus,
  OverviewTile,
} from "../../stats/overview";

// Texts and icons of the statistics overview tiles (pure, no React).

// the icon is a second signal besides the color of a tile
export const STATUS_ICONS: Record<OverviewStatus, string> = {
  neutral: "remove_circle",
  green: "check_circle",
  yellow: "warning",
  red: "error",
};

const round = (value: number) => Math.round(value * 10) / 10;

// e.g. "+3", "−2" and "±0"
function signed(value: number): string {
  const rounded = round(value);
  if (rounded === 0) {
    return "±0";
  }
  return `${rounded > 0 ? "+" : "−"}${Math.abs(rounded)}`;
}

// the main value of a tile
export function getTileValue(t: TFunction, tile: OverviewTile): string {
  const key = `statistics.overview.value.${tile.id}`;
  switch (tile.id) {
    case "population":
      return t(key, { residents: tile.residents });
    case "satisfaction":
      return t(key, { percent: Math.round(tile.percent) });
    case "food":
      return t(key, {
        stock: Math.round(tile.stock),
        capacity: Math.round(tile.capacity),
        balance: signed(tile.balance),
      });
    case "energy":
      return t(key, {
        used: round(tile.used),
        produced: round(tile.produced),
      });
    case "construction":
      return t(key, { sites: tile.sites });
    case "education":
      return t(key, {
        children: tile.children,
        toddlers: tile.toddlers,
        withoutPlace: tile.withoutPlace,
      });
  }
}

// the name of a leisure offer
export function getOfferName(t: TFunction, offer: LeisureOfferId): string {
  return t(`statistics.overview.leisure.offer.${offer}`);
}

// the texts of a hint: cause line, hint and the label of its action button
export function getHintTexts(
  t: TFunction,
  hint: OverviewHint,
): { cause: string; hint?: string; action?: string; extra?: string } {
  const { values } = hint;
  return {
    cause: getCauseText(t, hint.cause),
    hint:
      hint.hint &&
      t(`statistics.overview.hint.${hint.hint}`, {
        ...values,
        school: values?.type ? t(`building.${values.type}.name`) : undefined,
        offer: values?.offer && getOfferName(t, values.offer),
        resource:
          values?.resource && t(`demolish.resources.${values.resource}`),
        producer: hint.producer && t(buildingKey(hint.producer.type, "name")),
        input:
          hint.producer?.input &&
          t(`demolish.resources.${hint.producer.input}`),
      }),
    action: hint.action && t(`statistics.overview.action.${hint.action.kind}`),
    ...(hint.extra && {
      extra: t(`statistics.overview.action.${hint.extra.kind}`),
    }),
  };
}

function getCauseText(t: TFunction, cause: OverviewHint["cause"]): string {
  switch (cause.kind) {
    case "weakestFactor":
      return t("statistics.overview.cause.weakestFactor", {
        name: t(`satisfaction.factors.${cause.factor}.name`),
      });
    case "waitingSites":
      return t(`statistics.overview.cause.${cause.status}`, {
        count: cause.count,
      });
    case "waitingForMaterial":
      return t("statistics.overview.cause.waitingForMaterial", {
        count: cause.count,
        material: t(`demolish.resources.${cause.material}`),
      });
    case "food":
      return `${t("statistics.overview.cause.foodWeeks", {
        count: cause.weeks,
      })} · ${
        cause.resource
          ? t("statistics.overview.cause.food.withoutResource", {
              count: cause.count,
              resource: t(`demolish.resources.${cause.resource}`),
            })
          : t(`statistics.overview.cause.food.${cause.reason}`, {
              count: cause.count,
            })
      }`;
    case "schoolPlaces":
      return [
        t("statistics.overview.cause.withoutPlace", {
          count: cause.withoutPlace,
        }),
        cause.waiting > 0 &&
          t("statistics.overview.cause.schoolFull", { count: cause.waiting }),
        cause.noReach > 0 &&
          t("statistics.overview.cause.noSchoolInReach", {
            count: cause.noReach,
          }),
      ]
        .filter(Boolean)
        .join(" · ");
    case "groceries":
      return t(`statistics.overview.cause.groceries.${cause.reason}`, {
        count: cause.count,
      });
    case "care":
      return t(`statistics.overview.cause.care.${cause.reason}`, {
        count: cause.count,
      });
    case "hunger":
    case "deaths":
      return t(`statistics.overview.cause.${cause.kind}`, {
        change: signed(cause.change),
        count: cause.count,
      });
    case "noHousing":
      return cause.homes > 0
        ? `${t("statistics.overview.cause.noHousing")} ${t(
            "statistics.overview.cause.homesBuilding",
            { count: cause.homes, places: cause.places },
          )}`
        : t("statistics.overview.cause.noHousing");
    case "lowSatisfaction":
      return t("statistics.overview.cause.lowSatisfaction");
    case "missingOffer":
      return t("statistics.overview.cause.missingOffer", {
        offer: getOfferName(t, cause.offer),
        count: cause.count,
      });
    case "dailyLife":
      return t("statistics.overview.cause.dailyLife", {
        free: cause.free,
        area: t(`statistics.overview.area.${cause.area}`),
        share: cause.share,
      });
    case "withoutEnergy":
      return t("statistics.overview.cause.withoutEnergy", {
        count: cause.count,
        missing: cause.missing,
      });
    case "energyUsed":
      return t("statistics.overview.cause.energyUsed", {
        percent: cause.percent,
      });
  }
}

// the change since the previous week; undefined where a tile has none
export function getTileChange(tile: OverviewTile): string | undefined {
  if (
    (tile.id === "population" || tile.id === "satisfaction") &&
    tile.change !== null
  ) {
    return signed(tile.change);
  }
  return undefined;
}

// the tile ids that lead to a detail page
export const DETAIL_TILES = [
  "population",
  "satisfaction",
  "food",
  "energy",
  "construction",
  "education",
] as const;

export type DetailTile = (typeof DETAIL_TILES)[number];

export function hasDetail(id: OverviewTile["id"]): id is DetailTile {
  return (DETAIL_TILES as readonly string[]).includes(id);
}
