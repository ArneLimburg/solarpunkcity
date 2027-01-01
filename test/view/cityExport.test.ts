import { afterEach, expect, test, vi } from "vitest";
import {
  deliverFile,
  downloadFile,
  getExportContent,
  getExportName,
} from "../../src/view/cityExport";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const file = { name: "a.txt" } as File;

test("the content is the current save", () => {
  const read = vi.fn(() => ({ status: "empty" as const }));
  expect(getExportContent(() => '{"week":7}', read)).toEqual({
    ok: true,
    text: '{"week":7}',
    name: "solarpunkcity-week-7.txt",
  });
  expect(read).not.toHaveBeenCalled();
});

test("the content is the stored save if createSave throws", () => {
  const create = () => {
    throw new Error("broken");
  };
  expect(
    getExportContent(create, () => ({ status: "found", text: '{"week":3}' })),
  ).toEqual({ ok: true, text: '{"week":3}', name: "solarpunkcity-week-3.txt" });
});

test("the export fails with the reason if there is neither", () => {
  const create = () => {
    throw new Error("broken");
  };
  expect(getExportContent(create, () => ({ status: "empty" }))).toEqual({
    ok: false,
    reason: "broken",
  });
  expect(getExportContent(create, () => ({ status: "failed" }))).toEqual({
    ok: false,
    reason: "broken",
  });
});

test("the name has the week of the header", () => {
  expect(getExportName('{"week":12}')).toBe("solarpunkcity-week-12.txt");
});

test("the name has no week without a readable week", () => {
  expect(getExportName("nonsense")).toBe("solarpunkcity.txt");
  expect(getExportName("null")).toBe("solarpunkcity.txt");
  expect(getExportName("{}")).toBe("solarpunkcity.txt");
  expect(getExportName('{"week":1.5}')).toBe("solarpunkcity.txt");
  expect(getExportName('{"week":"3"}')).toBe("solarpunkcity.txt");
});

function setup(options: {
  isTouch?: boolean;
  canShare?: unknown;
  share?: unknown;
}) {
  const download = vi.fn();
  const navigator = {
    canShare: options.canShare,
    share: options.share,
  } as never;
  return {
    download,
    run: () =>
      deliverFile(file, {
        navigator,
        isTouch: options.isTouch ?? true,
        download,
      }),
  };
}

test("the file is shared on a touch device that can share it", async () => {
  const canShare = vi.fn(() => true);
  const share = vi.fn(() => Promise.resolve());
  const { run, download } = setup({ canShare, share });
  await run();
  expect(canShare).toHaveBeenCalledWith({ files: [file] });
  expect(share).toHaveBeenCalledWith({ files: [file] });
  expect(download).not.toHaveBeenCalled();
});

test("share is called synchronously", () => {
  const share = vi.fn(() => Promise.resolve());
  const { run } = setup({ canShare: () => true, share });
  void run();
  expect(share).toHaveBeenCalledTimes(1);
});

test("the file is downloaded without a touch device", async () => {
  const share = vi.fn();
  const { run, download } = setup({
    isTouch: false,
    canShare: () => true,
    share,
  });
  await run();
  expect(share).not.toHaveBeenCalled();
  expect(download).toHaveBeenCalledWith(file);
});

test("the file is downloaded without canShare", async () => {
  const { run, download } = setup({ share: vi.fn() });
  await run();
  expect(download).toHaveBeenCalledWith(file);
});

test("the file is downloaded without share", async () => {
  const { run, download } = setup({ canShare: () => true });
  await run();
  expect(download).toHaveBeenCalledWith(file);
});

test("the file is downloaded if canShare returns false", async () => {
  const share = vi.fn();
  const { run, download } = setup({ canShare: () => false, share });
  await run();
  expect(share).not.toHaveBeenCalled();
  expect(download).toHaveBeenCalledWith(file);
});

test("closing the share sheet does nothing", async () => {
  const share = () => Promise.reject(new DOMException("closed", "AbortError"));
  const { run, download } = setup({ canShare: () => true, share });
  await run();
  expect(download).not.toHaveBeenCalled();
});

test("another error downloads the file", async () => {
  const share = () => Promise.reject(new Error("failed"));
  const { run, download } = setup({ canShare: () => true, share });
  await run();
  expect(download).toHaveBeenCalledWith(file);
});

test("downloadFile clicks a temporary link and revokes the URL later", () => {
  vi.useFakeTimers();
  const link = {
    href: "",
    download: "",
    click: vi.fn(),
    remove: vi.fn(),
  };
  const appendChild = vi.fn();
  vi.stubGlobal("document", {
    createElement: vi.fn(() => link),
    body: { appendChild },
  });
  const createObjectURL = vi.fn(() => "blob:x");
  const revokeObjectURL = vi.fn();
  vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });
  downloadFile({ name: "solarpunkcity.txt" } as File);
  expect(link.href).toBe("blob:x");
  expect(link.download).toBe("solarpunkcity.txt");
  expect(appendChild).toHaveBeenCalledWith(link);
  expect(link.click).toHaveBeenCalled();
  expect(link.remove).toHaveBeenCalled();
  expect(revokeObjectURL).not.toHaveBeenCalled();
  vi.runAllTimers();
  expect(revokeObjectURL).toHaveBeenCalledWith("blob:x");
});
