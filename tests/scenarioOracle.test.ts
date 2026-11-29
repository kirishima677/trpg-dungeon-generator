import { test } from "node:test";
import assert from "node:assert/strict";
import { scenarioFixture } from "./fixtures/scenarioFixture";
import { prepareScenarioModel } from "../src/model/generation/scenario/model";
import {
  ScenarioRun,
  ScenarioStop,
} from "../src/model/generation/scenario/runtime";
import {
  SCENARIO_TEMPLATES,
  resolveObjectiveCandidates,
} from "../src/model/generation/scenario/templates";
import { buildScenarioDraft } from "../src/model/generation/scenario/composer";
import {
  makeClue,
  clueNarrative,
} from "../src/model/generation/scenario/narrative";
import { analyzeProgression } from "../src/model/generation/scenario/conditions";
import type {
  ScenarioCondition,
  ScenarioCore,
} from "../src/model/generation/scenario/types";
import { sampleCompositionFixture } from "./fixtures/compositionFixture";
import {
  enableFactionInput,
  factionPipeline,
} from "./fixtures/factionGenerationFixture";
import { enableEncounterInput } from "./fixtures/encounterGenerationFixture";
import { generateFactionTerritories } from "../src/model/generation/factions";
import { generateEncountersAndEntities } from "../src/model/generation/encounters";
import {
  composeScenario,
  validateScenarioPlan,
  buildGmScenarioProjection,
  buildPlayerBriefingProjection,
  renderGmScenarioMarkdown,
  renderPlayerBriefingMarkdown,
} from "../src/model/generation/scenario";
// Independent tiny oracle: integer-index boolean monotone updates over explicit AND/OR trees.
function oracle(core: ScenarioCore, allowGm: boolean) {
  const known = new Set<string>();
  for (const h of core.hooks) known.add(h.key);
  const evalCondition = (c: ScenarioCondition): boolean => {
    switch (c.kind) {
      case "always":
      case "room-visited":
      case "entity-contacted":
      case "entity-obtained":
      case "encounter-resolved":
        return true;
      case "gm-adjudication":
        return allowGm;
      case "all": {
        let result = true;
        for (const child of c.conditions)
          result = evalCondition(child) && result;
        return result;
      }
      case "any": {
        let result = false;
        for (const child of c.conditions)
          result = evalCondition(child) || result;
        return result;
      }
      case "clue-acquired":
        return known.has(c.clueKey);
      case "objective-completed":
        return known.has(c.objectiveKey);
      case "event-triggered":
        return known.has(c.eventKey);
    }
  };
  for (let round = 0; round < 40; round++) {
    const before = known.size;
    for (const clue of core.clues)
      if (
        clue.prerequisites.every((k) => known.has(k)) &&
        evalCondition(clue.acquisitionCondition) &&
        (clue.reliability === "confirmed-fact" || allowGm)
      )
        known.add(clue.key);
    for (const event of core.events)
      if (evalCondition(event.trigger)) known.add(event.key);
    for (const o of core.objectives)
      if (
        o.prerequisites.every((k) => known.has(k)) &&
        evalCondition(o.successCondition)
      )
        known.add(o.key);
    for (const r of core.resolutions)
      if (evalCondition(r.condition)) known.add(r.key);
    if (known.size === before) return [...known].sort();
  }
  throw Error("oracle did not converge");
}
test("1–6 rooms / 1–3 objectives / 0–5 clues agree with an independent monotone AND/OR reference, including escape cycles", async (t) => {
  let cases = 0,
    cycles = 0;
  for (let rooms = 1; rooms <= 6; rooms++) {
    const x = await scenarioFixture(rooms),
      run = new ScenarioRun(x.context),
      model = await prepareScenarioModel(
        x.context,
        x.composition,
        x.graph,
        x.placement,
        x.corridors,
        x.factions,
        x.contents,
        run,
      ),
      candidates = resolveObjectiveCandidates(
        model,
        SCENARIO_TEMPLATES.find((t) => t.id === "exploration")!,
        run,
      );
    for (let clueCount = 0; clueCount <= 5; clueCount++)
      for (let variant = 0; variant < 4; variant++) {
        const draft = buildScenarioDraft(
            model,
            candidates[0],
            candidates[0].roomKey,
            candidates.slice(1, 3),
            run,
          ),
          primary = draft.objectives[0];
        draft.clues = Array.from({ length: clueCount }, (_, i) => {
          const clue = makeClue(
            model,
            primary,
            { kind: "room", roomKey: candidates[0].roomKey },
            `clue-${String(i + 1).padStart(4, "0")}`,
          );
          clue.reliability = variant === 1 ? "gm-proposal" : "confirmed-fact";
          Object.assign(clue, clueNarrative(model, clue));
          return clue;
        });
        for (let i = 0; i < draft.clues.length; i++) {
          const c = draft.clues[i],
            next = draft.clues[(i + 1) % draft.clues.length];
          if (clueCount < 2) continue;
          if (variant === 2)
            c.acquisitionCondition = {
              kind: "all",
              conditions: [
                c.acquisitionCondition,
                {
                  kind: "any",
                  conditions: [
                    { kind: "clue-acquired", clueKey: next.key },
                    { kind: "always" },
                  ],
                },
              ],
            };
          if (variant === 3) c.prerequisites = [next.key];
        }
        if (clueCount)
          primary.successCondition = {
            kind: "all",
            conditions: [
              primary.successCondition,
              {
                kind: variant === 0 ? "all" : "any",
                conditions: draft.clues.map((c) => ({
                  kind: "clue-acquired",
                  clueKey: c.key,
                })),
              },
            ],
          };
        cases++;
        try {
          const result = analyzeProgression(model, draft, run);
          assert.deepEqual(
            result.potentiallyAvailableNodeKeys,
            oracle(draft, true),
          );
          assert.deepEqual(result.withoutGmNodeKeys, oracle(draft, false));
        } catch (e) {
          assert.ok(
            e instanceof ScenarioStop && clueCount >= 2 && variant === 3,
          );
          cycles++;
          assert.ok(!oracle(draft, true).includes(primary.key));
        }
      }
  }
  assert.equal(cases, 144);
  assert.equal(cycles, 24);
  t.diagnostic(
    JSON.stringify({
      cases,
      cycles,
      normalRoomReachability: "all valid upstream rooms",
    }),
  );
});
test("fixed prior 100 seeds include full Scenario validation and both Markdown projections with explicit upstream denominators", async (t) => {
  const input = sampleCompositionFixture();
  enableFactionInput(input, 2);
  enableEncounterInput(input);
  input.profileSnapshot.scale.maxMapWidthCells = 64;
  input.profileSnapshot.scale.maxMapHeightCells = 64;
  input.profileSnapshot.limits.maxTotalWorkUnits = 500000;
  const counts = {
    seeds: 100,
    composition: 0,
    graph: 0,
    placement: 0,
    routing: 0,
    faction: 0,
    encounter: 0,
    scenario: 0,
    validated: 0,
    markdown: 0,
    fallback: 0,
    templates: {} as Record<string, number>,
    failures: {} as Record<string, number>,
  };
  for (let seed = 0; seed < 100; seed++) {
    const x = await factionPipeline(input, `placement-corpus-${seed}`),
      stages = ["composition", "graph", "placement", "routing"];
    for (const [index, stage] of stages.entries())
      if (x.stage === "complete" || stages.indexOf(x.stage) > index)
        counts[stage as "composition"]++;
    if (x.stage !== "complete") {
      const key = `${x.stage}:${x.status}`;
      counts.failures[key] = (counts.failures[key] ?? 0) + 1;
      continue;
    }
    const f = await generateFactionTerritories(
      x.context,
      x.composition,
      x.graph,
      x.placement,
      x.corridors,
    );
    if (f.status !== "success") {
      const key = `faction:${f.status}`;
      counts.failures[key] = (counts.failures[key] ?? 0) + 1;
      continue;
    }
    counts.faction++;
    const e = await generateEncountersAndEntities(
      x.context,
      x.composition,
      x.graph,
      x.placement,
      x.corridors,
      f.plan,
    );
    if (e.status !== "success") {
      const key = `encounter:${e.status}`;
      counts.failures[key] = (counts.failures[key] ?? 0) + 1;
      continue;
    }
    counts.encounter++;
    const s = await composeScenario(
      x.context,
      x.composition,
      x.graph,
      x.placement,
      x.corridors,
      f.plan,
      e.plan,
    );
    if (s.status !== "success") {
      const key = `scenario:${s.status}`;
      counts.failures[key] = (counts.failures[key] ?? 0) + 1;
      assert.notEqual(s.status, "invalid-input", JSON.stringify(s));
      continue;
    }
    counts.scenario++;
    counts.templates[s.plan.selectedTemplateId] =
      (counts.templates[s.plan.selectedTemplateId] ?? 0) + 1;
    if (s.plan.selectedTemplateId === "exploration") counts.fallback++;
    assert.equal(
      (
        await validateScenarioPlan(
          x.context,
          x.composition,
          x.graph,
          x.placement,
          x.corridors,
          f.plan,
          e.plan,
          s.plan,
        )
      ).valid,
      true,
    );
    counts.validated++;
    assert.ok(
      renderGmScenarioMarkdown(
        buildGmScenarioProjection(x.context, s.plan, e.plan, f.plan),
      ).length > 0,
    );
    const player = renderPlayerBriefingMarkdown(
      buildPlayerBriefingProjection(s.plan, e.plan),
    );
    assert.doesNotMatch(
      player,
      /room-|entity-|objective-|clue-|faction-|Encounter|GM判断/,
    );
    counts.markdown++;
  }
  assert.equal(counts.composition, 100);
  assert.equal(counts.graph, 100);
  assert.equal(counts.placement, 100);
  assert.ok(counts.encounter > 0);
  assert.equal(counts.scenario, counts.encounter);
  t.diagnostic(JSON.stringify(counts));
});
