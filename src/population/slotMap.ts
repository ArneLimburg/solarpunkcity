import { findSlot, type Roster } from "./residents";

// Maps from resident ID to a value that live in the columns of the roster
// (pure, no React and no Babylon): the places of the residents are typed
// columns, the maps are only the way the rules of schools and leisure read and
// write them.

// how one value is kept in the columns of a slot
export type SlotStore<V> = {
  has: (roster: Roster, slot: number) => boolean;
  read: (roster: Roster, slot: number) => V;
  write: (roster: Roster, slot: number, value: V) => void;
  clear: (roster: Roster, slot: number) => void;
  // when the value of a slot was set; entries are listed in this order, else
  // in the order of the IDs
  stamps?: (roster: Roster) => Uint32Array;
};

// A Map of the living residents of the roster. Entries of unknown residents
// are dropped. Iteration works on a snapshot, so entries may be deleted while
// looping, as with a Map.
export class SlotMap<V> extends Map<number, V> {
  private next = 1;
  private readonly getRoster: () => Roster;
  private readonly store: SlotStore<V>;

  constructor(getRoster: () => Roster, store: SlotStore<V>) {
    super();
    this.getRoster = getRoster;
    this.store = store;
  }

  private slots(): number[] {
    const roster = this.getRoster();
    const present = roster.order.filter((slot) => this.store.has(roster, slot));
    const stamps = this.store.stamps?.(roster);
    return stamps ? present.sort((a, b) => stamps[a] - stamps[b]) : present;
  }

  get size(): number {
    return this.slots().length;
  }

  has(id: number): boolean {
    const roster = this.getRoster();
    const slot = findSlot(roster, id);
    return slot >= 0 && this.store.has(roster, slot);
  }

  get(id: number): V | undefined {
    const roster = this.getRoster();
    const slot = findSlot(roster, id);
    return slot >= 0 && this.store.has(roster, slot)
      ? this.store.read(roster, slot)
      : undefined;
  }

  set(id: number, value: V): this {
    const roster = this.getRoster();
    const slot = findSlot(roster, id);
    if (slot < 0) {
      return this;
    }
    const stamps = this.store.stamps?.(roster);
    if (stamps && !this.store.has(roster, slot)) {
      stamps[slot] = this.next++;
    }
    this.store.write(roster, slot, value);
    return this;
  }

  delete(id: number): boolean {
    const roster = this.getRoster();
    const slot = findSlot(roster, id);
    if (slot < 0 || !this.store.has(roster, slot)) {
      return false;
    }
    this.store.clear(roster, slot);
    return true;
  }

  clear() {
    const roster = this.getRoster();
    for (const slot of this.slots()) {
      this.store.clear(roster, slot);
    }
  }

  *keys(): MapIterator<number> {
    const roster = this.getRoster();
    for (const slot of this.slots()) {
      yield roster.ids[slot];
    }
  }

  *values(): MapIterator<V> {
    const roster = this.getRoster();
    for (const slot of this.slots()) {
      yield this.store.read(roster, slot);
    }
  }

  *entries(): MapIterator<[number, V]> {
    const roster = this.getRoster();
    for (const slot of this.slots()) {
      yield [roster.ids[slot], this.store.read(roster, slot)];
    }
  }

  [Symbol.iterator](): MapIterator<[number, V]> {
    return this.entries();
  }

  forEach(callback: (value: V, id: number, map: Map<number, V>) => void) {
    for (const [id, value] of this.entries()) {
      callback(value, id, this);
    }
  }
}

// Numbers for objects (buildings) that the columns can hold: the same object
// always has the same number, 0 is no object.
export class ObjectTable<T extends object> {
  private readonly numbers = new WeakMap<T, number>();
  private readonly objects: (T | undefined)[] = [undefined];

  numberOf(object: T): number {
    let number = this.numbers.get(object);
    if (number === undefined) {
      number = this.objects.length;
      this.objects.push(object);
      this.numbers.set(object, number);
    }
    return number;
  }

  objectOf(number: number): T {
    return this.objects[number]!;
  }
}
