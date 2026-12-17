// The Tapeworks' little language and its compiler, in four stages: sort (lexer), build (parser),
// cast (code generation for a stack machine, the Engine) and trim (optimiser). Plus the puzzle
// rules each room uses. Pure: no DOM, no engine, so node tests run it.

export const OPS = [">=", "<=", "==", "=", "+", "-", "*", "/", ">", "<", "(", ")"];
export const OPN = {"+": "ADD", "-": "SUB", "*": "MUL", "/": "DIV"};
export const SYM = {ADD: "+", SUB: "-", MUL: "*", DIV: "/"};
export const KIND = {name: "name", num: "number", op: "sign"};
export const PREC = {"+": 1, "-": 1, "*": 2, "/": 2};

// ------------------------------------------------------------------ stage 1: sort (the lexer)
// What one piece of text is, if it's a token at all.
export function classify(p) {
  if (/^[a-z][a-z0-9]*$/.test(p)) return "name";
  if (/^\d+$/.test(p)) return "num";
  if (OPS.includes(p)) return "op";
  return null;
}

// The longest token at each point (spaces skipped). Each token: {t, v, s (start), i (index)}.
export function lex(src) {
  const out = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === " ") { i++; continue; }
    const rest = src.slice(i), m = rest.match(/^[a-z][a-z0-9]*/) || rest.match(/^\d+/);
    if (m) { out.push({t: classify(m[0]), v: m[0], s: i, i: out.length}); i += m[0].length; continue; }
    const op = OPS.find((o) => src.startsWith(o, i));
    if (op) { out.push({t: "op", v: op, s: i, i: out.length}); i += op.length; continue; }
    throw new Error(`The sorter can't read “${c}”. Use lowercase names, numbers, + - * / and brackets.`);
  }
  return out;
}

// ------------------------------------------------------------------ stage 2: build (the parser)
// Precedence climbing. A leaf: {leaf, t, col}; a node: {op, l, r, col}. col is the token's index,
// which is also its column on every board.
export function parse(toks) {
  let p = 0;
  function primary() {
    const t = toks[p];
    if (!t) throw new Error("The line stops before it is finished.");
    if (t.v === "(") {
      p++;
      const e = expr(1);
      if (!toks[p] || toks[p].v !== ")") throw new Error("A “(” is never closed.");
      p++;
      return e;
    }
    if (t.t === "num" || t.t === "name") { p++; return {leaf: t.v, t: t.t, col: t.i}; }
    throw new Error(`Expected a number or a name, found “${t.v}”.`);
  }
  function expr(min) {
    let l = primary();
    while (p < toks.length && PREC[toks[p].v] >= min) {
      const o = toks[p];
      p++;
      const r = expr(PREC[o.v] + 1);
      l = {op: o.v, l, r, col: o.i};
    }
    return l;
  }
  if (!toks.length) throw new Error("There's nothing to compile.");
  const tree = expr(1);
  if (p < toks.length) throw new Error(`“${toks[p].v}” can't go there.`);
  return tree;
}

export const isLeaf = (t) => t.leaf !== undefined;
export const height = (t) => (isLeaf(t) ? 0 : 1 + Math.max(height(t.l), height(t.r)));
export function evalTree(t, env = {}) {
  if (isLeaf(t)) return t.t === "num" ? Number(t.leaf) : (t.leaf in env ? env[t.leaf] : NaN);
  const a = evalTree(t.l, env), b = evalTree(t.r, env);
  return t.op === "+" ? a + b : t.op === "-" ? a - b : t.op === "*" ? a * b : (b === 0 ? NaN : Math.trunc(a / b));
}
export function sameTree(a, b) {
  if (isLeaf(a) || isLeaf(b)) return isLeaf(a) && isLeaf(b) && a.leaf === b.leaf && a.col === b.col;
  return a.op === b.op && a.col === b.col && sameTree(a.l, b.l) && sameTree(a.r, b.r);
}

// ------------------------------------------------------------------ stage 3: cast (code generation)
// Each sign after both of its halves: a post-order walk, which is what a stack machine needs.
export function codegen(t) {
  if (isLeaf(t)) return [(t.t === "num" ? "PUSH " : "LOAD ") + t.leaf];
  return [...codegen(t.l), ...codegen(t.r), OPN[t.op]];
}

// The Engine: a stack machine. Returns {trace: [{i, stack}], stack} or {err, i, trace}.
export function run(prog, env = {}) {
  const st = [], trace = [];
  for (let i = 0; i < prog.length; i++) {
    const [op, a] = prog[i].split(" ");
    if (op === "PUSH") st.push(Number(a));
    else if (op === "LOAD") {
      if (!(a in env)) return {err: `Nothing is stored in “${a}”. Only x has a value here.`, trace, i};
      st.push(env[a]);
    } else {
      if (st.length < 2) return {err: `${op} takes the top two numbers off the stack, but there ${st.length === 1 ? "is only 1" : "are none"}.`, trace, i};
      const b = st.pop(), x = st.pop();
      if (op === "DIV" && b === 0) return {err: "DIV by zero: the Engine jams.", trace, i};
      st.push(op === "ADD" ? x + b : op === "SUB" ? x - b : op === "MUL" ? x * b : Math.trunc(x / b));
    }
    trace.push({i, stack: st.slice()});
  }
  return {trace, stack: st};
}

// ------------------------------------------------------------------ stage 4: trim (the optimiser)
// One rewrite around line i, or null: fold two fixed numbers and a sign into one number, or drop a
// "+ 0", "- 0", "* 1" or "/ 1". Both keep the program's meaning for every x. from: the first line
// the rewrite used up; at: where the folded number now lies (-1 when nothing took the lines' place).
export function trimAt(prog, i) {
  const P = (k) => (prog[k] && prog[k].startsWith("PUSH ") ? Number(prog[k].slice(5)) : null);
  const isOp = (k) => prog[k] in SYM;
  for (let j = i - 2; j <= i; j++) {
    if (j < 0) continue;
    if (P(j) !== null && P(j + 1) !== null && isOp(j + 2)) {
      const r = run(prog.slice(j, j + 3));
      if (r.err) continue;
      const v = r.stack[0];
      return {prog: [...prog.slice(0, j), "PUSH " + v, ...prog.slice(j + 3)], at: j, from: j, kind: "fold",
        msg: `Folded ${P(j)} ${SYM[prog[j + 2]]} ${P(j + 1)} into ${v}. It's worked out once, now, instead of every time the tape runs.`};
    }
  }
  for (let j = i - 1; j <= i; j++) {
    if (j < 0 || j + 1 >= prog.length) continue;
    const a = P(j), o = prog[j + 1];
    if ((a === 0 && (o === "ADD" || o === "SUB")) || (a === 1 && (o === "MUL" || o === "DIV"))) {
      return {prog: [...prog.slice(0, j), ...prog.slice(j + 2)], at: -1, from: j, kind: "identity",
        msg: a === 0 ? `Removed “${SYM[o]} 0”. Adding or taking away zero changes nothing.` : `Removed “${SYM[o]} 1”. Multiplying or dividing by one changes nothing.`};
    }
  }
  return null;
}
export function optimiseAll(prog) {
  let p = prog, go = true;
  while (go) {
    go = false;
    for (let i = 0; i < p.length; i++) { const r = trimAt(p, i); if (r) { p = r.prog; go = true; break; } }
  }
  return p;
}
// Whether line i is still on the tape once everything that can be trimmed has been.
export function staysAt(prog, i) {
  for (let p = prog, at = i; ;) {
    const j = p.findIndex((_, k) => trimAt(p, k));
    if (j < 0) return true;
    const r = trimAt(p, j), size = r.kind === "fold" ? 3 : 2;   // the lines the rewrite used up
    if (at >= r.from && at < r.from + size) return false;
    if (at > r.from) at -= p.length - r.prog.length;
    p = r.prog;
  }
}
// Why trimAt found nothing at line i: the prompt while aiming at it, and the board's message.
export function trimWhyNot(prog, i) {
  if (!prog[i].startsWith("LOAD ") && !(prog[i] in SYM)) return {aim: "nothing to trim around this card",
    msg: "Nothing to trim here. Look for two fixed numbers right before a sign, or a “+ 0” or “* 1”."};
  if (!staysAt(prog, i)) return {aim: "nothing to trim here yet: trim the cards before it first",
    msg: "Nothing to trim here yet. Trim the cards before it first, then look at this one again."};
  return {aim: "this step works with x: it has to stay",
    msg: "This step works with x, and x isn't known until the tape runs. It has to stay."};
}

// ------------------------------------------------------------------ the orders (levels)
export const SORT = [
  {src: "price*3+tax"},
  {src: "count>=10", hint: "“>” and “=” are both signs, but together they mean “at least”."},
  {src: "area2=w*h", hint: "A name can have digits in it, as long as it starts with a letter."},
];
export const BUILD = [
  {src: "2 + 3 * 4", tip: "Multiplying binds tighter than adding, so * goes up first."},
  {src: "8 - 3 - 2", tip: "Signs of equal strength join left to right: 8 - 3 first, then - 2."},
  {src: "(2 + 3) * 4", tip: "Brackets come first. Hoist what's inside them before anything else."},
  {src: "1 + 2 * 3 - 4", tip: "* first, then + and - from left to right."},
];
export const CAST = [{src: "2 + 3 * 4"}, {src: "8 - 3 - 2"}, {src: "(2 + 3) * (7 - 4)"}];
export const TRIM = [{src: "x + 2 * 3", par: 3}, {src: "(x + 0) * (4 - 3)", par: 1}, {src: "(x + 1) + 2 * 0", par: 3}];
// Tonight's order: what the Engine Hall runs once every room works.
export const ORDER = {src: "x * (2 + 3) + 0", x: 8};
export const TEST_XS = [1, 5, 10];

// ------------------------------------------------------------------ room rules
// Sort: the pieces a set of cuts makes, and whether they're right. Gap k sits before character k.
export function pieces(src, cuts) {
  const b = [0, ...[...cuts].sort((a, c) => a - c), src.length], out = [];
  for (let j = 0; j < b.length - 1; j++) { const v = src.slice(b[j], b[j + 1]); out.push({v, s: b[j], k: classify(v)}); }
  return out;
}
export function sortCheck(src, cuts) {
  const cs = new Set(cuts), target = lex(src), want = target.map((t) => t.s).filter((s) => s > 0);
  const ps = pieces(src, cs);
  if (want.length === cs.size && want.every((s) => cs.has(s))) return {solved: true, pieces: ps, target};
  const bad = ps.find((p) => !p.k);
  if (bad) return {solved: false, pieces: ps, target, bad: bad.v};
  const short = ps.find((p) => { const t = target.find((t) => t.s === p.s); return t && p.v.length < t.v.length; });
  return {solved: false, pieces: ps, target, short: short ? {piece: short.v, whole: target.find((t) => t.s === short.s).v} : null};
}

// Build: the row of items after hoisting signs in a given order. An item is {k: "val", tree},
// {k: "op", v, col} (not yet hoisted) or {k: "paren", v, col}.
export function startItems(toks) {
  return toks.map((t) => (t.v === "(" || t.v === ")" ? {k: "paren", v: t.v, col: t.i}
    : t.t === "op" ? {k: "op", v: t.v, col: t.i} : {k: "val", tree: {leaf: t.v, t: t.t, col: t.i}}));
}
export function hoist(items, col) {
  const i = items.findIndex((it) => it.k === "op" && it.col === col);
  if (i < 0) return {err: "That sign is already up."};
  const l = items[i - 1], r = items[i + 1];
  if (!l || !r || l.k !== "val" || r.k !== "val") return {err: "A bracket is in the way. Hoist what's inside the brackets first."};
  const next = [...items.slice(0, i - 1), {k: "val", tree: {op: items[i].v, l: l.tree, r: r.tree, col}}, ...items.slice(i + 2)];
  // a bracket pair around one finished branch has done its job
  for (let j = 0; j + 2 < next.length; j++) {
    if (next[j].k === "paren" && next[j].v === "(" && next[j + 1].k === "val" && next[j + 2].k === "paren" && next[j + 2].v === ")") { next.splice(j, 3, next[j + 1]); j = -1; }
  }
  return {items: next};
}
export function buildState(src, order) {
  const toks = lex(src);
  let items = startItems(toks);
  for (const col of order) { const r = hoist(items, col); if (r.err) break; items = r.items; }
  const want = parse(toks), done = items.length === 1 && items[0].k === "val";
  return {toks, items, want, done, right: done && sameTree(items[0].tree, want), ops: toks.filter((t) => t.v in PREC).length};
}

// Cast: run a tape against a tree's value.
export function castCheck(src, prog) {
  const want = evalTree(parse(lex(src))), r = run(prog);
  if (r.err) return {ok: false, r, want, msg: `Line ${r.i + 1}: ${r.err}`};
  if (r.stack.length !== 1) return {ok: false, r, want, msg: r.stack.length ? `The Engine finished with ${r.stack.length} numbers left on the stack. Every number needs a sign to combine it with the rest.` : "The Engine finished with an empty stack."};
  if (r.stack[0] !== want) return {ok: false, r, want, msg: `The Engine got ${r.stack[0]}, but the tree is worth ${want}. A sign goes right after both of its halves are on the stack: read the tree from the bottom up.`};
  return {ok: true, r, want, msg: `The Engine left ${want} on the stack. ${prog.length} lines of tape.`};
}
export const castPar = (src) => lex(src).filter((t) => t.t === "num" || t.t === "name").length * 2 - 1;
export function castKeys(src) {
  const nums = [...new Set(lex(src).filter((t) => t.t === "num").map((t) => t.v))];
  return [...nums.map((n) => "PUSH " + n), "ADD", "SUB", "MUL"];
}
