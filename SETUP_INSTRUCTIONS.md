# Cell Culture Tracker - Setup Instructions

## Prerequisites

1. **Node.js 18+**: Download from https://nodejs.org (LTS version)
   - Verify installation: `node --version` and `npm --version`

2. **Rust** (for Tauri backend): https://rustup.rs/
   - Windows users: Download rustup-init.exe
   - Verify: `rustc --version` and `cargo --version`

3. **Visual Studio C++ Build Tools** (Windows only)
   - Download: https://visualstudio.microsoft.com/visual-cpp-build-tools/
   - Install with "Desktop development with C++" workload

## Installation Steps

### 1. Navigate to project directory
```bash
cd C:\Users\matte\Documents\cell-culture-tracker
```

### 2. Install dependencies
```bash
npm install
```

### 3. Development mode
```bash
npm run tauri dev
```
This starts both the frontend (React on localhost:5173) and opens the Tauri desktop app.

### 4. Build for production
```bash
npm run tauri build
```
Creates executable in `src-tauri/target/release/`.

## Project Structure
```
cell-culture-tracker/
├── src/                      # React frontend (TypeScript)
│   ├── components/          # UI components
│   ├── hooks/               # Custom React hooks
│   ├── lib/                 # Utilities (calculations, database)
│   ├── types/               # TypeScript type definitions
│   └── App.tsx              # Main component
├── src-tauri/               # Rust backend
│   ├── src/
│   │   ├── main.rs          # Tauri setup and commands
│   │   ├── db.rs            # SQLite database initialization
│   │   ├── models.rs        # Database models
│   │   └── calculations.rs  # Growth calculation logic
│   └── Cargo.toml           # Rust dependencies
├── package.json             # Node dependencies
├── tauri.conf.json          # Tauri configuration
└── ...
```

## Features Implemented in This Phase

- ✅ Tauri + React + TypeScript scaffolding
- ✅ SQLite database with schema for incubators, flasks, cell lines, and measurements
- ✅ Rust backend with Tauri IPC commands
- ✅ React components for incubator tabs and flask grid
- ✅ Cell line management with growth parameters
- ✅ Theoretical growth calculation with density-dependent doubling times
- ✅ Historical measurement tracking
- Flask UI with hover details and click expansion
- Interactive growth curve visualization
- Batch passage workflow

## Troubleshooting

- **npm not found**: Restart terminal after installing Node.js
- **Rust not found**: Install from rustup.rs and restart terminal
- **Build fails on Windows**: Install Visual Studio C++ Build Tools
- **Database locked error**: Ensure only one instance of app is running
