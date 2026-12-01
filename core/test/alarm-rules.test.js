// Skips and until on alarms and reminders: "no alarms today", "every week
// except that one", "until the end of term".
import { test } from "node:test";
import assert from "node:assert/strict";
import { alarmLabel, mergeSkips, nextAlarm, normalize, reminderState, removeSkipRange, skippedOn, zonedToEpoch } from "../index.js";

const TZ = "Africa/Cairo";
const at = (d, t) => zonedToEpoch(d, t, TZ);
const lecture = normalize("events", { id: "e1", course_id: "c1", kind: "lecture", location: "B729", start_date: "2026-11-02", start_time: "08:30", end_time: "10:30", repeat: { freq: "weekly", days: [1] } });
const course = normalize("courses", { id: "c1", name: "Typography" });
const data = (alarms) => ({ events: [lecture], courses: [course], alarms, timers: [], prefs: [] });

test("a daily alarm passes over skipped dates and stops after until", () => {
  const a = normalize("alarms", { id: "a", label: "Wake", time: "07:00", days: [], skips: [{ from: "2026-12-01", to: "2026-12-01" }, { from: "2026-12-03", to: "2026-12-09" }], until: "2026-12-20" });
  const d = data([a]);
  assert.equal(nextAlarm(a, d, at("2026-12-01", "00:00"), TZ), at("2026-12-02", "07:00"));
  assert.equal(nextAlarm(a, d, at("2026-12-02", "08:00"), TZ), at("2026-12-10", "07:00"));
  assert.equal(nextAlarm(a, d, at("2026-12-20", "08:00"), TZ), null);
});

test("a weekly alarm skips one whole week, even a long way ahead", () => {
  const a = normalize("alarms", { id: "a", time: "07:00", days: [1], skips: [{ from: "2026-11-30", to: "2027-01-10" }] });
  assert.equal(nextAlarm(a, data([a]), at("2026-11-29", "12:00"), TZ), at("2027-01-11", "07:00"));
});

test("a lecture alarm skips the skipped lecture and names the room", () => {
  const a = normalize("alarms", { id: "a", label: "Alarm", lead_event_id: "e1", lead_minutes: 30, skips: [{ from: "2026-11-30", to: "2026-12-06" }] });
  assert.equal(nextAlarm(a, data([a]), at("2026-11-29", "12:00"), TZ), at("2026-12-07", "08:00"));
  assert.equal(alarmLabel(a, data([a])), "Typography in 30 min · B729");
});

test("a one-off alarm on a skipped date does not ring", () => {
  const a = normalize("alarms", { id: "a", time: "07:00", date: "2026-12-01", skips: [{ from: "2026-12-01", to: "2026-12-01" }] });
  assert.equal(nextAlarm(a, data([a]), at("2026-11-30", "12:00"), TZ), null);
});

test("reminders: skipped occurrences and until", () => {
  const r = normalize("reminders", { id: "r", label: "Gym", time: "18:00", days: [1, 2, 3, 4, 5, 6, 7], done_at: at("2026-12-01", "00:00"), skips: [{ from: "2026-12-01", to: "2026-12-02" }] });
  const s = reminderState(r, at("2026-12-01", "19:00"), TZ);
  assert.equal(s.overdue, false);
  assert.equal(s.due_at, at("2026-12-03", "18:00"));
  const once = normalize("reminders", { id: "o", label: "Call", time: "18:00", date: "2026-12-01", until: "2026-11-30" });
  assert.equal(reminderState(once, at("2026-12-01", "19:00"), TZ).due_at, null);
});

test("skip lists merge and split", () => {
  assert.deepEqual(mergeSkips([{ from: "2026-12-05", to: "2026-12-06" }, { from: "2026-12-01", to: "2026-12-04" }, { from: "2026-12-10" }]), [{ from: "2026-12-01", to: "2026-12-06" }, { from: "2026-12-10", to: "2026-12-10" }]);
  assert.deepEqual(removeSkipRange([{ from: "2026-12-01", to: "2026-12-10" }], "2026-12-04", "2026-12-05"), [{ from: "2026-12-01", to: "2026-12-03" }, { from: "2026-12-06", to: "2026-12-10" }]);
  assert.equal(skippedOn({ skips: [{ from: "2026-12-01", to: "2026-12-03" }] }, "2026-12-02"), true);
  assert.equal(skippedOn({ until: "2026-12-01" }, "2026-12-02"), true);
  assert.equal(skippedOn({}, "2026-12-02"), false);
});
