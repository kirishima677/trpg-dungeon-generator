---
name: complexity-change-analysis
description: Analyze complexity and coupling changes during structural refactoring, including function extraction, state ownership, temporal contracts, and worsening metrics. Use existing project measurements; minor edits need only a scoped comparison.
---

# Complexity change analysis

Use this skill when a refactor changes function/module boundaries, shared state or execution order, or when complexity/coupling/coverage metrics worsen. Do not require a full audit for a local wording or styling change.

## Choose the depth

- Level 1: fix before/after refs, identify changed scope, inspect existing quality evidence, invariant tests and new findings. Reuse valid reports instead of rerunning unrelated expensive tools.
- Level 2: add population/lineage, adjusted CC, percentile boundary, new threshold cases, responsibility groups, coupling, owners/readers/writers and ordering when boundaries/state change or a metric worsens.
- Level 3: add representative hypothetical changes, harness coverage/gaps, independent merge assessment and residual risks when the restructuring is broad or Level 2 leaves uncertainty. Independence means not assuming the implementation succeeded; it does not imply permission to delegate or merge.

Record why the chosen level is sufficient. Escalate an unexplained change; do not force a favorable conclusion.

## Fix the comparison

Identify the real base, current code head, merge-base and master. Protect dirty work. Record Node/package-manager/tool versions, lock/config hashes, classification and percentile method. An old report is evidence for its recorded ref, not automatically the latest baseline. A byte-identical source tree can justify reusing source coverage, but not silently reusing changed Test/Tooling results.

Start from the repository's quality command reference and current architecture/ADR indices. The project's canonical contracts and commands are in [quality guidance](../../../docs/development/quality/README.md), [command reference](../../../docs/development/quality/command-reference.md), [change guide](../../../docs/architecture/change-guide.md) and [ADR index](../../../docs/adr/README.md). Keep project-specific Seed/Golden/DB/publication requirements there rather than copying them into this skill.

## Measure without redefining the gate

Use the existing ESLint/SonarJS results. `analyze:complexity` includes scope summaries; `quality:compare` also writes `complexity-comparison.json` when conditions match and both reports contain the tool.

- Separate Production, Application/Repository/Generator, Test and Tooling; overlapping views are not additive.
- Show function count, total CC, `sum(CC - 1)`, distributions, nearest-rank percentiles, ranks, threshold counts and ratios. Adjusted CC is not the total number of execution paths or essential complexity.
- If p95 changes, compare `ceil(.95*n)` and the number at or below the previous boundary. Function growth alone is not an explanation.
- Cognitive scores reported only above zero allow positive-population summaries. Do not invent all-function means/percentiles or infer missing measurement as zero.
- Compare the facade and all extracted responsibilities. Report movement, added base values, genuinely new predicates, nesting changes and removed logic separately.

The tool's investigation flags trigger explanation, not automatic code changes, new required failures or baseline updates. Missing/incompatible inputs must remain explicit.

## Establish identity and state

Use path, symbol, line **and column**; callbacks can share a name and a line. Inspect Git blobs/diff and signatures. Unchanged blobs and unique normalized AST matches support candidates, but do not prove closure/runtime equivalence. Keep split/merge/manual links with evidence, and leave ambiguous matches unresolved. The current summary helper does not implement semantic lineage.

For new threshold cases, inspect every predicate and classify existing extraction, new validation, ordering/state, error handling or accidental duplication. Review direct and transitive dependencies, runtime/type edges, internal export surface and partial-call-depth limits.

Identify each state's owner, writer, readers, lifetime, aliases and disposal/commit point. Distinguish required order from hidden initialization. Readonly views restrict TS callers, not nested runtime objects; write owners may still need mutable collections. Do not add a generic state machine or runtime guards just to remove assertions or lower scores.

## Test the intended path

Use characterization before risky changes. Compare output, first error, side effects, stored records/revisions and work/order where relevant. Verify that a negative case reaches the intended rejection instead of failing earlier. File coverage must not be apportioned into unsupported function-level rates. Fake success does not establish a real transaction's atomicity.

Keep generator/validator/oracle and public/private projections independent. Do not unify their predicates to improve duplication metrics. Keep behavior changes separate from structural refactoring.

## Explain and conclude

Give the outcome first, then improvement, worsened metrics and causes, unchanged contracts, unmeasured items, evidence and follow-up owners. A small scoped change-impact exercise may compare required files/functions/types/docs/tests and edit candidates; label estimates and never convert LOC into observed cognition, tokens or time.

Classify worsened metrics as Explained and Accepted, Explained with Follow-up, Unexplained, or Uncontrolled. Use A/B/C/D merge recommendations from the current project workflow. Quality-gate success, implementation completion and a merge recommendation are separate facts. A recommendation does not authorize merging, external comments or extra implementation.

This is an initial skill validated against the previous Domain review and the Application/Repository work. More cases are needed before claiming general effectiveness.
