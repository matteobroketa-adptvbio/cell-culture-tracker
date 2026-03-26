use tauri::State;
use crate::{AppState, models::*, db};

#[tauri::command]
pub fn create_incubator(
  state: State<'_, AppState>,
  name: String,
  temperature: f64,
) -> Result<Incubator, String> {
  let incubator = Incubator::new(name, temperature, None);
  let db = state.db.lock().unwrap();
  let conn = db::Database::get_connection(
    &std::path::PathBuf::from("cell_culture.db"),
  ).map_err(|e| e.to_string())?;
  
  db::create_incubator(&conn, &incubator).map_err(|e| e.to_string())?;
  Ok(incubator)
}

#[tauri::command]
pub fn get_incubators(state: State<'_, AppState>) -> Result<Vec<Incubator>, String> {
  let db = state.db.lock().unwrap();
  let conn = db::Database::get_connection(
    &std::path::PathBuf::from("cell_culture.db"),
  ).map_err(|e| e.to_string())?;
  
  db::get_incubators(&conn).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_incubator(
  state: State<'_, AppState>,
  id: String,
) -> Result<(), String> {
  let db = state.db.lock().unwrap();
  let conn = db::Database::get_connection(
    &std::path::PathBuf::from("cell_culture.db"),
  ).map_err(|e| e.to_string())?;
  
  db::delete_incubator(&conn, &id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn update_incubator() -> Result<(), String> {
  // TODO: Implement incubator update
  Ok(())
}

#[tauri::command]
pub fn create_flask(
  state: State<'_, AppState>,
  incubator_id: String,
  cell_line_id: String,
  volume: f64,
  passage_number: i32,
) -> Result<Flask, String> {
  let flask = Flask::new(incubator_id, cell_line_id, passage_number, volume);
  let db = state.db.lock().unwrap();
  let conn = db::Database::get_connection(
    &std::path::PathBuf::from("cell_culture.db"),
  ).map_err(|e| e.to_string())?;
  
  db::create_flask(&conn, &flask).map_err(|e| e.to_string())?;
  Ok(flask)
}

#[tauri::command]
pub fn get_flasks(
  state: State<'_, AppState>,
  incubator_id: String,
) -> Result<Vec<Flask>, String> {
  let db = state.db.lock().unwrap();
  let conn = db::Database::get_connection(
    &std::path::PathBuf::from("cell_culture.db"),
  ).map_err(|e| e.to_string())?;
  
  db::get_flasks(&conn, &incubator_id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_flask(
  state: State<'_, AppState>,
  id: String,
) -> Result<(), String> {
  let db = state.db.lock().unwrap();
  let conn = db::Database::get_connection(
    &std::path::PathBuf::from("cell_culture.db"),
  ).map_err(|e| e.to_string())?;
  
  db::delete_flask(&conn, &id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn create_cell_line(
  state: State<'_, AppState>,
  name: String,
  doubling_time: f64,
  max_density: f64,
  yellow_alert_threshold: f64,
  red_alert_threshold: f64,
) -> Result<CellLine, String> {
  let cell_line = CellLine::new(name, doubling_time, max_density, yellow_alert_threshold, red_alert_threshold);
  let db = state.db.lock().unwrap();
  let conn = db::Database::get_connection(
    &std::path::PathBuf::from("cell_culture.db"),
  ).map_err(|e| e.to_string())?;
  
  db::create_cell_line(&conn, &cell_line).map_err(|e| e.to_string())?;
  Ok(cell_line)
}

#[tauri::command]
pub fn get_cell_lines(state: State<'_, AppState>) -> Result<Vec<CellLine>, String> {
  let db = state.db.lock().unwrap();
  let conn = db::Database::get_connection(
    &std::path::PathBuf::from("cell_culture.db"),
  ).map_err(|e| e.to_string())?;
  
  db::get_cell_lines(&conn).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_cell_line(
  state: State<'_, AppState>,
  id: String,
) -> Result<(), String> {
  let db = state.db.lock().unwrap();
  let conn = db::Database::get_connection(
    &std::path::PathBuf::from("cell_culture.db"),
  ).map_err(|e| e.to_string())?;
  
  db::delete_cell_line(&conn, &id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn update_cell_line() -> Result<(), String> {
  // TODO: Implement cell line update
  Ok(())
}

#[tauri::command]
pub fn add_measurement(
  state: State<'_, AppState>,
  flask_id: String,
  measured_cell_density: f64,
  volume: f64,
  notes: Option<String>,
) -> Result<FlaskMeasurement, String> {
  let measurement = FlaskMeasurement::new(flask_id, measured_cell_density, volume, notes);
  let db = state.db.lock().unwrap();
  let conn = db::Database::get_connection(
    &std::path::PathBuf::from("cell_culture.db"),
  ).map_err(|e| e.to_string())?;
  
  db::add_measurement(&conn, &measurement).map_err(|e| e.to_string())?;
  Ok(measurement)
}

#[tauri::command]
pub fn get_measurements(
  state: State<'_, AppState>,
  flask_id: String,
) -> Result<Vec<FlaskMeasurement>, String> {
  let db = state.db.lock().unwrap();
  let conn = db::Database::get_connection(
    &std::path::PathBuf::from("cell_culture.db"),
  ).map_err(|e| e.to_string())?;
  
  db::get_measurements(&conn, &flask_id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn edit_measurement() -> Result<FlaskMeasurement, String> {
  // TODO: Implement measurement edit
  Err("Not implemented".to_string())
}

#[tauri::command]
pub fn delete_measurement() -> Result<(), String> {
  // TODO: Implement measurement delete
  Ok(())
}

#[tauri::command]
pub fn passage_flask(
  state: State<'_, AppState>,
  flask_id: String,
  dilution_factor: f64,
  volume: f64,
) -> Result<FlaskPassageHistory, String> {
  let db = state.db.lock().unwrap();
  let conn = db::Database::get_connection(
    &std::path::PathBuf::from("cell_culture.db"),
  ).map_err(|e| e.to_string())?;

  // Get flask to determine new passage number
  let mut stmt = conn.prepare("SELECT passage_number FROM flasks WHERE id = ?1")
    .map_err(|e| e.to_string())?;
  let passage_number: i32 = stmt.query_row(rusqlite::params![&flask_id], |row| row.get(0))
    .map_err(|e| e.to_string())?;

  let passage = FlaskPassageHistory::new(
    flask_id,
    passage_number + 1,
    dilution_factor,
    0.0, // Would be calculated from previous density
    volume,
  );

  db::create_passage(&conn, &passage).map_err(|e| e.to_string())?;
  Ok(passage)
}

#[tauri::command]
pub fn get_passage_history(
  state: State<'_, AppState>,
  flask_id: String,
) -> Result<Vec<FlaskPassageHistory>, String> {
  let db = state.db.lock().unwrap();
  let conn = db::Database::get_connection(
    &std::path::PathBuf::from("cell_culture.db"),
  ).map_err(|e| e.to_string())?;
  
  db::get_passage_history(&conn, &flask_id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn edit_passage() -> Result<FlaskPassageHistory, String> {
  // TODO: Implement passage edit
  Err("Not implemented".to_string())
}

#[tauri::command]
pub fn batch_passage_flasks() -> Result<Vec<FlaskPassageHistory>, String> {
  // TODO: Implement batch passage
  Err("Not implemented".to_string())
}

#[tauri::command]
pub fn export_to_csv() -> Result<String, String> {
  // TODO: Implement CSV export
  Err("Not implemented".to_string())
}
