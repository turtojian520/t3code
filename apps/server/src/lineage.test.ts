// @ts-nocheck -- throwaway e2e proof: a deleted subagent leaves Lineage in the macOS desktop app
import * as CP from "node:child_process"; import * as FS from "node:fs"; import * as P from "node:path"; import { it } from "vite-plus/test";
import { out, sleep, freePort } from "./e2eSrv.ts"; import * as D from "./e2eDesk.ts"; import * as K from "./e2eKit.ts"; import * as M from "./e2eMore.ts"; import * as W from "./e2eWs.ts";
const L = K.LABEL, KEYS = /keys/.test(L), here = (f) => P.join(import.meta.dirname, f);
const osa = (s) => { const r = CP.spawnSync("osascript", ["-e", s], { encoding: "utf8", timeout: 20_000 }); return `${r.status} ${(r.stdout + r.stderr).trim().slice(0, 200)}`; };
it("deleted subagents and Lineage", async () => {
  D.os(); W.dropGitEnv(); const root = K.tmp("lin"), exe = await K.npmExe("https://registry.npmjs.org/@anthropic-ai/claude-code-darwin-arm64/-/claude-code-darwin-arm64-2.1.358.tgz", "claude"), port = await freePort(), simLog = P.join(root, "sim.log");
  const cfg = P.join(root, "claude"); FS.mkdirSync(cfg, { recursive: true }); FS.writeFileSync(P.join(cfg, ".claude.json"), JSON.stringify({ hasCompletedOnboarding: true }));
  const api = CP.spawn(process.execPath, [here("e2eNativeapi.mjs"), String(port), P.join(root, "api.log")], { stdio: "ignore" });
  const env = { ANTHROPIC_BASE_URL: `http://127.0.0.1:${port}`, ANTHROPIC_API_KEY: "placeholder", CLAUDE_CONFIG_DIR: cfg, DISABLE_AUTOUPDATER: "1", CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1", ENABLE_TOOL_SEARCH: "false" };
  const mk = (name, extra) => ({ driver: "acpRegistry", displayName: name, enabled: true, config: { source: "local", agentId: name.toLowerCase().replace(" ", "-"), commandPath: process.execPath, commandArgs: [here("e2eSim.mjs"), simLog, ...extra] } });
  const settings = { defaultModelSelection: { instanceId: "oksim", model: "default" }, providerInstances: { oksim: mk("Ok sim", []), brokensim: mk("Broken sim", ["broken"]), claudeAgent: { driver: "claudeAgent", enabled: true, environment: Object.entries(env).map(([name, value]) => ({ name, value, sensitive: false })), config: { enabled: true, binaryPath: exe } } } };
  D.build(L); const a = await D.launch(root, settings), { app, page } = a; page.setDefaultTimeout(10_000);
  const all = (t) => M.db(a.home)(`select payload_json p from orchestration_v2_projection_${t}`).map((r) => JSON.parse(r.p));
  const threads = () => all("threads"), kids = (t) => threads().filter((x) => x.lineage?.parentThreadId === t).map((x) => `${x.title}: ${x.deletedAt ? "deleted" : x.archivedAt ? "archived" : "live"}`);
  const quiet = () => all("runs").length && !all("runs").some((r) => ["queued", "preparing", "starting", "running", "waiting"].includes(r.status)) && !all("subagents").some((s) => /pending|running|starting/.test(s.status));
  const panel = page.locator("[data-thread-details-panel]").first();
  try {
    const shop = K.repo(P.join(root, "shop")); D.addProject(a.home, shop); await a.onboarded(); await K.size(a, 1280, 860);
    for (const n of ["Start without an agent", "Start"]) { const b = page.getByRole("button", { name: n, exact: true }).first(); if (await b.isVisible().catch(() => false)) { await b.click(); await sleep(1500); } }
    if (KEYS) { await sleep(4000); out(`${L} network prompt: ${D.declineNetwork()}`); }
    // The app shows real macOS menus. Without an unlocked screen no key reaches them, so the app's own menu item is pressed for it.
    if (!KEYS) await app.evaluate(({ Menu }) => { globalThis.seen = []; const o = Menu.prototype.popup; Menu.prototype.popup = function (opt) { const flat = []; const w = (m) => m.items.forEach((i) => { flat.push(i); i.submenu && w(i.submenu); }); w(this); globalThis.seen.push(flat.map((i) => i.label).filter(Boolean).join("|")); const hit = flat.find((i) => i.label === globalThis.pick); if (hit) { hit.click(); opt?.callback?.(); } else o.call(this, opt); }; });
    const front = async () => { await app.evaluate(({ app, BrowserWindow }) => { app.focus({ steal: true }); BrowserWindow.getAllWindows()[0].focus(); }); osa(`tell application "System Events" to set frontmost of (first process whose unix id is ${app.process().pid}) to true`); await sleep(700); };
    let shots = 0; const pick = async (loc, label) => {
      if (!KEYS) { await app.evaluate((_, l) => { globalThis.pick = l; }, label); await loc.click({ button: "right" }); await sleep(1200); out(`${L} menu offered ${await app.evaluate(() => globalThis.seen.at(-1))}`); return; }
      await front(); const c = loc.click({ button: "right" }).catch((e) => out(`${L} right click ${String(e).slice(0, 200)}`)); await sleep(1800); const typed = osa(`tell application "System Events" to keystroke "${label}"`); await sleep(900); await D.screen(`menu-${++shots}`, 1000); out(`${L} real menu, typed ${label}: ${typed}, return ${osa('tell application "System Events" to key code 36')}`); await c; await sleep(1200); };
    const lineage = async (tag, shot = true) => { const b = page.getByRole("button", { name: /Previous agents/ }).first(); if (await b.isVisible().catch(() => false)) { if (await b.getAttribute("aria-expanded") !== "true") await b.click(); await sleep(1300); } const t = await panel.innerText(); out(`${L} RESULT ${tag} | Lineage ${JSON.stringify(t.includes("Lineage") ? t.split("Lineage")[1].replace(/\n+/g, " / ").slice(0, 300) : "no Lineage heading")}`); if (shot) await K.shot(page, tag.replace(/\W+/g, "-")); return t; };
    const act = async (title, item) => { await pick(panel.getByText(title).first(), "Open in main view"); await pick(page.getByRole("button", { name: new RegExp(title) }).first(), item); const c = page.getByRole("button", { name: "Confirm" }); await c.click({ timeout: 2500 }).then(() => out(`${L} confirmed ${item}`), () => {}); await sleep(2000); };
    const flow = async (name, provider, model, text, broken, sibling) => K.part(page, name, async () => {
      const t = await K.start(a.home, shop, text, provider, model); const want = sibling ? 2 : 1; await K.until(() => kids(t).length >= want && quiet(), 90_000, "agents done"); await sleep(2000);
      out(`${L} ${name} agents ${JSON.stringify(all("subagents").filter((s) => s.threadId === t).map((s) => [s.title, s.status, s.origin]))}`);
      const hash = `#/${a.environmentId}/${encodeURIComponent(t)}`; const open = async () => { await a.go(hash); await panel.waitFor(); await sleep(2200); };
      await open(); await lineage(`${name} 1 before`); await act(broken, "Delete"); out(`${L} RESULT ${name} | database ${JSON.stringify(kids(t))}`);
      await open(); await lineage(`${name} 2 deleted`); await page.reload(); await panel.waitFor({ timeout: 30_000 }); await sleep(3000); const after = await lineage(`${name} 3 reloaded`);
      if (after.includes(broken)) { await pick(panel.getByText(broken).first(), "Open in main view"); await sleep(1500); out(`${L} RESULT ${name} | the leftover row opens ${JSON.stringify((await K.tail(page, 250)))}`); await K.shot(page, `${name}-4-leftover-opened`); await open(); }
      if (sibling) { if (!after.includes(sibling)) throw new Error("sibling missing"); await act(sibling, "Archive"); await open(); await lineage(`${name} 5 sibling archived`); out(`${L} RESULT ${name} | database ${JSON.stringify(kids(t))}`); }
    });
    await flow("delegated", "oksim", "default", "PARENT-RUN start two agents", "Fails on start", "Check the docs");
    await flow("native Claude", "claudeAgent", "claude-haiku-5-5", "NATIVE-RUN start one agent", "Native fails on start");
    out(`${L} sim log tail ${FS.readFileSync(simLog, "utf8").slice(-300).replace(/\n/g, " / ")}`); out(`${L} done`);
  } catch (e) { out(`${L} STOPPED ${String(e.stack ?? e).slice(0, 1200)}`); await K.shot(page, "stopped").catch(() => {}); } finally { await a.close(); api.kill(); }
}, 1_200_000);
