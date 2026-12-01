// Codex and Antigravity: arguments, config files and reading their output.
import { test } from "node:test";
import assert from "node:assert/strict";
import { agyArgs, agyMcpConfig, codexArgs, codexConfig, parseAgyLoginUrl, parseAgyModels, parseCodexDeviceLogin, parseCodexModels, readAgyEvent, readCodexEvent } from "../cli-engines.js";
import { ENGINES, effortsFor, engineEntries } from "../engines.js";

test("codex: config pre-approves only the Hourglass MCP tools; exec reads the prompt from stdin", () => {
  const cfg = codexConfig("https://x.dev/hourglass/mcp/k");
  assert.match(cfg, /\[mcp_servers\.hourglass\]\nurl = "https:\/\/x\.dev\/hourglass\/mcp\/k"/);
  assert.match(cfg, /default_tools_approval_mode = "approve"/);
  assert.deepEqual(codexArgs({ model: "gpt-6.2-sol", effort: "high" }).slice(-5), ["-m", "gpt-6.2-sol", "-c", 'model_reasoning_effort="high"', "-"]);
  assert.equal(codexArgs({}).includes("-m"), false);
});

test("codex: device sign-in, models and JSON events", () => {
  const out = "Follow these steps\n1. Open this link\n   \x1b[94mhttps://auth.openai.com/codex/device\x1b[0m\n2. Enter this one-time code\n   ABCD-12345\n";
  assert.deepEqual(parseCodexDeviceLogin(out), { url: "https://auth.openai.com/codex/device", code: "ABCD-12345" });
  assert.equal(parseCodexDeviceLogin("starting…"), null);
  const models = parseCodexModels(JSON.stringify({ models: [
    { slug: "gpt-6.2-sol", display_name: "GPT-6.2-Sol", supported_reasoning_levels: [{ effort: "low" }, { effort: "high" }, { effort: "ultra" }], visibility: "list" },
    { slug: "hidden", visibility: "hide" },
  ] }));
  assert.deepEqual(models, [{ id: "gpt-6.2-sol", name: "GPT-6.2-Sol", note: "", efforts: ["low", "high"] }]);
  assert.deepEqual(readCodexEvent({ type: "item.completed", item: { type: "agent_message", text: "Skipped today's alarms." } }), { text: "Skipped today's alarms." });
  assert.deepEqual(readCodexEvent({ type: "turn.completed", usage: { input_tokens: 10, cached_input_tokens: 4, output_tokens: 3 } }).usage, { input_tokens: 10, output_tokens: 3, cache_read_input_tokens: 4 });
  assert.equal(readCodexEvent({ type: "turn.failed", error: { message: "usage limit" } }).error, "usage limit");
  assert.equal(readCodexEvent({ type: "item.started", item: { type: "mcp_tool_call" } }), null);
});

test("antigravity: MCP config, args, sign-in link, models and events", () => {
  assert.deepEqual(JSON.parse(agyMcpConfig("https://x/mcp/k")), { mcpServers: { hourglass: { disabled: false, serverUrl: "https://x/mcp/k" } } });
  const args = agyArgs({ model: "gemini-4-pro", effort: "low" });
  assert.ok(args.includes("--dangerously-skip-permissions"));
  assert.deepEqual(args.slice(-4), ["--model", "gemini-4-pro", "--effort", "low"]);
  assert.equal(parseAgyLoginUrl("go to \x1b]8;;https://accounts.google.com/o/oauth2/auth?client_id=1&state=2\x07 now"), "https://accounts.google.com/o/oauth2/auth?client_id=1&state=2");
  assert.deepEqual(parseAgyModels("Available models:\n  gemini-4-pro    Gemini 4 Pro\n  * gemini-4-flash (default)\n\n").map((m) => m.id), ["gemini-4-pro", "gemini-4-flash"]);
  assert.deepEqual(readAgyEvent({ conversation_id: "c", status: "ok", response: "Done.", usage: { input_tokens: 5, output_tokens: 2 } }), { final: "Done.", usage: { input_tokens: 5, output_tokens: 2 } });
  assert.deepEqual(readAgyEvent({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text: "Hi" }] } }), { text: "Hi" });
  assert.deepEqual(readAgyEvent({ type: "text", text: "Hel" }), { delta: "Hel" });
  assert.equal(readAgyEvent({ type: "error", message: "quota" }).error, "quota");
});

test("engines tell the apps how each one connects", () => {
  const entries = engineEntries({ has_key: { opencode_go: true } });
  const by = (id) => entries.find((e) => e.id === id);
  assert.equal(by("codex").auth, "signin");
  assert.equal(by("agy").auth, "signin");
  assert.equal(by("claude").auth, "signin");
  assert.equal(by("opencode_go").auth, "key");
  assert.equal(by("opencode_go").has_key, true);
  assert.equal(by("free").auth, "none");
  const deepseek = entries.find((e) => e.name === "DeepSeek");
  assert.equal(deepseek.auth, "key");
  assert.equal(deepseek.key_url, "https://platform.deepseek.com/api_keys");
  assert.ok(ENGINES.every((e) => ["none", "key", "signin"].includes(e.auth)));
  assert.deepEqual(effortsFor("codex"), ["low", "medium", "high"]);
  assert.deepEqual(effortsFor("opencode_go"), []);
});
