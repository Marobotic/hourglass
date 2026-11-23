# Still

A calm study companion: one focal thing, then what follows. Noto Sans carries content and navigation; JetBrains Mono is reserved for times, numbers and formulae. The live class is a large typographic statement with a remaining-minute numeral, not a bordered card. Notes are a reading and writing surface, Assistant is an editorial answer, and World clock gives the app-time city visual priority. There are almost no boxes or rules. The phone is its own compact reading layout with Today/Ask navigation and a quiet baseline composer. This intentionally applies the round-2 request for proportional typography over the old mono-everywhere restriction while retaining the Marochy colour, type families, spacing and square controls.

## Motion proposal

Page changes dissolve over 220 ms using cubic-bezier(.2,0,0,1), with no stagger. The current subject changes by a 160 ms crossfade, while only the changing minute numeral rolls 4 px in 180 ms. The note toolbar appears on focus over 140 ms. Tool confirmations fade into the transcript in 180 ms; text streams in place. The mobile Index opens as a full page and returns via Back/edge swipe. Reduced motion removes numeral translation and uses 100 ms fades. Hover 120 ms; press 80 ms. Pause motion when hidden. Timings describe the proposed product; these HTML files are still mockups.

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

Choose this if composure and sustained reading matter more than seeing every tool at once.
