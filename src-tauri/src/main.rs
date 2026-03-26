#![cfg_attr(
  all(not(debug_assertions), target_os = "windows"),
  windows_subsystem = "windows"
)]

use std::sync::Mutex;
use tauri::{State, Manager};

mod db;
mod models;
mod calculations;
mod commands;

use db::Database;

#[derive(Default)]
pub struct AppState {
  db: Mutex<Option<Database>>,
}

fn main() {
  tauri::Builder::default()
    .plugin(tauri_plugin_shell::init())
    .plugin(tauri_plugin_fs::init())
    .manage(AppState::default())
    .setup(|_app| {
      // Initialize database in current directory for now
      let db_path = "cell_culture.db";
      let db = Database::new(&std::path::PathBuf::from(db_path)).expect("Failed to initialize database");
      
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
      
      // Export commands
      commands::export_to_csv,
    ])
    .run(tauri::generate_context!())
    .expect("error while running tauri application");
}
