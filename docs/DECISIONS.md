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

## D19 — The game was two games, and skill bought the boring one
`tools/bonds.ts` (new) measures the warm half the way `concentration.ts`
measures the cold half. The first run of it showed the "sustained-3 at 2%"
figure in D17's follow-up was measured under a player who picks at random:

                              random player   skilled player
      soulmate held 3 days         4%             40%
      median peak affinity        56              98
      hostile pairs at end         2.5             1.2
      deepest feud               -87             -70

Same code, same seeds. The difference is whether crises get answered. For a
game whose share layer is screenshots of people falling out, playing well
must not produce a calmer island. **Every balance number in this project is
now quoted with the player policy that produced it.**

## D20 — Warmth is budgeted and directional, not broadcast
Six of fifteen pairs warmed every day: +32 affinity of island inflow against
a grudge card's -15 on one edge. Each villager now has one day's attachment
and spends it by softmax over whoever they already like (`ATTACH_SHARPNESS`),
awarded one way, so the two sides of a relationship can differ. A crew of
three produces one couple instead of three fond acquaintances.

Top pair's share of the island's warmth 20% -> 34%; median peak 98 -> 85.
**Reverses if** one-sided attachment turns out to read as a bug to players
rather than as a story.

## D21 — Jealousy, and the floor under teamwork
Two changes, because the first alone did nothing.

Jealousy (`src/sim/jealousy.ts`): a pair past BONDED costs everyone outside
it, concentrated on the one bystander with the strongest prior claim, and
aimed more at the rival than at the person they wanted — so the feud it
creates is between two people who are not even the couple. It plants a
memory heavy enough for the grudge card to cast from, because the nightly
nudge is a trickle and trickles wash out; jealousy is the cause, the card is
the delivery.

That still left feuds pinned at ~2.0 hostile pairs no matter what was tuned.
The clamp was the teamwork floor: warmth was awarded to anyone above HOSTILE,
so a pair sitting at -44 kept bonding over a good harvest and got pushed back
up. Below `TEAMWORK_FLOOR` a shared shift now grinds instead (`CHAFE_RATE`).

That one line moved hostile pairs at end 2.0 -> 3.2 and the deepest feud to
-91, and — the point — made the two dials independent: `BOND_RATE` 9 -> 21
afterwards took bonded runs 34% -> 64% while hostile pairs stayed at 3.0-3.3.
The island polarizes instead of averaging. **Reverses if** the depth gap
between the worst pair and the third-worst falls under ~25, which is the
shallow-feuds-everywhere failure of D17 returning.

## D22 — A bond is a fact; it needs both sides, not both at 90
`src/sim/bonds.ts` records who paired off and when, with hysteresis: formed
at SOULMATE, survives down to BONDED, so one bad day is not a break-up.

The trigger is `BOND_DAYS = 2`, not 3, and SOULMATE stays at 90. Held three
days fires in 15% of well-played runs — close enough to the dead triggers
this project has already found three times. Two days fires in 27%. Lowering
SOULMATE would have got there too and was rejected: 90 should keep meaning
the ceiling.

Qualifying needs both sides above BONDED and their mean at SOULMATE, not the
minimum at SOULMATE. Directional warmth leaves the island's best pair about
20 points apart for most of a run (faster side 90, slower side 74), so a
minimum rule was really demanding both sides hit 90, and no couple became
official before day 10 of 12 whatever was tuned. A floor on the quieter side
still rules out one-sided infatuation.

## D23 — Twelve days is short for the romance arc
Everything above is measured at 12 days, where a couple settles on day 9.8
and 6% of runs see a break-up. The same build at 20 days: 71% of runs produce
a settled couple, 18% see a break-up, hostile pairs at end 3.3, depth gap 31.
The system is healthy; the run is short. **Closed by D34:** the island is twenty days.

## D24 — Chemistry sets the clock, not just the destination
`tempo(a, b)` in traits.ts multiplies a pair's warm gain, and `initialRelations`
gained a quartic spark term so a pair with real chemistry can start halfway
there. Spark decides whether a romance happens and how hot it starts; volume
(mean intensity) decides how fast. Mixing the two gave every romance one
speed, because the pairs with chemistry were also the pairs with noise.

Daily cast, 60 days: couples now settle anywhere from day 5 to day 37
(median 12), against a near-deterministic day 10 before. Across random casts
the fast end reaches day 3.

**Not yet the asked-for 2 to 60.** Two separate blockers, neither of them the
romance curve: the daily island is one fixed cast, so its arc can only ever be
as wide as events make it; and the slow tail dies to D25 rather than arriving
late. Softening the approach damping (exponent 1.6 -> 0.8) was tried and moves
the distribution almost not at all while costing 6 points of depth gap.

## D25 — CLOSED by D40. The evidence was the clamped field.
(Original entry kept below for the record.)

## D25 (original) — The setup rules permit an island with no warm anchor
`randomCast()` is new, because every balance figure in this project had been
measured on the one hand-picked canonical six. Across random valid casts the
engine degrades badly, and it is the cast rather than the run length:

                    hostile pairs at end    depth gap
      daily  12d            2.5                31
      daily  60d            3.6                29
      random 12d            4.5                18
      random 60d            5.5                10

Depth gap 10 is the shallow-feuds-everywhere failure of D17, which this
project has now reverted once. `validateSetup` allows three Hostile plus
three Crazy with nothing warm on the island, and such a cast has no mediator,
no bonding, and nothing to concentrate a feud against.

**Open:** either setup grows a "needs an anchor" rule (at least one villager
above some warmth), or The Void constrains what it hands out, or both — a
hard rule for adoption and a warning for a player picking their own. Until
this is settled, no balance number measured on the daily cast should be
assumed to hold for a personal island.

## D26 — Respect was a trait readout in a social fact's clothing
Measured before designing: respect moves on 100% of cards, by about 2.24
points of standing, and separates the cast cleanly. The problem was subtler
than a dead field. It only ever went UP — island mean 26 -> 39 over twelve
days, never once falling — and its final ordering correlated with the effort
axis at r = 1.00, because `initialRelations` seeded it at `10 + 45 * effort`
and no card movement could overcome that.

`src/sim/standing.ts` makes standing a derived read (mean respect pointed at
a villager) with bands at ESTEEMED 55, DIMINISHED 0, DISGRACED -35. Seeding
dropped to `10 + 20 * effort`. Standing drifts toward DIMINISHED rather than
toward the island mean, because drifting everyone toward the mean is
mean-preserving: it compressed the spread and left the inflation untouched.

Island mean now 16 -> 8 across twelve days, and the within-run correlation
with effort is 0.44. Your island's pecking order is decided by what happened
on it.

## D27 — Humiliation is one event on every edge at once
The thing affinity cannot express: not two people falling out, but one person
and everyone else. Witnesses are the whole cast, with whoever shared the
sector weighted at 1 and everyone else at HEARSAY 0.45 — scoped to the sector
alone the average audience was 1.5 people and nobody was ever disgraced.
People who like you absorb some of it (GRACE), which means the unpopular get
no mercy with no special case for it.

Two cards. `spectacle` is a gamble whose odds are readable off the roster;
its rations were -2 against 0 for refusing, which made letting it happen
strictly dominated and a stockpile-protecting player suppressed every one, so
the win now pays +7. `exposure` humiliates on BOTH branches — let it be said
and the subject falls, shut it down and the teller does — so the player picks
a victim rather than avoiding one.

Exposure picks its subject weighted toward whoever is already down. Picked
uniformly it spread 3.8 humiliations a run almost evenly across all six
villagers, about -7 each, which drift then walked back: the same scatter
failure as D21's feuds and D20's warmth. Three times now.

Disgrace in 33% of runs over 24 days. **Reverses if** it starts crowding the
feud content: the two standing cards are 27% of the mix, over the 25% ceiling.

## D28 — Low standing gates mechanics, not just what gets said
Taken deliberately against CLAUDE.md's "gate information, not drama", because
a villager nobody will follow has to actually cost something or exile is a
mood rather than an answer. DISGRACE_PENALTY cuts output to 45%, ramping in
from CONTEMPT -15 rather than from zero — ramping from zero meant a merely
unpopular villager, and 97% of runs end with someone below zero, lost a
quarter of their output with none of it reading as a story.

Standing buys trek willingness too (`+ standing * 0.35`), which is the safety
valve: a nastier island has fewer people willing to walk through the night,
and deaths rose sharply before this existed. It is also what a well-regarded
villager gets in return for having earned it.

## D29 — Redemption is a streak, and it does not fully work yet
Six attempts, and the honest state is partial.

The spiral is exact: disgrace cuts output, recovery needed a surplus, so the
penalty prevented its own cure. Fixed by judging the work before the island's
contempt discounted it (`Yield.potential`) and against the villager's OWN
trait baseline (`Yield.expected`) rather than the island average — the
villager the island turns on is usually the low-effort one, who cleared an
island-average bar on 11% of days.

Paid daily, recovery and humiliation were two flows of similar size netting
against each other, which is always knife-edged: strong enough to climb back
meant disgrace fell from 26% of runs to 3%, and rare enough to allow disgrace
meant nobody ever climbed. It is now a lump payment on REDEMPTION_DAYS = 3
consecutive solid days, mirroring BOND_DAYS, which puts the way back on the
assignment screen where the player can reach it. A day they never got to work
does not break the streak — low-standing villagers were not working at all on
38% of their days.

Where it landed: 15% of disgraced villagers climb 20+ points off their trough.
**None, in any run at any length, ever climbs back above zero.** The gate was
35-55%, so this misses badly. The remaining options are a shallower hole
(DISGRACED nearer zero, or smaller humiliations), a bigger payout, or
accepting that exile is the answer to disgrace and that the arc is a partial
clawback rather than a rehabilitation. **Resolved in D30: accepted.** Exile is the answer to
disgrace and the arc is a partial clawback, not a rehabilitation. Acclaim
then raised full recovery to 14% and partial to 39% without being designed
for it, which is a better outcome than the accepted one.

## D30 — Acclaim: cherished and well liked, earned by cost borne for others
The top of the scale was as unused as the bottom had been: 6% of runs reached
the single band above zero, mean peak 36. Standing could collapse and not
rise.

`acclaim()` mirrors `humiliate()` on one principle, and the principle is what
separates being well liked from being impressive: **standing is earned by
cost borne for others.** The trek, the mediation, the covered shift, the
grudge dropped in public. Pulling off a stunt is not acclaim — the spectacle
card pays its winner in respect directly and less of it, because the island
can be impressed by someone it does not love.

The mirror of GRACE is SPITE: a friend is kind about your failure, an enemy
is grudging about your kindness.

Bands are now CHERISHED 72, WELL_LIKED 45, DIMINISHED 0, DISGRACED -35.
Rates settled at ACCLAIM_RATE 30 against HUMILIATION_RATE 44 — acclaim fires
on roughly twice as many options, so the per-event rate has to be lower, and
raising humiliation to 44 was what restored disgrace to its band after
acclaim had cut it to 19%. Same lesson as D21: both channels strong, so the
scale polarizes rather than averaging.

24 days, skilled player, 500 runs:

      well liked (>=45) reached    68% of runs
      cherished  (>=72) reached    21%
      disgraced  (<=-35)           32%
      ...climbing back above 0     14%
      ...climbing 20+ off trough   39%
      rank r vs effort             0.32 within a run
      island mean standing         17 -> 25 over 24 days

**The unplanned result:** acclaim fixed the redemption problem D29 had
accepted. A written-off villager cannot produce a surplus — that was the
spiral — but they can still carry someone's shift or walk the trek. Full
recovery went from 0% in every run at every length to 14%, and partial
clawback from 15% to 39%, which is inside the original gate. The way back out
of disgrace is not working harder. It is doing something for somebody else.

## D31 — Standing is worth something to the group, both ways
`MORALE_LIFT`: a villager at WELL_LIKED or above raises the output of whoever
works beside them, scaling to CHERISHED. Not their own output — the mirror of
a feud halting a sector, and the reason being well liked is a thing the player
manages rather than a number that goes up.

It made `autoAssign('smart')` out of date: crowding well-liked villagers onto
the best ground wastes them, and smart stopped beating naive spreading
outright (72% against 73%). Smart now places them first and spreads them,
and weights sectors by whether someone well liked is already there. At
n=1000: smart 73%, greedy 72%, spread 67%.

The sectors test was asserting a six-point difference on 120 seeds, which
cannot resolve it either way; raised to 400 with a margin.

## D32 — The island's centre of gravity is corrected, not balanced
Standing's mean drifted 17 -> 25 over 24 days. Decomposing the respect flow
first was what made the fix obvious, because the flows turned out not to be
the problem:

      respect up        +294,454      (sickness acclaim 38% of all gains)
      respect down      -288,433      (exposure humiliation 47% of losses)
      ratio                1.02 : 1
      net                 +0.06 per edge per day

The mean was the *residual* of two very large opposing flows. Hand-balancing
a residual is the knife edge that already broke the redemption curve in D29:
zeroed today, it returns the moment any card's numbers change.

So two things that had been tangled are now separate. `STANDING_DRIFT` is how
fast ONE reputation fades, pulling each edge toward DIMINISHED, preserving
everyone's relative order. `RECENTRE` is a proportional controller on the
island's centre: take back a quarter of the excess each night. It converges
without overshoot whatever the cards do, and because the same number comes
off every edge, no rank and no gap between any two villagers changes.

It is also the better fiction. On an island of six, being well regarded is
relative to the other five; if everybody has been heroic, the bar moves.

Mean now pins at 4 from day six through day sixty, and the band rates at 24
and 60 days are identical — the system reached a steady state instead of
drifting.

## D33 — Pinning the mean invalidated every constant measured against it
Not a side effect worth burying: the old mean of ~25 had been acting as a
hidden subsidy, and two systems were silently relying on it.

The bands were absolute numbers floating on a moving centre. Recalibrated
against the distribution the engine actually produces (peak high p85 = 58,
peak low p30 = -49): CHERISHED 56, WELL_LIKED 32, DISGRACED -48, CONTEMPT
-20. Now that the centre holds, an absolute threshold is a relative one.

Trek willingness compared `affinity + loyalty * 25 + standing * 0.35` against
12. With a mean of 25, the standing term was worth about nine free points to
everybody; once the centre held that subsidy vanished, deaths rose and
survival fell to 65%. The bar is now 6 and survival is 78%.

**Any constant compared against standing must assume a zero centre.** In
CLAUDE.md.

## D34 — The island is twenty days, and three constants were secretly twelve
Three systems had independently said twelve days was too short: romance
settled on day 10 of 12, disgrace landed around day 10 with no time to claw
back, and every standing band read better at 24. Children cannot have a
childhood inside twelve days at all.

Moving the target to twenty surfaced three length-dependent bugs. None was a
difficulty problem; all three were constants that happened to look like
equilibria at twelve days.

**Stress was a ramp, not an equilibrium.** `+4` a day for anyone working hard
and `-5` for everyone else. A high-effort villager reached about 48 by day
twelve and pinned at 100 by day twenty, sitting at permanent illness risk.
Now it settles toward a setpoint (`STRESS_FLOOR` 14, `STRESS_SPAN` 38,
`STRESS_PULL` 0.3), which is length-independent.

**The Burn Book was full from day three.** `MAX_MEMORIES` was 30 and six
villagers have exactly 30 directed edges, so two thirds of a twenty-day run
was played at capacity. Raised to 60. And `remember()` evicted the OLDEST
memory, so the island's defining grudge could be pushed off the end by a
routine teamwork credit — it now evicts the most trivial one instead. A
ledger should forget trivia, not history.

**Memory blocked drift all-or-nothing.** Any memory at all stopped an edge
drifting, so a teamwork credit of weight 3 pinned a pair as firmly as a
grudge of -40. Now `MEMORY_GRIP` makes it proportional.

`DEATH_CLOCK` went 4 -> 7, and not only as difficulty: illness is the engine
of the game's two warmest channels — the trek is the largest single source of
affinity gains and 38% of all acclaim — so suppressing crises to survive a
longer run made the island meaner and lonelier, dropping settled couples from
57% of runs to 15% and cherished villagers from 26% to 8%. Crises stay
frequent; dying of one got rarer.

Twenty days, skilled player: survival 66%, and the assignment policies
separate properly again (smart 66%, greedy 57%, spread 48%). At twelve the
rebalanced economy is a cakewalk for every policy — 96/96/94 — so the sectors
test now runs at twenty, and so do the harness defaults.

## D35 — CLOSED by D39. The metric was reading the clamped field.
After D34:

      hostile pairs at end    5.2   (want 2.5-3.5)
      depth gap               15    (want >= 25)
      settled couples         32%
      survival, skilled       66%

Negative channels accumulate without bound over a long run while the positive
ones are bounded by construction: teamwork has `TEAMWORK_CEILING` and a
diminishing approach curve, acclaim has headroom damping, and affinity
escalation amplifies grievances while repair stays linear. Over twelve days
that asymmetry has no time to express. Over twenty it does, and the island
ends with four or five shallow feuds — the D17/D21/D27 scatter failure
arriving by a fourth route, this time through run length.

Swept `MEMORY_GRIP` across 18/32/50/80: the best reachable depth gap is 19,
and buying it costs bonds and survival. So this is not a dial.

The likely shape of the fix, by analogy with what worked before: the cold
channel needs the same bounds the warm one has — a floor under chafe the way
`TEAMWORK_CEILING` caps warmth, and a cap on how much of the island one
villager's grievances can occupy. **Measure before building, and note that
D25 is the same finding from the other direction** — random casts hit this at
twelve days, the canonical cast hits it at twenty.

## D36 — Population goes to eight; the story threads are the next content
Decided up front so the refactors happen once.

**Up to eight villagers.** Seclusion and the arriving newcomer change the
population mid-run, and six is load-bearing in four places: six villagers
over five sectors is *the* arithmetic that forces co-location (CLAUDE.md
rule), the ledger is sized against thirty directed edges, standing is a mean
over exactly five others with RECENTRE assuming it, and validateSetup's
quadrant caps assume six slots. Eight leaves room for children in Part C
without doing this twice.

**Four story threads**, in build order: the missing villager (smallest,
cleanest, proves the primitive), seclusion, the newcomer and the return vote,
then the knife. They need a new primitive first — `src/sim/threads.ts`,
an arc ledger — because every card in the game so far resolves in a single
tap and three of these four are multi-day arcs with persistent state and a
pending resolution. It has to live in the deterministic state, not the UI,
or `?capture` and the daily seed cannot replay a story.

**Seclusion cannot fire before day 6**, and only when the trigger genuinely
holds: standing below DIMINISHED (they left because the island turned on
them) or at CHERISHED with high attention (they left because they think they
are above it). Same mechanic, opposite causes, and the island reads the two
completely differently. There has to be a relationship worth leaving before
leaving means anything.

## D37 — The knife: near-miss by default, lethal at the extreme
A concealed knife resolves as a confrontation and an injury — the aggressor
is disgraced beyond recovery and the group exiles them — EXCEPT when
hostility between the two is extreme, where it lands and the villager dies,
ending the run.

Chosen over always-near-miss so the game is neither too easy nor
predictable, and over always-lethal because a death ends the story while an
injury leaves two living villagers, one permanently disgraced, a group that
has to decide what to do about it, and an exile that means something.

Fair rather than cheap because the trigger is state the player is already
shown: the Burn Book names the pair and the number. The threat is legible.

On ad funding, which is what the decision turned on: AdMob puts violence
under its shocking-content restriction but gives gameplay imagery an
explicit exception — it only counts as violent if it depicts torture, sexual
violence, violence against minors, violence against prominent real people,
or violence against groups targeted by systemic discrimination. A stylized
2D stabbing is none of those, so ad eligibility is likely unaffected. IARC
maps this to T/12+ rather than M/16+, and the game already has starvation
and death-by-illness as its two lose states, so the rating line is mostly
already crossed. The binding constraint is on the ART, not the mechanic:
rendering blood crosses into graphic and genuinely costs inventory.

**The lethal threshold must be calibrated after D35, not before.** D35-A
makes the approach to the affinity floor taper, so pairs below -90 get
rarer; a bar set against today's distribution — where 18% of pairs jam
between -100 and -80 — would fire constantly now and never afterwards.

## D38 — No single event ends a relationship, and three fixes that measured zero
The D35 map named three causes. Measuring each in turn, all three were wrong,
and the record of that is worth more than the fix.

**The escalation ramp.** Mapped as the cause: escalation climbed monotonically
to the clamp, a second accelerator pointed at the floor. Rebuilt as a window
peaking at -60 and tapering after. Measured change: 18% of pairs at the floor
became 20%. None.

**A floor under chafe.** Mapped as the mirror of TEAMWORK_CEILING. Measured
chafe's contribution to edges already below -60 first: **exactly 0.00 per
edge-day**, because smart assignment already keeps hostile pairs off the same
sector. The fix was never built; there was nothing to fix.

**The casting selector.** `entanglement()` saturated at -60 and stayed maxed
to the clamp, so the island's deadest pair was permanently its most castable.
Tapered it past the point of no return. Measured change: none. The selector
was never the thing choosing them.

What was actually happening: a failed medicine trek lands -45 on every
refuser, and a refuser is by definition somebody who already hates the
patient. Escalation amplified that to -72. An edge at -40 went to **-97 in a
single tap**, and an edge at -60 straight through the clamp. Three quarters
of the negative scale in one step.

All three mapped fixes were adjusting the slope of a hill that was being
jumped in one leap. `MAX_EFFECT_STEP = 26` caps how far one event may move
one edge — no single thing that happens on this island ends a relationship
outright, because the Burn Book, escalation and drift are supposed to be the
machinery by which one dies. Negatives only: the warm channel already has a
soft ceiling and a diminishing curve, and capping gains throttled the trek's
gratitude and dropped settled couples from 31% of runs to 22%.

      pairs ending -100..-80     20%  ->  17%
      pairs below -90          17.8%  -> 14.6%
      depth gap                   14  ->  18   (want >= 25)
      hostile pairs at end       5.4  ->  5.0  (want 2.5-3.5)
      settled couples             31%  ->  34%
      survival, skilled           66%  ->  64%

**Still short, and the remaining work is a different question than the one I
mapped.** The slope is no longer the problem; the upstream number is. 32% of
all pairs reach HOSTILE at all, and once there they slide at about -0.5 a day
from many small sources rather than one big one. Thinning the floor means
fewer pairs going hostile in the first place, not a gentler decline — which
is a question about how much negative affinity the card set emits in total
over twenty days, and that is measured with `npm run flow`.

The escalation window and the tapered entanglement are kept. Both are
defensible on their own terms and neither costs anything; they are simply not
what was wrong. **Logged in full because "the obvious cause measured zero"
happened three times in one sitting, and the next person to look at the floor
should not re-map the same three things.**

## D39 — Five feuds is the texture; the game was naming the wrong one
Decision from the owner: five hostile pairs at the end is not a failure, it
is what makes the game fun. The 2.5-3.5 target in D21 and D35 was mine and is
withdrawn. What matters is not how many feuds an island has but whether the
player can name the one that is the story.

Measured on that question instead, and the answer reframes the whole D35
effort:

      among an island's hostile pairs, worst vs 3rd-worst
        by affinity (what the game reported)      13 points
        by grievance weight (the Burn Book)      140 points
      top pair's share of all grievance           51%   (uniform over 5 = 20%)
      the two rankings agreed on THE feud         52%

Every island already has a clearly defining feud. Affinity is clamped at
-100 and about a fifth of all pairs end pressed against it, so as a way of
telling feuds apart it is lossy exactly where it matters — and that is the
field `hostilePairs()`, the evening report and the mediation selector were
all reading. The signal was never missing. The readout was lossy.

`hostilePairs()` now returns `{a, b, affinity, grievance}` ranked by
grievance, `Director.feud` names the defining one, the evening report leads
with it, and `worstPair()` sends the mediator to the feud the island is
actually about rather than to whichever pair had the lowest clamped number.

      the game names the pair with the most history   52% -> 100%
      distinct pairs that can be THE feud             15, top one 18% of runs

Mediation targeting the real feud also spread the distribution: the most
common defining feud fell from 28% of runs to 18%, so which story an island
tells got less predictable as a side effect.

**And the gate I had been tuning against was reading the clamped field.** The
depth gap of 18 chased through D35 and D38 is a clamp artifact. The
concentration harness now reports both, labelled, so this does not happen
twice.

## D40 — D25 is closed: random casts were never the problem
D25 logged that random casts collapse into mush, on the evidence of an
affinity depth gap of 10 against the canonical cast's 29. D39 established
that affinity is clamped at -100 and is a lossy way to tell feuds apart, so
that evidence was the same artifact that sent D35 and D38 chasing nothing.

Re-measured on the right field, twenty days, three hundred runs each:

                                  daily    random
      depth gap by grievance        115      108
      top feud's share of grievance 28%      29%
      survival, skilled             76%      73%
      settled couples               50%      45%
      bonded pair ever              99%      89%
      feud AND bond on one island   99%      88%
      standing bands                    identical

Random casts play fine. There is no "needs a warm anchor" rule to write, and
the hard constraint that was going to gate Void adoption is not needed.

The one real residual: about one random cast in nine never produces a bond at
all, against one in a hundred for the hand-picked six. That is arguably
correct — some groups of six simply have no chemistry — and it belongs on the
setup screen as a WARNING rather than as a rule, which `chemistry()` can
already derive since it computes the island's best spark pairing. Folded into
the population work as a one-line addition.

Survival on the canonical cast also rose from 64% to 76% between D38 and
here, because `worstPair()` now sends the mediator to the feud that is
actually costing food.

## D41 — Population 4 to 8, and two things that never scaled with the cast
Seclusion, exile, death and an arriving newcomer all move the population, so
none of 4..8 may be a dead configuration. Unhardcoding six turned up two real
scaling bugs; survival ran **13% at four villagers and 94% at eight** on the
same code.

**Card costs were absolute.** The medicine trek sends a party of three — out
of four villagers. Three quarters of the labour force in the forest for a
day. The party now scales with the cast.

**Every extra villager was net positive.** They eat 3 and harvest about 3.6,
so a bigger island was simply an easier one, which is the wrong shape for a
game where a newcomer arrives mid-run and should be a mixed blessing.
`landFactor` makes the ground a fixed asset — five sectors do not get larger
because more people stand on them. A first attempt used a flat
`capacity/population`, which makes TOTAL output constant while consumption
grows linearly: the eighth villager became a cliff rather than a cost (39%
at capacity 6, 83% at capacity 7, same population). `LAND_ELASTICITY` makes
it sublinear instead.

**Co-location is pigeonhole arithmetic, not a rule** — more villagers than
open sectors means at least one sector holds two, and that is the only place
relationship state touches the harvest. It holds at six into five and more
strongly at eight. It breaks at the LOW end, where four villagers can spread
into four separate sectors, so `openSectors(population)` closes the marginal
ground as the island shrinks.

And a regression worth recording: `needs` became a planner that filled every
sector to its minimum first. At exactly six villagers the minimums total six,
so that placed the entire cast deterministically — the player had no decision
left and co-location collapsed to the single dock pair, taking settled
couples from 50% of runs to 31%. It is now a guard on OPENING a sector, never
a planner.

Also scaled: the memory ledger (`ledgerSize(population)`, since a flat 60
would have brought D34's day-three saturation straight back at eight, where
there are 56 edges), the quadrant cap, and the looks, homes and names tables.

      survival, 20 days, skilled:  n4 64%  n5 89%  n6 76%  n7 76%  n8 67%
      settled couples:             n4 49%  n6 51%  n8 74%
      standing bands:              hold at 4, 6 and 8 unchanged

The standing bands needed no recalibration, which I had expected them to —
`RECENTRE` pins the island mean whatever the population, so the bands travel.

Plus D40's residual: a cast whose best spark is below `NO_ROMANCE` now says
so on the setup screen rather than letting the player find out on day twenty.

## D42 — threads.ts: the arcs that do not resolve in one tap
Every card in the game is self-contained — it fires, the player chooses, the
result applies, it is gone. `World` remembers facts and the Burn Book
remembers grievances, but nothing held an UNFINISHED story, and three of the
four planned story threads are exactly that: a subject, a clock, and a
resolution the player has not reached yet.

`Threads` holds `{id, kind, subject, since, state, deadline?}` as arrays of
plain data, same discipline as `World`, because it has to serialize for saves
and for villagers travelling through The Void. It lives in the deterministic
state rather than the UI: a story that cannot be replayed from the seed
cannot be captured for a trailer and cannot be the same story for two people
playing the same daily island.

Running out of time is a **beat, not a resolution** — `tick()` reports the
arcs whose deadline passed and leaves them open, because what a deadline
costs is the director's decision and often the most interesting one.

**`away` is derived, never stored.** A villager is not in camp because a
thread says so, so there is no second source of truth. Four consumers filter
on it: production, assignment, casting and humiliation witnesses. A missing
villager still eats the stockpile because nobody has noticed they are gone;
somebody who walked out does not, which makes the drain quietly stopping a
tell in its own right.

And the fix that mattered: **`Ctx.cast` now means who is in camp**, with
`Ctx.roster` as the opt-in for the whole island. Filtering inside the casting
selectors was the obvious move and was not enough — generators build their
supporting casts straight off the list, and an absent villager still turned
up in 12 of 40 cards. Inverting the default makes the safe roster the one you
get by accident.

Verified inert: survival 64/76/67 at four, six and eight villagers, settled
couples 50%, cherished 20%, disgraced 52%, hostile pairs 4.5 — every number
identical to before the primitive existed. That is the test that it has not
quietly become a mechanic.

## D43 — The missing villager, and three gates that all failed first time
The first arc that spans days, and the first card with three options,
because "any number of people can go and look" is a question of how much
rather than which of two things. Nothing announces the disappearance: the
villager simply stops being in camp and the morning assignment has an empty
slot in it. A player who is not paying attention loses a day before the card
fires, and that silence is most of the drama.

`Card.options` went from `[Option, Option]` to `Option[]`. That touched 42
sites, almost all of them copies of the same rations-maximising stand-in
player — so they became one shared `tools/player.ts`. **Unifying them
revealed the figures had been taken under three different players:**
`economy.ts`'s "smart" never gambled on a spectacle while `bonds.ts` and
`standing.ts` did, so every survival number in the project had been measured
by an easier hand than every social number. The retuned honest figures are
below.

All three gates in the map failed on the first measurement, which is why
they existed:

      fires in 82% of runs          (target 35-60) — routine, not an event
      found in time 98%             — no stakes, a guaranteed happy ending
      skilled player picks one
        option 100% of the time     — the dominated-choice bug again

The third was my stand-in player, not the card: `skilled()` hardcoded the
first option for this kind. A search party is an allocation, so the answer
depends on the stockpile, and once it did the spread came out
everyone 86% / willing 12% / wait 2%.

The second was a measurement bug on top of a balance one. The odds were far
too generous, but the instrument also counted a TIMED-OUT arc as a rescue,
because the director closes the thread when the deadline expires. The expiry
list is the only honest signal.

After: fires 36%, found in time 74% skilled against 52% careless, nobody
arrives in time 22% against 53%. Playing badly gets people hurt, which is
the point.

      survival, 20 days:  n4 45%  n6 67%  n8 59%
      arc cards' share of the mix:  3%

And a fiction bug the arc exposed: the evening report draws its bystander
from the roster, so a missing villager would have chatted about the harvest
on every day of every such arc. There is a test for it now.

## D44 — The Void (its "personal islands only" clause is superseded by D45)
Measured the trigger first: a case for getting rid of somebody arises in 99%
of runs, a strong case (disgraced AND hated) in 31%, and it arrives around
day 5-6. The pool will fill.

But the measurement also settled a design question that had been sitting as
a conflict. On the daily cast the exile candidate is the **same villager 62%
of the time** (slot2, the lowest-effort one, because standing tracks effort);
on generated casts it is 24% spread across all six. A shared pool fed by the
daily island would fill with one character.

So the two loops are separate and no longer in tension:

- **Daily island** — retention and comparison. No adoption, no exile into
  the pool. The seed stays pure and everyone plays the same thing.
- **Personal islands** — variety and growth. Player-named villagers, random
  casts, exile into the pool and adopt from it.

The baggage that makes adoption interesting is a player's own name and
history. A canonical Dev has neither.

**V1 needs no server.** A villager travels as a 109-character code the
player shares, the way Spelunky shared daily seeds. The pool is social, the
whole feature is testable offline today, and a real backend can replace the
codes later without touching the villager format.

      K1|Otto|reliable|blunt|cap4a4036...|2,1,0|Kumquat|kumquats:Dev:9;...|f9

**Carried grievances** travel: up to three, with `about` as a NAME rather
than an id, because the person it concerns stays behind. They cannot move a
relationship — there is nobody here to hold them against — but they get
said, which is the entire point:

      day 2:  Whoever Bea was, Otto has not finished with them.
      day 5:  Nobody here knows who Dev is. Otto has mentioned them four times.

That is also why it is safe to let a stranger's text reach them: the feature
with no mechanical weight is the right place for untrusted input.

**The trust boundary** is the one place in this codebase where input comes
from somebody else's machine, so `decodeTraveller` never throws, never
guesses, and never repairs a trait it does not recognise. Names go through
`normalizeName` at the border, weights and lineage are clamped, a checksum
catches typos, and an unknown version fails cleanly. Fuzzed with truncations,
flipped characters, absurd counts, unknown traits and non-strings.

**Exile** finally writes `lineage.exiles`, a field nothing had ever written.
The island does not agree about it: everyone's edge moves by their own prior
affinity, so the people who liked them resent the decision and the people who
did not are relieved — the same split seclusion will use, falling out of
existing state rather than being authored. It refuses below five villagers,
because that is where the co-location arithmetic stops forcing anyone to work
beside anyone (D41).

**`joinIsland()`** seeds a newcomer's edges into a running island through the
same chemistry as day one, a shade cooler in both directions since nobody has
any history with a stranger. It is shared infrastructure: the seclusion
newcomer arrives the same way, so that arc now has a destination rather than
needing one retrofitted.

## D45 — The daily island: same people, new personalities each day
Owner's idea, and better than the troupe option it replaces. The cast stays
the six the audience knows; their traits are redrawn from the daily seed.

It fixes exactly what the hand-picked six were concentrating. Everything that
follows from traits was landing on the same villager, because standing tracks
effort and effort comes from traits:

                              fixed   shuffled   random
      defining feud            16%      19%       12%
      the island's best pair   23%      18%       17%
      most-regarded villager   41%      23%       35%
      least-regarded villager  43%      23%       20%
      exile candidate          59%      25%       21%

**That supersedes D44's "personal islands only" clause.** The reason the
daily island could not feed The Void was that everyone would exile the same
villager — 59% Dev. At 25% it is indistinguishable from a generated cast, so
the daily island can feed the pool after all. The constraint was downstream
of the fixed cast, not a real one.

**Anchored, not free.** Each slot has a home quadrant it is usually drawn
from, so Marcus is recognisably Marcus. A free shuffle would give the same
variety and destroy the joke: "Marcus is a Sweetheart today" only lands if
there is a usual Marcus to be surprised about. `WANDER` is the chance a trait
comes from a neighbouring corner; `HOME_SWAP` occasionally trades two
villagers' corners outright, which is the memorable day.

**Both traits wander, not just the second.** Anchoring the first one meant a
villager's core always carried their home corner — Dev's first trait was
phlegmatic on 95% of days, which is a costume rather than a personality.
Letting both wander independently also improved every concentration number
(the defining feud went 24% to 19%).

Balance holds: survival 71% against 69% on the fixed cast, settled couples
46% against 56%, hostile pairs 4.7 against 4.3.

It also quietly fixes the measurement problem that has recurred all project:
the daily island is now a SAMPLE over trait space rather than a single point,
so a figure measured on it describes the game rather than one cast.

## D46 — Seclusion, the stranger, and the vote
Three generators on the threads primitive, and the whole arc is the first
thing in the game that takes a fortnight to resolve.

**Two ways to leave, and they are opposites.** Somebody the island has
written off goes because they cannot stand being here; somebody the island
admires goes because they have decided they are carrying it. Same mechanic,
and the island reads the two completely differently.

The over-confident gate was dead on the obvious reading, measured before it
was built: **nobody with high ATTENTION ever reaches CHERISHED**, because
attention correlates with volatility and volatility costs standing. The
archetype that would strut off never earns the standing to do it. Leaving out
of pride turned out to be a competence-and-detachment story — top standing,
loyalty below 0.1 — which the game does produce, on 20% of days. The
disgruntled bar is DISGRACED, not DIMINISHED: at DIMINISHED it was eligible
in 100% of runs.

**The island does not agree about the departure.** Everyone moves by their own
prior affinity: whoever liked them feels abandoned, whoever did not feels
vindicated. No authored branches — the split falls out of existing state, the
same trick jealousy and exile use.

**The stranger is seed-derived and selected, not generated.** Candidates are
sampled and then picked by chemistry against the island that exists:
compatible maximises the best spark, problematic maximises friction against
the **best-regarded villager specifically**, because a stranger who threatens
the anchor is a story and one who annoys a random member is noise. The card
describes them in the island's terms, never the engine's. Both the card and
the director read the same pure function, so two players on the same daily
island meet the same stranger.

A bug worth recording: the name was indexed by who was PRESENT, so the island
got a second Bea while the first was up the ridge. The roster is what is
taken, not who happens to be in camp.

**The vote is the consequence of the play, not a fresh choice.** Each villager
weighs how they felt against whether the island still needs them — and the
sharp part is that it only wants them back if the person who took their place
did not work out. That check first asked whether ANYONE had equal effort,
which is nearly always true, so every returner carried a penalty and the vote
passed 16% of the time. It is about the newcomer specifically.

Measured, 500 runs, 20 days, shuffled cast:

                                   skilled   careless
      somebody walks out             38%       30%
      ...out of pride, not spite     55%       23%
      let go rather than talked      45%       53%
      reached a return vote          75%       75%
      ...voted back in               52%       22%
      overruled by the player         0%       50%
      distinct leavers              6, top 35%

Playing well gets them back; playing badly leaves them out there. Survival
70% on the fixed cast and 73% on the shuffled one.

**Two more dominated choices were in the stand-in player, not the cards.** A
rations-maximiser let EVERY leaver go, because going is free and talking
costs three rations; a stockpile check let almost none. The policy now decides
on who is leaving, which the card states: let the written-off one go, since
they are costing food through the disgrace penalty, and fight for the one who
is carrying the island. That is the third time this failure has been in the
player rather than the game.

54 new chat threads across nine outcome keys, written after the triggers
measured firing.

## D47 — Housekeeping: what the four arcs moved, and what is now closed
Stock-take after the story threads landed.

**`CHERISHED` recalibrated 56 to 50.** The arcs are 7% of the card mix and
they diluted the acclaim-bearing cards — sickness went from 14% to 10% — so
peak standing fell and the top band went from being reached in 20% of runs to
7%. Set to the p85 of peak standing on the shuffled cast, which is the
production path since D45. Same reasoning as D33: bands follow the
distribution the engine produces, they are not chosen in advance. Back to 19%.

**Redemption at 26% is the arc working, not a regression.** Climbing 20+
points off a trough was 39% before seclusion existed. A disgraced villager now
LEAVES instead of grinding back, which is exactly the outlet D29 accepted and
D37 built exile for. Tuning it back would undo the thing that makes exile an
answer. It reads 33% after the band change, which is fine.

**Closed:**
- **D35** (the twenty-day island goes to mush) — superseded by D39. The depth
  gap it chased reads the clamped affinity field; by grievance weight the
  concentration is 110 points with the top feud holding 27%, and five hostile
  pairs is the intended texture per D39.
- **D23** (twelve days is short for the romance arc) — the island is twenty.
- **D25** was already closed by D40, **D44's "personal islands only" clause**
  by D45.

**Confirmed not dead:** `CHAFE_FLOOR` was mapped in D35 and never written,
because chafe measured 0.00 per edge-day on the pairs it was supposed to
affect. There is no orphan constant from that null result.

Current state, twenty days, shuffled cast, skilled player:

      survival                n5 73%   n6 73%   n8 73%
      settled couples         45%      hostile pairs at end   4.7
      feud AND bond           88%      top feud's grievance   27%
      well liked              83%      cherished              19%
      disgraced               48%      ...climbing back       33%

## D48 — The knife, and the lethal bar is grievance weight
The last of the four threads, and the only thing in the game that can end a
run through a choice somebody made rather than through neglect.

**D37 said to calibrate the lethal bar after the island settled, and that
turned out to matter twice over.** The obvious bar — how deep the worst
affinity has fallen — does not discriminate at all:

      some pair reaches -70   97% of runs
      some pair reaches -85   89%
      some pair reaches -95   81%

Affinity is clamped at -100 and almost every twenty-day island bottoms out
there, so it cannot tell a real feud from a bad week. That is D39's finding
arriving in a second place entirely. Grievance weight is unclamped and
discriminates cleanly:

      a feud reaches  90 grievance   76% of runs
      a feud reaches 150            41%
      a feud reaches 200            30%
      a feud reaches 260            16%

It is also the field the player has been reading all game, in the Burn Book,
so the threat is legible rather than cheap.

**KNIFE_TRIGGER had to rise, not fall.** Set at 120 — where a feud gets
serious — the card fired the moment the grudge got serious, so it never grew
to the lethal bar and only 4% of reckonings were lethal. The arc has to let
the thing ripen. It now comes out when it is genuinely dangerous (200) or
when the window closes, whichever comes first, and lethal above 150.

**No card in the middle of the arc, on purpose.** The dread lives in the
evening report — the player knows and the island does not — and the way out
is the mediation card that already exists. The knife turns repairing a feud
from a chore into a race.

      Priya has gone quiet in a way nobody on this island has seen before.
      Whatever is between Priya and Bea has stopped being an argument.

Measured, 600 runs, careless player (see below for why):

      a knife was found              43%
      ...and concealed               48%
      days of dread per concealment  6.2
      it came out                    61% of concealments
      ...past the lethal bar         16%
      somebody stepped in            51%
      runs ending in a killing       2.0%

**And the fourth dominated choice in the stand-in player.** Telling the
others gave +2 rations, so a rations-maximiser told every time and a
well-played island never saw the rest of the arc. But this is not a rations
decision at all — it is a values one, and the right policy for a good player
is to hand the knife over. Which means the reckoning is a consequence of bad
play and `careless` is the correct harness for measuring it. Four times now
the dominance has been in the player rather than the card; it is in CLAUDE.md.

Balance after: survival 79% at five, six and eight villagers, settled couples
50%, cherished 21%, disgraced 48%, hostile pairs 4.5. The knife and reckoning
are 1% of the card mix.

36 new chat threads across six outcome keys, plus six dread lines. The lethal
branch is written restrained and text-only: per D37 the binding constraint on
ad eligibility is the ART, not the mechanic.

## D49 — Children, and the card that only becomes a decision once the run has a goal
Part C shipped in 0d69e0a without its own entry. This is that entry, with
every gate measured on 2000 fresh seeds (`npm run children`, BASE=40000)
rather than the 300 the commit quoted.

**The shape.** A settled couple — held BOND_DAYS at SOULMATE, both adults,
both in camp, island under eight — is asked once, with a cooldown after a
refusal. A child's core is the midpoint of their parents' plus a 0.25
wobble, with tension = mean parent tension + half the distance between them,
then snapped to the nearest of all 4278 real trait pairs. CHILDHOOD is 4
days, CHILD_CONSUMPTION 2, CHILDCARE_PENALTY 0.75 on one minder. A child is
in camp but is not a social actor: drift, jealousy, standing, acclaim and
recentre all run on `adults`.

      procreate fires in              42% of runs          gate 25-40%
      skilled says yes                39% of askings
      births per 2000 islands         335
      grown up before the end         62% when every ask is a yes
      conflicted child                12% from near parents, 24% from far
      orphans still orphaned a day on 3, every one answered by a card
      population over eight           never
      survival                        71%                  gate 65-80%

The tension term does what it was for: distant parents make a conflicted
child twice as often. Children cost no survival — 70% at the knife commit,
71% after Part C.

**Same-evening maturing is not an orphan.** Two of the three "silent orphans"
in the first pass were children who grew up the same evening their parent
left; the island was being asked to take in an adult. `orphans()` now skips
anyone who matures today.

**A false regression, caught.** On a fixed 600-seed batch, survival read 71%
before "No card kind twice in one day" (30316a4) and 65% after, which looked
like the commit's "balance-neutral" claim was wrong. On 2000 fresh seeds it
is 70% before and 71% after. Six points of difference on 600 runs of a
chaotic sim is noise: one changed card early on reshuffles every stream
after it. **Re-measure a surprising difference on fresh seeds at 2000 before
believing it.**

**The fifth dominance, and this time it is not in the stand-in.** The
original stand-in declined every time, so `skilled` was given a runway rule
(yes if rations > 65 and day <= 14). But forcing every answer shows what each
one does to the island:

                         survival (islands asked)   hostile pairs at end
      always yes                 88%                      4.1
      always no                  92%                      4.1
      skilled                    92%                      4.0

Refusing costs nothing you can measure — the strained couple and the -30
memory wash out in a twenty-day island's four other feuds — and saying yes
costs four points of survival. On survival alone, "no" wins. The card is
only a real decision if the run counts people: the original brief's goal was
to repopulate the island, and nothing in the game scores that yet. That is
the end-of-run recap, which is unbuilt.

Reverses if: the recap scores population and the forced-yes / forced-no gap
in the recap's own terms is still one-sided — then the refusal itself needs
teeth (a couple refused twice breaks up), not the reward.

## D50 — The recap, and the headline is camaraderie
The run now ends: on day twenty (`ISLAND_DAYS`), or sooner if the island
ends itself, and either way the last evening hands over to a recap and a
1080x1920 share card. Its headline is the user's call: **social peace and
camaraderie**, not survival and not a composite score.

**What the number is.** Every evening, one point per friendship (both
villagers at FRIEND 30 or better toward each other), minus half a point per
feud, plus half a point per child in camp — summed over the run
(`chronicle.ts`, `score.ts`). Summing does the work a death penalty would
otherwise do: an island that falls apart on day nine stops earning on day
nine.

**Why friendships, not "fewest feuds".** Measured before building, 1000
islands per policy:

                    warm pairs   hostile pairs   survival
      skilled          25%           25%           72%
      kind             20%           19%            6%
      careless         16%           36%           28%
      harsh            12%           46%           14%

A peace headline scored as the absence of feuds crowns the kind player, who
starves almost every island. Friendships rank the policies correctly at any
weighting tried; feuds at half weight keep them visible without making five
hostile pairs (D39) read as failure. On a skilled island warmth and
hostility rise TOGETHER across the run (d1 11%/0%, d20 26%/22%) — that is
the texture, and the headline rewards the warm half of it.

**Why a child counts.** Friendships alone left the procreate card dominated
by "no" (D49): yes beat no in 45% of paired islands. Measured per child-
evening value: 0 → 45%, 0.5 → 71%, 1 → 80%, 2 → 91%. Half a point keeps
yes usually right and never automatic.

Gates, 800 islands per policy, `npm run recap`:

      camaraderie   skilled 37 · kind 24 · careless 17 · harsh 5
      skilled survivors  p10 15 · p50 46 · p90 68
      survivors 43 vs islands that died 21
      child: yes beats no in 71% of 668 paired islands
      earliest ending day 6; awards on islands over by day 8: min 5

Labels sit on that spread: A family 75+ (3% of skilled islands), Thick as
thieves 55+ (23%), A close island 35+ (32%), Getting along 15+ (25%), A camp
of strangers 0+ (14%), An island at war below 0 (4%).

**Awards** read only what the run kept — the chronicle, the Burn Book, the
final standings — so the recap cannot disagree with what the player saw:
The Generation, Closest, Most Toxic Duo (by grievance, D39), MVP, The Grudge
(the OLDEST serious grievance, never the duo's — the first draft printed the
same memory twice on one card), Body Count, and The Knife when there was one,
as a sentence (D37). Every award has a fallback.

Not measured, because no stand-in exiles anybody: with a peace headline,
exiling the troublemaker is the obvious move. Exile already removes their
friendships along with their feuds, which is the brake.

Reverses if: real players exile their way to the top of the daily island —
then an exile costs camaraderie directly, not just through the friendships
it ends.

## D51 — Three arcs that go after what the player built
Every arc before these started from a grudge or an accident. The recap now
scores friendships (D50), so these three are aimed at friendships: a debt of
gratitude, a friend who has to watch, a settled couple. Each was measured as
a trigger before it was built (1000 runs, skilled): a debt whose creditor
feuds with the debtor's friend 93% of runs; a feud at grievance 90 with the
target's friend in camp 69%; a settled couple plus a neutral third with four
days left 40%.

**The favour comes due.** D holds gratitude >= FAVOUR_DEBT (26) toward C,
C feuds with E, D is friends with E. Back C (E is humiliated and D-E takes a
betrayal memory), refuse (the debt FLIPS: the same memory, same kind, now
held by C about D at 1.3x — "after everything"), or talk C down at shown
odds. `Option.flips` is the reusable piece: a remembered kindness becoming
a grievance about the very same event.

**It's them or me.** A feud at ULTIMATUM_GRIEVANCE (100) with a friend of
the target watching. Exile the target (the first card-driven exile in the
game), let the holder walk out (the existing seclusion arc and return vote),
or buy three days — during which mediation weighs 30 and is pinned to that
pair, and a success closes the ultimatum. When the days are up: exile, walk
out, or call the bluff.

**The cove.** A storm card for a settled couple: send one partner and the
villager they have most spark with, send the third alone, or lose the shed
and the stores in it. Two nights stranded add COVE_PULL (8) x tempo each
night. Back at BONDED or above, it is a secret; the partner asks (tell, or
deny); a denied secret comes out with EXPOSE_CHANCE (0.22) per evening.

Measured, 1000 fresh runs (BASE 60000), skilled unless stated:

      favour fires        35%   refuse 239 · talk ok 93 / fail 76 · back 0
      ultimatum fires     39%   stall 423 · defused by mediation 284 · bluff 114
      storm fires         28%   came back closer 55% of 274 coves
      careless            exiles 0.19 per run — the first exiles any stand-in has made
      survival            skilled 67% (68% without the arcs) · careless 28% (28%)
      lowest camp         4, both policies
      camaraderie         skilled 35 · kind 23 · careless 18 · harsh 5
      arc cards           2% of the skilled mix
      depth gap           89 by grievance (100 before; guard is 25)

No option is a best answer (each forced on the first card of its kind,
paired by seed; "wins" = beats every other option on camaraderie and does
not lose on survival):

      favour       back 20% · refuse 27% · talk 26%
      ultimatum    exile 13% · walk out 56% · stall 18%
      storm        both 19% · one 28% · none 26%
      confession   tell 28% · deny 52%

Three things the measurement changed:

- **Away has to say whether it eats.** Survival first fell 73% to 66%. By
  ablation the storm was the largest share: the cove pair were away and not
  working but still eating, three days of two mouths and no hands. They now
  fend for themselves like a walk-out (`notEating`). The rest of the drop
  was seed noise; on fresh seeds it is 67% against 68%.
- **A population gate counts who leaves, not who stays.** After an exile
  took a camp to five, the storm sent two away and left three. The storm
  now needs six in camp; vanishing will not fire during a cove.
- **Walking out was the best answer to an ultimatum at 69%.** It removes the
  island's most aggrieved person for four days, which is calmer by
  arithmetic. The leaver's friends now blame the one who stayed, the closest
  of them with a memory — concentrated, per D20. 56% after.

The favour fires below its 35-50% target. It is trigger-bound — a live debt
AND a creditor feuding with the debtor's friend at the same moment — and
raising its weight from 7 to 14 moved it four points. Left there.

Reverses if: real players take the walk-out on most ultimatums — then the
walk-out costs the leaver's own standing, not just the target's affinity.

## D52 — Villagers are drawn from life-drawing anatomy and keyed motion
The nine-shape rig is retired for `src/render/people.ts`. The look was found
by mockup, in this order: a painterly cel-shaded meadow (kept), modular
"BOTW" figures (too blocky), a bold-ink big-hands style (rejected outright),
then figures built from three references the user supplied: gesture
drawings, leg anatomy studies, and walk and run key-frame sheets.

What the rig does, and why each part:
- **Limbs are a front and a back contour along the bone**, not a tapered
  tube: the quad swells high at the front of the thigh, the calf high at
  the back of the shin, knee and ankle pinch. That asymmetry is most of what
  makes a leg read as a leg.
- **Cycles are keyed, not sine waves.** Walk and run follow contact, down,
  passing, up, interpolated with a looping Catmull-Rom; the body is placed so
  the lowest foot touches the ground, which produces the bob without
  authoring it. Hoeing and arguing are keyed holds with eased moves; the
  strike accelerates instead of easing.
- **Shoulders counter-rotate against the hips**, so a swinging arm brings its
  shoulder with it.
- **Flat colour, one shadow tone, laid by an offset copy of each shape**, so
  the shadow edge follows the form; far limbs take the shadow tone, as the
  gesture sheet does.
- **Hands and heads are shared libraries** chosen by the pose and by the
  villager's hair style. A villager is still a hair style and three colours
  (CLAUDE.md #2), so adopted villagers from The Void draw with no new data.

`drawVillager(g, v, state, x, y, scale)` keeps the old signature, so the
walkabout changed one import. No Math.random, nothing from the sim rng.

Not done: the walkabout's own scenery is still the sandbox's flat hills, not
the meadow from the mockup; and the mockup's ponytail chain physics and dust
were left out of the port.

## D53 — The island is the stage, and the player is not on it
Every screen now has the island above it: the meadow from the mockup,
ported to `src/render/meadow.ts`, laid out as the five sectors of
`terrain.ts` with a landmark each (lean-tos and a firepit at the camp, crop
rows in the fields, a jetty at the dock, a boat on the beach, a cairn on the
ridge). `src/render/stage.ts` reads the Director live, so the morning
assignment is villagers standing where they were sent, an absence is a gap,
a child stands small at the camp.

The screens only name the scene:
- **morning** at dawn: everyone at their sector, hoeing in the fields; the
  camera drifts between the places people are working.
- **card**: the people on the card meet where the first of them works, face
  each other, and argue if the card is a quarrel; the sick sit; the storm
  sends two toward the dock. Their names float over them.
- **evening** at dusk and **recap** at night: round the fire, two on the
  logs. The dead are not there.

A villager far from where a scene needs them is cut to just outside it and
walks the last stretch, so a change of scene reads as people arriving.

**Closes both Open questions.** The player is an unseen force, not a
seventh villager walking the island: the camera frames, and a tap names. And
there is one landmark per sector, five in all — the twenty structures in the
old plan were the only hand-authored art in the game, and the meadow does not
need them.

Performance, measured in software-rendered headless Chromium at a phone's
2x density (the worst case available): 33-50 fps at first. The water was
recomputed per pixel every frame; it now animates on twos like the
villagers. Grass blades looked up their terrain every frame; that is now
precomputed. The stage caps its density at 1.5x and drops to 1x for good if
a device cannot hold 40 fps. 51-55 fps after, 60 at 1x.

## D54 — A card is acted out as it reads, and the week is on their faces
Five more key poses in `people.ts`: **comfort** (a hand reaching for a
shoulder), **crossed** (hands on hips, elbows back: defiance reads in
profile where folded arms do not), **sulk** (crouched, arms round the
knees, head down), **hug** and **handover**. Turning away is not a pose but
a direction: the stage faces the villager out of the scene and stands them
crossed.

A role is the same kind of person whatever card it is on, so `stage.ts`
casts by role (`BY_ROLE`): whoever holds a grudge argues, whoever it is about
turns away, the mediator reaches out, the slacker sulks, the parents hug.
`BY_CARD` overrides the few cards where a role means something else (in a
confession the goer sulks; when it is found out the partner argues).

Faces take a `Mood`: brow (angry pulls the inner end down and squints,
worried lifts it), the mouth corner, and how far the head hangs. Off a card
it is the villager's week: standing lifts the mouth, stress over 55 worries
the brow, shame hangs the head (read via the new read-only
`Director.standingOf`). On a card the stance overrides it: arguing is angry,
sulking and turning away are hurt, comforting and hugging are warm.

Presentation only: no sim state is read except through getters, nothing
draws a random number, and every test passes unchanged.

## D55 — Every evening has a clip
The share card is the end of an island; the clip is every night. "Clip it"
on the evening screen makes a 9:16 video (720x1280) of the day's peak card
with its own group chat as captions, ending on "What would you have done?"
and the island's date, since everybody playing today has the same island.

- **Which card.** `heatOf` in `stage.ts` scores a card by the stances its
  roles are played with (arguing 3; hurt, turned away or hugging 2; the
  rest 1) plus 3 for the arcs that are big moments by construction
  (ultimatum, reckoning, found out, confession, storm, a child, exposure).
  The hottest wins and a tie goes to the later card, since a day builds.
- **Captions.** The report now tags each line of a card's thread with the
  event it belongs to (`Message.of`), so the clip quotes exactly what the
  island said about that card, up to four lines. A card with no thread
  falls back to its outcome sentence.
- **Replay, not capture.** Nothing records during play. The clip runs a
  second Stage offscreen at a fixed size and a closer framing (the stage
  fills 960 of the 1280 and the captions sit over the sand) and records it
  with `MediaRecorder` off `captureStream(30)`: mp4 where the browser
  offers it (Safari), webm elsewhere. The overlay plays it as it records,
  then hands it to the share sheet or a download. A browser that cannot
  record gets a still of the last caption.

`Stage` gained a fixed-size, hand-driven mode (`advance`, `settle`) for
this, and its card scene now takes `Staged` (kind, cast, roles), which a
`DayEvent` already is. Presentation only; every test passes unchanged.

## D56 — The server replays the run; it never believes a score
A leaderboard is only worth sharing if its percentiles are true, and one
forged 999 makes all of them lies. The simulation is deterministic, so the
client posts its decisions, not its score: each morning's assignment and
each card's option id (`src/sim/replay.ts`, about 3 KB for a full island).
The server rebuilds the daily island from the date and plays the log
through the same `Director`; the score is whatever that produces. An option
id that is not on the card fails the run, rather than falling back to the
first option the way `choose` does for the UI. `replayDaily` is the second
input from a stranger, after the Void code, and keeps the same rules: it
never throws, and it has a junk test.

Checked: 300 islands (150 seeds, skilled/smart and careless/random) replay
to the identical score, and a full browser run posted through the real
handler matched the recap's number. Replay costs 8.8 ms on average in Node.

**Hosting: Cloudflare Workers + D1.** `server/app.ts` is the API against
a `Store` interface (`MemoryStore` for tests, `D1Store` in production);
`server/worker.ts` is the entry point; `server/schema.sql` the two tables.
- `POST /api/run {day, log}` → `{score, percentile, players}`. Only today
  and yesterday (UTC) are open. Ranked against everyone else BEFORE it is
  stored, ties counted half. One run per player per day counts, the first:
  the daily island is meant to be played blind. "Player" is a salted hash
  of the address and the day — no accounts, nothing to walk back.
- `GET /api/day/:day` → the score histogram.
- `POST /api/void {code}` validates with `decodeTraveller` and stores it;
  `GET /api/void?n=3` draws unadopted strangers; `POST /api/void/:id/adopt`
  claims one, first come only. Anyone a posted run exiled is put into the
  pool by the server from its own replay (`Director.sent`), so the daily
  island's exiles reach the Void without a second, forgeable upload.

The recap shows "Top 12% of today's 1,204 islands" (or "Better than 31%",
or "The roughest of…") once the server answers, and the share text carries
it. Without `VITE_API` set, offline, or after six seconds, every call is
null and the game carries on without the line.

Not wired yet: drawing and adopting from the Void in the UI. Personal
islands, which are the only ones that may adopt (the daily cast is fixed),
have no screens yet. The client functions exist (`src/net/api.ts`).

**CPU.** The Workers free plan allows 10 ms of CPU a request and a replay
averages 8.8 ms warm, more on a cold start, so posts would fail now and
then. Workers Paid ($5 a month) allows 30 s.

Deploying, once, from the project folder:
1. `npx wrangler@3 login`
2. `npx wrangler@3 d1 create kumquat`, then paste the id it prints into
   `wrangler.toml`
3. `npm run api:schema`
4. `npx wrangler@3 secret put SALT` (any long random string)
5. `npm run api:deploy`, then build the game with
   `VITE_API=https://kumquat-api.<account>.workers.dev npm run build`

## D57 — Bodies and outfits, derived, so nothing new travels
Six villagers drawn from one body were six costumes on one person. Each
villager now has a `Build` (`buildOf` in `people.ts`): stature, width,
curve, carriage, a top (tee, tank, long sleeves) and a bottom (shorts,
trousers, skirt). All of it is derived from what a villager already is —
the trait pair, the circumplex core and the hair — so a stranger from The
Void arrives looking exactly as they left, and the payload is still a hair
name and three colours (CLAUDE.md #2). Trousers and skirts are cut from
the `dark` colour, long sleeves from the `shirt`.

Only intensity reaches the body, and only as stage convention: the loud
stand up to 7% taller with the chest out and bare their arms (tank); the
restrained are a little smaller, slightly stooped, and cover up (long
sleeves). Width and curve are a hash of the trait pair and hair, on
purpose. A heavier or softer body tied to effort or warmth would make the
cast's bodies a verdict on their characters, and the daily island would
publish that verdict to everybody.

A segment's lengths and widths scale by the build, so every pose, the
ground contact and the shadow adjust without new keys. Presentation only.

## D58 — Two rewarded ads: the whole Burn Book, and one redo of the trek
CLAUDE.md #5 allows ads to sell information and retries, never the drama.
Both offers sit on the evening screen, under the chat, and only appear if
an ad can actually be shown (`src/net/ads.ts`).

- **Read the Burn Book.** The evening report quotes one entry a night for
  free. The ad opens all of it: every live grievance worst first, then
  what is owed, each with who holds it, about whom, what it is about and
  when, and a bar for its weight. One humiliation held against five
  witnesses is one row ("everyone who saw"), not five. Nothing on it
  changes anything.
- **Redo today.** Offered only on an evening the medicine trek went wrong
  (kept everyone working, or sent a party too small), and once per island.
  It puts the island back to that morning: the client rebuilds it from the
  run log without the day (`replayDays`) — exact, because the simulation
  is deterministic — and drops the day from the log, so the server replays
  the version that was actually played. A test checks the rebuilt morning
  is byte-identical to the one that was left.

The redo can lift a leaderboard score, so watching an ad is worth a little
on the board. It is bounded to one day, once, on the one crisis that kills
people, and the alternative — a retry that the board cannot see — would
make the board false, which is worse.

Ads come from Google's H5 Games Ad Placement API (`adBreak`, type
`reward`). `VITE_ADS` unset hides both offers and loads nothing; `dev`
shows a two-second stand-in; a `ca-pub-…` id loads the SDK on the first
evening that offers one, never at startup. A browser with no fill, a cap
or a blocker just gets nothing, and the evening carries on.

Checked end to end in a browser: a full island played with a peek and a
redo on night 9, posted, and replayed by the server to the score the recap
showed.

## D59 — Words, not numbers, and the reasons behind a refusal
From the first full playthrough review. Text only; no balance number moves.

- **Relationships in words** (`src/sim/words.ts`): can't stand each other
  (-45 and below, where a shared sector produces 35%), at odds, neutral,
  friends (+30), inseparable (+60). The morning warnings, the mediation
  card and the evening's defining feud used to print the raw affinity
  ("at -50"), which meant nothing to anybody who had not read the code.
- **How long, not which day.** A memory now keeps `since`, the day it was
  first earned; `day` still moves to the latest repeat, which is what keeps
  a live grievance ripe. Cards say "for 4 days" or "at dinner last night,
  and again at breakfast" instead of "at every meal since day 2", which read
  as absurd when day 2 was yesterday (44% of grudge cards).
- **Mediation tells the truth about the pair.** Pinned to an ultimatum, it
  now says so; otherwise it describes the pair as they are. Printing the
  number had hidden that a mediated pair was sometimes still nominally
  friendly.
- **Why nobody will walk.** A failed trek names each refuser's reason: their
  worst grievance about the sick villager and how long ago, or the plain
  state of things between them, or the sick villager's standing.
- **"Send … away"**, not "to The Void". The pool keeps its name in code.

## D60 — Every choice plays out before the next card
The review's sharpest point: "you pick an option and nothing, it just goes
onto the next." Every option always moved affinity, respect, food and the
Burn Book, and wrote an outcome sentence, but none of it was visible until
the evening chat, if at all.

Now a choice is followed by its result, on the stage and in a panel:
- **The panel** (`resultview`) shows what was chosen, the outcome sentence,
  and up to five consequences in words, best first: a pair crossing a step
  on the relationship scale ("Bea and Marcus are friends now"), someone's
  standing changing band, a new Burn Book entry ("Faye will not forget the
  kumquats", "Priya is grateful to Bea for the attempt"), food, then the
  biggest one-way moves ("Priya has gone cold on Bea") and smaller standing
  shifts. "Next" moves on; the third card's says "To the evening".
- **The stage** draws one emote per head, for the strongest thing each
  villager felt: a heart, a storm cloud, a rising or sinking chevron, sized
  by how far it moved. Bodies follow: big warmth reaches out toward its
  person, a big grudge turns its back, a rise in standing cheers, a fall
  sits down.

`consequence.ts` snapshots the island before the choice and diffs it after,
through the Director's public surface only. Small affinity moves (under 5)
and standing moves (under 3) are weather and stay off screen.

## D61 — The relationship monitor, and reputation on every face
Review: "there should be a visual monitor of the current relationship
status of all the characters in that scene", and "almost nothing mentions
overall reputation".

- **The monitor** sits above every card and its result: a portrait of each
  adult in the scene (the same drawing as the stage, cropped by `drawBust`),
  their standing badge, and for each pair (up to three) one bar from "can't
  stand each other" to "inseparable" with a marker per direction. When the
  two directions are a step apart it says which one is holding the grudge
  or which one is keener. After a choice the bars that moved pulse and the
  markers slide to their new places. Tapping a face shows their worst
  grudge, the worst one held against them, and their biggest debt of
  gratitude.
- **Badges**: ★★ cherished, ★ well liked, nothing for ordinary, ▼ losing
  face, ▼▼ in disgrace. On the monitor and on every morning chip.
- **The evening** says whose standing changed band today ("Priya is in
  disgrace on the island now").

The card's plain list of names is gone when the monitor is shown, since
the faces say it.

## D62 — What storylines need from the engine: cooldowns, stages, follow-ups, history
Review: "they should not get the same options back to back", "specific
narratives should continue over days", "the ultimatums all say the same
thing". Measured first with a new harness, `tools/repeats.ts`.

**Before** (400 runs, skilled): 70% of days repeated a card kind from the
day before, and 31% of cards cast the same two people as the last card of
their kind.

- **Cooldown across days.** A kind played yesterday is weighted ×0.12
  today, two days ago ×0.7. A card that is due (weight 30+: a crisis or the
  next beat of a running arc) is exempt, so a thread still continues the
  next day. Now 23% of days repeat a kind from yesterday, not counting the
  sickness crisis, which recurs by design.
- **Other people next time.** Casting damps whoever the last card of the
  same kind was about (×0.1). Same-two recasts fell from 31% to 19%; the
  rest are cards that name their pair directly (a grudge, a pinned
  mediation), which is continuity rather than repetition.
- **Story stages.** A generator may set `from` and `until` (days). Nothing
  uses them yet; they are for the new storylines' early setups and late
  reckonings.
- **Follow-ups.** An option may schedule a later card with the same people
  (`followUp: { kind, inDays, roles }`). The generator reads it with
  `c.due(kind)`; it lapses three days after it is due. The first one is
  **Your turn** (payback): two days after a quick-tempered worker covered a
  shift, they call it in. *Return the favour* costs 4 rations and leaves the
  one who repays a little resentful; *other plans* turns the debt into the
  worker's grudge. Paired over 400 seeds, repay wins 52% and dodge 38%, and
  repay costs survival (64% vs 66%): a real trade-off. The stand-in repays
  while rations are 45 or more.
- **History in prompts.** `pairHistory` tells the Burn Book story between
  two people in order ("It started with the cabana, 9 days ago. Since then:
  the kumquats."). The ultimatum and the hostile mediation use it.

**Balance** (800 fresh islands, daily cast, BASE 70000): skilled
camaraderie 35 → 39 and survival 70% → 69%; careless 18 → 19 and 28% →
27%. Skilled hostile pairs 4.2 with or without the payback card (an early
version that settled the debt outright cut them to 3.5 and starved the
favour arc from 33% to 24% of runs, so it does not).

## D63 — A loading screen, a title, how to play, and a bigger island
Review: "no loading screen, no menu", "the game screen is mainly the
options panel and less of the actual game", "needs to be more neat and
pretty to look at".

- **Loading screen** inline in `index.html`: the name and three bouncing
  dots over a dawn gradient, painted before any script or stylesheet
  arrives, replaced when the game starts.
- **Title** over the island at dawn: today's island date, the name, one
  line of premise, *Play today's island* and *How to play*.
- **How to play**: five short steps in a bottom sheet. Opens by itself the
  first time (remembered in the browser, a convenience only).
- **The island takes 46% of the screen** (260-520px) instead of a 16:10
  strip, so villagers draw about 60% larger. It stays put while the panel
  below scrolls.
- **Visual pass**: a rounded system typeface, rounder cards and buttons, a
  press state on options, and each screen's parts slide in rather than
  cutting (off under reduced motion).

**Not done, and why:** dragging villagers onto the island itself for the
morning. The island is 5,000 units wide and the view shows about 400, so a
drag from the fields to the dock would have to pan the camera mid-gesture.
The chips stay until there is a zoomed-out morning map to drag on.

## D64 — A living island
Review: "I want to see the characters move and react based on their
relation to the immediate person closest to them", and "there's no
romance implied between any characters".

- **Where people stand says how they get on.** In each place, villagers
  are ordered so each stands next to the one they like most of those left;
  friends stand 44-56 units apart, a feud 112. Off-shift, a villager turns
  toward the friend they like most there, or turns their back on the person
  they can't stand.
- **The fire.** The closest pair on the island (above +40) shares the log
  by the fire, so a couple sits together every night. Everyone else stands
  on the side of the fire whose company they like better, which puts a
  feud on opposite sides of the flames.
- **Small reactions between neighbours.** Every 4.5 seconds, taking turns
  through the pairs in view, one person shows a small heart toward a friend
  (+30 and up) or a small storm cloud across a feud (-45 and below). Driven
  by the stage clock, not randomness, and paused while a choice's
  reactions are playing.
- **No more empty mornings.** Targets change after a scene is set (the
  morning assignment comes after the screen), so villagers walked the whole
  island while the camera watched an empty field. Anyone far from their
  spot and out of shot is now cut in just outside it.

Presentation only: `Director.between(a, b)` is a new read-only getter.

## D65 — Four arcs from the storyline review
From the narrative review ("The Kumquat Generation — Narrative Design
Review & Storyline Expansion"), its priority 3: the four new arcs that use
existing mechanics. Each reads the island's real history, every option
costs somebody, and each fires on about half of islands so that islands
differ. Measured over 500 islands per policy and 300 paired seeds per card.

| Arc | Cards | Fires (skilled / careless) | Best option wins |
| --- | --- | --- | --- |
| The Person Who Always Says Yes | Ask someone else | 43% / 10% | 26% |
| You Said You'd Walk | the promise, then the trek | 56% / 61% | 28% |
| The Basket Behind the Stove | the basket, then the dinner | 57% / 39% | 30% |
| Someone Else Got the Credit | Whose harvest was it? | 54% / 53% | 31% |

- **Ask someone else.** Whoever has carried three or more loads for others
  in six days (covered a shift, walked the trek, mediated, went looking,
  stood up for, took in) and is at stress 50+ puts the tools down. The
  card lists what they did, by name. *Give them the day* (they rest, the
  island learns what they were holding up), *split the work* (the least
  willing two carry it, and one resents it), or *ask them to finish*
  (they never forget who asked). It fires far more under good play,
  because a good player leans on the dependable villager: that is the story.
- **You Said You'd Walk.** Two friends (days 3-6); one asks the other to
  promise to come if they go missing or fall sick: in public, in private,
  or "nobody can promise that". The promise lives as a thread. When the
  one who asked falls sick, the trek card says who promised and when. The
  promiser walks, and leads, only if still fond of them (+30) and not worn
  through (stress under 60): kept 4 times in 5 under skilled play. A
  broken promise is a -30 grievance, and public humiliation if it was made
  in front of everyone.
- **The Basket Behind the Stove** (days 5-11). Built from a real debt of
  gratitude in the Burn Book and the person most likely to make a scene.
  Act one: confront in public, ask quietly, or put it back. Act two, next
  day (a follow-up card): the reveal names exactly what the thanked person
  did and when; allow the dinner (-8), put it back, or make it dinner for
  three with the accuser (-10).
- **Whose harvest was it?** (days 5-9). A hard worker and a show-off who
  shared ground that day. Expose it (the show-off is humiliated, the worker
  acclaimed), let the toast stand (undeserved credit; the worker's grudge),
  or a private thank-you.

Also: an option may now plant any number of memories (`moreMemories`), for
an event that means different things to several people. The trek prompt
says "One/Two/Three villagers" by party size and lists names properly.

**Fixed along the way:** public humiliation and acclaim were writing
memories for children (who are not social actors), which a new arc's
casting exposed. Both now use adults only. And a stalled ultimatum's
"walk out" could take a camp that had shrunk in the meantime below four,
so it is no longer offered then (a population gate counts who leaves).

**Balance** (800 fresh islands, BASE 70000): skilled camaraderie 39,
survival 67% (was 39 / 69%); careless 20 / 29% (was 19 / 27%). Story arc
cards are now 20% of what is dealt; the casting test's ceiling for them
rises from 15% to 30% on purpose.

## D66 — A day has a shape
From the review's "Story Director": a day should hold one story that is
continuing, one developing or new conflict, and something lighter, with
emergencies overriding. Every card kind now has a story role
(`STORY_ROLE`: continuation, development, conflict, light). While a day's
cards are dealt, a role nobody has filled today is weighted ×2.5 and a
role already filled ×0.35. Anything due (weight 30+) is untouched, so a
crisis or the next beat of an arc still comes when it must.

Measured (400 islands, skilled): days whose three cards play three
different roles went from 36% to 63%. Days with both a continuation and a
lighter moment went only from 21% to 26%, because a continuation exists
only while an arc is running; the new storylines are what fill that.

Balance (800 fresh islands, BASE 70000): skilled camaraderie 40, survival
71%; careless 22 / 33%; harsh 9 / 12%. Skilled hostile pairs 3.9.

## D67 — The island epilogue
The review's priority 6: keep the score and awards, but make the island's
own story the centrepiece of its ending. `src/sim/epilogue.ts` writes it
from the Burn Book, the final summary and the open threads; there is no
fixed ending.

In order: who arrived and how many made it to the final night (and any
children born); the feud the island was about, the grievance it began
with and the day, and how it ended (sent away, walked up the ridge, died,
the knife, back to friendship, or never); who ended as the most trusted
and for what ("after walking all night for Faye on day 12"); the closest
friends at the end, or the couple and since when; every promise, kept,
broken or never tested; anybody who died. A title by what kind of island
it was ("Twenty days. Nobody forgot anything.", "13 days. The stores ran
out first."), three stats, and the last thing anybody said: a short
closing chat chosen for how the island ended, spoken by the closest
friend, someone from the feud and one other, from its own stream.

It sits on the recap above the awards. A test plays 60 islands of both
policies and checks every epilogue names its own people, has no broken
slots or gendered pronouns, gives at least three different titles, and
only lets people who are still on the island speak.

## D68 — The Vote Before the Vote, and The Wrong Blanket
The review's priority 2, for two existing arcs: add the intermediate scene.

- **Everyone says they're neutral** (campaign). While an ultimatum is in
  its three days (at least one day in, time left), both sides are asking
  people to pick one: the most even-tempered villager refuses, and the
  target courts the most undecided by covering a shift. *No campaigning*
  (both sides glare), *let them talk to people* (the undecided leans to the
  target; the holder holds a grudge against the neutral one), or *have it
  out in the open* (the one with lower standing comes off worse in public).
  Fires on 21% of skilled islands, which is the share that stall an
  ultimatum. No option wins more than 18% of paired seeds.
- **The wrong blanket** (days 5-9). Two people drawing close (+45 to +89,
  not yet a couple) and the friend of one of them who used to sit with
  them every evening. *Drop it*, *let the island talk* (they get closer, the
  friend holds being dropped against them), or *ask them* (if they are
  close enough they admit it, otherwise it was a cold night and they stop
  sitting together). Fade to black; social, not sexual. 58% of islands.

Day shaping (D66) favours a missing story role, which pushed the
once-per-island arcs from about half of islands to two thirds; their
weights are lowered so each is back near half and islands differ.

Balance (800 fresh islands): skilled camaraderie 40, survival 69%;
careless 21 / 30%. The skilled ultimatum rate is 32%, just under its
35-50% gate; it was 40% before day shaping, which now favours other
continuations on the days it could fire.

## D69 — Four days from birth to grown, on purpose
Decided: a child growing up in four days is a deliberate joke, and the
script plays it straight. Every evening a child is on the island the
report says how they are getting on, by age, in a tone that refuses to
find any of it strange ("Sol arrived today, already holding a spoon. Priya
says this is normal." · "Sol is three days old and wants to know why
Marcus and Otto do not talk."). The child card says "On this island a
child is grown in four days, which nobody has ever explained and nobody is
going to"; the outcome is "Here, that takes about an afternoon"; the
evening they grow up says "at four days old, and will be working
tomorrow"; and the chat and the epilogue lean on it too. Text only.

## D70 — Day 20: the boat comes, and what it finds depends on them
Decided: the island stays twenty days, because that is when the boat
comes. How the rescue goes depends on the relationships it finds
(`src/sim/rescue.ts`), first match wins:

| Rescue | When | Skilled / careless |
| --- | --- | --- |
| The boat came. Nobody got on. | 6+ friendships, at most one feud | 3% / 1% |
| They asked for two boats. | 3+ feuds across two separate friendship groups | 20% / 30% |
| Nobody saved a seat for X. | someone disgraced, or liked by nobody (-40 on average) | 17% / 27% |
| Everybody went home together. | 4+ friendships, at most three feuds | 28% / 8% |
| The signal fire. | anything else: the worst feud argues, someone else lights it | 33% / 35% |

Each names its people: who waved the boat away, who sat together at the
front and which feud sat at opposite ends, who waved back at the one left
on the beach. On an island that lasts, day 20 is its own screen before the
recap, with the scene on the island: everyone leaving lined up on the
jetty beside a boat, anyone staying watching from the sand. An island that
ends early is still shown what day 20 would have looked like, worked out
from the state it ended in ("The island did not last to day 20. If it had,
this is what the boat would have found."), on the recap. Presentation
only: the score does not change.

Also: emotes sit just above a head rather than floating high above it,
unless the person's name tag is showing.

## D71 — The island in 3D: sculpted bodies, same story, 2D as the fallback
Decided (with the owner): three.js is allowed for drawing and nothing else
(CLAUDE.md #3 amended). The simulation is untouched and cannot import it.

- **Bodies are sculpted from the payload.** `src/render3d/sculpt.ts` turns
  a `Figure` — the look plus the build the 2D renderer already derives from
  traits — into one continuous skinned mesh: a signed distance field of
  ~45 anatomy primitives on 17 bones, blended with a smooth minimum,
  meshed with surface nets, relaxed, coloured by garment, weighted to the
  skeleton. Clothes are the field pushed out at the garment, so hems are
  real edges. The face is the front of the sculpted head, painted on a
  canvas, so expressions are redraws. Iris colour, accessory (headband,
  goggles, earrings, bandana, wristband) and accent colour come from a
  hash of the look: no change to The Void.
- **Off the main thread, cached by payload.** The worker is 14 KB because
  the sculptor never imports three.js; `bind.ts` carries the bind pose as
  plain matrices. Two detail levels: `stage` (~31k triangles a body, 0.4 s)
  and `close` (~2.5x) for cutscenes and model sheets.
- **One blocking for both stages.** Where everybody stands moved out of
  the 2D stage into `src/render/blocking.ts` (`block`, `ambientPick`), and
  emotes and name tags into `marks.ts`. The 3D stage maps island units onto
  a path across a 75 m island (`along`), cheats bodies toward the camera
  when they face each other, and cuts the camera on a new scene as the 2D
  stage does.
- **The 2D stage is the fallback.** `LiveStage` picks 3D when WebGL works
  and swaps to 2D, keeping the scene, if the 3D stage fails to start or
  cannot hold 30 fps after dropping density and shadows; the choice is
  remembered. `?r=2d` and `?r=3d` force either. Share clips still record
  from the 2D stage for now.
- **Deterministic.** No `Math.random` under `src/render*` (tested); grass,
  trees and rocks draw from `streamFor(seed, 'island-…')`; blinks from the
  villager id. Same figure, same bytes (tested).

Payload: 86.9 KB gz before, 225.7 KB gz after (three.js ~125 KB of it),
of a 2 MB budget. Measured in headless Chromium with software GL only;
it has not yet been opened on a real phone.

## Open
- None. D53 closed the last two.
