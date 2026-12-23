// Play milestones: the page announces each one as an "arcade:reached" event, which only the arcade
// listens for. The game calls this as something is done in play, never for a loaded save. It never throws.
export function reached(id) {
  try { globalThis.window?.dispatchEvent(new CustomEvent("arcade:reached", {detail: id})); } catch (e) { /* never into the game */ }
}

/** The milestone for each room solved, by its id in save.js. */
export const ROOM_REACHED = {sort: "sorting-floor-solved", build: "rigging-loft-solved", cast: "casting-bay-solved", trim: "trimming-shop-solved"};
