// The play milestones the arcade counts. game.js needs a browser, so its call sites are checked in the
// source (tools/shots.cjs plays the rooms for real).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {reached, ROOM_REACHED} from "../src/reached.js";
import {IDS} from "../src/save.js";

test("every room has a milestone id the arcade accepts", () => {
  assert.deepEqual(Object.keys(ROOM_REACHED), IDS);
  for (const id of Object.values(ROOM_REACHED)) assert.match(id, /^[a-z][a-z0-9-]{1,30}$/);
});

test("each milestone is announced straight after the thing is done", () => {
  const game = readFileSync(new URL("../src/game.js", import.meta.url), "utf8");
  assert.ok(/state\.levelDone\[id\] = true;\n +reached\("first-order-solved"\);/.test(game));
  assert.ok(/state\.solved\[id\] = true; save\(\);\n +reached\(ROOM_REACHED\[id\]\);/.test(game));
  assert.ok(/state\.ended = true; save\(\);\n +reached\("engine-ran"\);/.test(game));
  assert.equal(game.match(/\breached\(["R]/g).length, 3);
});

test("the event fires on the page window and never throws", () => {
  assert.doesNotThrow(() => reached("engine-ran"));
  const got = [];
  globalThis.window = new EventTarget();
  window.addEventListener("arcade:reached", (e) => got.push(e.detail));
  try { reached("engine-ran"); } finally { delete globalThis.window; }
  assert.deepEqual(got, ["engine-ran"]);
});
