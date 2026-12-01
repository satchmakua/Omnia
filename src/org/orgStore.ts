// Runtime organization store (M14, D33) — the unified social-structure engine. Tribes/
// factions are a handful of shared objects agents reference by `orgId` (like cultures, D12),
// kept in a singleton. Each carries a leader, values (→ a government), a hue-spaced colour
// (never red), and descends/schisms over the eras — reusing the culture/language fork pattern.
import { C_ORGSTORE } from '../sim/components.ts';
import type { World } from '../sim/ecs.ts';
import type { Organization } from '../sim/components.ts';
import type { RNG } from '../sim/rng.ts';

type Values = Organization['values'];
const AXES = ['communal', 'martial', 'traditional', 'open'] as const;
const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));

/**
 * An active war between two tribes (M16 slice 3). Symmetric; members fight enemy members on
 * sight until it ends (duration or one side routed).
 */
export interface War {
  a: string;
  b: string;
  since: number;
}

/** A concluded war, kept (bounded) so the Conflict view can show who has fought whom. */
export interface PastWar {
  a: string;
  b: string;
  since: number;
  ended: number;
  winner: string | null;   // null = peace; otherwise the tribe that prevailed
}

/**
 * Diplomacy beyond war (M31): the standing between two clans, and the relation it implies. Symmetric
 * (keyed by the sorted pair). Standing drifts from how alike their values are and their shared history
 * of war & peace; crossing a threshold forges an alliance or a rivalry, which then shapes who fights.
 */
export type OrgRelationKind = 'neutral' | 'ally' | 'rival';
/** The standing between two clans, the relation it implies, and since when. */
export interface OrgRelation {
  standing: number;        // -1..1 — accumulated regard between the two clans
  kind: OrgRelationKind;   // derived from standing (with hysteresis so it doesn't flicker at the edge)
  since: number;           // tick the current kind began
}

/** Every tribe, by id, with the wars, relations and the history kept about them. */
export interface OrgStoreData {
  byId: Record<string, Organization>;
  created: number;         // total tribes ever formed — spaces the colour hues
  lastEvolveTick: number;  // the org-evolution (schism) clock
  wars: War[];             // active inter-tribe wars (M16)
  warLog?: PastWar[];      // recent concluded wars (bounded) — the town's war history (M16)
  relations?: Record<string, OrgRelation>;   // inter-clan standing/diplomacy, keyed by pairKey (M31)
  everKnown?: string[];    // every tech ever discovered by any tribe (M17 s4 — for lost-tech tracking)
  lost?: string[];         // techs no living tribe holds any more — a fallen art until rediscovered (M17 s4)
}

// ── Diplomacy (M31) ──
const ALLY_AT = 0.45, RIVAL_AT = -0.4, HYSTERESIS = 0.2;   // standing thresholds for ally / rival, with a sticky band

/**
 * The key two clans' shared records are filed under, the same in either order.
 *
 * @param a - One clan's id.
 * @param b - The other's.
 * @returns The key.
 */
export function pairKey(a: string, b: string): string { return a < b ? `${a}~${b}` : `${b}~${a}`; }

/**
 * The relation between two clans, if one is recorded.
 *
 * @param store - The org store.
 * @param a - One clan's id.
 * @param b - The other's.
 * @returns The relation, or undefined.
 */
export function getRelation(store: OrgStoreData, a: string, b: string): OrgRelation | undefined {
  return store.relations?.[pairKey(a, b)];
}
/**
 * The standing between two clans.
 *
 * @param store - The org store.
 * @param a - One clan's id.
 * @param b - The other's.
 * @returns The standing, -1 to 1; 0 if none is recorded.
 */
export function standingBetween(store: OrgStoreData, a: string, b: string): number {
  return store.relations?.[pairKey(a, b)]?.standing ?? 0;
}
/**
 * How two clans stand: allies, rivals or neutral.
 *
 * @param store - The org store.
 * @param a - One clan's id.
 * @param b - The other's.
 * @returns The relation's kind; neutral if none is recorded.
 */
export function relationKind(store: OrgStoreData, a: string, b: string): OrgRelationKind {
  return store.relations?.[pairKey(a, b)]?.kind ?? 'neutral';
}
/**
 * Whether two clans are allied.
 *
 * @param store - The org store.
 * @param a - One clan's id.
 * @param b - The other's.
 * @returns Whether they are.
 */
export const areAllied = (store: OrgStoreData, a: string, b: string): boolean => relationKind(store, a, b) === 'ally';
/**
 * Whether two clans are rivals.
 *
 * @param store - The org store.
 * @param a - One clan's id.
 * @param b - The other's.
 * @returns Whether they are.
 */
export const areRivals = (store: OrgStoreData, a: string, b: string): boolean => relationKind(store, a, b) === 'rival';

/**
 * Shift the standing between two clans and re-derive the relation kind. Hysteresis keeps a forged
 * bond/feud from flickering at the threshold. Returns the new kind iff it CHANGED (so the caller can
 * announce "forged an alliance" / "became rivals"), else null. Deterministic — no RNG.
 *
 * @param store - The org store.
 * @param a - One clan's id.
 * @param b - The other's.
 * @param delta - How far the standing moves.
 * @param tick - The current tick.
 * @returns The new kind if it changed, else null.
 */
export function adjustStanding(store: OrgStoreData, a: string, b: string, delta: number, tick: number): OrgRelationKind | null {
  if (a === b) return null;
  if (!store.relations) store.relations = {};
  const key = pairKey(a, b);
  const rel = store.relations[key] ?? { standing: 0, kind: 'neutral' as OrgRelationKind, since: tick };
  rel.standing = Math.max(-1, Math.min(1, rel.standing + delta));
  const prev = rel.kind;
  if (rel.kind === 'ally' && rel.standing < ALLY_AT - HYSTERESIS) rel.kind = 'neutral';
  else if (rel.kind === 'rival' && rel.standing > RIVAL_AT + HYSTERESIS) rel.kind = 'neutral';
  if (rel.kind === 'neutral') {
    if (rel.standing >= ALLY_AT) rel.kind = 'ally';
    else if (rel.standing <= RIVAL_AT) rel.kind = 'rival';
  }
  if (rel.kind !== prev) rel.since = tick;
  store.relations[key] = rel;
  return rel.kind !== prev ? rel.kind : null;
}

// ── Vassalage (M31): a weak clan submits to a dominant one — tribute for survival ──
/**
 * The clan a clan is vassal to, if any.
 *
 * @param store - The org store.
 * @param id - The clan's id.
 * @returns The lord's id, or undefined.
 */
export const lordOf = (store: OrgStoreData, id: string): string | undefined => store.byId[id]?.lord;
/**
 * Whether a clan is a vassal.
 *
 * @param store - The org store.
 * @param id - The clan's id.
 * @returns Whether it is.
 */
export const isVassal = (store: OrgStoreData, id: string): boolean => !!store.byId[id]?.lord;
/**
 * The living vassals of a clan.
 *
 * @param store - The org store.
 * @param id - The lord's id.
 * @returns The vassals' ids.
 */
export function vassalsOf(store: OrgStoreData, id: string): string[] {
  return Object.keys(store.byId).filter(k => store.byId[k].lord === id && !store.byId[k].extinct);
}
/**
 * Two clans are bound in one realm (lord↔vassal, or co-vassals of the same lord) → they do not war.
 *
 * @param store - The org store.
 * @param a - One clan's id.
 * @param b - The other's.
 * @returns Whether they are.
 */
export function inSameRealm(store: OrgStoreData, a: string, b: string): boolean {
  if (a === b) return true;
  const la = store.byId[a]?.lord, lb = store.byId[b]?.lord;
  return la === b || lb === a || (la !== undefined && la === lb);
}
/**
 * Make one clan the vassal of another.
 *
 * @param store - The org store.
 * @param vassalId - The clan that submits.
 * @param lordId - The clan it submits to.
 * @param tick - When it submits.
 */
export function submitAsVassal(store: OrgStoreData, vassalId: string, lordId: string, tick: number): void {
  const v = store.byId[vassalId];
  if (!v || v.id === lordId) return;
  v.lord = lordId;
  v.vassalSince = tick;
}
/**
 * Free a clan's vassals when their lord falls (a realm dissolves on its overlord's death).
 *
 * @param store - The org store.
 * @param lordId - The fallen lord's id.
 */
export function releaseVassals(store: OrgStoreData, lordId: string): void {
  for (const k of Object.keys(store.byId)) if (store.byId[k].lord === lordId) { store.byId[k].lord = undefined; store.byId[k].vassalSince = undefined; }
}

/**
 * Create an empty org store.
 *
 * @returns The store.
 */
export function createOrgStore(): OrgStoreData {
  return { byId: {}, created: 0, lastEvolveTick: 0, wars: [], warLog: [], everKnown: [], lost: [] };
}

/**
 * Whether two clans are at war.
 *
 * @param store - The org store.
 * @param a - One clan's id.
 * @param b - The other's.
 * @returns Whether they are.
 */
export function areAtWar(store: OrgStoreData, a: string, b: string): boolean {
  return (store.wars ?? []).some(w => (w.a === a && w.b === b) || (w.a === b && w.b === a));
}
/**
 * Start a war between two clans, unless they are already at war.
 *
 * @param store - The org store.
 * @param a - One clan's id.
 * @param b - The other's.
 * @param tick - When it starts.
 */
export function declareWar(store: OrgStoreData, a: string, b: string, tick: number): void {
  if (!store.wars) store.wars = [];
  if (!areAtWar(store, a, b)) store.wars.push({ a, b, since: tick });
}
/**
 * End the war between two clans, if there is one.
 *
 * @param store - The org store.
 * @param a - One clan's id.
 * @param b - The other's.
 */
export function endWar(store: OrgStoreData, a: string, b: string): void {
  store.wars = (store.wars ?? []).filter(w => !((w.a === a && w.b === b) || (w.a === b && w.b === a)));
}

/**
 * The world's org store, if it has one.
 *
 * @param world - The world.
 * @returns The store, or undefined.
 */
export function getOrgStore(world: World): OrgStoreData | undefined {
  const ents = world.query(C_ORGSTORE);
  return ents.length ? world.getComponent<OrgStoreData>(ents[0], C_ORGSTORE) : undefined;
}
/**
 * Look a tribe up by id.
 *
 * @param store - The org store.
 * @param id - The tribe's id.
 * @returns The tribe, or undefined.
 */
export function getOrg(store: OrgStoreData, id: string): Organization | undefined {
  return store.byId[id];
}

/**
 * How many techs with a given effect tag a tribe has unlocked (0 if no tribe / none) — the
 * tribe-wide bonus level for arms/medicine/farming/tools/industry/research (M17/M25).
 *
 * @param store - The org store, if there is one.
 * @param orgId - The tribe's id, if the agent has one.
 * @param tag - The effect tag.
 * @returns The count.
 */
export function effectOf(store: OrgStoreData | undefined, orgId: string | undefined, tag: string): number {
  return (orgId && store && store.byId[orgId]?.effects?.[tag]) || 0;
}

/**
 * The highest level of an effect tag across all living tribes — for town-wide infrastructure
 * (e.g. industry boosting every business, M25), where the most advanced tribe sets the base.
 *
 * @param store - The org store, if there is one.
 * @param tag - The effect tag.
 * @returns The level.
 */
export function maxEffect(store: OrgStoreData | undefined, tag: string): number {
  if (!store) return 0;
  let m = 0;
  for (const o of Object.values(store.byId)) if (!o.extinct) m = Math.max(m, o.effects?.[tag] ?? 0);
  return m;
}

/**
 * A hue-spaced colour, never red. Golden-angle steps from a green base, nudged clear of the
 * red band ([344,360]∪[0,16]). `orgColor` makes it an hsl() string the renderer can use.
 *
 * @param index - The tribe's founding order.
 * @returns The hue, in degrees.
 */
export function orgHue(index: number): number {
  let h = (140 + index * 137.508) % 360;
  if (h < 16) h += 26; else if (h > 344) h -= 26;
  return Math.round(h);
}
/**
 * A tribe's colour, as CSS `hsl()`, from its founding order.
 *
 * @param index - The tribe's founding order.
 * @returns The colour.
 */
export const orgColor = (index: number): string => `hsl(${orgHue(index)}, 55%, 60%)`;

/**
 * The government a tribe's values imply (emergent from values, D26).
 *
 * @param v - The tribe's values.
 * @returns The government's name.
 */
export function governmentOf(v: Values): string {
  if (v.martial > 0.6) return 'chiefdom';        // a warband under a strong chief
  if (v.traditional > 0.65) return 'theocracy';   // bound to the old rites
  if (v.communal > 0.6) return 'council';         // shared rule by a council
  if (v.open > 0.65) return 'meritocracy';        // the able rise
  return 'gerontocracy';                          // rule of the eldest
}

/**
 * The bare clan word members carry as a surname — the name without its " clan" suffix
 * (so "Rkkharur clan" → "Rkkharur"). M20: a clan IS the family line.
 *
 * @param name - The clan's name.
 * @returns The clan word.
 */
export function clanWordOf(name: string): string {
  return name.replace(/\s+clan$/i, '').trim() || name;
}

/**
 * Form a new tribe.
 *
 * @param store - The org store.
 * @param name - The tribe's name.
 * @param values - Its values.
 * @param cohesion - How tightly it holds together, 0 to 1.
 * @param tick - When it forms.
 * @returns The tribe's id.
 */
export function createOrg(store: OrgStoreData, name: string, values: Values, cohesion: number, tick: number): string {
  const id = `org.${store.created}`;
  store.byId[id] = {
    id, name, surname: clanWordOf(name), color: orgColor(store.created), government: governmentOf(values),
    values: { ...values }, leader: null, cohesion: clamp01(cohesion), founded: tick,
    research: 0, techs: [],
  };
  store.created++;
  return id;
}

/**
 * Fork a daughter tribe on schism: copy the parent, nudge its values (so its government may
 * diverge), give it a fresh colour + descent link, and make it a tighter new faction.
 *
 * @param store - The org store.
 * @param parentId - The tribe that splits.
 * @param name - The daughter's name.
 * @param tick - When it splits.
 * @param nudge - How far its values move from the parent's.
 * @param rng - The seeded random source.
 * @returns The daughter's id.
 */
export function forkOrg(store: OrgStoreData, parentId: string, name: string, tick: number, nudge: number, rng: RNG): string {
  const parent = store.byId[parentId];
  const v: Values = { ...parent.values };
  for (const k of AXES) v[k] = clamp01(v[k] + (rng() * 2 - 1) * nudge);
  const id = `${parentId}.d${tick}`;
  store.byId[id] = {
    id, name, surname: clanWordOf(name), color: orgColor(store.created), government: governmentOf(v),
    values: v, leader: null, cohesion: clamp01(parent.cohesion + 0.1), founded: tick, parent: parentId,
    research: 0, techs: [...(parent.techs ?? [])], tier: parent.tier ?? 1,   // the faction keeps what the tribe knew (M17)
    effects: { ...(parent.effects ?? {}) },
  };
  store.created++;
  return id;
}

/**
 * Bound the store: once there are more than `cap` tribes, drop the oldest extinct ones
 * (their descent is summarised by their surviving daughters). Living tribes are never pruned.
 *
 * @param store - The org store.
 * @param cap - The most tribes to keep.
 */
export function pruneOrgs(store: OrgStoreData, cap: number): void {
  const ids = Object.keys(store.byId);
  if (ids.length <= cap) return;
  const extinct = ids.filter(id => store.byId[id].extinct)
    .sort((a, b) => (store.byId[a].diedTick ?? 0) - (store.byId[b].diedTick ?? 0));
  for (const id of extinct) {
    if (Object.keys(store.byId).length <= cap) break;
    delete store.byId[id];
  }
}
