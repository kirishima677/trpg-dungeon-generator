import { git, category, target, stamp } from "./common";
export function collectHistory() {
  // First-parent deltas partition history: merged branch commits are never added a second time.
  const history = git([
    "log",
    "--first-parent",
    "--reverse",
    "--format=%H%x09%P%x09%s",
    target,
  ])
    .toString()
    .trim()
    .split("\n")
    .map((row) => {
      const [commit, parents, subject] = row.split("\t");
      const parent =
        parents.split(" ")[0] || "4b825dc642cb6eb9a060e54bf8d69288fbee4904";
      const raw = git([
        "diff",
        "--no-renames",
        "--numstat",
        "-z",
        parent,
        commit,
      ])
        .toString()
        .split("\0")
        .filter(Boolean);
      const delta = raw.map((v) => {
        const [a, d, ...p] = v.split("\t");
        return {
          path: p.join("\t"),
          added: a === "-" ? null : Number(a),
          deleted: d === "-" ? null : Number(d),
          category: category(p.join("\t")),
        };
      });
      const added = git([
        "diff",
        "--no-renames",
        "--diff-filter=A",
        "--name-only",
        "-z",
        parent,
        commit,
      ])
        .toString()
        .split("\0")
        .filter(Boolean).length;
      const phaseMappings = [
        ["seeded-random", "3-01"],
        ["generation-profiles", "3-02"],
        ["room-composition", "3-03"],
        ["dungeon-graph", "3-04"],
        ["room-placement", "3-05"],
        ["corridor-generation", "3-06"],
        ["faction-territory", "3-07"],
        ["encounter-entity-generation", "3-08"],
        ["scenario-composer", "3-09"],
        ["integrated-dungeon-generation", "3-10"],
        ["dungeon-generation-ui", "3-11"],
        ["phase-2-5", "2.5"],
        ["mvp-dungeon", "1"],
        ["copilot/add-markdown", "1/markdown"],
        ["connector-system-mvp", "2/connector"],
        ["orthogonal-connector", "2/orthogonal"],
        ["obstacle-avoiding", "2/obstacles"],
        ["dynamic-corridor", "2/dynamic-corridor"],
        ["corridor-network", "2/junctions"],
        ["corridor-grid", "2/grid"],
        ["piece-editor", "2/piece-editor"],
        ["room-information", "2/room-info"],
        ["publishing-map", "2/map-export"],
        ["scenario-guide", "2/html-guide"],
        ["print-pdf", "2/print"],
        ["piece-print", "2/piece-sheets"],
        ["zip-publication", "2/zip"],
        ["publication-refactor", "2/refactor-high"],
        ["piece-preview", "2/refactor-medium"],
        ["window-lazy", "2/refactor-low"],
        ["content-library", "2/content"],
        ["room-entities", "2/entities"],
        ["dungeon-themes", "2/dungeon-theme"],
        ["room-themes", "2/room-theme"],
        ["encounter-templates", "2/encounter"],
        ["/factions", "2/faction"],
      ];
      return {
        commit,
        parent,
        subject,
        phase:
          phaseMappings.find(([key]) => subject.includes(key))?.[1] ??
          "other/unclassified",
        mappingConfidence: subject.startsWith("Merge pull request")
          ? "branch-name evidence"
          : "inferred/unclassified",
        files: delta.length,
        newFiles: added,
        added: delta.reduce((n, d) => n + (d.added ?? 0), 0),
        deleted: delta.reduce((n, d) => n + (d.deleted ?? 0), 0),
        byCategory: Object.fromEntries(
          [...new Set(delta.map((d) => d.category))].map((c) => [
            c,
            {
              added: delta
                .filter((d) => d.category === c)
                .reduce((n, d) => n + (d.added ?? 0), 0),
              deleted: delta
                .filter((d) => d.category === c)
                .reduce((n, d) => n + (d.deleted ?? 0), 0),
            },
          ]),
        ),
      };
    });
  return {
    ...stamp(),
    method:
      "first-parent commit deltas vs first parent, no-renames, initial empty tree; physical changed lines, not current SLOC; branch name mappings are evidence, unclassified changes stay explicit",
    commits: history,
  };
}
