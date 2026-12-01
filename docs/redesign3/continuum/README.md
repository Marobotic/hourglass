# Continuum

Time is the organising surface, not a dashboard widget. Classes occupy intervals on a continuous day; alarm instants, focus time and session notes share its coordinate system. A red now line crosses every lane. Opening a note keeps the session in view; the week rotates into a horizontal time grid, and World clock uses parallel 24-hour tracks. On phones the canvas becomes a vertical journal with an in-line session note and an Ask command at the foot. Assistant messages are chronological events rather than bubbles. There is one integrated window bar, with no separate page bar.

## Motion proposal

The now line advances continuously while visible; recentering the day takes 320 ms with cubic-bezier(.2,0,0,1). Opening a session note widens its annotation lane over 240 ms on desktop; phones expand it in place over 200 ms. Week changes pan 24 px in 220 ms. New tool events grow from their timestamp in 160 ms. The composer stays anchored. Reduced motion uses instant position changes and 120 ms opacity only. Hover 120 ms; press 80 ms. Pause motion when hidden. Timings describe the proposed product; these HTML files are still mockups.

## PNGs

- [Now](now.png)
- [Schedule](schedule.png)
- [Notes](notes.png)
- [Assistant](assistant.png)
- [World clock](world.png)
- [Phone / Now](phone-now.png)
- [Phone / Assistant](phone-assistant.png)

Desktop 1440×900; phone 390×844. Both Android and iOS use the same product composition in each concept; status/navigation system markings are illustrative.

## Feature placement

Day/Today is the current and next class, today’s timeline, alarms, reminders and focus timers. Week keeps week/day/month and Attendance. Notes keeps course folders, note selection/grid, WYSIWYG editing, versions and Drive. The time/clock destination keeps Alarms, Reminders, Timers and World clock, with exactly one App time. Search/Jump opens the command palette; New opens creation; Settings and Usage are full pages with Back and Esc (system Back/edge swipe on phones). Those destinations are preserved design requirements, not newly implemented functionality in these studies. The seven requested screens are the scope of this round.

## Data and construction

Seed: windows/tools/demo-seed.mjs. Fixed Monday, 16 November 2026 at 09:37:12 in New York. Algorithms 08:00–10:00; Linear Algebra 10:00–12:00; Thursday lab 14:00–15:00 in Lab B. Reminder added by the displayed assistant is Thu 13:45. Focus timer has 18:42 remaining. Local Noto Sans and JetBrains Mono Nerd Font; Marochy dark tokens; production red #B14242; square corners. Static source only, no app files changed.

Recommended: this direction changes the core product model most decisively. Classes, alarms, timers and reminders become time on one shared surface, with notes attached to the time they belong to.
