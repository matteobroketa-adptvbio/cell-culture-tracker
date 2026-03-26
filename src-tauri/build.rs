fn main() {
  // Skip tauri-build entirely for dev builds
  // Icons can be added later - focusing on getting app running first
  println!("cargo:rustc-check-cfg=cfg(desktop)");
  println!("cargo:rustc-cfg=desktop");
}
