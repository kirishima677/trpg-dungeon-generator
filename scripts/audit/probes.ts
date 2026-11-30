import "fake-indexeddb/auto";
import { spawnSync } from "node:child_process";
import { write, stamp, root } from "./common";
import { db } from "../../src/db/db";
import { DungeonPersistenceError } from "../../src/repository/dungeonPersistence";
import { dungeonRepository } from "../../src/repository/dungeonRepository";
import {
  createDungeonDocument,
  createPlacedRoom,
} from "../../src/model/dungeonFactory";
import { DEFAULT_PIECES } from "../../src/model/pieceLibrary";
const document = createDungeonDocument({
  id: "audit-only-stale-save",
  name: "audit-only",
  createdAt: "2026-11-30T00:00:00.000Z",
});
document.rooms.push(
  createPlacedRoom(DEFAULT_PIECES[0], { x: 0, y: 0 }, [], 0, "audit-room"),
);
try {
  await dungeonRepository.save(document);
  const versionedA = await dungeonRepository.loadVersioned(document.id),
    versionedB = await dungeonRepository.loadVersioned(document.id);
  if (!versionedA || !versionedB) throw new Error("Probe document missing");
  const a = versionedA.document, b = versionedB.document;
  a.rooms[0].position.x = 10;
  await dungeonRepository.saveMainEditorSnapshot(a, versionedA.revision);
  const afterA = (await dungeonRepository.load(document.id))!.rooms[0].position
    .x;
  await dungeonRepository.saveMarkdown(
    document.id,
    "new markdown",
    "2026-11-30T00:01:00.000Z",
    (await dungeonRepository.loadVersioned(document.id))?.revision ?? "",
  );
  b.name = "editor-B";
  let conflictSignalled = false;
  try { await dungeonRepository.saveMainEditorSnapshot(b, versionedB.revision); }
  catch (error) {
    if (!(error instanceof DungeonPersistenceError) || error.kind !== "conflict") throw error;
    conflictSignalled = true;
  }
  const afterB = (await dungeonRepository.load(document.id))!;
  const apply = await dungeonRepository.createGenerated(document),
    strict = spawnSync(
      "npx",
      ["tsc", "--project", "tsconfig.app.json", "--noEmit", "--strict"],
      { cwd: root, encoding: "utf8" },
    );
  write("probes.json", {
    ...stamp(),
    source: "isolated fake-indexeddb working tree probe and read-only strict source typecheck",
    database:
      "fake-indexeddb in this isolated Node process; no access to browser IndexedDB",
    staleMainEditor: {
      source: "src/repository/dungeonRepository.ts#saveMainEditorSnapshot",
      snapshotAAfterSaveX: afterA,
      staleSnapshotBAfterSaveX: afterB.rooms[0].position.x,
      earlierRoomMoveLost: afterA === 10 && afterB.rooms[0].position.x === 0,
      newMarkdownPreserved: afterB.markdown === "new markdown",
      conflictSignalled,
    },
    createOnlyApply: {
      result: apply,
      existingNameAfterAttempt: (await dungeonRepository.load(document.id))!
        .name,
    },
    strictProbe: {
      command: "npx tsc --project tsconfig.app.json --noEmit --strict",
      exitCode: strict.status,
      diagnostics: strict.stdout.split("\n").filter(Boolean).slice(0, 30),
      note: "Read-only probe; project configuration is not changed.",
    },
  });
} finally {
  await db.delete();
}
