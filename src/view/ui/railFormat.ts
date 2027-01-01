import type { RailReport } from "../../engine/orders";
import type { NetworkSummary } from "../../engine/railNetwork";
import type { PassengerReport } from "../../population/railAccess";
import { formatAmount } from "./numberFormat";

// the lines of a rail network panel (pure): the numbers of the network with the
// next tile (`report` undefined) or of a finished track with the last week
export type RailLine = {
  id: string;
  key: string;
  params: Record<string, number | string>;
  error: boolean;
  className: string;
};

const line = (
  id: string,
  key: string,
  params: Record<string, number | string>,
  error = false,
): RailLine => ({
  id,
  key: `buildingInfo.${key}`,
  params,
  error,
  className: error ? "error-text" : "",
});

// the passengers of the last week of a network: seats used, the groups, the
// residents without a seat (the train is full) and missing driver or energy
export function getPassengerLines(report: PassengerReport): RailLine[] {
  const { passengers, places, unseated } = report;
  const used =
    passengers.school + passengers.work + passengers.leisure + passengers.shop;
  return [
    line("passengers", "railPassengers", { used, places }, unseated > 0),
    line("groups", "railPassengerGroups", passengers),
    ...(unseated > 0
      ? [line("unseated", "railUnseated", { count: unseated }, true)]
      : []),
    ...(report.noDriver ? [line("noDriver", "railNoDriver", {}, true)] : []),
    ...(report.noEnergy
      ? [line("noPower", "railPassengerNoEnergy", {}, true)]
      : []),
  ];
}

// what the residents of a home reach by train and the longest way to work
export function getHomeRailLines(
  reach: { schools: number; leisure: number; shops: number; riders: number },
  residents: number,
  longest?: { type: string; steps: number; means: string },
): RailLine[] {
  return [
    line("reach", "railHomeReach", reach),
    line("riders", "railHomeRiders", { riders: reach.riders, residents }),
    ...(longest ? [line("longest", "railHomeLongest", longest)] : []),
  ];
}

export function getRailLines(
  summary: NetworkSummary,
  report?: RailReport,
): RailLine[] {
  return [
    line("length", "railLength", { length: summary.length }),
    line("stations", "railStations", { stations: summary.stations }),
    report
      ? line("trains", "railTrainsOnTheWay", {
          away: report.onTheWay,
          trains: summary.trains,
        })
      : line("trains", "railTrains", { trains: summary.trains }),
    ...(report
      ? [
          line("delivered", "railDelivered", {
            amount: formatAmount(report.delivered),
          }),
        ]
      : []),
    ...(report?.missingEnergy
      ? [line("energy", "railMissingEnergy", {}, true)]
      : []),
  ];
}
