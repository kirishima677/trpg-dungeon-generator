import { test, after } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { unzipSync } from "fflate";
import { integratedFixture } from "./fixtures/integratedGenerationFixture";
import { buildPublishDocument } from "../src/publishing/publishDocumentBuilder";
import { buildPublishMapGeometry } from "../src/publishing/publishMapGeometry";
import { defaultPublishProfile } from "../src/publishing/publishProfile";
import { defaultScenarioGuideOptions } from "../src/publishing/scenario/scenarioGuide";
import { defaultPrintProfile } from "../src/publishing/print/printProfile";
import { defaultPieceSheetSelection } from "../src/publishing/pieceSheet/inventory";
import { defaultPackageProfile } from "../src/publishing/package/packagePlan";
const dom = new JSDOM("");
Object.assign(globalThis, { window: dom.window });
const { createPackageBuilder } = await import(
  "../src/publishing/package/buildPackage"
);
const { renderPublishSvg } = await import(
  "../src/publishing/PublishMapRenderer"
);
after(() => dom.window.close());
test("generated Documents retain private Snapshots for GM while Player Markdown, SVG, HTML, ZIP and manifest exclude private source and persistent IDs", async () => {
  const marker = "HIDDEN9384",
    { candidate: c } = await integratedFixture("castle", marker, (input) => {
      input.dungeonThemeSnapshot!.name = marker;
      for (const p of input.pieces) p.name = marker;
      for (const t of input.roomThemes) {
        t.name = marker;
        t.gmNotes = marker;
        t.description = marker;
      }
      for (const f of input.factions) {
        f.name = marker;
        f.gmNotes = marker;
      }
      for (const x of input.contents) {
        x.name = marker;
        x.gmNotes = marker;
      }
      input.encounters[0].gmNotes = marker;
      input.encounters[0].entries[0].visibility = "public";
      input.encounters[0].entries[0].publicDescription =
        "公開された巡回者の様子。";
    });
  assert.ok(JSON.stringify(c.document).includes(marker));
  assert.ok(c.scenarioDocuments.gmMarkdown.includes(marker));
  assert.ok(!c.scenarioDocuments.playerMarkdown.includes(marker));
  assert.ok(c.scenarioDocuments.playerMarkdown.includes("公開された巡回者"));
  const gm = buildPublishMapGeometry(buildPublishDocument(c.document, "gm")),
    player = buildPublishMapGeometry(
      buildPublishDocument(c.document, "player"),
    );
  assert.equal(
    player.document.connections.some((x) => x.type === "secret"),
    false,
  );
  assert.ok(gm.scene.network.cells.length > player.scene.network.cells.length);
  assert.ok(player.scene.network.cells.every((x) => x.type !== "secret"));
  const svg = renderPublishSvg(player, defaultPublishProfile("player")).svg;
  assert.ok(!svg.includes(marker));
  const profile = {
    ...defaultPackageProfile("player"),
    title: "公開ダンジョン",
    artifacts: ["map-svg", "scenario-guide"] as const,
  };
  const settings = {
    publish: defaultPublishProfile("player"),
    guides: {
      player: defaultScenarioGuideOptions("player"),
      gm: defaultScenarioGuideOptions("gm"),
    },
    print: defaultPrintProfile(),
    pieces: defaultPieceSheetSelection(),
  };
  const result = await createPackageBuilder().build(
      c.document,
      profile,
      settings,
      { allowIncomplete: true },
    ),
    entries = unzipSync(new Uint8Array(await result.blob.arrayBuffer()));
  for (const [path, bytes] of Object.entries(entries)) {
    assert.ok(!path.includes(marker));
    assert.ok(!new TextDecoder().decode(bytes).includes(marker), path);
  }
  assert.ok(entries["manifest.json"]);
  assert.ok(Object.keys(entries).some((p) => p.endsWith(".html")));
});
