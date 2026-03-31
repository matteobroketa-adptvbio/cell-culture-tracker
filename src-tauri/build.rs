fn main() {
  println!("cargo:rustc-check-cfg=cfg(desktop)");
  println!("cargo:rustc-cfg=desktop");
  tauri_build::build();
}
