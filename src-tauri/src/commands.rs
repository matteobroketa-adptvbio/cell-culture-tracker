use crate::{db, models::*, AppState};
use chrono::Utc;
use csv::Writer;
use rusqlite::Connection;
use serde::Serialize;
use std::collections::HashMap;
use std::path::PathBuf;
use tauri::State;

fn get_db_path(state: &State<'_, AppState>) -> Result<PathBuf, String> {
  state
    .db_path
    .lock()
    .map_err(|_| "Failed to lock app state".to_string())?
    .clone()
    .ok_or_else(|| "Database is not initialized".to_string())
}

fn get_connection(state: &State<'_, AppState>) -> Result<Connection, String> {
  let db_path = get_db_path(state)?;
  db::Database::get_connection(&db_path).map_err(|e| e.to_string())
}

fn normalize_optional_text(value: Option<String>) -> Option<String> {
  value.and_then(|v| {
    let trimmed = v.trim();
    if trimmed.is_empty() {
      None
    } else {
      Some(trimmed.to_string())
    }
  })
}

fn validate_positive(field: &str, value: f64) -> Result<(), String> {
  if !value.is_finite() || value <= 0.0 {
    return Err(format!("{field} must be greater than 0"));
  }
  Ok(())
}

fn validate_non_negative(field: &str, value: f64) -> Result<(), String> {
  if !value.is_finite() || value < 0.0 {
    return Err(format!("{field} cannot be negative"));
  }
  Ok(())
}

fn validate_non_negative_int(field: &str, value: i32) -> Result<(), String> {
  if value < 0 {
    return Err(format!("{field} cannot be negative"));
  }
  Ok(())
}

fn validate_percentage(field: &str, value: f64) -> Result<(), String> {
  if !value.is_finite() || !(0.0..=200.0).contains(&value) {
    return Err(format!("{field} must be between 0 and 200"));
  }
  Ok(())
}

fn validate_flask_type(flask_type: &str) -> Result<(), String> {
  match flask_type {
    "T25" | "T75" | "T150" => Ok(()),
    _ => Err("Flask type must be one of: T25, T75, T150".to_string()),
  }
}

fn validate_flask_name(flask_name: Option<&str>) -> Result<(), String> {
  if let Some(name) = flask_name {
    if name.len() > 80 {
      return Err("Flask name must be 80 characters or fewer".to_string());
    }
  }
  Ok(())
}

fn validate_cell_line_thresholds(
  yellow_alert_threshold: f64,
  red_alert_threshold: f64,
) -> Result<(), String> {
  validate_percentage("Yellow alert threshold", yellow_alert_threshold)?;
  validate_percentage("Red alert threshold", red_alert_threshold)?;
  if yellow_alert_threshold > red_alert_threshold {
    return Err("Yellow alert threshold cannot exceed red alert threshold".to_string());
  }
  Ok(())
}

fn current_density_for_flask(conn: &Connection, flask: &Flask) -> Result<f64, String> {
  if let Some(density) = db::get_latest_measurement_density(conn, &flask.id).map_err(|e| e.to_string())? {
    return Ok(density);
  }
  if let Some(density) = db::get_latest_passage_density(conn, &flask.id).map_err(|e| e.to_string())? {
    return Ok(density);
  }
  Ok(flask.initial_cell_density)
}

fn passage_flask_with_connection(
  conn: &Connection,
  flask_id: &str,
  dilution_factor: f64,
  volume: f64,
) -> Result<FlaskPassageHistory, String> {
  validate_positive("Dilution factor", dilution_factor)?;
  validate_positive("Volume", volume)?;

  let flask = db::get_flask_by_id(conn, flask_id)
    .map_err(|e| e.to_string())?
    .ok_or_else(|| "Flask not found".to_string())?;

  let source_density = current_density_for_flask(conn, &flask)?;
  let new_density = source_density / dilution_factor;
  validate_non_negative("Calculated density", new_density)?;

  let next_passage_number = flask.passage_number + 1;
  let passage = FlaskPassageHistory::new(
    flask.id.clone(),
    next_passage_number,
    dilution_factor,
    new_density,
    volume,
  );

  db::create_passage(conn, &passage).map_err(|e| e.to_string())?;

  let updated_at = Utc::now().to_rfc3339();
  db::update_flask_after_passage(
    conn,
    &flask.id,
    next_passage_number,
    volume,
    new_density,
    new_density * volume,
    &updated_at,
  )
  .map_err(|e| e.to_string())?;

  Ok(passage)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ExportRow {
  record_type: String,
  id: String,
  name: Option<String>,
  flask_type: Option<String>,
  incubator_id: Option<String>,
  incubator_name: Option<String>,
  cell_line_id: Option<String>,
  cell_line_name: Option<String>,
  flask_id: Option<String>,
  passage_number: Option<i32>,
  timestamp: Option<String>,
  measured_cell_density: Option<f64>,
  dilution_factor: Option<f64>,
  cell_density_at_passage: Option<f64>,
  volume: Option<f64>,
  temperature: Option<f64>,
  notes: Option<String>,
  created_at: Option<String>,
  updated_at: Option<String>,
}

#[tauri::command]
pub fn create_incubator(
  state: State<'_, AppState>,
  name: String,
  temperature: f64,
  description: Option<String>,
) -> Result<Incubator, String> {
  if name.trim().is_empty() {
    return Err("Incubator name is required".to_string());
  }
  if !temperature.is_finite() || !(0.0..=60.0).contains(&temperature) {
    return Err("Temperature must be between 0 and 60°C".to_string());
  }

  let incubator = Incubator::new(name.trim().to_string(), temperature, normalize_optional_text(description));
  let conn = get_connection(&state)?;
  db::create_incubator(&conn, &incubator).map_err(|e| e.to_string())?;
  Ok(incubator)
}

#[tauri::command]
pub fn get_incubators(state: State<'_, AppState>) -> Result<Vec<Incubator>, String> {
  let conn = get_connection(&state)?;
  db::get_incubators(&conn).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_incubator(state: State<'_, AppState>, id: String) -> Result<(), String> {
  if id.trim().is_empty() {
    return Err("Incubator id is required".to_string());
  }
  let conn = get_connection(&state)?;
  db::delete_incubator(&conn, &id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn update_incubator(
  state: State<'_, AppState>,
  id: String,
  name: String,
  temperature: f64,
  description: Option<String>,
) -> Result<Incubator, String> {
  if id.trim().is_empty() {
    return Err("Incubator id is required".to_string());
  }
  if name.trim().is_empty() {
    return Err("Incubator name is required".to_string());
  }
  if !temperature.is_finite() || !(0.0..=60.0).contains(&temperature) {
    return Err("Temperature must be between 0 and 60°C".to_string());
  }

  let conn = get_connection(&state)?;
  db::update_incubator(&conn, &id, name.trim(), temperature, normalize_optional_text(description))
    .map_err(|e| e.to_string())?;

  db::get_incubator_by_id(&conn, &id)
    .map_err(|e| e.to_string())?
    .ok_or_else(|| "Incubator not found after update".to_string())
}

#[tauri::command]
pub fn create_flask(
  state: State<'_, AppState>,
  incubator_id: String,
  cell_line_id: String,
  flask_name: Option<String>,
  flask_type: String,
  volume: f64,
  passage_number: i32,
  initial_cell_density: f64,
  initial_cell_count: f64,
) -> Result<Flask, String> {
  if incubator_id.trim().is_empty() || cell_line_id.trim().is_empty() {
    return Err("Incubator id and cell line id are required".to_string());
  }
  validate_positive("Volume", volume)?;
  validate_non_negative_int("Passage number", passage_number)?;
  validate_non_negative("Initial cell density", initial_cell_density)?;
  validate_non_negative("Initial cell count", initial_cell_count)?;
  let normalized_flask_name = normalize_optional_text(flask_name);
  validate_flask_name(normalized_flask_name.as_deref())?;
  validate_flask_type(flask_type.trim())?;

  let conn = get_connection(&state)?;
  if db::get_incubator_by_id(&conn, &incubator_id)
    .map_err(|e| e.to_string())?
    .is_none()
  {
    return Err("Incubator not found".to_string());
  }
  if db::get_cell_line_by_id(&conn, &cell_line_id)
    .map_err(|e| e.to_string())?
    .is_none()
  {
    return Err("Cell line not found".to_string());
  }

  let flask = Flask::new(
    incubator_id,
    cell_line_id,
    normalized_flask_name,
    flask_type.trim().to_string(),
    passage_number,
    volume,
    initial_cell_density,
    initial_cell_count,
  );
  db::create_flask(&conn, &flask).map_err(|e| e.to_string())?;
  Ok(flask)
}

#[tauri::command]
pub fn get_flasks(
  state: State<'_, AppState>,
  incubator_id: String,
) -> Result<Vec<Flask>, String> {
  if incubator_id.trim().is_empty() {
    return Err("Incubator id is required".to_string());
  }
  let conn = get_connection(&state)?;
  db::get_flasks(&conn, &incubator_id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_flask(state: State<'_, AppState>, id: String) -> Result<(), String> {
  if id.trim().is_empty() {
    return Err("Flask id is required".to_string());
  }
  let conn = get_connection(&state)?;
  db::delete_flask(&conn, &id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn update_flask_name(
  state: State<'_, AppState>,
  id: String,
  flask_name: Option<String>,
) -> Result<Flask, String> {
  if id.trim().is_empty() {
    return Err("Flask id is required".to_string());
  }
  let normalized_name = normalize_optional_text(flask_name);
  validate_flask_name(normalized_name.as_deref())?;

  let conn = get_connection(&state)?;
  db::update_flask_name(&conn, &id, normalized_name, &Utc::now().to_rfc3339())
    .map_err(|e| e.to_string())?;

  db::get_flask_by_id(&conn, &id)
    .map_err(|e| e.to_string())?
    .ok_or_else(|| "Flask not found after update".to_string())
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
  if name.trim().is_empty() {
    return Err("Cell line name is required".to_string());
  }
  validate_positive("Doubling time", doubling_time)?;
  validate_positive("Max density", max_density)?;
  validate_cell_line_thresholds(yellow_alert_threshold, red_alert_threshold)?;

  let cell_line = CellLine::new(
    name.trim().to_string(),
    doubling_time,
    max_density,
    yellow_alert_threshold,
    red_alert_threshold,
  );
  let conn = get_connection(&state)?;
  db::create_cell_line(&conn, &cell_line).map_err(|e| e.to_string())?;
  Ok(cell_line)
}

#[tauri::command]
pub fn get_cell_lines(state: State<'_, AppState>) -> Result<Vec<CellLine>, String> {
  let conn = get_connection(&state)?;
  db::get_cell_lines(&conn).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_cell_line(state: State<'_, AppState>, id: String) -> Result<(), String> {
  if id.trim().is_empty() {
    return Err("Cell line id is required".to_string());
  }
  let conn = get_connection(&state)?;
  db::delete_cell_line(&conn, &id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn update_cell_line(
  state: State<'_, AppState>,
  id: String,
  name: String,
  doubling_time: f64,
  max_density: f64,
  yellow_alert_threshold: f64,
  red_alert_threshold: f64,
) -> Result<CellLine, String> {
  if id.trim().is_empty() {
    return Err("Cell line id is required".to_string());
  }
  if name.trim().is_empty() {
    return Err("Cell line name is required".to_string());
  }
  validate_positive("Doubling time", doubling_time)?;
  validate_positive("Max density", max_density)?;
  validate_cell_line_thresholds(yellow_alert_threshold, red_alert_threshold)?;

  let conn = get_connection(&state)?;
  db::update_cell_line(
    &conn,
    &id,
    name.trim(),
    doubling_time,
    max_density,
    yellow_alert_threshold,
    red_alert_threshold,
  )
  .map_err(|e| e.to_string())?;

  db::get_cell_line_by_id(&conn, &id)
    .map_err(|e| e.to_string())?
    .ok_or_else(|| "Cell line not found after update".to_string())
}

#[tauri::command]
pub fn add_measurement(
  state: State<'_, AppState>,
  flask_id: String,
  measured_cell_density: f64,
  volume: f64,
  notes: Option<String>,
) -> Result<FlaskMeasurement, String> {
  if flask_id.trim().is_empty() {
    return Err("Flask id is required".to_string());
  }
  validate_non_negative("Measured cell density", measured_cell_density)?;
  validate_positive("Volume", volume)?;

  let conn = get_connection(&state)?;
  if db::get_flask_by_id(&conn, &flask_id)
    .map_err(|e| e.to_string())?
    .is_none()
  {
    return Err("Flask not found".to_string());
  }

  let measurement = FlaskMeasurement::new(
    flask_id,
    measured_cell_density,
    volume,
    normalize_optional_text(notes),
  );
  db::add_measurement(&conn, &measurement).map_err(|e| e.to_string())?;
  db::touch_flask_updated_at(&conn, &measurement.flask_id, &Utc::now().to_rfc3339())
    .map_err(|e| e.to_string())?;
  Ok(measurement)
}

#[tauri::command]
pub fn get_measurements(
  state: State<'_, AppState>,
  flask_id: String,
) -> Result<Vec<FlaskMeasurement>, String> {
  if flask_id.trim().is_empty() {
    return Err("Flask id is required".to_string());
  }
  let conn = get_connection(&state)?;
  db::get_measurements(&conn, &flask_id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn edit_measurement(
  state: State<'_, AppState>,
  id: String,
  measured_cell_density: f64,
  volume: f64,
  notes: Option<String>,
) -> Result<FlaskMeasurement, String> {
  if id.trim().is_empty() {
    return Err("Measurement id is required".to_string());
  }
  validate_non_negative("Measured cell density", measured_cell_density)?;
  validate_positive("Volume", volume)?;

  let conn = get_connection(&state)?;
  let existing = db::get_measurement_by_id(&conn, &id)
    .map_err(|e| e.to_string())?
    .ok_or_else(|| "Measurement not found".to_string())?;
  let normalized_notes = normalize_optional_text(notes);

  db::update_measurement(
    &conn,
    &id,
    measured_cell_density,
    volume,
    normalized_notes.clone(),
  )
  .map_err(|e| e.to_string())?;
  db::touch_flask_updated_at(&conn, &existing.flask_id, &Utc::now().to_rfc3339())
    .map_err(|e| e.to_string())?;

  Ok(FlaskMeasurement {
    id: existing.id,
    flask_id: existing.flask_id,
    timestamp: existing.timestamp,
    measured_cell_density,
    volume,
    notes: normalized_notes,
  })
}

#[tauri::command]
pub fn delete_measurement(state: State<'_, AppState>, id: String) -> Result<(), String> {
  if id.trim().is_empty() {
    return Err("Measurement id is required".to_string());
  }
  let conn = get_connection(&state)?;
  let existing = db::get_measurement_by_id(&conn, &id)
    .map_err(|e| e.to_string())?
    .ok_or_else(|| "Measurement not found".to_string())?;
  db::delete_measurement(&conn, &id).map_err(|e| e.to_string())?;
  db::touch_flask_updated_at(&conn, &existing.flask_id, &Utc::now().to_rfc3339())
    .map_err(|e| e.to_string())?;
  Ok(())
}

#[tauri::command]
pub fn passage_flask(
  state: State<'_, AppState>,
  flask_id: String,
  dilution_factor: f64,
  volume: f64,
) -> Result<FlaskPassageHistory, String> {
  if flask_id.trim().is_empty() {
    return Err("Flask id is required".to_string());
  }
  let conn = get_connection(&state)?;
  passage_flask_with_connection(&conn, &flask_id, dilution_factor, volume)
}

#[tauri::command]
pub fn get_passage_history(
  state: State<'_, AppState>,
  flask_id: String,
) -> Result<Vec<FlaskPassageHistory>, String> {
  if flask_id.trim().is_empty() {
    return Err("Flask id is required".to_string());
  }
  let conn = get_connection(&state)?;
  db::get_passage_history(&conn, &flask_id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn edit_passage(
  state: State<'_, AppState>,
  id: String,
  dilution_factor: f64,
  volume: f64,
) -> Result<FlaskPassageHistory, String> {
  if id.trim().is_empty() {
    return Err("Passage id is required".to_string());
  }
  validate_positive("Dilution factor", dilution_factor)?;
  validate_positive("Volume", volume)?;

  let conn = get_connection(&state)?;
  let existing = db::get_passage_by_id(&conn, &id)
    .map_err(|e| e.to_string())?
    .ok_or_else(|| "Passage not found".to_string())?;

  let source_density = existing.cell_density_at_passage * existing.dilution_factor;
  let new_density = source_density / dilution_factor;

  db::update_passage(&conn, &id, dilution_factor, new_density, volume).map_err(|e| e.to_string())?;

  // Keep flask snapshot aligned when the latest passage is edited.
  if let Some(latest) = db::get_latest_passage_for_flask(&conn, &existing.flask_id).map_err(|e| e.to_string())? {
    if latest.id == id {
      let updated_at = Utc::now().to_rfc3339();
      db::update_flask_after_passage(
        &conn,
        &existing.flask_id,
        existing.passage_number,
        volume,
        new_density,
        new_density * volume,
        &updated_at,
      )
      .map_err(|e| e.to_string())?;
    } else {
      db::touch_flask_updated_at(&conn, &existing.flask_id, &Utc::now().to_rfc3339())
        .map_err(|e| e.to_string())?;
    }
  }

  Ok(FlaskPassageHistory {
    id: existing.id,
    flask_id: existing.flask_id,
    passage_number: existing.passage_number,
    timestamp: existing.timestamp,
    dilution_factor,
    cell_density_at_passage: new_density,
    volume,
  })
}

#[tauri::command]
pub fn batch_passage_flasks(
  state: State<'_, AppState>,
  flask_ids: Vec<String>,
  dilution_factor: f64,
  volume: f64,
) -> Result<Vec<FlaskPassageHistory>, String> {
  if flask_ids.is_empty() {
    return Err("At least one flask id is required".to_string());
  }

  let mut conn = get_connection(&state)?;
  let tx = conn.transaction().map_err(|e| e.to_string())?;
  let mut results = Vec::with_capacity(flask_ids.len());

  for raw_flask_id in flask_ids {
    let flask_id = raw_flask_id.trim();
    if flask_id.is_empty() {
      return Err("Flask ids cannot be blank".to_string());
    }
    let passage = passage_flask_with_connection(&tx, flask_id, dilution_factor, volume)?;
    results.push(passage);
  }

  tx.commit().map_err(|e| e.to_string())?;
  Ok(results)
}

#[tauri::command]
pub fn export_to_csv(state: State<'_, AppState>) -> Result<String, String> {
  let conn = get_connection(&state)?;

  let incubators = db::get_incubators(&conn).map_err(|e| e.to_string())?;
  let cell_lines = db::get_cell_lines(&conn).map_err(|e| e.to_string())?;
  let flasks = db::get_all_flasks(&conn).map_err(|e| e.to_string())?;
  let measurements = db::get_all_measurements(&conn).map_err(|e| e.to_string())?;
  let passages = db::get_all_passages(&conn).map_err(|e| e.to_string())?;

  let incubator_names: HashMap<String, String> = incubators
    .iter()
    .map(|inc| (inc.id.clone(), inc.name.clone()))
    .collect();
  let cell_line_names: HashMap<String, String> = cell_lines
    .iter()
    .map(|line| (line.id.clone(), line.name.clone()))
    .collect();
  let flask_lookup: HashMap<String, Flask> = flasks
    .iter()
    .cloned()
    .map(|flask| (flask.id.clone(), flask))
    .collect();

  let mut writer = Writer::from_writer(vec![]);

  for incubator in incubators {
    writer
      .serialize(ExportRow {
        record_type: "incubator".to_string(),
        id: incubator.id,
        name: Some(incubator.name),
        flask_type: None,
        incubator_id: None,
        incubator_name: None,
        cell_line_id: None,
        cell_line_name: None,
        flask_id: None,
        passage_number: None,
        timestamp: None,
        measured_cell_density: None,
        dilution_factor: None,
        cell_density_at_passage: None,
        volume: None,
        temperature: Some(incubator.temperature),
        notes: incubator.description,
        created_at: Some(incubator.created_at),
        updated_at: None,
      })
      .map_err(|e| e.to_string())?;
  }

  for cell_line in cell_lines {
    writer
      .serialize(ExportRow {
        record_type: "cell_line".to_string(),
        id: cell_line.id,
        name: Some(cell_line.name),
        flask_type: None,
        incubator_id: None,
        incubator_name: None,
        cell_line_id: None,
        cell_line_name: None,
        flask_id: None,
        passage_number: None,
        timestamp: None,
        measured_cell_density: None,
        dilution_factor: None,
        cell_density_at_passage: None,
        volume: Some(cell_line.max_density),
        temperature: Some(cell_line.doubling_time),
        notes: Some(format!(
          "yellowAlertThreshold={} redAlertThreshold={}",
          cell_line.yellow_alert_threshold, cell_line.red_alert_threshold
        )),
        created_at: Some(cell_line.created_at),
        updated_at: None,
      })
      .map_err(|e| e.to_string())?;
  }

  for flask in &flasks {
    writer
      .serialize(ExportRow {
        record_type: "flask".to_string(),
        id: flask.id.clone(),
        name: flask.flask_name.clone(),
        flask_type: Some(flask.flask_type.clone()),
        incubator_id: Some(flask.incubator_id.clone()),
        incubator_name: incubator_names.get(&flask.incubator_id).cloned(),
        cell_line_id: Some(flask.cell_line_id.clone()),
        cell_line_name: cell_line_names.get(&flask.cell_line_id).cloned(),
        flask_id: Some(flask.id.clone()),
        passage_number: Some(flask.passage_number),
        timestamp: None,
        measured_cell_density: Some(flask.initial_cell_density),
        dilution_factor: None,
        cell_density_at_passage: None,
        volume: Some(flask.volume),
        temperature: None,
        notes: Some(format!("initialCellCount={}", flask.initial_cell_count)),
        created_at: Some(flask.created_at.clone()),
        updated_at: Some(flask.updated_at.clone()),
      })
      .map_err(|e| e.to_string())?;
  }

  for measurement in measurements {
    let flask = flask_lookup.get(&measurement.flask_id);
    writer
      .serialize(ExportRow {
        record_type: "measurement".to_string(),
        id: measurement.id,
        name: None,
        flask_type: flask.map(|f| f.flask_type.clone()),
        incubator_id: flask.map(|f| f.incubator_id.clone()),
        incubator_name: flask.and_then(|f| incubator_names.get(&f.incubator_id).cloned()),
        cell_line_id: flask.map(|f| f.cell_line_id.clone()),
        cell_line_name: flask.and_then(|f| cell_line_names.get(&f.cell_line_id).cloned()),
        flask_id: Some(measurement.flask_id),
        passage_number: None,
        timestamp: Some(measurement.timestamp),
        measured_cell_density: Some(measurement.measured_cell_density),
        dilution_factor: None,
        cell_density_at_passage: None,
        volume: Some(measurement.volume),
        temperature: None,
        notes: measurement.notes,
        created_at: None,
        updated_at: None,
      })
      .map_err(|e| e.to_string())?;
  }

  for passage in passages {
    let flask = flask_lookup.get(&passage.flask_id);
    writer
      .serialize(ExportRow {
        record_type: "passage".to_string(),
        id: passage.id,
        name: None,
        flask_type: flask.map(|f| f.flask_type.clone()),
        incubator_id: flask.map(|f| f.incubator_id.clone()),
        incubator_name: flask.and_then(|f| incubator_names.get(&f.incubator_id).cloned()),
        cell_line_id: flask.map(|f| f.cell_line_id.clone()),
        cell_line_name: flask.and_then(|f| cell_line_names.get(&f.cell_line_id).cloned()),
        flask_id: Some(passage.flask_id),
        passage_number: Some(passage.passage_number),
        timestamp: Some(passage.timestamp),
        measured_cell_density: None,
        dilution_factor: Some(passage.dilution_factor),
        cell_density_at_passage: Some(passage.cell_density_at_passage),
        volume: Some(passage.volume),
        temperature: None,
        notes: None,
        created_at: None,
        updated_at: None,
      })
      .map_err(|e| e.to_string())?;
  }

  let bytes = writer
    .into_inner()
    .map_err(|e| e.into_error().to_string())?;
  String::from_utf8(bytes).map_err(|e| e.to_string())
}
