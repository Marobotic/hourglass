# Hourglass / round 2

Three distinct product models, not variations of one shell. [Contact sheet](overview.png).

- [Continuum](continuum/README.md): the day is a time canvas; session notes attach to intervals.
- [Still](still/README.md): a calm study companion with proportional typography and almost no containers.
- [Control](control/README.md): a compact workspace with queues, split panes and an attached assistant.

Each folder has now.png, schedule.png, notes.png, assistant.png, world.png, phone-now.png and phone-assistant.png, with matching static HTML. Each README explains the product idea, motion and feature placement. All 21 screens use realistic demo data, dark Marochy tokens, local real fonts and red #B14242. World clock marks exactly one city as App time. The editorial typography follows the user’s explicit round-2 override of the original mono-only UI rule.

Recommendation: **Continuum**. It is the strongest overhaul of what Hourglass is: every kind of time occupies the day, and notes stay linked to a class. Still is the calm alternative; Control favours high information density.

Render: copy this folder to C:\build\hourglass-mockups on MaroLaptop, run node generate.mjs, then node render.mjs. Headless Edge waits for local font loading and writes render-audit.json. Nothing is built or rendered on the PC. Remove the laptop folder after copying results back. No dependencies or installs. Font licenses are in assets/. No app source, redesign2 files or commits are changed. These are static design studies, not implemented navigation, editing, gestures or chat.
