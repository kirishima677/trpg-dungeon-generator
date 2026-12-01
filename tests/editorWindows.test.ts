import assert from "node:assert/strict";
import { test } from "node:test";
import { openEditorWindow } from "../src/editor/editorWindows";

test("opening another editor drops closed registrations and focuses a live editor without navigation", t => {
  const opened = new Map<string, { reads: number; closed: boolean; focuses: number }>();
  let navigations = 0;
  const original = Object.getOwnPropertyDescriptor(globalThis, "window");
  const opener = {
    location: { href: "https://example.test/?generation=1" },
    open(url: string, name: string) {
      navigations++;
      assert.equal(new URL(url).searchParams.get("dungeonId"), name);
      const state = { reads: 0, closed: false, focuses: 0 };
      opened.set(name, state);
      return {
        get closed() { state.reads++; return state.closed; },
        focus() { state.focuses++; },
      };
    },
  };
  Object.defineProperty(globalThis, "window", { configurable: true, value: opener });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "window", original);
    else Reflect.deleteProperty(globalThis, "window");
  });
  const open = (id: string) => openEditorWindow(id, { dungeonId: id }, "popup=yes");
  const closed = [];
  for (let index = 0; index < 12; index++) {
    const id = `doc-${index}`;
    assert.equal(open(id), true);
    const handle = opened.get(id);
    assert.ok(handle);
    handle.closed = true;
    closed.push(handle);
  }
  assert.equal(open("live"), true);
  const readsAfterSweep = closed.map(handle => handle.reads);
  assert.ok(readsAfterSweep.every(reads => reads === 1));

  assert.equal(open("live"), true);
  assert.deepEqual(closed.map(handle => handle.reads), readsAfterSweep);
  assert.equal(opened.get("live")?.focuses, 2);
  assert.equal(navigations, 13);
  assert.equal(open("doc-0"), true);
  assert.equal(navigations, 14);
  assert.notEqual(opened.get("doc-0"), closed[0]);
});
