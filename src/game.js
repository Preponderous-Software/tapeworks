// Tapeworks: a first-person game about how compilers work. The Engine Hall and four rooms, one per
// stage: the Sorting Floor (lexing), the Rigging Loft (parsing), the Casting Bay (code generation)
// and the Trimming Shop (optimisation). Built on Tangle's engine host (engine/, Strata's web kit);
// the walking, camera, card and input code follow Inkling's.
import {v3, MeshBuilder} from "./geom.js";
import * as Walk from "./walk.js";
import * as World from "./world.js";
import * as Text from "./text.js";
import * as Audio from "./audio.js";
import * as L from "./lang.js";

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const driven = params.get("drive") === "1";
const canvas = $("view");
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } },
};
const SAVE_KEY = "tapeworks.v1", SETTINGS_KEY = "tapeworks.settings";
const touchFirst = matchMedia("(pointer: coarse)").matches;
const MIN_HFOV = 74;
let ambient = 0.45, fovNow = 66;

if (params.has("new")) store.set(SAVE_KEY, "{}");  // play-tapeworks.bat new
const read = (k) => { try { return JSON.parse(store.get(k) || "{}"); } catch (e) { return {}; } };
const saved = read(SAVE_KEY);
const settings = Object.assign({sens: 1, invert: false, sound: true, fov: 66, text: 1}, read(SETTINGS_KEY));
document.documentElement.style.setProperty("--ui", settings.text);

const IDS = ["sort", "build", "cast", "trim"];
const LEVELS = {sort: L.SORT, build: L.BUILD, cast: L.CAST, trim: L.TRIM};
const fresh = (id, lv) => ({sort: () => ({cuts: []}), build: () => ({order: []}), cast: () => ({prog: []}),
  trim: () => ({prog: L.codegen(L.parse(L.lex(L.TRIM[lv].src))), fresh: null})})[id]();
const sv = (k, d) => (saved[k] && typeof saved[k] === "object" ? saved[k] : d);
const state = {
  solved: Object.fromEntries(IDS.map((id) => [id, !!sv("solved", {})[id]])),
  lv: Object.fromEntries(IDS.map((id) => [id, Math.min(Math.max(0, Number(sv("lv", {})[id]) || 0), LEVELS[id].length - 1)])),
  levelDone: Object.fromEntries(IDS.map((id) => [id, false])),
  ended: !!saved.ended,
  msg: Object.fromEntries(IDS.map((id) => [id, {text: "", good: false}])),
  seenRooms: new Set(saved.seenRooms || []),
  room: "hall", card: "title", frames: 0,
  run: null,                                 // the Casting Bay's Engine, running a tape
  order: {show: -1, next: 0, result: null},  // the hall's Engine, running tonight's order
};
for (const id of IDS) { state.w = state.w || {}; state.w[id] = fresh(id, state.lv[id]); if (state.solved[id]) state.levelDone[id] = true; }
const allWorking = () => IDS.every((id) => state.solved[id]);
const hasProgress = IDS.some((id) => state.solved[id] || state.lv[id] > 0) || state.seenRooms.size > 0;
function save() {
  store.set(SAVE_KEY, JSON.stringify({solved: state.solved, lv: state.lv, ended: state.ended, seenRooms: [...state.seenRooms],
    pose: {x: me.x, z: me.z, yaw: me.yaw, pitch: me.pitch}}));
}
function saveSettings() { store.set(SETTINGS_KEY, JSON.stringify(settings)); }

const collide = World.collision();
let me = Walk.spawn(World.SPAWN.x, World.SPAWN.z, World.SPAWN.yaw, World.SPAWN.pitch);
if (saved.pose && Number.isFinite(saved.pose.x)) me = Walk.spawn(saved.pose.x, saved.pose.z, saved.pose.yaw, saved.pose.pitch || 0);
let mod = null, kit = null;

// ------------------------------------------------------------------ engine plumbing (engine/host.cpp)
function heap() { return new Uint8Array(mod.HEAPF32.buffer); }
function put(typed) {
  const bytes = new Uint8Array(typed.buffer, typed.byteOffset, typed.byteLength);
  const ptr = mod._malloc(Math.max(bytes.length, 4));
  heap().set(bytes, ptr);
  return ptr;
}
function texture(slot, img) {
  const ptr = put(new Uint8Array(img.rgba.buffer, img.rgba.byteOffset, img.rgba.byteLength));
  try { return mod._tangle_texture(slot, img.w, img.h, ptr, 0); } finally { mod._free(ptr); }
}
const MESH_UNLIT = 1, LATE = 0x10000;
function mesh(slot, mb, textureSlot = -1, flags = 0) {
  const p = put(new Float32Array(mb.positions)), n = put(new Float32Array(mb.normals));
  const c = put(new Float32Array(mb.colors)), u = mb.uvs.length ? put(new Float32Array(mb.uvs)) : 0;
  const i = put(new Uint32Array(mb.indices));
  try {
    const bad = mod._tangle_mesh(slot, p, n, c, u, mb.positions.length / 3, i, mb.indices.length, textureSlot, flags);
    if (bad && mb.positions.length) console.error(`tapeworks: the engine refused mesh slot ${slot}`);
    return bad;
  } finally { [p, n, c, u, i].forEach((x) => x && mod._free(x)); }
}
function rows(fn, list) {
  const flat = new Float32Array(list.flat());
  const ptr = put(flat.length ? flat : new Float32Array(1));
  try { fn(ptr, list.length); } finally { mod._free(ptr); }
}

// ------------------------------------------------------------------ building the works
const SLOT = {shells: 1, props: 2, order: 10, lamp: 11, start: 12, log: 13, next: 14, door0: 15,
  plaque0: 20, sortRow: 30, sortBoard: 31, rigBoard: 40, castBoard: 50, castStrip: 51, trimRow: 60, trimBoard: 61};

function panelMesh(slot, spec, c, normal) {
  texture(slot, Text.plaque(document, spec));
  const m = new MeshBuilder();
  m.panel(c, normal, spec.w, spec.h);
  mesh(slot, m, slot, MESH_UNLIT);
}
function boardMesh(slot, img, c, normal, w, h, up) {
  texture(slot, img);
  const m = new MeshBuilder();
  m.panel(c, normal, w, h, up);
  mesh(slot, m, slot, MESH_UNLIT);
}

function buildScene() {
  mesh(SLOT.shells, World.buildShells(), -1, LATE);
  mesh(SLOT.props, World.buildProps());
  const H = World.HALL;
  panelMesh(SLOT.start, Text.PLAQUES.start, [-5.6, 2.6, H.z0 + 0.03], [0, 0, 1]);
  panelMesh(SLOT.next, Text.PLAQUES.next, [0, 2.75, H.z1 - 0.03], [0, 0, -1]);
  World.ROOMS.forEach((r, i) => {
    const west = r.side === "w", x = west ? H.x0 + 0.03 : H.x1 - 0.03, z = r.door < 0 ? -1.25 : 1.25;
    panelMesh(SLOT.door0 + i, Text.PLAQUES.door(r), [x, 1.75, z], [west ? 1 : -1, 0, 0]);
    // the room's own plaque, on its side wall nearest the hall door
    const zWall = r.door < 0 ? r.z0 + 0.03 : r.z1 - 0.03, px = west ? r.x1 - 3.0 : r.x0 + 3.0;
    panelMesh(SLOT.plaque0 + i, Text.PLAQUES[r.id], [px, 1.85, zWall], [0, 0, r.door < 0 ? 1 : -1]);
  });
  refreshLog(); refreshOrder();
  refreshSort(); refreshRig(); refreshCast(); refreshTrim();
  refreshLights(); refreshItems(); refreshPoints();
}
function refreshLog() { panelMesh(SLOT.log, Text.logPlaque(state.solved), [5.6, 2.6, World.HALL.z0 + 0.03], [0, 0, 1]); }

// ------------------------------------------------------------------ the Engine Hall
function refreshOrder() {
  const O = World.ORDER_BOARD, o = state.order;
  boardMesh(SLOT.order, Text.orderBoard(document, {working: state.solved, show: o.show, result: o.result}), O.c, [0, 0, 1], O.w, O.h);
  const P = World.LAMP;
  boardMesh(SLOT.lamp, Text.lamp(document, {value: o.result, lit: o.show === 5}), P.c, [0, 0, 1], P.w, P.h);
}
function pullLever() {
  if (!allWorking()) {
    Audio.cue("nope");
    const broken = World.ROOMS.filter((r) => !state.solved[r.id]).map((r) => `${r.n} (${r.name.replace("The ", "")})`);
    say(`The lever won't move. Still broken: room${broken.length > 1 ? "s" : ""} ${broken.join(", ")}.`, 5000, true);
    return;
  }
  if (state.order.show >= 0 && state.order.show < 5) return;
  state.order = {show: 0, next: (lastT ?? 0) + 2.2, result: null};
  Audio.cue("open");
  say("The Engine takes tonight's order down the line: sort, build, cast, trim.", 6000, true);
  refreshOrder(); refreshLights();
}
function orderTick(t) {
  const o = state.order;
  if (o.show < 0 || o.show >= 5 || t < o.next) return;
  o.show++; o.next = t + (o.show === 4 ? 2.6 : 2.2);
  Audio.cue("click");
  if (o.show === 5) {
    const opt = L.optimiseAll(L.codegen(L.parse(L.lex(L.ORDER.src))));
    o.result = L.run(opt, {x: L.ORDER.x}).stack[0];
    Audio.cue("solve");
    if (!state.ended) {
      state.ended = true; save();
      setTimeout(() => debrief({
        title: "The Engine ran tonight's order.",
        what: `The order “${L.ORDER.src}” went down the line. The Sorting Floor cut it into ${L.lex(L.ORDER.src).length} tokens. The Rigging Loft hung them as a tree. The Casting Bay punched ${L.codegen(L.parse(L.lex(L.ORDER.src))).length} lines of tape from the tree, and the Trimming Shop cut that to ${opt.length}. The Engine ran the tape with x = ${L.ORDER.x} and lit ${o.result}.`,
        why: "That's a whole compiler. Real ones (for C, Rust, Java or Python) run the same four stages on millions of lines, then a few more: checking types, sharing out the processor's few registers, and writing real machine code. That's the end of this first build. The Inspector and the Register Room come next (see the plaque behind you).",
      }), 1800);
    }
  }
  refreshOrder(); refreshLights();
}

// ------------------------------------------------------------------ shared: levels, messages
function setMsg(id, text, good = false) { state.msg[id] = {text, good}; }
function refreshRoom(id) { ({sort: refreshSort, build: refreshRig, cast: refreshCast, trim: refreshTrim})[id](); }
function levelSolved(id) {
  if (state.levelDone[id]) return;
  state.levelDone[id] = true;
  const last = state.lv[id] >= LEVELS[id].length - 1;
  if (last) { solveRoom(id); return; }
  Audio.cue("gate");
  say(`Order ${state.lv[id] + 1} done. Press the green button for the next one.`, 4500);
}
function nextLevel(id) {
  if (!state.levelDone[id]) { Audio.cue("nope"); say("Finish this order first.", 2500); return; }
  if (state.lv[id] >= LEVELS[id].length - 1) { say("That was the last order for this room.", 3000); return; }
  state.lv[id]++; state.levelDone[id] = false; state.w[id] = fresh(id, state.lv[id]); state.run = null;
  setMsg(id, `Order ${state.lv[id] + 1} of ${LEVELS[id].length}.`, true);
  Audio.cue("open"); save();
  refreshRoom(id); refreshItems();
  objective(roomObjective(id));
}
const DEBRIEF = {
  sort: {title: "You built a lexer.",
    what: "You cut lines of letters into tokens: names, numbers and signs. Where two readings were possible, the right one was always the longest token (“>=” stays whole, and so does “area2”).",
    why: "Every compiler starts here. The lexer (or scanner) turns a stream of characters into a stream of tokens, so no later stage has to think about spelling, spaces or where one word ends. The longest-token rule has a name: maximal munch."},
  build: {title: "You built a parser.",
    what: "You hoisted signs in the order the maths really works: * before +, equal signs left to right, brackets first. Each sign held up the two things it combines, and the rows of tokens became trees.",
    why: "The parser applies the language's grammar. The tree it builds, the syntax tree, is what every later stage reads, so a mistake here changes what a program means (2 + 3 * 4 is 14, not 20). Real parsers work this out from a written grammar; this precedence method is one they use."},
  cast: {title: "You built a code generator.",
    what: "You turned trees into tape for a stack machine: numbers pushed, and each sign punched right after both of its halves, so its two numbers were waiting on top of the stack when it ran.",
    why: "Writing each sign after its halves is called a post-order walk, and it's exactly what a stack machine needs. Java bytecode, WebAssembly and Python all compile to stack machines like the Engine."},
  trim: {title: "You built an optimiser.",
    what: "You folded fixed numbers into one (2 * 3 became 6) and removed steps that change nothing (+ 0, * 1). The tapes got shorter, and the test bench showed the answers never changed.",
    why: "Optimisers rewrite code to be smaller or faster without changing what it means. Constant folding and removing identities are two of the oldest tricks. Real compilers run dozens of passes like these, each one small and safe."},
};
function solveRoom(id) {
  state.solved[id] = true; save();
  Audio.cue("solve");
  refreshLog(); refreshOrder(); refreshItems(); refreshLights();
  debrief(DEBRIEF[id]);
  after(() => objective(nextObjective()));
}

// ------------------------------------------------------------------ Room 1: the Sorting Floor
let sortAim = null;    // the gap you're aiming at
const sortSrc = () => L.SORT[state.lv.sort].src;
function sortStatus() {
  const src = sortSrc(), c = L.sortCheck(src, state.w.sort.cuts);
  let text, good = false;
  if (c.solved) { text = `${c.target.length} tokens: ${c.target.map((t) => L.KIND[t.t]).join(", ")}. The next stage can read these.`; good = true; }
  else if (!state.w.sort.cuts.length) text = "The whole line is one piece. Drop some cutters.";
  else if (c.bad) text = `The Engine can't read “${c.bad}”. Every piece must be one name, one number or one sign.`;
  else if (c.short) text = `Every piece reads, but “${c.short.piece}” could keep going. The sorter always takes the longest token it can, so “${c.short.whole}” stays whole.${L.SORT[state.lv.sort].hint ? " " + L.SORT[state.lv.sort].hint : ""}`;
  else text = "Close. Check each piece again.";
  return {c, text, good};
}
function refreshSort() {
  const src = sortSrc(), {c, text, good} = sortStatus(), n = src.length, w = n * World.SORT_CELL;
  const img = Text.sortRow(document, {src, pieces: c.pieces, aim: sortAim, cuts: state.w.sort.cuts});
  boardMesh(SLOT.sortRow, img, [World.SORT_ROW_X, World.SORT_TOP + 0.004, World.sortZ0(n) - w / 2], [0, 1, 0], w, World.SORT_BLOCK.depth, [-1, 0, 0]);
  const B = World.SORT_BOARD;
  boardMesh(SLOT.sortBoard, Text.sortBoard(document, {level: state.lv.sort, levels: L.SORT.length, src, pieces: c.pieces, msg: text, good, solved: c.solved}), B.c, [1, 0, 0], B.w, B.h);
}
function toggleCut(k) {
  if (state.levelDone.sort) { say(state.solved.sort ? "The Sorting Floor works. Its tokens are on the Order board in the hall." : "This order is sorted. Press the green button for the next one.", 3500); return; }
  const w = state.w.sort;
  w.cuts = w.cuts.includes(k) ? w.cuts.filter((c) => c !== k) : [...w.cuts, k];
  Audio.cue("click");
  if (L.sortCheck(sortSrc(), w.cuts).solved) levelSolved("sort");
  refreshSort(); refreshItems();
}

// ------------------------------------------------------------------ Room 2: the Rigging Loft
let rigAim = null;     // the column of the sign you're aiming at
const rigSrc = () => L.BUILD[state.lv.build].src;
function rigStatus() {
  const b = L.buildState(rigSrc(), state.w.build.order), m = state.msg.build;
  if (b.done && b.right) return {b, text: `That's the parser's tree. ${rigSrc()} is worth ${L.evalTree(b.items[0].tree)}.`, good: true};
  if (b.done) return {b, text: `This tree is worth ${L.evalTree(b.items[0].tree)}, but ${rigSrc()} is ${L.evalTree(b.want)}. ${L.BUILD[state.lv.build].tip} Pull the left lever to lower everything.`, good: false};
  if (m.text) return {b, text: m.text, good: m.good};
  const left = b.ops - state.w.build.order.length;
  return {b, text: state.w.build.order.length ? `${left} sign${left === 1 ? "" : "s"} left to hoist.` : "Hoist the sign that should go up first.", good: false};
}
function refreshRig() {
  const {b, text, good} = rigStatus(), B = World.RIG_BOARD;
  const img = Text.rigBoard(document, {level: state.lv.build, levels: L.BUILD.length, src: rigSrc(), toks: b.toks, items: b.items, rows: b.ops + 1, aim: rigAim, msg: text, good});
  boardMesh(SLOT.rigBoard, img, B.c, [1, 0, 0], B.w, B.h);
}
function hoistSign(col) {
  if (state.levelDone.build) { say(state.solved.build ? "The Rigging Loft works." : "This tree is right. Press the green button for the next order.", 3000); return; }
  const b = L.buildState(rigSrc(), state.w.build.order), r = L.hoist(b.items, col);
  if (r.err) { Audio.cue("nope"); setMsg("build", r.err); refreshRig(); return; }
  state.w.build.order.push(col); setMsg("build", "");
  Audio.cue("click");
  const nb = L.buildState(rigSrc(), state.w.build.order);
  if (nb.done && nb.right) levelSolved("build");
  else if (nb.done) { Audio.cue("nope"); say("Wrong tree: its value doesn't match. Pull the left lever to lower it and try another order.", 5000); }
  refreshRig(); refreshItems();
}
function lowerAll() {
  if (state.levelDone.build) return;
  state.w.build.order = []; setMsg("build", "Everything lowered. Hoist again.", true);
  Audio.cue("open"); refreshRig(); refreshItems();
}

// ------------------------------------------------------------------ Room 3: the Casting Bay
const castSrc = () => L.CAST[state.lv.cast].src;
const castKeys = () => [...L.castKeys(castSrc()), "BACK", "RUN"];
const MAX_TAPE = 14;
function refreshCast() {
  const src = castSrc(), toks = L.lex(src), tree = L.parse(toks), R = state.run, m = state.msg.cast;
  const msg = m.text || `Punch a tape that leaves ${L.evalTree(tree)} on the stack, then press RUN. The shortest is ${L.castPar(src)} lines.`;
  const img = Text.castBoard(document, {level: state.lv.cast, levels: L.CAST.length, src, toks, tree, prog: state.w.cast.prog,
    now: R ? R.at : -1, errAt: R ? R.errAt : -1, stack: R ? R.stack : [], msg, good: m.text ? m.good : false});
  const B = World.CAST_BOARD;
  boardMesh(SLOT.castBoard, img, B.c, [-1, 0, 0], B.w, B.h);
  const keys = castKeys(), D = World.DESK, width = D.z1 - D.z0;
  const labels = keys.map((k, i) => ({text: k, at: World.keyZ(i, keys.length) - D.z0, color: k === "RUN" ? "#1f7a3c" : k === "BACK" ? "#55504a" : {name: "#0f6d64", num: "#3c40a4", op: "#7e2e99"}[Text.insKind(k)]}));
  texture(SLOT.castStrip, Text.strip(document, labels, width, 0.3));
  const mb = new MeshBuilder();
  mb.panel([D.x1 - 0.17, D.h + 0.15, (D.z0 + D.z1) / 2], v3.norm([-0.7, 0.71, 0]), width, 0.3);
  mesh(SLOT.castStrip, mb, SLOT.castStrip, MESH_UNLIT);
}
function castKey(k) {
  if (state.run && state.run.busy) { say("The Engine is running. Wait for it to finish.", 2500); return; }
  if (state.levelDone.cast) { say(state.solved.cast ? "The Casting Bay works." : "This tape works. Press the green button by the stack for the next order.", 3000); return; }
  const w = state.w.cast;
  state.run = null; setMsg("cast", "");
  if (k === "BACK") { if (!w.prog.length) { Audio.cue("nope"); return; } w.prog.pop(); Audio.cue("click"); }
  else if (k === "RUN") { startRun(); return; }
  else { if (w.prog.length >= MAX_TAPE) { Audio.cue("nope"); setMsg("cast", "The tape is full. BACK removes the last line."); refreshCast(); return; } w.prog.push(k); Audio.cue("click"); }
  refreshCast(); refreshItems();
}
function startRun() {
  const w = state.w.cast;
  if (!w.prog.length) { Audio.cue("nope"); setMsg("cast", "The tape is empty. Punch some lines first."); refreshCast(); return; }
  const c = L.castCheck(castSrc(), w.prog);
  state.run = {busy: true, c, k: 0, at: -1, errAt: -1, stack: [], next: 0};
  setMsg("cast", "The Engine is running the tape…", true);
  Audio.cue("open");
  refreshCast(); refreshItems();
}
function runTick(t) {
  const R = state.run;
  if (!R || !R.busy || t < R.next) return;
  R.next = t + (driven ? 0.01 : 0.55);
  const tr = R.c.r.trace;
  if (R.k < tr.length) {
    R.at = tr[R.k].i; R.stack = tr[R.k].stack; R.k++;
    Audio.cue("click");
  } else {
    R.busy = false; R.at = -1;
    if (R.c.r.err) R.errAt = R.c.r.i;
    setMsg("cast", R.c.msg, R.c.ok);
    if (R.c.ok) levelSolved("cast"); else Audio.cue("nope");
  }
  refreshCast(); refreshItems();
}

// ------------------------------------------------------------------ Room 4: the Trimming Shop
let trimAim = null;
const trimSrc = () => L.TRIM[state.lv.trim].src;
function refreshTrim() {
  const src = trimSrc(), w = state.w.trim, orig = L.codegen(L.parse(L.lex(src))), par = L.TRIM[state.lv.trim].par;
  const n = w.prog.length, width = Math.max(1, n) * World.CARD;
  const img = Text.trimRow(document, {prog: w.prog, aim: trimAim, fresh: w.fresh});
  boardMesh(SLOT.trimRow, img, [World.CARD_X, World.TRIM_TOP + 0.004, World.trimZ0(n) + width / 2], [0, 1, 0], width, World.CARD_DEPTH, [1, 0, 0]);
  const testRows = L.TEST_XS.map((x) => [x, L.run(orig, {x}).stack[0], L.run(w.prog, {x}).stack[0]]);
  const m = state.msg.trim;
  const msg = n <= par ? `${orig.length} lines down to ${n}, and every answer is the same. ${m.good ? m.text : ""}` : (m.text || "Look for two fixed numbers right before a sign, or a step that changes nothing.");
  const B = World.TRIM_BOARD;
  boardMesh(SLOT.trimBoard, Text.trimBoard(document, {level: state.lv.trim, levels: L.TRIM.length, src, now: n, start: orig.length, par, rows: testRows, msg, good: n <= par || m.good}), B.c, [-1, 0, 0], B.w, B.h);
}
function trimPreview(i) {
  const r = L.trimAt(state.w.trim.prog, i);
  if (r) return r.kind === "fold" ? r.msg.split(".")[0].replace("Folded", "fold") : r.msg.split(".")[0].replace("Removed", "remove");
  const s = state.w.trim.prog[i];
  return s.startsWith("LOAD") || s in L.SYM ? "this step works with x: it has to stay" : "nothing to trim around this card";
}
function trimCard(i) {
  if (state.levelDone.trim) { say(state.solved.trim ? "The Trimming Shop works." : "This tape is trimmed. Press the green button for the next order.", 3000); return; }
  const w = state.w.trim, r = L.trimAt(w.prog, i);
  if (!r) {
    Audio.cue("nope");
    const s = w.prog[i];
    setMsg("trim", s.startsWith("LOAD") || s in L.SYM ? "This step works with x, and x isn't known until the tape runs. It has to stay." : "Nothing to trim here. Look for two fixed numbers right before a sign, or a “+ 0” or “* 1”.");
  } else {
    w.prog = r.prog; w.fresh = r.at >= 0 ? r.at : null; setMsg("trim", r.msg, true);
    Audio.cue("click");
    if (w.prog.length <= L.TRIM[state.lv.trim].par) levelSolved("trim");
  }
  trimAim = null;
  refreshTrim(); refreshItems();
}
function restoreTape() {
  if (state.levelDone.trim) return;
  state.w.trim = fresh("trim", state.lv.trim); setMsg("trim", "The tape is back as it was punched.", true);
  Audio.cue("open"); refreshTrim(); refreshItems();
}

// ------------------------------------------------------------------ items, points, lights
let pressed = {id: null, until: 0};
function refreshItems(now = 0) {
  const items = [];
  const lit = (id) => focus && focus.id === id, down = (id) => pressed.id === id && now < pressed.until;
  const glow = (col, id) => (lit(id) ? col.map((c) => Math.min(1, c * 1.35 + 0.06)) : col);
  const button = (id, p, ready, h = 0.08) => items.push([0, p.x, p.y + h / 2 + (down(id) ? -0.02 : 0.0), p.z, 0.34, h, 0.34, ...glow(ready ? [0.25, 0.72, 0.42] : [0.32, 0.33, 0.35], id)]);
  // Room 1: one block per piece, a cutter standing in each cut
  const src = sortSrc(), n = src.length, z0 = World.sortZ0(n), c = L.sortCheck(src, state.w.sort.cuts);
  for (const p of c.pieces) {
    const zc = z0 - (p.s + p.v.length / 2) * World.SORT_CELL;
    items.push([0, World.SORT_ROW_X, World.SORT_BENCH.h + World.SORT_BLOCK.h / 2, zc, World.SORT_BLOCK.depth, World.SORT_BLOCK.h, p.v.length * World.SORT_CELL - 0.03, ...Text.KIND_RGB[p.k || "bad"]]);
  }
  for (const k of state.w.sort.cuts) items.push([0, World.SORT_ROW_X - 0.04, World.SORT_TOP + 0.13, z0 - k * World.SORT_CELL, 0.34, 0.26, 0.014, 0.78, 0.8, 0.84]);
  if (sortAim != null) items.push([0, World.SORT_ROW_X - 0.04, World.SORT_TOP + 0.36, z0 - sortAim * World.SORT_CELL, 0.34, 0.16, 0.024, 0.95, 0.68, 0.25]);
  button("sortNext", World.SORT_NEXT, state.levelDone.sort && !state.solved.sort);
  // Room 2: the levers
  button("rigNext", World.RIG_NEXT, state.levelDone.build && !state.solved.build);
  items.push([0, World.RIG_RESET.x, World.RIG_RESET.y + 0.04 + (down("rigReset") ? -0.02 : 0), World.RIG_RESET.z, 0.34, 0.08, 0.34, ...glow(state.levelDone.build ? [0.32, 0.33, 0.35] : [0.82, 0.3, 0.2], "rigReset")]);
  // Room 3: the keys, the stack's crates, the next button
  const keys = castKeys(), D = World.DESK;
  keys.forEach((k, i) => {
    const id = `key:${k}`, col = k === "RUN" ? [0.25, 0.7, 0.4] : k === "BACK" ? [0.55, 0.55, 0.55] : Text.KIND_RGB[Text.insKind(k)];
    items.push([0, World.KEY_X, D.h + (down(id) ? 0.015 : 0.035), World.keyZ(i, keys.length), 0.36, 0.07, 0.38, ...glow(col, id)]);
  });
  const P = World.STACK_SPOT, st = state.run ? state.run.stack : [];
  st.forEach((v, i) => items.push([0, P.x, P.plinth + 0.03 + (i + 0.5) * P.crate, P.z, P.crate - 0.02, P.crate - 0.02, P.crate - 0.02, ...(i % 2 ? [0.42, 0.44, 0.9] : [0.34, 0.36, 0.78])]));
  button("castNext", {x: World.DESK.x0 + 0.45, y: World.DESK.h, z: World.DESK.z1 - 0.12}, state.levelDone.cast && !state.solved.cast, 0.05);
  // Room 4: one card per line of tape, the buttons
  const prog = state.w.trim.prog, tz0 = World.trimZ0(prog.length);
  prog.forEach((s, i) => items.push([0, World.CARD_X, World.TRIM_BENCH.h + World.CARD_H / 2, tz0 + (i + 0.5) * World.CARD, World.CARD_DEPTH, World.CARD_H, World.CARD - 0.03, ...Text.KIND_RGB[Text.insKind(s)]]));
  items.push([0, World.TRIM_RESET.x, World.TRIM_RESET.y + 0.04 + (down("trimReset") ? -0.02 : 0), World.TRIM_RESET.z, 0.3, 0.08, 0.3, ...glow(state.levelDone.trim ? [0.32, 0.33, 0.35] : [0.82, 0.3, 0.2], "trimReset")]);
  button("trimNext", World.TRIM_NEXT, state.levelDone.trim && !state.solved.trim);
  // the hall: the Engine's lever
  const Lv = World.LEVER, ready = allWorking() && state.order.show < 0;
  items.push([0, Lv.x, Lv.y + 0.05, Lv.z, 0.12, 0.1, 0.12, 0.2, 0.2, 0.22]);
  items.push([0, Lv.x, Lv.y + (state.order.show >= 0 ? 0.2 : 0.4), Lv.z + (state.order.show >= 0 ? 0.12 : 0), 0.06, 0.5, 0.06, 0.3, 0.3, 0.32]);
  items.push([0, Lv.x, Lv.y + (state.order.show >= 0 ? 0.42 : 0.68), Lv.z + (state.order.show >= 0 ? 0.25 : 0), 0.14, 0.14, 0.14, ...glow(ready ? [0.95, 0.66, 0.2] : [0.5, 0.2, 0.16], "lever")]);
  rows(mod._tangle_items, items);
}
function refreshPoints(t = 0) {
  const pts = [];
  for (const l of World.lights(state.order.show >= 0).slice(0, 6)) pts.push([l[0], l[1] - 0.05, l[2], 10, 0.4, 1.0, 0.95, 0.85, 0.9]);
  // the Engine at work: a spark running along its reader's tape
  const E = World.ENGINE;
  if (state.order.show >= 0 && state.order.show < 5) {
    const x = E.x0 + 0.5 + ((t * 0.8) % 1) * (E.x1 - E.x0 - 1.0);
    pts.push([x, E.h + 0.34, (E.z0 + E.z1) / 2, 10, 0.08, 1.0, 0.82, 0.4, 0.95]);
  }
  if (state.order.show === 5) for (let k = 0; k < 6; k++) pts.push([World.LAMP.c[0] - 0.7 + k * 0.28, World.LAMP.c[1] + 0.5, World.LAMP.c[2] + 0.05, 8, 0.05, 1.0, 0.8, 0.4, 0.9]);
  // a running tape in the Casting Bay: a spark at the stack's top
  if (state.run && state.run.busy) { const P = World.STACK_SPOT; pts.push([P.x, P.plinth + 0.1 + state.run.stack.length * P.crate, P.z, 9, 0.06, 0.6, 0.65, 1.0, 0.9]); }
  rows(mod._tangle_points, pts);
}
function refreshLights() { rows(mod._tangle_lights, World.lights(state.order.show >= 0)); }

// ------------------------------------------------------------------ aiming and pressing
let focus = null;
function rayHit(o, d, lo, hi) {
  let t0 = 0, t1 = 6;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) { if (o[i] < lo[i] || o[i] > hi[i]) return null; continue; }
    let a = (lo[i] - o[i]) / d[i], b = (hi[i] - o[i]) / d[i];
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    if (t0 > t1) return null;
  }
  return t0;
}
const boxAt = (p, r = 0.22, up = 0.16) => ({lo: [p.x - r, p.y - 0.06, p.z - r], hi: [p.x + r, p.y + up, p.z + r]});
function targets(room) {
  const t = [];
  if (room === "sort") t.push({id: "sortNext", ...boxAt(World.SORT_NEXT)});
  if (room === "build") t.push({id: "rigNext", ...boxAt(World.RIG_NEXT)}, {id: "rigReset", ...boxAt(World.RIG_RESET)});
  if (room === "cast") {
    const keys = castKeys(), D = World.DESK;
    keys.forEach((k, i) => t.push({id: `key:${k}`, ...boxAt({x: World.KEY_X, y: D.h, z: World.keyZ(i, keys.length)}, 0.2, 0.12)}));
    t.push({id: "castNext", ...boxAt({x: World.DESK.x0 + 0.45, y: World.DESK.h, z: World.DESK.z1 - 0.12}, 0.18, 0.1)});
  }
  if (room === "trim") t.push({id: "trimReset", ...boxAt(World.TRIM_RESET)}, {id: "trimNext", ...boxAt(World.TRIM_NEXT)});
  if (room === "hall") t.push({id: "lever", lo: [World.LEVER.x - 0.25, World.LEVER.y - 0.1, World.LEVER.z - 0.25], hi: [World.LEVER.x + 0.25, World.LEVER.y + 0.8, World.LEVER.z + 0.4]});
  return t;
}
// The sorting bench: which gap between letters the look ray meets.
function aimSort(o, d) {
  if (d[1] > -0.05) return null;
  const t = (World.SORT_TOP - o[1]) / d[1];
  if (t <= 0 || t > 3.0) return null;
  const x = o[0] + d[0] * t, z = o[2] + d[2] * t;
  if (Math.abs(x - World.SORT_ROW_X) > World.SORT_BLOCK.depth / 2 + 0.05) return null;
  const n = sortSrc().length, u = (World.sortZ0(n) - z) / World.SORT_CELL, k = Math.round(u);
  if (u < -0.3 || u > n + 0.3) return null;
  if (k >= 1 && k <= n - 1 && Math.abs(u - k) < 0.5) return {id: `cut:${k}`, t};
  return {id: "block", t};
}
// The rigging board: which sign's column the look ray meets.
function aimRig(o, d) {
  const B = World.RIG_BOARD;
  if (d[0] > -0.05) return null;
  const t = (B.c[0] - o[0]) / d[0];
  if (t <= 0 || t > 7.5) return null;
  const y = o[1] + d[1] * t, z = o[2] + d[2] * t;
  if (Math.abs(y - B.c[1]) > B.h / 2 || Math.abs(z - B.c[2]) > B.w / 2) return null;
  const b = L.buildState(rigSrc(), state.w.build.order);
  const H = Math.round(Text.RIG_W * B.h / B.w), lay = Text.rigLayout(b.toks.length, b.ops + 1, H);
  const px = (B.c[2] + B.w / 2 - z) / B.w * Text.RIG_W;
  const op = b.items.find((it) => it.k === "op" && Math.abs(lay.X(it.col) - px) < lay.cw * 0.6);
  return op ? {id: `hoist:${op.col}`, t} : {id: "board", t};
}
// The trim bench: which card the look ray meets.
function aimTrim(o, d) {
  if (d[1] > -0.05) return null;
  const t = (World.TRIM_TOP - o[1]) / d[1];
  if (t <= 0 || t > 3.0) return null;
  const x = o[0] + d[0] * t, z = o[2] + d[2] * t, n = state.w.trim.prog.length;
  if (Math.abs(x - World.CARD_X) > World.CARD_DEPTH / 2 + 0.04) return null;
  const i = Math.floor((z - World.trimZ0(n)) / World.CARD);
  return i >= 0 && i < n ? {id: `card:${i}`, t} : null;
}
function aim(dir) {
  const o = [me.x, me.y + Walk.EYE, me.z], room = state.room;
  let best = null;
  for (const tg of targets(room)) { const h = rayHit(o, dir, tg.lo, tg.hi); if (h != null && h < 3.4 && (!best || h < best.t)) best = {id: tg.id, t: h}; }
  const extra = room === "sort" ? aimSort(o, dir) : room === "build" ? aimRig(o, dir) : room === "trim" ? aimTrim(o, dir) : null;
  if (extra && (!best || extra.t < best.t)) best = extra;
  return best;
}
function label(id) {
  if (id.startsWith("cut:")) {
    const k = Number(id.slice(4)), s = sortSrc();
    return `${state.w.sort.cuts.includes(k) ? "lift the cutter" : "drop a cutter"} between “${s[k - 1]}” and “${s[k]}”`;
  }
  if (id.startsWith("hoist:")) { const col = Number(id.slice(6)); return `hoist “${L.lex(rigSrc())[col].v}” and the two things beside it`; }
  if (id.startsWith("key:")) {
    const k = id.slice(4);
    return k === "RUN" ? "run the tape on the Engine" : k === "BACK" ? "remove the last line of tape" : `punch ${k}: ${k.startsWith("PUSH") ? "put " + k.slice(5) + " on the stack" : "take the top two, " + {ADD: "add", SUB: "subtract", MUL: "multiply"}[k] + ", put the answer back"}`;
  }
  if (id.startsWith("card:")) return trimPreview(Number(id.slice(5)));
  if (id === "sortNext" || id === "rigNext" || id === "castNext" || id === "trimNext") {
    const r = {sortNext: "sort", rigNext: "build", castNext: "cast", trimNext: "trim"}[id];
    return state.solved[r] ? "this room works" : state.levelDone[r] ? "next order" : "next order (finish this one first)";
  }
  if (id === "rigReset") return "lower everything and start this tree again";
  if (id === "trimReset") return "put the tape back as it was punched";
  if (id === "lever") return allWorking() ? (state.order.show >= 0 && state.order.show < 5 ? "the Engine is running" : "pull the lever: run tonight's order") : "the Engine's lever (it needs all four rooms working)";
  return null;
}
function press(id) {
  pressed = {id, until: performance.now() + 160};
  if (id.startsWith("cut:")) { toggleCut(Number(id.slice(4))); return; }
  if (id.startsWith("hoist:")) { hoistSign(Number(id.slice(6))); return; }
  if (id.startsWith("key:")) { castKey(id.slice(4)); return; }
  if (id.startsWith("card:")) { trimCard(Number(id.slice(5))); return; }
  if (id === "block") { say("Aim at the gap between two letters.", 2500); return; }
  if (id === "board") { say("Aim at a sign that hasn't been hoisted yet (the dashed circles).", 3000); return; }
  if (id === "sortNext") return nextLevel("sort");
  if (id === "rigNext") return nextLevel("build");
  if (id === "castNext") return nextLevel("cast");
  if (id === "trimNext") return nextLevel("trim");
  if (id === "rigReset") return lowerAll();
  if (id === "trimReset") return restoreTape();
  if (id === "lever") return pullLever();
}
// Number keys at the punch desk: 1-n press the keys left to right.
function pressNth(n) {
  if (state.room !== "cast") return;
  if (Math.abs(me.x - (World.DESK.x0 - 0.8)) > 2.2) { say("Walk up to the desk first.", 2500); return; }
  const keys = castKeys();
  if (n >= 1 && n <= keys.length) press(`key:${keys[n - 1]}`);
}

// ------------------------------------------------------------------ HUD: captions, objective, cards
const queue = [];
let showing = null, showUntil = 0;
function say(text, ms = 6000, urgent = false) {
  if (showing && showing.text === text) return;
  if (urgent) { queue.length = 0; showing = null; }
  if (queue.some((q) => q.text === text)) return;
  queue.push({text, ms});
}
function captions(now) {
  const el = $("caption");
  if (showing && now < showUntil) return;
  if (showing) { showing = null; el.classList.add("out"); return; }
  if (!queue.length || state.card) return;
  showing = queue.shift(); showUntil = now + showing.ms;
  el.textContent = showing.text; el.hidden = false;
  requestAnimationFrame(() => el.classList.remove("out"));
}
let freshTimer = 0;
function objective(text) {
  const el = $("objective");
  if (el.textContent === text) return;
  el.textContent = text; el.hidden = false; el.classList.add("fresh");
  clearTimeout(freshTimer); freshTimer = setTimeout(() => el.classList.remove("fresh"), 1400);
}
const afterCard = [];
function after(fn) { if (state.card) afterCard.push(fn); else fn(); }
function setCard(name) {
  for (const id of ["title", "menu", "panel"]) $(id).hidden = id !== name;
  state.card = name;
  document.body.classList.toggle("carded", !!name);
  if (name && document.pointerLockElement) document.exitPointerLock();
  if (name) keys.clear();
  holdView(!!name);
}
function holdView(hold) {
  if (!kit || driven) return;
  if (hold) requestAnimationFrame(() => requestAnimationFrame(() => { if (state.card) kit.running = false; }));
  else requestAnimationFrame(() => {
    if (state.card || kit.running) return;
    document.dispatchEvent(new Event("visibilitychange"));
    kit.start();
  });
}
let pendingDebrief = null;
function play() {
  setCard(null);
  if (pendingDebrief) { const d = pendingDebrief; pendingDebrief = null; debrief(d); return; }
  while (afterCard.length) afterCard.shift()();
  Audio.start(); Audio.setMuted(!settings.sound); Audio.room(state.room);
  if (!touchFirst && !driven) lockPointer();
  canvas.focus();
}
function lockPointer() {
  try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* unsupported */ }
}
function debrief(d) {
  if (state.card) { pendingDebrief = d; return; }
  $("panel-title").textContent = d.title; $("panel-what").textContent = d.what; $("panel-why").textContent = d.why;
  setCard("panel"); $("panel-ok").focus();
}
$("panel-ok").addEventListener("click", play);
$("begin").addEventListener("click", () => { play(); if (!hasProgress) intro(); else welcomeBack(); });
let freshArmed = false;
$("fresh").addEventListener("click", (e) => {
  if (!freshArmed) { freshArmed = true; e.target.textContent = "Sure? This forgets your progress"; return; }
  store.set(SAVE_KEY, "{}"); location.reload();
});
$("resume").addEventListener("click", play);
let restartArmed = false;
$("restart").addEventListener("click", (e) => {
  if (!restartArmed) { restartArmed = true; e.target.textContent = "Sure? This forgets your progress"; e.target.classList.add("danger"); return; }
  store.set(SAVE_KEY, "{}"); location.reload();
});
$("menubtn").addEventListener("click", () => openMenu());
function openMenu() {
  restartArmed = false; $("restart").textContent = "Start over"; $("restart").classList.remove("danger");
  setCard("menu"); $("resume").focus();
}
$("fov").value = settings.fov; $("textsize").value = String(settings.text);
$("fov").addEventListener("input", (e) => { settings.fov = Number(e.target.value); saveSettings(); });
$("textsize").addEventListener("change", (e) => { settings.text = Number(e.target.value); document.documentElement.style.setProperty("--ui", settings.text); saveSettings(); });
$("sens").value = settings.sens; $("invert").checked = settings.invert; $("soundon").checked = settings.sound;
$("sens").addEventListener("input", (e) => { settings.sens = Number(e.target.value); saveSettings(); });
$("invert").addEventListener("change", (e) => { settings.invert = e.target.checked; saveSettings(); });
$("soundon").addEventListener("change", (e) => { settings.sound = e.target.checked; Audio.setMuted(!settings.sound); saveSettings(); });

const KEYS = touchFirst
  ? [["Stick", "walk (push far to run)"], ["Drag", "look around"], ["Use / tap", "use what you're looking at"], ["≡", "this menu"]]
  : [["W A S D", "walk (Shift to run)"], ["Mouse", "look around"], ["← → PgUp PgDn", "turn and look up or down without a mouse"], ["E / click", "use what you're looking at"], ["1–9", "at the punch desk: press its keys, left to right"], ["Esc", "this menu"]];
$("keys").innerHTML = KEYS.map(([k, v]) => `<kbd>${k}</kbd><span>${v}</span>`).join("");
$("how").innerHTML = touchFirst
  ? "<b>Walk</b> with the stick · <b>look</b> by dragging · <b>use</b> things with the Use button. Read the plaques: each room is one stage of a compiler."
  : "<b>Walk</b> with W A S D · <b>look</b> with the mouse · <b>use</b> things with E or a click. Esc pauses. Read the plaques: each room is one stage of a compiler.";
if (hasProgress) { $("begin").textContent = "Continue"; $("fresh").hidden = false; }

function intro() {
  objective("Read the plaque left of the Order board, then take door 1 on the left wall: the Sorting Floor.");
  say("You're on the night shift at the Tapeworks. The Engine, in front of you, runs punched tape, one tiny step at a time.", 7000);
  say("Tonight every room that makes its tape is broken. The Order board above the Engine shows what's waiting.", 7000);
}
function nextObjective() {
  const r = World.ROOMS.find((x) => !state.solved[x.id]);
  if (!r) return state.ended ? "Every room works. Wander, or run the order again with the lever." : "Back to the Engine Hall: pull the lever beside the Engine.";
  const where = `${r.side === "w" ? "left" : "right"} wall as you face the Engine, ${r.door < 0 ? "nearer" : "further from"} the Engine`;
  return `Take door ${r.n} (${where}): ${r.name}.`;
}
function roomObjective(id) {
  const n = state.lv[id] + 1, of = LEVELS[id].length;
  return {
    sort: `Order ${n} of ${of}: drop cutters between the letters until every piece is a token.`,
    build: `Order ${n} of ${of}: hoist the signs on the board in the order the maths works.`,
    cast: `Order ${n} of ${of}: punch a tape on the desk that leaves the tree's value on the stack, then RUN.`,
    trim: `Order ${n} of ${of}: trim the cards on the bench down to ${L.TRIM[state.lv.trim].par} lines.`,
  }[id];
}
function welcomeBack() { objective(state.room !== "hall" && !state.solved[state.room] ? roomObjective(state.room) : nextObjective()); }

const ENTER = {
  sort: ["The Sorting Floor. On the bench: an order as loose letters, one long piece.", "Read the plaque. Then look down at the bench and aim between two letters."],
  build: ["The Rigging Loft. The tokens hang along the bottom of the board on the far wall.", "Aim at a sign (a dashed circle) and press Use to hoist it."],
  cast: ["The Casting Bay. The board shows a tree and an empty tape. The desk punches the tape.", "Each key adds one line. RUN feeds the tape to the Engine, and its stack piles up as crates on the right."],
  trim: ["The Trimming Shop. On the bench: a tape laid out as cards, one per line.", "Aim at a card: the prompt says what trimming there would do."],
};
function enterRoom(r) {
  Audio.room(r);
  if (r === "hall") { objective(nextObjective()); return; }
  if (!state.solved[r]) objective(roomObjective(r));
  if (state.seenRooms.has(r)) return;
  state.seenRooms.add(r); save();
  if (!state.solved[r]) for (const line of ENTER[r]) say(line, 6500);
}

// ------------------------------------------------------------------ input
const keys = new Set();
addEventListener("keydown", (e) => {
  if (state.card === "panel" && (e.key === "Enter" || e.key === "Escape") && document.activeElement !== $("panel-ok")) { play(); return; }
  if (state.card === "menu" && e.key === "Escape") { play(); return; }
  if (state.card) return;
  keys.add(e.code);
  if (e.code === "KeyE" && !e.repeat) use();
  if (/^(Digit|Numpad)[1-9]$/.test(e.code) && !e.repeat) pressNth(Number(e.code.slice(-1)));
  if ((e.code === "PageUp" || e.code === "PageDown") && !e.repeat && kit) {
    kit.cam.pitch = Math.min(Math.max(kit.cam.pitch + (e.code === "PageDown" ? 0.06 : -0.06), -1.2), 1.2);
    camSeen = {yaw: kit.cam.yaw, pitch: kit.cam.pitch};
  }
  if (["KeyW", "KeyA", "KeyS", "KeyD", "Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "PageUp", "PageDown"].includes(e.code)) e.preventDefault();
});
addEventListener("keyup", (e) => keys.delete(e.code));
addEventListener("blur", () => keys.clear());
canvas.addEventListener("click", () => {
  if (touchFirst || state.card) return;
  if (document.pointerLockElement !== canvas) lockPointer();
  else use();
});
document.addEventListener("pointerlockchange", () => {
  if (document.pointerLockElement !== canvas && !state.card && !driven && !touchFirst) openMenu();
});
let camSeen = null;
document.addEventListener("mousemove", (e) => {
  if (document.pointerLockElement !== canvas || !kit || state.card) return;
  const k = 0.0024 * settings.sens;
  kit.cam.yaw += e.movementX * k;
  kit.cam.pitch = Math.min(Math.max(kit.cam.pitch + e.movementY * k * (settings.invert ? -1 : 1), -1.2), 1.2);
  camSeen = {yaw: kit.cam.yaw, pitch: kit.cam.pitch};
});
function settleDrag() {
  if (camSeen) {
    const dy = kit.cam.yaw - camSeen.yaw, dp = kit.cam.pitch - camSeen.pitch;
    if (dy || dp) {
      kit.cam.yaw = camSeen.yaw + dy * settings.sens;
      kit.cam.pitch = Math.min(Math.max(camSeen.pitch + dp * settings.sens * (settings.invert ? -1 : 1), -1.2), 1.2);
    }
  }
  camSeen = {yaw: kit.cam.yaw, pitch: kit.cam.pitch};
}
document.addEventListener("visibilitychange", () => { if (document.hidden && kit) save(); });
addEventListener("pagehide", () => { if (kit) save(); });

let stickInput = {forward: 0, right: 0, run: false}, stickId = null, stickOrigin = null;
const stickEl = $("stick"), knob = $("knob");
stickEl.addEventListener("pointerdown", (e) => { stickId = e.pointerId; stickOrigin = [e.clientX, e.clientY]; stickEl.setPointerCapture(e.pointerId); e.preventDefault(); Audio.start(); });
stickEl.addEventListener("pointermove", (e) => {
  if (e.pointerId !== stickId) return;
  const dx = e.clientX - stickOrigin[0], dy = e.clientY - stickOrigin[1], R = 56;
  stickInput = Walk.stick(dx, dy, R);
  const m = Math.min(1, Math.hypot(dx, dy) / R), a = Math.atan2(dy, dx);
  knob.style.transform = `translate(${Math.cos(a) * m * R}px, ${Math.sin(a) * m * R}px)`;
});
const stickEnd = (e) => { if (e.pointerId !== stickId) return; stickId = null; stickInput = {forward: 0, right: 0, run: false}; knob.style.transform = ""; };
stickEl.addEventListener("pointerup", stickEnd); stickEl.addEventListener("pointercancel", stickEnd);
$("use").addEventListener("click", () => use());
if (touchFirst) document.body.classList.add("touch");

function input(dt) {
  const k = (c) => keys.has(c);
  let forward = (k("KeyW") || k("ArrowUp") ? 1 : 0) - (k("KeyS") || k("ArrowDown") ? 1 : 0);
  let right = (k("KeyD") ? 1 : 0) - (k("KeyA") ? 1 : 0);
  if (k("ArrowLeft") && kit) { kit.cam.yaw -= 1.8 * dt * settings.sens; camSeen = {yaw: kit.cam.yaw, pitch: kit.cam.pitch}; }
  if (k("ArrowRight") && kit) { kit.cam.yaw += 1.8 * dt * settings.sens; camSeen = {yaw: kit.cam.yaw, pitch: kit.cam.pitch}; }
  if ((k("PageUp") || k("PageDown")) && kit) {
    kit.cam.pitch = Math.min(Math.max(kit.cam.pitch + (k("PageDown") ? 1 : -1) * 0.8 * dt * settings.sens, -1.2), 1.2);
    camSeen = {yaw: kit.cam.yaw, pitch: kit.cam.pitch};
  }
  if (stickId != null) { forward = stickInput.forward; right = stickInput.right; }
  return {forward, right, run: k("ShiftLeft") || k("ShiftRight") || stickInput.run};
}
function use() { if (!state.card && focus) press(focus.id); }
function fitFov() {
  const asp = canvas.clientWidth / Math.max(1, canvas.clientHeight);
  const need = 2 * Math.atan(Math.tan(MIN_HFOV * Math.PI / 360) / asp) * 180 / Math.PI;
  const f = Math.min(100, Math.max(settings.fov, need));
  if (Math.abs(f - fovNow) > 0.1) { fovNow = f; mod._tangle_view(ambient, fovNow); }
}
function screenRay(nx, ny) {
  const f = Walk.lookDir(me.yaw, me.pitch), r = v3.norm(v3.cross(f, [0, 1, 0])), u = v3.cross(r, f);
  const th = Math.tan(fovNow * Math.PI / 360), asp = canvas.clientWidth / Math.max(1, canvas.clientHeight);
  return v3.norm(v3.add(f, v3.add(v3.mul(r, nx * th * asp), v3.mul(u, ny * th))));
}

// ------------------------------------------------------------------ frame
let lastT = null, stride = 0, lastSave = 0, lastPointsT = 0;
function tick(t, now) {
  const dt = lastT == null ? 0 : Math.min(0.5, t - lastT); lastT = t;
  settleDrag();
  me.yaw = kit.cam.yaw; me.pitch = kit.cam.pitch;
  fitFov();
  if (!state.card) {
    const before = me, inp = input(dt);
    for (let left = dt; left > 1e-6; left -= 0.05) me = Walk.step(me, inp, Math.min(0.05, left), collide);
    stride += Math.hypot(me.x - before.x, me.z - before.z);
    if (stride > (inp.run ? 1.05 : 0.78)) { stride = 0; Audio.step(state.room); }
    if (t - lastSave > 3) { lastSave = t; save(); }
  }
  kit.cam.tx = me.x; kit.cam.ty = me.y + Walk.EYE; kit.cam.tz = me.z; kit.cam.dist = 1;
  const r = World.roomAt(me.x, me.z);
  if (r !== state.room) { state.room = r; enterRoom(r); }
  runTick(t); orderTick(t);
  if ((state.order.show >= 0 || (state.run && state.run.busy)) && t - lastPointsT > 0.05) { lastPointsT = t; refreshPoints(t); }
  const prev = focus && focus.id;
  focus = !state.card ? aim(Walk.lookDir(me.yaw, me.pitch)) : null;
  // what's aimed at shows on the boards: a gap, a sign, a card
  const want = {
    sort: focus && focus.id.startsWith("cut:") ? Number(focus.id.slice(4)) : null,
    build: focus && focus.id.startsWith("hoist:") ? Number(focus.id.slice(6)) : null,
    trim: focus && focus.id.startsWith("card:") ? Number(focus.id.slice(5)) : null,
  };
  if (want.sort !== sortAim) { sortAim = want.sort; refreshSort(); }
  if (want.build !== rigAim) { rigAim = want.build; refreshRig(); }
  if (want.trim !== trimAim) { trimAim = want.trim; refreshTrim(); }
  const text = focus && label(focus.id);
  $("cross").classList.toggle("active", !!text);
  $("use").classList.toggle("ready", !!text);
  const p = $("prompt");
  if (text) { p.textContent = `${touchFirst ? "Use" : "E"}: ${text}`; p.hidden = false; } else p.hidden = true;
  if ((focus && focus.id) !== prev || (pressed.id && now > pressed.until)) { if (pressed.id && now > pressed.until) pressed.id = null; refreshItems(now); }
  captions(now);
  state.frames++;
}

// ------------------------------------------------------------------ boot
async function boot() {
  mod = await StrataLoader.load({script: "engine/tangle-engine.js", factory: "createTangleEngine", wasm: "engine/tangle-engine.wasm",
    title: "Tapeworks", poster: "assets/poster.jpg", fallback: {href: "https://get.webgl.org/webgl2/", text: "Check WebGL 2 on this computer"}});
  const name = (() => { try { const g = document.createElement("canvas").getContext("webgl2"); const x = g.getExtension("WEBGL_debug_renderer_info"); return String(g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER)); } catch (e) { return ""; } })();
  const software = /swiftshader|llvmpipe|software/i.test(name);
  mod._tangle_configure(software ? 0 : 1, driven ? 1 : 0);
  kit = StrataKit.create({
    module: mod, canvas,
    camera: {yaw: me.yaw, pitch: me.pitch, dist: 1, tx: me.x, ty: me.y + Walk.EYE, tz: me.z},
    limits: {minPitch: -1.2, maxPitch: 1.2, minDist: 1, maxDist: 1},
    idleOrbit: false, dprCap: software ? 0.75 : 1.5, quality: software ? 0 : undefined,
    frame: tick,
    onKey: (e) => e.key !== "Tab",
    pick: (x, y) => aim(screenRay(x / canvas.clientWidth * 2 - 1, 1 - y / canvas.clientHeight * 2)),
    idOf: (hit) => hit.id,
    onTap: (hit) => { if (touchFirst && hit && !state.card) press(hit.id); },
    onSlow: () => { kit.dprCap = Math.max(0.5, kit.dprCap * 0.75); ambient = 0.62; mod._tangle_view(ambient, fovNow); },
    onFatal: (code, msg) => StrataLoader.fallback(code, msg),
  });
  ambient = software ? 0.62 : 0.45; fovNow = settings.fov;
  mod._tangle_view(ambient, fovNow);
  state.room = World.roomAt(me.x, me.z);
  buildScene();
  if (driven) { setCard(null); welcomeBack(); } else { setCard("title"); $("begin").focus(); }
  if (!driven) kit.start();
  StrataLoader.done();
  for (const l of document.querySelectorAll(".sk-loader")) if (StrataLoader.state === "done") l.hidden = true;
  // tools/shots.cjs drives the game through this
  window.__tapeworks = {
    state, L, World, get me() { return me; },
    pose(x, z, yaw, pitch = 0) { me = {...me, x, z, y: 0, yaw, pitch}; Object.assign(kit.cam, {yaw, pitch, tx: x, ty: Walk.EYE, tz: z}); camSeen = {yaw, pitch}; },
    press, card: setCard, openMenu, play, debrief, focus: () => focus,
    reset() { store.set(SAVE_KEY, "{}"); },
  };
}
boot().catch((e) => { console.error(e); StrataLoader.fallback && StrataLoader.fallback("engine", String(e)); });
