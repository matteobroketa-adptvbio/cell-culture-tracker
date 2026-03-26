# Cell Culture Tracker

A comprehensive desktop application for tracking cell and tissue cultures across incubators. Built with Tauri, React, TypeScript, and SQLite.

## Features

- **Incubator Management**: Create and manage multiple incubators with temperature tracking
- **Flask Tracking**: Track individual culture flasks with passage history
- **Growth Calculations**: Density-dependent exponential growth modeling with confluency-aware doubling times
- **Measurements**: Record actual cell density measurements; theoretical trajectories recalculate from measured values
- **Batch Operations**: Passage multiple flasks simultaneously
- **Alerts**: Visual indicators (yellow/red) show when cultures are ready to passage or overconfluent
- **Historical Data**: Full audit trail of all flask measurements and passages; any value can be edited with automatic recalculation
- **Export**: Export culture data to CSV for analysis

## Project Structure

```
cell-culture-tracker/
├── src/                    # React TypeScript frontend
│   ├── components/        # UI components (Incubators, Flasks, Details)
│   ├── lib/              # Business logic (calculations, API, store)
│   ├── types/            # TypeScript models
│   └── App.tsx           # Main application component
├── src-tauri/            # Tauri + Rust backend
│   ├── src/
│   │   ├── main.rs       # Tauri setup and IPC handler
│   │   ├── db.rs         # SQLite operations
│   │   ├── models.rs     # Data structures
│   │   ├── calculations.rs # Growth model
│   │   └── commands.rs    # Tauri command handlers
│   └── Cargo.toml        # Rust dependencies
└── tauri.conf.json       # Tauri configuration
```

## Prerequisites

1. **Node.js 18+**: https://nodejs.org (✅ **Already Installed**)
2. **Rust**: https://rustup.rs (⚠️ **Still Needed**)
3. **Visual Studio C++ Build Tools** (Windows): https://visualstudio.microsoft.com/visual-cpp-build-tools/ (⚠️ **Still Needed**)

## Installation Status

### ✅ Completed
- Node.js v24.14.1 installed
- npm 11.11.0 available
- All frontend dependencies installed (`npm install` complete)
- Project structure scaffolded
- Database schema ready

### ⚠️ Still Required
Before running the development server, you need:

1. **Install Rust** (https://rustup.rs):
   - Download rustup-init.exe
   - Run the installer
   - Accept defaults (adds Rust to PATH automatically)
   - Restart PowerShell/Terminal

2. **Install Visual Studio C++ Build Tools**:
   - Download from https://visualstudio.microsoft.com/visual-cpp-build-tools/
   - Select "Desktop development with C++" workload
   - This is required for building native dependencies on Windows

3. **Verify Installation**:
   ```bash
   rustc --version
   cargo --version
   ```

## Installation

```bash
cd C:\Users\matte\Documents\cell-culture-tracker
npm install  # Already done! ✅
```

## Development

```bash
npm run tauri:dev
```

This starts:
- Vite dev server on http://localhost:5173
- Tauri desktop app window
- Hot reload for code changes

## Building

```bash
npm run tauri:build
```

Creates:
- Windows: `msi` and `nsis` installers in `src-tauri/target/release/`
- macOS: `.dmg` and `.app` in `src-tauri/target/release/`

## Key Algorithms

### Density-Dependent Growth
As cells approach maximum confluency, their doubling time increases:
```
adjustedDT = baseDT × 2^(densityRatio²)
```

This implements realistic log-to-stationary phase transition.

### Measurement Recalculation
When measured cell density is recorded, the growth trajectory restarts from that point until the next measurement, ensuring accuracy.

### Batch Passages
Multiple flasks can be passaged simultaneously with identical parameters, but each flask's history remains independent and editable.

## Future Enhancements

- Well-plate support (currently reserved in schema)
- Multi-user support (single-user focus for now)
- Real-time notifications for ready-to-passage cultures
- Advanced analytics and reporting
- Cloud sync (local-first, with sync option)

## Data Persistence

All data is stored in a local SQLite database (`cell_culture.db`) in the app data directory. No internet connection or server required.

## License

MIT
