# Meridian

A day planner with a horizontal horizon. Top navigation leaves the full width for the week; Now balances the current class against what comes next, then puts notes and running time beneath. Hierarchy comes from a single large clock and generous separation rather than a large hero card. The phone folds the same reading order into a single column, with the same class controls and five destinations.

## Motion proposal

The red navigation underline travels in 220 ms, cubic-bezier(.2,0,0,1). Pages crossfade with a 4 px rise in 180 ms. The week moves sideways in 220 ms. Live progress eases over 600 ms; only the live label breathes at 2.4 s. The composer stays anchored while replies stream. Menus fade/translate 8 px in 140 ms; ringing enters in 160 ms. All timings are proposed, not implemented in these stills. Hover colours: 120 ms; press: 80 ms. Reduced motion removes translations, pulses and digit rolls; background/minimised windows pause live animation. On Android and iOS, Back/edge swipe and Esc on desktop return to the previous full page; settings and usage never open in a narrow sheet.

## Screens

Required: [Now](now.png), [Schedule](schedule.png), [Notes with editor](notes.png), [Assistant mid-reply](assistant.png), [Phone Now](phone-now.png), [Phone Assistant](phone-assistant.png).

Supporting full-window studies: [notes-grid](notes-grid.png), [drive](drive.png), [alarms](alarms.png), [reminders](reminders.png), [timers](timers.png), [world](world.png), [attendance](attendance.png), [settings](settings.png), [ring](ring.png), [palette](palette.png), [new](new.png). [All supporting screens](supporting.png).

Open any matching HTML file to explore static links. Both phone stills represent the shared Android/iOS product layout at 390×844, with safe-area space; the thin system navigation line is illustrative. No live data or actions are wired. The note is WYSIWYG, with course folders and a separate note grid. World clock has exactly one App time. New and command palette preserve all creation/jump paths. Demo source: windows/tools/demo-seed.mjs; frozen Monday 16 November 2026, 09:37 in New York. Supporting reminder/file names extend those same seeded subjects. No app source has changed.
