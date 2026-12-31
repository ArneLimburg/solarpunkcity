// Helpers of the save data (pure): a restore function checks all of its data
// with these before it changes any state and throws on impossible data.

export function check(condition: boolean, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Invalid save data: ${message}`);
  }
}

export function isInteger(value: unknown): value is number {
  return Number.isInteger(value);
}

export function isNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

// typed arrays that a save keeps as base64 text of their bytes (little endian)
export type Column = Int32Array | Float64Array | Uint8Array | Uint16Array;
type ColumnType<T extends Column> = {
  new (buffer: ArrayBuffer): T;
  BYTES_PER_ELEMENT: number;
};

const CHUNK = 0x8000;

export function encodeColumn(column: Column): string {
  const bytes = new Uint8Array(
    column.buffer,
    column.byteOffset,
    column.byteLength,
  );
  let text = "";
  for (let i = 0; i < bytes.length; i += CHUNK) {
    text += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(text);
}

// the column from base64 text; `count` is the number of values it must have
// (any number if it is left out)
export function decodeColumn<T extends Column>(
  type: ColumnType<T>,
  text: unknown,
  count?: number,
): T {
  check(typeof text === "string", "column");
  const raw = atob(text);
  check(raw.length % type.BYTES_PER_ELEMENT === 0, "length of a column");
  check(
    count === undefined || raw.length === count * type.BYTES_PER_ELEMENT,
    "number of values of a column",
  );
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) {
    bytes[i] = raw.charCodeAt(i);
  }
  return new type(bytes.buffer);
}

// whole numbers as a column of 32 bit integers
export function encodeInts(values: Iterable<number>): string {
  return encodeColumn(Int32Array.from(values));
}

export function decodeInts(text: unknown): number[] {
  return [...decodeColumn(Int32Array, text)];
}

// the entries of a map from two lists of the same length
export function zip<K, V>(keys: K[], values: V[]): Map<K, V> {
  check(keys.length === values.length, "lists of different lengths");
  return new Map(keys.map((key, i) => [key, values[i]]));
}

// decimal numbers as a column of 64 bit floats
export function encodeFloats(values: Iterable<number>): string {
  return encodeColumn(Float64Array.from(values));
}

export function decodeFloats(text: unknown): number[] {
  return [...decodeColumn(Float64Array, text)];
}
