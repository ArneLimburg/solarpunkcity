// The save in the browser: one string under one `localStorage` key. Every
// access can fail (storage blocked or full); the functions return the failure
// instead of throwing.

export const SAVE_KEY = "solarpunkcity.save";

export type ReadResult =
  | { status: "found"; text: string }
  | { status: "empty" }
  | { status: "failed" };

export function readSave(): ReadResult {
  try {
    const text = window.localStorage.getItem(SAVE_KEY);
    return text === null ? { status: "empty" } : { status: "found", text };
  } catch {
    return { status: "failed" };
  }
}

// true if the text is stored
export function writeSave(text: string): boolean {
  try {
    window.localStorage.setItem(SAVE_KEY, text);
    return true;
  } catch {
    return false;
  }
}

// true if the save is gone (also if there was none)
export function removeSave(): boolean {
  try {
    window.localStorage.removeItem(SAVE_KEY);
    return true;
  } catch {
    return false;
  }
}
