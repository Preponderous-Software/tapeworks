import test from "node:test";
import assert from "node:assert/strict";
import * as L from "../src/lang.js";
import * as Walk from "../src/kit/walk.js";
import * as World from "../src/world.js";

test("the sorter takes the longest token it can", () => {
  assert.deepEqual(L.lex("count>=10").map((t) => t.v), ["count", ">=", "10"]);
  assert.deepEqual(L.lex("area2=w*h").map((t) => t.v), ["area2", "=", "w", "*", "h"]);
  assert.throws(() => L.lex("a $ b"), /can't read/);
});

test("every Sort order is solved by its own token boundaries, and only by them", () => {
  for (const {src} of L.SORT) {
    const cuts = L.lex(src).map((t) => t.s).filter((s) => s > 0);
    assert.equal(L.sortCheck(src, cuts).solved, true, src);
    assert.equal(L.sortCheck(src, cuts.slice(1)).solved, false, src);
  }
  // splitting a two-character sign reads fine but isn't the longest token
  const c = L.sortCheck("count>=10", [5, 6, 7]);
  assert.equal(c.solved, false);
  assert.equal(c.short.piece, ">");
  assert.equal(c.short.whole, ">=");
});

test("the parser follows precedence, left-to-right and brackets", () => {
  assert.equal(L.evalTree(L.parse(L.lex("2 + 3 * 4"))), 14);
  assert.equal(L.evalTree(L.parse(L.lex("8 - 3 - 2"))), 3);
  assert.equal(L.evalTree(L.parse(L.lex("(2 + 3) * 4"))), 20);
  assert.throws(() => L.parse(L.lex("(2 + 3")), /never closed/);
});

test("hoisting signs in the right order builds the parser's tree; the wrong order doesn't", () => {
  // columns: 2 + 3 * 4 -> + is col 1, * is col 3
  assert.equal(L.buildState("2 + 3 * 4", [3, 1]).right, true);
  const wrong = L.buildState("2 + 3 * 4", [1, 3]);
  assert.equal(wrong.done, true);
  assert.equal(wrong.right, false);
  assert.equal(L.evalTree(wrong.items[0].tree), 20);
  // brackets block a sign that would reach past them
  const items = L.startItems(L.lex("(2 + 3) * 4"));
  assert.match(L.hoist(items, 5).err, /bracket/);
  assert.equal(L.buildState("(2 + 3) * 4", [2, 5]).right, true);
  for (const {src} of L.BUILD) {
    const want = L.parse(L.lex(src)), order = [];
    (function post(t) { if (L.isLeaf(t)) return; post(t.l); post(t.r); order.push(t.col); })(want);
    assert.equal(L.buildState(src, order).right, true, src);
  }
});

test("the code generator's tape runs to the tree's value, at par length", () => {
  for (const {src} of L.CAST) {
    const prog = L.codegen(L.parse(L.lex(src)));
    const c = L.castCheck(src, prog);
    assert.equal(c.ok, true, src);
    assert.equal(prog.length, L.castPar(src));
    for (const ins of prog) assert.ok(L.castKeys(src).includes(ins), `${ins} has a key`);
  }
  assert.match(L.castCheck("2 + 3 * 4", ["PUSH 2", "ADD"]).msg, /only 1/);
  assert.match(L.castCheck("2 + 3 * 4", ["PUSH 2", "PUSH 3", "ADD", "PUSH 4", "MUL"]).msg, /got 20/);
});

test("every Trim order reaches its target, and trimming never changes an answer", () => {
  for (const {src, par} of L.TRIM) {
    const prog = L.codegen(L.parse(L.lex(src))), opt = L.optimiseAll(prog);
    assert.equal(opt.length, par, src);
    for (const x of L.TEST_XS) assert.deepEqual(L.run(opt, {x}).stack, L.run(prog, {x}).stack);
  }
  assert.equal(L.trimAt(["LOAD x", "PUSH 2", "ADD"], 2), null);   // x isn't known yet
});

test("a card is only said to have to stay when the fully trimmed tape still has it", () => {
  const tape = (src) => L.codegen(L.parse(L.lex(src)));
  // LOAD x, PUSH 0, ADD, PUSH 4, PUSH 3, SUB, MUL: the MUL goes once 4 - 3 is folded into 1
  const two = tape("(x + 0) * (4 - 3)");
  assert.equal(L.trimAt(two, 6), null);
  assert.match(L.trimWhyNot(two, 6).msg, /yet/);
  assert.match(L.trimWhyNot(two, 6).aim, /yet/);
  assert.match(L.trimWhyNot(two, 0).msg, /has to stay/);
  // LOAD x, PUSH 2, PUSH 3, MUL, ADD: the ADD is x's, before the fold and after it
  const one = tape("x + 2 * 3");
  assert.match(L.trimWhyNot(one, 4).msg, /has to stay/);
  assert.match(L.trimWhyNot(L.trimAt(one, 3).prog, 2).aim, /has to stay/);
  assert.match(L.trimWhyNot(["LOAD x", "PUSH 2", "ADD"], 1).msg, /Nothing to trim here\./);
  for (const src of [...L.TRIM.map((t) => t.src), L.ORDER.src]) {
    const prog = tape(src), stay = prog.filter((_, i) => L.staysAt(prog, i));
    // what stays is the trimmed tape, less any number that folding made
    const opt = L.optimiseAll(prog);
    assert.deepEqual(stay.filter((s) => !s.startsWith("PUSH")), opt.filter((s) => !s.startsWith("PUSH")), src);
  }
});

test("tonight's order compiles, trims and runs", () => {
  const prog = L.codegen(L.parse(L.lex(L.ORDER.src))), opt = L.optimiseAll(prog);
  assert.ok(opt.length < prog.length);
  assert.equal(L.run(opt, {x: L.ORDER.x}).stack[0], 40);
});

test("you can walk from the hall into every room and back", () => {
  const world = World.collision();
  for (const room of World.ROOMS) {
    let me = Walk.spawn(World.SPAWN.x, World.SPAWN.z, 0);
    // to the hall side of the door, then through the corridor to the room's middle
    const route = [[World.HALL.x0 * 0 + Math.sign(room.cx) * 5.5, room.door], [room.cx > 0 ? room.x0 + 1.2 : room.x1 - 1.2, room.door], [room.cx, room.door]];
    for (const [tx, tz] of route) {
      for (let i = 0; i < 600 && Math.hypot(me.x - tx, me.z - tz) > 0.15; i++) {
        const yaw = Math.atan2(-(tz - me.z), -(tx - me.x));
        me = Walk.step({...me, yaw}, {forward: 1, right: 0}, 1 / 30, world);
      }
      assert.ok(Math.hypot(me.x - tx, me.z - tz) < 0.3, `${room.id}: reached (${tx}, ${tz}), stuck at (${me.x.toFixed(2)}, ${me.z.toFixed(2)})`);
    }
    assert.equal(World.roomAt(me.x, me.z), room.id);
  }
});

test("the hall and every room have a tone of their own, the hall's first", () => {
  assert.equal(World.TONES.length, 6);
  assert.equal(World.TONES[0], World.roomAt(0, 0));
  for (const room of World.ROOMS) assert.ok(World.TONES.includes(room.id), `${room.id} has no tone`);
  assert.equal(new Set(World.TONES).size, World.TONES.length);
});
