// The CODE side of the data/behaviour boundary for MAGIC (CONTENT_AND_DATA Rule 2, D9),
// mirroring src/capability/effects.ts (capabilities) and src/event/effects.ts (world events).
// Content (content/magic/*.yaml) declares which spell-effect *tag* a school's signature and each
// of its spells produces; the MagicSystem implements what each tag actually does when cast on a
// neighbour. Declaring a tag in YAML with no implementation here is a load-time error (loader.ts).
//
// M26 slice 1 ships the four effects the MagicSystem already implements; slice 2 (wards/curses/
// weather/summons) adds a tag here + a MagicSystem branch + the content that uses it.

export const SPELL_EFFECTS = [
  'bolt',     // strike a marauding beast beside the mage (a battle-mage earns the slaying)
  'heal',     // mend the most-wounded neighbour
  'inspire',  // hearten a downcast neighbour
  'sustain',  // conjure a meal for a hungry neighbour
  'ward',     // shield an endangered ally with temporary combat soak (M26 s2)
  'curse',    // hex a marauding beast, sapping its blows (M26 s2)
  'summon',   // conjure a temporary guardian creature that smites beasts (M26 s2b)
  'weather',  // call a quickening rain that ripens nearby flora (M26 s2b)
  'enchant',  // imbue a neighbour's equipped weapon/armour — a lasting magic item (M26 s3)
] as const;

/** One spell-effect tag the MagicSystem implements. */
export type SpellEffect = (typeof SPELL_EFFECTS)[number];

const KNOWN = new Set<string>(SPELL_EFFECTS);

/**
 * Whether a spell-effect tag has code behind it (content naming an unknown tag fails to load).
 *
 * @param tag - The tag.
 * @returns Whether it is known.
 */
export function isKnownSpellEffect(tag: string): boolean {
  return KNOWN.has(tag);
}
