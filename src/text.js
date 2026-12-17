// Plaques and boards, drawn on a canvas and handed to the engine as RGBA textures. Each function
// takes plain data and returns {w, h, rgba}. The tree layout is exported: the Rigging Loft aims at
// the same columns it draws.
import * as L from "./lang.js";

export const INK = "#1b1f24", PAPER = "#ece7dc", AMBER = "#e3a33b", GREEN = "#7fd99a", RED = "#f08070";
const SERIF = 'Georgia, "Times New Roman", serif', MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';
const SANS = '"Arial Narrow", "Helvetica Neue", Arial, sans-serif';
// token kinds: the same colours on every board and on the 3D blocks
export const KIND_CSS = {name: "#37bfb1", num: "#8c90ff", op: "#d083ef", bad: "#ef6b5f", none: "#8a96a3"};
export const KIND_RGB = {name: [0.16, 0.62, 0.57], num: [0.38, 0.40, 0.86], op: [0.66, 0.34, 0.80], bad: [0.78, 0.30, 0.25], none: [0.45, 0.48, 0.52]};
export const insKind = (s) => (s.startsWith("PUSH") ? "num" : s.startsWith("LOAD") ? "name" : "op");

function canvas(doc, W, H) {
  const c = doc.createElement("canvas"); c.width = W; c.height = H;
  return [c, c.getContext("2d")];
}
const done = (g, W, H) => ({w: W, h: H, rgba: g.getImageData(0, 0, W, H).data});

function wrap(ctx, text, maxW) {
  const out = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(" ")) {
      const t = line ? line + " " + word : word;
      if (ctx.measureText(t).width > maxW && line) { out.push(line); line = word; } else line = t;
    }
    out.push(line);
  }
  return out;
}
function label(g, text, x, y, size = 24, col = "#9fb0c2") { g.fillStyle = col; g.font = `600 ${size}px ${MONO}`; g.fillText(text, x, y); }
function message(g, text, good, x, yBottom, maxW, size = 32) {
  if (!text) return;
  g.font = `700 ${size}px ${SERIF}`; g.fillStyle = good ? GREEN : AMBER;
  const lines = wrap(g, text, maxW);
  lines.forEach((l, i) => g.fillText(l, x, yBottom - (lines.length - 1 - i) * size * 1.2));
}

// A plaque: {kicker?, title, body, w, h (metres), dark?}. Shrinks its type until everything fits.
export function plaque(doc, spec) {
  const W = Math.round(Math.min(1600, Math.max(760, spec.w * 230))), H = Math.round(W * spec.h / spec.w);
  const [, g] = canvas(doc, W, H);
  const bg = spec.dark ? "#1a1d21" : PAPER, fg = spec.dark ? "#ece6da" : INK, pad = W * 0.07;
  const layout = (k) => {
    const ops = []; let y = pad;
    if (spec.kicker) { ops.push(["kicker", spec.kicker.toUpperCase(), y + W * 0.03 * k]); y += W * 0.06 * k; }
    if (spec.title) {
      const size = W * (spec.titleSize || 0.075) * k;
      g.font = `700 ${Math.round(size)}px ${SERIF}`;
      for (const l of wrap(g, spec.title, W - 2 * pad)) { y += size * 1.05; ops.push(["title", l, y, size]); }
      y += W * 0.035 * k;
    }
    if (spec.body) {
      const size = W * (spec.bodySize || 0.04) * k;
      g.font = `400 ${Math.round(size)}px ${SERIF}`;
      for (const l of wrap(g, spec.body, W - 2 * pad)) { y += size * 1.42; ops.push(["body", l, y, size]); }
    }
    return {ops, bottom: y};
  };
  let k = 1, lay = layout(k);
  while (lay.bottom > H - pad * 0.8 && k > 0.4) { k *= 0.94; lay = layout(k); }
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  g.strokeStyle = spec.dark ? "#c9a24f" : INK; g.lineWidth = W * 0.006; g.strokeRect(W * 0.02, W * 0.02, W - W * 0.04, H - W * 0.04);
  for (const [kind, text, y, size] of lay.ops) {
    if (kind === "kicker") { g.fillStyle = spec.dark ? "#c9a24f" : "#7a5a2a"; g.font = `600 ${Math.round(W * 0.032 * k)}px ${MONO}`; }
    else { g.fillStyle = fg; g.font = `${kind === "title" ? 700 : 400} ${Math.round(size)}px ${SERIF}`; }
    g.fillText(text, pad, y);
  }
  return done(g, W, H);
}

// Token chips in a row, wrapping: [{text, kind, sub?}]. Returns the y below the last line.
function chips(g, list, x0, y0, maxX, size) {
  let x = x0, y = y0;
  const padX = size * 0.32, hgt = size * (list.some((t) => t.sub) ? 2.0 : 1.45), gap = size * 0.25;
  for (const t of list) {
    g.font = `700 ${size}px ${MONO}`;
    const w = Math.max(g.measureText(t.text).width + 2 * padX, t.sub ? size * 2.4 : 0);
    if (x + w > maxX && x > x0) { x = x0; y += hgt + gap * 1.5; }
    const col = KIND_CSS[t.kind] || KIND_CSS.none;
    g.fillStyle = "rgba(255,255,255,0.06)"; g.beginPath(); g.roundRect(x, y, w, hgt, size * 0.16); g.fill();
    g.strokeStyle = col; g.lineWidth = Math.max(2, size * 0.07); g.stroke();
    g.fillStyle = col; g.textAlign = "center";
    g.fillText(t.text, x + w / 2, y + size * 1.08);
    if (t.sub) { g.font = `600 ${Math.round(size * 0.42)}px ${MONO}`; g.fillStyle = "#9fb0c2"; g.fillText(t.sub.toUpperCase(), x + w / 2, y + size * 1.72); }
    g.textAlign = "left";
    x += w + gap;
  }
  return y + hgt;
}

// ------------------------------------------------------------------ trees
// n token columns across [x0, x1], `rows` levels from the bottom row (yBottom) up.
export function treeLayout(n, rows, x0, x1, yTop, yBottom) {
  const cw = (x1 - x0) / n, rh = rows > 1 ? (yBottom - yTop) / (rows - 1) : 0;
  return {cw, X: (c) => x0 + (c + 0.5) * cw, Y: (k) => yBottom - k * rh};
}
// items: the Rigging Loft's row (see lang.js startItems/hoist); a finished tree is [{k: "val", tree}].
function drawForest(g, toks, items, lay, opts = {}) {
  const r = Math.min(lay.cw * 0.36, opts.r || 34), env = opts.env || {};
  const live = new Set(items.filter((it) => it.k === "paren").map((it) => it.col));
  g.lineCap = "round";
  const walkEdges = (t) => {
    if (L.isLeaf(t)) return;
    for (const c of [t.l, t.r]) {
      g.strokeStyle = "#7d8c9b"; g.lineWidth = Math.max(2, r * 0.12);
      g.beginPath(); g.moveTo(lay.X(t.col), lay.Y(L.height(t))); g.lineTo(lay.X(c.col), lay.Y(L.height(c))); g.stroke();
      walkEdges(c);
    }
  };
  const opNode = (x, y, sym, tap, val) => {
    g.beginPath(); g.arc(x, y, r, 0, 2 * Math.PI);
    g.fillStyle = tap ? "#3a2445" : "#20262d"; g.fill();
    g.strokeStyle = KIND_CSS.op; g.lineWidth = Math.max(2, r * 0.12);
    if (tap) g.setLineDash([r * 0.3, r * 0.2]);
    g.stroke(); g.setLineDash([]);
    g.fillStyle = KIND_CSS.op; g.font = `700 ${Math.round(r * 1.1)}px ${MONO}`; g.textAlign = "center"; g.fillText(sym, x, y + r * 0.38);
    if (val !== undefined && Number.isFinite(val)) { g.fillStyle = AMBER; g.font = `700 ${Math.round(r * 0.72)}px ${MONO}`; g.textAlign = "left"; g.fillText(String(val), x + r * 1.1, y - r * 0.55); }
    g.textAlign = "left";
  };
  const walkNodes = (t) => { if (L.isLeaf(t)) return; walkNodes(t.l); walkNodes(t.r); opNode(lay.X(t.col), lay.Y(L.height(t)), t.op, false, opts.values === false ? undefined : L.evalTree(t, env)); };
  for (const it of items) if (it.k === "val") walkEdges(it.tree);
  for (const t of toks) {
    const x = lay.X(t.i), y = lay.Y(0);
    if (t.t === "num" || t.t === "name") {
      const w = Math.min(lay.cw * 0.86, r * 2.3), h = r * 1.8, col = KIND_CSS[t.t];
      g.fillStyle = "#20262d"; g.beginPath(); g.roundRect(x - w / 2, y - h / 2, w, h, r * 0.2); g.fill();
      g.strokeStyle = col; g.lineWidth = Math.max(2, r * 0.12); g.stroke();
      g.fillStyle = col; g.font = `700 ${Math.round(r * 1.0)}px ${MONO}`; g.textAlign = "center"; g.fillText(t.v, x, y + r * 0.36); g.textAlign = "left";
    } else if (t.v === "(" || t.v === ")") {
      g.globalAlpha = live.has(t.i) ? 1 : 0.22; g.fillStyle = "#9fb0c2"; g.font = `700 ${Math.round(r * 1.4)}px ${MONO}`; g.textAlign = "center";
      g.fillText(t.v, x, y + r * 0.5); g.textAlign = "left"; g.globalAlpha = 1;
    }
  }
  for (const it of items) {
    if (it.k === "val") walkNodes(it.tree);
    if (it.k === "op") opNode(lay.X(it.col), lay.Y(0), it.v, true, undefined);
  }
  if (opts.aim != null) {   // the sign you're aiming at
    g.strokeStyle = AMBER; g.lineWidth = Math.max(3, r * 0.16);
    g.beginPath(); g.arc(lay.X(opts.aim), lay.Y(0), r * 1.3, 0, 2 * Math.PI); g.stroke();
  }
}

// ------------------------------------------------------------------ Room 1: the Sorting Floor
// The letters on the blocks' tops, seen from above; each piece's letters share its colour.
export function sortRow(doc, {src, pieces, aim, cuts}) {
  const CW = 100, W = CW * src.length, H = Math.round(CW * 0.36 / 0.38);
  const [, g] = canvas(doc, W, H);
  g.fillStyle = "#3d2c1d"; g.fillRect(0, 0, W, H);
  for (const p of pieces) {
    const x = p.s * CW + 5, w = p.v.length * CW - 10;
    g.fillStyle = "#f1ebde"; g.beginPath(); g.roundRect(x, 6, w, H - 12, 12); g.fill();
    g.strokeStyle = KIND_CSS[p.k || "bad"]; g.lineWidth = 9; g.stroke();
    g.fillStyle = p.k ? KIND_CSS[p.k].replace("#", "#") : "#b24a3d";
    g.fillStyle = {name: "#0f6d64", num: "#3c40a4", op: "#7e2e99"}[p.k] || "#a3402b";
    g.font = `700 ${Math.round(CW * 0.62)}px ${MONO}`; g.textAlign = "center";
    [...p.v].forEach((ch, k) => g.fillText(ch, (p.s + k + 0.5) * CW, H * 0.68));
  }
  g.textAlign = "left";
  for (const k of cuts) { g.fillStyle = "#c9ced4"; g.fillRect(k * CW - 4, 0, 8, H); }
  if (aim != null) { g.fillStyle = AMBER; g.fillRect(aim * CW - 7, 0, 14, H); }
  return done(g, W, H);
}
export function sortBoard(doc, {level, levels, src, pieces, msg, good, solved}) {
  const W = 1500, H = Math.round(W * 1.8 / 5.4);
  const [, g] = canvas(doc, W, H);
  g.fillStyle = "#1c2128"; g.fillRect(0, 0, W, H);
  label(g, `ORDER ${level + 1} OF ${levels}`, 50, 58);
  g.fillStyle = "#f1ece2"; g.font = `700 64px ${MONO}`; g.fillText(src, 330, 66);
  label(g, solved ? "TOKENS" : "PIECES ON THE BENCH", 50, 140);
  chips(g, pieces.map((p) => ({text: p.v, kind: p.k || "bad", sub: p.k ? L.KIND[p.k] : "unreadable"})), 50, 160, W - 50, 44);
  g.font = `600 22px ${MONO}`;
  let x = 50;
  for (const [k, t] of [["name", "NAME"], ["num", "NUMBER"], ["op", "SIGN"], ["bad", "UNREADABLE"]]) {
    g.fillStyle = KIND_CSS[k]; g.fillRect(x, H - 128, 18, 18); g.fillStyle = "#9fb0c2"; g.fillText(t, x + 28, H - 112); x += g.measureText(t).width + 70;
  }
  message(g, msg, good, 50, H - 40, W - 100);
  return done(g, W, H);
}

// ------------------------------------------------------------------ Room 2: the Rigging Loft
export const RIG_W = 1600;
export const rigLayout = (n, rows, H) => treeLayout(n, rows, 60, RIG_W - 60, 190, H - 190);
export function rigBoard(doc, {level, levels, src, toks, items, rows, aim, msg, good}) {
  const W = RIG_W, H = Math.round(W * 3.6 / 6.2);
  const [, g] = canvas(doc, W, H);
  g.fillStyle = "#191d24"; g.fillRect(0, 0, W, H);
  // faint rungs for each level of the tree
  const lay = rigLayout(toks.length, rows, H);
  g.strokeStyle = "rgba(255,255,255,0.05)"; g.lineWidth = 2;
  for (let k = 0; k < rows; k++) { g.beginPath(); g.moveTo(40, lay.Y(k)); g.lineTo(W - 40, lay.Y(k)); g.stroke(); }
  label(g, `ORDER ${level + 1} OF ${levels}`, 50, 62);
  g.fillStyle = "#f1ece2"; g.font = `700 58px ${MONO}`; g.fillText(src, 330, 68);
  label(g, "HOIST A SIGN: IT LIFTS AND HOLDS ITS TWO NEIGHBOURS. THE AMBER NUMBER IS WHAT EACH BRANCH IS WORTH.", 50, 122, 21);
  drawForest(g, toks, items, lay, {r: 42, aim});
  message(g, msg, good, 50, H - 50, W - 100, 34);
  return done(g, W, H);
}

// ------------------------------------------------------------------ Room 3: the Casting Bay
export function castBoard(doc, {level, levels, src, toks, tree, prog, now, errAt, stack, msg, good}) {
  const W = 1600, H = Math.round(W * 2.5 / 6.2);
  const [, g] = canvas(doc, W, H);
  g.fillStyle = "#1e1b1a"; g.fillRect(0, 0, W, H);
  label(g, `ORDER ${level + 1} OF ${levels} · THE TREE FOR ${src} · WORTH ${L.evalTree(tree)}`, 40, 50, 22);
  const rows = L.height(tree) + 1;
  drawForest(g, toks, [{k: "val", tree}], treeLayout(toks.length, rows, 30, 640, 120, 440), {r: 28});
  // the tape
  g.strokeStyle = "#3a3330"; g.lineWidth = 2; g.beginPath(); g.moveTo(680, 70); g.lineTo(680, H - 110); g.moveTo(1200, 70); g.lineTo(1200, H - 110); g.stroke();
  label(g, "THE TAPE", 710, 100, 22);
  const lineH = Math.min(46, (H - 230) / Math.max(1, Math.ceil(prog.length / (prog.length > 8 ? 2 : 1))));
  if (!prog.length) { g.fillStyle = "#6f6a66"; g.font = `italic 30px ${SERIF}`; g.fillText("empty: press keys on the desk", 710, 150); }
  prog.forEach((s, i) => {
    const colN = prog.length > 8 ? (i < Math.ceil(prog.length / 2) ? 0 : 1) : 0, row = colN ? i - Math.ceil(prog.length / 2) : i;
    const x = 710 + colN * 245, y = 130 + row * lineH;
    if (i === now || i === errAt) { g.fillStyle = i === errAt ? "rgba(240,128,112,0.25)" : "rgba(227,163,59,0.25)"; g.fillRect(x - 10, y, 235, lineH - 4); }
    g.fillStyle = "#7a736e"; g.font = `400 ${Math.round(lineH * 0.5)}px ${MONO}`; g.fillText(String(i + 1).padStart(2, "0"), x, y + lineH * 0.68);
    g.fillStyle = KIND_CSS[insKind(s)]; g.font = `700 ${Math.round(lineH * 0.62)}px ${MONO}`; g.fillText(s, x + lineH * 0.95, y + lineH * 0.68);
  });
  // the stack
  label(g, "THE STACK", 1230, 100, 22);
  g.strokeStyle = "#7d8c9b"; g.lineWidth = 4; g.beginPath(); g.moveTo(1240, 140); g.lineTo(1240, 470); g.lineTo(1540, 470); g.lineTo(1540, 140); g.stroke();
  stack.forEach((v, i) => {
    const y = 470 - (i + 1) * 64;
    g.fillStyle = "#2a2f5a"; g.fillRect(1252, y + 4, 276, 56); g.strokeStyle = KIND_CSS.num; g.lineWidth = 3; g.strokeRect(1252, y + 4, 276, 56);
    g.fillStyle = KIND_CSS.num; g.font = `700 36px ${MONO}`; g.textAlign = "center"; g.fillText(String(v), 1390, y + 46); g.textAlign = "left";
  });
  message(g, msg, good, 40, H - 40, W - 80, 30);
  return done(g, W, H);
}
// The key labels along the desk's far edge. labels: [{text, at (metres from the strip's left), color}].
export function strip(doc, labels, width, height = 0.24) {
  const W = 2400, H = Math.round(W * height / width), [, g] = canvas(doc, W, H);
  g.fillStyle = "#ece6d6"; g.fillRect(0, 0, W, H);
  g.strokeStyle = "#1b1f24"; g.lineWidth = 6; g.strokeRect(3, 3, W - 6, H - 6);
  g.textAlign = "center";
  for (const {text, at, color} of labels) {
    const size = H * 0.4;
    g.font = `700 ${Math.round(size)}px ${MONO}`; g.fillStyle = color || "#f1ece2";
    const [a, b] = text.split(" ");
    if (b) { g.fillText(a, at / width * W, H * 0.44); g.fillText(b, at / width * W, H * 0.88); }
    else g.fillText(text, at / width * W, H * 0.66);
  }
  return done(g, W, H);
}

// ------------------------------------------------------------------ Room 4: the Trimming Shop
export function trimRow(doc, {prog, aim, fresh}) {
  const CW = 300, n = Math.max(1, prog.length), W = CW * n, H = Math.round(CW * 0.56 / 0.6);
  const [, g] = canvas(doc, W, H);
  g.fillStyle = "#3d2c1d"; g.fillRect(0, 0, W, H);
  prog.forEach((s, i) => {
    const x = i * CW + 10, w = CW - 20, kind = insKind(s);
    g.fillStyle = i === fresh ? "#e6f4e6" : "#f1ebde"; g.beginPath(); g.roundRect(x, 10, w, H - 20, 14); g.fill();
    g.fillStyle = KIND_CSS[kind]; g.fillRect(x, 10, w, 26);
    if (i === aim) { g.strokeStyle = AMBER; g.lineWidth = 12; g.stroke(); }
    g.fillStyle = "#6a6256"; g.font = `600 26px ${MONO}`; g.fillText(String(i + 1).padStart(2, "0"), x + 16, 72);
    const [a, b] = s.split(" ");
    g.fillStyle = {name: "#0f6d64", num: "#3c40a4", op: "#7e2e99"}[kind]; g.textAlign = "center";
    g.font = `700 ${b !== undefined ? 64 : 76}px ${MONO}`; g.fillText(a, x + w / 2, b !== undefined ? H * 0.58 : H * 0.66);
    if (b !== undefined) { g.font = `700 76px ${MONO}`; g.fillText(b, x + w / 2, H * 0.86); }
    g.textAlign = "left";
  });
  return done(g, W, H);
}
export function trimBoard(doc, {level, levels, src, now, start, par, rows, msg, good}) {
  const W = 1500, H = Math.round(W * 1.9 / 5.6);
  const [, g] = canvas(doc, W, H);
  g.fillStyle = "#18222a"; g.fillRect(0, 0, W, H);
  label(g, `ORDER ${level + 1} OF ${levels} · WRITTEN FROM`, 50, 58);
  g.fillStyle = "#f1ece2"; g.font = `700 50px ${MONO}`; g.fillText(src, 560, 64);
  const stat = (x, name, value, col) => { label(g, name, x, 128); g.fillStyle = col; g.font = `700 88px ${SERIF}`; g.fillText(String(value), x, 216); };
  stat(50, "LINES NOW", now, now <= par ? GREEN : "#f1ece2");
  stat(330, "STARTED AT", start, "#9fb0c2");
  stat(610, "TARGET", par, AMBER);
  label(g, "TEST BENCH: THE SAME ANSWERS?", 900, 128);
  g.font = `600 30px ${MONO}`;
  g.fillStyle = "#9fb0c2"; g.fillText("x", 910, 172); g.fillText("ORIGINAL", 990, 172); g.fillText("TRIMMED", 1220, 172);
  rows.forEach(([x, a, b], i) => {
    const y = 214 + i * 44;
    g.fillStyle = "#f1ece2"; g.fillText(String(x), 910, y); g.fillText(String(a), 990, y);
    g.fillStyle = a === b ? GREEN : RED; g.fillText(`${b}  ${a === b ? "✓" : "✗"}`, 1220, y);
  });
  message(g, msg, good, 50, H - 40, W - 100, 30);
  return done(g, W, H);
}

// ------------------------------------------------------------------ the Engine Hall
// The Order board: tonight's order and what each room makes of it. stages: {sort, build, cast, trim}
// (booleans: working yet?); show: how far the run has got (-1: not running, 0-4: stage, 5: result).
export function orderBoard(doc, {working, show, result}) {
  const W = 2000, H = Math.round(W * 3.1 / 8.6);
  const [, g] = canvas(doc, W, H);
  g.fillStyle = "#14181d"; g.fillRect(0, 0, W, H);
  const src = L.ORDER.src, toks = L.lex(src), tree = L.parse(toks), code = L.codegen(tree), opt = L.optimiseAll(code);
  label(g, "TONIGHT'S ORDER", 50, 62, 28, AMBER);
  g.fillStyle = "#f1ece2"; g.font = `700 72px ${MONO}`; g.fillText(src, 360, 76);
  g.font = `600 34px ${MONO}`; g.fillStyle = "#9fb0c2"; g.fillText(`with x = ${L.ORDER.x}`, 1080, 72);
  const cols = [["sort", "1 · SORT", "The Sorting Floor"], ["build", "2 · BUILD", "The Rigging Loft"], ["cast", "3 · CAST", "The Casting Bay"], ["trim", "4 · TRIM", "The Trimming Shop"]];
  const cw = (W - 100) / 4, top = 120, bottom = H - 120;
  cols.forEach(([id, name, room], i) => {
    const x = 50 + i * cw, on = working[id], active = show === i;
    g.fillStyle = active ? "#2a2416" : "#1b2026"; g.fillRect(x + 8, top, cw - 16, bottom - top);
    g.strokeStyle = active ? AMBER : on ? "#3e6b4c" : "#4a2e2a"; g.lineWidth = active ? 6 : 3; g.strokeRect(x + 8, top, cw - 16, bottom - top);
    label(g, name, x + 30, top + 46, 30, on ? "#f1ece2" : "#8a96a3");
    g.font = `600 22px ${MONO}`; g.fillStyle = on ? GREEN : RED; g.fillText(on ? "WORKING" : `BROKEN · ${room.toUpperCase()}`, x + 30, top + 80);
    const ix = x + 30, iy = top + 110, iw = cw - 60, ih = bottom - iy - 20;
    if (!on) { g.fillStyle = "#59636d"; g.font = `italic 30px ${SERIF}`; for (const [k, l] of wrap(g, "Fix this room and its work on tonight's order shows up here.", iw).entries()) g.fillText(l, ix, iy + 40 + k * 40); return; }
    if (id === "sort") chips(g, toks.map((t) => ({text: t.v, kind: t.t})), ix, iy, ix + iw, 36);
    if (id === "build") drawForest(g, toks, [{k: "val", tree}], treeLayout(toks.length, L.height(tree) + 1, ix, ix + iw, iy + 30, iy + ih - 30), {r: 20, values: false});
    if (id === "cast" || id === "trim") {
      const list = id === "cast" ? code : opt, lh = Math.min(44, ih / list.length);
      list.forEach((s, k) => { g.fillStyle = KIND_CSS[insKind(s)]; g.font = `700 ${Math.round(lh * 0.72)}px ${MONO}`; g.fillText(s, ix, iy + (k + 0.8) * lh); });
      if (id === "trim") { g.fillStyle = "#9fb0c2"; g.font = `600 22px ${MONO}`; g.fillText(`${code.length} LINES → ${opt.length}`, ix, iy + ih); }
    }
  });
  const all = cols.every(([id]) => working[id]);
  g.font = `700 46px ${SERIF}`;
  if (show === 5 && result != null) { g.fillStyle = GREEN; g.fillText(`The Engine ran ${opt.length} lines of tape and lit ${result}.`, 60, H - 44); }
  else if (show >= 0) { g.fillStyle = AMBER; g.fillText("Running tonight's order…", 60, H - 44); }
  else if (all) { g.fillStyle = GREEN; g.fillText("Every room works. Pull the Engine's lever to run the order.", 60, H - 44); }
  else { const n = cols.filter(([id]) => working[id]).length; g.fillStyle = "#c9c1b3"; g.fillText(`${n} of 4 rooms working. The Engine can't run until all four are.`, 60, H - 44); }
  return done(g, W, H);
}
// The lamp on the Engine's front: its answer, or dashes.
export function lamp(doc, {value, lit}) {
  const W = 760, H = Math.round(W * 0.78 / 1.9);
  const [, g] = canvas(doc, W, H);
  g.fillStyle = "#0d0f11"; g.fillRect(0, 0, W, H);
  g.strokeStyle = "#5d4a2a"; g.lineWidth = 10; g.strokeRect(5, 5, W - 10, H - 10);
  g.fillStyle = "#8a7a5c"; g.font = `600 26px ${MONO}`; g.fillText("RESULT", 30, 48);
  g.fillStyle = lit ? "#ffcf6e" : "#3a3125"; g.font = `700 170px ${MONO}`; g.textAlign = "center";
  g.fillText(lit ? String(value) : "--", W / 2 + 40, H - 50); g.textAlign = "left";
  return done(g, W, H);
}

export const PLAQUES = {
  start: {kicker: "Start here", title: "What a compiler does", w: 2.0, h: 2.3, bodySize: 0.046,
    body: "A compiler is a translator. It turns a program people can read into steps a machine can follow.\nThe Engine below can only do tiny steps, like PUSH 3 and ADD. Orders arrive written for people. Four rooms turn one into the other, in stages, like an assembly line.\nTonight all four are broken. Fix them one at a time, starting at door 1 on your left."},
  log: {kicker: "Repair log", title: "Tonight's jobs", w: 2.0, h: 2.3, bodySize: 0.05},
  next: {kicker: "Coming in a later build", title: "More rooms", w: 3.0, h: 1.5, bodySize: 0.042,
    body: "The Inspector: catching an order that adds a word to a number before it reaches the Engine (type checking).  The Register Room: four hands and too many crates (register allocation)."},
  door: (r) => ({kicker: `Room ${r.n} · ${r.stage}`, title: r.name, w: 1.4, h: 1.05, bodySize: 0.05, body: {
    sort: "Letters → tokens.", build: "Tokens → a tree.", cast: "A tree → tape for the Engine.", trim: "Tape → shorter tape.",
  }[r.id]}),
  sort: {kicker: "Room 1 · The Sorting Floor", title: "Letters into words", w: 2.4, h: 1.8, bodySize: 0.041,
    body: "The Engine can't read letters. First an order is cut into tokens: names, numbers and signs.\nAim at the gap between two letters on the bench and press Use to drop a cutter there; press again to lift it. Each piece turns a colour once it's a real token. Cut the line into exactly the right pieces."},
  build: {kicker: "Room 2 · The Rigging Loft", title: "Tokens into a tree", w: 2.4, h: 1.8, bodySize: 0.041,
    body: "A row of tokens doesn't say which sum comes first. The loft hangs them as a tree: each sign holds up the two things it combines.\nAim at a sign on the board and press Use to hoist it. Hoist them in the order the maths really works. Wrong tree? The left lever lowers everything."},
  cast: {kicker: "Room 3 · The Casting Bay", title: "A tree into tape", w: 2.4, h: 1.8, bodySize: 0.041,
    body: "This desk punches four of the Engine's words. PUSH puts a number on its stack. ADD, SUB and MUL take the top two off, combine them, and put the answer back.\nPress keys on the desk to punch a tape, then RUN it. The Engine must end with one number on its stack: the tree's value."},
  trim: {kicker: "Room 4 · The Trimming Shop", title: "Tape into less tape", w: 2.4, h: 1.8, bodySize: 0.041,
    body: "This tape was punched straight from a tree. LOAD x puts x on the stack. Nobody knows x until the tape runs, but some of its work could be done now, once.\nAim at a card and press Use to trim around it: fold two fixed numbers and a sign into one number, or remove a step that changes nothing. Reach the target. The test bench checks every answer stays the same."},
};

export function logPlaque(solved) {
  const mark = (b) => (b ? "✓" : "○");
  const all = solved.sort && solved.build && solved.cast && solved.trim;
  return {...PLAQUES.log, body: `${mark(solved.sort)}  1: sort letters into tokens\n${mark(solved.build)}  2: build tokens into a tree\n${mark(solved.cast)}  3: cast the tree into tape\n${mark(solved.trim)}  4: trim the tape\n${all ? "✓  Pull the Engine's lever" : "○  Run tonight's order"}`};
}
