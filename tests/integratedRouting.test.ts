import "fake-indexeddb/auto";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import {
  integratedFixture,
  integratedTime,
} from "./fixtures/integratedGenerationFixture";
import { createConnectionSceneResolver } from "../src/editor/connectors/corridor/connectionScene";
import { resolveFixedConnectionRoute } from "../src/editor/connectors/routing/connectionRouter";
import { createOccupancyGrid } from "../src/editor/connectors/routing/occupancyGrid";
import { useDungeonStore } from "../src/store/dungeonStore";
import { db } from "../src/db/db";
import { greedyRoutingFixture } from "./fixtures/fixedRoutingFixture";
import {
  fixedRoutingFixture,
  singleCellPiece,
} from "./fixtures/fixedRoutingFixture";
import { scenarioFromLayout } from "./fixtures/scenarioFixture";
import { composeScenario } from "../src/model/generation/scenario";
import { buildIntegratedPlan } from "../src/model/generation/integrated/validation";
import {
  generationIdentity,
  initialAttempts,
} from "../src/model/generation/integrated/runtime";
import {
  assembleDungeonDocument,
  compareDocumentWithPlan,
} from "../src/application/generation/assembly";
import {
  parseDungeonJson,
  buildExportEnvelope,
} from "../src/utils/exportImport";
after(async () => {
  await db.delete();
});
test("direct Connection geometry and openings remain direct through Document Assembly", async () => {
  const piece = singleCellPiece("direct-piece", ["east", "west"]),
    x = await scenarioFromLayout(
      await fixedRoutingFixture(
        3,
        2,
        [
          { piece, x: 0, y: 0 },
          { piece, x: 1, y: 0 },
        ],
        [[0, 1, "door"]],
      ),
    );
  const s = await composeScenario(
    x.context,
    x.composition,
    x.graph,
    x.placement,
    x.corridors,
    x.factions,
    x.contents,
  );
  assert.equal(s.status, "success");
  if (s.status !== "success") return;
  const p = buildIntegratedPlan(
      x.context,
      await generationIdentity(x.context.recipe),
      {
        composition: x.composition,
        graph: x.graph,
        placement: x.placement,
        routing: x.corridors,
        faction: x.factions,
        "encounter-entity": x.contents,
        scenario: s.plan,
      },
      initialAttempts(),
    ),
    a = await assembleDungeonDocument(x.context, p, { documentName: "direct" });
  assert.equal(a.status, "success", JSON.stringify(a));
  if (a.status !== "success") return;
  const scene = createConnectionSceneResolver()(
    a.document.rooms,
    a.document.connections,
  );
  assert.equal(scene.network.cells.length, 0);
  assert.equal(scene.drawings[0].result.status, "success");
  if (scene.drawings[0].result.status === "success")
    assert.equal(scene.drawings[0].result.method, "direct");
  assert.equal(scene.openConnectorIds.size, 2);
  assert.ok(
    compareDocumentWithPlan(x.context, a.document, p, a.idMapping).equal,
  );
});
test("a generator that resolves competing routes keeps those exact paths through assembly, import and the existing scene resolver", async () => {
  const x = await scenarioFromLayout(await greedyRoutingFixture()),
    s = await composeScenario(
      x.context,
      x.composition,
      x.graph,
      x.placement,
      x.corridors,
      x.factions,
      x.contents,
    );
  assert.equal(s.status, "success");
  if (s.status !== "success") return;
  const p = buildIntegratedPlan(
    x.context,
    await generationIdentity(x.context.recipe),
    {
      composition: x.composition,
      graph: x.graph,
      placement: x.placement,
      routing: x.corridors,
      faction: x.factions,
      "encounter-entity": x.contents,
      scenario: s.plan,
    },
    initialAttempts(),
  );
  const a = await assembleDungeonDocument(x.context, p, {
    documentName: "routing regression",
    clock: () => integratedTime,
  });
  assert.equal(a.status, "success", JSON.stringify(a));
  if (a.status !== "success") return;
  const loaded = parseDungeonJson(
    JSON.stringify(buildExportEnvelope(a.document)),
  ).dungeon;
  assert.ok(compareDocumentWithPlan(x.context, loaded, p, a.idMapping).equal);
  const scene = createConnectionSceneResolver()(
    loaded.rooms,
    loaded.connections,
  );
  assert.ok(scene.drawings.every((d) => d.result.status === "success"));
  for (const c of p.plans.routing.connections) {
    const actual = loaded.connections.find(
      (v) => v.id === a.idMapping.connections[c.edgeKey],
    )!;
    assert.deepEqual(
      actual.fixedRoute,
      c.geometry.kind === "direct"
        ? { version: "1", kind: "direct" }
        : { version: "1", kind: "cells", cells: c.geometry.cells },
    );
  }
});
test("room edits invalidate incompatible fixed routes, metadata edits retain them, and Undo/Redo restores the complete Connection payload", async () => {
  const { candidate: c } = await integratedFixture("castle", "history"),
    d = structuredClone(c.document),
    connection = d.connections.find((v) => v.fixedRoute?.kind === "cells")!;
  const resolve = createConnectionSceneResolver(),
    before = resolve(d.rooms, d.connections);
  d.rooms[0].information.gmNotes = "metadata";
  assert.equal(resolve(d.rooms, d.connections), before);
  const room = d.rooms.find((r) => r.id === connection.fromRoomId)!;
  room.position.x += 50;
  assert.equal(
    resolveFixedConnectionRoute(
      connection,
      d.rooms,
      createOccupancyGrid(d.rooms),
    ),
    undefined,
  );
  const edited = resolve(d.rooms, d.connections);
  assert.notEqual(edited, before);
  useDungeonStore.setState({
    dungeon: structuredClone(c.document),
    past: [],
    future: [],
  });
  const store = useDungeonStore.getState();
  store.moveRoom(connection.fromRoomId, {
    x: room.position.x,
    y: room.position.y,
  });
  assert.equal(
    resolveFixedConnectionRoute(
      connection,
      useDungeonStore.getState().dungeon.rooms,
      createOccupancyGrid(useDungeonStore.getState().dungeon.rooms),
    ),
    undefined,
  );
  useDungeonStore.getState().undo();
  assert.deepEqual(
    useDungeonStore.getState().dungeon.connections,
    c.document.connections,
  );
  assert.ok(
    resolveFixedConnectionRoute(
      connection,
      useDungeonStore.getState().dungeon.rooms,
      createOccupancyGrid(useDungeonStore.getState().dungeon.rooms),
    ),
  );
  useDungeonStore.getState().redo();
  assert.notEqual(
    useDungeonStore
      .getState()
      .dungeon.rooms.find((r) => r.id === connection.fromRoomId)!.position.x,
    c.document.rooms.find((r) => r.id === connection.fromRoomId)!.position.x,
  );
});
