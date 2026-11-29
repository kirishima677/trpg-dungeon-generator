import { test, after } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { scenarioFixture } from "./fixtures/scenarioFixture";
import {
  composeScenario,
  buildPlayerBriefingProjection,
  buildGmScenarioProjection,
  renderPlayerBriefingMarkdown,
  renderGmScenarioMarkdown,
  renderScenarioProgressionMermaid,
  renderScenarioDebugSvg,
} from "../src/model/generation/scenario";
const dom = new JSDOM("");
Object.assign(globalThis, { window: dom.window });
const { renderMarkdownToHtml } = await import(
  "../src/editor/markdown/markdownRender"
);
after(() => dom.window.close());
async function sample() {
  const x = await scenarioFixture(3, (i) => {
      const evil =
        "悪い名前\n# injected <img src=x onerror=alert(1)> [x](javascript:alert(1)) ```";
      i.dungeonThemeSnapshot!.name = evil;
      for (const c of i.contents) c.name = evil;
      i.encounters[0].entries[0].visibility = "public";
      i.encounters[0].entries[0].publicDescription = evil;
    }),
    r = await composeScenario(
      x.context,
      x.composition,
      x.graph,
      x.placement,
      x.corridors,
      x.factions,
      x.contents,
    );
  assert.equal(r.status, "success");
  if (r.status !== "success") throw Error();
  return { ...x, scenario: r.plan };
}
test("generated Markdown is a literal, deterministic input compatible with the existing Editor and publication sanitizer", async () => {
  const x = await sample(),
    gm = renderGmScenarioMarkdown(
      buildGmScenarioProjection(x.context, x.scenario, x.contents, x.factions),
    ),
    player = renderPlayerBriefingMarkdown(
      buildPlayerBriefingProjection(x.scenario, x.contents),
    );
  for (const md of [gm, player])
    for (const publication of [false, true]) {
      const html = renderMarkdownToHtml(md, publication),
        page = new JSDOM(html);
      assert.equal(
        page.window.document.querySelectorAll(
          'script,img,iframe,svg,[onerror],a[href^="javascript:"]',
        ).length,
        0,
      );
      assert.ok(page.window.document.body.textContent!.includes("悪い名前"));
      page.window.close();
    }
  assert.match(gm, /^# /);
  assert.match(player, /^# 未知の場所への探索/);
  assert.ok(!player.includes("injected <img"));
});
test("private Scenario changes cannot affect Player titles, headings, metadata, links or counts; no empty private placeholders are emitted", async () => {
  const x = await sample(),
    safe = buildPlayerBriefingProjection(x.scenario, x.contents),
    changed = structuredClone(x.scenario),
    marker = "PRIVATE_TITLE_AND_COUNTS_9384";
  changed.title.text = marker;
  changed.overview.text = marker;
  changed.statistics.objectiveCount = 999;
  changed.objectives[0].title.text = marker;
  changed.roomGuides[0].overview.text = marker;
  changed.clues[0].description.text = marker;
  assert.deepEqual(buildPlayerBriefingProjection(changed, x.contents), safe);
  assert.ok(!JSON.stringify(safe).includes(marker));
  assert.deepEqual(Object.keys(safe).sort(), [
    "audience",
    "background",
    "hook",
    "knownInformation",
    "notice",
    "objectives",
    "title",
  ]);
  const noPublic = {
      ...x.contents,
      entities: x.contents.entities.map((e) => ({
        ...e,
        visibility: "gm-only" as const,
      })),
      encounters: x.contents.encounters.map((e) => ({
        ...e,
        visibility: "gm-only" as const,
      })),
    },
    plan = { ...x.scenario, playerBriefing: { ...safe } };
  delete plan.playerBriefing.knownInformation;
  const projected = buildPlayerBriefingProjection(plan, noPublic);
  assert.ok(!("knownInformation" in projected));
  assert.ok(
    !renderPlayerBriefingMarkdown(projected).includes(
      "現時点で判明している情報",
    ),
  );
});
test("GM Mermaid labels use only validated internal node keys and mark OR alternatives; SVG annotations never introduce Entity coordinates", async () => {
  const x = await sample(),
    mermaid = renderScenarioProgressionMermaid(x.scenario.progression);
  assert.ok(!mermaid.includes("悪い名前"));
  assert.match(mermaid, /Conditions are authoritative/);
  const forged = structuredClone(x.scenario.progression);
  forged.nodes[0].key = 'bad"] --> injected';
  assert.throws(() => renderScenarioProgressionMermaid(forged));
  const svg = renderScenarioDebugSvg(
    x.context,
    x.placement,
    x.corridors,
    x.factions,
    x.contents,
    x.scenario,
  );
  const doc = new JSDOM(svg, { contentType: "image/svg+xml" });
  assert.equal(doc.window.document.querySelectorAll("script").length, 0);
  assert.match(svg, /Scenario/);
  assert.match(svg, /O1/);
  assert.match(svg, /not Entity coordinates/);
  doc.window.close();
});
