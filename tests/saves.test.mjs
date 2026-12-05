// Released saves keep loading. Each fixture in tests/fixtures/saves/ is what localStorage held (key ->
// the stored string) after the game itself wrote it: the build on main before src/save.js existed
// (0.1.0), booted in headless Chromium with ?drive=1, walked into rooms through window.__tapeworks,
// its progress set on window.__tapeworks.state, and saved by the game's own save() on pagehide.
// v1-complete.json also holds changed settings, stored as src/kit/shell.js stores them. Every one is
// loaded here through src/save.js, the path the game loads with, and must come back with its progress.
//
// Contract (src/save.js): released fixtures never change. A new save format bumps SAVE_VERSION, adds a
// migration on load and a v<SAVE_VERSION>-<name>.json fixture, listed below by its file name.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync, readdirSync} from "node:fs";
import {SAVE_VERSION, SAVE_KEY, SETTINGS_KEY, SETTINGS_DEFAULTS, parseRecord, loadSettings, restoreProgress, restorePose, saveRecord} from "../src/save.js";

const FIXTURES = [
  "v1-early.json",
  "v1-complete.json",
];
const DIR = new URL("./fixtures/saves/", import.meta.url);
const NONE = {sort: false, build: false, cast: false, trim: false};

function fixture(name) {
  const data = JSON.parse(readFileSync(new URL(name, DIR), "utf8"));
  for (const [k, v] of Object.entries(data)) assert.equal(typeof v, "string", `${name}: ${k} must hold the stored string`);
  return data;
}
// what the game does at boot: store.get(key) is localStorage.getItem(key), null when absent
function boot(name) {
  const data = fixture(name);
  const get = (k) => (k in data ? data[k] : null);
  const saved = parseRecord(get(SAVE_KEY));
  return {data, saved, progress: restoreProgress(saved), pose: restorePose(saved), settings: loadSettings(get(SETTINGS_KEY))};
}

test("every fixture is listed, and every listed fixture exists", () => {
  assert.deepEqual(readdirSync(DIR).sort(), [...FIXTURES].sort());
});

test("there is a fixture for every save format up to SAVE_VERSION", () => {
  assert.equal(SAVE_VERSION, 1);
  for (let v = 1; v <= SAVE_VERSION; v++) assert.ok(FIXTURES.some((f) => f.startsWith(`v${v}-`)), `no fixture for format ${v}`);
  for (const f of FIXTURES) assert.match(f, /^v\d+-[a-z0-9-]+\.json$/);
});

test("v1-early.json: on the Sorting Floor's second level, nothing working yet", () => {
  const {progress, pose, settings} = boot("v1-early.json");
  assert.deepEqual(progress.solved, NONE);
  assert.deepEqual(progress.lv, {sort: 1, build: 0, cast: 0, trim: 0});
  assert.equal(progress.ended, false);
  assert.deepEqual([...progress.seenRooms], ["sort"]);
  assert.deepEqual(pose, {x: -10.2, z: -2, yaw: -0.08, pitch: 0.1});
  assert.deepEqual(settings, SETTINGS_DEFAULTS);  // settings never touched: none stored
});

test("v1-complete.json: all four rooms working on their last levels, the ending and changed settings", () => {
  const {progress, pose, settings} = boot("v1-complete.json");
  assert.deepEqual(progress.solved, {sort: true, build: true, cast: true, trim: true});
  assert.deepEqual(progress.lv, {sort: 2, build: 3, cast: 2, trim: 2});
  assert.equal(progress.ended, true);
  assert.deepEqual([...progress.seenRooms], ["sort", "build", "cast", "trim"]);
  assert.deepEqual(pose, {x: 0, z: 2.5, yaw: -1.5708, pitch: 0.1});
  assert.deepEqual(settings, {sens: 0.7, invert: false, sound: false, fov: 80, text: 1.4});
});

test("loading a fixture and saving straight away writes back the same string", () => {
  for (const name of FIXTURES) {
    const {data, progress, pose} = boot(name);
    assert.equal(saveRecord(progress, pose), data[SAVE_KEY], name);
  }
});

test("a level out of range is clamped to the room's levels", () => {
  const {lv} = restoreProgress(parseRecord('{"lv":{"sort":99,"build":-4,"cast":"x"}}'));
  assert.deepEqual(lv, {sort: 2, build: 0, cast: 0, trim: 0});
});

test("a missing or broken record reads as a new game with the default settings", () => {
  for (const raw of [null, "", "{", "not json"]) {
    assert.deepEqual(parseRecord(raw), {});
    assert.deepEqual(restoreProgress(parseRecord(raw)).solved, NONE);
    assert.equal(restorePose(parseRecord(raw)), null);
    assert.deepEqual(loadSettings(raw), SETTINGS_DEFAULTS);
  }
});
