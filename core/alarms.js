import { addDays, localParts, weekday, zonedToEpoch } from "./dates.js";
import { expand } from "./recurrence.js";

const HORIZON_DAYS = 14;

// Give default-labelled class alarms enough context when they ring or appear in a list.
export function alarmLabel(alarm, data) {
  if (alarm.label && alarm.label !== "Alarm") return alarm.label;
  if (!alarm.lead_event_id && !alarm.lead_course_id) return alarm.label || "Alarm";
  const event = data.events.find((e) => e.id === alarm.lead_event_id && !e.deleted);
  const course = data.courses.find((c) => c.id === (alarm.lead_course_id || event?.course_id) && !c.deleted);
  const room = event?.location || course?.location || data.events.find((e) => !e.deleted && e.course_id === course?.id && e.location)?.location;
  return `${course?.name || event?.title || "Class"} in ${alarm.lead_minutes ?? 10} min${room ? ` · ${room}` : ""}`;
}

// The one occurrence of an alarm that was stopped for the whole account, from
// the synced "ring_stop:<alarm id>" pref: { at, action, device, ts, skipped? }.
// action "dismissed" or "snoozed" after it rang; a skip ("skip my alarm today",
// see Service.skipAlarm) is a dismissal written before the ring, with skipped:
// true, so apps that predate skips already refuse to ring it.
export const ringStopKey = (id) => `ring_stop:${id}`;
export function parseRingStop(value) {
  try {
    const v = typeof value === "string" ? JSON.parse(value) : value;
    return v && Number.isFinite(Number(v.at)) ? { ...v, at: Number(v.at) } : null;
  } catch {
    return null;
  }
}
export function ringStopOf(data, id) {
  const row = (data.prefs ?? []).find((p) => p.id === ringStopKey(id) && !p.deleted);
  return row ? parseRingStop(row.value) : null;
}

// Next instant (ms) an alarm rings after fromMs, or null. An occurrence stopped
// for the account (skipped ahead of time, or already dismissed) is passed over.
export function nextAlarm(alarm, data, fromMs, tz) {
  const t = nextAlarmTime(alarm, data, fromMs, tz);
  if (t === null) return null;
  const stop = ringStopOf(data, alarm.id);
  return stop && stop.at === t ? nextAlarmTime(alarm, data, t, tz) : t;
}

// --- exceptions: skips and until ---------------------------------------------
//
// An alarm or reminder row may carry skips: [{from, to}] (dates, inclusive,
// in the app's zone) and until (its last date). It does not ring or show on a
// skipped date, nor after until. Rows from before these columns have neither.
export function skipsOf(row) {
  return (Array.isArray(row?.skips) ? row.skips : [])
    .filter((k) => k && typeof k.from === "string")
    .map((k) => ({ from: k.from, to: typeof k.to === "string" && k.to >= k.from ? k.to : k.from }));
}
export function skippedOn(row, date) {
  if (row?.until && date > row.until) return true;
  return skipsOf(row).some((k) => date >= k.from && date <= k.to);
}
// Merge overlapping or touching ranges, sorted; ranges wholly before `keepFrom` are dropped.
export function mergeSkips(skips, keepFrom = null) {
  const sorted = skipsOf({ skips }).sort((a, b) => a.from.localeCompare(b.from));
  const out = [];
  for (const k of sorted) {
    const last = out[out.length - 1];
    if (last && k.from <= addDays(last.to, 1)) { if (k.to > last.to) last.to = k.to; }
    else out.push({ ...k });
  }
  return keepFrom ? out.filter((k) => k.to >= keepFrom) : out;
}
// Take [from, to] out of a skip list, splitting ranges that straddle it.
export function removeSkipRange(skips, from, to) {
  const out = [];
  for (const k of skipsOf({ skips })) {
    if (k.to < from || k.from > to) { out.push(k); continue; }
    if (k.from < from) out.push({ from: k.from, to: addDays(from, -1) });
    if (k.to > to) out.push({ from: addDays(to, 1), to: k.to });
  }
  return mergeSkips(out);
}
// How far ahead to look for a ring: past every skip and a week more.
function horizonDays(row, today, base) {
  let last = today;
  for (const k of skipsOf(row)) if (k.to > last) last = k.to;
  const extra = last > today ? Math.round((Date.parse(last) - Date.parse(today)) / 86400000) : 0;
  return Math.min(base + extra, 800);
}

// The alarm's own schedule, whatever was dismissed or skipped once; its skips
// and until are part of the schedule.
export function nextAlarmTime(alarm, data, fromMs, tz) {
  if (alarm.deleted || !alarm.enabled) return null;
  const today = localParts(fromMs, tz).date;
  if (alarm.until && alarm.until < today) return null;
  const ok = (t) => !skippedOn(alarm, localParts(t, tz).date);

  if (alarm.lead_event_id || alarm.lead_course_id) {
    const evs = data.events.filter((e) => !e.deleted && (alarm.lead_event_id ? e.id === alarm.lead_event_id : e.course_id === alarm.lead_course_id));
    if (!evs.length) return null;
    const courses = new Map(data.courses.filter((c) => !c.deleted).map((c) => [c.id, c]));
    const lead = (alarm.lead_minutes ?? 10) * 60000;
    const occ = expand(evs, courses, today, addDays(today, horizonDays(alarm, today, HORIZON_DAYS)), tz);
    return occ.map((o) => o.start_ms - lead).find((t) => t > fromMs && ok(t)) ?? null;
  }

  if (!alarm.time) return null;
  if (alarm.date) {
    const t = zonedToEpoch(alarm.date, alarm.time, tz);
    return t > fromMs && ok(t) ? t : null;
  }
  const days = alarm.days ?? [];
  const horizon = horizonDays(alarm, today, 7);
  for (let i = 0; i <= horizon; i++) {
    const d = addDays(today, i);
    if (alarm.until && d > alarm.until) return null;
    if (days.length && !days.includes(weekday(d))) continue;
    if (skippedOn(alarm, d)) continue;
    const t = zonedToEpoch(d, alarm.time, tz);
    if (t > fromMs) return t;
  }
  return null;
}

// Everything due to ring in (fromMs, toMs]: alarms and running timers.
// What a timer becomes when it rings: a saved one waits to be started again.
export const finishedTimer = (t) => (t.persistent ? { state: "idle", ends_at: null, remaining_s: null, start_at: null } : { state: "done" });

export function dueBetween(data, fromMs, toMs, tz) {
  const out = [];
  for (const a of data.alarms ?? []) {
    const t = nextAlarm(a, data, fromMs, tz);
    if (t !== null && t <= toMs) out.push({ kind: "alarm", id: a.id, at: t, label: alarmLabel(a, data) });
  }
  for (const t of data.timers ?? []) {
    if (t.deleted || t.state !== "running" || !t.ends_at) continue;
    if (t.ends_at > fromMs && t.ends_at <= toMs) out.push({ kind: "timer", id: t.id, at: t.ends_at, label: t.label || "Timer" });
  }
  return out.sort((a, b) => a.at - b.at);
}

// A one-off alarm is spent once it has rung.
export const isOneOff = (alarm) => !alarm.days?.length && !alarm.lead_event_id && !alarm.lead_course_id;
export const isSpent = (alarm, data, fromMs, tz) => isOneOff(alarm) && nextAlarm(alarm, data, fromMs, tz) === null;

// The alarm's first ring on `date` (YYYY-MM-DD in tz) that is still to come
// after nowMs, from its own schedule, or null.
export function alarmRingOn(alarm, data, date, nowMs, tz) {
  const start = zonedToEpoch(date, "00:00", tz);
  const end = zonedToEpoch(addDays(date, 1), "00:00", tz);
  const t = nextAlarmTime(alarm, data, Math.max(nowMs, start - 1), tz);
  return t !== null && t < end ? t : null;
}

// Why one ring of an alarm (or a timer, which has no alarm row) must not ring,
// nor come back as a snooze, on any device, or null:
//  - that occurrence was dismissed, snoozed or skipped for the account (stop);
//  - the alarm was deleted;
//  - the alarm was turned off. A one-off alarm turns itself off as it rings,
//    so for one of those "off" is not a reason (its snooze must still work).
// The result has the shape of a stop: { at, action, device, ts?, skipped?, reason? }.
export function ringStopped(alarm, stop, at) {
  if (stop && stop.at === Number(at)) return stop;
  if (!alarm) return null;
  if (alarm.deleted) return { at: Number(at), action: "dismissed", device: "Hourglass", reason: "deleted" };
  if (!alarm.enabled && !isOneOff(alarm)) return { at: Number(at), action: "dismissed", device: "Hourglass", reason: "off" };
  return null;
}

// --- reminders --------------------------------------------------------------
//
// A reminder shows once at its time, then waits (overdue) until it is done,
// like a to-do. A repeating one is pending from each time until done; its
// done_at says up to when everything is handled. A snooze moves when it shows.
//   { due_at: when it shows (next, or now-ish for an overdue snooze), next_at,
//     occurrence: the time it is about, overdue, done, repeats }
export function reminderState(r, nowMs, tz) {
  const days = r.days ?? [];
  const snooze = r.snooze_at ?? 0;
  if (!days.length) {
    // A one-off on a skipped date (or after until) does not show at all.
    const at = r.date && r.time && !skippedOn(r, r.date) ? zonedToEpoch(r.date, r.time, tz) : null;
    const done = r.done_at != null;
    const due = done || at === null ? null : Math.max(at, snooze);
    return { due_at: due, next_at: due, occurrence: at, overdue: !done && at !== null && at <= nowMs, done, repeats: false };
  }
  const today = localParts(nowMs, tz).date;
  let last = null;
  let upcoming = null;
  const ahead = horizonDays(r, today, 8);
  for (let i = -8; i <= ahead; i++) {
    const d = addDays(today, i);
    if (!days.includes(weekday(d)) || skippedOn(r, d)) continue;
    if (i > 0 && upcoming !== null) break;
    const t = zonedToEpoch(d, r.time, tz);
    if (t <= nowMs) last = t;
    else if (upcoming === null) upcoming = t;
  }
  const pending = last !== null && last > (r.done_at ?? 0) ? last : null;
  const due = pending !== null ? Math.max(pending, snooze) : upcoming;
  return { due_at: due, next_at: due, occurrence: pending ?? upcoming, overdue: pending !== null, done: false, repeats: true };
}

// Reminders that show in (fromMs, toMs].
export function remindersDue(data, fromMs, toMs, tz) {
  const out = [];
  for (const r of data.reminders ?? []) {
    if (r.deleted) continue;
    const s = reminderState(r, toMs, tz);
    if (s.due_at !== null && s.due_at > fromMs && s.due_at <= toMs) out.push({ kind: "reminder", id: r.id, at: s.due_at, label: r.label || "Reminder" });
  }
  return out.sort((a, b) => a.at - b.at);
}
