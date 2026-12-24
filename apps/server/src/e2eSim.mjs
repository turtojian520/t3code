// ACP stand-in. "broken" as an argument: every session start fails.
import readline from "node:readline";
import fs from "node:fs";
import { execFile } from "node:child_process";
const broken = process.argv.includes("broken");
const log = (l) => fs.appendFileSync(process.argv[2], `${new Date().toISOString()} ${broken ? "broken" : "ok"} ${l}\n`);
const send = (m) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...m }) + "\n");
const callTool = (tool, args) => new Promise((resolve) => {
  const env = process.env;
  execFile(env.T3_ACP_MCP_NODE ?? process.execPath, [env.T3_ACP_MCP_ENTRYPOINT, "acp-mcp-call", tool, JSON.stringify(args)], { env, timeout: 60_000 }, (e, out, err) => { log(`${tool} ${e?.message ?? ""} ${out.slice(0, 900)} ${err.slice(0, 500)}`); resolve(out); });
});
async function prompt(id, { sessionId, prompt }) {
  const text = (prompt ?? []).map((b) => b.text ?? "").join(" ");
  const say = (t) => send({ method: "session/update", params: { sessionId, update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: t } } } });
  if (text.includes("PARENT-RUN") && !text.includes("CHILD-RUN")) {
    await callTool("delegate_task", { task: "CHILD-RUN check the docs", title: "Check the docs" });
    await callTool("delegate_task", { task: "CHILD-RUN fails on start", title: "Fails on start", target: { providerInstanceId: "brokensim", model: "default" } });
    say("Started two agents.");
  } else say("Finished.");
  send({ id, result: { stopReason: "end_turn" } });
}
readline.createInterface({ input: process.stdin }).on("line", (line) => {
  if (!line.trim()) return;
  const m = JSON.parse(line);
  if (m.method === "initialize") send({ id: m.id, result: { protocolVersion: 1, agentCapabilities: { loadSession: false }, authMethods: [], agentInfo: { name: "sim", version: "0.0.1" } } });
  else if (m.method === "session/new") {
    const child = broken && process.env.T3CODE_THREAD_ID;
    if (child) { log("refusing session"); send({ id: m.id, error: { code: -32000, message: "Agent could not start" } }); }
    else send({ id: m.id, result: { sessionId: `s-${Date.now()}-${process.pid}` } });
  } else if (m.method === "session/prompt") prompt(m.id, m.params);
  else if (m.id !== undefined && m.method !== "session/cancel") send({ id: m.id, error: { code: -32601, message: "Method not found" } });
});
