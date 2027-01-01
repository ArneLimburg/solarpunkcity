// Export of the city as a file (no React): the content, the file name and the
// way the file leaves the game (share sheet or download). The environment is
// passed in, so that unit tests need no browser.

export type ExportContent =
  | { ok: true; text: string; name: string }
  | { ok: false; reason: string };

export type StoredSave =
  | { status: "found"; text: string }
  | { status: "empty" }
  | { status: "failed" };

// `solarpunkcity-week-<week>.txt` with the week of the header, otherwise
// `solarpunkcity.txt`
export function getExportName(text: string): string {
  try {
    const week = (JSON.parse(text) as { week?: unknown } | null)?.week;
    if (typeof week === "number" && Number.isInteger(week)) {
      return `solarpunkcity-week-${week}.txt`;
    }
  } catch {
    // no readable week
  }
  return "solarpunkcity.txt";
}

// the current save; if it cannot be created the stored one; else a failure
export function getExportContent(
  create: () => string,
  read: () => StoredSave,
): ExportContent {
  let reason: string;
  try {
    const text = create();
    return { ok: true, text, name: getExportName(text) };
  } catch (error) {
    reason = (error as Error).message;
  }
  const stored = read();
  if (stored.status === "found") {
    return { ok: true, text: stored.text, name: getExportName(stored.text) };
  }
  return { ok: false, reason };
}

export type ShareNavigator = {
  canShare?: (data: { files: File[] }) => boolean;
  share?: (data: { files: File[] }) => Promise<void>;
};

export type DeliverEnvironment = {
  navigator: ShareNavigator;
  isTouch: boolean;
  download: (file: File) => void;
};

// Shares the file on touch devices that can, otherwise downloads it. `share`
// is called without an await before it (it needs the user activation of the
// tap). The share sheet being closed does nothing; another error downloads.
export async function deliverFile(
  file: File,
  environment: DeliverEnvironment,
): Promise<void> {
  const { navigator, isTouch, download } = environment;
  if (
    !isTouch ||
    typeof navigator.canShare !== "function" ||
    typeof navigator.share !== "function" ||
    !navigator.canShare({ files: [file] })
  ) {
    download(file);
    return;
  }
  try {
    await navigator.share({ files: [file] });
  } catch (error) {
    if ((error as Error).name === "AbortError") return;
    download(file);
  }
}

// downloads the file by a temporary link; the URL is revoked later
export function downloadFile(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
