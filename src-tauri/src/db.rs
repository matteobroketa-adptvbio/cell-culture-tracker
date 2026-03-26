use rusqlite::{Connection, Result as SqliteResult, OptionalExtension};
use crate::models::*;
use std::path::Path;

pub struct Database;

impl Database {
  pub fn new(path: &Path) -> SqliteResult<Self> {
    let conn = Connection::open(path)?;
    Self::init_schema(&conn)?;
    Ok(Database)
  }

  fn init_schema(conn: &Connection) -> SqliteResult<()> {
    conn.execute_batch(
      r#"
      CREATE TABLE IF NOT EXISTS incubators (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        temperature REAL NOT NULL,
        description TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS cell_lines (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        doubling_time REAL NOT NULL,
        max_density REAL NOT NULL,
        yellow_alert_threshold REAL NOT NULL,
        red_alert_threshold REAL NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE(name)
      );

      CREATE TABLE IF NOT EXISTS flasks (
        id TEXT PRIMARY KEY,
        incubator_id TEXT NOT NULL,
        cell_line_id TEXT NOT NULL,
        passage_number INTEGER NOT NULL,
        volume REAL NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (incubator_id) REFERENCES incubators(id),
        FOREIGN KEY (cell_line_id) REFERENCES cell_lines(id)
      );

      CREATE TABLE IF NOT EXISTS flask_measurements (
        id TEXT PRIMARY KEY,
        flask_id TEXT NOT NULL,
        timestamp TEXT NOT NULL,
        measured_cell_density REAL NOT NULL,
        volume REAL NOT NULL,
        notes TEXT,
        FOREIGN KEY (flask_id) REFERENCES flasks(id)
      );

      CREATE TABLE IF NOT EXISTS flask_passage_history (
        id TEXT PRIMARY KEY,
        flask_id TEXT NOT NULL,
        passage_number INTEGER NOT NULL,
        timestamp TEXT NOT NULL,
        dilution_factor REAL NOT NULL,
        cell_density_at_passage REAL NOT NULL,
        volume REAL NOT NULL,
        FOREIGN KEY (flask_id) REFERENCES flasks(id)
      );

      CREATE INDEX IF NOT EXISTS idx_flasks_incubator ON flasks(incubator_id);
      CREATE INDEX IF NOT EXISTS idx_flasks_cell_line ON flasks(cell_line_id);
      CREATE INDEX IF NOT EXISTS idx_measurements_flask ON flask_measurements(flask_id);
      CREATE INDEX IF NOT EXISTS idx_passage_history_flask ON flask_passage_history(flask_id);
      "#,
    )?;
    Ok(())
  }

  pub fn get_connection(path: &Path) -> SqliteResult<Connection> {
    Connection::open(path)
  }
}

// Incubator operations
pub fn create_incubator(db: &Connection, incubator: &Incubator) -> SqliteResult<()> {
  db.execute(
    "INSERT INTO incubators (id, name, temperature, description, created_at)
     VALUES (?1, ?2, ?3, ?4, ?5)",
    rusqlite::params![
      &incubator.id,
      &incubator.name,
      incubator.temperature,
      &incubator.description,
      &incubator.created_at
    ],
  )?;
  Ok(())
}

pub fn get_incubators(db: &Connection) -> SqliteResult<Vec<Incubator>> {
  let mut stmt = db.prepare("SELECT id, name, temperature, description, created_at FROM incubators")?;
  let incubators = stmt.query_map([], |row| {
    Ok(Incubator {
      id: row.get(0)?,
      name: row.get(1)?,
      temperature: row.get(2)?,
      description: row.get(3)?,
      created_at: row.get(4)?,
    })
  })?;

  let mut result = vec![];
  for inc in incubators {
    result.push(inc?);
  }
  Ok(result)
}

pub fn delete_incubator(db: &Connection, id: &str) -> SqliteResult<()> {
  db.execute("DELETE FROM incubators WHERE id = ?1", rusqlite::params![id])?;
  Ok(())
}

// Flask operations
pub fn create_flask(db: &Connection, flask: &Flask) -> SqliteResult<()> {
  db.execute(
    "INSERT INTO flasks (id, incubator_id, cell_line_id, passage_number, volume, created_at, updated_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
    rusqlite::params![
      &flask.id,
      &flask.incubator_id,
      &flask.cell_line_id,
      flask.passage_number,
      flask.volume,
      &flask.created_at,
      &flask.updated_at
    ],
  )?;
  Ok(())
}

pub fn get_flasks(db: &Connection, incubator_id: &str) -> SqliteResult<Vec<Flask>> {
  let mut stmt = db.prepare(
    "SELECT id, incubator_id, cell_line_id, passage_number, volume, created_at, updated_at FROM flasks WHERE incubator_id = ?1",
  )?;
  let flasks = stmt.query_map(rusqlite::params![incubator_id], |row| {
    Ok(Flask {
      id: row.get(0)?,
      incubator_id: row.get(1)?,
      cell_line_id: row.get(2)?,
      passage_number: row.get(3)?,
      volume: row.get(4)?,
      created_at: row.get(5)?,
      updated_at: row.get(6)?,
    })
  })?;

  let mut result = vec![];
  for flask in flasks {
    result.push(flask?);
  }
  Ok(result)
}

pub fn delete_flask(db: &Connection, id: &str) -> SqliteResult<()> {
  db.execute("DELETE FROM flasks WHERE id = ?1", rusqlite::params![id])?;
  Ok(())
}

// Cell line operations
pub fn create_cell_line(db: &Connection, cell_line: &CellLine) -> SqliteResult<()> {
  db.execute(
    "INSERT INTO cell_lines (id, name, doubling_time, max_density, yellow_alert_threshold, red_alert_threshold, created_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
    rusqlite::params![
      &cell_line.id,
      &cell_line.name,
      cell_line.doubling_time,
      cell_line.max_density,
      cell_line.yellow_alert_threshold,
      cell_line.red_alert_threshold,
      &cell_line.created_at
    ],
  )?;
  Ok(())
}

pub fn get_cell_lines(db: &Connection) -> SqliteResult<Vec<CellLine>> {
  let mut stmt = db.prepare(
    "SELECT id, name, doubling_time, max_density, yellow_alert_threshold, red_alert_threshold, created_at FROM cell_lines"
  )?;
  let cell_lines = stmt.query_map([], |row| {
    Ok(CellLine {
      id: row.get(0)?,
      name: row.get(1)?,
      doubling_time: row.get(2)?,
      max_density: row.get(3)?,
      yellow_alert_threshold: row.get(4)?,
      red_alert_threshold: row.get(5)?,
      created_at: row.get(6)?,
    })
  })?;

  let mut result = vec![];
  for line in cell_lines {
    result.push(line?);
  }
  Ok(result)
}

pub fn delete_cell_line(db: &Connection, id: &str) -> SqliteResult<()> {
  db.execute("DELETE FROM cell_lines WHERE id = ?1", rusqlite::params![id])?;
  Ok(())
}

// Measurement operations
pub fn add_measurement(db: &Connection, measurement: &FlaskMeasurement) -> SqliteResult<()> {
  db.execute(
    "INSERT INTO flask_measurements (id, flask_id, timestamp, measured_cell_density, volume, notes)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
    rusqlite::params![
      &measurement.id,
      &measurement.flask_id,
      &measurement.timestamp,
      measurement.measured_cell_density,
      measurement.volume,
      &measurement.notes
    ],
  )?;
  Ok(())
}

pub fn get_measurements(db: &Connection, flask_id: &str) -> SqliteResult<Vec<FlaskMeasurement>> {
  let mut stmt = db.prepare(
    "SELECT id, flask_id, timestamp, measured_cell_density, volume, notes FROM flask_measurements WHERE flask_id = ?1 ORDER BY timestamp ASC"
  )?;
  let measurements = stmt.query_map(rusqlite::params![flask_id], |row| {
    Ok(FlaskMeasurement {
      id: row.get(0)?,
      flask_id: row.get(1)?,
      timestamp: row.get(2)?,
      measured_cell_density: row.get(3)?,
      volume: row.get(4)?,
      notes: row.get(5)?,
    })
  })?;

  let mut result = vec![];
  for m in measurements {
    result.push(m?);
  }
  Ok(result)
}

// Passage operations
pub fn create_passage(db: &Connection, passage: &FlaskPassageHistory) -> SqliteResult<()> {
  db.execute(
    "INSERT INTO flask_passage_history (id, flask_id, passage_number, timestamp, dilution_factor, cell_density_at_passage, volume)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
    rusqlite::params![
      &passage.id,
      &passage.flask_id,
      passage.passage_number,
      &passage.timestamp,
      passage.dilution_factor,
      passage.cell_density_at_passage,
      passage.volume
    ],
  )?;
  Ok(())
}

pub fn get_passage_history(db: &Connection, flask_id: &str) -> SqliteResult<Vec<FlaskPassageHistory>> {
  let mut stmt = db.prepare(
    "SELECT id, flask_id, passage_number, timestamp, dilution_factor, cell_density_at_passage, volume FROM flask_passage_history WHERE flask_id = ?1 ORDER BY timestamp ASC"
  )?;
  let passages = stmt.query_map(rusqlite::params![flask_id], |row| {
    Ok(FlaskPassageHistory {
      id: row.get(0)?,
      flask_id: row.get(1)?,
      passage_number: row.get(2)?,
      timestamp: row.get(3)?,
      dilution_factor: row.get(4)?,
      cell_density_at_passage: row.get(5)?,
      volume: row.get(6)?,
    })
  })?;

  let mut result = vec![];
  for p in passages {
    result.push(p?);
  }
  Ok(result)
}
