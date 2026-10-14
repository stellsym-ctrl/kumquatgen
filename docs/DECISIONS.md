# Decision log

Each entry: what was decided, and the one thing that would reverse it.

## D1 — No game engine; TypeScript to a 2D canvas
Godot was the starting assumption. The game has no scenes, sprites, physics or
camera rig an engine would supply. Godot's web export carries ~6 MB of engine
WASM before any game code, is limited to the Compatibility renderer (no WebGPU
yet), and has hosting friction around the COOP/COEP headers threaded builds
need. **Reverses if:** the game becomes a native store title and web stops
being the acquisition channel.

## D2 — Canvas, not SVG
SVG prototypes hit a ceiling. Canvas carries graded skies, animated water with
specular glints, parallax tinting, light shafts and hour-dependent shadows
without a node count that stalls on a phone. **Reverses if:** nothing; SVG was
tested and lost.

## D3 — Characters are code rigs, never files
Required by The Void: adopted villagers do not exist until another player's
game invents them. Any per-character sprite sheet or mesh makes the central
multiplayer feature impossible. **Reverses if:** The Void is cut, which it
should not be — it is the only reason to open the app tomorrow.

## D4 — Deterministic simulation from the first commit
Buys playable share links, the daily island and frame-exact trailer capture.
Cheap now, painful to retrofit. **Reverses if:** never.

## D5 — 3D is for environments only, baked to 2D
Environments are finite (5 locations, ~20 structures) and worth modelling in
Blender, rendered from one fixed camera to flat PNGs. **Reverses if:** the
sprite budget blows past 700 KB packed.

## D6 — Hybrid monetization, not ads alone
Rewarded video at ~$3–6 blended eCPM will pay for hosting, not for time. The
case rests on a remove-ads purchase and cosmetics, with the web build acting
as marketing. **Reverses if:** share rate per session exceeds ~10%, which
would make pure ad scale plausible.

## D7 — Food is produced by people, not by cards
Measured 600 runs: the old economy had no production at all, every ration came
from a card side effect, and the net was negative under every strategy — 0%
survival, with the *kindest* player dying fastest (day 4.1) and the cruellest
living longest (day 9.5). The game punished the behaviour it is about.
Production now depends on effort, stress and whether a sector holds a hostile
pair, so the relationship engine drives the economy rather than decorating it.
Survival after: smart 87%, random 54%, harsh 13% (deaths), kind 3% (starvation).
**Reverses if:** never; a social sim whose economy ignores the social state has
no loop. Retune the constants in `economy.ts` and `COST` in `cards.ts`, not the
structure. Re-measure with `npx tsx tools/economy.ts 300 12`.

## D8 — Simulation and presentation have separate random streams
A playtest showed no feuds for eight days on seed 42; the same seed with the
report not consuming rng crossed hostile on day 7. The report was handed the
director's stream, so rendering advanced the simulation. Both runs were
"deterministic", but content edits were silently balance changes. Streams are
now derived per purpose with `streamFor(seed, label, n)`.
**Reverses if:** never. The regression test is in `determinism.test.mjs`.

## D9 — Feelings drift, grievances do not
The Burn Book decayed but affinity never did, so twelve days of negatives made
every pair hostile regardless of play and one real feud was indistinguishable
from four shallow ones. A pair with no live memory between them now drifts
toward neutral at a rate set by the holder's loyalty. A pair that keeps
refreshing its memories never drifts, which is what keeps one feud sharp while
background noise washes out. **Reverses if:** never.

## D10 — Repair is linear; escalation is not
Damage against someone already resented (below -25) is amplified up to 1.6x.
Repair is never amplified. A relationship past roughly -70 is effectively
unrecoverable, which makes **exile to The Void the mechanical answer to a dead
relationship** rather than endless mediation. This pushes The Void earlier in
the roadmap: without it a ruined pair has no exit.
**Reverses if:** playtests show players feel trapped rather than decisive.

## D11 — Counterparts are drawn to existing history
Measured: anchor roles were already concentrated (the lowest-effort villager
asks for cover 82% of the time) but counterparts were near-random (36/36/21),
so a different person covered each time and no pair accumulated. Counterpart
selection now weights trait fit and entanglement in one exponent. Top pair's
share of pairings went 28% to 45% against a 7% uniform baseline, with the card
mix unchanged. **Reverses if:** the card mix ever skews past ~30% on one kind.

## D12 — The trek is loyalty-weighted, not a threshold
A hard affinity cut put nearly every relationship within a few points of it:
survival swung from 97% to 45% on a 4-point change. Willingness is now
`affinity + loyalty * 25 > 0`. Sensitivity across +/-5 on that coefficient is
now ~1 point. **Reverses if:** never; a knife-edge constant is a bug.

## D13 — Personality is the interpersonal circumplex
Replaced 12 hand-authored traits on four independent axes with 93 traits
digitised from the source diagram on two axes (warmth, intensity) plus a
hand-authored effort scalar. The four behaviour axes survive as derived
values under their old names, so nothing downstream changed.

The reason is TENSION — the distance between a villager's two traits. Four
independent axes cannot express self-contradiction: averaging +0.9 and -0.9
effort just produced a mediocre worker. Opposite-corner pairings (The
Two-Face, The Sleeper) are now a distinct, playable kind of person.
**Reverses if:** never. The 2x2 is a better model and it comes with 8x the
content.

## D14 — Opening relationships come from chemistry, not noise
`friction()` and `spark()` previously fed only the setup preview, so the
chemistry read promised something the simulation never honoured. Day one is
now seeded from the circumplex: villagers who grate start further apart.
Side effect: feuds form on day 5 with a 3-day slope instead of day 3 with a
2-day cliff, because the island starts where it should rather than at random.
**Reverses if:** never.

## D15 — The morning assignment is the other half of the daily loop
Measured: the hostile-sector production penalty had never once fired. Villager
`home` was set at setup and never moved, so no two villagers ever shared
ground, and D7's whole point — that the relationship engine should drive the
economy — was inert.

Six villagers into five sectors forces one co-location by arithmetic. Sectors
carry a yield multiplier, a soft capacity and a minimum crew, so crowding the
good ground is worth doing and the player has to decide whether to put their
two best workers together when those two cannot stand each other.

Feud halts went 0% of days to 13-20% under greedy assignment, and a policy that
separates hostile pairs cuts that back to 4-5% while raising survival
(random 23% -> 40%). Assignments persist until changed, so an untouched
morning costs the player nothing.
**Reverses if:** never; without it the relationship state has no economic
consequence at all.

## D16 — Co-location feeds card casting
Villagers sharing a sector are likelier to be cast together, closing the loop:
put two people in the same field, they are cast together, they fight, the feud
deepens, the harvest suffers. Keeping enemies apart is therefore a real
strategy with a real cost in yield. Feuds now form on day 4.3 with a 3.1-day
slope, from day 3.3 on a 2.2-day cliff before any of this work.

## D17 — The ledger carries both signs
Measured before building anything on bonding: SOULMATE was reached in 0% of
300 runs, BONDED in 3%, and the best pair on an island DECLINED from 17 to 4
over the first five days. Three systems all pushed one way — drift pulled both
directions toward zero, escalation amplified only negatives, and the Burn Book
only stored grievances, so a live grudge blocked drift while a friendship
eroded. Nothing in the game could get better.

Memory weight is now signed. Gratitude is planted alongside grievance when a
favour lands, and a sector that harvests well without a feud warms everyone in
it (`BOND_RATE`), damped by how close the pair already are so that becoming
friendly is easy and becoming soulmates is earned.

After: BONDED 48%, SOULMATE 15%. Hostile pairs at end fell 4.2 -> 2.5, which
is the 1-2 target three earlier rounds of work failed to reach — it turned out
to need a way UP, not a better way down.
**Reverses if:** never. This was the third dead mechanic found by measuring a
trigger before building its payload, after production and co-location.

## D18 — Assignment is now a yield lever more than a feud lever
Part A made feuds rarer, so avoiding hostile co-location matters less: smart
and greedy assignment now survive within a point of each other (81% vs 81%),
while spread collapses to 43%. The morning still decides the game, but the
decision is mostly "crowd the good ground" and only sometimes "keep those two
apart". **Revisit if** feud frequency rises again.

## Open
- Is the player an unseen force or an avatar walking the island? Side-scrolling
  navigation makes them a seventh person, which cuts against the experiment framing.
- How many sector structures? Twenty is the current count and the only
  hand-authored art in the game.
