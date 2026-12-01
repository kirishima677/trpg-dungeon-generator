# Phase 3-08: Encounter & Entity Generator

## Scope and public API

`src/model/generation/encounters` generates adventure content after the validated
Composition → Graph → Placement → Corridors → Faction Territory pipeline. It keeps
Room Theme required Content, Encounter entities, and independent optional Content
as three separate origins. It creates no DungeonDocument, persistent IDs, DB records,
Entity coordinates, battle AI, scenario prose, or new UI.

```ts
import {
  generateEncountersAndEntities,
  validateEncounterEntityPlan,
  exportEncounterEntityDebugJson,
  renderEncounterEntitySvg,
  renderEncounterRoomReport,
} from '../../src/model/generation/encounters';

const result = await generateEncountersAndEntities(
  context, composition, graph, placement, corridors, factions,
  { attemptIndex: 0, budget: sharedBudget, signal },
);
if (result.status === 'success') {
  const validation = await validateEncounterEntityPlan(
    context, composition, graph, placement, corridors, factions, result.plan,
  );
}
```

The functions are async, like prior stages. Cancellation uses the existing `signal`
contract (`Pick<AbortSignal, 'aborted'>`). A branded built Context and budget are
required; serialized input must be restored through the Recipe builder. The public
validator accepts unknown Plans, consumes no RNG and returns
`{ valid, diagnostics, metrics }`. Success/failure results have the same six statuses
as earlier generators; failures never expose a partial Plan.

Version: **encounter-entity-generation-v1**; Plan schema: **1.0.0**. Input Recipe,
Dungeon JSON 1.7.0 and DB v7 schemas are unchanged. Changes to selection, search,
allocation, stream paths, quantity distribution, capacity policy or Work units must
be treated as generation-version changes.

Initial master was **ce52e56**, with Phase 3-07 merged in PR #34. Baseline verification:
**1,171 tests passed; TypeScript/build and lint passed**.

## Existing model audit and specification adjustments

| Existing contract | Implementation decision |
|---|---|
| Content kinds | `monster`, `treasure`, `trap`, `object`, `npc`, `event`. Furniture is represented by existing `object`; no new kind. |
| ContentDefinition | Has descriptions, GM notes and attributes, but no visibility, placement override, intrinsic appearance weight or affiliation field. |
| EntityInstance | One quantity-bearing Group in a room; only Monster/NPC can have a Faction; no room-local physical coordinates. |
| RequiredContentEntry | Fixed integer quantity and Entity edits. No range, Dice, or Faction field. One Group per Entry, including distinct Entries pointing to the same Definition. |
| Encounter entries | Fixed Definition or Selection, required/optional, integer-range quantity, optional Monster/NPC Role, explicit Entity edits/visibility. |
| Encounter roles | Existing names: `room-controller`, `room-contender`, `any-faction`. All bound roles are distinct, including optional ones. |
| Primary Faction role | Must satisfy that Faction Definition's Encounter selection as well as role selection/location. |
| Faction relations | Six symmetric existing kinds; missing relation is unknown, never automatically neutral or hostile. |
| QuantitySpec | Exactly `{min,max}` with positive integers ≤1,000,000. Existing `resolveQuantity` is reused without rejection/resampling or coercion. Dice parser remains available separately, but Dice quantities are outside this storage contract. |
| Optional Content rule | Existing field is `quantityPerGroup`, not conceptual `quantity`. Duplicate scope is one room/kind within independent optional generation. |
| Entity limits | Profile `maxTotalEntities` counts Groups; also 500 total, 50/room, quantity ≤1,000,000, Snapshot ≤256 KiB, aggregate Snapshot materialization payload guarded at 8 MiB. |
| Encounter limits | 200 total, 20/room, optional lower Profile total cap; desired counts are not mandatory dungeon-wide minima. |
| Manual exceptions | Manual warning acceptance is preserved; generation does not silently accept incompatible themes, roles, relations or required entries. |

### Shared Resolver rather than a synthetic Document

The existing Encounter Resolver now exposes a generic `EncounterResolutionFacts`
view and `resolveEncounterFacts`. The old `resolveEncounter` remains its compatible
DungeonDocument adapter, and manual placement keeps the same full FactionInstance
result types. Generation supplies only read-only room geometry/theme, Definition
references, control, relations, connected-room count and Content catalog. It creates
neither a synthetic DungeonDocument nor temporary persistent Instances/UUIDs.

All actual selection, applicability, primary-role, distinctness, Relation and Entry
intersection rules run through that shared Resolver. Work hooks default to a no-op
for manual callers. A direct parity test compares manual and facts results, and the
existing manual placement/editor/publishing suite runs unchanged.

`resolveEncounter.applicable` includes warnings for unavailable *optional* entries.
Generation uses hard applicability/role errors and `conditionWarnings`, then verifies
all required Entry candidate sets. An unavailable optional Entry is an explicit skip;
it does not invalidate an otherwise complete Encounter.

### Connected-room conditions retain their existing meaning

The manual Resolver counts distinct neighbors of successfully routed **logical
connections, including secret connections**. `minConnectedRooms`/`maxConnectedRooms`
keep that exact contract. The Plan explicitly labels it
`successful-logical-all-types`, never “normal degree.” Room facts separately expose
normal logical degree and normal physical adjacency count. Normal traversal and
territory still exclude secrets. Shared network shortcuts are not substituted for
logical neighbor conditions. The merge regression fixes a normal physical clique
whose logical degree is only 1–2; a minimum of 3 does not become applicable.

### Optional Encounter wishes in preflight

Older preflight treated zero Encounter weight/candidates or too few unique Templates
for a desired count as a whole-generation impossibility. Phase 3-08 explicitly makes
those opportunities optional. These two diagnostics retain their codes but become
warnings with NOT_EVALUATED state; a usable Context can record normal skips. Required
Room Content contradictions and malformed references/weights keep their existing
errors. Two old severity expectations were updated to the new documented semantics.

## Plan, origins and identity

The immutable EncounterEntityPlan holds:

- Full input fingerprint and normalized SHA-256 identities for Composition, Graph,
  Placement, Corridors and Faction Territory, with upstream execution versions and
  attempts plus the nonnegative safe-integer Encounter attempt index.
- Deterministic accepted `encounter-0001` / `entity-0001` keys. Failed candidates do
  not advance counters. No UUID, Date.now, Math.random or locale-dependent sorting.
- Planned Encounters: room/Template references, Role→Faction-key bindings, reciprocal
  Entity keys, generated slot index, GM-only visibility and explicit public description.
- Planned Entities: room/Content/kind, quantity, Faction key or null, Entity edits,
  visibility and a discriminated origin.
- Room summaries, chance/count/skip decisions, optional Entry skips, independently
  derived statistics and evaluated constraint metadata.

Definition IDs refer exclusively to the Recipe's immutable Snapshot. A later library
edit/delete cannot change selected metadata. `normalizeEntityContentSnapshot` validates
Entity-compatible source snapshots; `normalizeEntityEdits` supplies the same placement
edit/quantity/visibility validation as manual entities. Repeating a Definition does
not duplicate its whole Snapshot into every Plan row; Phase 3-10 resolves the pinned
Recipe ID, not the current live library.

Origins are separate namespaces:

| Plan origin | Scope and meaning |
|---|---|
| `room-theme-required` | `(Room Key, Room Theme ID, Required Entry ID)` once each |
| `encounter-entry` | `(Encounter Key, Entry ID)`, plus Role ID when declared |
| `optional-generated` | `(Room Key, Content Kind, local slot index)` |

No deduplication or quantity merging across origins. Validation uses tagged internal
keys, so opaque IDs such as Room Theme `monster` and Required Entry `content-monster`
cannot accidentally collide with optional Definition-duplicate tracking.

## Required Content and capacity ordering

All required Group counts are evaluated before optional opportunities. They must fit
Profile/global Group capacity and per-room capacity. Their Definition, kind, Selection,
Snapshot compatibility, fixed quantity and edits are checked. Arbitrary optional
appearance weight zero does not cancel a valid explicit required Entry.

All required Room Content is generated first. Next, every accepted Encounter's
required block is completed. Only after all selected Encounter required blocks are
reserved/generated do Encounter optional entries run. Independent optional Content
runs last. Quantity does not consume extra Group slots: a required group of ten is
one Group, not ten Entity records.

Existing Composition validation already verifies these same required sources/counts.
Some proof conditions therefore occur **upstream**, before a valid Composition Plan
can reach this generator. The tiny-reference test explicitly confirms a required
capacity contradiction in Composition, without presenting that as a new Encounter
stage proof. This stage rechecks required conditions rather than trusting a cached
search result. It never fills a required origin with an unrelated Encounter entity.

For later Snapshot materialization, the validator also accumulates per-Entity
metadata plus the pinned Content Snapshot size. Exceeding 8 MiB during generation
is a budget result with no Plan; an imported oversized Plan is invalid. This is a
planning guard, not a guarantee about eventual Document serialization after UUID
mapping. Phase 3-10 must still validate the actual full Document and its aggregate
JSON/Encounter limits atomically.

## Encounter allocation and weighted selection

Each room gets separate chance and desired-count streams. Probabilities 0/1 and
fixed ranges consume no unnecessary local RNG words. Disabled Encounters still
permit required Room Content and independently enabled optional Content.

Selected rooms are shuffled once on a dedicated allocation stream, then visited in
rounds over desired slots. Global cap 200/Profile cap and room cap 20 are checked.
This avoids always favoring the first Room Key. It does not promise globally optimal
coverage under a shared capacity. Both wishes and achieved counts are retained.

Per slot, candidates come from preflight's existing Dungeon Theme/static resolver,
positive appearance weights, then room applicability, roles and Entry feasibility.
A weighted permutation without replacement orders Template attempts; a failed
Template can be replaced by another. Exact negative `(room, Template)` feasibility is
cached within the invocation so later slots do not keep rerolling an impossible pair.
Budget/cancellation stops are never cached as proofs. Non-repeat scope is the same room. Other rooms
may use the same Template, and accepted prior Templates are not repeatedly retried
when repetition is forbidden.

No applicable Template is a normal `no-template` skip. Total-cap, Entity-capacity,
chance-missed, disabled and partially unfilled states remain distinct. Ordinary chance
misses are aggregated rather than emitted as hundreds of warnings. Wishes do not
become a new mandatory Encounter minimum.

## Joint Role Binding and atomic Encounter generation

The shared Resolver builds role domains from control, Definition selection and
primary-Faction Encounter policy. Required roles use the existing augmenting matching
engine for a safe distinct-representative relaxation. Search then uses required-first,
fewest-candidates ordering and deterministic shuffled candidate order.

At leaves it reuses the Resolver for Relations and Entry intersections. A required
Entry must have a legal weighted Content candidate and, when declared, a bound Role.
A locally legal Role can be undone if its Faction Member Selection excludes required
Content. No territory, diplomacy, Definition or upstream geometry is changed. Optional
roles try legal bindings and can fall back to unbound; dependent optional entries then
skip with `unbound-role`.

Each candidate is fully checked for required Group capacity and all required Entry
candidate sets **before any of its entities are appended**. Failed binding/Template
branches restore chosen roles and used Factions; they consume no persistent IDs,
Groups or prior Encounter state. On acceptance, the complete required block is
published into private invocation state. Ordinary failures leave no orphan entities.
A cancellation, RNG retry limit, or budget interruption aborts the whole invocation,
so even an interrupted private append sequence cannot escape as a partial successful
Plan. Optional entries are subsequently added or explicitly skipped.

Why no exponential Content/quantity search: under the current domain there are no
Content-specific cell collisions, per-Definition capacities, tactical difficulty or
individual-count capacity constraints. Once roles and legal candidates are resolved,
any allowed Content and in-range quantity fit the same **one Group** slot. Selection
can therefore use ordinary weighted choice and existing uniform integer quantity,
without conditioning the distribution by repeated draws. The CSP lives in Templates,
Role bindings, Entry feasibility and Group capacity; no new hard rule is invented to
force more backtracking.

## Content selection, quantities and affiliation

Encounter Entry candidates use the original resolver intersection:

`Entry policy ∩ Dungeon Theme ∩ Room Theme ∩ kind ∩ bound Faction members (Monster/NPC)`.

`all`, `filtered`, `explicit`, `none`, Include/Exclude and tag semantics are unchanged;
empty sets never fall back to the full catalog. Fixed Entry sources remain explicit
and ignore arbitrary appearance weights. Selection sources use Profile per-Definition
weight, falling back to the kind's existing `defaultWeight`. Zero is excluded; actual
candidate weight totals must fit the existing 2³² sampling contract in generation and
validation. There is no intrinsic ContentDefinition weight field to invent.

Required Room entities and independent optional entities stay unaffiliated. Role-bound
Monster/NPC entities use exactly the resolved Faction. Neither room ownership nor
Faction name/description implies membership. An any-faction visitor can belong to a
Faction different from the controller; contested/unclaimed rooms remain valid locations.
Object, Treasure, Trap and Event are never assigned Monster/NPC-only member rules.

Encounter optional entries have no newly invented probability. They are included if
candidates, declared Role and capacity allow; otherwise the skip reason is recorded.
Independent optional settings do not turn Encounter optional entries off.

Independent optional generation evaluates chance/count per `(room, kind)`, then uses
a separate shuffled allocation order and slot rounds. Duplicates are scoped only to
this independent source's room/kind. Required or Encounter groups do not disqualify a
Definition. Optional kinds can be independently disabled. Quantity uses the existing
`quantityPerGroup` integer range; every kind keeps its own local RNG.

## Random streams and replay

Full upstream identities bind Plan provenance and are always validated before RNG.
For *local sampling*, the stream scope is a SHA-256 of upstream execution versions/
attempts and sorted Room Keys, rather than the entire input fingerprint. The existing
factory already supplies the Recipe seed. This prevents an unrelated optional Entry
or kind toggle from changing every local draw merely by changing the fingerprint.

Paths include stage/version, scope, Encounter attempt, room, opportunity slot,
Template, Role/Entry ID or Content kind, and separate chance/count/content/quantity
suffixes. Allocation has its own stream. Candidate set/capacity/upstream structure
changes can still legitimately change accepted decisions. Other stages' streams are
never consumed. The isolation test compares room-keyed quantities rather than global
Entity sequence numbers, which can legitimately shift when other Groups are added.

## Work budget, cancellation and failure classification

`maxEncounterAttempts` counts attempted **Template candidates**, across all rooms and
slots in the invocation. Role binding trials, Content candidate evaluations and
quantity draws have separate counters. `maxBacktrackSteps`, Profile Work budget and
optional external shared budget apply globally, including all upstream and final
validators. They are never refunded after a rejected branch.

The shared Resolver charges occupied cells, roles/Faction candidates and a per-Entry
Content-intersection scan charge of `1 + 48 × (catalog size + 1)`. Other ticks cover
matching internals, candidate permutations, Entity/Entry loops, quantity RNG words,
capacity, byte-size preparation, room/faction/kind statistics and validator scans.
These are deterministic versioned Work units, not CPU nanoseconds or promises that
all configurations fit the default budget.

Cancellation is checked within those loops and nested validators. Attempt, backtrack,
Work and generated-size limits return budget-exceeded, including during optional
stages or final validation. They are not silently converted to planned skips. A bounded
RNG retry failure is search-exhausted. Only proven mandatory contradictions are
proven-impossible; missing optional Templates is not one. Invalid references, versions,
settings and Plans are invalid-input. Diagnostics are bounded at 100 with terminal
error priority, stable stage `encounter-entity-generation` and relevant room/role/
Entry/content IDs. No upstream generation is implicitly restarted.

## Independent validation and derived statistics

Public validation constructs a fresh upstream model and validates every prior Plan
using the existing validators and shared adapters. It re-evaluates the common Resolver,
role conditions, Entry policies, eligible snapshots, actual weights, quantities,
affiliation, mutually consistent origins and capacity. It never reads an invocation's
private resolution cache or reruns generation/random draws.

Every room must have complete decision rows and exactly the required origins. Every
Encounter must have all required entries; optional entries have either one entity or
one justified skip. Entity↔Encounter references are reciprocal, same-room, one per
Entry and never orphaned. Disabled/chance-0/chance-1 constraints and range bounds are
checked without reproducing intermediate probability draws. Replay tests separately
verify the sampling outcomes. A legal alternate in-range quantity with rebuilt
statistics is accepted; soft optimization or exact RNG reproduction is not a validity
condition.

All summaries, group counts, quantities, kind statistics, Faction membership/location,
Template/theme/control density, headquarters and frontier-room counts are rebuilt.
Global quantities count individuals; Group limits/counts stay separate. Public fields,
versions, identities and unknown extra attributes are compared against a reconstructed
canonical Plan. Integer totals stay within the existing ≤500 × 1,000,000 bound.

## GM outputs and privacy

```sh
node --import tsx scripts/encounter-generation-smoke.ts
node --import tsx scripts/encounter-generation-smoke.ts --json
node --import tsx scripts/encounter-generation-smoke.ts --svg
node --import tsx scripts/encounter-generation-smoke.ts --report
node --import tsx scripts/encounter-generation-benchmark.ts
```

The pinned ruined-castle smoke contains two Factions, normal and secret corridors,
required objects, controller-bound patrol groups, optional alarm entries and independent
treasure. It validates/replays **all** upstream Plans after Recipe export/import and
source-library changes, without DOM, React, Zustand or IndexedDB.

![GM Encounter and Entity debug](../images/encounter-entity-debug.svg)

SVG reuses Placement/Corridor/Faction rendering and shows room annotations `E` for
Encounter count and `G` for Entity Group count, plus quantity/origin/kind summaries.
These annotations are not physical Entity positions. Titles include GM details and
XML-escaped source names. JSON explicitly has audience `gm`; the room Markdown report
is also GM-only. SVG and room-report sizes are bounded at 2 MiB. Debug JSON uses the existing canonical JSON bound (32 MiB); accepted Plan size is bounded at 12 MiB.

No automatic Player output is added. Source Content attributes, GM notes, hidden
traps/treasure, roles, membership, origins and internal keys are never handed to a
Player view. Existing publication builders continue to whitelist explicit public
descriptions, independently of Encounter/Entity visibility and without metadata
fallback. A test-only bridge passes actual generated metadata through the existing
Player projection and verifies that private snapshots, keys, origins and bindings are
absent. Existing Player/GM/ZIP regressions remain unchanged. Hiding SVG layers is not
an information projection.

## Phase 3-09 / 3-10 handoff and known bounds

Scenario Composer can join Room Key summaries, Encounters and Entities to the prior
composition/territory Plans. Resolve Definition IDs only in the Recipe Snapshot.
Use explicit Entry public descriptions/visibility, never create public text from GM
notes, attributes, Template internal descriptions or names. Membership and control
remain separate. These Plans are immutable input, not something a Composer repairs.

For formal application, Phase 3-10 needs stable maps:

| Planned key/reference | Existing Document field |
|---|---|
| Room Key | Entity/Encounter roomId |
| Faction Key | Monster/NPC factionId and Encounter factionBindings.factionId |
| Encounter Key | Encounter Instance id and Encounter-origin entity reference |
| Entity Key | Entity Instance id |
| Content Definition ID | sourceContentId plus validated Recipe contentSnapshot |
| Template ID | sourceEncounterId plus Recipe encounterSnapshot |
| Required origin | `{type:'room-theme-required', sourceRoomThemeId, requiredEntryId}` |
| Encounter origin | `{type:'encounter', encounterInstanceId:mappedId, entryId}` |
| optional-generated origin | Plan-only today; current Entity format has no such variant. A future adapter must explicitly choose how to preserve Recipe provenance or version the persistent origin format. |

No UUID factory or manual warning-acceptance application path is invoked here.
Formal application must validate the actual combined Document, byte limits and all
ID mappings atomically; generated success is not publication or persistence.

Remaining bounds: no Dice Quantity grammar, no global encounter-density optimum,
no backtracking already accepted optional Encounters to maximize room coverage, and
no Entity cell geometry. Dense Role searches can legitimately hit the shared limits.
Room fact and per-Encounter bound-resolution caches are local to an immutable input;
there is no reuse across different control/Relation inputs. Snapshot byte overflow
stops the invocation rather than silently truncating entities. The known large-layout
Routing failures remain upstream and are still reported separately.

## Quality and measurements (2026-11-30)

**Before: 1,171 tests. Added: 36 tests. After: all 1,207 tests passed.**
`npm run build` (TypeScript + production build) and `npm run lint` passed.

- Tiny exhaustive reference: **54 cases**, 20 with a feasible Encounter and 30 actual
  Encounters across those cases; all accepted decisions matched independent Role,
  Content, quantity and Group-capacity conditions. The required-capacity contradiction
  was proven in the upstream Composition stage, rather than mislabeled as a new
  Encounter failure. Optional wishes are not a proof obligation.
- **41 Plan mutations** are rejected, covering upstream identities, schema/version,
  keys/rooms/Definitions, quantity, membership, visibility/edits, origins, Role bindings,
  reciprocal Entity references, slot indices, summaries, counts and skip records.
- Fixed regressions cover local Role feasibility versus joint distinctness, Member
  Selection-dependent Role backtracking, primary Faction policy, explicit hostile/
  friendly/unknown Relations, contender assignments, final-required-Entry rejection
  without orphan entities, weight-zero required sources, per-room capacity 50,
  maximum quantity, origin namespace collisions, and exact-infeasibility caching.
- Shared/attempt/backtrack budgets, mid-validation cancellation, aggregate Snapshot
  payload limits and invalid inputs never return partial success.
- Full Recipe replay reproduces all Plans in a separate process; maximum safe attempt
  index, unrelated-stage RNG consumption, optional Entry/kind isolation, immutable
  inputs and zero-RNG independent validation are checked.
- A test-only bridge sends actual generated Entity/Encounter metadata through existing
  Player publication projection and confirms the private data is absent. The existing
  manual editor, publishing/ZIP, import/export, Undo, Faction and Routing suite passed.
- GM SVG was rendered with `rsvg-convert` and visually inspected, including room E/G
  annotations, normal/secret paths, territory legend and origin/kind/quantity totals.

Raw data: [encounter-entity-performance-baseline.json](encounter-entity-performance-baseline.json).
Runtime: v26.13.1 / darwin arm64. These are unisolated local wall-clock measurements,
not performance guarantees. No system limits were raised. The standalone size fixtures
use valid feasible pinned line layouts and the existing maximum Profile Work budget
10,000,000. They avoid confusing upstream Routing search limits with this stage's
ability to process an already-valid 200-room input.

### Fixed 100-seed pipeline

| Stage | Success / available |
|---|---:|
| composition | 100/100 |
| graph | 100/100 |
| placement | 100/100 |
| routing | 70/100 |
| faction | 70/70 |
| encounter | 70/70 |
| validated | 70/70 |

Encounter stage success is **70/70 reached**, public independent validation 70/70;
full pipeline success is **70/100**. Upstream stops were **29 Routing Work-budget
results and one Routing search-exhausted result**. They are not Encounter failures.
There were no Encounter-stage mandatory-content, candidate/Role, capacity-budget or
Work-budget failures in this corpus, and no no-template rooms. The fixed-corpus
Template is Faction-independent; controller/contender/any, membership and Relation
constraints are exercised by the smoke, joint-CSP tests and standalone comparisons. It uses the prior
`placement-corpus-0` … `placement-corpus-99` strings with the new Encounter-enabled
Snapshot/fingerprint; it is not the same structural input as Phase 3-07's 70/100
corpus or Phase 3-06's 75/100 corpus.

### Standalone size and catalog cases

Three trials each; Content count includes the original required-content-compatible
catalog. All successful results passed the independent validator too.

| Case | Rooms / Factions | Contents / Templates / Roles | Success | Stage mean / max ms | Work mean / max | Plan bytes mean | Pipeline mean ms |
|---|---:|---:|---:|---:|---:|---:|---:|
| small | 8 / 2 | 7 / 1 / 1 | 3/3 | 76.79 / 115.26 | 30205 / 30206 | 21202 | 150.86 |
| medium | 32 / 4 | 32 / 4 / 2 | 3/3 | 232.86 / 273.11 | 656708 / 656722 | 87644 | 441.78 |
| large | 96 / 8 | 64 / 8 / 2 | 3/3 | 645.49 / 747.24 | 3878490 / 3878497 | 255854 | 1233.67 |
| upper | 200 / 50 | 7 / 1 / 1 | 3/3 | 309.07 / 314.89 | 2473819 / 2473916 | 424217 | 1229.13 |
| catalog-stress | 32 / 4 | 256 / 32 / 3 | 3/3 | 192.13 / 196.35 | 6410265 / 6410278 | 101189 | 298.15 |

Pipeline time adds measured upstream fixture construction/validation to the stage time;
per-stage public calls use their own Profile budget unless a caller explicitly supplies
the shared budget. The separate shared-budget tests verify proper accumulated charging.
No claim is made that arbitrary automatically placed 200-room corridors now succeed.

| Case | Encounters mean | Groups mean | Quantity mean | Role trials mean | Content evaluations mean | Backtracks mean | Validator mean ms |
|---|---:|---:|---:|---:|---:|---:|---:|
| small | 8.00 | 24.00 | 59.00 | 8.00 | 112.00 | 0.00 | 14.95 |
| medium | 32.00 | 128.00 | 328.33 | 72.33 | 672.00 | 0.00 | 49.50 |
| large | 96.00 | 384.00 | 976.33 | 206.67 | 2016.00 | 0.00 | 153.07 |
| upper | 200.00 | 500.00 | 1316.00 | 200.00 | 2800.00 | 0.00 | 207.02 |
| catalog-stress | 32.00 | 160.00 | 425.00 | 126.00 | 896.00 | 0.00 | 67.33 |

The upper case produces 200 Encounters and reaches exactly **500 Entity Groups**:
200 Encounter-required groups, 200 Encounter optional-entry groups and 100 independent
optional groups; another 100 independent wishes are recorded as capacity skips. Group
counts remain distinct from individual quantities. All standalone size cases had zero
stage budget failures. The catalog stress case varies both Template and Role domains;
its input has 256 Content definitions, 32 Templates and three required roles each.

### Chance and weight observations

64 fixed one-room seeds per setting, with valid candidates and no capacity pressure.
Chance-selected rooms and actual output are reported separately; their equality here
is a property of this simple fixture, not a general promise.

| Chance | Encounter opportunities / generated | Optional opportunities / groups |
|---|---:|---:|
| 0 | 0 / 0 | 0 / 0 |
| 0.25 | 18 / 18 | 16 / 16 |
| 0.75 | 50 / 50 | 48 / 48 |
| 1 | 64 / 64 | 64 / 64 |

| A:B weights | Selected Template A / B | Selected optional Content A / B |
|---|---:|---:|
| 1:1 | 28 / 36 | 31 / 33 |
| 20:1 | 61 / 3 | 62 / 2 |
| 1:20 | 2 / 62 | 0 / 64 |

The benchmark asserts endpoint behavior, the direction of the 0.25→0.75 change and
reversed weights, without demanding exact statistical proportions or introducing
flaky tolerances. Separate tests cover range bounds, repetition, per-room caps and
zero-weight fixed/selection distinctions. Capacity pressure changes achieved output
without changing the meaning of the underlying chance decision.

### Faction structure observations

Each case uses a valid six-room structure. Friendly/hostile cases inject explicit
structured Relations and matching Template conditions; unknown requires unknown,
not an inferred diplomacy change. Contested/unclaimed cases re-finalize a valid
Territory Plan and are independently validated by this generator. Other original
contested rooms may remain, so the measured contender room count need not be one.

| Structure | Encounters | Groups | Affiliated groups | Other-owned / contested / unclaimed affiliated groups | No-template rooms |
|---|---:|---:|---:|---:|---:|
| no-faction | 0 | 6 | 0 | 0 / 0 / 0 | 6 |
| single | 6 | 12 | 6 | 0 / 0 / 0 | 0 |
| unknown | 6 | 12 | 6 | 2 / 0 / 0 | 0 |
| friendly | 6 | 12 | 6 | 4 / 0 / 0 | 0 |
| hostile | 6 | 12 | 6 | 4 / 0 / 0 | 0 |
| contested | 2 | 8 | 2 | 0 / 2 / 0 | 4 |
| unclaimed | 6 | 12 | 6 | 1 / 0 / 1 | 0 |

The no-Faction comparison intentionally uses a required Faction role, so it skips
those Encounters while still creating independent optional groups. A separate basic
test proves Faction-free Templates can generate when there are no Factions.

### Abnormal and partial-opportunity cases

| Case | Result | Main reported outcome |
|---|---|---|
| no-template | success | ENCOUNTER_NO_ELIGIBLE_TEMPLATE, ENCOUNTER_NO_ELIGIBLE_TEMPLATE, ENCOUNTER_NO_ELIGIBLE_TEMPLATE, ENCOUNTER_ENTITIES_GENERATED |
| attempt-limit | budget-exceeded | ENCOUNTER_ATTEMPT_LIMIT |
| role-limit | budget-exceeded | ENCOUNTER_BACKTRACK_LIMIT |
| group-cap | success | ENCOUNTER_REQUESTED_COUNT_UNFILLED, ENCOUNTER_REQUESTED_COUNT_UNFILLED, ENCOUNTER_ENTITIES_GENERATED |

No-template/group-cap wishes are planned skips with valid complete Plans. Attempt/
Role-backtrack exhaustion is a budget result and returns no Plan, even though the
Encounter opportunities are optional. Required-capacity failure, invalid Plans,
Snapshot-byte overflow and mid-loop cancellation are covered by tests separately.

### Staged micro-measurement

An exact staged replay at existing function boundaries produced the same final Plan
as the public generator. It uses 32 rooms, four Factions, 32 Contents, four Templates
and two required roles.

| Combined phase | ms |
|---|---:|
| upstreamValidationAndRoomFacts | 15.869 |
| required | 0.023 |
| encounterSelectionRolesContentsQuantity | 20.185 |
| independentOptional | 2.085 |
| statistics | 0.376 |
| finalValidatorWithoutUpstream | 9.512 |

Individual Applicability/Role/Content/quantity/backtrack wall-clock subphases are
**not measured separately**; they are included in the combined Encounter boundary
and deterministic counters. Public validator time includes upstream validation again;
the micro final-validator boundary does not. No clock was placed in a Plan or domain
algorithm just to produce this report.

Memory maxRSS is a cumulative process maximum converted from KiB to bytes, not an
isolated per-case or per-subphase peak. Heap deltas include GC and can be negative.
The observed cumulative process maximum was 501.75 MiB. No per-subphase peak-memory claim is made.

## Phase 3.5-04: independent Validator structure

The public validation entry points remain unchanged. Internal modules now separate envelope/index checks, Encounter references, shared Entity conditions, required/Encounter/optional origins, room decisions, entry coverage, and the existing final recomputation. Existing first errors, diagnostic order, Work tick order, limits and cancellation are preserved. Search/generator predicates were not moved into shared validation helpers. See the [ordered validation guide](../architecture/generation/ordered-validation.md), [ADR-0020](../adr/0020-ordered-independent-validation.md), and the [before/after record](../audits/phase-3.5/domain-refactor-results.md).
