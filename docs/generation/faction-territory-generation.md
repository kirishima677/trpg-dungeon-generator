# Phase 3-07: Faction & Territory Generator

## Scope and entry points

`src/model/generation/factions` adds an independent, deterministic domain stage after
Composition → Graph → Placement → Corridors. It chooses existing Faction Definitions,
reserves distinct seeds, assigns room control, and derives normal physical territory
edges, boundaries and statistics. It does not generate Entity/Encounter instances or
apply anything to a DungeonDocument. No UI, repository, DB, JSON schema or Undo
structure changed.

```ts
import {
  generateFactionTerritories,
  validateFactionTerritoryPlan,
  exportFactionDebugJson,
  renderFactionTerritorySvg,
} from '../../src/model/generation/factions';

const result = await generateFactionTerritories(
  context, composition, graph, placement, corridors,
  { attemptIndex: 0, budget: sharedBudget, signal },
);
if (result.status === 'success') {
  const validation = await validateFactionTerritoryPlan(
    context, composition, graph, placement, corridors, result.plan,
  );
}
```

Both public functions are async, following prior stages. Options use `signal`
(`Pick<AbortSignal, 'aborted'>`), rather than introducing a new cancellation model.
Only a built, branded GenerationContext is accepted. Serialized inputs must be
restored through the Recipe builder. The public validator takes unknown Plans,
uses no RNG, and returns `{ valid, diagnostics, metrics }`.

Version: **faction-generation-v1**, Plan schema **1.0.0**. Algorithm constants,
stream paths, score rules and work accounting belong to this version. The Recipe's
existing generator/random version contracts and persistent schemas remain unchanged.

## Existing domain audit and decisions

| Existing implementation | This stage |
|---|---|
| `FactionDefinition.roomThemeSelection` | Resolved Room Theme set becomes an automatic-generation eligibility condition; manual editing still permits intentional exceptions. |
| `resolveFaction` via preflight candidates | Reuses Dungeon Theme Faction selection, weights, Faction Room Theme selection and Dungeon Theme intersection. No second selection resolver. |
| `memberSelection` | Monster/NPC candidate metadata for Phase 3-08; never used as Room Theme eligibility. No Entities are created. |
| Definition has no mapColor, HQ or diplomacy rules | Debug palette comes from `FACTION_COLORS`; HQ is Plan-only; no new persistent fields. |
| `FactionInstance` | Not created. UUID mapping and formal application are deferred to Phase 3-10. |
| `FactionRelation` | Six existing symmetric kinds; normalized unordered pairs, at most one record each, no self relation. |
| Missing Relation means `unknown` | Generator emits no relation records; it never invents neutral/hostile from names, tags or boundaries. The validator accepts legal explicit Relation decisions and recomputes their boundary effects. |
| Room control is unclaimed / controlled / contested | Plan uses a discriminated union; controlled has one owner, contested has 2–10 distinct participants, never both. |
| Removing a Faction clears/reduces room control and removes relations | No deletion operations are added here; source snapshots remain independent of later library deletion. |
| Existing editor can have unusual/disconnected territory | Connectivity remains a soft preference, never a new feasibility constraint. |
| Encounter bindings | Existing names are `room-controller`, `room-contender`, `any-faction`, not the conceptual abbreviated names. |

Faction Room Theme selection did not define a null-theme policy. v1 conservatively
allows a null Room Theme only when both Faction and optional Dungeon Theme use
**unconstrained all**: no included/excluded IDs and no tag criteria. `none`,
`explicit`, `filtered`, or restrictions in `all` do not implicitly allow null.
This rule only governs this generator; it does not alter the existing manual resolver.
Tests cover both the predicate and an actual unthemed Composition Plan.

The initial master was `b2a073b` (Phase 3-06 merged in PR #33). Before implementation:
**1,140 tests passed, build/typecheck passed, lint passed**.

## Plan and identities

A FactionTerritoryPlan contains:

- `inputFingerprint`, full normalized SHA-256 identities for Composition, Graph,
  Placement and Corridor Plans, and all upstream execution versions/attempt indices.
- `factionGenerationVersion` and the caller's nonnegative safe-integer
  `factionAttemptIndex` (including `Number.MAX_SAFE_INTEGER`).
- Stable `faction-0001` keys assigned in UTF-16 Definition ID order, unique Definition
  IDs, one distinct seed per Faction, and a controlled headquarters candidate.
- One Room Control per upstream Room Key, with no unknown room or Faction references.
- Explicit optional Relation decisions, a shared Territory Graph, normalized Frontiers,
  independently derived statistics and hard/soft constraint evaluation.

The entire successful result is deeply frozen. Decisions, geometry and statistics
are copied; no mutable search Sets/Maps leak into the result. Normalization sorts
set-like upstream collections but preserves ordered route cells. The full Corridor
identity distinguishes valid alternate routes with the same input fingerprint.

When Faction generation is disabled, all upstream Plans are still validated, but
Factions/Relations/seeds/frontiers are empty, every room is unclaimed, and no faction
RNG words are consumed. This is valid even with `allowUnclaimedRooms: false`.
When enabled, zero Factions are only feasible if the range includes zero and
unclaimed rooms are allowed. Some obvious contradictions are already rejected by
preflight before a usable Context exists; the generator does not bypass preflight.

## Territory Graph and weighted distance

The common graph uses **only normal physical adjacency** from the independently
validated Corridor Plan. It includes shared-corridor shortcuts absent from the
logical Graph, includes normal direct joins, and excludes all secret-dependent pairs.
Logical Graph edges remain unchanged.

For each room, a multi-source BFS starts at its used normal corridor openings and
walks reciprocal cell masks. It does **not enter any room**, so an edge never crosses
an intervening room. The graph stores the least corridor travel distance between
those endpoints. Shared components are indexed once by cells, mask edges and ports;
they are not rebuilt separately for every Faction.

`distanceModel = one-plus-normal-corridor-cells-v1`:

- Direct join: cost **1**, even when geometry uses zero corridor cells.
- Corridor join: **1 + number of visited corridor cells** on the shortest normal
  network path (one-cell corridor costs 2).
- If both direct and network adjacency exist, the upstream canonical pair uses the
  direct join and its cost 1.

Faction distances use integer Dijkstra with stable vertex scanning. Distances are
cached per assigned seed for the common graph; eligible distances are calculated
separately per Faction. The scan implementation is O(V² + E) per source, deliberately
simple for the existing 200-room limit. No unconditional all-pairs matrix is stored.

This abstracts a whole room to a vertex: crossing the interior of an intermediate
room has no exact geometric cost beyond the graph's positive room-to-room edge cost.
It is a strategic approximation, not a tactical character movement measurement.

Three notions remain distinct:

1. Common normal-network distance (seed separation).
2. Distance through that Faction's eligible rooms (assignment score/statistics).
3. Connectivity through actually controlled rooms, or controlled plus own contested
   rooms (separate component statistics).

A distance through an eligible but enemy-controlled room does not make the owned
territory connected. Secrets never join these components. Unreachable eligible
controlled rooms are counted explicitly; unreachable values are omitted from mean/
maximum distance and never serialized as Infinity. An empty evaluable set is null;
zero is a real seed distance.

## Selection, seed CSP and feasibility

1. Filter preflight candidates by positive weight and at least one actual eligible
   upstream room. Definition weight is appearance probability, not territory size.
2. Bound possible counts by Profile range, unique Definition count and room count.
3. Prove safe root failures only: insufficient eligible candidates, insufficient rank
   of relaxed seed matching, or a room excluded by every candidate when unclaimed is
   forbidden. The relaxed matching rank uses the existing augmenting-path engine
   (`canMatchDistinctRequirements`), greedily growing a matchable set of candidates.
4. Shuffle count order on its own stream. Use weighted sampling without replacement
   for candidate order, then enumerate subsets in that order. Failed subsets can be
   replaced without lowering the configured minimum.
5. Check injective seed matching and, if needed, complete room coverage per subset.
   A branch whose missing coverage cannot be repaired by any remaining candidate is
   safely pruned. Whole-subset failure restores the selected array; budgets/counters
   are never restored.
6. Order Factions by fewest eligible rooms (MRV). Seed candidates use common
   max-min separation, occupied cell count and normal degree, with shuffled stable
   ties. Matching lookahead reserves remaining representatives. On failure, undo
   the seed/used-room maps and try another seed. HQ initially equals the seed.

Seed separation is a soft choice, including in distributed mode; it never excludes
an eligible assignment. The generator does not infer an entrance from Room Key,
names or descriptions.

### Why control assignment does not need an exponential CSP

Under the actual existing Profile, territory connectivity, balance and distance are
**soft**, and there are no capacities or minimum territory areas. Therefore a
selected set is hard-feasible exactly when it has distinct eligible seeds and, if
unclaimed is forbidden, its eligible sets cover all rooms. After reserving seeds,
every remaining covered room has a legal controlled assignment; contested is optional.

The specification's suggested counterexample “a complete valid distinct seed
assignment makes later room control impossible, but changing seeds fixes it” cannot
arise without adding a new hard constraint. This implementation does not invent one.
Instead it tests a concrete seed lookahead counterexample: A can use rooms 1/3,
B and C can use rooms 1/2; taking A's attractive room 1 is undone in favor of room 3.
It also fixes a weighted first-subset coverage failure by exploring a different
Faction set. Later room-control changes are performed by bounded component repair.

Only full exhaustion of all in-range subsets with these exact hard predicates is
also a proof. A work, attempt or backtrack limit is never a proof of impossibility.

## Expansion, contests and repair

Seeds are protected controlled rooms. Expansion simultaneously evaluates remaining
rooms and eligible Factions; it never lets a global visited flag discard another
Faction's distance state. Rooms touching an owned frontier are processed first, then
fewest eligible choices, score and deterministic shuffled tie rank. Current adjacent
controlled counts are reevaluated after each assignment.

Versioned soft scores (smaller is preferred):

| Preference | Candidate score |
|---|---|
| compact | eligible seed distance − 20 × own controlled neighbors |
| distributed | 1,000 × current controlled cell count − eligible seed distance |
| mixed | 30 × current controlled cell count + eligible seed distance − 10 × own controlled neighbors |

Missing eligible distance uses a documented large penalty (`100,000,000` for compact/
mixed; distributed uses a distance term of `100,000`). These are ordering values,
not fake persisted distances. Faction Definition weights never enter these scores.

When unclaimed is allowed, a room with no eligible selected Faction or no eligible
seed reachability remains unclaimed. There is no required unclaimed ratio. When it
is forbidden, an eligible room can become a disconnected controlled enclave, recorded
in components and diagnostics rather than forced onto an ineligible Faction.

A contested candidate requires two eligible Factions, equal finite eligible seed
distance, actual adjacent controlled territory belonging to both, a non-seed room,
and a dedicated deterministic coin decision. v1 generates two-participant contests;
the model/validator retain the existing capacity for up to ten participants. Permission
does not require any contest to appear. An unknown relation stays unknown; the result
reports when contests use unknown diplomacy. It never turns friendly adjacency into
hostility or treats every boundary as a contest.

Repair runs at most two passes for compact/mixed. It considers only a non-seed
controlled room with no own controlled neighbor. A move must join an eligible other
Faction's existing controlled territory, and must not increase the donor's component
count. Because the donor's isolated singleton is removed and the receiver is joined,
the total controlled component count strictly decreases. No alternating non-improving
moves, hidden cache restoration or unbounded optimization. The isolated-component
counterexample test confirms a real accepted move and protected seeds.

## Frontiers, relations and statistics

Frontiers are derived from finalized controls and normal physical edges. Room pairs
are canonical and unique, and record exact edge distance/via plus both Faction sets.
Equal owner/contender sets and two unclaimed endpoints yield no frontier. Otherwise:

- Any unclaimed endpoint: `unclaimed-boundary`.
- Any contested endpoint: `contested-boundary`.
- Different controlled owners: `faction-boundary`.

A two-Faction union resolves its explicit relation, default unknown; other unions use
null. The boundary does not modify diplomacy, Graph edges or corridor-cell ownership.
All room areas use actual occupied cells, never a Piece bounding box. A contested room
is counted once globally and once per participating Faction in participant statistics,
never added to controlled area. Global counts/areas, participation, per-Faction owned/
contested components, seed distances, boundaries and room-count spread are rebuilt.

## Budgets, cancellation and diagnostics

`maxFactionAttempts` means **complete Faction subset evaluations**, across all count
choices in one invocation. `metrics.attempts` counts attempted count choices; it is
not the per-room assignment count. Seed and room assignments have separate counters.
`maxBacktrackSteps` and `maxTotalWorkUnits` are global to the invocation; shared
external budgets include upstream validation, final validation and every retry.

Charged work includes candidate/eligibility rows, matching's internal loops, subset
nodes and coverage, seed candidate comparisons, graph vertices/edges and BFS cells,
Dijkstra scans, expansion candidates/neighbors, repairs, component scans, frontiers,
statistics, JSON-size/hash preparation, and consumed RNG words. Work is deterministic.
No domain clock, Math.random, UUID or time-dependent exit condition is used.

Cancellation is checked at ticks inside nested validators, matching, graph traversals,
selection, expansion, repairs and final validation. No partial Plan is returned.
Public `budget` objects must come from the existing branded budget factory; internal
adapters share the same remaining budget through all upstream validators.

Results retain the existing six-way classification: success, invalid-input,
proven-impossible, search-exhausted, budget-exceeded, cancelled. Exhausting subset
attempts is search-exhausted; Work/backtrack limits are budget-exceeded. Diagnostics
use stage `faction-generation`, a bounded 100 records and terminal-error priority.
Disconnection and imbalance are warnings. Scope/retry metadata never reruns upstream
stages; callers decide whether to change settings or regenerate upstream structure.

## Independent validation

Validation reconstructs Composition/Graph/Placement/Corridors using the existing
internal validators with a shared budget. It independently resolves eligibility from
Context, rebuilds the normal Territory Graph, verifies decisions (count, references,
unique Definition/key/seed, own eligible HQ, exhaustive exclusive room states,
contested capacity and relations), and reconstructs every frontier/statistic.

The validator never runs selection/expansion, consumes no RNG, and does not require
soft-score optimality or exact regeneration of the same decisions. It accepts legal
explicit Relation kinds and legal alternative controls; recomputed derived data must
match. Extra/mixed decision attributes, wrong identities, malformed JSON, false graph
edges/distances, missing rooms, duplicate contests and changed aggregates are rejected.

## GM artifacts and information separation

```sh
node --import tsx scripts/faction-generation-smoke.ts
node --import tsx scripts/faction-generation-smoke.ts --json
node --import tsx scripts/faction-generation-smoke.ts --svg
node --import tsx scripts/faction-generation-benchmark.ts
```

The smoke fixture represents a ruined castle with two named Factions, ordinary and
secret routes. Names are display metadata only. It runs without DOM, React, Zustand
or IndexedDB, validates every stage, exports/imports a Recipe, changes source libraries
and reproduces all upstream Plans and the final territory Plan.

![GM Faction Territory debug](../images/faction-territory-debug.svg)

The SVG reuses Placement/Corridor layers and the existing Faction color palette. It
fills actual occupied cells, hatches contests, shows unclaimed cells, seed/HQ markers,
room keys, a full Faction-key legend, component details in titles and dotted frontier
links. Short `F1` labels correspond to full `faction-0001` legend keys. Names are XML
escaped. Colors repeat after the existing eight-color palette; keys keep identity.
It is a GM diagram, not a player-safe map or exact corridor-cell border ownership.
JSON explicitly identifies audience `gm`. Both artifacts are size-bounded.

No Plan data is passed to Player publishing, no Player export option is provided, and
hiding a secret drawing layer is not a Player projection. Existing publish document
builders still whitelist public Faction name/description and omit private control,
relations, headquarters, internal keys and secret paths. Existing publishing/privacy
regressions are run unchanged.

## Phase 3-08 handoff

Consumers join room controls by Room Key, then Plan Faction keys to Definition IDs
in the immutable Context catalog. Use separate information for room ownership,
contenders, Entity membership and Encounter roles:

| Existing role | Plan input |
|---|---|
| room-controller | One controlled owner's key → selected Definition |
| room-contender | Each contested participant's key → selected Definition |
| any-faction | All planned Factions, then template/Definition/member selection checks |

Resolve Monster/NPC `memberSelection` through the existing Faction Resolver, and
intersect Dungeon/Room Theme Content selections as the Encounter Resolver already
does. HQ and frontiers are optional planning context, not Entity membership. A missing
Relation is unknown, never neutral. A downstream stage may not alter this Plan to
satisfy an Encounter. Formal UUID/Document adapters remain Phase 3-10 work.

## Known bounds

- One seed per Faction; Definition duplication prohibited; zero or many Factions follow
  the existing range. No persistent diplomacy, territory ratio or new public setting.
- Count/subset selection and seeds can backtrack. Control hard feasibility is reduced
  exactly as above; repair optimizes only isolated components, not a global score.
- Eligible distance is an abstraction and can traverse eligible rooms controlled by
  other Factions. Owned-region components explicitly do not.
- Shared components can create O(V²) physical pairs, as in Phase 3-06. Explicit graph
  lists preserve their meaning. Large dense cases may reach the configured Work budget.
- Debug export has a 2 MiB bound; Plan validation has a 4 MiB bound. No long-term GM
  debug import guarantee. Persistent DB remains v7, Dungeon JSON remains 1.7.0.
- This work does not solve difficult upper-scale upstream Routing search failures.

## Quality and measured results (2026-11-30)

- **Before: 1,140 tests. Added: 31 tests. After: all 1,171 passed.**
- `npm run build` (TypeScript check + production build) and `npm run lint` passed.
- 60 exhaustive tiny cases (2–6 rooms, 1–3 Factions, all flag combinations):
  40 successes, 20 proven-impossible, all consistent with the independent reference.
- Fixed regressions cover colliding domains, seed lookahead undo, weighted subset
  replacement, shared physical shortcuts, secrets not joining owned components,
  multi-participant contests without duplicate global area, component-reducing repair,
  actual unthemed rooms, rotated nonrectangular cells, cancellation and shared limits.
- 24 direct Plan corruptions are rejected, including changed identities, schema/version,
  missing/duplicate rooms, seed/HQ references, illegal control and extra attributes.
- Fixed 100 Recipe seed strings: Composition 100/100, Graph 100/100, Placement 100/100,
  Routing 70/100, Factions **70/70 reached**, independent validation 70/70, full pipeline
  **70/100**. The remaining 30 reached Routing's Work budget; there were no Faction
  seed/candidate/control failures and no Faction budget failures in this corpus.
- The Faction-enabled Snapshot changes the fingerprint. These use the prior 100 seed
  **strings**, not unchanged old Plans; Phase 3-06's 75/100 routing result cannot be
  compared as the same structural input.
- Full Recipe replay in a separate process reproduces Composition through Factions.
  Unrelated RNG consumption, maximum safe attempt index, source library changes,
  immutable inputs, and RNG-free validation are checked.
- Existing manual Faction control, overlay, Encounter, publishing/Player privacy,
  import/export, DB, Undo and legacy Routing tests passed unchanged.
- GM SVG was rendered with `rsvg-convert` and visually inspected; labels, colors,
  ordinary/secret routes, legend and territory fills were checked.

Raw measurements: [faction-territory-performance-baseline.json](faction-territory-performance-baseline.json).
Runtime: v26.13.1 / darwin arm64. All times are local wall-clock observations,
not guarantees or Plan fields. Each pinned size has three trials and a 10,000,000-unit
Profile budget. These feasible pinned lines isolate this stage; they do not establish
success of arbitrary upstream 200-room automatic layouts.

| Pinned layout | Rooms / Factions | Success | Faction mean / max ms | Work mean / max | Plan bytes mean | Whole pipeline mean ms |
|---|---:|---:|---:|---:|---:|---:|
| small | 8 / 2 | 3/3 | 5.40 / 6.50 | 4513 / 4518 | 5107 | 29.59 |
| medium | 32 / 4 | 3/3 | 16.12 / 16.46 | 42167 / 42173 | 12901 | 77.84 |
| large | 96 / 8 | 3/3 | 54.05 / 56.12 | 367545 / 367715 | 32816 | 251.20 |
| upper | 200 / 8 | 3/3 | 136.31 / 139.72 | 1482346 / 1482545 | 60778 | 645.55 |
| upper-factions | 200 / 50 | 3/3 | 259.48 / 270.87 | 7660339 / 7660862 | 89223 | 785.76 |

All successful pinned results also passed the public independent validator. Pinned
cases had zero Faction budget failures; the reference counterexamples separately
exercise attempts, backtracks and work exhaustion. Seed/room trial counters, accepted
repairs and per-case validation times are retained in the raw report.

| Pinned layout | Seed assignments mean | Room assignments mean | Backtracks mean | Repairs mean | Validator mean ms |
|---|---:|---:|---:|---:|---:|
| small | 2.00 | 6.00 | 0.00 | 0.00 | 4.30 |
| medium | 4.00 | 28.00 | 0.00 | 0.00 | 14.51 |
| large | 8.00 | 88.00 | 0.00 | 0.00 | 44.08 |
| upper | 8.00 | 192.00 | 0.00 | 0.00 | 112.51 |
| upper-factions | 50.00 | 150.00 | 0.00 | 0.00 | 121.02 |

Preference comparison uses the same 18-room pinned geometry and normal edges, three
Factions, 12 seed strings each, rebuilt valid identities for each Profile, and contests
allowed. Cell count equals room count in this fixture.

| Preference | Success | Room-count spread mean | Total owned components mean | Frontiers mean | Contests mean | Unclaimed mean | Eligible mean seed distance* | Faction mean ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| compact | 12/12 | 4.33 | 3.00 | 2.33 | 0.33 | 0.00 | 3.57 | 7.98 |
| distributed | 12/12 | 0.00 | 13.00 | 12.00 | 0.00 | 0.00 | 16.15 | 8.13 |
| mixed | 12/12 | 2.83 | 3.17 | 2.33 | 0.17 | 0.00 | 3.82 | 14.52 |

*Average of per-Faction means, not a room-weighted pooled mean. See the raw report for
per-Faction controlled cells, maximum distances and all work metrics. In these trials,
compact kept three owned components in total; distributed balanced counts but formed
more fragmented territories and boundaries. These observations are fixture-dependent
soft tendencies, not hard guarantees. No unclaimed room was needed here; dedicated
eligibility fixtures test real unclaimed regions instead.

Generated 8-room topology comparisons use five seed strings per style, eight-port
Pieces, a 24×24 map and a 1,000,000-unit budget. Styles are preferences; resulting
actual graph/network statistics can differ from idealized textbook topologies.

| Style | Pipeline reach | Faction success / reached | Mean frontiers on success | Mean owned components | Mean Faction ms |
|---|---:|---:|---:|---:|---:|
| linear | 5/5 | 5/5 | 1.00 | 2.00 | 19.49 |
| branching | 5/5 | 5/5 | 1.00 | 2.00 | 22.05 |
| loop-rich | 2/5 | 2/2 | 3.00 | 2.00 | 19.00 |
| hub-and-spoke | 5/5 | 5/5 | 2.20 | 2.00 | 26.96 |
| mixed | 5/5 | 5/5 | 1.00 | 2.00 | 19.98 |

Unreached topology trials: `topology-loop-rich-0` (routing: budget-exceeded), `topology-loop-rich-3` (routing: budget-exceeded), `topology-loop-rich-4` (routing: budget-exceeded). They are not Faction failures.

The fixed greedy-routing comparison has five trials each. Without merging, physical
additional adjacency is 0 and mean frontiers are 1; with merging, additional adjacency
is 3 and mean frontiers are 3. Both have two owned components in total. Faction selection
and Graph data remain distinct from the real normal-network shortcuts.

The staged exact replay of the 32-room / four-Faction fixture measured the following
existing function boundaries; its final Plan equals the public generator result:

| Combined phase | ms |
|---|---:|
| upstreamValidationCandidateEligibilityAndTerritoryGraph | 14.077 |
| factionSelection | 0.121 |
| seedAssignmentIncludingCommonDistances | 0.259 |
| eligibleDistancesExpansionAndRepair | 0.792 |
| frontiersStatisticsAndComponentEvaluation | 0.197 |
| finalValidatorWithoutRepeatingUpstream | 0.651 |

Individual candidate-resolution, eligibility, graph-build, BFS/Dijkstra and repair
wall-clock subphases are **unmeasured separately**; they are included in the combined
boundaries above and counted by deterministic metrics. No timing hooks were added to
the domain just for a report. Frontier/statistics timing includes connectivity/distance
recalculation. Public validator time includes all upstream validation again.

Memory is process-level observation: Node maxRSS is converted from KiB to bytes and
is cumulative over this whole benchmark process, not an isolated per-case peak.
Heap deltas include GC and can be negative. The maximum observed cumulative RSS was
621.17 MiB. No claim of per-subphase peak memory is made.
No system limits were increased; difficult Routing layouts remain upstream work.
