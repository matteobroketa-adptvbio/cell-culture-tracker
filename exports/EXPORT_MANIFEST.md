# Export Manifest

Generated on: 2026-03-31

## Windows (Built)
- exports/windows/cell-culture-tracker.exe
- exports/windows/Cell-Culture-Tracker_0.1.0_x64_en-US.msi
- exports/windows/Cell-Culture-Tracker_0.1.0_x64-setup.exe

## Linux (Not built on this host)
Attempted target: x86_64-unknown-linux-gnu
Blocker: cross-compilation requires Linux sysroot/pkg-config toolchain (glib/gobject).

## macOS (Not built on this host)
Attempted target: x86_64-apple-darwin
Blocker: Apple cross toolchain unavailable on this Windows host (missing C compiler + Apple SDK chain).

## Notes
- Frontend output path was corrected to `dist` to match Tauri frontendDist.
- Tauri bundle identifier was normalized to `com.cellculturetracker`.
- Tauri icon set (including `.ico` and `.icns`) was generated from `src-tauri/icons/icon-square.png`.
