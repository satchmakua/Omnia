/**
 * An immutable, id-keyed lookup built at load time. Systems read registries;
 * they never touch files. Iteration order is sorted by id for determinism.
 */
export class Registry<T extends { id: string }> {
  private readonly byId: Map<string, T>;

  /**
   * Index the items by id.
   *
   * @param items - The items.
   * @throws Error if two items share an id.
   */
  constructor(items: T[]) {
    this.byId = new Map();
    for (const item of items) {
      if (this.byId.has(item.id)) {
        throw new Error(`Duplicate content id '${item.id}'`);
      }
      this.byId.set(item.id, item);
    }
  }

  /**
   * Look an item up by id.
   *
   * @param id - The item's id.
   * @returns The item, or undefined.
   */
  get(id: string): T | undefined {
    return this.byId.get(id);
  }

  /**
   * Look up an item that must exist.
   *
   * @param id - The item's id.
   * @returns The item.
   * @throws Error if no item has that id.
   */
  require(id: string): T {
    const item = this.byId.get(id);
    if (!item) throw new Error(`Required content id '${id}' not found in registry`);
    return item;
  }

  /**
   * Whether an item has that id.
   *
   * @param id - The id.
   * @returns Whether it does.
   */
  has(id: string): boolean {
    return this.byId.has(id);
  }

  /**
   * Every item, sorted by id.
   *
   * @returns The items.
   */
  all(): T[] {
    return [...this.byId.values()].sort((a, b) => a.id.localeCompare(b.id));
  }

  /**
   * How many items there are.
   *
   * @returns The count.
   */
  get size(): number {
    return this.byId.size;
  }
}
