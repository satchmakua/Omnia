/** An entity's id: a number, never reused. */
export type EntityId = number;

/** The entity-component store: entities, their components by name, and queries over them. */
export class World {
  private nextId = 1;
  private components = new Map<string, Map<EntityId, unknown>>();
  private alive = new Set<EntityId>();

  /**
   * Create an entity.
   *
   * @returns Its id.
   */
  createEntity(): EntityId {
    const id = this.nextId++;
    this.alive.add(id);
    return id;
  }

  /**
   * Destroy an entity and all its components.
   *
   * @param id - The entity.
   */
  destroyEntity(id: EntityId): void {
    this.alive.delete(id);
    for (const store of this.components.values()) {
      store.delete(id);
    }
  }

  /**
   * Attach a component to an entity, replacing any of that name.
   *
   * @param entity - The entity.
   * @param name - The component's name.
   * @param component - The component.
   */
  addComponent<T>(entity: EntityId, name: string, component: T): void {
    let store = this.components.get(name);
    if (!store) {
      store = new Map();
      this.components.set(name, store);
    }
    store.set(entity, component);
  }

  /**
   * An entity's component of a name.
   *
   * @param entity - The entity.
   * @param name - The component's name.
   * @returns The component, or undefined.
   */
  getComponent<T>(entity: EntityId, name: string): T | undefined {
    return this.components.get(name)?.get(entity) as T | undefined;
  }

  /**
   * Whether an entity has a component of a name.
   *
   * @param entity - The entity.
   * @param name - The component's name.
   * @returns Whether it does.
   */
  hasComponent(entity: EntityId, name: string): boolean {
    return this.components.get(name)?.has(entity) ?? false;
  }

  /**
   * Detach an entity's component of a name.
   *
   * @param entity - The entity.
   * @param name - The component's name.
   */
  removeComponent(entity: EntityId, name: string): void {
    this.components.get(name)?.delete(entity);
  }

  /**
   * Returns alive entities that possess ALL of the listed components, in the first
   * component's insertion order (deterministic — systems rely on this order). Drives off
   * the first listed store and resolves the remaining stores ONCE (not per entity), so the
   * per-entity check is a handful of Map.has() calls rather than a Map lookup-by-name each.
   *
   * @param componentNames - The components an entity must have.
   * @returns The entities.
   */
  query(...componentNames: string[]): EntityId[] {
    if (componentNames.length === 0) return [...this.alive];
    const [first, ...rest] = componentNames;
    const firstStore = this.components.get(first);
    if (!firstStore) return [];
    const restStores: Map<EntityId, unknown>[] = [];
    for (const name of rest) {
      const store = this.components.get(name);
      if (!store) return [];   // a required component has no entities → nothing can match
      restStores.push(store);
    }
    const result: EntityId[] = [];
    for (const id of firstStore.keys()) {
      if (!this.alive.has(id)) continue;
      let ok = true;
      for (let i = 0; i < restStores.length; i++) {
        if (!restStores[i].has(id)) { ok = false; break; }
      }
      if (ok) result.push(id);
    }
    return result;
  }

  /**
   * Whether an entity is alive.
   *
   * @param entity - The entity.
   * @returns Whether it is.
   */
  isAlive(entity: EntityId): boolean {
    return this.alive.has(entity);
  }

  /**
   * How many entities are alive.
   *
   * @returns The count.
   */
  get aliveCount(): number {
    return this.alive.size;
  }

  // ── Snapshot / restore (M12) ────────────────────────────────────────────────
  /**
   * A plain-data dump of the whole world, for instant (non-replay) save/load. `skip`
   * names components that must not be snapshotted (runtime-only, e.g. the live-model
   * AIRunner). The component data is referenced, not deep-cloned — serialize it before
   * mutating the world further.
   *
   * @param skip - Components to leave out of the snapshot.
   * @returns The snapshot.
   */
  snapshot(skip: readonly string[] = []): WorldData {
    const components: Record<string, [EntityId, unknown][]> = {};
    for (const [name, store] of this.components) {
      if (skip.includes(name)) continue;
      components[name] = [...store.entries()];
    }
    return { nextId: this.nextId, alive: [...this.alive], components };
  }

  /**
   * Rebuild a world from a snapshot.
   *
   * @param data - The snapshot.
   * @returns The world.
   */
  static fromSnapshot(data: WorldData): World {
    const w = new World();
    w.nextId = data.nextId;
    w.alive = new Set(data.alive);
    for (const name of Object.keys(data.components)) {
      w.components.set(name, new Map<EntityId, unknown>(data.components[name]));
    }
    return w;
  }
}

/** A world as plain data: the next id, the living entities, and every component by name. */
export interface WorldData {
  nextId: number;
  alive: EntityId[];
  components: Record<string, [EntityId, unknown][]>;
}
