# Folio

A quiet academic folio. Navigation rests at the foot of the window, leaving the top for the work itself. Now uses a date spine, a central day and a notebook margin; notes become a generous reading surface, and Assistant places its source material in a margin. The mono date and restrained headings frame Noto Sans prose. On phones the date spine folds into a compact masthead above the same content and bottom navigation.

## Motion proposal

The bottom navigation marker glides in 240 ms, cubic-bezier(.34,1.4,.64,1). Pages fade through in 200 ms, with a 6 px upward drift. Opening a note expands the writing column in 220 ms. Source links reveal in 160 ms; streaming text grows in place. Menus fade in 120 ms; the alarm scrim fades in 160 ms. All timings are proposed, not implemented in these stills. Hover colours: 120 ms; press: 80 ms. Reduced motion removes translations, pulses and digit rolls; background/minimised windows pause live animation. On Android and iOS, Back/edge swipe and Esc on desktop return to the previous full page; settings and usage never open in a narrow sheet.

## Screens

Required: [Now](now.png), [Schedule](schedule.png), [Notes with editor](notes.png), [Assistant mid-reply](assistant.png), [Phone Now](phone-now.png), [Phone Assistant](phone-assistant.png).

Supporting full-window studies: [notes-grid](notes-grid.png), [drive](drive.png), [alarms](alarms.png), [reminders](reminders.png), [timers](timers.png), [world](world.png), [attendance](attendance.png), [settings](settings.png), [ring](ring.png), [palette](palette.png), [new](new.png). [All supporting screens](supporting.png).

Open any matching HTML file to explore static links. Both phone stills represent the shared Android/iOS product layout at 390×844, with safe-area space; the thin system navigation line is illustrative. No live data or actions are wired. The note is WYSIWYG, with course folders and a separate note grid. World clock has exactly one App time. New and command palette preserve all creation/jump paths. Demo source: windows/tools/demo-seed.mjs; frozen Monday 16 November 2026, 09:37 in New York. Supporting reminder/file names extend those same seeded subjects. No app source has changed.
