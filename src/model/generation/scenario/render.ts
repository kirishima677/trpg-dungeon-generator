import { canonicalSerialize } from "../canonical";
import type {
  GmScenarioProjection,
  PlayerBriefingProjection,
  ScenarioPlan,
  ScenarioProgressionGraph,
} from "./types";
import { SCENARIO_LIMITS } from "./types";
import type { GenerationContext } from "../context";
import type { RoomPlacementPlan } from "../placement";
import type { CorridorPlan } from "../corridors";
import type { FactionTerritoryPlan } from "../factions";
import type { EncounterEntityPlan } from "../encounters";
import { renderEncounterEntitySvg } from "../encounters/debugExport";
/** Literal source strings, never executable HTML, headings, Markdown links or code fences. */
export const markdownLiteral = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\\", "\\\\")
    .replace(/([`*_{}[\]()#+.!|~-])/g, "\\$1")
    .replace(/\r?\n/g, " / ")
    .trimEnd();
const exact = (v: object, fields: string[]) => {
  if (
    canonicalSerialize(Object.keys(v).sort()) !==
    canonicalSerialize(fields.sort())
  )
    throw Error("Projectionに未許可の属性があります。");
};
const bounded = (s: string) => {
  if (new TextEncoder().encode(s).length > SCENARIO_LIMITS.projectionBytes)
    throw Error("Markdownの16 MiB上限です。");
  return s;
};
export function renderGmScenarioMarkdown(p: GmScenarioProjection): string {
  exact(p, ["audience", "title", "sections", "progression"]);
  if (p.audience !== "gm") throw Error("GM Projectionが必要です。");
  const lines = ["# " + markdownLiteral(p.title), ""];
  for (const section of p.sections) {
    exact(section, ["heading", "paragraphs"]);
    if (!section.paragraphs.length) continue;
    lines.push(
      "## " + markdownLiteral(section.heading),
      "",
      ...section.paragraphs.map((s) => "- " + markdownLiteral(s)),
      "",
    );
  }
  return bounded(lines.join("\n"));
}
export function renderPlayerBriefingMarkdown(
  p: PlayerBriefingProjection,
): string {
  exact(p, [
    "audience",
    "title",
    "background",
    "hook",
    "objectives",
    "notice",
    ...(p.knownInformation !== undefined ? ["knownInformation"] : []),
  ]);
  if (p.audience !== "player") throw Error("Player Projectionが必要です。");
  const lines = [
    "# " + markdownLiteral(p.title),
    "",
    "## 背景",
    "",
    markdownLiteral(p.background),
    "",
    "## 冒険への導入",
    "",
    markdownLiteral(p.hook),
    "",
  ];
  if (p.knownInformation?.length)
    lines.push(
      "## 現時点で判明している情報",
      "",
      ...p.knownInformation.map((s) => "- " + markdownLiteral(s)),
      "",
    );
  if (p.objectives.length)
    lines.push(
      "## 冒険の目的",
      "",
      ...p.objectives.map((s) => "- " + markdownLiteral(s)),
      "",
    );
  lines.push("## GMからの案内", "", markdownLiteral(p.notice), "");
  return bounded(lines.join("\n"));
}
export function renderScenarioProgressionMermaid(
  g: ScenarioProgressionGraph,
): string {
  const nodes = new Map(g.nodes.map((n, i) => [n.key, `n${i}`])),
    lines = [
      "flowchart TD",
      "  %% Conditions are authoritative. Optional edges under ANY are alternatives, not conjunctive requirements.",
    ];
  for (const n of g.nodes) {
    if (
      !/^(hook|clue|event|objective|resolution)-[0-9]{4}$/.test(n.key) ||
      !["hook", "clue", "event", "objective", "resolution"].includes(n.kind)
    )
      throw Error("進行ノードが不正です。");
    lines.push(`  ${nodes.get(n.key)}["${n.key} / ${n.kind}"]`);
  }
  for (const d of g.dependencies) {
    const a = nodes.get(d.prerequisiteNodeKey),
      b = nodes.get(d.dependentNodeKey);
    if (!a || !b || !["required", "optional", "informational"].includes(d.kind))
      throw Error("進行辺が不正です。");
    lines.push(
      `  ${a} ${d.kind === "required" ? "-->" : "-.->"}|${d.kind === "optional" ? "OR alternative" : d.kind}| ${b}`,
    );
  }
  return bounded(lines.join("\n") + "\n");
}
export const exportScenarioDebugJson = (plan: ScenarioPlan) =>
  canonicalSerialize({
    schemaVersion: "1.0.0",
    type: "scenario-plan",
    audience: "gm",
    plan,
  });
export function renderScenarioDebugSvg(
  context: GenerationContext,
  placement: RoomPlacementPlan,
  corridors: CorridorPlan,
  factions: FactionTerritoryPlan,
  contents: EncounterEntityPlan,
  plan: ScenarioPlan,
): string {
  let base = renderEncounterEntitySvg(
    context,
    placement,
    corridors,
    factions,
    contents,
  ).replace(
    "GM用：Encounter・Entity / 赤点線：勢力境界",
    "GM用：Scenario / 緑：推奨開始 / 赤：主要目的 / 青：手掛かり案",
  );
  const parts: string[] = [];
  const primary = new Set(
    plan.keyLocations
      .filter((l) =>
        l.relatedObjectiveKeys.includes(
          plan.objectives.find((o) => o.priority === "primary")!.key,
        ),
      )
      .map((l) => l.roomKey),
  );
  for (const room of placement.rooms) {
    const start = room.roomKey === plan.startingLocation.roomKey,
      target = primary.has(room.roomKey),
      clue = plan.clues.some(
        (c) => c.source.kind === "room" && c.source.roomKey === room.roomKey,
      );
    if (!start && !target && !clue) continue;
    for (const cell of room.cells)
      parts.push(
        `<rect x="${cell.x * 24 + 1}" y="${cell.y * 24 + 1}" width="22" height="22" fill="none" stroke="${target ? "#dc2626" : start ? "#059669" : "#2563eb"}" stroke-width="2.5"/>`,
      );
    const a = room.cells[0];
    parts.push(
      `<text x="${(a.x + 0.5) * 24}" y="${(a.y + 0.3) * 24}" text-anchor="middle" font-size="8" fill="#111827" stroke="#fff" stroke-width="2" paint-order="stroke">${start ? "S " : ""}${target ? "O1 " : ""}${clue ? "C" : ""}</text>`,
    );
  }
  const end = base.indexOf("</svg>");
  base = base.slice(0, end) + parts.join("") + base.slice(end);
  if (new TextEncoder().encode(base).length > SCENARIO_LIMITS.debugBytes)
    throw Error("GMシナリオSVGは2 MiBまでです。");
  return base;
}
