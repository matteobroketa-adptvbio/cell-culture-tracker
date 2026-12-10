# Cell Culture Tracker

Desktop-first wet-lab operations software built with Tauri + Rust + React.

Track flasks and multi-well plates across incubators, record measurements/passages, map plate layouts, keep an audit trail, schedule intervention reminders, and export compliance-ready reports while remaining local-first.

## What It Does

- Tracks incubators, cell lines, flasks (`T25`, `T75`, `T150`), and plates (`6`/`12`/`24`/`36`/`48`/`96` wells)
- Records measurements and passages with operator initials
- Updates flask card density/count status live after events
- Supports multi-select workflows for grouping, batch passage, and batch delete (with undo window)
- Adds visual organization with drag-and-drop card ordering/groups
- Includes a plate mapper modal with click/drag well painting and bulk assignment
- Provides command palette (`Ctrl/Cmd+K`) and keyboard shortcuts
- Exports:
  - CSV data export
  - JSON backup/restore
  - PDF audit report
- Runs scheduled intervention reminders with optional desktop notifications
- Includes light/dark mode and responsive lab-friendly UI

## Why Labs Use It

- Local-first storage (SQLite via Tauri backend, no required cloud)
- Fast interaction for bench workflows
- Traceability through timestamps, operator attribution, and audit events
- Guardrails for invalid inputs (negative density, invalid dilution, etc.)
- Lightweight deployment for single-lab or single-workstation usage

## Tech Stack

- Desktop shell: Tauri v2
- Backend: Rust + `rusqlite` (SQLite)
- Frontend: React 18 + TypeScript + Vite
- Styling: Tailwind utility classes + project CSS
- State: Zustand
- Charts: Recharts
- Reporting: jsPDF (lazy-loaded for PDF export)

## Architecture

```text
React UI
  -> src/lib/api.ts (typed invoke wrapper + browser mock mode)
    -> Tauri commands (src-tauri/src/commands.rs)
      -> SQLite access layer (src-tauri/src/db.rs)
        -> local DB in app data directory
```

## Core Workflow

1. Configure cell lines (growth and alert thresholds)
2. Add incubators
3. Create vessels (flasks or plates)
4. For plates, map wells with bulk assignment (cell line, density, notes)
5. Record flask measurements and/or passage operations
6. Organize flask cards visually (group + drag/drop)
7. Schedule intervention reminders
8. Export CSV/JSON/PDF for reporting or audits

## Data Integrity Features

- Measurement/passaging events are timestamped
- Operator initials can be captured for measurements/passages
- Audit events are stored for create/update/delete actions
- Flask `updatedAt` snapshots are refreshed on operational changes
- Plate `updatedAt` snapshots are refreshed on layout changes
- Backup/restore preserves incubators, cell lines, flasks, plates, well maps, histories, and audit events
- Browser-mode restore validates backup version and collection structure, and prepares normalized records before replacing stored data. Missing collections and malformed records are rejected instead of silently clearing them.

## Quick Start

### Prerequisites

- Node.js 18+
- Rust toolchain (`rustup`, `cargo`)
- Tauri OS prerequisites: https://tauri.app/start/prerequisites/

### Install

```bash
npm install
```

### Run Desktop App

```bash
npm run tauri:dev
```

### Run Browser Mock Mode

```bash
npm run dev
```

This mode uses localStorage-backed mock APIs for fast UI iteration.

## Desktop storage and recovery

Earlier desktop builds used browser local storage because they did not detect the Tauri 2 bridge. Updated builds check both stores before opening your records:

- With no legacy records, the existing desktop database opens normally.
- With legacy records and an empty desktop database, choose **Migrate legacy records to desktop**. Migration keeps the original browser values and saves a recovery snapshot first. The backend checks emptiness under a SQLite write lock, writes all collections in one transaction, and verifies their values before committing. The app reads them back again before remembering the desktop choice.
- If both stores contain records, neither is overwritten or merged. Download both copies, then explicitly choose **Use desktop records** or **Continue with legacy records**.
- The legacy choice is remembered, including when the native backend is unavailable. **Storage & recovery** lets you review that choice later. Native failures never silently switch record operations back to browser storage.

**Download legacy recovery** contains the exact stored strings, including settings and reminders, in an `entries` object. It is a recovery archive, not a normal Backup JSON file; do not feed it to Restore. Original collection keys remain in browser storage after migration, so choosing legacy storage reopens them without reconstructing the archive. Recovery snapshots are retained under `cellCulture.desktopRecovery.v1.*`; the remembered choice is separate. Do not clear application browser data until you have saved recovery downloads outside the app.

A failed migration leaves the original browser records intact and does not mark migration complete. Database conflicts or invalid references roll back the native transaction. If native writes completed but the final readback or choice write failed, the next review shows both copies and refuses to overwrite the populated database. A full browser storage quota can prevent the extra recovery snapshot; no native migration writes occur in that case. Save the recovery download before freeing space or obtaining assistance.

Selections and reminders continue to use browser settings; culture records use the selected store. Keep one application window open while migrating. Later changes made to legacy collection values by an older build trigger another storage review on startup rather than being hidden by a prior desktop choice.

## Test

```bash
npm test
```

These Node tests exercise the browser API and desktop storage coordinator with isolated storage and a fake native bridge. They cover backup validation, exact recovery snapshots, conflicting stores, quota/marker/readback failures, concurrent migration attempts, and Tauri 2 routing.

Native migration tests use in-memory SQLite only (no application database):

```bash
cargo test -p cell-culture-tracker --jobs 2
```

Chromium startup/recovery fixtures use the production frontend with a fake native bridge:

```bash
npm run build
npm run test:storage-browser
```

The browser checks cover migration and restart, conflict choices, recovery downloads, sticky legacy fallback, and failed readback. These checks do not launch a native application or touch user data.

## Build

```bash
npm run tauri:build
```

## Releases (Unsigned DMG, MSI and NSIS)

The release workflow at `.github/workflows/release.yml` builds a universal
macOS `.dmg` and Windows `.msi` and NSIS `-setup.exe` installers from the
tagged commit, and uploads them to GitHub Releases.

Installers are never committed to the repository: anyone can check that a
release asset was built from the source at its tag by reading the workflow run.

This is the fastest path to distribution with no Apple Developer setup.

### Maintainer Setup

- No Apple secrets required.
- `GITHUB_TOKEN` is provided automatically by GitHub Actions.

### Release Usage

- Push a version tag like `v0.1.1`, or run the `release` workflow manually and provide `release_tag`.
- The workflow creates/updates that tag's GitHub Release and uploads the installers.

### End-User Install Instructions (macOS)

1. Download the `.dmg` from GitHub Releases.
2. Open the `.dmg` and drag **Cell Culture Tracker** to `Applications`.
3. On first launch, if blocked by Gatekeeper:
   - right-click the app in `Applications` -> `Open`, then confirm `Open`.
4. If still blocked:
   - open `System Settings` -> `Privacy & Security` -> click `Open Anyway`.

Exact command sequence:

```bash
git add .github/workflows/release-macos.yml README.md
git commit -m "ci: add macOS easy unsigned dmg release workflow"
git push origin main
git tag v0.1.1
git push origin v0.1.1
```

## QA Commands

```bash
npx tsc --noEmit
cargo check -p cell-culture-tracker
npm run build
```

## Automated 60s User Guide Assets

Generate a lightweight image + video onboarding guide automatically:

```bash
npm run guide:images
```

Outputs:

- `docs/user-guide/images/slide-01.svg` ... `slide-06.svg`
- `docs/user-guide/USER_GUIDE_60S.md`
- `docs/user-guide/slides.json`

Then generate a 60-second `.webm` video from those slides:

```bash
npm install --save-dev playwright
npx playwright install chromium
npm run guide:video
```

Video output:

- `docs/user-guide/video/cell-culture-tracker-guide-60s.webm`

The videos are not committed (they are gitignored). The `release` workflow
generates both guide videos from the tagged commit and attaches them to the
GitHub release, so the latest ones are always at
`https://github.com/matteobroketa/cell-culture-tracker/releases/latest`.

One-shot:

```bash
npm run guide:all
```

### Live App Walkthrough (Real UI + Cursor Automation)

Generate a true walkthrough from the running app UI (not synthetic slides):

```bash
npm run guide:live
```

Outputs:

- `docs/user-guide/live/images/*.png` (real screenshots from app interactions)
- `docs/user-guide/live/video/cell-culture-tracker-live-guide-60s.webm`
- `docs/user-guide/live/USER_GUIDE_60S_LIVE.md`

## UX Highlights

- Search/filter/sort controls for flask triage
- Collapsible shortcuts/handover/search rows keep vessel grid space prioritized
- Compact/detailed card views
- Due-soon badge based on growth projections
- Drag reorder with live displacement preview in manual mode
- Shift handover notes per incubator
- Plate cards with fill-state preview and mapper drill-down
- Reminders modal with due-state handling and optional desktop notifications

## Security and Privacy

- Local-first by default
- No account required
- No forced external sync
- Data only leaves the machine when explicitly exported

## Known Tradeoffs

- Concurrency is local-single-user oriented (no distributed lock manager)
- Plate wells are layout-tracking focused (no per-well growth/passaging history in current version)
- PDF generation intentionally focuses on operational audit readability over print-design richness
- Very large datasets may increase JS bundle and render cost (CSV/PDF remain functional)

## Documentation Policy

`README.md` is the canonical product and setup document.

`GETTING_STARTED.md`, `QUICKSTART.md`, and `SETUP_INSTRUCTIONS.md` are intentionally lightweight helper pointers only.

## License

MIT

CI runs the browser storage fixtures after a production build and the native
command tests on Windows. Migration tests use in-memory SQLite; the browser
fixtures simulate the desktop bridge and never open a user database.
