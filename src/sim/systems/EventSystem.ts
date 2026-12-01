// The world-event pipeline (M19 slice 1, D9). Once a day it rolls each authored
// event (content/events/*.yaml): if its trigger guards pass (a population floor,
// optionally a season) it fires with probability `chancePerDay`. Firing applies a
// code-side effect (src/event/effects.ts — definitions are data, effects are code),
// writes a line to the live feed, and, if notable enough, records a Chronicle legend.
//
// Deterministic: one RNG draw per event per day; effects draw no RNG of their own,
// so a given seed replays identically. This is the spine seasons, disasters, and the
// paranormal (later M19 slices) all hang off — they're just more event content.
import type { World } from '../ecs.ts';
import { C_CLOCK, C_AGENT } from '../components.ts';
import type { Clock } from '../components.ts';
import type { SimConfig } from '../config.ts';
import { calendarOf } from '../config.ts';
import type { RNG } from '../rng.ts';
import type { Content } from '../../content/loader.ts';
import { fireWorldEvent } from '../../event/effects.ts';
import { getStoryteller, updateDirector, eventChanceMultiplier } from '../../event/director.ts';

/**
 * Roll each authored world event once a day, and fire those that pass their guards.
 *
 * @param world - The world.
 * @param cfg - The simulation's settings.
 * @param rng - The seeded random source.
 * @param content - The loaded content.
 */
export function runEventSystem(world: World, cfg: SimConfig, rng: RNG, content: Content): void {
  const clockEnts = world.query(C_CLOCK);
  if (!clockEnts.length) return;
  const clock = world.getComponent<Clock>(clockEnts[0], C_CLOCK)!;
  if (clock.tick === 0 || clock.tick % cfg.ticksPerDay !== 0) return;   // once per day

  const events = content.events.all();   // deterministic (sorted by id)
  if (events.length === 0) return;

  const population = world.query(C_AGENT).length;
  const season = calendarOf(clock.tick, cfg).season;

  // The Storyteller (M32): read the world's health into a `calm` signal, then bias each event's
  // chance by it — a placid world earns calamity, a reeling one earns fortune. Pure-read & no RNG of
  // its own (it only scales the threshold of the roll the loop already makes), so replay still holds.
  const story = getStoryteller(world);
  const calm = story ? updateDirector(world, cfg, story, clock.tick, population) : 0.5;

  for (const ev of events) {
    // Trigger guards (the "triggered" half of scheduled+triggered): a population floor,
    // and an optional season restriction. Roll AFTER the guards so a gated-out event
    // consumes no RNG — keeps the trajectory clean when guards exclude it.
    if (population < ev.minPopulation) continue;
    if (ev.season && ev.season !== season) continue;
    const chance = story ? ev.chancePerDay * eventChanceMultiplier(ev.category, calm, story) : ev.chancePerDay;
    if (rng() >= chance) continue;

    fireWorldEvent(world, cfg, rng, ev, clock.tick);   // run effect → feed → Chronicle (shared with god-summon, M27)
    if (story && (ev.category === 'disaster' || ev.category === 'paranormal')) story.lastDramaTick = clock.tick;
  }
}
