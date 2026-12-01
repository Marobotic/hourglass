// Codex (ChatGPT plan) and Antigravity (Google AI plan): their CLIs, run on the
// user's own sign-in in the assistant's sandbox, reach Hourglass through its
// MCP link. This file holds what can be tested without the CLIs: the
// arguments, the config files, and reading their output.
import { stripVTControlCharacters } from "node:util";
import { EFFORTS } from "./engines.js";

// --- Codex ------------------------------------------------------------------------

/** config.toml in the account's CODEX_HOME: only the Hourglass MCP server, its tools pre-approved. */
export function codexConfig(mcpUrl) {
  return [
    `approval_policy = "never"`,
    `sandbox_mode = "read-only"`,
    `[mcp_servers.hourglass]`,
    `url = ${JSON.stringify(mcpUrl)}`,
    `startup_timeout_sec = 30`,
    `tool_timeout_sec = 120`,
    `default_tools_approval_mode = "approve"`,
    "",
  ].join("\n");
}

export function codexArgs({ model, effort }) {
  return ["exec", "--json", "--skip-git-repo-check", "--ephemeral", "--sandbox", "read-only",
    ...(model ? ["-m", model] : []),
    ...(effort ? ["-c", `model_reasoning_effort="${effort}"`] : []),
    "-"];
}

/** `codex debug models`: the models a ChatGPT plan offers, as the app lists them. */
export function parseCodexModels(json) {
  let list;
  try { list = JSON.parse(json).models || []; } catch { return []; }
  return list.filter((m) => m?.slug && (m.visibility ?? "list") === "list").map((m) => ({
    id: String(m.slug),
    name: String(m.display_name || m.slug),
    note: "",
    efforts: (m.supported_reasoning_levels || []).map((x) => x?.effort || x).filter((e) => EFFORTS.includes(e)),
  }));
}

/**
 * One line of `codex exec --json`, as what it means for the reply:
 * { text } the answer so far, { thinking }, { usage }, { error }, { session }.
 */
export function readCodexEvent(ev) {
  const item = ev?.item;
  if (ev?.type === "thread.started") return { session: ev.thread_id || null };
  if (ev?.type === "item.completed" && item?.type === "agent_message" && item.text) return { text: String(item.text) };
  if (ev?.type === "item.completed" && item?.type === "reasoning" && item.text) return { thinking: String(item.text) };
  if (ev?.type === "turn.completed" && ev.usage) {
    return { usage: { input_tokens: ev.usage.input_tokens ?? null, output_tokens: ev.usage.output_tokens ?? null, cache_read_input_tokens: ev.usage.cached_input_tokens ?? null } };
  }
  if (ev?.type === "turn.failed") return { error: String(ev.error?.message || "Codex could not answer") };
  if (ev?.type === "error") return { error: String(ev.message || "Codex error") };
  return null;
}

/** The device sign-in: `codex login --device-auth` prints a link and a one-time code. */
export function parseCodexDeviceLogin(output) {
  const text = stripVTControlCharacters(String(output || ""));
  const url = text.match(/https:\/\/auth\.openai\.com\/\S*device\S*/)?.[0] || null;
  const code = text.match(/\b[A-Z0-9]{4}-[A-Z0-9]{4,6}\b/)?.[0] || null;
  return url && code ? { url, code } : null;
}

// --- Antigravity ------------------------------------------------------------------

/** ~/.gemini/config/mcp_config.json in the account's home: the Hourglass MCP server. */
export function agyMcpConfig(mcpUrl) {
  return JSON.stringify({ mcpServers: { hourglass: { disabled: false, serverUrl: mcpUrl } } }, null, 2);
}

export function agyArgs({ model, effort }) {
  return ["-p", "--output-format", "stream-json", "--dangerously-skip-permissions", "--disable-slash-commands",
    ...(model ? ["--model", model] : []),
    ...(effort ? ["--effort", effort] : [])];
}

/** The Google sign-in link the first `agy` run prints after "Google OAuth" is chosen. */
export function parseAgyLoginUrl(output) {
  const m = String(output || "").match(/https:\/\/accounts\.google\.com\/o\/oauth2\/[^\s\x07\x1b"']+/);
  return m ? m[0] : null;
}

/** `agy models`: one model per line (a table or a list); headers and blanks dropped. */
export function parseAgyModels(output) {
  const out = [];
  for (const raw of stripVTControlCharacters(String(output || "")).split(/\r?\n/)) {
    const line = raw.replace(/^[\s*•>-]+/, "").trim();
    if (!line || /^(models?|available|name|id)\b/i.test(line) || /not signed in|sign in|error/i.test(line)) continue;
    const id = line.split(/\s{2,}|\t|\s+[|(]/)[0].trim();
    if (!/^[\w.\-/:]+$/.test(id)) continue;
    const name = line.slice(id.length).replace(/^[\s|(-]+|[)\s]+$/g, "").trim();
    if (!out.some((m) => m.id === id)) out.push({ id, name: name || id, note: "", efforts: EFFORTS });
  }
  return out;
}

/**
 * One line of `agy -p --output-format stream-json`. Its event shapes are not
 * documented, so this reads the common ones (Claude Code-like, and plain
 * text/message/result events); the final `response` wins.
 */
export function readAgyEvent(ev) {
  if (!ev || typeof ev !== "object") return null;
  if (ev.type === "error" || ev.status === "error" || ev.is_error) return { error: String(ev.error?.message || ev.error || ev.message || ev.result || "Antigravity could not answer") };
  const usage = ev.usage ? { usage: { input_tokens: ev.usage.input_tokens ?? ev.usage.inputTokens ?? ev.usage.prompt_tokens ?? null, output_tokens: ev.usage.output_tokens ?? ev.usage.outputTokens ?? ev.usage.completion_tokens ?? null } } : {};
  if (typeof ev.response === "string" && ev.response.trim()) return { final: ev.response.trim(), ...usage };
  if (ev.type === "result" && typeof ev.result === "string") return { final: ev.result.trim(), ...usage };
  const blocks = Array.isArray(ev.message?.content) ? ev.message.content : Array.isArray(ev.content) ? ev.content : null;
  if (blocks && (ev.type === "assistant" || ev.role === "assistant" || ev.message?.role === "assistant")) {
    const text = blocks.filter((b) => b?.type === "text" && b.text).map((b) => b.text).join("");
    if (text.trim()) return { text: text.trim(), ...usage };
  }
  const delta = ev.delta?.text ?? (ev.type === "text" || ev.type === "message" || ev.type === "content" ? ev.text ?? (typeof ev.content === "string" ? ev.content : null) : null);
  if (typeof delta === "string" && delta) return { delta, ...usage };
  if (ev.type === "thinking" || ev.type === "thought") return { thinking: String(ev.text || ev.content || "") };
  return Object.keys(usage).length ? usage : null;
}
