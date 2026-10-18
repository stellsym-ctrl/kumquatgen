# The Kumquat Generation — working rules

A browser 2D social simulation. Six villagers on one island, a relationship
engine that generates the drama, and a shared pool players exile villagers
into and adopt from.

## Non-negotiables

1. **The simulation is deterministic.** Fixed timestep (1/60 with an
   accumulator), one seeded PRNG passed explicitly. No `Math.random`, no
   `Date`, no `performance` inside `src/sim` or `src/core` (except `loop.ts`,
   which owns the clock). The daily island, playable share links and the
   trailer pipeline all depend on this. `npm test` enforces it.

2. **No file per character.** Villagers are nine shapes posed by code. A
   villager is a hair name and three colours. Adopted villagers arrive from
   other players' islands as that payload and nothing else — any pipeline
   producing a sprite sheet or a mesh per character breaks The Void.

3. **No engine. three.js draws, and that is all it does.** The simulation is
   plain TypeScript and knows nothing about rendering. `src/render3d` uses
   three.js (pinned, tree-shaken, ~130 KB gz) for the island and the bodies;
   `src/render` stays as the 2D fallback. Vite compiles and bundles; that is
   the whole build. If something seems to need Godot or Unity, it is almost
   certainly a hand-rolled 200 lines instead. Nothing in `src/sim` or
   `src/core` may import three or `src/render3d`, and `npm test` checks.

4. **Payload budget is 2 MB gzipped.** `npm run size` fails the build over it.
   Rendered environment sprites are the line that grows without anyone
   noticing. Every second of mobile load costs double-digit percent of
   arriving traffic, and TikTok traffic is the whole acquisition plan.

5. **Gate information and retries, never the drama.** Ads sell a peek at the
   Burn Book or one more attempt at the medicine trek. The moment the comedy
   feels paywalled, word of mouth stops.

6. **Presentation never draws from the simulation's random stream.** The
   director owns `rng`; anything that renders derives its own with
   `streamFor(seed, label, n)`. Otherwise picking a chat variant advances the
   simulation and adding a seventh line of dialogue rebalances every island.
   `npm test` asserts that building reports leaves relationship state
   identical.

7. **`weight()` on a card generator must be pure.** It runs for every
   generator during selection, so a random draw there makes the stream depend
   on how many generators happen to apply. Use `worstScore()` / `peak()`,
   never `worstPair()` / `highest()`, inside `weight()`.

8. **The world remembers facts, not just grudges.** `world.ts` holds what has
   been built and what is in effect. A generator that produces a thing must
   check whether it already exists — otherwise the same cabana gets built
   three times and a "three-day cleanse" is announced five days running.

9. **Personality is the interpersonal circumplex.** Two axes read off the
   source diagram — warmth and intensity — plus effort, which the diagram
   does not carry. A villager is the centroid of two traits plus TENSION, the
   distance between them: same quadrant = coherent, opposite corners =
   contradicts themselves. `volatility`, `attention`, `loyalty` and `effort`
   are DERIVED from that and keep their old names so the director, the cards
   and the economy read them unchanged. Never hand-author a derived axis.
10. **Coordinates are data, not taste.** `traits.json` holds digitised
   positions. Moving one is a balance change: re-run `npm run economy` and
   `npm run concentration` before committing it.
11. **Warmth matches, intensity opposes.** Two loud villagers clash whatever
   their warmth; one loud and one quiet spark. Two restrained villagers work
   steadily and generate nothing to watch. That is the tradeoff the player is
   managing.

12. **The morning assignment is where relationships cost food.** Six villagers,
   five sectors, one forced co-location. A sector holding a hostile pair
   produces 35%. If you are tempted to make the feud penalty milder, check
   `npm run economy -- 250 12 greedy` against `smart` first: the gap between
   them IS the decision the player is making.

13. **Measure whether a trigger can fire before building its payload.** Three
   mechanics in this project were dead on arrival and nobody noticed: the
   production link (no production existed), the hostile-sector penalty (nobody
   shared a sector), and bonding (no pair ever reached soulmate). Each was
   found by instrumenting the trigger, not by reading the code.
14. **Memory weight is signed.** Negative is a grievance, positive is
   gratitude. A live memory of either sign blocks drift. If you plant a
   negative memory for an event, ask whether the other party owes a positive
   one.

## Content rules

- Flavour text is ~400 hand-curated templates with slots resolving against
  the Burn Book, not thousands of generated lines. Use an LLM to draft 20
  candidates per slot offline, then keep three. Curation is the work.
- Trait display names live in `src/content/traits.json` and are expected to
  age. Never rename a trait **id**; axes are permanent.
- **Templates must survive any name.** Villagers are named by the player, so
  no template may assume gender, length or spelling. No `he/she/him/her`;
  use the name again or singular *they*. Avoid possessives where you can and
  use `possessive()` where you cannot — "Chris'" is a typo to most readers.
  Assume a name is up to 14 characters and may be two words.
- **The daily island uses the canonical cast.** Shared comparison only works
  if everyone's island has the same six names. Player names apply to personal
  islands. See `src/sim/names.ts`.
- Keep romance fade-to-black and the drama social rather than sexual. This
  protects both the store rating and ad demand.

## Running it

The simulation harnesses need **no dependencies at all** — Node 22 strips the
types natively:

```
node --experimental-strip-types tools/simrun.ts 8 42 random "six,friend,names"
npm run sim / npm run cast / npm run economy
```

Two consequences to respect:
- Relative imports carry explicit `.ts` extensions, and JSON imports carry
  `with { type: 'json' }`. Strip-only mode requires both.
- **No constructor parameter properties** (`constructor(private x: T)`) and no
  enums or namespaces anywhere in `src/`. Strip-only mode cannot transform
  them and the harness dies at import time. Write the fields out.

- **Quote the player policy with every balance number.** The same build
  produced 40% soulmates and 1.2 hostile pairs under a skilled player and 4%
  and 2.5 under a random one. A figure without its policy is not a figure.
- **Warmth and hostility must move independently.** If raising one lowers the
  other, the island is averaging when it should be polarizing. The guard is
  the depth gap between the worst pair and the third-worst: under ~25 means
  shallow feuds everywhere, which is a failure the project has already shipped
  and reverted once.
- **Playing well must not produce a calmer island.** Skill buys stakes, not
  peace. Any change that makes the skilled player's run quieter than the
  careless player's is backwards for the product.

- **Measure on random casts, not only the canonical six.** The daily island
  is one hand-picked set of personalities, so `randomCast()` is what
  describes the game. They agree on every axis once the right fields are
  read, but check rather than assume — that is what `randomCast()` is for,
  and the harnesses all take a cast argument.

- **Damage and credit must concentrate, or they wash out.** Spread evenly
  across the cast, warmth made weather, feuds made mush, and humiliation made
  nothing — the same failure three separate times (D20, D21, D27). Anything
  that distributes an effect over many targets needs a mechanism that keeps
  choosing the same one.
- **Two opposing flows of similar size are always knife-edged.** When a
  system needs both a fall and a recovery, give them different timescales:
  an event against a streak, not a trickle against a trickle (D29).

- **Standing is earned by cost borne for others, never by being impressive.**
  That line is what makes "well liked" mean something different from
  "useful" or "spectacular", and it is the only reason the acclaim channel
  does not collapse back into the effort axis.

- **A drifting mean is a residual, not a leak. Correct it, do not balance
  it.** Standing's respect flows run at 1.02 : 1 and the mean rode that 2%
  upward all game. Hand-tuning the flows to cancel works until the next
  content change; a proportional controller on the mean holds forever. How
  fast one reputation fades and where the island's centre sits are two
  separate questions and need two separate mechanisms.
- **Any constant compared against standing assumes a zero centre.** Before
  RECENTRE the island mean sat near 25, which was a hidden subsidy inside
  every threshold measured against it — the trek-willingness bar silently
  depended on it and survival fell 13 points when it went away.

- **An equilibrium that depends on run length is not an equilibrium.** Stress
  ramped +4 a day, the Burn Book held exactly as many entries as there are
  edges, and any memory blocked drift completely. All three looked stable at
  twelve days and broke at twenty. Anything that accumulates needs a setpoint
  or a cap, not a per-day delta that happens to look right.
- **The island is twenty days.** Harnesses and tests default to it. A balance
  figure taken at twelve describes a game nobody plays.
- **The population is 4 to 8 and none of those may be a dead configuration.**
  Seclusion, exile, death and an arriving newcomer all move it. Two things
  must scale with the cast and did not: the COSTS of a card (a trek sent
  three of four villagers into the forest) and the land's carrying capacity
  (every extra villager ate 3 and harvested 3.6, so a bigger island was
  simply an easier one). Anything sized against "six" is a bug waiting.
- **Co-location is pigeonhole arithmetic, so the sectors close as the island
  shrinks.** `openSectors(population)` keeps more villagers than sectors at
  every size. And `needs` is a GUARD on opening a sector, never a planner
  that fills them: at exactly six the minimums total six, so planning
  placed the whole cast deterministically and took the player's decision
  away along with most of the co-location.

- **Five hostile pairs is the intended texture, not a failure.** What matters
  is that the player can name the one that is the story. Rank feuds by
  accumulated grievance in the Burn Book, never by affinity: affinity is
  clamped at -100, a fifth of all pairs end pressed against it, and the
  affinity gap between the worst feud and the third-worst is ~15 points
  where the grievance gap is ~110.
- **Before concluding a signal is absent, check you are reading the right
  field.** A whole pass was spent trying to make feuds distinguishable by
  tuning the simulation. They already were. The game was reporting the
  clamped number, and named the right feud 52% of the time.

- **`Ctx.cast` is who is in camp, not who is on the island.** A card is a
  situation that happens in the camp, so the safe roster is the default and
  `Ctx.roster` is the opt-in for things about the whole island (standing,
  lineage, the arcs). Filtering inside the casting selectors alone was not
  enough: generators build supporting casts straight off the list, and an
  absent villager still appeared in 12 of 40 cards.
- **A damping window and a presentation window are different windows.**
  Card repetition was damped by 0.3 two cards back, which is right across
  days — a grudge should be able to resurface the day after next — but a
  day is three cards the player reads together, and 7.6% of them served
  the same kind twice. The sickness card is titled "<name> is sick"
  whatever the state behind it, so the identical headline appeared twice
  in one evening. Tune a repetition rule against the span the player
  perceives as one unit, not the span the state machine uses.

- **A filter has to sit where the data is read, not where it is used.**
  Twice now a villager who should have been uncastable was cast anyway:
  once absent, once four days old. Both times the exclusion lived in the
  casting selectors and the generator went around them — `grudge` builds
  from the Burn Book directly, so it never consults a cast list at all.
  The exclusion has to be upstream of every reader: keep children out of
  the systems that write memories in the first place, rather than
  remembering to exclude them at each of seventeen generators.

- **A child is not a social actor.** Drift, jealousy, standing, acclaim
  and recentre run on `adults`, which is not the same list as `present` —
  an adult who is away still drifts, because a secluded villager's
  relationships decaying is the whole reason coming back is urgent.

- **`away` is derived from the threads, never stored.** One source of truth
  for who is not in camp, so it cannot fall out of step. A missing villager
  still eats the stockpile — nobody has noticed — and somebody who walked
  out does not, which makes the drain quietly stopping its own tell.
- **A new primitive must be inert.** Adding `threads.ts` moved no balance
  number at any population: that is the test that it has not accidentally
  become a mechanic.

- **One stand-in player, in `tools/player.ts`.** Copies of it drifted across
  five harnesses and six tests: one never answered a crisis so its islands
  died whatever the assignment, and another never gambled on a spectacle, so
  survival had been measured by an easier hand than the social numbers.
- **A card with an obvious best answer is not a card.** Check whether the
  dominance is in the card or in the stand-in player before tuning either.
  Four times now it was the player: the spectacle, the search party, the
  leaver, and the knife. And not every choice is a rations decision — the
  knife is a values one, so a good player hands it over and the reckoning
  is a consequence of bad play that `careless` is the right harness for.
- **Rank a feud by grievance weight, never by affinity — in every place.**
  Affinity is clamped at -100 and 81% of twenty-day islands bottom out
  there. It could not tell the defining feud from a bad week (D39) and it
  could not set the knife's lethal bar either (D48).

- **The Void code is the only input from a stranger.** `decodeTraveller`
  never throws, never guesses, and never repairs a trait it does not know.
  Names go through `normalizeName` at the border; weights, counts and
  lineage are clamped; an unknown version fails cleanly rather than
  decoding into something plausible and wrong. It has a fuzz test and it
  keeps it.
- **Carried grievances are flavour with no mechanical weight, on purpose.**
  A grudge about somebody on another island cannot move a relationship —
  there is nobody here to hold it against — which is exactly why a
  stranger's text is safe to let near it.
- **The daily island is the same six people with their personalities
  redrawn each day** (`dailyCast(seed)`). Each slot has a home quadrant it
  is usually drawn from, so Marcus is recognisably Marcus and the days he
  is drawn from next door are the joke — which only lands because there is
  a usual Marcus to be surprised about. Seeded, so it is still the same
  island for everybody playing today.
- **Both traits wander, not just the second.** Anchoring the first one gave
  a villager's core a component they could never be without — a costume
  rather than a personality.

## The 3D renderer

- **A body is sculpted from the payload, never loaded.** `sculpt()` turns a
  `Figure` (look + build, both derived from what a villager already carries)
  into one skinned mesh: a signed distance field of anatomy blended with a
  smooth minimum, meshed with surface nets. Accessories and iris colour come
  from a hash of the payload, so they cost nothing in The Void.
- **Sculpting runs off the main thread and is cached by payload.** About
  0.4 s a body; an arriving newcomer must never hitch the island. The
  sculptor and its worker never import three.js (`bind.ts` carries the
  skeleton as plain numbers), which keeps the worker at ~14 KB.
- **Two levels of detail, chosen by the camera.** `stage` (~31k triangles
  a body) for the island, `close` (~2.5x) for cutscenes and model sheets.
  Triangles are the phone's real budget, not bytes.
- **The renderer is deterministic too.** No `Math.random` anywhere under
  `src/render*`: placement draws from `streamFor(seed, label)`, blinks from
  the villager id, time from the frame the caller passes in. The trailer
  pipeline renders the same seed to the same frames.
- **The 2D stage is the fallback, not a museum.** No WebGL, `?r=2d`, or a
  device that cannot hold 30 fps falls back to it. Both stages implement
  `StageLike`, and both read the same blocking (`src/render/blocking.ts`):
  where people stand is a decision about the story, made once.

`npm install` is only needed for `tsc`, `vite` and `three`. Install on the machine you
are running on — `node_modules` holds platform-native binaries and cannot be
shared between a Mac and a Linux container.

## Rhythm

Add one system at a time, and open the build on a real phone after every
pass. Most real bugs here are visual and will not show up in a test.
- **A headline scored as an absence rewards doing nothing.** "Fewest feuds"
  crowned the kind stand-in, who starves 94% of islands. Score the presence
  of the good thing (friendships), sum it over the run so that ending early
  costs by itself, and count the bad thing at a discount (D50).
- **Away has to say whether it eats.** A new arc that takes villagers out of
  camp is also an economy change: the cove pair were off work and still
  eating, and survival fell six points before anybody looked at food (D51).
- **A population gate counts who LEAVES.** "Six or more" means nothing to a
  card that removes two. Gate on what is left after the card plays.
- **Every input to the simulation is a logged decision.** The leaderboard
  replays each run on the server (D56), so an action that changes sim state
  and does not go through the `Recorder` makes every run that uses it fail
  replay. The redo (D58) works by editing the log, not the Director.
