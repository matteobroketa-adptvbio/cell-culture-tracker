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

## Build

```bash
npm run tauri:build
```

## macOS Easy Install (Signed + Notarized DMG)

The repo now includes a release workflow at:

- `.github/workflows/release-macos.yml`

It builds a universal macOS app and uploads a signed/notarized `.dmg` to GitHub Releases, which is the easiest install path for users (download DMG -> drag to `Applications`).

### One-Time Maintainer Setup

Add these GitHub repository secrets:

- `APPLE_CERTIFICATE` (base64 of your Developer ID Application `.p12`)
- `APPLE_CERTIFICATE_PASSWORD` (password used when exporting the `.p12`)
- `APPLE_SIGNING_IDENTITY` (e.g. `Developer ID Application: Your Name (TEAMID)`)
- `APPLE_ID` (Apple account email)
- `APPLE_PASSWORD` (Apple app-specific password)
- `APPLE_TEAM_ID` (10-character Apple Team ID)

How to generate `APPLE_CERTIFICATE` on macOS:

1. Export your **Developer ID Application** certificate from Keychain as a `.p12` file.
2. Convert it to base64:

```bash
base64 -i developer-id-application.p12 | pbcopy
```

3. Paste clipboard value into the `APPLE_CERTIFICATE` GitHub secret.

How to generate `APPLE_CERTIFICATE` on Windows PowerShell:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("developer-id-application.p12"))
```

### Release Usage

- Push a version tag like `v0.1.1`, or run `release-macos` manually and provide `release_tag`.
- The workflow creates/updates that tag's GitHub Release and uploads the DMG artifact.

Exact command sequence:

```bash
git add .github/workflows/release-macos.yml README.md
git commit -m "ci: add macOS signed/notarized release workflow"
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
