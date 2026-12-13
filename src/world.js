// The Tapeworks: the Engine Hall and its four rooms, one per stage of a compiler. Walls, floors,
// furniture, lights and the fixed places the game logic needs. Metres, y up. Pure data + mesh
// building (no DOM, no engine).
// Yaw: the walker looks along (-cos yaw, -sin yaw); yaw PI/2 faces north (-z), 0 west, PI east.
import {MeshBuilder} from "./kit/geom.js";

export const HALL = {x0: -7, z0: -7, x1: 7, z1: 7, h: 5.6};
export const DOOR = {half: 1.1, h: 2.7};
const JAMB = 0.1;

// West rooms open on their east wall, east rooms on their west wall; each has a short corridor.
export const ROOMS = [
  {id: "sort", n: 1, name: "The Sorting Floor", stage: "Lexing", x0: -19, x1: -9, z0: -6.9, z1: -0.1, h: 4.4, door: -3.5, side: "w"},
  {id: "build", n: 2, name: "The Rigging Loft", stage: "Parsing", x0: -19, x1: -9, z0: 0.1, z1: 6.9, h: 6.2, door: 3.5, side: "w"},
  {id: "cast", n: 3, name: "The Casting Bay", stage: "Code generation", x0: 9, x1: 19, z0: -6.9, z1: -0.1, h: 4.8, door: -3.5, side: "e"},
  {id: "trim", n: 4, name: "The Trimming Shop", stage: "Optimisation", x0: 9, x1: 19, z0: 0.1, z1: 6.9, h: 4.4, door: 3.5, side: "e"},
].map((r) => ({...r, cx: (r.x0 + r.x1) / 2, cz: (r.z0 + r.z1) / 2}));
export const room = (id) => ROOMS.find((r) => r.id === id);
export function roomAt(x, z) {
  if (x < HALL.x0 - 1) return z < 0 ? "sort" : "build";
  if (x > HALL.x1 + 1) return z < 0 ? "cast" : "trim";
  return "hall";
}

// The six room tones for the kit's audio (roomNames), in its order: the hall's first, then the
// four rooms', then a sixth that no room uses. Audio.room(id) plays the chord named id.
export const TONES = ["hall", "sort", "cast", "trim", "build", "prv"];

export const SPAWN = {x: 0, z: 4.2, yaw: Math.PI / 2, pitch: -0.06};

// The Engine and the Order board above it, on the hall's north wall.
export const ENGINE = {x0: -2.2, x1: 2.2, z0: -6.4, z1: -4.6, h: 1.45};
export const ORDER_BOARD = {c: [0, 3.55, HALL.z0 + 0.03], w: 8.6, h: 3.1};
export const LAMP = {c: [0, 0.82, ENGINE.z1 + 0.012], w: 1.9, h: 0.78};
export const LEVER = {x: ENGINE.x1 + 0.55, z: ENGINE.z1 - 0.2, y: 1.05};      // runs tonight's order

// Room 1, the Sorting Floor: one row of letter blocks on a bench against the far (west) wall. You
// face west, so reading left to right runs from +z to -z.
const S = ROOMS[0];
export const SORT_BENCH = {x0: S.x0, x1: S.x0 + 1.0, z0: S.cz - 2.8, z1: S.cz + 2.8, h: 0.95};
export const SORT_ROW_X = S.x0 + 0.5, SORT_CELL = 0.38, SORT_BLOCK = {depth: 0.36, h: 0.1};
export const SORT_TOP = SORT_BENCH.h + SORT_BLOCK.h;
export const sortZ0 = (n) => S.cz + n * SORT_CELL / 2;      // the left edge of cell 0 for an n-letter line
export const SORT_NEXT = {x: S.x0 + 0.5, z: SORT_BENCH.z0 + 0.3, y: SORT_BENCH.h};
export const SORT_BOARD = {c: [S.x0 + 0.03, 2.75, S.cz], w: 5.4, h: 1.8};

// Room 2, the Rigging Loft: a tall board on the far (west) wall where the tree is hoisted.
const B = ROOMS[1];
export const RIG_BOARD = {c: [B.x0 + 0.03, 2.75, B.cz], w: 6.2, h: 3.6};
export const RIG_NEXT = {x: B.x0 + 1.6, z: B.z0 + 0.75, y: 1.05};    // on your right as you face the board
export const RIG_RESET = {x: B.x0 + 1.6, z: B.z1 - 0.75, y: 1.05};   // on your left

// Room 3, the Casting Bay: a punch desk facing the far (east) wall, keys along it; left to right
// runs from -z to +z. The Engine's stack piles up as crates on a plinth at the desk's right end.
const C = ROOMS[2];
export const DESK = {x0: C.x1 - 2.4, x1: C.x1 - 1.2, z0: C.cz - 2.4, z1: C.cz + 2.4, h: 0.95};
export const KEY_X = DESK.x0 + 0.45, KEY_GAP = 0.46;
export const keyZ = (i, n) => C.cz + (i - (n - 1) / 2) * KEY_GAP;
export const STACK_SPOT = {x: DESK.x0 + 0.5, z: C.z1 - 0.65, plinth: 0.55, crate: 0.34};
export const CAST_BOARD = {c: [C.x1 - 0.03, 2.8, C.cz], w: 6.2, h: 2.5};

// Room 4, the Trimming Shop: the tape laid out as cards on a bench against the far (east) wall.
const T = ROOMS[3];
export const TRIM_BENCH = {x0: T.x1 - 1.0, x1: T.x1, z0: T.cz - 2.9, z1: T.cz + 2.9, h: 0.95};
export const CARD = 0.6, CARD_DEPTH = 0.56, CARD_H = 0.06, CARD_X = T.x1 - 0.5;
export const TRIM_TOP = TRIM_BENCH.h + CARD_H;
export const trimZ0 = (n) => T.cz - n * CARD / 2;            // the left edge of card 0 for n cards
export const TRIM_RESET = {x: CARD_X, z: TRIM_BENCH.z0 + 0.25, y: TRIM_BENCH.h};
export const TRIM_NEXT = {x: CARD_X, z: TRIM_BENCH.z1 - 0.25, y: TRIM_BENCH.h};
export const TRIM_BOARD = {c: [T.x1 - 0.03, 2.75, T.cz], w: 5.6, h: 1.9};

const COL = {
  hallWall: [0.42, 0.46, 0.50], hallFloor: [0.22, 0.21, 0.20], hallCeil: [0.55, 0.57, 0.60], trim: [0.14, 0.15, 0.17],
  sortWall: [0.36, 0.40, 0.36], sortFloor: [0.33, 0.31, 0.28], sortCeil: [0.26, 0.29, 0.26],
  buildWall: [0.34, 0.33, 0.40], buildFloor: [0.30, 0.27, 0.24], buildCeil: [0.20, 0.20, 0.25],
  castWall: [0.44, 0.34, 0.28], castFloor: [0.26, 0.23, 0.21], castCeil: [0.28, 0.22, 0.19],
  trimWall: [0.30, 0.38, 0.42], trimFloor: [0.34, 0.32, 0.30], trimCeil: [0.22, 0.27, 0.30],
  iron: [0.15, 0.16, 0.18], steel: [0.36, 0.39, 0.43], brass: [0.74, 0.56, 0.24], wood: [0.42, 0.29, 0.18],
  tape: [0.90, 0.86, 0.74], rust: [0.48, 0.24, 0.14],
};
export const ROOM_COLORS = {
  hall: {wall: COL.hallWall, floor: COL.hallFloor, ceil: COL.hallCeil},
  sort: {wall: COL.sortWall, floor: COL.sortFloor, ceil: COL.sortCeil},
  build: {wall: COL.buildWall, floor: COL.buildFloor, ceil: COL.buildCeil},
  cast: {wall: COL.castWall, floor: COL.castFloor, ceil: COL.castCeil},
  trim: {wall: COL.trimWall, floor: COL.trimFloor, ceil: COL.trimCeil},
};

// The doorway spans on each side of a room: {n|s|w|e: [[z0, z1] or [x0, x1], ...]}.
const span = (c) => [c - DOOR.half, c + DOOR.half];
function doorsOf(id) {
  if (id === "hall") return {w: [span(-3.5), span(3.5)], e: [span(-3.5), span(3.5)]};
  const r = room(id);
  return r.side === "w" ? {e: [span(r.door)]} : {w: [span(r.door)]};
}
const rectOf = (id) => (id === "hall" ? HALL : room(id));

// Solid strips along a wall line, broken where the doorways are.
function strips(a0, a1, holes) {
  const out = [];
  let a = a0;
  for (const [h0, h1] of [...holes].sort((p, q) => p[0] - q[0])) { if (h0 > a) out.push([a, h0]); a = h1; }
  if (a < a1) out.push([a, a1]);
  return out;
}

function wallBoxes(r, doors) {
  const t = 0.3, out = [];
  for (const [key, z0, z1] of [["n", r.z0 - t, r.z0], ["s", r.z1, r.z1 + t]]) {
    for (const [a, b] of strips(r.x0 - t, r.x1 + t, doors[key] || [])) out.push({x0: a, x1: b, z0, z1});
  }
  for (const [key, x0, x1] of [["w", r.x0 - t, r.x0], ["e", r.x1, r.x1 + t]]) {
    for (const [a, b] of strips(r.z0, r.z1, doors[key] || [])) out.push({x0, x1, z0: a, z1: b});
  }
  return out;
}

export function collision() {
  const boxes = [];
  for (const id of ["hall", ...ROOMS.map((r) => r.id)]) boxes.push(...wallBoxes(rectOf(id), doorsOf(id)));
  const doors = [];
  for (const r of ROOMS) {
    const [xa, xb] = r.side === "w" ? [r.x1, HALL.x0] : [HALL.x1, r.x0];
    const [z0, z1] = span(r.door);
    boxes.push({x0: xa, x1: xb, z0: z0 - 0.3, z1: z0}, {x0: xa, x1: xb, z0: z1, z1: z1 + 0.3});   // the corridor's sides
    doors.push({axis: "x", at: xa, c0: z0, c1: z1}, {axis: "x", at: xb, c0: z0, c1: z1});
  }
  const E = ENGINE;
  boxes.push({x0: E.x0, z0: E.z0, x1: E.x1, z1: E.z1 + 0.15});
  boxes.push({x0: LEVER.x - 0.2, z0: LEVER.z - 0.2, x1: LEVER.x + 0.2, z1: LEVER.z + 0.2});
  boxes.push({x0: SORT_BENCH.x0, z0: SORT_BENCH.z0, x1: SORT_BENCH.x1, z1: SORT_BENCH.z1});
  boxes.push({x0: RIG_NEXT.x - 0.2, z0: RIG_NEXT.z - 0.2, x1: RIG_NEXT.x + 0.2, z1: RIG_NEXT.z + 0.2});
  boxes.push({x0: RIG_RESET.x - 0.2, z0: RIG_RESET.z - 0.2, x1: RIG_RESET.x + 0.2, z1: RIG_RESET.z + 0.2});
  boxes.push({x0: DESK.x0, z0: DESK.z0, x1: DESK.x1, z1: DESK.z1});
  boxes.push({x0: STACK_SPOT.x - 0.3, z0: STACK_SPOT.z - 0.3, x1: STACK_SPOT.x + 0.3, z1: STACK_SPOT.z + 0.3});
  boxes.push({x0: TRIM_BENCH.x0, z0: TRIM_BENCH.z0, x1: TRIM_BENCH.x1, z1: TRIM_BENCH.z1});
  return {boxes, floors: [], doors};
}

function shell(m, r, colors, doors) {
  const {wall, floor, ceil} = colors;
  const mid = [(r.x0 + r.x1) / 2, r.h / 2, (r.z0 + r.z1) / 2];
  const q = (pts, col) => m.facing(pts, col, mid);
  q([[r.x0, 0, r.z1], [r.x1, 0, r.z1], [r.x1, 0, r.z0], [r.x0, 0, r.z0]], floor);
  q([[r.x0, r.h, r.z0], [r.x1, r.h, r.z0], [r.x1, r.h, r.z1], [r.x0, r.h, r.z1]], ceil);
  for (const [key, z, shade] of [["n", r.z0, 1], ["s", r.z1, 0.92]]) {
    const col = wall.map((c) => c * shade), holes = doors[key] || [];
    const side = (xa, xb, ya, yb) => q([[xa, ya, z], [xb, ya, z], [xb, yb, z], [xa, yb, z]], col);
    for (const [a, b] of strips(r.x0, r.x1, holes)) side(a, b, 0, r.h);
    for (const [a, b] of holes) side(a, b, DOOR.h, r.h);
  }
  for (const [key, x] of [["w", r.x0], ["e", r.x1]]) {
    const col = wall.map((c) => c * 0.96), holes = doors[key] || [];
    const side = (za, zb, ya, yb) => q([[x, ya, za], [x, ya, zb], [x, yb, zb], [x, yb, za]], col);
    for (const [a, b] of strips(r.z0, r.z1, holes)) side(a, b, 0, r.h);
    for (const [a, b] of holes) side(a, b, DOOR.h, r.h);
  }
  const s = 0.12;  // skirting, broken at the doors
  for (const [key, z0, z1] of [["n", r.z0, r.z0 + 0.03], ["s", r.z1 - 0.03, r.z1]]) {
    for (const [a, b] of strips(r.x0, r.x1, doors[key] || [])) m.box([a, 0, z0], [b, s, z1], COL.trim);
  }
  for (const [key, x0, x1] of [["w", r.x0, r.x0 + 0.03], ["e", r.x1 - 0.03, r.x1]]) {
    for (const [a, b] of strips(r.z0, r.z1, doors[key] || [])) m.box([x0, 0, a], [x1, s, b], COL.trim);
  }
}

function corridor(m, x0, x1, zc, colors) {
  const [z0, z1] = span(zc), h = DOOR.h, mid = [(x0 + x1) / 2, h / 2, zc];
  const q = (pts, col) => m.facing(pts, col, mid);
  q([[x0, 0, z1], [x1, 0, z1], [x1, 0, z0], [x0, 0, z0]], colors.floor);
  q([[x0, h, z0], [x1, h, z0], [x1, h, z1], [x0, h, z1]], colors.ceil);
  q([[x1, 0, z0], [x0, 0, z0], [x0, h, z0], [x1, h, z0]], colors.wall);
  q([[x0, 0, z1], [x1, 0, z1], [x1, h, z1], [x0, h, z1]], colors.wall);
  for (const x of [x0, x1]) {
    m.box([x - 0.08, 0, z0 - 0.12], [x + 0.08, h + 0.12, z0 + JAMB], COL.trim);
    m.box([x - 0.08, 0, z1 - JAMB], [x + 0.08, h + 0.12, z1 + 0.12], COL.trim);
    m.box([x - 0.08, h - JAMB, z0 - 0.12], [x + 0.08, h + 0.12, z1 + 0.12], COL.trim);
  }
}

export function buildShells() {
  const m = new MeshBuilder();
  shell(m, HALL, ROOM_COLORS.hall, doorsOf("hall"));
  for (const r of ROOMS) {
    shell(m, r, ROOM_COLORS[r.id], doorsOf(r.id));
    const [xa, xb] = r.side === "w" ? [r.x1, HALL.x0] : [HALL.x1, r.x0];
    corridor(m, xa, xb, r.door, ROOM_COLORS.hall);
  }
  return m;
}

// A paper tape running between two points as a thin strip (dressing).
function tapeRun(m, a, b, w = 0.16) {
  const lo = [Math.min(a[0], b[0]) - (a[0] === b[0] ? w / 2 : 0), Math.min(a[1], b[1]), Math.min(a[2], b[2]) - (a[2] === b[2] ? w / 2 : 0)];
  const hi = [Math.max(a[0], b[0]) + (a[0] === b[0] ? w / 2 : 0), Math.max(a[1], b[1]) + 0.012, Math.max(a[2], b[2]) + (a[2] === b[2] ? w / 2 : 0)];
  m.box(lo, hi, COL.tape);
}

// Furniture: the Engine, the boards' frames, the bench, the loft's rigging, the desk, the trim bench.
export function buildProps() {
  const m = new MeshBuilder(), E = ENGINE;
  // The Engine: an iron cabinet on a plinth, a tape reader on top (two brass drums), a hopper, gauges.
  m.box([E.x0 - 0.1, 0, E.z0 - 0.1], [E.x1 + 0.1, 0.12, E.z1 + 0.1], COL.iron);
  m.box([E.x0, 0.12, E.z0], [E.x1, E.h, E.z1], COL.steel);
  m.box([E.x0 + 0.08, 0.2, E.z1], [E.x1 - 0.08, 0.3, E.z1 + 0.03], COL.brass);
  m.box([E.x0 + 0.08, E.h - 0.12, E.z1], [E.x1 - 0.08, E.h - 0.04, E.z1 + 0.03], COL.brass);
  for (const x of [E.x0 + 0.5, E.x1 - 0.5]) {
    m.cylinder([x, E.h, (E.z0 + E.z1) / 2], 0.32, 0.08, COL.iron, 20);
    m.cylinder([x, E.h + 0.08, (E.z0 + E.z1) / 2], 0.26, 0.22, COL.brass, 20);
  }
  tapeRun(m, [E.x0 + 0.5, E.h + 0.3, (E.z0 + E.z1) / 2], [E.x1 - 0.5, E.h + 0.3, (E.z0 + E.z1) / 2], 0.18);
  m.box([-0.35, E.h, E.z0 + 0.15], [0.35, E.h + 0.5, E.z0 + 0.55], COL.iron);               // the hopper
  m.box([-0.45, E.h + 0.5, E.z0 + 0.05], [0.45, E.h + 0.58, E.z0 + 0.65], COL.brass);
  m.box([LEVER.x - 0.15, 0, LEVER.z - 0.15], [LEVER.x + 0.15, LEVER.y - 0.04, LEVER.z + 0.15], COL.iron);
  for (const x of [E.x0 + 0.35, E.x1 - 0.35]) m.cylinder([x, 0.55, E.z1 + 0.01], 0.16, 0.04, COL.brass, 18);  // gauge rims (flat discs)
  // A frame around a board: c on a wall, its normal, w, h.
  const frame = (c, n, w, h, col = COL.wood) => {
    const t = 0.1, d = 0.05;
    if (n[2] !== 0) {
      const z0 = n[2] > 0 ? c[2] - 0.03 : c[2] - d + 0.03, z1 = z0 + d;
      const x0 = c[0] - w / 2 - t, x1 = c[0] + w / 2 + t, y0 = c[1] - h / 2 - t, y1 = c[1] + h / 2 + t;
      m.box([x0, y0, z0], [x1, y0 + t, z1], col); m.box([x0, y1 - t, z0], [x1, y1, z1], col);
      m.box([x0, y0, z0], [x0 + t, y1, z1], col); m.box([x1 - t, y0, z0], [x1, y1, z1], col);
    } else {
      const x0 = n[0] > 0 ? c[0] - 0.03 : c[0] - d + 0.03, x1 = x0 + d;
      const z0 = c[2] - w / 2 - t, z1 = c[2] + w / 2 + t, y0 = c[1] - h / 2 - t, y1 = c[1] + h / 2 + t;
      m.box([x0, y0, z0], [x1, y0 + t, z1], col); m.box([x0, y1 - t, z0], [x1, y1, z1], col);
      m.box([x0, y0, z0], [x1, y1, z0 + t], col); m.box([x0, y0, z1 - t], [x1, y1, z1], col);
    }
  };
  frame(ORDER_BOARD.c, [0, 0, 1], ORDER_BOARD.w, ORDER_BOARD.h, COL.iron);
  frame(SORT_BOARD.c, [1, 0, 0], SORT_BOARD.w, SORT_BOARD.h);
  frame(RIG_BOARD.c, [1, 0, 0], RIG_BOARD.w, RIG_BOARD.h, COL.iron);
  frame(CAST_BOARD.c, [-1, 0, 0], CAST_BOARD.w, CAST_BOARD.h, COL.iron);
  frame(TRIM_BOARD.c, [-1, 0, 0], TRIM_BOARD.w, TRIM_BOARD.h);
  // Tape bins along the hall's south wall (dressing), with tape looping out of them.
  for (const x of [-4.8, -1.6, 1.6, 4.8]) {
    m.box([x - 1.1, 0, HALL.z1 - 0.7], [x + 1.1, 0.9, HALL.z1], COL.wood);
    m.box([x - 1.0, 0.9, HALL.z1 - 0.62], [x + 1.0, 0.92, HALL.z1 - 0.08], [0.2, 0.15, 0.1]);
    m.cylinder([x - 0.5, 0.92, HALL.z1 - 0.35], 0.18, 0.12, COL.tape, 16);
    m.cylinder([x + 0.4, 0.92, HALL.z1 - 0.35], 0.15, 0.1, COL.tape, 16);
  }
  // Overhead: a tape line along the ceiling from each corridor to the Engine's end of the hall (dressing).
  const ty = HALL.h - 0.18;
  for (const s of [-1, 1]) tapeRun(m, [s * (HALL.x1 - 0.02), ty, 0], [s * 0.4, ty, 0], 0.14);
  tapeRun(m, [-0.4, ty, 0], [0.4, ty, 0], 0.14);
  tapeRun(m, [0, ty, 0], [0, ty, HALL.z0 + 0.1], 0.14);

  // Room 1: the sorting bench, a cutter rail along its far edge, letter chutes on the wall.
  const SB = SORT_BENCH;
  m.box([SB.x0, SB.h - 0.06, SB.z0], [SB.x1, SB.h, SB.z1], COL.wood);
  for (const z of [SB.z0 + 0.15, (SB.z0 + SB.z1) / 2, SB.z1 - 0.25]) m.box([SB.x0 + 0.1, 0, z - 0.05], [SB.x1 - 0.1, SB.h - 0.06, z + 0.05], COL.wood);
  m.box([SB.x0 + 0.02, SB.h, SB.z0], [SB.x0 + 0.1, SB.h + 0.25, SB.z1], COL.iron);
  m.box([SB.x0 + 0.02, SB.h + 0.62, SB.z0], [SB.x0 + 0.12, SB.h + 0.7, SB.z1], COL.steel);   // the cutter rail
  for (const z of [SB.z0 + 0.6, SB.z1 - 0.6]) m.box([SB.x0, 3.4, z - 0.25], [SB.x0 + 0.5, 4.4, z + 0.25], COL.iron);  // chutes
  m.box([SORT_NEXT.x - 0.25, 0, SORT_NEXT.z - 0.22], [SORT_NEXT.x + 0.25, 0.01, SORT_NEXT.z + 0.22], COL.iron);

  // Room 2: the loft: an I-beam along the far wall above the board, hooks and chains hanging from it,
  // and two posts for the levers.
  const Rb = RIG_BOARD, by = Rb.c[1] + Rb.h / 2 + 0.6, bx = ROOMS[1].x0;
  m.box([bx, by, Rb.c[2] - Rb.w / 2 - 0.6], [bx + 0.5, by + 0.25, Rb.c[2] + Rb.w / 2 + 0.6], COL.iron);
  for (let k = 0; k < 7; k++) {
    const z = Rb.c[2] - Rb.w / 2 + 0.3 + k * (Rb.w - 0.6) / 6;
    m.box([bx + 0.3, Rb.c[1] + Rb.h / 2 + 0.05, z - 0.02], [bx + 0.34, by, z + 0.02], COL.steel);
    m.box([bx + 0.26, Rb.c[1] + Rb.h / 2 + 0.05, z - 0.06], [bx + 0.38, Rb.c[1] + Rb.h / 2 + 0.1, z + 0.06], COL.brass);
  }
  for (const p of [RIG_NEXT, RIG_RESET]) m.box([p.x - 0.15, 0, p.z - 0.15], [p.x + 0.15, p.y - 0.04, p.z + 0.15], COL.iron);
  for (const z of [ROOMS[1].z0 + 0.6, ROOMS[1].z1 - 0.6]) m.box([ROOMS[1].x1 - 1.2, 0, z - 0.4], [ROOMS[1].x1 - 0.4, 0.8, z + 0.4], COL.wood);  // crates

  // Room 3: the punch desk, a tape spool beside it, the stack plinth.
  const D = DESK;
  m.box([D.x0, D.h - 0.06, D.z0], [D.x1, D.h, D.z1], COL.wood);
  m.box([D.x0 - 0.04, D.h - 0.1, D.z0 - 0.04], [D.x1 + 0.04, D.h - 0.06, D.z1 + 0.04], COL.iron);
  for (const x of [D.x0 + 0.1, D.x1 - 0.2]) for (const z of [D.z0 + 0.1, D.z1 - 0.2]) m.box([x, 0, z], [x + 0.1, D.h - 0.1, z + 0.1], COL.iron);
  m.box([D.x1 - 0.06, D.h, D.z0 + 0.05], [D.x1, D.h + 0.36, D.z1 - 0.05], COL.iron);     // behind the key labels
  const P = STACK_SPOT;
  m.box([P.x - 0.28, 0, P.z - 0.28], [P.x + 0.28, P.plinth, P.z + 0.28], COL.iron);
  m.box([P.x - 0.3, P.plinth, P.z - 0.3], [P.x + 0.3, P.plinth + 0.03, P.z + 0.3], COL.brass);
  for (let k = 0; k < 3; k++) m.cylinder([ROOMS[2].x0 + 0.9, k * 0.5, ROOMS[2].z0 + 0.8], 0.24, 0.46, COL.tape, 16);

  // Room 4: the trim bench, a file rack on the wall.
  const TB = TRIM_BENCH;
  m.box([TB.x0, TB.h - 0.06, TB.z0], [TB.x1, TB.h, TB.z1], COL.wood);
  for (const z of [TB.z0 + 0.15, (TB.z0 + TB.z1) / 2, TB.z1 - 0.25]) m.box([TB.x0 + 0.1, 0, z - 0.05], [TB.x1 - 0.1, TB.h - 0.06, z + 0.05], COL.wood);
  for (let k = 0; k < 5; k++) m.box([ROOMS[3].x1 - 0.06, 1.3, TB.z0 - 0.5 + k * 0.08], [ROOMS[3].x1 - 0.02, 1.9, TB.z0 - 0.47 + k * 0.08], COL.steel);
  return m;
}

export function lights(running) {
  const L = [
    [0, 5.0, 1.5, 15, 1.0, 0.94, 0.86, 0.95],
    [0, 3.0, -4.2, 7, 1.0, 0.86, 0.62, running ? 1.2 : 0.55],      // over the Engine
  ];
  for (const r of ROOMS) L.push([r.cx, r.h - 0.4, r.cz, 11, 0.95, 0.95, 1.0, 0.85]);
  L.push([SORT_BENCH.x1 + 1.2, 2.4, ROOMS[0].cz, 5, 1.0, 0.9, 0.75, 0.8]);
  L.push([RIG_BOARD.c[0] + 2.5, 3.6, RIG_BOARD.c[2], 7, 1.0, 0.9, 0.8, 0.8]);
  L.push([DESK.x0 - 0.8, 2.6, ROOMS[2].cz, 5, 1.0, 0.82, 0.6, 0.85]);
  L.push([TRIM_BENCH.x0 - 1.2, 2.4, ROOMS[3].cz, 5, 1.0, 0.9, 0.78, 0.8]);
  return L;
}
