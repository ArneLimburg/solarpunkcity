import type { RailReport } from "../../engine/orders";
import type { NetworkSummary } from "../../engine/railNetwork";

// the lines of a rail network panel (pure): the numbers of the network with the
// next tile (`report` undefined) or of a finished track with the last week
export type RailLine = {
  id: string;
  key: string;
  params: Record<string, number>;
  error: boolean;
  className: string;
};

export function getRailLines(
  summary: NetworkSummary,
  report?: RailReport,
): RailLine[] {
  const line = (
    id: string,
    key: string,
    params: Record<string, number>,
    error = false,
  ): RailLine => ({
    id,
    key: `buildingInfo.${key}`,
    params,
    error,
    className: error ? "error-text" : "",
  });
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
      ? [line("delivered", "railDelivered", { amount: report.delivered })]
      : []),
    ...(report?.missingEnergy
      ? [line("energy", "railMissingEnergy", {}, true)]
      : []),
  ];
}
