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

export type WriteResult = { ok: true } | { ok: false; reason: string };

// stores the text; on failure the previous save stays and the result says why
export function tryWriteSave(text: string): WriteResult {
  try {
    window.localStorage.setItem(SAVE_KEY, text);
    return { ok: true };
  } catch (error) {
    return { ok: false, reason: (error as Error).message };
  }
}

// true if the text is stored
export function writeSave(text: string): boolean {
  return tryWriteSave(text).ok;
}

// Ownership of the save: the window opened last owns it. Every window has a
// random ID, the owner's ID is stored under its own key.
export const OWNER_KEY = "solarpunkcity.owner";

export const WINDOW_ID = Math.random().toString(36).slice(2);

// true if the ID was stored
export function claimOwnership(): boolean {
  try {
    window.localStorage.setItem(OWNER_KEY, WINDOW_ID);
    return true;
  } catch {
    return false;
  }
}

// false only if another window is the owner; unreadable storage counts as owner
export function isOwner(): boolean {
  try {
    const owner = window.localStorage.getItem(OWNER_KEY);
    return owner === null || owner === WINDOW_ID;
  } catch {
    return true;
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
