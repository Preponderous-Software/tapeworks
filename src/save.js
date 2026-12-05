// Tapeworks' save: what the game keeps in localStorage and how it reads it back. Pure (no DOM, no
// storage), so node runs it too (tests/saves.test.mjs). src/game.js does the storage calls.
//
// Two keys, each a JSON string:
//   tapeworks.v1        the progress: rooms working, the level reached in each, the ending seen,
//                       the rooms visited, where you stand
//   tapeworks.settings  look speed, invert, sound, field of view, text size (written by src/kit/shell.js)
//
// Save format contract: SAVE_VERSION is the format of both. Bump it when what is stored changes
// shape, add a migration on load (restoreProgress / loadSettings keep reading every older format as
// it loaded before), and add a fixture tests/fixtures/saves/v<SAVE_VERSION>-<name>.json, listed in
// tests/saves.test.mjs. Released fixtures never change.
import {SORT, BUILD, CAST, TRIM} from "./lang.js";

export const SAVE_VERSION = 1;

export const SAVE_KEY = "tapeworks.v1", SETTINGS_KEY = "tapeworks.settings";
export const SETTINGS_DEFAULTS = {sens: 1, invert: false, sound: true, fov: 66, text: 1};
export const IDS = ["sort", "build", "cast", "trim"];
export const LEVELS = {sort: SORT, build: BUILD, cast: CAST, trim: TRIM};

/** A stored string (or null when there is none) as an object; a broken record reads as {}. */
export function parseRecord(raw) { try { return JSON.parse(raw || "{}"); } catch (e) { return {}; } }

/** The settings from their stored string: the defaults, overridden by whatever was stored. */
export function loadSettings(raw) { return Object.assign({...SETTINGS_DEFAULTS}, parseRecord(raw)); }

/** The progress in a parsed save record (parseRecord): rooms working, levels (clamped to the
 *  levels each room has), the ending, the rooms seen. */
export function restoreProgress(saved) {
  const sv = (k, d) => (saved[k] && typeof saved[k] === "object" ? saved[k] : d);
  return {
    solved: Object.fromEntries(IDS.map((id) => [id, !!sv("solved", {})[id]])),
    lv: Object.fromEntries(IDS.map((id) => [id, Math.min(Math.max(0, Number(sv("lv", {})[id]) || 0), LEVELS[id].length - 1)])),
    ended: !!saved.ended,
    seenRooms: new Set(saved.seenRooms || []),
  };
}

/** Where the saved player stands ({x, z, yaw, pitch}), or null for the spawn point. */
export function restorePose(saved) {
  return saved.pose && Number.isFinite(saved.pose.x) ? {x: saved.pose.x, z: saved.pose.z, yaw: saved.pose.yaw, pitch: saved.pose.pitch || 0} : null;
}

/** The stored string for the game's progress and where the player stands (me: {x, z, yaw, pitch}). */
export function saveRecord(state, me) {
  return JSON.stringify({solved: state.solved, lv: state.lv, ended: state.ended, seenRooms: [...state.seenRooms],
    pose: {x: me.x, z: me.z, yaw: me.yaw, pitch: me.pitch}});
}
