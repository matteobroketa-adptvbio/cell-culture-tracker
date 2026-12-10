use chrono::Utc;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Incubator {
  pub id: String,
  pub name: String,
  pub temperature: f64,
  pub description: Option<String>,
  pub created_at: String,
}

impl Incubator {
  pub fn new(name: String, temperature: f64, description: Option<String>) -> Self {
    Self {
      id: Uuid::new_v4().to_string(),
      name,
      temperature,
      description,
      created_at: Utc::now().to_rfc3339(),
    }
  }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Flask {
  pub id: String,
  pub incubator_id: String,
  pub cell_line_id: String,
  pub flask_name: Option<String>,
  pub flask_type: String,
  pub medium: Option<String>,
  pub passage_number: i32,
  pub volume: f64,
  pub initial_cell_density: f64,
  pub initial_cell_count: f64,
  pub created_at: String,
  pub updated_at: String,
}

impl Flask {
  #[allow(clippy::too_many_arguments)]
  pub fn new(
    incubator_id: String,
    cell_line_id: String,
    flask_name: Option<String>,
    flask_type: String,
    medium: Option<String>,
    passage_number: i32,
    volume: f64,
    initial_cell_density: f64,
    initial_cell_count: f64,
  ) -> Self {
    let now = Utc::now().to_rfc3339();
    Self {
      id: Uuid::new_v4().to_string(),
      incubator_id,
      cell_line_id,
      flask_name,
      flask_type,
      medium,
      passage_number,
      volume,
      initial_cell_density,
      initial_cell_count,
      created_at: now.clone(),
      updated_at: now,
    }
  }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Plate {
  pub id: String,
  pub incubator_id: String,
  pub name: String,
  pub format: i32,
  pub is_mixed: bool,
  pub primary_cell_line_id: Option<String>,
  pub created_at: String,
  pub updated_at: String,
}

impl Plate {
  pub fn new(
    incubator_id: String,
    name: String,
    format: i32,
    is_mixed: bool,
    primary_cell_line_id: Option<String>,
  ) -> Self {
    let now = Utc::now().to_rfc3339();
    Self {
      id: Uuid::new_v4().to_string(),
      incubator_id,
      name,
      format,
      is_mixed,
      primary_cell_line_id,
      created_at: now.clone(),
      updated_at: now,
    }
  }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlateWell {
  pub id: String,
  pub plate_id: String,
  pub well_key: String,
  pub cell_line_id: Option<String>,
  pub seeding_density: Option<f64>,
  pub notes: Option<String>,
  pub updated_at: String,
}

impl PlateWell {
  pub fn new(
    plate_id: String,
    well_key: String,
    cell_line_id: Option<String>,
    seeding_density: Option<f64>,
    notes: Option<String>,
  ) -> Self {
    Self {
      id: Uuid::new_v4().to_string(),
      plate_id,
      well_key,
      cell_line_id,
      seeding_density,
      notes,
      updated_at: Utc::now().to_rfc3339(),
    }
  }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CellLine {
  pub id: String,
  pub name: String,
  pub doubling_time: f64, // hours
  pub max_density: f64, // cells/mL
  pub yellow_alert_threshold: f64, // % of max_density
  pub red_alert_threshold: f64, // % of max_density
  pub created_at: String,
}

impl CellLine {
  pub fn new(
    name: String,
    doubling_time: f64,
    max_density: f64,
    yellow_alert_threshold: f64,
    red_alert_threshold: f64,
  ) -> Self {
    Self {
      id: Uuid::new_v4().to_string(),
      name,
      doubling_time,
      max_density,
      yellow_alert_threshold,
      red_alert_threshold,
      created_at: Utc::now().to_rfc3339(),
    }
  }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FlaskMeasurement {
  pub id: String,
  pub flask_id: String,
  pub timestamp: String,
  pub measured_cell_density: f64, // cells/mL
  pub volume: f64,
  pub operator_initials: Option<String>,
  pub notes: Option<String>,
}

impl FlaskMeasurement {
  pub fn new(
    flask_id: String,
    measured_cell_density: f64,
    volume: f64,
    operator_initials: Option<String>,
    notes: Option<String>,
  ) -> Self {
    Self {
      id: Uuid::new_v4().to_string(),
      flask_id,
      timestamp: Utc::now().to_rfc3339(),
      measured_cell_density,
      volume,
      operator_initials,
      notes,
    }
  }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FlaskPassageHistory {
  pub id: String,
  pub flask_id: String,
  pub passage_number: i32,
  pub timestamp: String,
  pub dilution_factor: f64,
  pub cell_density_at_passage: f64, // cells/mL after dilution
  pub volume: f64,
  pub operator_initials: Option<String>,
}

impl FlaskPassageHistory {
  pub fn new(
    flask_id: String,
    passage_number: i32,
    dilution_factor: f64,
    cell_density_at_passage: f64,
    volume: f64,
    operator_initials: Option<String>,
  ) -> Self {
    Self {
      id: Uuid::new_v4().to_string(),
      flask_id,
      passage_number,
      timestamp: Utc::now().to_rfc3339(),
      dilution_factor,
      cell_density_at_passage,
      volume,
      operator_initials,
    }
  }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AuditEvent {
  pub id: String,
  pub timestamp: String,
  pub action: String,
  pub entity_type: String,
  pub entity_id: String,
  pub operator_initials: Option<String>,
  pub details: Option<String>,
}

impl AuditEvent {
  pub fn new(
    action: String,
    entity_type: String,
    entity_id: String,
    operator_initials: Option<String>,
    details: Option<String>,
  ) -> Self {
    Self {
      id: Uuid::new_v4().to_string(),
      timestamp: Utc::now().to_rfc3339(),
      action,
      entity_type,
      entity_id,
      operator_initials,
      details,
    }
  }
}
