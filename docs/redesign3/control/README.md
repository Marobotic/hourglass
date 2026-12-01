# Control

An academic command centre built around workspaces. The live class is a compact status row, the day a queue, and notes, focus timer and Assistant stay visible in adjacent panes. Keyboard paths are explicit and the command search lives in the only window bar. Schedule has a session inspector; Notes has a course tree, word processor and properties; Assistant has history and tool results. JetBrains Mono supports dense scanning, Noto Sans supports actual writing. The phone is a separate compact workspace with a queue, paired time readouts and a command strip, while its Assistant exposes model and effort in the header. This is Marochy construction and palette, not a copied Linear or Raycast skin.

## Motion proposal

Workspace focus moves with a 120 ms colour fade; pane opening translates 8 px in 160 ms, cubic-bezier(.2,0,0,1). Ctrl K opens a 4 px-radius palette with a 120 ms fade/6 px rise; Ctrl J toggles the attached assistant in 180 ms. Tool inspector updates preserve scroll and selection. Queued input shows its state immediately; streaming never rerenders earlier rows. Phone command pages slide 12 px in 160 ms. Reduced motion removes all translation, keeping 80 ms state fades. Hover 120 ms; press 80 ms. Pause motion when hidden. Timings describe the proposed product; these HTML files are still mockups.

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

Choose this for keyboard use and multitasking, accepting a busier first impression.
