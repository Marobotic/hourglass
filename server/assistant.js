// The assistant tab. Every message goes to the engine the user picked
// (engines.js): opencode's free models (the default, `opencode run`), OpenCode
// Go (opencode on the user's Go key), Claude or another API with the user's key
// (called directly, tools run in this process), or a provider's CLI on the
// user's own plan: Claude Code (Claude), Codex (ChatGPT), Antigravity (Google).
// Every action comes back as a card (cards.js).
//
// A model run costs 6-10 s before the first word (opencode starting, then the
// free model) plus a few seconds per tool call, so every prompt carries what
// the model would otherwise look up: the app guide (assistant-guide.md), and a
// snapshot of the account (today, courses, alarms, timers, own events, recent
// notes, the Drive's top folders). Most questions then need no tool at all.
//
// Attachments: the apps upload to the Drive's "Assistant" folder and send the
// file ids. Each run copies them into the sandbox (uploads/), and pictures go
// to the model itself with `-f`, on a model that can see them.
//
//   HOURGLASS_ASSISTANT         "on" to offer it (default off)
//   HOURGLASS_ASSISTANT_MODELS  tried in order, default opencode/big-pickle,opencode/space-bunny-free
//   HOURGLASS_ASSISTANT_VISION_MODELS  for messages with pictures, default
//                               opencode/mimo-v2.6-flash-free,opencode/space-bunny-free
//   HOURGLASS_ASSISTANT_DIR     one folder per account (default /var/lib/hourglass-assistant/accounts)
//   HOURGLASS_ASSISTANT_RUNNER  "systemd" (default on Linux): every run in its own sandbox
//                               "direct": run the binary as is (development and tests only)
//   HOURGLASS_ASSISTANT_BIN     opencode (default /usr/local/bin/opencode; a .js/.mjs runs under node)
//   HOURGLASS_ASSISTANT_MCP_URL base the MCP link is built on (default HOURGLASS_URL)
//
// Why the sandbox: opencode's free models only answer a stock, unmodified opencode,
// so its own tools (shell, files, web) stay switched on. Anyone signed in writes
// the prompt, so every run happens in a throwaway systemd sandbox, as the
// unprivileged hourglass-ai user, that:
//   - sees only that account's folder - not other accounts, not Hourglass's data,
//     not /root or /opt;
//   - cannot reach anything on this machine's localhost except DNS (Hourglass is
//     reached through its public URL), so other local services are out of reach;
//   - is capped in memory, CPU, processes and time.
// Its config adds only the Hourglass MCP server, with a key that opens that one
// account. The key is the server's own, separate from the user's AI link.
import { spawn, spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { chownSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { opencodeAccountDirectories, opencodeAccountOwnedPaths, opencodeProfileEnv, opencodeRunArgs, parseOpencodeModels } from "./opencode.js";
import { isSharedFreeQuotaError, normalizeEngineError } from "./engine-errors.js";
import { localParts } from "../core/dates.js";
import { INSTRUCTIONS, TOOLS, needsApproval, planBlocked, runTool, toolPermission } from "./tools.js";
import { cardsFor, trimCards } from "./cards.js";
import { agyArgs, agyMcpConfig, codexArgs, codexConfig, parseAgyLoginUrl, parseAgyModels, parseCodexDeviceLogin, parseCodexModels, readAgyEvent, readCodexEvent } from "./cli-engines.js";
import { CLAUDE_MODELS, CLI_ENGINES, ENGINES, OPENAI_PRESETS, apiUrl, effortsFor, engineEntries, checkKey, createSettings, historyTurns, listAnthropicModels, listOpenAIModels, recordAssistantUsage, runDirect, supportsSteer, systemPrompt } from "./engines.js";
import { deepSeekPriceState, isDeepSeekBaseUrl } from "./deepseek.js";
import { createEventHub, createStreamMirror, trimToolValue } from "./assistant-stream.js";
import { createQuotaState, createUsageLog } from "./assistant-usage.js";
import { claudeCliExcerpt, detectClaudeLoginPaste, mapClaudeLoginError, parseClaudeLoginUrl, parseClaudeSetupToken, redactClaudeSecrets, stripTerminalSequences } from "./claude-login.js";

const sha = (s) => createHash("sha256").update(s).digest("hex");

const MAX_TEXT = 4000;
const PER_HOUR = 60;
const MAX_RUNNING = 3;              // runs at once, across accounts (the droplet has ~2 GB)
const MAX_QUEUED = 10;              // messages waiting behind one run, per account
const RUN_SECONDS = 240;
const MODES = ["ask", "auto", "dangerous", "plan"];
// A free model that has said nothing this long has stalled: the next one is tried.
const FIRST_WORD_SECONDS = Number(process.env.HOURGLASS_ASSISTANT_FIRST_WORD_S || 40); // opencode starting + the first event
const QUIET_SECONDS = Number(process.env.HOURGLASS_ASSISTANT_QUIET_S || 25); // between events after that
const KEEP_MESSAGES = 200;
const SANDBOX_USER = "hourglass-ai";
const MAX_FILES = 6;                // attachments on one message
const ASSISTANT_FOLDER = "Assistant"; // the Drive folder attachments go to
const FALLBACK_KINDS = new Set(["rate_limit", "quota", "overloaded", "network"]);
const hasVisibleOutput = (message) => !!message.text?.trim() || !!message.tools?.length || !!message.cards?.length;
const retryPause = () => new Promise((resolve) => setTimeout(resolve, 350));
const rawErrorText = (value) => typeof value === "string" ? value : (() => { try { return JSON.stringify(value); } catch { return String(value); } })();
const timeZoneOf = (t) => t.service.tz || "UTC";

// What the user sees for a tool call: present tense while it runs, past when done.
const TOOL_LABELS = {
  whats_now: ["Checking what's on", "Checked what's on"],
  search: ["Searching", "Searched"],
  move_folder: ["Moving a folder", "Moved a folder"],
  get_schedule: ["Reading the schedule", "Read the schedule"],
  find_events: ["Looking up events", "Looked up events"],
  list_courses: ["Reading courses", "Read courses"],
  add_course: ["Adding a course", "Added a course"],
  update_course: ["Updating a course", "Updated a course"],
  remove_course: ["Removing a course", "Removed a course"],
  add_event: ["Adding an event", "Added an event"],
  update_event: ["Updating an event", "Updated an event"],
  remove_event: ["Removing an event", "Removed an event"],
  mark_session: ["Marking attendance", "Marked attendance"],
  get_attendance: ["Reading attendance", "Read attendance"],
  get_notes: ["Reading notes", "Read notes"],
  search_notes: ["Searching notes", "Searched notes"],
  add_note: ["Writing a note", "Wrote a note"],
  append_note: ["Adding to a note", "Added to a note"],
  update_note: ["Editing a note", "Edited a note"],
  delete_note: ["Deleting a note", "Deleted a note"],
  note_versions: ["Reading note history", "Read note history"],
  restore_note_version: ["Restoring a note", "Restored a note"],
  list_drive: ["Reading the Drive", "Read the Drive"],
  move_file: ["Moving a file", "Moved a file"],
  add_folder: ["Making a folder", "Made a folder"],
  remove_folder: ["Removing a folder", "Removed a folder"],
  list_alarms: ["Reading alarms", "Read alarms"],
  set_alarm: ["Setting an alarm", "Set an alarm"],
  set_lecture_reminders: ["Setting reminders", "Set reminders"],
  remove_alarm: ["Removing an alarm", "Removed an alarm"],
  list_ringtones: ["Reading ringtones", "Read ringtones"],
  set_ringtone: ["Choosing a ringtone", "Chose a ringtone"],
  remove_ringtone: ["Removing a ringtone", "Removed a ringtone"],
  world_clock: ["Reading the world clock", "Read the world clock"],
  add_clock: ["Adding a clock", "Added a clock"],
  set_home_zone: ["Changing the time zone", "Changed the time zone"],
  remove_clock: ["Removing a clock", "Removed a clock"],
  list_reminders: ["Reading reminders", "Read reminders"],
  add_reminder: ["Adding a reminder", "Added a reminder"],
  update_reminder: ["Changing a reminder", "Changed a reminder"],
  remove_reminder: ["Deleting a reminder", "Deleted a reminder"],
  set_reminder_settings: ["Changing reminder settings", "Changed reminder settings"],
  list_timers: ["Reading timers", "Read timers"],
  start_timer: ["Starting a timer", "Started a timer"],
  save_timer: ["Saving a timer", "Saved a timer"],
  update_timer: ["Updating a timer", "Updated a timer"],
  stop_timer: ["Stopping a timer", "Stopped a timer"],
  stop_timers: ["Stopping timers", "Stopped the timer"],
  set_alarms_enabled: ["Switching alarms", "Switched alarms"],
  skip_alarm: ["Skipping one alarm", "Skipped one alarm"],
  upcoming_events: ["Looking ahead", "Looked up what's coming"],
  add_birthday: ["Adding a birthday", "Added a birthday"],
  get_settings: ["Reading settings", "Read settings"],
  set_settings: ["Changing settings", "Changed settings"],
};

/** One line in the message's "what it's doing" list, shown live under Working. */
export function step(message, text) {
  (message.steps ||= []).push({ at: Date.now(), text: String(text).slice(0, 300) });
  if (message.steps.length > 40) message.steps.splice(0, message.steps.length - 40);
}

function toolLabel(tool, status) {
  const raw = String(tool || "");
  const name = raw.replace(/^hourglass_/, "");
  // opencode's own tools, if the model reaches for one: say what kind of thing it did.
  const pair = TOOL_LABELS[name] || (raw.startsWith("hourglass_") ? [name.replace(/_/g, " "), name.replace(/_/g, " ")] : ["Working", "Worked"]);
  return status === "completed" ? pair[1] : status === "error" ? `${pair[0]} failed` : pair[0] + "…";
}

/** The parts of SKILL.md that are about using Hourglass, without the sections on connecting other AIs. */
function loadSkill(root) {
  try {
    const raw = readFileSync(join(root, "skill", "hourglass", "SKILL.md"), "utf8").replace(/\r/g, "");
    return raw.replace(/^---[\s\S]*?---\n/, "").split(/\n## Connecting an AI/)[0].trim();
  } catch {
    return "";
  }
}

/** What the assistant knows about the app itself: every screen, where things are, how-tos. */
function loadGuide(root) {
  try {
    return readFileSync(join(root, "server", "assistant-guide.md"), "utf8").replace(/\r/g, "").trim();
  } catch {
    return "";
  }
}

// The free models only answer stock opencode, so the instructions travel in the
// message itself: in full on a conversation's first message, as a reminder after.
function briefing(skill, guide) {
  return `You are the assistant built into Hourglass, the user's calendar, notes, alarms, timers and Drive app. The user is talking to you from inside the app, and expects an answer within seconds.

Work only through the hourglass tools (hourglass_*). They open this user's own data. Never run bash or any shell command, and do not browse the web or read files - except files in ./uploads/, which are what the user attached to this chat (read them with your read tool when the user asks about them).

How to work, fast:
- Every message ends with a snapshot of the user's data: the time and zone, what is on now and today, courses, alarms, timers, their own events (birthdays, appointments) with next dates, recent notes and Drive folders, with ids. When the snapshot answers the question, answer straight away with no tool at all. When you act, use the ids from it instead of looking them up.
- Use as few tool calls as the task needs. To find something by name (a person, a birthday, a file, an event not in the snapshot) call hourglass_search once: it looks in the calendar first, then notes, Drive and alarms. Birthdays and appointments are calendar events, never look for them in notes first.
- Follow the permission mode stated in the prompt. When a tool call is held for approval, explain that it is waiting and do not say it is done. Otherwise do what the user asks with the tools, then say what you did in one short sentence.
- Fill gaps with the obvious choice (today or the next time it happens, the label from the user's words). Never argue or lecture; if the user corrects you, apply it.
- Never say something is done unless the tool call succeeded. If a tool returns an error, say plainly what went wrong.
- Formatting or tidying a note: read it with hourglass_get_notes, then write the whole improved body back with hourglass_update_note. Keep everything the user wrote, including every <span style=...> and <u> tag; only change layout, headings, bullets, to-dos, emphasis and obvious typos.
- An attached file the user wants kept somewhere: it is already in the Drive (its file id is given); move it with hourglass_move_file, or put it in a note as ![name](hgfile:<id>) for a picture or [name](hgfile:<id>) for a file, on a line of its own.
- Ask one short question only when there is no sensible guess at all (an alarm with no time).
- When the user asks how to do something in the app, answer from the app guide below in one or two steps.
- Reply in plain text with short sentences. No tables, no code blocks, no headings.

The app:

${guide}

Reference for Hourglass data and its tools:

${skill}`;
}

const REMINDER = "(You are the Hourglass assistant: act only through the hourglass tools, never the shell. Answer from the snapshot below when it answers the question, with no tool; to find anything by name use hourglass_search once (calendar first). Reply in one or two short sentences.)";

/** uid and gid of a system user, from /etc/passwd. null when it does not exist. */
function userIds(name) {
  try {
    const line = readFileSync("/etc/passwd", "utf8").split("\n").find((l) => l.startsWith(name + ":"));
    if (!line) return null;
    const [, , uid, gid] = line.split(":");
    return { uid: +uid, gid: +gid };
  } catch {
    return null;
  }
}

export function createAssistant({ rootDir, publicUrl, registerKey, filePath = () => null, log = console.log }) {
  const enabled = (process.env.HOURGLASS_ASSISTANT || "").toLowerCase() === "on";
  const models = (process.env.HOURGLASS_ASSISTANT_MODELS || "opencode/big-pickle,opencode/space-bunny-free").split(",").map((m) => m.trim()).filter(Boolean);
  const accountsDir = process.env.HOURGLASS_ASSISTANT_DIR || "/var/lib/hourglass-assistant/accounts";
  const runner = process.env.HOURGLASS_ASSISTANT_RUNNER || (process.platform === "linux" ? "systemd" : "direct");
  const bin = process.env.HOURGLASS_ASSISTANT_BIN || "/usr/local/bin/opencode";
  const mcpBase = (process.env.HOURGLASS_ASSISTANT_MCP_URL || publicUrl || "").replace(/\/+$/, "");
  const visionModels = (process.env.HOURGLASS_ASSISTANT_VISION_MODELS || "opencode/mimo-v2.6-flash-free,opencode/space-bunny-free").split(",").map((m) => m.trim()).filter(Boolean);
  const skill = loadSkill(rootDir);
  const guide = loadGuide(rootDir);
  const sandboxIds = runner === "systemd" ? userIds(SANDBOX_USER) : null;
  const settings = createSettings(process.env.HOURGLASS_DATA || accountsDir);
  const claudeModelCache = new Map(); // account email -> { at, keyHash, models }
  const system = systemPrompt({ guide, instructions: INSTRUCTIONS });
  const claudeBin = process.env.HOURGLASS_CLAUDE_BIN || "/usr/local/bin/claude";
  const codexBin = process.env.HOURGLASS_CODEX_BIN || "/usr/bin/codex";
  const agyBin = process.env.HOURGLASS_AGY_BIN || "/usr/local/bin/agy";
  const goModelsCache = { at: 0, list: [] };
  const codexModelsCache = { at: 0, list: [] };
  const usage = new Map();   // email -> [timestamps]
  const running = new Map(); // email -> { child, unit, chat, message, mirror }
  // Live events, queued messages, quota state and the usage ledger for each account.
  const events = createEventHub();
  const quotas = createQuotaState();
  const queued = new Map();  // account key -> [{ id, at, text, files }]
  const usageLogs = new Map();
  const accountKey = (t) => t.email || "owner";
  const emit = (t, event, data = {}) => events.emit(accountKey(t), event, data);
  const queueOf = (t) => queued.get(accountKey(t)) || [];
  const usageLogFor = (t) => {
    const key = accountKey(t);
    if (!usageLogs.has(key)) usageLogs.set(key, createUsageLog({ file: join(t.dir, "assistant_usage.jsonl") }));
    return usageLogs.get(key);
  };
  const modelName = (cfg) => {
    if (cfg.engine === "free") return cfg.model && cfg.model.startsWith("opencode/") ? cfg.model : models[0];
    if (cfg.engine === "anthropic" || cfg.engine === "claude") return cfg.model || CLAUDE_MODELS[0].id;
    if (cfg.engine === "opencode_go") return cfg.model || goDefault();
    if (cfg.engine === "codex") return cfg.model || codexModels()[0]?.id || "codex";
    if (cfg.engine === "agy") return cfg.model || "Antigravity";
    return cfg.model;
  };
  const withEfforts = (list, engine, base_url) => list.map((item) => ({ ...item, efforts: item.efforts || effortsFor(engine, item.id, base_url) }));
  const stateOf = (t) => {
    const busy = running.has(t.email);
    const waiting = queueOf(t).length;
    return { state: busy ? "busy" : waiting ? "queued" : "idle", busy, queued: waiting };
  };
  const quotaOf = (t, engine) => {
    const quota = quotas.get(accountKey(t), engine);
    return quota ? { state: "quota", ...quota } : { state: "ok", engine };
  };
  /** The live message changed: let subscribers see it (text, tools, usage). */
  function syncLive(t, message) {
    const live = running.get(t.email);
    if (live?.message === message) live.mirror?.sync();
  }

  async function claudeModelsFor(t, cfg = settings.get(t)) {
    const key = cfg.keys.anthropic;
    if (!key) return { models: withEfforts(CLAUDE_MODELS.map((m) => ({ ...m })), "anthropic"), source: "fallback" };
    const cached = claudeModelCache.get(t.email);
    const keyHash = sha(key);
    if (cached?.keyHash === keyHash && Date.now() - cached.at < 60 * 60_000) return { models: cached.models, source: "live" };
    try {
      const models = await listAnthropicModels({ key, ...(process.env.HOURGLASS_TEST_HTTP_API === "1" && process.env.ANTHROPIC_BASE_URL ? { base_url: process.env.ANTHROPIC_BASE_URL } : {}) });
      if (!models.length) throw new Error("Anthropic returned an empty model list");
      claudeModelCache.set(t.email, { at: Date.now(), keyHash, models });
      return { models, source: "live" };
    } catch (e) {
      log(`assistant (${t.email || "owner"}, Claude models): ${e.message}`);
      if (cached?.models?.length) return { models: cached.models, source: "cached" };
      return { models: withEfforts(CLAUDE_MODELS.map((m) => ({ ...m })), "anthropic"), source: "fallback" };
    }
  }

  /** The account's assistant key: opens its MCP endpoint, like an AI link the user never sees. */
  function keyOf(t) {
    if (t.assistantKey) return t.assistantKey;
    const f = join(t.dir, "assistant_key");
    let key = existsSync(f) ? readFileSync(f, "utf8").trim() : "";
    if (!key) {
      key = "hg_as_" + randomBytes(24).toString("base64url");
      writeFileSync(f, key + "\n", { mode: 0o600 });
    }
    t.assistantKey = key;
    registerKey(key, t);
    return key;
  }

  /** The account's folder: opencode's home and a work folder whose config adds only the Hourglass MCP server. */
  function accountDir(t) {
    const dir = join(accountsDir, sha(t.email || "owner").slice(0, 24));
    const dirs = opencodeAccountDirectories(dir);
    for (const d of Object.values(dirs)) mkdirSync(d, { recursive: true, mode: 0o700 });
    const config = JSON.stringify({
      $schema: "https://opencode.ai/config.json",
      mcp: { hourglass: { type: "remote", url: `${mcpBase}/mcp/${keyOf(t)}`, enabled: true } },
    }, null, 2);
    const file = join(dirs.work, "opencode.json");
    if (!existsSync(file) || readFileSync(file, "utf8") !== config) writeFileSync(file, config, { mode: 0o600 });
    // The sandbox runs as hourglass-ai: it owns its account folder and nothing else.
    if (sandboxIds) for (const p of opencodeAccountOwnedPaths(dirs, file)) chownSync(p, sandboxIds.uid, sandboxIds.gid);
    return dirs;
  }

  // --- the conversation, kept in the account's own data (the sandbox cannot read it) ---

  const chatFile = (t) => join(t.dir, "assistant_chat.json");
  function loadChat(t) {
    try {
      const chat = JSON.parse(readFileSync(chatFile(t), "utf8"));
      if (!MODES.includes(chat.mode)) chat.mode = "auto";
      return chat;
    } catch { return { session: null, mode: "auto", messages: [] }; }
  }
  function saveChat(t, chat) {
    chat.messages = chat.messages.slice(-KEEP_MESSAGES);
    writeFileSync(chatFile(t), JSON.stringify(chat), { mode: 0o600 });
  }

  function mcpTool(t, name, args) {
    const live = running.get(t.email);
    const chat = live?.chat || loadChat(t);
    // Plan mode: the server refuses every tool that writes, before any proposal.
    if (planBlocked(chat.mode || "auto", name, t.service, args)) {
      return { blocked: true, mode: "plan", message: `Plan mode is on: ${name} would change data, so it was not run. Say what you would change and wait for the user to switch modes.` };
    }
    if (needsApproval(chat.mode || "auto", name, t.service, args)) {
      const message = live?.message || chat.messages.filter((x) => x.role === "assistant").at(-1) || { id: `a${Date.now()}`, role: "assistant", time: Date.now(), text: "", tools: [], cards: [] };
      if (!chat.messages.includes(message)) chat.messages.push(message);
      const tool = TOOLS.find((x) => x.name === name);
      const fileSnapshot = name === "write_file" || name === "edit_file";
      const action = { id: randomBytes(12).toString("base64url"), tool: name, args: args ?? {}, summary: `${tool.title}: ${JSON.stringify(args ?? {})}`.slice(0, 500), risky: toolPermission(name, t.service, args) === "risky", file_snapshot: fileSnapshot, file_sha256: t.service.driveFiles?.hashFor?.(name, args), status: "pending" };
      (message.pending_actions ||= []).push(action);
      message.cards = trimCards([...(message.cards || []), { kind: "action", ...action }]);
      saveChat(t, chat);
      return { pending: true, ...action, message: `Waiting for the user to approve: ${action.summary}` };
    }
    if (!live?.serverCards || !live.message) return runTool(t.service, name, args);
    // Codex and Antigravity: the tool rows and cards come from here, as each tool runs.
    const message = live.message;
    const e = { call_id: randomBytes(6).toString("hex"), tool: name, status: "running", started_at: Date.now(), input: trimToolValue(args) };
    message.tools.push(e);
    step(message, toolLabel(name, "running"));
    syncLive(t, message);
    try {
      const result = runTool(t.service, name, args);
      Object.assign(e, { status: "completed", ended_at: Date.now(), output: trimToolValue(result) });
      e.duration_ms = e.ended_at - e.started_at;
      const made = cardsFor(t.service, name, args, result);
      const fileCard = made.find((card) => card.kind === "file");
      if (fileCard?.diff) e.diff = fileCard.diff;
      message.cards = trimCards([...(message.cards || []), ...made]);
      return result;
    } catch (err) {
      Object.assign(e, { status: "error", ended_at: Date.now(), output: trimToolValue(err.message) });
      throw err;
    } finally {
      syncLive(t, message);
    }
  }

  /**
   * What the model would otherwise look up, in a few hundred words: the time,
   * what is on, courses, alarms, timers, own events, recent notes, the Drive's
   * top level. Each part is skipped if it fails, so a broken row never stops
   * the assistant.
   */
  function context(t) {
    const s = t.service;
    const rules = (r) => `${r.skips?.length ? `, skips ${r.skips.map((k) => (k.to && k.to !== k.from ? `${k.from}..${k.to}` : k.from)).join(", ")}` : ""}${r.until ? `, until ${r.until}` : ""}`;
    const tz = s.tz || "UTC";
    const now = Date.now();
    const here = localParts(now, tz);
    const weekday = new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "long" }).format(new Date(now));
    const parts = [`It is ${weekday} ${here.date}, ${here.time} in ${tz} (the app's time zone; the user reads ${s.settings().time_format === "24h" ? "24-hour" : "12-hour"} times).`];
    const section = (title, fn) => {
      try {
        const lines = fn();
        if (lines && lines.length) parts.push(`${title}:\n${lines.join("\n")}`);
      } catch {}
    };
    section("On now and next", () => {
      const n = s.whatsNow();
      const out = [];
      if (n.active) out.push(`- now: ${n.active.title} ${n.active.start_time}-${n.active.end_time}${n.active.location ? ` in ${n.active.location}` : ""} (event ${n.active.event_id})`);
      if (n.next) out.push(`- next: ${n.next.title} ${n.next.date} ${n.next.start_time}-${n.next.end_time}${n.next.location ? ` in ${n.next.location}` : ""} (event ${n.next.event_id})`);
      if (!out.length) out.push("- nothing on now or in the next 12 hours");
      return out;
    });
    section("Today", () => s.schedule({ from: here.date, to: here.date }).occurrences
      .map((o) => `- ${o.start_time}-${o.end_time} ${o.title}${o.location ? ` in ${o.location}` : ""}${o.mark ? ` [${o.mark}]` : ""} (event ${o.event_id})`));
    section("Courses", () => s.listCourses().map((c) => `- ${c.name}${c.code ? ` (${c.code})` : ""}: id ${c.id}, ${c.note_count} notes${c.next ? `, next ${c.next.date} ${c.next.start_time}` : ""}`));
    section("The user's own events (not lectures), soonest first", () => {
      const { events, count } = s.findEvents({ personal: true, limit: 30 });
      const lines = events.filter((e) => e.next).map((e) => `- ${e.title}: ${e.repeats}, next ${e.next.date} ${e.next.start_time}-${e.next.end_time} (event ${e.event_id})`);
      if (count > events.length) lines.push(`- (${count - events.length} more: hourglass_search finds them)`);
      return lines;
    });
    section("Alarms", () => s.listAlarms().slice(0, 12).map((a) => {
      const next = a.next_at ? localParts(a.next_at, tz) : null;
      return `- ${a.label}${a.enabled ? "" : " (off)"}: ${a.lead_minutes ? `${a.lead_minutes} min before sessions` : a.days?.length ? `${a.time} on days ${a.days.join(",")}` : `${a.time}${a.date ? ` on ${a.date}` : ""}`}${next ? `, next ${next.date} ${next.time}` : ""}${a.skipped_at ? `, skipped once at ${localParts(a.skipped_at, tz).date} ${localParts(a.skipped_at, tz).time}` : ""}${rules(a)} (alarm ${a.id})`;
    }));
    section("Reminders (not done)", () => s.listReminders({ include_done: false }).slice(0, 12).map((r) => {
      const due = r.due_at ? localParts(r.due_at, tz) : null;
      return `- ${r.label}: ${r.days?.length ? `${r.time} on days ${r.days.join(",")}` : `${r.time} on ${r.date}`}${r.overdue ? " (overdue)" : ""}${due ? `, shows ${due.date} ${due.time}` : ""}${rules(r)} (reminder ${r.id})`;
    }));
    section("Timers", () => s.listTimers().map((x) => `- ${x.label}: ${x.state}, ${x.remaining_s}s left (timer ${x.id})`));
    section("Recent notes", () => s.getNotes({ limit: 8 }).map((n) => `- "${n.title || "Untitled"}"${n.course_name ? ` in ${n.course_name}` : ""}${n.session_date ? ` for ${n.session_date}` : ""} (note ${n.id})`));
    section("Drive (top level)", () => {
      const d = s.listDrive({});
      return [...d.folders.map((f) => `- folder ${f.name}: ${f.items} items (folder ${f.id})`), ...d.files.slice(0, 10).map((f) => `- file ${f.name} (file ${f.id})`)];
    });
    return parts.join("\n\n");
  }

  // Attachments into the sandbox (uploads/), where the model's read tool finds them.
  function stage(t, dirs, files) {
    const dir = join(dirs.work, "uploads");
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    // Only this message's files: the folder is emptied first.
    for (const old of readdirSync(dir)) rmSync(join(dir, old), { force: true, recursive: true });
    const out = [];
    for (const f of files) {
      const src = filePath(t, f.id);
      if (!src || !existsSync(src)) continue;
      const name = `${f.id.slice(0, 8)}-${f.name.replace(/[^\w.\- ]+/g, "_").slice(0, 80)}`;
      copyFileSync(src, join(dir, name));
      out.push({ ...f, path: `uploads/${name}` });
    }
    if (sandboxIds) for (const p of [dir, ...out.map((f) => join(dirs.work, f.path))]) chownSync(p, sandboxIds.uid, sandboxIds.gid);
    return out;
  }

  const isPicture = (f) => /^image\/(png|jpe?g|gif|webp)$/.test(f.mime || "");

  // --- running opencode ---------------------------------------------------------

  function command(dirs, unit, args, program = bin, env = opencodeProfileEnv(dirs), visible = []) {
    const viaNode = /\.m?js$/.test(program);
    const exe = viaNode ? process.execPath : program;
    const exeArgs = viaNode ? [program, ...args] : args;
    if (runner !== "systemd") {
      return { file: exe, args: exeArgs, options: { cwd: dirs.work, env } };
    }
    const p = [
      `User=${SANDBOX_USER}`, `Group=${SANDBOX_USER}`,
      ...Object.entries(env).map(([k, v]) => `Environment=${k}=${v}`), `WorkingDirectory=${dirs.work}`,
      // Only this account's folder exists under /var/lib; /opt is empty but for the
      // programs the run needs (Claude Code is installed there), and homes are hidden.
      "TemporaryFileSystem=/var/lib", `BindPaths=${dirs.dir}`, `ReadWritePaths=${dirs.dir}`,
      "TemporaryFileSystem=/opt:ro", ...visible.map((v) => `BindReadOnlyPaths=${v}`), "ProtectSystem=strict", "ProtectHome=yes", "PrivateTmp=yes", "PrivateDevices=yes",
      "NoNewPrivileges=yes", "ProtectKernelTunables=yes", "ProtectKernelModules=yes", "ProtectControlGroups=yes",
      // Nothing on localhost but DNS: Hourglass is reached through its public URL.
      "IPAddressDeny=localhost", "IPAddressAllow=127.0.0.53",
      "MemoryMax=700M", "CPUQuota=80%", "TasksMax=96", `RuntimeMaxSec=${RUN_SECONDS}`,
    ];
    return { file: "systemd-run", args: ["--quiet", "--wait", "--pipe", `--unit=${unit}`, ...p.flatMap((x) => ["-p", x]), exe, ...exeArgs], options: {} };
  }

  function shapeTool(part) {
    const status = part?.state?.status || "pending";
    const state = part?.state || {};
    const started = state.time?.start;
    const ended = state.time?.end ?? (status === "completed" || status === "error" ? Date.now() : null);
    return {
      call_id: part?.callID || part?.id || null,
      tool: String(part?.tool || "").replace(/^hourglass_/, ""),
      status,
      label: toolLabel(part?.tool, status),
      input: trimToolValue(state.input ?? part?.input),
      output: trimToolValue(state.output ?? part?.output),
      duration_ms: Number.isFinite(started) && Number.isFinite(ended) ? ended - started : null,
    };
  }

  /**
   * One `opencode run`, its JSON events folded into `message` as they arrive.
   * Resolves with { error, sessionId, anything } - anything: it said or did something.
   */
  function runOnce(t, dirs, chat, message, prompt, model, unit, attach = [], effort = null) {
    return new Promise((resolve) => {
      const args = opencodeRunArgs(model, chat.session, attach, effort);
      const { file, args: cmdArgs, options } = command(dirs, unit, args);
      const child = spawn(file, cmdArgs, { ...options, stdio: ["pipe", "pipe", "pipe"] });
      const entry = running.get(t.email);
      if (entry) Object.assign(entry, { child, unit });
      let buffer = "";
      let stderr = "";
      let error = null;
      let failure = null;
      let sessionId = null;
      let anything = false;
      let stepText = "";
      const toolsById = new Map();
      const carded = new Set(); // calls whose card is made
      const timer = setTimeout(() => stop(t), (RUN_SECONDS + 10) * 1000);
      // Watchdog: a model that goes quiet is stopped, so the next one can answer.
      const started = Date.now();
      let lastEvent = 0;
      let stalled = false;
      const watchdog = setInterval(() => {
        const now = Date.now();
        const quiet = lastEvent ? now - lastEvent > QUIET_SECONDS * 1000 : now - started > FIRST_WORD_SECONDS * 1000;
        if (!quiet || stalled) return;
        stalled = true;
        step(message, `${model.replace(/^opencode\//, "")} went quiet for ${lastEvent ? QUIET_SECONDS : FIRST_WORD_SECONDS} s: stopped it`);
        if (runner === "systemd") spawn("systemctl", ["stop", unit], { stdio: "ignore" }).on("error", () => {});
        try { child.kill("SIGKILL"); } catch {}
      }, 2000);
      let connected = false;

      const onEvent = (ev) => {
        lastEvent = Date.now();
        if (!connected) { connected = true; step(message, `Connected (${Math.round((lastEvent - started) / 100) / 10} s)`); }
        if (ev.sessionID) sessionId = ev.sessionID;
        const part = ev.part || {};
        if (ev.type === "reasoning" && part.text) step(message, `Thinking: ${part.text.replace(/\s+/g, " ").slice(0, 240)}`);
        if (ev.type === "step_start") stepText = "";
        else if (ev.type === "text" && part.text) {
          // The answer is the last step's text; earlier steps may hold text written before a tool call.
          stepText += part.text;
          message.text = stepText.trim();
          anything = true;
        } else if (ev.type === "tool_use") {
          const key = part.callID || part.id || `${toolsById.size}`;
          const shaped = shapeTool(part);
          // A finished Hourglass call: its card, from what it was given and returned.
          if (shaped.status === "completed" && !carded.has(key) && String(part.tool || "").startsWith("hourglass_")) {
            let result = null;
            try { result = JSON.parse(part.state?.output ?? "null"); } catch {}
            const made = cardsFor(t.service, shaped.tool, part.state?.input || {}, result);
            message.cards = trimCards([...(message.cards || []), ...made]);
            const fileCard = made.find((card) => card.kind === "file");
            if (fileCard?.diff) shaped.diff = fileCard.diff;
            carded.add(key);
          }
          if (!toolsById.has(key) || toolsById.get(key).status !== shaped.status) step(message, shaped.label);
          toolsById.set(key, shaped);
          message.tools = [...toolsById.values()];
          anything = true;
        } else if (ev.type === "error") {
          failure = ev.error || ev;
          error = ev.error?.data?.message || ev.error?.name || "something went wrong";
        } else if (ev.type === "step_finish" && part.tokens) {
          const tokens = part.tokens;
          recordAssistantUsage(message, { input_tokens: tokens.input, output_tokens: tokens.output, cache_read_input_tokens: tokens.cache?.read, cache_creation_input_tokens: tokens.cache?.write });
        }
        syncLive(t, message);
      };

      child.stdout.on("data", (d) => {
        buffer += d;
        let nl;
        while ((nl = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, nl);
          buffer = buffer.slice(nl + 1);
          try { onEvent(JSON.parse(line)); } catch {}
        }
      });
      child.stderr.on("data", (d) => { stderr = (stderr + d).slice(-2000); });
      child.on("error", (e) => { error = `could not start opencode: ${e.message}`; });
      child.on("close", (code) => {
        clearTimeout(timer);
        clearInterval(watchdog);
        if (buffer.trim()) { try { onEvent(JSON.parse(buffer)); } catch {} }
        if (stalled && !anything) error = "stalled";
        if (!error && !anything) error = code ? `opencode exited (${code})${stderr ? ": " + stderr.trim().slice(-200) : ""}` : "no reply";
        resolve({ error, sessionId, anything, failure: failure || error });
      });
      child.stdin.end(prompt);
    });
  }

  // --- the engines ----------------------------------------------------------------

  /** opencode's free models, from `opencode models` (cached an hour); the env list if that fails. */
  let freeModels = { at: 0, status: "discovery failed", list: [] };
  function listFreeModels() {
    if (Date.now() - freeModels.at < 3600_000) return freeModels;
    try {
      const viaNode = /\.m?js$/.test(bin);
      const dir = join(accountsDir, ".models-home");
      const profile = { dir, home: join(dir, "home"), work: dir, config: join(dir, "config"), data: join(dir, "data"), state: join(dir, "state"), cache: join(dir, "cache"), temp: join(dir, "temp") };
      for (const p of [profile.home, profile.config, profile.data, profile.state, profile.cache, profile.temp]) mkdirSync(p, { recursive: true, mode: 0o700 });
      const configFile = join(dir, "opencode.json");
      if (!existsSync(configFile)) writeFileSync(configFile, JSON.stringify({ $schema: "https://opencode.ai/config.json" }), { mode: 0o600 });
      const r = spawnSync(viaNode ? process.execPath : bin, viaNode ? [bin, "models", "opencode"] : ["models", "opencode"], { encoding: "utf8", timeout: 30000, cwd: profile.home, env: opencodeProfileEnv(profile) });
      const list = r.status === 0 ? parseOpencodeModels(r.stdout) : [];
      if (list.length) freeModels = { at: Date.now(), status: "discovered", list };
      else freeModels = { at: Date.now(), status: "discovery failed", list: [] };
    } catch {
      freeModels = { at: Date.now(), status: "discovery failed", list: [] };
    }
    return freeModels;
  }

  // --- the plan engines' homes and model lists --------------------------------------

  const codexHome = (dirs) => join(dirs.home, ".codex");
  const agyMarker = (dirs) => join(dirs.dir, "agy_signed_in");
  const agyModelsFile = (dirs) => join(dirs.dir, "agy_models.json");
  /** Files a sign-in made as the server's user belong to the sandbox user, which runs the CLI. */
  function chownTree(path) {
    if (sandboxIds && existsSync(path)) spawnSync("chown", ["-R", `${sandboxIds.uid}:${sandboxIds.gid}`, path], { timeout: 30000 });
  }
  function signedIn(t, engine) {
    try {
      const dirs = accountDir(t);
      if (engine === "codex") return existsSync(join(codexHome(dirs), "auth.json"));
      if (engine === "agy") return existsSync(agyMarker(dirs));
    } catch {}
    return false;
  }
  /** A scratch profile for listing models, outside any account. */
  function scratchProfile(name) {
    const dir = join(accountsDir, name);
    const profile = { dir, home: join(dir, "home"), work: dir, config: join(dir, "config"), data: join(dir, "data"), state: join(dir, "state"), cache: join(dir, "cache"), temp: join(dir, "temp") };
    for (const p of [profile.home, profile.config, profile.data, profile.state, profile.cache, profile.temp]) mkdirSync(p, { recursive: true, mode: 0o700 });
    return profile;
  }
  /** OpenCode Go's models, from opencode's own catalogue (it lists them once a Go key is set). */
  function goModels() {
    if (Date.now() - goModelsCache.at < 6 * 3600_000 && goModelsCache.list.length) return goModelsCache.list;
    try {
      const viaNode = /\.m?js$/.test(bin);
      const profile = scratchProfile(".go-models-home");
      mkdirSync(join(profile.data, "opencode"), { recursive: true, mode: 0o700 });
      writeFileSync(join(profile.data, "opencode", "auth.json"), JSON.stringify({ "opencode-go": { type: "api", key: "listing-only" } }), { mode: 0o600 });
      const configFile = join(profile.dir, "opencode.json");
      if (!existsSync(configFile)) writeFileSync(configFile, JSON.stringify({ $schema: "https://opencode.ai/config.json" }), { mode: 0o600 });
      const r = spawnSync(viaNode ? process.execPath : bin, viaNode ? [bin, "models", "opencode-go"] : ["models", "opencode-go"], { encoding: "utf8", timeout: 30000, cwd: profile.home, env: opencodeProfileEnv(profile) });
      const list = r.status === 0 ? r.stdout.split(/\r?\n/).map((l) => l.trim()).filter((l) => /^opencode-go\/\S+$/.test(l)) : [];
      if (list.length) Object.assign(goModelsCache, { at: Date.now(), list });
    } catch {}
    return goModelsCache.list;
  }
  function goDefault() {
    const list = goModels();
    return ["opencode-go/kimi-k3", "opencode-go/glm-5.3", "opencode-go/deepseek-v4-pro"].find((m) => list.includes(m)) || list[0] || "opencode-go/kimi-k3";
  }
  /** The models a ChatGPT plan offers in Codex (`codex debug models`). */
  function codexModels() {
    if (Date.now() - codexModelsCache.at < 6 * 3600_000 && codexModelsCache.list.length) return codexModelsCache.list;
    if (!existsSync(codexBin)) return [];
    try {
      const profile = scratchProfile(".codex-models-home");
      const r = spawnSync(codexBin, ["debug", "models"], { encoding: "utf8", timeout: 30000, cwd: profile.home, env: { PATH: process.env.PATH, HOME: profile.home, CODEX_HOME: profile.home } });
      const list = r.status === 0 ? parseCodexModels(r.stdout) : [];
      if (list.length) Object.assign(codexModelsCache, { at: Date.now(), list });
    } catch {}
    return codexModelsCache.list;
  }
  /** Antigravity's models need a signed-in account: listed at sign-in and kept. */
  function agyModels(t, { refresh = false } = {}) {
    const dirs = accountDir(t);
    if (!refresh) { try { const list = JSON.parse(readFileSync(agyModelsFile(dirs), "utf8")); if (list.length) return list; } catch {} }
    if (!existsSync(agyBin) || !existsSync(agyMarker(dirs))) return [];
    const r = spawnSync(agyBin, ["models"], { encoding: "utf8", timeout: 60000, cwd: dirs.home, env: { PATH: process.env.PATH, HOME: dirs.home, TERM: "dumb", NO_COLOR: "1" } });
    chownTree(join(dirs.home, ".gemini"));
    const list = r.status === 0 ? parseAgyModels(r.stdout) : [];
    if (list.length) writeFileSync(agyModelsFile(dirs), JSON.stringify(list), { mode: 0o600 });
    return list;
  }

  /** Pictures attached to this message, for engines that take them inline. */
  function pictureData(t, files) {
    const out = [];
    for (const f of files.filter(isPicture)) {
      const src = filePath(t, f.id);
      if (src && existsSync(src) && f.size < 5_000_000) out.push({ mime: f.mime === "image/jpg" ? "image/jpeg" : f.mime, data: readFileSync(src).toString("base64") });
    }
    return out;
  }

  /** The user's turn for the engines that get the snapshot inline (direct and Claude Code). */
  const userTurn = (t, text, files) => `${context(t)}\n\nThe user says:\n${text}${files.length ? `\n\nThe user attached (saved in their Drive's "${ASSISTANT_FOLDER}" folder): ${files.map((f) => `${f.name} (${f.mime}, file ${f.id})`).join(", ")}` : ""}`;

  /**
   * Claude Code on the user's Claude subscription, in the sandbox: its only
   * tools are Hourglass's (MCP), and the token is read from a file inside the
   * account folder so it never shows in a command line.
   */
  function runClaude(t, chat, message, text, files, cfg) {
    const token = cfg.keys.claude;
    if (!token) return Promise.resolve({ error: "Paste your Claude token in the assistant's settings first." });
    if (!existsSync(claudeBin)) return Promise.resolve({ error: "Claude Code isn't installed on the server yet." });
    const dirs = accountDir(t);
    const tokenFile = join(dirs.dir, "claude_token");
    writeFileSync(tokenFile, token, { mode: 0o600 });
    if (sandboxIds) chownSync(tokenFile, sandboxIds.uid, sandboxIds.gid);
    const mcp = JSON.stringify({ mcpServers: { hourglass: { type: "http", url: `${mcpBase}/mcp/${keyOf(t)}` } } });
    const history = historyTurns(chat, chat.messages.length - 2).map((m) => `${m.role === "user" ? "User" : "You"}: ${m.content}`).join("\n");
    const prompt = `${history ? `The conversation so far:\n${history}\n\n` : ""}${userTurn(t, text, files)}`;
    const modeSystem = `${system}\n\nPermission mode for this chat: ${chat.mode || "auto"}. In ask mode, propose every change and wait for the user to Apply it. Never claim a proposed action was already done.`;
    const dangerousWorkspace = chat.mode === "dangerous";
    const args = ["-p", "--output-format", "stream-json", "--verbose", "--model", cfg.model || CLAUDE_MODELS[0].id,
      ...(cfg.effort ? ["--effort", cfg.effort] : []),
      "--system-prompt", modeSystem, "--mcp-config", mcp, "--strict-mcp-config", "--tools", dangerousWorkspace ? "Bash,Read,Edit,Write,Glob,Grep" : "", "--allowedTools", dangerousWorkspace ? "mcp__hourglass,Bash,Read,Edit,Write,Glob,Grep" : "mcp__hourglass", "--permission-mode", "dontAsk"];
    const env = { CLAUDE_CONFIG_DIR: join(dirs.home, ".claude-hourglass"), DISABLE_AUTOUPDATER: "1", CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1" };
    const unit = `hourglass-assistant-${sha(t.email || "owner").slice(0, 8)}-${randomBytes(4).toString("hex")}`;
    // A tiny shell reads the token into the environment, then becomes Claude Code.
    const sh = `CLAUDE_CODE_OAUTH_TOKEN="$(cat ${JSON.stringify(tokenFile)})" exec "$0" "$@"`;
    const { file, args: cmdArgs, options } = command(dirs, unit, ["-c", sh, claudeBin, ...args], "/bin/sh", env, claudeInstallDirs());
    return new Promise((resolve) => {
      const child = spawn(file, cmdArgs, { ...options, stdio: ["pipe", "pipe", "pipe"] });
      const entry = running.get(t.email);
      if (entry) Object.assign(entry, { child, unit });
      const uses = new Map(); // tool_use id -> { name, input, entry }
      let buffer = "";
      let stderr = "";
      let error = null;
      let failure = null;
      let anything = false;
      const timer = setTimeout(() => stop(t), (RUN_SECONDS + 10) * 1000);
      const began = Date.now();
      step(message, `Starting Claude Code (${cfg.model || CLAUDE_MODELS[0].id}) on your Claude plan…`);
      const onEvent = (ev) => {
        if (ev.type === "assistant") {
          for (const b of ev.message?.content || []) {
            if (b.type === "thinking" && (b.thinking || "").trim()) step(message, `Thinking: ${b.thinking.trim().slice(0, 240)}`);
            if (b.type === "text" && b.text.trim()) { message.text = b.text.trim(); anything = true; }
            if (b.type === "tool_use") {
              const name = String(b.name).replace(/^mcp__hourglass__/, "");
              const e = { call_id: b.id, tool: name, status: "running", started_at: Date.now(), input: trimToolValue(b.input) };
              message.tools.push(e);
              step(message, toolLabel(name, "running"));
              uses.set(b.id, { name, input: b.input, entry: e });
              anything = true;
            }
          }
        } else if (ev.type === "user") {
          for (const b of ev.message?.content || []) {
            if (b.type !== "tool_result") continue;
            const u = uses.get(b.tool_use_id);
            if (!u) continue;
            u.entry.status = b.is_error ? "error" : "completed";
            u.entry.ended_at = Date.now();
            u.entry.duration_ms = u.entry.started_at ? u.entry.ended_at - u.entry.started_at : null;
            if (b.is_error) continue;
            const raw = Array.isArray(b.content) ? b.content.map((c) => c.text || "").join("") : String(b.content || "");
            u.entry.output = trimToolValue(raw);
            let result = null;
            try { result = JSON.parse(raw); } catch {}
            const made = cardsFor(t.service, u.name, u.input, result);
            const fileCard = made.find((card) => card.kind === "file");
            if (fileCard?.diff) u.entry.diff = fileCard.diff;
            message.cards = trimCards([...(message.cards || []), ...made]);
          }
        } else if (ev.type === "system" && ev.subtype === "init") {
          step(message, `Claude Code started (${Math.round((Date.now() - began) / 100) / 10} s)${(ev.mcp_servers || []).some((m) => m.status !== "connected") ? ", Hourglass tools not connected" : ""}`);
        } else if (ev.type === "result") {
          if (ev.is_error) { failure = ev; error = String(ev.result || ev.subtype || "Claude could not answer"); }
          else {
            if (ev.result) message.text = String(ev.result).trim();
            const source = ev.usage || ev.modelUsage?.[cfg.model] || (ev.modelUsage && Object.values(ev.modelUsage)[0]);
            if (source) recordAssistantUsage(message, {
              input_tokens: source.input_tokens ?? source.inputTokens,
              output_tokens: source.output_tokens ?? source.outputTokens,
              cache_read_input_tokens: source.cache_read_input_tokens ?? source.cacheReadInputTokens,
              cache_creation_input_tokens: source.cache_creation_input_tokens ?? source.cacheCreationInputTokens,
            }, cfg.metadata);
          }
        }
        syncLive(t, message);
      };
      child.stdout.on("data", (d) => {
        buffer += d;
        let nl;
        while ((nl = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, nl);
          buffer = buffer.slice(nl + 1);
          try { onEvent(JSON.parse(line)); } catch {}
        }
      });
      child.stderr.on("data", (d) => { stderr = (stderr + d).slice(-2000); });
      child.on("error", (e) => { error = `could not start Claude Code: ${e.message}`; });
      child.on("close", (code) => {
        clearTimeout(timer);
        if (buffer.trim()) { try { onEvent(JSON.parse(buffer)); } catch {} }
        const rawError = failure || error || stderr;
        if (/invalid api key|authentication|oauth|401/i.test(error || stderr)) error = "Your Claude token was not accepted. Make a new one with `claude setup-token` and paste it in the assistant's settings.";
        if (!error && !anything) error = code ? `Claude Code exited (${code})${stderr ? ": " + stderr.trim().slice(-200) : ""}` : "no reply";
        resolve({ error, anything, failure: failure || error, rawError });
      });
      child.stdin.end(prompt);
    });
  }

  /**
   * Codex or Antigravity on the user's own plan, in the sandbox, reaching
   * Hourglass through the account's MCP link. Tool rows and cards are made by
   * mcpTool as the tools run (serverCards), so only the text is read here.
   */
  function runCli(t, chat, message, text, files, cfg) {
    const kind = cfg.engine;
    const label = kind === "codex" ? "Codex" : "Antigravity";
    const dirs = accountDir(t);
    const mcpUrl = `${mcpBase}/mcp/${keyOf(t)}`;
    const history = historyTurns(chat, chat.messages.length - 2).map((m) => `${m.role === "user" ? "User" : "You"}: ${m.content}`).join("\n");
    const modeSystem = `${system}\n\nPermission mode for this chat: ${chat.mode || "auto"}. In ask mode, propose every change and wait for the user to Apply it. Never claim a proposed action was already done.\nUse only the hourglass MCP tools for the user's data; do not use a shell or files.`;
    const prompt = `<instructions>\n${modeSystem}\n</instructions>\n\n${history ? `The conversation so far:\n${history}\n\n` : ""}${userTurn(t, text, files)}`;
    let program, args, env, visible = [], stdin = "";
    if (kind === "codex") {
      if (!existsSync(codexBin)) return Promise.resolve({ error: "Codex isn't installed on the server yet." });
      const home = codexHome(dirs);
      if (!existsSync(join(home, "auth.json"))) return Promise.resolve({ error: "Sign in with ChatGPT in the assistant's settings first.", kind: "auth" });
      writeFileSync(join(home, "config.toml"), codexConfig(mcpUrl), { mode: 0o600 });
      chownTree(home);
      program = codexBin;
      args = codexArgs({ model: cfg.model, effort: cfg.effort });
      env = { ...opencodeProfileEnv(dirs), CODEX_HOME: home };
      stdin = prompt;
    } else {
      if (!existsSync(agyBin)) return Promise.resolve({ error: "Antigravity isn't installed on the server yet." });
      if (!existsSync(agyMarker(dirs))) return Promise.resolve({ error: "Sign in with Google in the assistant's settings first.", kind: "auth" });
      const cfgDir = join(dirs.home, ".gemini", "config");
      mkdirSync(cfgDir, { recursive: true, mode: 0o700 });
      writeFileSync(join(cfgDir, "mcp_config.json"), agyMcpConfig(mcpUrl), { mode: 0o600 });
      chownTree(join(dirs.home, ".gemini"));
      program = agyBin;
      args = [...agyArgs({ model: cfg.model, effort: cfg.effort }), "-p", prompt];
      env = { ...opencodeProfileEnv(dirs), TERM: "dumb", NO_COLOR: "1" };
      try { const m = realpathSync(agyBin).match(/^\/opt\/[^/]+/); if (m) visible = [m[0]]; } catch {}
    }
    const unit = `hourglass-assistant-${sha(t.email || "owner").slice(0, 8)}-${randomBytes(4).toString("hex")}`;
    const { file, args: cmdArgs, options } = command(dirs, unit, args, program, env, visible);
    return new Promise((resolve) => {
      const child = spawn(file, cmdArgs, { ...options, stdio: ["pipe", "pipe", "pipe"] });
      const entry = running.get(t.email);
      if (entry) Object.assign(entry, { child, unit });
      let buffer = "", stderr = "", plain = "", error = null, anything = false, started = false;
      const timer = setTimeout(() => stop(t), (RUN_SECONDS + 10) * 1000);
      const began = Date.now();
      const onLine = (line) => {
        if (!line.trim()) return;
        let ev;
        try { ev = JSON.parse(line); } catch { plain += line + "\n"; return; }
        if (!started) { started = true; step(message, `${label} started (${Math.round((Date.now() - began) / 100) / 10} s)`); }
        const r = kind === "codex" ? readCodexEvent(ev) : readAgyEvent(ev);
        if (!r) return;
        if (r.thinking?.trim()) step(message, `Thinking: ${r.thinking.trim().slice(0, 240)}`);
        if (r.text) { message.text = r.text.trim(); anything = true; }
        if (r.delta) { message.text = (message.text || "") + r.delta; anything = true; }
        if (r.final) { message.text = r.final; anything = true; }
        if (r.usage) recordAssistantUsage(message, r.usage, cfg.metadata);
        if (r.error) error = r.error;
        syncLive(t, message);
      };
      child.stdout.on("data", (d) => {
        buffer += d;
        let nl;
        while ((nl = buffer.indexOf("\n")) >= 0) { const line = buffer.slice(0, nl); buffer = buffer.slice(nl + 1); onLine(line); }
      });
      child.stderr.on("data", (d) => { stderr = (stderr + d).slice(-3000); });
      child.on("error", (e) => { error = `could not start ${label}: ${e.message}`; });
      child.on("close", (code) => {
        clearTimeout(timer);
        if (buffer.trim()) onLine(buffer);
        // Plain text output (a CLI that ignored the JSON format) is still the answer.
        if (!message.text?.trim() && plain.trim() && !code) { message.text = plain.trim(); anything = true; }
        const raw = error || stderr;
        let kindOf = null;
        if (!anything && /not signed in|authentication required|unauthori[sz]ed|\b401\b|sign in again|refresh token|log ?in/i.test(raw || "")) {
          error = kind === "codex" ? "Your ChatGPT sign-in has expired. Sign in again in the assistant's settings." : "Your Google sign-in has expired. Sign in again in the assistant's settings.";
          kindOf = "auth";
        }
        if (!error && !anything && !message.tools.length) error = code ? `${label} exited (${code})${stderr ? ": " + stderr.trim().slice(-200) : ""}` : "no reply";
        if (error && anything) error = null; // it answered; a late warning is not the reply
        resolve({ error, anything, kind: kindOf, rawError: raw });
      });
      child.stdin.end(stdin);
    });
  }

  function prepareWorkspace(t, files) {
    const dirs = accountDir(t), root = join(dirs.work, "files");
    rmSync(root, { recursive: true, force: true }); mkdirSync(root, { recursive: true, mode: 0o700 });
    const initial = new Map();
    const stageOne = (file) => {
      if ([...initial.values()].some((saved) => saved.id === file.id)) return;
      const src = filePath(t, file.id);
      if (!src || !existsSync(src)) return;
      const name = `${file.id}--${file.name.replace(/[^\w.\- ]+/g, "_").slice(0, 100)}`;
      const dst = join(root, name); copyFileSync(src, dst);
      initial.set(name, { id: file.id, hash: sha(readFileSync(dst)) });
      if (sandboxIds) chownSync(dst, sandboxIds.uid, sandboxIds.gid);
    };
    for (const file of files) stageOne(file);
    if (sandboxIds) chownSync(root, sandboxIds.uid, sandboxIds.gid);
    return { root, initial, stageOne };
  }

  function writeWorkspaceBack(t, message, workspace) {
    if (!workspace) return;
    const visit = (dir, prefix = "") => {
      const out = [];
      for (const name of readdirSync(dir)) {
        const file = join(dir, name), rel = prefix ? `${prefix}/${name}` : name;
        if (statSync(file).isDirectory()) out.push(...visit(file, rel)); else if (statSync(file).isFile()) out.push([rel, file]);
      }
      return out;
    };
    for (const [rel, file] of visit(workspace.root)) {
      const bytes = readFileSync(file), prior = workspace.initial.get(rel);
      if (prior && prior.hash === sha(bytes)) continue;
      const result = t.service.driveFiles.writeBytes(prior ? { file_id: prior.id, bytes } : { path: rel, bytes });
      const card = cardsFor(t.service, "write_file", { file_id: prior?.id, path: rel }, result)[0];
      if (card) message.cards = trimCards([...(message.cards || []), card]);
    }
  }

  async function run(t, chat, message, text, fresh, files = []) {
    const dangerousWorkspace = chat.mode === "dangerous";
    const workspace = dangerousWorkspace ? prepareWorkspace(t, files) : null;
    try {
      if (dangerousWorkspace) {
        t.service.driveFiles.onRead = (row) => workspace.stageOne(row);
        text += "\n\nDangerous mode workspace: attached Drive files and files you read with the Hourglass Drive tools are available under ./files/. You may use your file and shell tools there; changes are saved back to Drive after this turn.";
      }
      await runInternal(t, chat, message, text, fresh, files);
    } finally {
      if (dangerousWorkspace) delete t.service.driveFiles.onRead;
      writeWorkspaceBack(t, message, workspace);
    }
  }

  async function runInternal(t, chat, message, text, fresh, files = []) {
    const cfg = settings.get(t);
    message.cards = [];
    if (cfg.engine === "anthropic" || cfg.engine === "openai") {
      const entry = running.get(t.email);
      const abort = new AbortController();
      if (entry) entry.abort = abort;
      try {
        step(message, `Asking ${modelName(cfg)}…`);
        const claudeModels = cfg.engine === "anthropic" ? (await claudeModelsFor(t, cfg)).models : CLAUDE_MODELS;
        const modeSystem = `${system}\n\nPermission mode for this chat: ${chat.mode || "auto"}. In ask mode, propose every change and wait for the user to Apply it. Never claim a proposed action was already done.`;
        const usedModel = await runDirect({ settings: cfg, system: modeSystem, chat, userText: userTurn(t, text, files), images: pictureData(t, files), service: t.service, message, signal: abort.signal, onStep: (x) => step(message, x), onProgress: () => syncLive(t, message), onError: (e) => log(`assistant (${t.email || "owner"}, ${cfg.engine}): ${e.message}`), timeZone: timeZoneOf(t), claudeModels });
        step(message, "Done");
        message.model = usedModel || modelName(cfg);
      } catch (e) {
        if (!running.has(t.email)) message.error = "Stopped.";
        else {
          const normalized = e.normalized || normalizeEngineError(e, { provider: cfg.engine, timeZone: timeZoneOf(t) });
          message.error = normalized.message;
          message.error_kind = normalized.kind;
          message.error_resets_at = normalized.resets_at || null;
        }
        if (!e.logged) log(`assistant (${t.email || "owner"}, ${cfg.engine}): ${e.message}`);
      }
      if (message.pending_actions?.some((a) => a.status === "pending") && !/approval|apply/i.test(message.text || "")) message.text = `${message.text ? message.text.trim() + "\n\n" : ""}This reply has changes waiting for your approval.`;
      if (!message.text && !message.tools.length && !message.error) message.error = "No reply.";
      syncLive(t, message);
      saveChat(t, chat);
      return;
    }
    if (cfg.engine === "claude") {
      const configured = cfg.model || CLAUDE_MODELS[0].id;
      const discovered = await claudeModelsFor(t, cfg);
      const ids = discovered.models.map((m) => m.id);
      const index = ids.indexOf(configured);
      const order = [configured, ...ids.slice(index >= 0 ? index + 1 : 0).filter((id) => id !== configured)];
      let failed = null;
      for (const model of order) {
        let r;
        let normalized;
        for (let attempt = 0; attempt < 2; attempt++) {
          r = await runClaude(t, chat, message, text, files, { ...cfg, model, metadata: discovered.models.find((item) => item.id === model) });
          if (!r.error) break;
          log(`assistant (${t.email || "owner"}, claude): ${rawErrorText(r.rawError || r.failure || r.error).slice(0, 500)}`);
          normalized = normalizeEngineError(r.failure || r.error, { provider: "claude", timeZone: timeZoneOf(t) });
          if (hasVisibleOutput(message) || !["network", "overloaded"].includes(normalized.kind) || attempt > 0) break;
          await retryPause();
        }
        if (!running.has(t.email)) { message.error = message.error || "Stopped."; break; }
        if (!r.error) { message.model = model; failed = null; break; }
        failed = { raw: r.rawError || r.failure || r.error, normalized: normalized || normalizeEngineError(r.failure || r.error, { provider: "claude", timeZone: timeZoneOf(t) }) };
        if (hasVisibleOutput(message) || !FALLBACK_KINDS.has(failed.normalized.kind)) break;
      }
      if (failed && running.has(t.email)) {
        message.error = failed.normalized.message;
        message.error_kind = failed.normalized.kind;
        message.error_resets_at = failed.normalized.resets_at || null;
      }
      if (message.pending_actions?.some((a) => a.status === "pending") && !/approval|apply/i.test(message.text || "")) message.text = `${message.text ? message.text.trim() + "\n\n" : ""}This reply has changes waiting for your approval.`;
      if (!message.text && !message.tools.length && !message.error) message.error = "No reply.";
      syncLive(t, message);
      saveChat(t, chat);
      return;
    }
    if (cfg.engine === "codex" || cfg.engine === "agy") {
      const entry = running.get(t.email);
      if (entry) entry.serverCards = true;
      step(message, `Starting ${cfg.engine === "codex" ? "Codex" : "Antigravity"} (${modelName(cfg)}) on your plan…`);
      let r;
      try { r = await runCli(t, chat, message, text, files, cfg); }
      finally { if (entry) entry.serverCards = false; }
      if (!running.has(t.email)) message.error = message.error || "Stopped.";
      else if (r.error) {
        log(`assistant (${t.email || "owner"}, ${cfg.engine}): ${rawErrorText(r.rawError || r.error).slice(0, 500)}`);
        const normalized = r.kind === "auth" ? { message: r.error, kind: "auth" } : normalizeEngineError(r.error, { provider: cfg.engine, timeZone: timeZoneOf(t) });
        message.error = normalized.message;
        message.error_kind = normalized.kind;
        message.error_resets_at = normalized.resets_at || null;
      } else { message.model = modelName(cfg); step(message, "Done"); }
      if (message.pending_actions?.some((a) => a.status === "pending") && !/approval|apply/i.test(message.text || "")) message.text = `${message.text ? message.text.trim() + "\n\n" : ""}This reply has changes waiting for your approval.`;
      if (!message.text && !message.tools.length && !message.error) message.error = "No reply.";
      syncLive(t, message);
      saveChat(t, chat);
      return;
    }
    return runFree(t, chat, message, text, fresh, files, cfg);
  }

  async function runFree(t, chat, message, text, fresh, files, cfg) {
    const dirs = accountDir(t);
    const staged = files.length ? stage(t, dirs, files) : [];
    // Requests the fast lane answered since the last run: the model's conversation lacks them.
    const direct = chat.direct?.length ? `Earlier in this chat the app answered these itself:\n${chat.direct.map((d) => `User: ${d.user}\nApp: ${d.reply}`).join("\n")}\n\n` : "";
    chat.direct = [];
    const attached = staged.length
      ? `\n\nThe user attached (already saved in their Drive's "${ASSISTANT_FOLDER}" folder):\n${staged.map((f) => `- ${f.name} (${f.mime}, file ${f.id}), readable at ./${f.path}${isPicture(f) ? " - also attached to this message, you can see it" : ""}`).join("\n")}`
      : "";
    const promptFor = (isFresh) => `${isFresh ? briefing(skill, guide) + "\n\n" : REMINDER + "\n"}Permission mode: ${chat.mode || "auto"}. In ask mode, propose changes and wait for the user to Apply them; do not claim proposed actions are complete.\n\n${context(t)}\n\n${direct}The user says:\n${text}${attached}`;
    // Pictures go to the model itself, on a model that can see.
    const pictures = staged.filter(isPicture).map((f) => f.path);
    // The picked model first; the others only if it fails.
    // OpenCode Go: opencode on the user's Go key, the one model they picked.
    const go = cfg.engine === "opencode_go";
    if (go) {
      const key = cfg.keys.opencode_go;
      if (!key) { message.error = "Paste your OpenCode Go API key in the assistant's settings first."; message.error_kind = "auth"; syncLive(t, message); saveChat(t, chat); return; }
      const authDir = join(dirs.data, "opencode");
      mkdirSync(authDir, { recursive: true, mode: 0o700 });
      writeFileSync(join(authDir, "auth.json"), JSON.stringify({ "opencode-go": { type: "api", key } }), { mode: 0o600 });
      chownTree(authDir);
    }
    const picked = go ? cfg.model || goDefault() : cfg.model && cfg.model.startsWith("opencode/") ? cfg.model : null;
    const order = go ? [picked] : pictures.length ? visionModels : picked ? [picked, ...models.filter((m) => m !== picked)] : models;
    const errors = [];
    let lastNormalized = null;
    for (const model of order) {
      const unit = `hourglass-assistant-${sha(t.email || "owner").slice(0, 8)}-${randomBytes(4).toString("hex")}`;
      step(message, `${errors.length ? "Trying" : "Asking"} ${model.replace(/^opencode(-go)?\//, "")} (${go ? "OpenCode Go" : "free"})…`);
      let r;
      let normalized;
      for (let attempt = 0; attempt < 2; attempt++) {
        r = await runOnce(t, dirs, chat, message, promptFor(!chat.session), model, unit, pictures, go ? null : cfg.effort);
        if (!r.error) break;
        normalized = normalizeEngineError(r.failure || r.error, { provider: go ? "opencode_go" : "free", timeZone: timeZoneOf(t) });
        lastNormalized = normalized;
        if (r.anything || !["network", "overloaded"].includes(normalized.kind) || attempt > 0) break;
        await retryPause();
      }
      // A run that failed before doing anything leaves no session worth resuming.
      if (r.sessionId && (r.anything || !r.error)) chat.session = r.sessionId;
      if (!running.has(t.email)) { message.error = message.error || "Stopped."; break; } // the user pressed Stop
      if (!r.error) { message.model = model; step(message, "Done"); break; }
      errors.push(`${model}: ${r.error}`);
      // Something already happened on this model: do not run the request twice.
      if (r.anything || isSharedFreeQuotaError(r.failure || r.error) || !FALLBACK_KINDS.has(normalized.kind)) {
        message.error = normalized.message;
        message.error_kind = normalized.kind;
        message.error_resets_at = normalized.resets_at || null;
        break;
      }
      step(message, `${model.replace(/^opencode\//, "")} unavailable; trying another model.`);
      // After a stall the next try starts a fresh conversation: the old one may be what hangs.
      if (r.error === "stalled") chat.session = null;
    }
    if (!message.text && !message.tools.length && !message.error) {
      if (errors.length) {
        message.error = lastNormalized?.message || "The assistant couldn't complete this request. Try again.";
        message.error_kind = lastNormalized?.kind || "other";
      } else message.error = "No reply.";
    }
    if (message.pending_actions?.some((a) => a.status === "pending") && !/approval|apply/i.test(message.text || "")) message.text = `${message.text ? message.text.trim() + "\n\n" : ""}This reply has changes waiting for your approval.`;
    if (errors.length) log(`assistant (${t.email || "owner"}): ${errors.join(" ; ").slice(0, 400)}`);
    syncLive(t, message);
    saveChat(t, chat);
  }

  function stop(t) {
    // A stop also drops what was queued behind it.
    queued.delete(accountKey(t));
    const r = running.get(t.email);
    if (!r) { emit(t, "state", stateOf(t)); return; }
    running.delete(t.email);
    try { r.abort?.abort(); } catch {}
    if (runner === "systemd" && r.unit) spawnSync("systemctl", ["stop", r.unit], { timeout: 10000 });
    try { r.child?.kill("SIGKILL"); } catch {}
    emit(t, "state", stateOf(t));
  }

  // --- turns: start, queue behind, and the usage each one leaves -------------------

  /** Keep one finished model turn in the account's usage ledger, and its quota state. */
  function recordTurn(t, run) {
    const message = run.message;
    const usage = message.usage;
    const row = {
      at: Date.now(), message_id: message.id, engine: run.engine || "free", model: message.model || run.model || null, effort: run.effort || null,
      input_tokens: usage?.input_tokens ?? null, output_tokens: usage?.output_tokens ?? null,
      cache_read_input_tokens: usage?.cache_read_input_tokens ?? null, cache_creation_input_tokens: usage?.cache_creation_input_tokens ?? null,
      cost: Number.isFinite(usage?.cost) ? usage.cost : null,
      context_window: usage?.context_window ?? null, context_percent: usage?.context_percent ?? null,
      error_kind: message.error_kind || null,
    };
    try { usageLogFor(t).add(row); } catch (e) { log(`assistant (${t.email || "owner"}, usage): ${e.message}`); }
    const engine = row.engine;
    if (["rate_limit", "quota"].includes(message.error_kind)) {
      const quota = { at: row.at, kind: message.error_kind, model: row.model, message: message.error || null, resets_at: message.error_resets_at || null };
      quotas.set(accountKey(t), engine, quota);
      emit(t, "quota", { state: "quota", engine, ...quota });
    } else if (!message.error && quotas.get(accountKey(t), engine)) {
      quotas.clear(accountKey(t), engine);
      emit(t, "quota", { state: "ok", engine });
    }
  }

  /** A message that has to wait: the current turn is still running. */
  function enqueue(t, item) {
    const queue = queueOf(t);
    if (queue.length >= MAX_QUEUED) return null;
    const entry = { id: item.id || `q${Date.now()}${randomBytes(3).toString("hex")}`, at: Date.now(), text: item.text, files: item.files || [] };
    queue.push(entry);
    queued.set(accountKey(t), queue);
    return entry;
  }

  /** Runs one user message now and, when it ends, the next queued one. */
  function startTurn(t, chat, text, files = []) {
    const now = Date.now();
    const user = { id: `u${now}${randomBytes(2).toString("hex")}`, role: "user", time: now, text, tools: [], files };
    const message = { id: `a${now}${randomBytes(2).toString("hex")}`, role: "assistant", time: now, text: "", tools: [], error: null };
    chat.messages.push(user, message);
    saveChat(t, chat);
    const cfg = settings.get(t);
    const fresh = !chat.session;
    const entry = running.get(t.email) || {};
    const mirror = createStreamMirror({ message, emit: (event, data) => emit(t, event, data) });
    Object.assign(entry, { chat, message, mirror, engine: cfg.engine, model: cfg.model, effort: cfg.effort || null });
    running.set(t.email, entry);
    emit(t, "message_start", { message_id: message.id, user_message_id: user.id, at: now, engine: cfg.engine, model: modelName(cfg), effort: cfg.effort || null });
    emit(t, "state", stateOf(t));
    return run(t, chat, message, text, fresh, files)
      .then(() => remember(chat, message.cards))
      .catch((e) => {
        const normalized = e.normalized || normalizeEngineError(e, { provider: cfg.engine, timeZone: timeZoneOf(t) });
        message.error = normalized.message;
        message.error_kind = normalized.kind;
        message.error_resets_at = normalized.resets_at || null;
        log(`assistant: ${e.stack || e}`);
      })
      .finally(() => {
        // A steer that arrived after the last step is the next turn, not lost.
        for (const extra of (chat.steer || []).splice(0)) enqueue(t, { text: extra });
        mirror.end();
        recordTurn(t, { ...entry, message });
        saveChat(t, chat);
        running.delete(t.email);
        const next = queueOf(t).shift();
        if (next) {
          queued.set(accountKey(t), queueOf(t));
          startTurn(t, chat, next.text, next.files || []);
        } else {
          queued.delete(accountKey(t));
          emit(t, "state", stateOf(t));
        }
      });
  }

  /** Undo the newest Drive file change an assistant turn made. */
  function undoLastFile(t, chat) {
    for (let i = chat.messages.length - 1; i >= 0; i--) {
      const message = chat.messages[i];
      if (message.role !== "assistant") continue;
      const cards = message.cards || [];
      for (let j = cards.length - 1; j >= 0; j--) {
        const card = cards[j];
        if (card.kind !== "file" || card.undone || !["changed", "created"].includes(card.state)) continue;
        const file_id = card.file_id || card.id;
        try {
          if (card.state === "created") {
            t.service.driveFiles.delete({ file_id });
            card.state = "undone"; card.undone = true;
            return { action: "deleted", file_id, name: card.name || null, message_id: message.id };
          }
          const history = t.service.driveFiles.listVersions({ file_id });
          const version = history?.versions?.[0];
          if (!version) return { error: "No earlier version of this file is kept.", status: 404 };
          t.service.driveFiles.restore({ file_id, version_id: version.id });
          card.state = "undone"; card.undone = true; card.restored_from = version.id;
          return { action: "restored", file_id, name: card.name || null, message_id: message.id, restored_from: version.id };
        } catch (e) {
          return { error: e.message, status: e.status || 400 };
        }
      }
    }
    return { error: "There is no assistant Drive change to undo.", status: 404 };
  }

  function allow(email) {
    const now = Date.now();
    const recent = (usage.get(email) || []).filter((x) => now - x < 3600_000);
    if (recent.length >= PER_HOUR) return false;
    recent.push(now);
    usage.set(email, recent);
    return true;
  }

  const send = (res, status, body) => {
    res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
    res.end(JSON.stringify(body));
  };

  async function readJson(req) {
    let b = "";
    for await (const c of req) {
      b += c;
      if (b.length > MAX_TEXT * 4) throw Object.assign(new Error("message too long"), { status: 413 });
    }
    try { return JSON.parse(b || "{}"); } catch { return {}; }
  }

  // --- signing in to Claude in the browser -------------------------------------------
  //
  // `claude setup-token` wants a terminal, so it runs under `script` (a pty), in a
  // throwaway folder of its own. It prints a claude.com sign-in link and waits for
  // the code that page shows; given the code, it prints a long-lived token.
  const claudeLogin = (() => {
    const live = new Map(); // email -> { child, out, url, timer, state, message }
    // Measured link arrival is a few seconds on the VPS; retain a 45 s floor
    // for a cold CLI start and allow three times the measured startup margin.
    const LINK_TIMEOUT_MS = 45_000;
    const EXCHANGE_TIMEOUT_MS = 90_000;
    function cancel(t) {
      const l = live.get(t.email);
      if (!l) return;
      live.delete(t.email);
      clearTimeout(l.timer);
      try { l.child.kill("SIGKILL"); } catch {}
      try { rmSync(l.dir, { recursive: true, force: true }); } catch {}
    }
    function status(t) {
      const l = live.get(t.email);
      return l ? { state: l.state, message: l.message || "" } : { state: "waiting_code", message: "Paste the code from claude.com" };
    }
    function beginChecking(t) {
      let l = live.get(t.email);
      if (!l) { l = { state: "checking", message: "Checking your Claude plan…", out: "", dir: null }; live.set(t.email, l); }
      else { l.state = "checking"; l.message = "Checking your Claude plan…"; }
    }
    function start(t) {
      cancel(t);
      if (!existsSync(claudeBin)) return Promise.reject(new Error("Claude Code isn't installed on the server yet."));
      const dir = join(accountsDir, ".claude-login", sha(t.email || "owner").slice(0, 16) + "-" + randomBytes(4).toString("hex"));
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      // A wide terminal, so the link and the token are never broken across lines.
      const child = spawn("script", ["-qfc", `stty cols 4000 rows 50; exec ${claudeBin} setup-token`, "/dev/null"], {
        cwd: dir,
        env: { PATH: process.env.PATH, HOME: dir, CLAUDE_CONFIG_DIR: join(dir, ".claude"), TERM: "xterm-256color", DISABLE_AUTOUPDATER: "1", CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1" },
        stdio: ["pipe", "pipe", "pipe"],
      });
      const l = { child, dir, out: "", url: null, state: "waiting_code", message: "Paste the code from claude.com" };
      // Ten minutes to sign in, then it is dropped.
      l.timer = setTimeout(() => cancel(t), 10 * 60_000);
      live.set(t.email, l);
      child.stdout.on("data", (d) => { l.out += d; });
      child.stderr.on("data", (d) => { l.out += d; });
      child.on("error", () => {});
      return new Promise((resolve, reject) => {
        const began = Date.now();
        const poll = setInterval(() => {
          const url = parseClaudeLoginUrl(l.out);
          if (url) { clearInterval(poll); l.url = url; l.linkMs = Date.now() - began; return resolve(url); }
          if (child.exitCode !== null || Date.now() - began > LINK_TIMEOUT_MS) {
            clearInterval(poll);
            cancel(t);
            reject(new Error("Claude Code didn't start its sign-in. Try again in a moment."));
          }
        }, 200);
      });
    }
    function exchange(t, code) {
      const l = live.get(t.email);
      if (!l) return Promise.reject(new Error("Sign-in was cancelled or expired. Start again."));
      if (!code || code.length < 10) return Promise.reject(new Error("Paste the code from the claude.com page."));
      if (!l.child || childHasExited(l.child)) return Promise.reject(new Error("Sign-in was cancelled or expired. Start again."));
      l.state = "connecting"; l.message = "Connecting to Claude…";
      log(`claude login (${t.email || "owner"}): exchanging code ${String(code).slice(0, 6)}…[redacted]`);
      const before = l.out.length;
      // Claude Code reads one write as a paste, Enter and all, and never submits it.
      // Paste the code (bracketed, as a terminal would), then press Enter on its own.
      l.child.stdin.write("\x1b[200~" + code.replace(/\s+/g, "") + "\x1b[201~");
      setTimeout(() => { if (!childHasExited(l.child)) l.child.stdin.write("\r"); }, 500);
      return new Promise((resolve, reject) => {
        const began = Date.now();
        const poll = setInterval(() => {
          const after = stripTerminalSequences(l.out.slice(before));
          const tok = parseClaudeSetupToken(after);
          if (tok) { clearInterval(poll); l.state = "checking"; l.message = "Checking your Claude plan…"; return resolve(tok); }
          const mapped = mapClaudeLoginError(after);
          if ((mapped && Date.now() - began > 2000) || childHasExited(l.child) || Date.now() - began > EXCHANGE_TIMEOUT_MS) {
            clearInterval(poll);
            const detail = mapped || (childHasExited(l.child) ? "Claude Code closed before returning a token. Start sign-in again." : "Claude took too long to finish. Start sign-in again.");
            reject(new Error(detail + (after ? `\n${claudeCliExcerpt(after)}` : "")));
          }
        }, 250);
      });
    }
    function fail(t, error) {
      const l = live.get(t.email);
      log(`claude login (${t.email || "owner"}): error: ${redactClaudeSecrets(error?.message || error)}`);
      if (l) { l.state = "error"; l.message = error?.message || String(error); clearTimeout(l.timer); try { l.child.kill("SIGKILL"); } catch {} try { rmSync(l.dir, { recursive: true, force: true }); } catch {} }
    }
    function connected(t) {
      const l = live.get(t.email);
      log(`claude login (${t.email || "owner"}): connected`);
      if (l) { l.state = "connected"; l.message = "Connected as Claude Pro/Max"; clearTimeout(l.timer); try { l.child.kill("SIGKILL"); } catch {} try { rmSync(l.dir, { recursive: true, force: true }); } catch {} }
    }
    return { start, exchange, status, beginChecking, fail, connected, cancel };
  })();

  // --- signing in to ChatGPT (Codex) and Google (Antigravity) ------------------------
  //
  // Codex: `codex login --device-auth` prints a link and a one-time code; the
  // user enters the code on that page and Codex saves auth.json by itself.
  // Antigravity: the first `agy` run (in a pty) offers Google OAuth, prints a
  // Google link and waits for the code that page shows; given the code it keeps
  // the sign-in in the account's home. Both write into the account's own home,
  // which the sandbox user then owns.
  function cliLogin(kind) {
    const live = new Map(); // account -> { child, out, state, message, url, code, timer, dirs }
    const name = kind === "codex" ? "ChatGPT" : "Google";
    const end = (l) => { clearTimeout(l.timer); try { l.child?.kill("SIGKILL"); } catch {} if (l.tmp) try { rmSync(l.tmp, { recursive: true, force: true }); } catch {} };
    function cancel(t) { const l = live.get(accountKey(t)); if (l) { end(l); live.delete(accountKey(t)); } }
    function status(t) {
      const l = live.get(accountKey(t));
      if (l) return { state: l.state, message: l.message || "" };
      return signedIn(t, kind) ? { state: "connected", message: `Connected to ${name}` } : { state: "idle", message: "" };
    }
    function set(l, state, message) { l.state = state; l.message = message; }
    function connected(t, l) {
      set(l, "connected", kind === "codex" ? "Connected to your ChatGPT plan" : "Connected to your Google AI plan");
      end(l);
      log(`${kind} login (${t.email || "owner"}): connected`);
    }
    function fail(t, l, message) {
      set(l, "error", message);
      end(l);
      log(`${kind} login (${t.email || "owner"}): ${message}`);
    }
    function start(t) {
      cancel(t);
      const bin = kind === "codex" ? codexBin : agyBin;
      if (!existsSync(bin)) return Promise.reject(new Error(`${kind === "codex" ? "Codex" : "Antigravity"} isn't installed on the server yet.`));
      const dirs = accountDir(t);
      const l = { dirs, out: "", state: "starting", message: "Starting sign-in…" };
      live.set(accountKey(t), l);
      l.timer = setTimeout(() => fail(t, l, "Sign-in took too long. Start again."), 15 * 60_000);
      if (kind === "codex") {
        // Into a scratch CODEX_HOME first: a failed sign-in leaves the old one as it was.
        l.tmp = join(dirs.dir, `.codex-login-${randomBytes(4).toString("hex")}`);
        mkdirSync(l.tmp, { recursive: true, mode: 0o700 });
        l.child = spawn(codexBin, ["login", "--device-auth"], { cwd: l.tmp, env: { PATH: process.env.PATH, HOME: l.tmp, CODEX_HOME: l.tmp, NO_COLOR: "1" }, stdio: ["ignore", "pipe", "pipe"] });
        l.child.on("close", (code) => {
          if (live.get(accountKey(t)) !== l || l.state === "error") return;
          const auth = join(l.tmp, "auth.json");
          if (code === 0 && existsSync(auth)) {
            const home = codexHome(dirs);
            mkdirSync(home, { recursive: true, mode: 0o700 });
            copyFileSync(auth, join(home, "auth.json"));
            chownTree(home);
            connected(t, l);
          } else fail(t, l, `ChatGPT sign-in did not finish.${l.out ? " " + stripTerminalSequences(l.out).trim().split("\n").slice(-2).join(" ").slice(0, 200) : ""}`);
        });
      } else {
        l.child = spawn("script", ["-qfc", `stty cols 4000 rows 50; exec ${agyBin}`, "/dev/null"], { cwd: dirs.home, env: { PATH: process.env.PATH, HOME: dirs.home, TERM: "xterm-256color" }, stdio: ["pipe", "pipe", "pipe"] });
        l.child.on("close", () => { if (live.get(accountKey(t)) === l && ["starting", "waiting_code"].includes(l.state)) fail(t, l, "Antigravity closed before the sign-in finished. Start again."); });
      }
      l.child.stdout.on("data", (d) => { l.out = (l.out + d).slice(-200_000); });
      l.child.stderr.on("data", (d) => { l.out = (l.out + d).slice(-200_000); });
      l.child.on("error", (e) => fail(t, l, e.message));
      return new Promise((resolve, reject) => {
        const began = Date.now();
        let chose = false;
        const poll = setInterval(() => {
          if (live.get(accountKey(t)) !== l || l.state === "error") { clearInterval(poll); return reject(new Error(l.message || "Sign-in was cancelled.")); }
          if (kind === "codex") {
            const found = parseCodexDeviceLogin(l.out);
            if (found) { clearInterval(poll); Object.assign(l, found); set(l, "waiting_device", "Enter the code on the OpenAI page"); return resolve(found); }
          } else {
            // The first screen asks for a login method: Google OAuth is the first one.
            if (!chose && (/login method|Google OAuth/i.test(stripTerminalSequences(l.out)) || Date.now() - began > 8000)) { chose = true; l.child.stdin.write("\r"); }
            const url = parseAgyLoginUrl(l.out);
            if (url) { clearInterval(poll); l.url = url; set(l, "waiting_code", "Paste the code from the Google page"); return resolve({ url }); }
          }
          if (Date.now() - began > 45_000) { clearInterval(poll); fail(t, l, `${kind === "codex" ? "Codex" : "Antigravity"} didn't start its sign-in. Try again in a moment.`); reject(new Error(l.message)); }
        }, 250);
      });
    }
    // Antigravity only: the code from the Google page goes to the waiting CLI,
    // then a model list (which needs a signed-in account) proves it worked.
    function exchange(t, code) {
      const l = live.get(accountKey(t));
      if (kind !== "agy") return Promise.reject(new Error("This sign-in has no code to paste: enter the code on the OpenAI page."));
      if (!l || !l.child || childHasExited(l.child)) return Promise.reject(new Error("Sign-in was cancelled or expired. Start again."));
      const value = String(code || "").trim();
      if (value.length < 8) return Promise.reject(new Error("Paste the code from the Google page."));
      let pasted = value;
      try { const u = new URL(value); pasted = u.searchParams.get("code") || value; } catch {}
      set(l, "connecting", "Connecting to Google…");
      const before = l.out.length;
      l.child.stdin.write("\x1b[200~" + pasted.replace(/\s+/g, "") + "\x1b[201~");
      setTimeout(() => { if (!childHasExited(l.child)) l.child.stdin.write("\r"); }, 500);
      return new Promise((resolve, reject) => {
        const began = Date.now();
        const poll = setInterval(() => {
          const after = stripTerminalSequences(l.out.slice(before));
          const done = /signed in|logged in|success|welcome back|how can i help|ask anything|type a message/i.test(after) || childHasExited(l.child) || Date.now() - began > 25_000;
          if (!done) return;
          clearInterval(poll);
          if (/invalid|expired|error|denied|failed/i.test(after) && !/signed in|logged in|success/i.test(after)) {
            const message = `Google didn't accept that code. Start sign-in again. ${after.trim().split("\n").slice(-2).join(" ").slice(0, 160)}`;
            fail(t, l, message);
            return reject(new Error(message));
          }
          try { l.child.kill("SIGKILL"); } catch {}
          set(l, "checking", "Checking your Google AI plan…");
          chownTree(join(l.dirs.home, ".gemini"));
          writeFileSync(agyMarker(l.dirs), String(Date.now()), { mode: 0o600 });
          const list = agyModels(t, { refresh: true });
          if (!list.length) {
            rmSync(agyMarker(l.dirs), { force: true });
            const message = "Antigravity is not signed in after that code. Start sign-in again.";
            fail(t, l, message);
            return reject(new Error(message));
          }
          connected(t, l);
          resolve(true);
        }, 400);
      });
    }
    function signOut(t) {
      cancel(t);
      const dirs = accountDir(t);
      if (kind === "codex") rmSync(join(codexHome(dirs), "auth.json"), { force: true });
      else { rmSync(agyMarker(dirs), { force: true }); rmSync(agyModelsFile(dirs), { force: true }); }
    }
    return { start, exchange, status, cancel, signOut };
  }
  const cliLogins = { codex: cliLogin("codex"), agy: cliLogin("agy") };

  // Claude Code installed under /opt (e.g. /opt/claude-latest): the sandbox sees that folder, read-only.
  function claudeInstallDirs() {
    try { const m = realpathSync(claudeBin).match(/^\/opt\/[^/]+/); return m ? [m[0]] : []; } catch { return []; }
  }

  function childHasExited(child) { return child.exitCode !== null || child.signalCode !== null; }

  function checkClaudeToken(token) {
    const dir = join(accountsDir, ".claude-login-check-" + randomBytes(6).toString("hex"));
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    try {
      const result = spawnSync(claudeBin, ["-p", "Reply with exactly: OK", "--output-format", "text", "--tools", ""], {
        env: { PATH: process.env.PATH, HOME: dir, CLAUDE_CONFIG_DIR: join(dir, ".claude"), CLAUDE_CODE_OAUTH_TOKEN: token, DISABLE_AUTOUPDATER: "1", CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1" },
        encoding: "utf8", timeout: 90_000, maxBuffer: 1024 * 1024,
      });
      if (result.error || result.status !== 0 || !/\bOK\b/i.test(result.stdout || ""))
        throw new Error("Claude could not verify this subscription token. Sign in again or paste a fresh token.");
    } finally { try { rmSync(dir, { recursive: true, force: true }); } catch {} }
  }

  function checkClaudeTokenAsync(token) {
    const dir = join(accountsDir, ".claude-login-check-" + randomBytes(6).toString("hex"));
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    return new Promise((resolve, reject) => {
      const child = spawn(claudeBin, ["-p", "Reply with exactly: OK", "--output-format", "text", "--tools", ""], {
        env: { PATH: process.env.PATH, HOME: dir, CLAUDE_CONFIG_DIR: join(dir, ".claude"), CLAUDE_CODE_OAUTH_TOKEN: token, DISABLE_AUTOUPDATER: "1", CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1" },
        stdio: ["ignore", "pipe", "pipe"],
      });
      let stdout = "", stderr = "", settled = false;
      const finish = (err) => { if (settled) return; settled = true; clearTimeout(timer); try { rmSync(dir, { recursive: true, force: true }); } catch {} err ? reject(err) : resolve(); };
      const timer = setTimeout(() => { try { child.kill("SIGKILL"); } catch {} finish(new Error("Claude could not verify this subscription token. Sign in again or paste a fresh token.")); }, 90_000);
      child.stdout.on("data", (d) => { stdout += d; }); child.stderr.on("data", (d) => { stderr += d; });
      child.on("error", () => finish(new Error("Claude could not verify this subscription token. Sign in again or paste a fresh token.")));
      child.on("close", (code) => finish(code === 0 && /\bOK\b/i.test(stdout) ? null : new Error("Claude could not verify this subscription token. Sign in again or paste a fresh token.")));
    });
  }

  /** The alarm or note a reply set or showed: "it" in the next message. */
  function remember(chat, cards = [], ids = {}) {
    const last = (chat.last ||= {});
    for (const c of cards || []) {
      if (c.kind === "alarm" && c.id && c.state !== "removed") Object.assign(last, { alarm_id: c.id, last: "alarm" });
      if (c.kind === "alarm" && c.state === "removed" && last.alarm_id === c.id) delete last.alarm_id;
      if (c.kind === "note" && c.id) Object.assign(last, { note_id: c.id, last: "note" });
      if (c.kind === "timer" && c.id && c.state === "running") Object.assign(last, { timer_id: c.id, last: "timer" });
      if (c.kind === "reminder" && c.id && c.state !== "removed") Object.assign(last, { reminder_id: c.id, last: "reminder" });
    }
    if (ids?.alarm_id) Object.assign(last, { alarm_id: ids.alarm_id, last: "alarm" });
    if (ids?.note_id) Object.assign(last, { note_id: ids.note_id, last: "note" });
    if (ids?.timer_id) Object.assign(last, { timer_id: ids.timer_id, last: "timer" });
    if (ids?.reminder_id) Object.assign(last, { reminder_id: ids.reminder_id, last: "reminder" });
  }

  const view = (m) => ({ id: m.id, role: m.role, time: m.time, text: m.text || "", tools: (m.tools || []).map((x) => ({ ...x, label: x.label || toolLabel(x.tool, x.status) })), cards: m.cards || [], pending_actions: m.pending_actions || [], steps: m.steps || [], error: m.error || null, error_kind: m.error_kind || null, error_resets_at: m.error_resets_at || null, files: m.files || [], quick: !!m.quick, steer: !!m.steer, model: m.model || null, usage: m.usage || null });

  /** The Drive folder attachments go to, made on first use. */
  function assistantFolder(t) {
    const f = t.store.all("folders").find((x) => !x.parent_id && x.name === ASSISTANT_FOLDER);
    return f || t.service.addFolder({ name: ASSISTANT_FOLDER });
  }

  // The attached Drive files of a message, checked: they must be this account's.
  function attachments(t, ids) {
    const out = [];
    for (const id of (Array.isArray(ids) ? ids : []).slice(0, MAX_FILES)) {
      const f = t.store.get("files", String(id));
      if (f && !f.deleted) out.push({ id: f.id, name: f.name, mime: f.mime, size: f.size });
    }
    return out;
  }

  /** The /api/assistant routes for one account. True when the request was one of them. */
  async function routes(t, req, res, path) {
    if (!path.startsWith("/api/assistant")) return false;
    const m = req.method;
    if (!enabled) {
      if (path === "/api/assistant" && m === "GET") return send(res, 200, { enabled: false, reason: "The assistant isn't set up on the server yet.", messages: [] }), true;
      return send(res, 503, { error: "The assistant isn't set up on the server yet." }), true;
    }

    // Live events while a reply is written: text deltas, tool phases, usage and state.
    if (path === "/api/assistant/stream" && m === "GET") {
      res.writeHead(200, {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-cache, no-transform",
        connection: "keep-alive",
        "x-accel-buffering": "no",
      });
      const cfg = settings.view(t);
      events.subscribe(accountKey(t), res);
      events.write(res, "ready", { enabled: true, engine: cfg.engine, model: modelName(cfg), effort: cfg.effort || null, ...stateOf(t) });
      events.write(res, "quota", quotaOf(t, cfg.engine));
      return true;
    }

    if (path === "/api/assistant" && m === "GET") {
      const live = running.get(t.email);
      const chat = live ? live.chat : loadChat(t);
      const cfg = settings.view(t);
      const state = stateOf(t);
      return send(res, 200, { ...state, enabled: true, engine: cfg.engine, engine_name: cfg.engine_name, base_url: cfg.base_url, model: modelName(cfg), effort: cfg.effort || null, mode: chat.mode || "auto", busy: !!live, messages: chat.messages.map(view), queue: queueOf(t).map((q) => ({ id: q.id, at: q.at, text: q.text, files: q.files?.length || 0 })), quota: quotas.get(accountKey(t), cfg.engine) }), true;
    }

    if (path === "/api/assistant/mode" && m === "POST") {
      const body = await readJson(req);
      if (!MODES.includes(body.mode)) return send(res, 400, { error: "mode must be ask, auto, dangerous or plan" }), true;
      const chat = running.get(t.email)?.chat || loadChat(t); chat.mode = body.mode; saveChat(t, chat);
      return send(res, 200, { mode: chat.mode }), true;
    }

    const actionRoute = /^\/api\/assistant\/actions\/([A-Za-z0-9_-]+)\/(apply|skip)$/.exec(path);
    if (actionRoute && m === "POST") {
      const chat = running.get(t.email)?.chat || loadChat(t);
      const message = chat.messages.find((x) => (x.pending_actions || []).some((a) => a.id === actionRoute[1]));
      const action = message?.pending_actions.find((x) => x.id === actionRoute[1]);
      if (!action || action.status !== "pending") return send(res, 404, { error: "pending action not found" }), true;
      if (actionRoute[2] === "skip") {
        action.status = "skipped";
        for (const card of message.cards || []) if (card.id === action.id) card.status = "skipped";
        saveChat(t, chat); return send(res, 200, { ok: true, status: "skipped" }), true;
      }
      try {
        if (action.file_snapshot) t.service.driveFiles.assertUnchanged(action.tool, action.args, action.file_sha256);
        const result = runTool(t.service, action.tool, action.args);
        action.status = "applied";
        const cards = cardsFor(t.service, action.tool, action.args, result);
        for (const card of message.cards || []) if (card.id === action.id) card.status = "applied";
        message.cards = trimCards([...(message.cards || []), ...cards]);
        saveChat(t, chat); return send(res, 200, { ok: true, status: "applied", result, cards }), true;
      } catch (e) { return send(res, e.status || 400, { error: e.message }), true; }
    }

    // Where the apps upload attachments before sending them (the Drive's "Assistant" folder).
    if (path === "/api/assistant/folder" && m === "GET") {
      return send(res, 200, { folder_id: assistantFolder(t).id, name: ASSISTANT_FOLDER }), true;
    }

    if (path === "/api/assistant/message" && m === "POST") {
      const clientTz = req.headers["x-timezone"] || req.headers["x-client-timezone"];
      if (clientTz) {
        try { t.service.ensureHomeClock(clientTz); } catch {}
      }
      const body = await readJson(req);
      if (body.mode !== undefined && !MODES.includes(body.mode)) return send(res, 400, { error: "mode must be ask, auto, dangerous or plan" }), true;
      const files = attachments(t, body.files);
      const text = String(body.text || "").trim() || (files.length ? "(see the attached file" + (files.length > 1 ? "s)" : ")") : "");
      if (!text) return send(res, 400, { error: "Write a message first." }), true;
      if (text.length > MAX_TEXT) return send(res, 413, { error: `Keep it under ${MAX_TEXT} characters.` }), true;
      const live = running.get(t.email);
      const chat = live?.chat || loadChat(t);
      if (body.mode !== undefined) chat.mode = body.mode;
      if (!allow(t.email || "owner")) {
        const resets_at = (usage.get(t.email || "owner")?.[0] || Date.now()) + 3600_000;
        const quota = { at: Date.now(), kind: "rate_limit", limit: "messages_per_hour", message: "That's a lot of messages - try again in a while.", resets_at };
        quotas.set(accountKey(t), settings.view(t).engine, quota);
        emit(t, "quota", { state: "quota", engine: settings.view(t).engine, ...quota });
        return send(res, 429, { error: quota.message, resets_at, limit: "messages_per_hour" }), true;
      }
      if (live) {
        // Direct engines take the message between steps: steering. The CLIs cannot,
        // so there it waits for the current turn to finish (and can be cancelled).
        if (body.steer === true && supportsSteer(live.engine || settings.view(t).engine)) {
          const at = Date.now();
          const user = { id: `u${at}${randomBytes(2).toString("hex")}`, role: "user", time: at, text, tools: [], files, steer: true };
          chat.messages.push(user);
          (chat.steer ||= []).push(text);
          saveChat(t, chat);
          emit(t, "steer", { message_id: live.message?.id || null, user_message_id: user.id, text });
          return send(res, 202, { ok: true, steer: true, user_message_id: user.id }), true;
        }
        const waiting = enqueue(t, { text, files });
        if (!waiting) return send(res, 429, { error: `Only ${MAX_QUEUED} messages can wait at once.` }), true;
        saveChat(t, chat);
        emit(t, "state", stateOf(t));
        return send(res, 202, { ok: true, queued: true, id: waiting.id, position: queueOf(t).length }), true;
      }
      const now = Date.now();
      if (running.size >= MAX_RUNNING) return send(res, 503, { error: "The assistant is busy with other people. Try again in a moment." }), true;
      saveChat(t, chat);
      startTurn(t, chat, text, files);
      return send(res, 202, { ok: true }), true;
    }

    // Which AI answers: the engine, its model, and the user's key (never sent back).
    if (path === "/api/assistant/settings" && m === "GET") {
      const discovery = listFreeModels();
      const freeList = withEfforts(discovery.status === "discovered"
        ? discovery.list.map((id) => ({ id, name: id.replace(/^opencode\//, ""), source: "discovered" }))
        : models.map((id) => ({ id, name: id.replace(/^opencode\//, ""), source: "configured" })), "free");
      const claude = await claudeModelsFor(t);
      const cfg = settings.view(t);
      return send(res, 200, { ...cfg, engines: engineEntries(cfg).map((e) => e.auth === "signin" ? { ...e, signed_in: e.id === "claude" ? !!cfg.has_key.claude : signedIn(t, e.id), ready: existsSync(e.id === "claude" ? claudeBin : e.id === "codex" ? codexBin : agyBin) } : e), claude_models: claude.models, claude_model_source: claude.source, free_models: freeList, free_model_discovery: { status: discovery.status, configured: models }, presets: OPENAI_PRESETS, claude_ready: existsSync(claudeBin) }), true;
    }
    if (path === "/api/assistant/settings" && (m === "PUT" || m === "POST")) {
      const b = await readJson(req);
      const engine = String(b.engine || settings.view(t).engine);
      if (!ENGINES.some((e) => e.id === engine)) return send(res, 400, { error: "unknown engine" }), true;
      const base_url = engine === "openai" ? apiUrl(b.base_url ?? settings.view(t).base_url) : undefined;
      // https only, so the server can't be pointed at its own local services (tests run a local fake).
      if (base_url && !/^https:\/\/[^\s/]+/.test(base_url) && !(process.env.HOURGLASS_TEST_HTTP_API === "1" && /^http:\/\/127\.0\.0\.1:\d+/.test(base_url))) return send(res, 400, { error: "The API address must start with https://" }), true;
      const key = b.key !== undefined ? String(b.key || "").trim() : undefined;
      if (engine === "claude" && key) {
        try { checkClaudeToken(key); }
        catch (e) { return send(res, 400, { error: e.message }), true; }
      }
      if (key) {
        try { await checkKey({ engine, key, base_url: base_url ?? settings.view(t).base_url }); }
        catch (e) {
          const normalized = normalizeEngineError(e, { provider: engine === "openai" && isDeepSeekBaseUrl(base_url ?? settings.view(t).base_url) ? "deepseek" : engine, timeZone: timeZoneOf(t) });
          log(`assistant (${t.email || "owner"}, ${engine} key check): ${e.message}`);
          return send(res, 400, { error: normalized.message, error_kind: normalized.kind }), true;
        }
      }
      const model = b.model !== undefined ? String(b.model || "").trim() : undefined;
      const discovery = listFreeModels();
      const availableFreeModels = discovery.status === "discovered" ? discovery.list : models;
      if (model && engine === "free" && !availableFreeModels.includes(model)) return send(res, 400, { error: "That free model isn't available." }), true;
      if (model && (engine === "anthropic" || engine === "claude")) {
        const cfg = settings.get(t);
        if (key && engine === "anthropic") cfg.keys.anthropic = key;
        const available = await claudeModelsFor(t, cfg);
        if (!available.models.some((x) => x.id === model)) return send(res, 400, { error: "Unknown Claude model." }), true;
      }
      // A newly connected API must be usable immediately, before opening the model picker.
      let selectedModel = model;
      if (engine === "openai" && model === undefined && !settings.view(t).models[settings.keySlot(engine, base_url)]) {
        const apiKey = key || settings.get(t).keys[settings.keySlot(engine, base_url)];
        if (apiKey) {
          try { selectedModel = (await listOpenAIModels({ key: apiKey, base_url }))[0]?.id; }
          catch (e) { return send(res, 400, { error: "Could not load this API's models. Try saving again." }), true; }
        }
      }
      // The effort is kept per engine+model; a model that cannot take one refuses it.
      let effort;
      if (b.effort !== undefined) {
        effort = b.effort === null || b.effort === "" ? null : String(b.effort);
        const supported = effortsFor(engine, selectedModel ?? model ?? settings.view(t).model ?? "", base_url ?? settings.view(t).base_url);
        if (effort !== null && !supported.includes(effort)) {
          return send(res, 400, { error: supported.length ? `effort must be one of ${supported.join(", ")}` : "This model does not take an effort setting." }), true;
        }
      }
      return send(res, 200, settings.save(t, { engine, model: selectedModel, base_url, key, effort })), true;
    }
    // Sign in with ChatGPT (Codex) or Google (Antigravity): the same routes as Claude's.
    const cliRoute = path.match(/^\/api\/assistant\/(codex|agy)\/(login|logout)(?:\/(status|code|cancel))?$/);
    if (cliRoute) {
      const login = cliLogins[cliRoute[1]];
      const [, engineId, verb, sub] = cliRoute;
      if (verb === "logout" && m === "POST") { login.signOut(t); return send(res, 200, { ok: true }), true; }
      if (!sub && m === "POST") {
        try { const r = await login.start(t); log(`${engineId} login (${t.email || "owner"}): sign-in link ready`); return send(res, 200, r), true; }
        catch (e) { return send(res, 502, { error: e.message }), true; }
      }
      if (sub === "status" && m === "GET") return send(res, 200, login.status(t)), true;
      if (sub === "cancel" && m === "POST") { login.cancel(t); return send(res, 200, { ok: true }), true; }
      if (sub === "code" && m === "POST") {
        const b = await readJson(req);
        const done = login.exchange(t, b.code).then(() => settings.save(t, { engine: engineId }));
        if (b.async) { done.catch(() => {}); return send(res, 202, { ok: true }), true; }
        try { await done; return send(res, 200, { ok: true, ...settings.view(t) }), true; }
        catch (e) { return send(res, 400, { error: e.message }), true; }
      }
    }
    // Sign in with Claude in the browser: the server runs Claude Code's own sign-in
    // (`claude setup-token`), the app opens its link, the user signs in on claude.com
    // and pastes back the code it shows; the token that comes out is saved like a pasted one.
    if (path === "/api/assistant/claude/login" && m === "POST") {
      try { const url = await claudeLogin.start(t); log(`claude login (${t.email || "owner"}): sign-in link ready`); return send(res, 200, { url }), true; }
      catch (e) { return send(res, 400, { error: e.message }), true; }
    }
    if (path === "/api/assistant/claude/login/status" && m === "GET") {
      return send(res, 200, claudeLogin.status(t)), true;
    }
    if (path === "/api/assistant/claude/login/code" && m === "POST") {
      const b = await readJson(req);
      const pasted = detectClaudeLoginPaste(b.code);
      const asyncMode = b.async === true;
      const saveToken = async (token) => {
        const lstatus = claudeLogin.status(t);
        if (lstatus.state !== "checking") throw new Error("Sign-in was cancelled or expired. Start again.");
        log(`claude login (${t.email || "owner"}): checking subscription ${redactClaudeSecrets(token)}`);
        await checkClaudeTokenAsync(token);
        settings.save(t, { engine: "claude", key: token });
        claudeLogin.connected(t);
      };
      const run = async () => {
        try {
          let token;
          if (pasted.kind === "token") {
            log(`claude login (${t.email || "owner"}): checking pasted token ${redactClaudeSecrets(pasted.value)}`);
            // A direct token creates a status session without launching a pty.
            claudeLogin.beginChecking(t);
            token = pasted.value;
          } else if (pasted.kind === "code") token = await claudeLogin.exchange(t, pasted.value);
          else throw new Error("Paste a code from claude.com, its callback URL, or an sk-ant-oat token.");
          await saveToken(token);
        } catch (e) { claudeLogin.fail(t, e); throw e; }
      };
      if (asyncMode) {
        run().catch(() => {});
        return send(res, 202, { state: "connecting" }), true;
      }
      try { await run(); return send(res, 200, settings.view(t)), true; }
      catch (e) { return send(res, 400, { error: e.message }), true; }
    }
    if (path === "/api/assistant/claude/login/cancel" && m === "POST") {
      claudeLogin.cancel(t);
      return send(res, 200, { ok: true }), true;
    }

    // The models an OpenAI-compatible API offers with the saved (or given) key.
    if (path === "/api/assistant/models" && m === "GET") {
      const u = new URL(req.url, "http://x");
      const engine = u.searchParams.get("engine") || settings.view(t).engine;
      if (!u.searchParams.has("base_url") && engine === "free") {
        const discovery = listFreeModels();
        return send(res, 200, { models: withEfforts((discovery.status === "discovered" ? discovery.list : models).map((id) => ({ id, name: id.replace(/^opencode\//, "") })), "free") }), true;
      }
      if (!u.searchParams.has("base_url") && (engine === "claude" || engine === "anthropic")) return send(res, 200, await claudeModelsFor(t)), true;
      if (engine === "codex") { const list = codexModels(); return send(res, 200, list.length ? { models: list } : { models: [], error: "Codex didn't list its models. Try again in a moment." }), true; }
      if (engine === "agy") { const list = agyModels(t); return send(res, 200, list.length ? { models: list } : { models: [], error: "Sign in with Google first." }), true; }
      if (engine === "opencode_go") { const list = goModels(); return send(res, 200, list.length ? { models: list.map((id) => ({ id, name: id.replace(/^opencode-go\//, ""), note: "", efforts: [] })) } : { models: [], error: "OpenCode Go's models couldn't be listed. Try again in a moment." }), true; }
      const base_url = (u.searchParams.get("base_url") || settings.view(t).base_url || OPENAI_PRESETS[0].base_url).replace(/\/+$/, "");
      const key = settings.get(t).keys[settings.keySlot("openai", base_url)];
      if (!key) return send(res, 200, { models: [], error: "Add a key for this API first." }), true;
      try { return send(res, 200, { models: withEfforts(await listOpenAIModels({ key, base_url }), "openai", base_url) }), true; }
      catch (e) {
        const normalized = normalizeEngineError(e, { provider: isDeepSeekBaseUrl(base_url) ? "deepseek" : "openai", timeZone: timeZoneOf(t) });
        log(`assistant (${t.email || "owner"}, openai models): ${e.message}`);
        return send(res, 200, { models: [], error: normalized.message, error_kind: normalized.kind }), true;
      }
    }

    if (path === "/api/assistant/deepseek-pricing" && m === "GET") {
      return send(res, 200, deepSeekPriceState()), true;
    }

    // Tokens and cost per day and per engine, the live context meter, the hourly
    // cap, any limit in force and DeepSeek's peak/off-peak price state.
    if (path === "/api/assistant/usage" && m === "GET") {
      const u = new URL(req.url, "http://x");
      const days = Math.max(1, Math.min(90, Number(u.searchParams.get("days")) || 30));
      const cfg = settings.view(t);
      const chat = running.get(t.email)?.chat || loadChat(t);
      const summary = usageLogFor(t).summary({ days });
      const lastUsage = [...chat.messages].reverse().find((x) => x.usage)?.usage || null;
      return send(res, 200, {
        engine: cfg.engine, engine_name: cfg.engine_name, model: modelName(cfg), effort: cfg.effort || null,
        effort_options: effortsFor(cfg.engine, modelName(cfg), cfg.base_url),
        limits: { messages_per_hour: PER_HOUR, max_running: MAX_RUNNING, max_queued: MAX_QUEUED, plan: cfg.engine === "claude" ? "Claude Pro/Max" : null },
        context: lastUsage ? {
          window: lastUsage.context_window, percent: lastUsage.context_percent,
          input_tokens: lastUsage.input_tokens, output_tokens: lastUsage.output_tokens,
          cache_read_input_tokens: lastUsage.cache_read_input_tokens, cache_creation_input_tokens: lastUsage.cache_creation_input_tokens,
        } : null,
        today: summary.days.at(-1) || null,
        days: summary.days,
        engines: summary.engines,
        totals: summary.totals,
        quota: quotas.get(accountKey(t), cfg.engine),
        quotas: quotas.all(accountKey(t)),
        deepseek: deepSeekPriceState(),
      }), true;
    }

    // Cancel one message that is waiting behind a run.
    const queueRoute = /^\/api\/assistant\/queue\/([A-Za-z0-9_-]+)$/.exec(path);
    if (queueRoute && (m === "DELETE" || m === "POST")) {
      const queue = queueOf(t);
      const index = queue.findIndex((q) => q.id === queueRoute[1]);
      if (index < 0) return send(res, 404, { error: "queued message not found" }), true;
      const [removed] = queue.splice(index, 1);
      if (queue.length) queued.set(accountKey(t), queue); else queued.delete(accountKey(t));
      emit(t, "state", stateOf(t));
      return send(res, 200, { ok: true, cancelled: removed.id }), true;
    }

    // Replay the last assistant turn (the last user message runs again).
    if (path === "/api/assistant/retry" && m === "POST") {
      if (running.has(t.email)) return send(res, 409, { error: "Wait for the current reply to finish." }), true;
      const body = await readJson(req);
      const chat = loadChat(t);
      let at = body.message_id ? chat.messages.findIndex((x) => x.id === body.message_id) : -1;
      if (at < 0) at = chat.messages.map((x) => x.role).lastIndexOf("assistant");
      if (at < 0 || chat.messages[at]?.role !== "assistant") return send(res, 404, { error: "There is no reply to retry." }), true;
      const userAt = chat.messages.slice(0, at).map((x) => x.role).lastIndexOf("user");
      if (userAt < 0) return send(res, 404, { error: "There is no message to retry." }), true;
      const user = chat.messages[userAt];
      const files = attachments(t, (user.files || []).map((f) => f.id));
      chat.messages = chat.messages.slice(0, userAt);
      chat.session = null; chat.steer = [];
      saveChat(t, chat);
      startTurn(t, chat, user.text, files);
      return send(res, 202, { ok: true, retried: user.text }), true;
    }

    // Edit a user message: everything after it is dropped and the new text runs.
    if (path === "/api/assistant/edit" && m === "POST") {
      if (running.has(t.email)) return send(res, 409, { error: "Wait for the current reply to finish." }), true;
      const body = await readJson(req);
      const chat = loadChat(t);
      const text = String(body.text || "").trim();
      if (!text) return send(res, 400, { error: "Write a message first." }), true;
      if (text.length > MAX_TEXT) return send(res, 413, { error: `Keep it under ${MAX_TEXT} characters.` }), true;
      let at = body.message_id ? chat.messages.findIndex((x) => x.id === body.message_id) : -1;
      if (at < 0) at = chat.messages.map((x) => x.role).lastIndexOf("user");
      if (at < 0 || chat.messages[at]?.role !== "user") return send(res, 404, { error: "That message cannot be edited." }), true;
      const old = chat.messages[at];
      const files = attachments(t, body.files !== undefined ? body.files : (old.files || []).map((f) => f.id));
      chat.messages = chat.messages.slice(0, at);
      chat.session = null; chat.steer = [];
      saveChat(t, chat);
      startTurn(t, chat, text, files);
      return send(res, 202, { ok: true }), true;
    }

    // Undo the newest Drive file change an assistant turn made (its previous version).
    if (path === "/api/assistant/undo" && m === "POST") {
      if (running.has(t.email)) return send(res, 409, { error: "Wait for the current reply to finish." }), true;
      const chat = loadChat(t);
      const result = undoLastFile(t, chat);
      if (result.error) return send(res, result.status || 400, { error: result.error }), true;
      saveChat(t, chat);
      return send(res, 200, { ok: true, ...result }), true;
    }

    if (path === "/api/assistant/stop" && m === "POST") {
      stop(t);
      return send(res, 200, { ok: true }), true;
    }

    // A fresh conversation: the history and opencode's session for it are dropped.
    if (path === "/api/assistant/new" && m === "POST") {
      stop(t);
      saveChat(t, { session: null, mode: "auto", messages: [] });
      return send(res, 200, { ok: true }), true;
    }

    return send(res, 404, { error: "not found" }), true;
  }

  if (enabled) log(`assistant: opencode (${models.join(", ")}) via ${runner}, accounts in ${accountsDir}, MCP at ${mcpBase}`);
  else log("assistant: off (set HOURGLASS_ASSISTANT=on to offer it)");
  if (enabled && runner === "systemd" && !sandboxIds) log(`assistant: the ${SANDBOX_USER} user is missing - run server/assistant-setup.sh`);

  return { routes, keyOf, enabled, mcpTool };
}
