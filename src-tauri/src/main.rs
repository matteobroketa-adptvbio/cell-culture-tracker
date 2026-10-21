#![cfg_attr(
  all(not(debug_assertions), target_os = "windows"),
  windows_subsystem = "windows"
)]

use std::path::PathBuf;
use std::sync::Mutex;
use tauri::Manager;

mod db;
mod models;
mod calculations;
mod commands;

use db::Database;

#[derive(Default)]
pub struct AppState {
  pub db_path: Mutex<Option<PathBuf>>,
}

fn main() {
  tauri::Builder::default()
    .plugin(tauri_plugin_shell::init())
    .plugin(tauri_plugin_fs::init())
    .manage(AppState::default())
    .setup(|app| {
      let app_data_dir = app.path().app_data_dir()?;
      std::fs::create_dir_all(&app_data_dir)?;
      let db_path = app_data_dir.join("cell_culture.db");

      Database::new(&db_path).expect("Failed to initialize database");
      let state = app.state::<AppState>();
      *state.db_path.lock().expect("Failed to lock app state") = Some(db_path);

      Ok(())
    })
    .invoke_handler(tauri::generate_handler![
      // Incubator commands
      commands::create_incubator,
      commands::get_incubators,
      commands::delete_incubator,
      commands::update_incubator,
      
      // Flask commands
      commands::create_flask,
      commands::get_flasks,
      commands::delete_flask,
      commands::update_flask_name,
      commands::update_flask_medium,

      // Plate commands
      commands::create_plate,
      commands::get_plates,
      commands::delete_plate,
      commands::get_plate_wells,
      commands::set_plate_wells,
      
      // Cell line commands
      commands::create_cell_line,
      commands::get_cell_lines,
      commands::delete_cell_line,
      commands::update_cell_line,
      
      // Measurement commands
      commands::add_measurement,
      commands::get_measurements,
      commands::edit_measurement,
      commands::delete_measurement,
      
      // Passage commands
      commands::passage_flask,
      commands::get_passage_history,
      commands::edit_passage,
      commands::batch_passage_flasks,
      
      // Audit/backup commands
      commands::get_audit_events,
      commands::open_external_url,
      commands::export_backup,
      commands::import_backup,
      commands::migrate_legacy_backup,

      // Export commands
      commands::export_to_csv,
    ])
    .run(tauri::generate_context!())
    .expect("error while running tauri application");
}
