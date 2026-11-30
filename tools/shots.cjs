// Screenshots of fixed poses, driving the game frame by frame (?drive=1), and a scripted play of
// all four rooms and the finale. node tools/shots.cjs [url] [outdir] [--phone]
// (needs playwright + chromium; exits 1 on any page error or a room that doesn't solve)
const { chromium, devices } = require("playwright");
const path = require("path");
const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const phone = process.argv.includes("--phone");
const url = args[0] || "http://127.0.0.1:8798/";
const out = args[1] || path.join(__dirname, "..", "shots");
require("fs").mkdirSync(out, { recursive: true });
const P = Math.PI;

// name, [x, z, yaw, pitch], setup
const SHOTS = [
  ["01-hall", [0, 4.2, P / 2, -0.06]],
  ["02-hall-start-plaque", [-3.6, -1.6, P / 2 + 0.5, -0.1]],
  ["03-hall-doors", [2.5, 0, 0, -0.02]],
  ["04-sort-room", [-10.2, -2.0, -0.08, 0.1]],
  ["05-sort-bench", [-17.0, -3.5, 0, 0.62]],
  ["06-sort-aim", [-17.0, -3.2, 0.06, 0.38], "sortAim"],
  ["07-sort-cuts", [-17.0, -3.5, 0, 0.62], "sortWrong"],
  ["08-sort-board", [-14.6, -3.5, 0, -0.05]],
  ["09-sort-solved", [-15.6, -3.5, 0, 0.18], "sortSolve"],
  ["10-rig-room", [-10.5, 3.5, 0, -0.05]],
  ["11-rig-aim", [-14.8, 3.5, -0.27, -0.02], "rigAim"],
  ["12-rig-wrong", [-14.8, 3.5, 0, -0.05], "rigWrong"],
  ["13-rig-solved", [-14.8, 3.5, 0, -0.05], "rigSolve"],
  ["14-cast-room", [10.5, -3.5, P, -0.02]],
  ["15-cast-desk", [15.2, -3.5, P, 0.42], "castPunch"],
  ["16-cast-board", [13.8, -3.5, P, -0.08]],
  ["17-cast-running", [14.6, -3.0, P - 0.2, 0.08], "castRunHalf"],
  ["18-cast-solved", [13.8, -3.5, P, -0.08], "castSolve"],
  ["19-trim-room", [10.5, 3.5, P, 0.05]],
  ["20-trim-bench", [16.8, 3.5, P, 0.62]],
  ["21-trim-aim", [16.8, 3.0, P, 0.35], "trimAim"],
  ["22-trim-board", [15.0, 3.5, P, -0.05], "trimOne"],
  ["23-trim-solved", [15.0, 3.5, P, -0.05], "trimSolve"],
  ["24-hall-working", [0, 2.6, P / 2, -0.1]],
  ["25-hall-running", [0, 1.2, P / 2, 0.02], "lever"],
  ["26-hall-result", [0, 1.2, P / 2, 0.06], "result"],
  ["27-end-card", [0, 1.2, P / 2, 0.06], "endCard"],
];

(async () => {
  const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const page = await browser.newPage(phone ? { ...devices["iPhone 13"] } : { viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto(url + "?drive=1&new=1", { waitUntil: "commit" });
  await page.waitForFunction(() => window.__tapeworks && window.__strataKit, null, { timeout: 120000 });
  let t = 1;
  const drive = async (n = 3, step = 1 / 30) => { for (let i = 0; i < n; i++) { t += step; await page.evaluate((tt) => window.__strataKit.drive(tt), t); } };
  for (const [name, pose, setup] of SHOTS) {
    const extra = await page.evaluate(({ pose, setup }) => {
      const g = window.__tapeworks, s = g.state, L = g.L;
      if (s.card && setup !== "endCard") g.card(null);
      g.pose(...pose);
      const clearCard = () => { while (s.card) g.play(); };
      // Sort: the right cuts for the current order
      const sortCuts = () => L.lex(L.SORT[s.lv.sort].src).map((t) => t.s).filter((x) => x > 0);
      const solveSortLevel = () => { for (const k of sortCuts()) if (!s.w.sort.cuts.includes(k)) g.press(`cut:${k}`); };
      if (setup === "sortWrong") { g.press("cut:2"); g.press("cut:5"); g.press("cut:6"); }
      if (setup === "sortSolve") {
        for (const k of [...s.w.sort.cuts]) g.press(`cut:${k}`);
        for (let lv = 0; lv < L.SORT.length; lv++) { solveSortLevel(); if (lv < L.SORT.length - 1) g.press("sortNext"); }
        clearCard();
      }
      // Build: post-order of the parser's tree
      const post = (src) => { const o = []; (function p(t) { if (L.isLeaf(t)) return; p(t.l); p(t.r); o.push(t.col); })(L.parse(L.lex(src))); return o; };
      if (setup === "rigWrong") { g.press("hoist:1"); g.press("hoist:3"); }
      if (setup === "rigSolve") {
        g.press("rigReset");
        for (let lv = 0; lv < L.BUILD.length; lv++) { for (const c of post(L.BUILD[s.lv.build].src)) g.press(`hoist:${c}`); if (lv < L.BUILD.length - 1) g.press("rigNext"); }
        clearCard();
      }
      // Cast: punch the code generator's tape
      const punch = () => { for (const ins of L.codegen(L.parse(L.lex(L.CAST[s.lv.cast].src)))) g.press(`key:${ins}`); };
      if (setup === "castPunch") punch();
      if (setup === "castRunHalf") g.press("key:RUN");
      // Trim
      if (setup === "trimOne") { const p = s.w.trim.prog; g.press(`card:${p.indexOf("MUL")}`); }
      if (setup === "trimSolve") {
        for (let lv = 0; lv < L.TRIM.length; lv++) {
          let guard = 0;
          while (s.w.trim.prog.length > L.TRIM[s.lv.trim].par && guard++ < 20) { const i = s.w.trim.prog.findIndex((_, k) => L.trimAt(s.w.trim.prog, k)); g.press(`card:${i}`); }
          if (lv < L.TRIM.length - 1) g.press("trimNext");
        }
        clearCard();
      }
      if (setup === "lever") g.press("lever");
      return { room: s.room, lv: s.lv, solved: s.solved, card: s.card, sortCuts: s.w.sort.cuts, build: s.w.build.order, tape: s.w.cast.prog.length, trim: s.w.trim.prog.length, order: s.order.show };
    }, { pose, setup });
    if (setup === "sortAim" || setup === "rigAim" || setup === "trimAim") await drive(4);
    if (setup === "castRunHalf") await drive(3, 0.02);
    if (setup === "castSolve") {
      // finish the running tape, then the remaining orders
      for (let lv = 0; lv < 4; lv++) {
        await drive(30, 0.02);
        const more = await page.evaluate(() => {
          const g = window.__tapeworks, s = g.state, L = g.L;
          while (s.card) g.play();
          if (s.solved.cast) return false;
          if (s.levelDone.cast) g.press("castNext");
          if (!s.w.cast.prog.length) for (const ins of L.codegen(L.parse(L.lex(L.CAST[s.lv.cast].src)))) g.press(`key:${ins}`);
          if (!s.run || !s.run.busy) g.press("key:RUN");
          return true;
        });
        if (!more) break;
      }
      await page.evaluate(() => { const g = window.__tapeworks; while (g.state.card) g.play(); g.pose(13.8, -3.5, Math.PI, -0.08); });
    }
    if (setup === "lever") await drive(50, 0.05);
    if (setup === "result") await drive(220, 0.05);
    if (setup === "endCard") { await drive(30, 0.1); await page.waitForTimeout(2200); await drive(2); }
    await drive(3);
    await page.screenshot({ path: path.join(out, name + ".png") });
    const prompt = await page.evaluate(() => (document.getElementById("prompt").hidden ? "" : document.getElementById("prompt").textContent));
    console.log(name, JSON.stringify(extra), prompt ? "prompt: " + prompt : "");
  }
  const final = await page.evaluate(() => ({ solved: window.__tapeworks.state.solved, ended: window.__tapeworks.state.ended, result: window.__tapeworks.state.order.result }));
  console.log("final:", JSON.stringify(final));
  console.log("errors:", errors.length ? errors : "none");
  await browser.close();
  const ok = !errors.length && final.ended && final.result === 40 && Object.values(final.solved).every(Boolean);
  process.exit(ok ? 0 : 1);
})();
