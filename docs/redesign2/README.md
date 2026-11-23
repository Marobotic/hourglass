# Hourglass: three new directions

Static design studies only. No app code changed. [Overview](overview.png) compares all 18 requested screens. All desktop PNGs are 1440×900, phones 390×844.

- [Meridian](meridian/README.md): horizontal navigation, generous day planning.
- [Index](index/README.md): compact rail and contextual workspaces.
- [Folio](folio/README.md): bottom navigation, date spine and notebook margins.

Each folder contains all required PNGs and static HTML, plus full-window supporting studies for Drive, Alarms, Reminders, Timers, World clock, Attendance, Settings, the note grid, ringing overlay, command palette and New menu. Settings and Attendance are full pages with Back; HTML is a still, so Esc/gesture behaviour is specified rather than implemented. Android/iOS share the same product layout.

JetBrains Mono Nerd Font and Noto Sans are loaded locally. Fonts come from the existing app and the upstream Noto project respectively (SIL Open Font License); see assets/OFL-*.txt. Colours, type, controls and square corners follow the Marochy theme with production red #B14242. No purple.

## Rendering

All generation, Edge rendering and visual checks run on MaroLaptop in C:\build\hourglass-mockups. Copy this folder there, run node generate.mjs then node render.mjs. The source generator writes only these design files. Render with the included headless Edge CDP driver; it waits for local fonts and records overflow/font checks in render-audit.json. No npm, builds, installs or Python. The laptop work folder is removed after copying results home.

## Recommendation

Meridian is the strongest starting point: its hierarchy answers what is happening, what is next and what to open with the least navigation. It also gives a seven-day schedule enough width and translates directly to a phone. Index suits heavy multitasking; Folio is the strongest alternative if writing and reading should define Hourglass.
