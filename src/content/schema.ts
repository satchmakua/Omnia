// Schema-as-type: define the runtime validator once with Zod and derive the
// TypeScript type from it (CONTENT_AND_DATA Rule 1). `.strict()` makes unknown
// fields a hard error, so a typo like `siez:` fails loudly at load time.
import { z } from 'zod';

const Range = z.object({ min: z.number(), max: z.number() }).strict();

// ── Species ───────────────────────────────────────────────────────────────────
export const SpeciesSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  lifespanYears: Range,                       // core data; used by aging in M4
  size: z.enum(['small', 'medium', 'large']),
  spawnWeight: z.number().positive().default(1),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'must be a #rrggbb hex colour'),
  tags: z.array(z.string()).default([]),
  needs: z.object({
    hunger: z.number().positive(),
    energy: z.number().positive(),
  }).strict(),
  magicAptitudeChance: z.number().min(0).max(1).default(0),  // reserved for M3
  language: z.string().min(1),   // id of the tongue this folk are named from (M7); resolved at spawn
  // Per-species ability-score modifiers (M13), applied on top of a rolled 3d6. Optional —
  // species without it are unmodified. e.g. a dwarf might be { con: 2, dex: -1 }.
  abilityMods: z.object({
    str: z.number(), dex: z.number(), con: z.number(), int: z.number(), wis: z.number(), cha: z.number(),
  }).partial().default({}),
}).strict();

/** A species, as content declares it (validated by `SpeciesSchema`). */
export type Species = z.infer<typeof SpeciesSchema>;

// ── Capability ────────────────────────────────────────────────────────────────
// Every capability shares one shape: invoke → prerequisites → cost → effect
// (MAGIC_AND_TECHNOLOGY.md). Traditions differ only in their gates and costs:
// technology is common (no aptitude); magic requires innate aptitude and mana.
export const CapabilitySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  tradition: z.enum(['technology', 'magic']),
  prerequisites: z.object({
    aptitude: z.boolean().default(false),   // magic: only agents with innate aptitude
  }).strict().default({}),
  cost: z.object({
    mana: z.number().min(0).default(0),      // magic cost
    energy: z.number().min(0).default(0),    // physical exertion
  }).strict().default({}),
  effects: z.array(z.string()).min(1),       // effect tags; code must implement each
  power: z.number().default(0),
}).strict();

/** A capability, as content declares it (validated by `CapabilitySchema`). */
export type Capability = z.infer<typeof CapabilitySchema>;

// ── Flora ─────────────────────────────────────────────────────────────────────
// Plants/fungi: grow toward maturity, optionally spread, foraged for food.
export const FloraSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'must be a #rrggbb hex colour'),
  growthPerDay: z.number().positive(),     // maturity gained per in-sim day
  edibleAt: z.number().min(0).max(1).default(0.5),  // maturity needed to forage
  foodYield: z.number().positive(),        // hunger restored when foraged ripe
  spreadChancePerDay: z.number().min(0).max(1).default(0),  // chance to seed a neighbour
}).strict();

/** A plant or fungus species, as content declares it (validated by `FloraSchema`). */
export type Flora = z.infer<typeof FloraSchema>;

// ── Fauna ─────────────────────────────────────────────────────────────────────
// Instinct-only light agents (no LLM, ever). Graze flora, breed, starve.
export const FaunaSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'must be a #rrggbb hex colour'),
  size: z.enum(['small', 'medium', 'large']),
  diet: z.enum(['grazer', 'predator']).default('grazer'),  // grazers eat flora; predators hunt grazers
  hungerDecayPerDay: z.number().positive(),
  breedThreshold: z.number().min(0).max(1).default(0.7),  // hunger above which it may breed
  breedCooldownDays: z.number().min(0).default(1),
}).strict();

/** An animal species, as content declares it (validated by `FaunaSchema`). */
export type Fauna = z.infer<typeof FaunaSchema>;

// ── Resource ──────────────────────────────────────────────────────────────────
// Extractable world nodes (timber, ore, ...). Renewable ones regrow; finite
// ones deplete permanently. Extraction itself arrives with the economy (M3).
export const ResourceSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'must be a #rrggbb hex colour'),
  renewable: z.boolean().default(true),
  regenPerDay: z.number().min(0).default(0),  // only meaningful when renewable
}).strict();

/** A resource type, as content declares it (validated by `ResourceSchema`). */
export type Resource = z.infer<typeof ResourceSchema>;

// ── Profession ────────────────────────────────────────────────────────────────
// A job an agent can hold. Businesses are spawned per profession; agents earn the
// profession's wage while working. (Skill/aptitude gating arrives with the
// Capability system, M3 part 2.)
export const ProfessionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  dailyWage: z.number().positive(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'must be a #rrggbb hex colour'),
  maxEmployeesPerBusiness: z.number().int().positive().default(4),
  requiresAptitude: z.boolean().default(false),  // magical professions hire only the aptitude-gifted
  gathers: z.string().optional(),                // resource id this profession harvests (e.g. "ore")
  producesFood: z.boolean().default(false),      // a food producer — its workforce supplies the staple market (M15)
  fishery: z.boolean().default(false),           // a coastal fishing trade (M24) — placed by water; its food is the fish it catches
  tends: z.boolean().default(false),             // a care trade (M30) — a healer's house; its workforce tends the afflicted
}).strict();

/** A profession, as content declares it (validated by `ProfessionSchema`). */
export type Profession = z.infer<typeof ProfessionSchema>;

// ── Biome ─────────────────────────────────────────────────────────────────────
// Spawn tables reference flora/fauna/resource ids; the loader cross-checks them
// against those registries at startup (fail loud on a dangling reference).
const SpawnEntry = z.object({
  id: z.string().min(1),
  weight: z.number().positive(),
}).strict();

export const BiomeSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  climate: z.string().min(1),
  terrain: z.string().min(1),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'must be a #rrggbb hex colour'),
  passable: z.boolean().default(true),
  genWeight: z.number().positive().default(1),  // relative frequency at world-gen
  flora: z.array(SpawnEntry).default([]),
  fauna: z.array(SpawnEntry).default([]),
  resources: z.array(SpawnEntry).default([]),
}).strict();

/** A biome, as content declares it (validated by `BiomeSchema`). */
export type Biome = z.infer<typeof BiomeSchema>;
/** One entry of a biome's spawn table. */
export type SpawnTableEntry = z.infer<typeof SpawnEntry>;

// ── Language ──────────────────────────────────────────────────────────────────
// A seed language (CULTURE_AND_LANGUAGE.md, M7): a phoneme inventory, the syllable
// shapes that combine them (C=consonant, V=vowel), the patterns names follow, and a
// per-era sound-change rate. Words/names are generated on demand from these rules +
// a seed and regenerate identically — we never store whole lexicons (D12).
export const LanguageSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  phonemes: z.object({
    consonants: z.array(z.string().min(1)).min(1),
    vowels: z.array(z.string().min(1)).min(1),
  }).strict(),
  syllableShapes: z.array(z.string().regex(/^[CV]+$/, 'syllable shape must be C/V letters only')).min(1),
  namePatterns: z.object({
    personal: z.array(z.string().min(1)).min(1),  // tokens: {syl}; other chars are literals
    family: z.array(z.string().min(1)).min(1),
  }).strict(),
  soundChangeRate: z.number().min(0).max(1).default(0.1),  // per era; higher = faster drift (M7 slice 3)
}).strict();

/** A seed language, as content declares it (validated by `LanguageSchema`). */
export type Language = z.infer<typeof LanguageSchema>;

// ── Culture ───────────────────────────────────────────────────────────────────
// A seed culture (CULTURE_AND_LANGUAGE.md, M7): positions on a handful of value
// axes (each 0..1, the field naming the "high" pole), practices, the tongue it
// speaks, and a cohesion (resistance to drift, slice 3). Cultures are shared objects
// agents merely reference — and their values **causally bias behaviour** (D26).
export const CultureSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  language: z.string().min(1),   // the tongue this culture speaks
  values: z.object({
    communal: z.number().min(0).max(1).default(0.5),     // communal ↔ individual
    martial: z.number().min(0).max(1).default(0.5),      // martial ↔ mercantile
    traditional: z.number().min(0).max(1).default(0.5),  // traditional ↔ innovative
    open: z.number().min(0).max(1).default(0.5),         // open ↔ insular
  }).strict(),
  practices: z.array(z.string()).default([]),
  cohesion: z.number().min(0).max(1).default(0.5),       // resistance to value drift (M7 slice 3)
}).strict();

/** A seed culture, as content declares it (validated by `CultureSchema`). */
export type Culture = z.infer<typeof CultureSchema>;
/** A culture's positions on the value axes, each 0 to 1. */
export type CultureValues = Culture['values'];

// A technology node (M17) — one rung on the ladder organizations climb by research. Data
// declares the node (tier/era/cost/prerequisites + optional effect tags); the ResearchSystem
// implements *how* it is climbed, and code implements what each effect tag does.
export const TechSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  tier: z.number().int().min(1).max(7),    // 1 tribal … 7 sci-fi
  era: z.string().min(1),                  // display label for the tier (e.g. "Iron Age")
  cost: z.number().positive(),             // research points to unlock
  prerequisites: z.array(z.string()).default([]),   // tech ids that must be known first
  effects: z.array(z.string()).default([]),// code-side effect tags (wired in a later slice)
  blurb: z.string().default(''),
}).strict();

/** A technology node, as content declares it (validated by `TechSchema`). */
export type Tech = z.infer<typeof TechSchema>;

// ── World event (M19) ──────────────────────────────────────────────────────────
// A thing that *happens* to the world — a bountiful harvest, a festival, a famine,
// a ghost. Data declares the event (when it can fire, how notable it is, which
// code-side effect it triggers, what to write in the feed/Chronicle); the
// EventSystem implements *how* events are scheduled, and code implements what each
// `effect` tag actually does (the data/behaviour boundary, D9). Adding a new event
// is data-only as long as its effect tag already has an implementation.
export const WorldEventSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  category: z.enum(['fortune', 'seasonal', 'disaster', 'paranormal']).default('fortune'),
  chancePerDay: z.number().min(0).max(1),   // deterministic scheduled trigger (rolled once a day)
  importance: z.number().min(0).max(1).default(0.6),  // ≥ chronicle threshold → a legend; below → feed only
  effect: z.string().min(1),                // code-side effect tag (src/event/effects.ts)
  message: z.string().min(1),               // the line shown in the feed / Chronicle when it fires
  minPopulation: z.number().int().min(0).default(0),  // a simple trigger guard (won't fire below this many folk)
  season: z.enum(['Spring', 'Summer', 'Autumn', 'Winter']).optional(),  // restrict to a season (M19 seasons slice)
}).strict();

/** A world event, as content declares it (validated by `WorldEventSchema`). */
export type WorldEvent = z.infer<typeof WorldEventSchema>;

// ── Good (M23) ──────────────────────────────────────────────────────────────────
// A crafted item — the OUTPUT of a recipe (planks, tools, blades, …). Materials (the raw
// resource ids) are the inputs; goods are what crafting makes of them. `value` is gold worth
// (for trade, slice 3); `category` lets later slices give a class of good a mechanical effect
// (weapon/armour → combat). Carried in the same `Inventory` bag as materials.
export const GoodSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  category: z.enum(['ware', 'tool', 'weapon', 'armour']).default('ware'),
  value: z.number().min(0).default(1),
  power: z.number().min(0).default(0),   // combat bonus when equipped (weapon → damage, armour → soak) (M23 s3)
}).strict();

/** A crafted good, as content declares it (validated by `GoodSchema`). */
export type Good = z.infer<typeof GoodSchema>;

// ── Recipe (M23) ────────────────────────────────────────────────────────────────
// A crafting recipe: a profession turns carried materials/goods (`inputs`) into a `output`
// good, gated by the crafter's skill. Data declares the recipe; the CraftSystem implements
// *how* it is crafted (consume inputs → produce output → grow skill, learn-by-doing).
export const RecipeSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  profession: z.string().min(1),                              // the profession that crafts this
  inputs: z.record(z.string().min(1), z.number().positive()), // material/good id → quantity consumed
  output: z.string().min(1),                                  // good id produced
  outputQty: z.number().positive().default(1),
  minSkill: z.number().min(0).default(0),                     // craft skill required to attempt it
  skillGain: z.number().min(0).default(0.1),                  // skill gained per craft (learn-by-doing)
}).strict();

/** A crafting recipe, as content declares it (validated by `RecipeSchema`). */
export type Recipe = z.infer<typeof RecipeSchema>;

// ── Wonder (M20 s3b) ────────────────────────────────────────────────────────────
// A town-scale mega-project — a great monument, the space elevator — unlocked by reaching a
// tech tier and raised by the town's collective effort over years. Data declares the wonder
// (its tech gate + the effort to build it); the WonderSystem implements *how* it's raised.
export const WonderSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  minTier: z.number().int().min(1).max(7),  // tech tier a clan must reach to begin it
  cost: z.number().positive(),              // build-effort (town workforce-days) to complete
  blurb: z.string().default(''),
}).strict();

/** A wonder, as content declares it (validated by `WonderSchema`). */
export type Wonder = z.infer<typeof WonderSchema>;

// ── Monster / special agent (M21) ───────────────────────────────────────────────
// A rare, special creature — a dragon, a vampire, an alien, the restless dead. Data declares
// the creature (its icon, its disposition, its fighting stats, how often it appears); the
// SpecialAgentSystem implements *how* it roams and menaces (or haunts) the folk.
export const MonsterSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  icon: z.enum(['monster', 'dragon', 'undead', 'vampire', 'ghost', 'alien', 'kraken']),
  behavior: z.enum(['predator', 'haunt']).default('predator'),  // predator: hunts folk; haunt: eerie, no blood
  aquatic: z.boolean().default(false),   // a sea-beast (M24): spawns in & stays in water, menacing the coast
  str: z.number().default(13),
  dex: z.number().default(10),
  con: z.number().default(13),
  ferocity: z.number().positive().default(1.3),
  spawnChancePerDay: z.number().min(0).max(1),
  despawnDays: z.number().positive().default(12),  // it leaves (or fades) after this long if not slain
}).strict();

/** A monster or special agent, as content declares it (validated by `MonsterSchema`). */
export type Monster = z.infer<typeof MonsterSchema>;

// ── Magic school (M26) ────────────────────────────────────────────────────────
// A discipline a mage practises — a ladder of named spells unlocked by growing mastery
// (MAGIC_AND_TECHNOLOGY.md). Content declares the school (its signature effect + its spells);
// the MagicSystem implements *how* each effect tag is cast on a neighbour, and the loader
// boundary-checks every `signature`/`effect` against src/magic/effects.ts (the data/behaviour
// boundary, D9) — so adding a school is data-only as long as its effects already exist in code.
export const SpellSchema = z.object({
  name: z.string().min(1),
  mastery: z.number().min(1),      // mastery level at which this spell is learned
  effect: z.string().min(1),       // a spell-effect tag; code must implement it (effects.ts)
}).strict();

/** One spell of a magic school (validated by `SpellSchema`). */
export type MageSpell = z.infer<typeof SpellSchema>;

export const MagicSchoolSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  blurb: z.string().default(''),
  signature: z.string().min(1),    // the school's active effect (the spell it casts on others)
  spells: z.array(SpellSchema).min(1),
}).strict();

/** A magic school, as content declares it (validated by `MagicSchoolSchema`). */
export type MagicSchool = z.infer<typeof MagicSchoolSchema>;

// ── Building (M21) ──────────────────────────────────────────────────────────────
// A civic building the town raises — some are mere landmarks (a hall, a well), others
// have a real **function** over the folk nearby: an infirmary heals the sick, a tavern
// lifts spirits, a watch-house keeps the peace. Data declares the building (its icon, the
// effect it radiates and how far/strong); the CivicSystem implements *how* each effect tag
// works (the data/behaviour boundary, D9) — so adding a new building is data-only as long
// as its effect already has an implementation.
export const BuildingSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  kind: z.string().min(1),                        // a stable category tag (hall/well/infirmary/…)
  icon: z.enum(['civic', 'infirmary', 'tavern', 'watch', 'market', 'workshop']).default('civic'),
  effect: z.enum(['none', 'heal', 'cheer', 'ward', 'trade', 'hone']).default('none'),  // what it radiates to nearby folk
  radius: z.number().int().positive().default(5), // how many tiles its presence reaches
  magnitude: z.number().min(0).max(1).default(0.15),  // strength of the effect (per day, or as a factor for 'ward')
  minPopulation: z.number().int().min(0).default(0),  // the town raises it once it grows this big (0 = a founding landmark)
}).strict();

/** A civic building, as content declares it (validated by `BuildingSchema`). */
export type Building = z.infer<typeof BuildingSchema>;

// ── Herbal remedy (M30 s2) ────────────────────────────────────────────────────
// A treatment a healer applies to ease an affliction. Content declares *what cures what*: the
// medicinal herb it's brewed from (a flora id), the affliction kind it treats, and how potent it
// is. The TreatmentSystem implements the cure (the data/behaviour boundary, D9); the loader checks
// the herb is a real flora and that the named affliction is actually *treatable* (not a permanent
// disability). A remedy works only where its herb grows — so healing is tied to the world's ecology.
export const RemedySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  blurb: z.string().default(''),
  herb: z.string().min(1),                            // the flora (by id) it is brewed / poulticed from
  treats: z.string().min(1),                          // the affliction kind it cures (checked treatable in the loader)
  potency: z.number().min(0).max(1).default(0.15),    // per-day chance it contributes toward a cure when the afflicted is tended
}).strict();

/** A herbal remedy, as content declares it (validated by `RemedySchema`). */
export type Remedy = z.infer<typeof RemedySchema>;

// ── God-mode power (M27 s2) ───────────────────────────────────────────────────
// A divine power the player may invoke (God Mode, D30/D54). Content declares the roster
// (name, the code-side `effect` tag, what it targets, its default magnitude, and cost/cooldown
// limits); src/sim/powers.ts implements what each `effect` tag does to the world, and the loader
// boundary-checks every `effect` against it (the data/behaviour boundary, D9) — so adding a power
// is data-only as long as its effect already has an implementation. A power is applied as a
// recorded `Intervention`, so the run still replays exactly (slice 1). The cost/cooldown limits
// are declarative here; the god UI (slice 3) enforces them so a power is a nudge, not a cheat.
export const PowerSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  blurb: z.string().default(''),                          // one-line description for the god UI
  effect: z.string().min(1),                              // code-side tag (src/sim/powers.ts) — boundary-checked
  target: z.enum(['agent', 'world']).default('agent'),    // 'agent' needs a clicked soul; 'world' is town-wide (no target)
  amount: z.number().default(0),                          // default magnitude (e.g. gold bestowed); an Intervention may override
  event: z.string().optional(),                           // for 'summon' effects: the world-event id to fire (M19 pipeline) — ref-checked
  cost: z.number().min(0).default(0),                     // divine-favour cost (UI-enforced, slice 3)
  cooldownDays: z.number().min(0).default(0),             // recharge before it may be used again (UI-enforced, slice 3)
}).strict();

/** A god-mode power, as content declares it (validated by `PowerSchema`). */
export type Power = z.infer<typeof PowerSchema>;

// Maps a top-level content folder to its schema. The loader uses this to pick
// the right validator for each file by its path.
export const FOLDER_SCHEMAS = {
  species: SpeciesSchema,
  capabilities: CapabilitySchema,
  biomes: BiomeSchema,
  flora: FloraSchema,
  fauna: FaunaSchema,
  resources: ResourceSchema,
  professions: ProfessionSchema,
  languages: LanguageSchema,
  cultures: CultureSchema,
  tech: TechSchema,
  events: WorldEventSchema,
  goods: GoodSchema,
  recipes: RecipeSchema,
  wonders: WonderSchema,
  monsters: MonsterSchema,
  buildings: BuildingSchema,
  magic: MagicSchoolSchema,
  powers: PowerSchema,
  remedies: RemedySchema,
} as const;

/** A top-level content folder's name. */
export type ContentFolder = keyof typeof FOLDER_SCHEMAS;
