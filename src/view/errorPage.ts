// Helpers of the error page (pure, no game state that can throw): the header
// of the stored save, the WebGL check and the text of the details.

export type SaveHeader = { week?: number; population?: number };

// week and population of the save text, as far as it has them
export function getSaveHeader(text: string | undefined): SaveHeader {
  if (text === undefined) return {};
  try {
    const header = JSON.parse(text) as {
      week?: unknown;
      population?: unknown;
    } | null;
    const result: SaveHeader = {};
    if (typeof header?.week === "number") result.week = header.week;
    if (typeof header?.population === "number") {
      result.population = header.population;
    }
    return result;
  } catch {
    return {};
  }
}

// true if the error says that the browser provides no WebGL
export function isWebGlError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /webgl/i.test(message);
}

export function getErrorDetails(
  error: unknown,
  header: SaveHeader,
  version: number,
): string {
  const message = error instanceof Error ? error.message : String(error);
  const stack = error instanceof Error ? (error.stack ?? "") : "";
  const lines = [message, stack];
  if (header.week !== undefined) lines.push(`Week: ${header.week}`);
  if (header.population !== undefined) {
    lines.push(`Population: ${header.population}`);
  }
  lines.push(`Version: ${version}`);
  return lines.join("\n");
}
