# Hourglass 0.5: what the apps build against

The server side is written alongside the apps. Build against this contract, not
against whatever the server returns today.

## 1. The room stands out

Maro reads one thing on the way to uni: the room (e.g. `B729`). Wherever a
session is shown, its room (`location` of the occurrence: the event's, or else
its course's) is its own element, never a piece of a " · "-joined meta line:

- Now page hero / current-or-next session card: the room large (about the size of
  the session title or bigger), bold, monospace/tabular digits, on a solid fill
  of the course colour (or the accent) with readable text, square corners (no
  border-radius: Marochy look), with a small "ROOM" caption. Nothing else on the
  card competes with it.
- Smaller places (today's timeline, "next" rows, upcoming tiles, schedule
  blocks, the session sheet/detail): a compact room tag, bold, same fill, square.
- No room: show nothing (no empty tag).
- Lecture alarm text ("Algorithms in 10 min") gets the room: "Algorithms in 10 min · B729"
  (the server and the shared JS core already do this through alarmLabel).

## 2. Alarm and reminder skip rules

Rows of `alarms` and `reminders` get two new fields (synced like any other column):

```json
"skips": [{ "from": "2026-12-01", "to": "2026-12-01" }, { "from": "2026-12-14", "to": "2026-12-20" }],
"until": "2027-01-31"
```

- `skips`: date ranges, inclusive, `YYYY-MM-DD` in the app's home time zone. An
  alarm does not ring (a reminder does not show) on any date inside one. Default `[]`.
- `until`: last date it rings/shows, inclusive; `null` = forever.
- Missing fields (older rows) mean `[]` / `null`.
- The next ring is the first ring of the alarm's normal schedule whose local date
  is outside every skip and not after `until` (the shared JS core: `core/alarms.js`
  `nextAlarmTime`). Platforms that schedule rings themselves (iOS AlarmKit / local
  notifications) must apply the same rule: never schedule a ring on a skipped date or
  after `until`. A repeating alarm with skips must therefore be scheduled as
  individual dated rings (as far ahead as the platform's scheduler already looks)
  rather than as one OS-level repeating alarm, whenever it has any skip or until.
- The old one-ring skip (`ring_stop:<alarm id>` pref, `skip_alarm` tool) keeps working too.

REST (same as the AI tools; `POST /api/actions/<name>` with the usual bearer):

- `skip_alarms {alarm_ids?: [id], all?: bool, from: date, to?: date, undo?: bool}` →
  `{changed: [{id, label, skips}]}`. undo removes the skip ranges that overlap from..to.
- `skip_reminders {reminder_ids?, all?, from, to?, undo?}` → same shape.
- `set_alarm` also takes `skips` (replaces the list) and `until` (date or null).
- `add_reminder` / `update_reminder` also take `skips` and `until`.
- `list_alarms` items carry `skips`, `until`, and `next_at` already honours them.

App UI:

- Alarms list: under an alarm, a short line for its rules, e.g. "Skips today", "Skips 14–20 Dec",
  "Until 31 Jan". Each skip can be removed (× on it, or in the alarm's editor).
- Alarms page: a "Skip today" action that skips every enabled alarm for today's
  date (`skip_alarms {all: true, from: today}`); when today is already skipped it
  becomes "Undo skip" (`undo: true`).
- Alarm editor: a "Skip dates" section (add a from/to range; list with remove) and "Ends on" (until).
- Reminders: show the same rule line; editing is optional (the AI can do it).

## 3. AI engines

`GET /api/assistant/settings` → `engines` items now look like:

```json
{ "id": "codex", "name": "ChatGPT subscription", "note": "...", "auth": "signin", "signed_in": false }
{ "id": "agy", "name": "Google Antigravity", "note": "...", "auth": "signin", "signed_in": true }
{ "id": "opencode_go", "name": "OpenCode Go", "note": "...", "auth": "key", "key_url": "https://opencode.ai/auth", "key_placeholder": "OpenCode Go API key" }
{ "id": "openai", "base_url": "https://api.deepseek.com", "name": "DeepSeek", "auth": "key", "key_url": "https://platform.deepseek.com/api_keys" }
{ "id": "free", "auth": "none" } , { "id": "claude", "auth": "signin" }, { "id": "anthropic", "auth": "key" }
```

Engine ids: `free`, `claude` (Claude Pro/Max), `codex` (ChatGPT Plus/Pro via Codex),
`agy` (Google AI plan via Antigravity), `anthropic` (key), `opencode_go` (key),
`openai` (OpenAI-compatible key: OpenAI, OpenRouter, Gemini, Groq, DeepSeek, custom).

Drive the settings UI from these fields instead of hard-coded ids:

- `auth: "key"` → API key field (+ "Get a key" link from `key_url`), save with
  `PUT /api/assistant/settings {engine, key, base_url?}` as today.
- `auth: "signin"` → a "Sign in" button using the generic sign-in endpoints below
  (Claude already uses them under `/api/assistant/claude/...`; generalise that code
  to any engine id). `signed_in: true` → show "Connected" and a "Sign in again" button.
- `auth: "none"` → nothing to fill in.

Sign-in, for any engine id `<id>` with `auth: "signin"`:

- `POST /api/assistant/<id>/login` → `{ url, code? }`. Open `url` in the browser.
  If `code` is present it is a device code: show it big with a copy button
  ("Enter this code on the page"); the app then just polls status. If there is no
  `code`, show a field to paste the code/URL the page gives back, and send it with
  `POST /api/assistant/<id>/login/code {code, async: true}`.
- `GET /api/assistant/<id>/login/status` → `{state, message}`; state is one of
  `waiting_code`, `waiting_device`, `connecting`, `checking`, `connected`, `error`.
  Poll every 2 s until `connected` or `error`; on connected reload settings.
- `POST /api/assistant/<id>/login/cancel` when the sheet is closed early.

Models for any engine: `GET /api/assistant/models?engine=<id>` (plus `&base_url=` for
`openai`) → `{models: [{id, name, note?, efforts: ["low","medium","high"] | []}], error?}`.
Use this for every engine except where the existing code already has a list.

Engine labels in the chat header: use `engine_name` from settings for any engine.

## 4. No more instant replies

The server no longer answers anything without the model (quick.js is gone). Messages
never come back with `quick: true`; any special UI for quick replies can be removed.
