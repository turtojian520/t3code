// @ts-nocheck -- throwaway e2e proof, #64470
import * as CP from "node:child_process"; import * as FS from "node:fs"; import * as P from "node:path"; import { it } from "vite-plus/test";
import { out, sleep } from "./e2eSrv.ts"; import * as D from "./e2eDesk.ts"; import * as K from "./e2eKit.ts"; import * as W from "./e2eWs.ts"; import * as O from "./e2eOc.ts";
const L = K.LABEL, T0 = Date.now(), log = (s) => out(`${L} ${((Date.now() - T0) / 1000).toFixed(1)}s ${s}`);
it("Stop, then more work for the same subagent, macOS desktop app", async () => {
  D.os(); W.dropGitEnv(); log(`fix present ${FS.readFileSync(P.join(D.repo, "packages/provider-opencode/src/server/v2/adapter.ts"), "utf8").includes("subagent?.call.stopped === false")}`);
  const [exe] = await Promise.all([O.ocExe(), Promise.resolve().then(() => D.build(L))]); const root = K.tmp("stop"); let a; const seen = [];
  // pauses T3's own server for 0.5 s, the same stand-in for a busy machine as in the pull request
  let paused = 0; const pause = () => { const p = a.state().pid; process.kill(p, "SIGSTOP"); setTimeout(() => { process.kill(p, "SIGCONT"); paused++; }, 500); };
  const api = await O.chat(async (m, { r }) => {
    const tx = (x) => O.txt(x.content), TAG = /\b(PARENT|AGAIN|CHILD|SECOND):(\w+)/g, la = m.findLastIndex((x) => x.role === "assistant");
    const tags = [...m.filter((x) => x.role === "user").map(tx).join("\n").matchAll(TAG)], root = tags.some((t) => t[1] === "PARENT"), who = tags.at(-1)?.[1] ?? "none", key = tags.at(-1)?.[2] ?? "", note = (ev, x = {}) => seen.push({ at: Date.now(), who, key, ev, ...x });
    const fresh = m.slice(la + 1).filter((x) => x.role === "user").map(tx).join("\n"), tools = m.slice(m.findLastIndex((x) => x.role === "user" && /\b(PARENT|AGAIN|CHILD|SECOND):/.test(tx(x)))).filter((x) => x.role === "tool").length;
    if (root) {
      if (who === "AGAIN" && /AGAIN:/.test(fresh)) note("asked", { oldReport: /state="cancelled"/.test(fresh) });
      if (who === "PARENT" && /PARENT:/.test(fresh)) return { call: ["subagent", { agent: "general", description: "Look around", prompt: `CHILD:${key}`, background: true }] };
      if (who === "AGAIN" && /AGAIN:/.test(fresh)) { const id = JSON.stringify(m.filter((x) => x.role === "tool")).match(/ses_\w+/)?.[0]; return id ? { call: ["subagent", { agent: "general", description: "Look again", prompt: `SECOND:${key}`, sessionID: id, background: true }] } : { say: "no id" }; }
      if (/AGAIN_OK/.test(fresh)) { note("answered"); return { say: "THE ANSWER: the subagent is done." }; }
      if (/<(subagent|background-result)/.test(fresh)) { note("oldreport"); return { say: "The subagent was cancelled." }; }
      if (who === "PARENT" && tools === 1) { note("shell"); return { call: ["shell", { command: key.startsWith("calm") ? "sleep 2" : "sleep 24", description: "Wait a little" }] }; }
      return { say: "Waiting for it." };
    }
    if (who === "CHILD" && !key.startsWith("calm")) { note("open"); await new Promise((d) => (r.destroyed ? d() : r.on("close", d))); if (/^busy|^ui/.test(key)) pause(); note("closed"); return null; }
    if (who === "CHILD" || who === "SECOND") { note("work"); await sleep(who === "SECOND" ? 900 : 4000); note("done"); return { say: "AGAIN_OK" }; }
    return { say: "Ok." };
  });
  const env = O.home(root, api.config), shop = K.repo(P.join(root, "shop"), { "opencode.json": api.config }); a = await D.launch(root, O.settings(exe, env)); const { page } = a; page.setDefaultTimeout(12_000);
  const has = (who, key, ev) => seen.some((x) => x.who === who && x.key === key && (!ev || x.ev === ev)), live = /running|starting|queued|preparing|waiting/;
  try {
    K.must(a.home, ["project", "add", shop]); await a.onboarded(); await K.size(a, 1200, 820); await O.past(page); const ws = await W.connect(a.home, a.state().origin), pid = W.projectId(a.home, shop);
    const runs = (t) => W.recs(a.home, "runs", t).sort((x, y) => x.ordinal - y.ordinal).map((r) => r.status), subs = (t) => W.recs(a.home, "subagents", t).sort((x, y) => String(x.startedAt).localeCompare(String(y.startedAt))).map((s) => `${s.title}: ${s.status}${s.result ? ` (${s.result.slice(0, 30)})` : ""}`), idle = (t) => runs(t).every((r) => !live.test(r));
    const cmd = (p) => ws.call("orchestration.dispatchCommand", { createdBy: "user", creationSource: "web", commandId: W.uid(), ...p }, undefined, 20_000);
    const one = async (key) => {
      const ui = key.startsWith("ui"), t = await W.launch(ws, pid, { title: `Subagent ${key}`, provider: "oc1", model: "loop/a", root: true, text: `PARENT:${key}` });
      const say = (text) => (ui ? K.say(page, text) : cmd({ type: "message.dispatch", threadId: t, messageId: W.uid(), text, attachments: [], dispatchMode: { type: "start_immediately" }, modelSelection: { instanceId: "oc1", model: "loop/a" } }));
      if (ui) await a.go(`#/${a.environmentId}/${t}`); await K.until(() => has("PARENT", key, "shell") && has("CHILD", key), 60_000, `${key} both work`); await sleep(1200); const atStop = subs(t); let after = "";
      if (key.startsWith("calm")) { await K.until(() => has("PARENT", key, "answered"), 25_000); await K.until(() => idle(t), 10_000); }
      else { if (ui) { await page.getByRole("button", { name: "Stop generation" }).first().click(); await sleep(400); const c = page.getByRole("alertdialog").or(page.getByRole("dialog")).getByRole("button", { name: /stop/i }).first(); if (await c.isVisible().catch(() => false)) await c.click(); } else await ws.call("orchestration.dispatchCommand", { type: "thread.stop", commandId: W.uid(), threadId: t }, undefined, 20_000);
        await K.until(() => has("CHILD", key, "closed") && idle(t), 12_000); await sleep(key.startsWith("quiet") ? 9000 : ui ? 0 : 1500); }
      after = runs(t).join(); if (key.startsWith("quiet")) { log(`RESULT ${key}: at stop ${atStop} | 9 s after Stop runs ${after}, ${subs(t)} | turns started by the old report ${seen.filter((x) => x.key === key && x.ev === "oldreport").length}`); return; }
      await say(`AGAIN:${key}`); await K.until(() => has("SECOND", key, "done"), 25_000); await K.until(() => seen.filter((x) => x.key === key && x.ev === "answered").length >= (key.startsWith("calm") ? 2 : 1), 9000); await sleep(1000); await K.until(() => idle(t), 6000); await sleep(1200);
      const texts = W.recs(a.home, "turn_items", t).filter((x) => x.type === "assistant_message").map((x) => x.text.trim());
      log(`RESULT ${key}: at stop ${atStop} | then runs ${after} | old report came with the message ${seen.find((x) => x.who === "AGAIN" && x.key === key && x.ev === "asked")?.oldReport} | ${subs(t).join(", ")} | runs ${runs(t)} | turns for the old report ${seen.filter((x) => x.key === key && x.ev === "oldreport").length} | ANSWERED ${texts.filter((x) => x.includes("THE ANSWER")).length} | last text "${texts.at(-1)}"`);
      if (ui) { await sleep(800); await K.shot(page, `end-${key}`); log(`screen ${await K.tail(page, 500)}`); }
    };
    for (const k of ["ui1", "ui2", "ui3", "ui4", "busy1", "busy2", "busy3", "quiet1", "calm1"]) await K.part(page, k, () => one(k)); log(`pauses ${paused}`); ws.close();
  } catch (e) { log(`STOPPED ${String(e.stack ?? e).slice(0, 900)}`); } finally { await a.close(); O.kill(); api.close(); log("done"); }
}, 900_000);
