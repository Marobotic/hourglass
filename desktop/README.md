# Hourglass desktop shell

Tauri 2 + vanilla ES modules bundled by esbuild, following Metro `69bed73`.
Version 0.3.0. `docs/REDESIGN.md` defines the shared visual and page contracts.

Build and test **only on marolaptop**. From `desktop/`:

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run build
npx.cmd tauri build --no-bundle
```

Run `C:\build\target\release\hourglass-desktop.exe`. Startup checks the local
sidecar, starts Node if needed, reads the token through Rust and connects the UI.
`HOURGLASS_ROOT` may point to the source/install root. Development builds resolve
the source root automatically. Installed bundles carry `core/`, `server/`,
`assets/` and the platform sidecars; Node must be at `node/node.exe` (Windows),
`node/bin/node` (Linux), or on PATH. Server dependencies must be installed in the
staged server directory before packaging. The sidecar remains running when X
hides the window. Tray Quit stops the sidecar too.

The sidecar resolves `HOURGLASS_DESKTOP_EXE`, then `hourglass-desktop[.exe]` beside
the platform install root or its parent. Second launches focus the first window;
`POST /api/window/show` wakes its Rust long-poll watcher. Tokens never appear in
URLs, command-line arguments or browser storage. Only installed Tauri origins
receive sidecar CORS permissions.

For isolated screenshots, build the UI then run `npm.cmd run preview`. This
explicit fixture sidecar binds 127.0.0.1:8931 and serves the UI plus a development
connection endpoint. It is never imported or copied into the production UI.
Do not run it over a real sidecar on that port.

Each page exports `mount(root, ctx)` returning `update(changed)` and `unmount()`.
The context has `api`, `state`, `ui`, `go(page,arg)` and `arg`. Routes 1–9/0,
Ctrl+N, Ctrl+K, `n`, Escape, browser history and Settings back navigation work.
Feature pages are explicitly scaffolds; this delivery supplies the desktop shell
and UI kit, not the feature-page ports. Now renders the live sidecar focus and
Settings contains the kit preview. The palette resolves pages, courses and notes;
Ask passes its prompt to the Assistant scaffold for the subsequent feature port.
