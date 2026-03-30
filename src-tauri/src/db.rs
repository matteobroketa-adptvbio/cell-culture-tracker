use crate::models::*;
use rusqlite::{Connection, OptionalExtension, Result as SqliteResult};
use std::collections::HashSet;
use std::path::Path;

pub struct Database;

impl Database {
  pub fn new(path: &Path) -> SqliteResult<Self> {
    let conn = Connection::open(path)?;
    Self::configure_connection(&conn)?;
    Self::init_schema(&conn)?;
    Ok(Database)
  }

  fn configure_connection(conn: &Connection) -> SqliteResult<()> {
    conn.execute_batch(
      r#"
      PRAGMA foreign_keys = ON;
      PRAGMA busy_timeout = 5000;
      "#,
    )?;
    Ok(())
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
        flask_name TEXT,
        flask_type TEXT NOT NULL DEFAULT 'T75',
        passage_number INTEGER NOT NULL,
        volume REAL NOT NULL,
        initial_cell_density REAL NOT NULL DEFAULT 0.0,
        initial_cell_count REAL NOT NULL DEFAULT 0.0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (incubator_id) REFERENCES incubators(id) ON DELETE CASCADE,
        FOREIGN KEY (cell_line_id) REFERENCES cell_lines(id)
      );

      CREATE TABLE IF NOT EXISTS flask_measurements (
        id TEXT PRIMARY KEY,
        flask_id TEXT NOT NULL,
        timestamp TEXT NOT NULL,
        measured_cell_density REAL NOT NULL,
        volume REAL NOT NULL,
        notes TEXT,
        FOREIGN KEY (flask_id) REFERENCES flasks(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS flask_passage_history (
        id TEXT PRIMARY KEY,
        flask_id TEXT NOT NULL,
        passage_number INTEGER NOT NULL,
        timestamp TEXT NOT NULL,
        dilution_factor REAL NOT NULL,
        cell_density_at_passage REAL NOT NULL,
        volume REAL NOT NULL,
        FOREIGN KEY (flask_id) REFERENCES flasks(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_flasks_incubator ON flasks(incubator_id);
      CREATE INDEX IF NOT EXISTS idx_flasks_cell_line ON flasks(cell_line_id);
      CREATE INDEX IF NOT EXISTS idx_measurements_flask ON flask_measurements(flask_id);
      CREATE INDEX IF NOT EXISTS idx_passage_history_flask ON flask_passage_history(flask_id);
      "#,
    )?;

    // Migration safety for older local databases.
    Self::ensure_column(
      conn,
      "flasks",
      "flask_name",
      "TEXT",
    )?;
    Self::ensure_column(
      conn,
      "flasks",
      "flask_type",
      "TEXT NOT NULL DEFAULT 'T75'",
    )?;
    Self::ensure_column(
      conn,
      "flasks",
      "initial_cell_density",
      "REAL NOT NULL DEFAULT 0.0",
    )?;
    Self::ensure_column(
      conn,
      "flasks",
      "initial_cell_count",
      "REAL NOT NULL DEFAULT 0.0",
    )?;

    Ok(())
  }

  fn ensure_column(
    conn: &Connection,
    table: &str,
    column: &str,
    definition: &str,
  ) -> SqliteResult<()> {
    let columns = Self::table_columns(conn, table)?;
    if !columns.contains(column) {
      let sql = format!("ALTER TABLE {table} ADD COLUMN {column} {definition}");
      conn.execute(&sql, [])?;
    }
    Ok(())
  }

  fn table_columns(conn: &Connection, table: &str) -> SqliteResult<HashSet<String>> {
    let mut columns = HashSet::new();
    let sql = format!("PRAGMA table_info({table})");
    let mut stmt = conn.prepare(&sql)?;
    let mapped = stmt.query_map([], |row| row.get::<_, String>(1))?;
    for column in mapped {
      columns.insert(column?);
    }
    Ok(columns)
  }

  pub fn get_connection(path: &Path) -> SqliteResult<Connection> {
    let conn = Connection::open(path)?;
    Self::configure_connection(&conn)?;
    Ok(conn)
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
  let mut stmt = db.prepare(
    "SELECT id, name, temperature, description, created_at
     FROM incubators
     ORDER BY name ASC",
  )?;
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
  for incubator in incubators {
    result.push(incubator?);
  }
  Ok(result)
}

pub fn get_incubator_by_id(db: &Connection, id: &str) -> SqliteResult<Option<Incubator>> {
  db.query_row(
    "SELECT id, name, temperature, description, created_at
     FROM incubators
     WHERE id = ?1",
    rusqlite::params![id],
    |row| {
      Ok(Incubator {
        id: row.get(0)?,
        name: row.get(1)?,
        temperature: row.get(2)?,
        description: row.get(3)?,
        created_at: row.get(4)?,
      })
    },
  )
  .optional()
}

pub fn update_incubator(
  db: &Connection,
  id: &str,
  name: &str,
  temperature: f64,
  description: Option<String>,
) -> SqliteResult<()> {
  db.execute(
    "UPDATE incubators
     SET name = ?2, temperature = ?3, description = ?4
     WHERE id = ?1",
    rusqlite::params![id, name, temperature, description],
  )?;
  Ok(())
}

pub fn delete_incubator(db: &Connection, id: &str) -> SqliteResult<()> {
  // Explicit cleanup keeps behavior stable for old databases that predate ON DELETE CASCADE.
  db.execute(
    "DELETE FROM flask_measurements
     WHERE flask_id IN (SELECT id FROM flasks WHERE incubator_id = ?1)",
    rusqlite::params![id],
  )?;
  db.execute(
    "DELETE FROM flask_passage_history
     WHERE flask_id IN (SELECT id FROM flasks WHERE incubator_id = ?1)",
    rusqlite::params![id],
  )?;
  db.execute(
    "DELETE FROM flasks WHERE incubator_id = ?1",
    rusqlite::params![id],
  )?;
  db.execute("DELETE FROM incubators WHERE id = ?1", rusqlite::params![id])?;
  Ok(())
}

// Flask operations
pub fn create_flask(db: &Connection, flask: &Flask) -> SqliteResult<()> {
  db.execute(
    "INSERT INTO flasks (
      id, incubator_id, cell_line_id, flask_name, flask_type, passage_number, volume,
      initial_cell_density, initial_cell_count, created_at, updated_at
    )
    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
    rusqlite::params![
      &flask.id,
      &flask.incubator_id,
      &flask.cell_line_id,
      &flask.flask_name,
      &flask.flask_type,
      flask.passage_number,
      flask.volume,
      flask.initial_cell_density,
      flask.initial_cell_count,
      &flask.created_at,
      &flask.updated_at
    ],
  )?;
  Ok(())
}

pub fn get_flasks(db: &Connection, incubator_id: &str) -> SqliteResult<Vec<Flask>> {
  let mut stmt = db.prepare(
    "SELECT
      id, incubator_id, cell_line_id, flask_name, flask_type, passage_number, volume,
      initial_cell_density, initial_cell_count, created_at, updated_at
     FROM flasks
     WHERE incubator_id = ?1
     ORDER BY created_at ASC",
  )?;
  let flasks = stmt.query_map(rusqlite::params![incubator_id], |row| {
    Ok(Flask {
      id: row.get(0)?,
      incubator_id: row.get(1)?,
      cell_line_id: row.get(2)?,
      flask_name: row.get(3)?,
      flask_type: row.get(4)?,
      passage_number: row.get(5)?,
      volume: row.get(6)?,
      initial_cell_density: row.get(7)?,
      initial_cell_count: row.get(8)?,
      created_at: row.get(9)?,
      updated_at: row.get(10)?,
    })
  })?;

  let mut result = vec![];
  for flask in flasks {
    result.push(flask?);
  }
  Ok(result)
}

pub fn get_all_flasks(db: &Connection) -> SqliteResult<Vec<Flask>> {
  let mut stmt = db.prepare(
    "SELECT
      id, incubator_id, cell_line_id, flask_name, flask_type, passage_number, volume,
      initial_cell_density, initial_cell_count, created_at, updated_at
     FROM flasks
     ORDER BY created_at ASC",
  )?;
  let flasks = stmt.query_map([], |row| {
    Ok(Flask {
      id: row.get(0)?,
      incubator_id: row.get(1)?,
      cell_line_id: row.get(2)?,
      flask_name: row.get(3)?,
      flask_type: row.get(4)?,
      passage_number: row.get(5)?,
      volume: row.get(6)?,
      initial_cell_density: row.get(7)?,
      initial_cell_count: row.get(8)?,
      created_at: row.get(9)?,
      updated_at: row.get(10)?,
    })
  })?;

  let mut result = vec![];
  for flask in flasks {
    result.push(flask?);
  }
  Ok(result)
}

pub fn get_flask_by_id(db: &Connection, id: &str) -> SqliteResult<Option<Flask>> {
  db.query_row(
    "SELECT
      id, incubator_id, cell_line_id, flask_name, flask_type, passage_number, volume,
      initial_cell_density, initial_cell_count, created_at, updated_at
     FROM flasks
     WHERE id = ?1",
    rusqlite::params![id],
    |row| {
      Ok(Flask {
        id: row.get(0)?,
        incubator_id: row.get(1)?,
        cell_line_id: row.get(2)?,
        flask_name: row.get(3)?,
        flask_type: row.get(4)?,
        passage_number: row.get(5)?,
        volume: row.get(6)?,
        initial_cell_density: row.get(7)?,
        initial_cell_count: row.get(8)?,
        created_at: row.get(9)?,
        updated_at: row.get(10)?,
      })
    },
  )
  .optional()
}

pub fn update_flask_name(
  db: &Connection,
  id: &str,
  flask_name: Option<String>,
  updated_at: &str,
) -> SqliteResult<()> {
  db.execute(
    "UPDATE flasks
     SET flask_name = ?2,
         updated_at = ?3
     WHERE id = ?1",
    rusqlite::params![id, flask_name, updated_at],
  )?;
  Ok(())
}

pub fn update_flask_after_passage(
  db: &Connection,
  id: &str,
  passage_number: i32,
  volume: f64,
  initial_cell_density: f64,
  initial_cell_count: f64,
  updated_at: &str,
) -> SqliteResult<()> {
  db.execute(
    "UPDATE flasks
     SET passage_number = ?2,
         volume = ?3,
         initial_cell_density = ?4,
         initial_cell_count = ?5,
         updated_at = ?6
     WHERE id = ?1",
    rusqlite::params![
      id,
      passage_number,
      volume,
      initial_cell_density,
      initial_cell_count,
      updated_at
    ],
  )?;
  Ok(())
}

pub fn touch_flask_updated_at(
  db: &Connection,
  id: &str,
  updated_at: &str,
) -> SqliteResult<()> {
  db.execute(
    "UPDATE flasks
     SET updated_at = ?2
     WHERE id = ?1",
    rusqlite::params![id, updated_at],
  )?;
  Ok(())
}

pub fn delete_flask(db: &Connection, id: &str) -> SqliteResult<()> {
  db.execute(
    "DELETE FROM flask_measurements WHERE flask_id = ?1",
    rusqlite::params![id],
  )?;
  db.execute(
    "DELETE FROM flask_passage_history WHERE flask_id = ?1",
    rusqlite::params![id],
  )?;
  db.execute("DELETE FROM flasks WHERE id = ?1", rusqlite::params![id])?;
  Ok(())
}

// Cell line operations
pub fn create_cell_line(db: &Connection, cell_line: &CellLine) -> SqliteResult<()> {
  db.execute(
    "INSERT INTO cell_lines (
      id, name, doubling_time, max_density,
      yellow_alert_threshold, red_alert_threshold, created_at
    )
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
    "SELECT
      id, name, doubling_time, max_density,
      yellow_alert_threshold, red_alert_threshold, created_at
     FROM cell_lines
     ORDER BY name ASC",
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

pub fn get_cell_line_by_id(db: &Connection, id: &str) -> SqliteResult<Option<CellLine>> {
  db.query_row(
    "SELECT
      id, name, doubling_time, max_density,
      yellow_alert_threshold, red_alert_threshold, created_at
     FROM cell_lines
     WHERE id = ?1",
    rusqlite::params![id],
    |row| {
      Ok(CellLine {
        id: row.get(0)?,
        name: row.get(1)?,
        doubling_time: row.get(2)?,
        max_density: row.get(3)?,
        yellow_alert_threshold: row.get(4)?,
        red_alert_threshold: row.get(5)?,
        created_at: row.get(6)?,
      })
    },
  )
  .optional()
}

pub fn update_cell_line(
  db: &Connection,
  id: &str,
  name: &str,
  doubling_time: f64,
  max_density: f64,
  yellow_alert_threshold: f64,
  red_alert_threshold: f64,
) -> SqliteResult<()> {
  db.execute(
    "UPDATE cell_lines
     SET name = ?2,
         doubling_time = ?3,
         max_density = ?4,
         yellow_alert_threshold = ?5,
         red_alert_threshold = ?6
     WHERE id = ?1",
    rusqlite::params![
      id,
      name,
      doubling_time,
      max_density,
      yellow_alert_threshold,
      red_alert_threshold
    ],
  )?;
  Ok(())
}

pub fn delete_cell_line(db: &Connection, id: &str) -> SqliteResult<()> {
  // Explicit cleanup keeps behavior stable for old databases that predate ON DELETE CASCADE.
  db.execute(
    "DELETE FROM flask_measurements
     WHERE flask_id IN (SELECT id FROM flasks WHERE cell_line_id = ?1)",
    rusqlite::params![id],
  )?;
  db.execute(
    "DELETE FROM flask_passage_history
     WHERE flask_id IN (SELECT id FROM flasks WHERE cell_line_id = ?1)",
    rusqlite::params![id],
  )?;
  db.execute(
    "DELETE FROM flasks WHERE cell_line_id = ?1",
    rusqlite::params![id],
  )?;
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
    "SELECT id, flask_id, timestamp, measured_cell_density, volume, notes
     FROM flask_measurements
     WHERE flask_id = ?1
     ORDER BY timestamp ASC",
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
  for measurement in measurements {
    result.push(measurement?);
  }
  Ok(result)
}

pub fn get_all_measurements(db: &Connection) -> SqliteResult<Vec<FlaskMeasurement>> {
  let mut stmt = db.prepare(
    "SELECT id, flask_id, timestamp, measured_cell_density, volume, notes
     FROM flask_measurements
     ORDER BY timestamp ASC",
  )?;
  let measurements = stmt.query_map([], |row| {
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
  for measurement in measurements {
    result.push(measurement?);
  }
  Ok(result)
}

pub fn get_measurement_by_id(
  db: &Connection,
  id: &str,
) -> SqliteResult<Option<FlaskMeasurement>> {
  db.query_row(
    "SELECT id, flask_id, timestamp, measured_cell_density, volume, notes
     FROM flask_measurements
     WHERE id = ?1",
    rusqlite::params![id],
    |row| {
      Ok(FlaskMeasurement {
        id: row.get(0)?,
        flask_id: row.get(1)?,
        timestamp: row.get(2)?,
        measured_cell_density: row.get(3)?,
        volume: row.get(4)?,
        notes: row.get(5)?,
      })
    },
  )
  .optional()
}

pub fn update_measurement(
  db: &Connection,
  id: &str,
  measured_cell_density: f64,
  volume: f64,
  notes: Option<String>,
) -> SqliteResult<()> {
  db.execute(
    "UPDATE flask_measurements
     SET measured_cell_density = ?2,
         volume = ?3,
         notes = ?4
     WHERE id = ?1",
    rusqlite::params![id, measured_cell_density, volume, notes],
  )?;
  Ok(())
}

pub fn delete_measurement(db: &Connection, id: &str) -> SqliteResult<()> {
  db.execute(
    "DELETE FROM flask_measurements WHERE id = ?1",
    rusqlite::params![id],
  )?;
  Ok(())
}

pub fn get_latest_measurement_density(
  db: &Connection,
  flask_id: &str,
) -> SqliteResult<Option<f64>> {
  db.query_row(
    "SELECT measured_cell_density
     FROM flask_measurements
     WHERE flask_id = ?1
     ORDER BY timestamp DESC
     LIMIT 1",
    rusqlite::params![flask_id],
    |row| row.get(0),
  )
  .optional()
}

// Passage operations
pub fn create_passage(db: &Connection, passage: &FlaskPassageHistory) -> SqliteResult<()> {
  db.execute(
    "INSERT INTO flask_passage_history (
      id, flask_id, passage_number, timestamp,
      dilution_factor, cell_density_at_passage, volume
    )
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

pub fn get_passage_history(
  db: &Connection,
  flask_id: &str,
) -> SqliteResult<Vec<FlaskPassageHistory>> {
  let mut stmt = db.prepare(
    "SELECT id, flask_id, passage_number, timestamp, dilution_factor, cell_density_at_passage, volume
     FROM flask_passage_history
     WHERE flask_id = ?1
     ORDER BY timestamp ASC",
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
  for passage in passages {
    result.push(passage?);
  }
  Ok(result)
}

pub fn get_all_passages(db: &Connection) -> SqliteResult<Vec<FlaskPassageHistory>> {
  let mut stmt = db.prepare(
    "SELECT id, flask_id, passage_number, timestamp, dilution_factor, cell_density_at_passage, volume
     FROM flask_passage_history
     ORDER BY timestamp ASC",
  )?;
  let passages = stmt.query_map([], |row| {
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
  for passage in passages {
    result.push(passage?);
  }
  Ok(result)
}

pub fn get_passage_by_id(
  db: &Connection,
  id: &str,
) -> SqliteResult<Option<FlaskPassageHistory>> {
  db.query_row(
    "SELECT id, flask_id, passage_number, timestamp, dilution_factor, cell_density_at_passage, volume
     FROM flask_passage_history
     WHERE id = ?1",
    rusqlite::params![id],
    |row| {
      Ok(FlaskPassageHistory {
        id: row.get(0)?,
        flask_id: row.get(1)?,
        passage_number: row.get(2)?,
        timestamp: row.get(3)?,
        dilution_factor: row.get(4)?,
        cell_density_at_passage: row.get(5)?,
        volume: row.get(6)?,
      })
    },
  )
  .optional()
}

pub fn update_passage(
  db: &Connection,
  id: &str,
  dilution_factor: f64,
  cell_density_at_passage: f64,
  volume: f64,
) -> SqliteResult<()> {
  db.execute(
    "UPDATE flask_passage_history
     SET dilution_factor = ?2,
         cell_density_at_passage = ?3,
         volume = ?4
     WHERE id = ?1",
    rusqlite::params![id, dilution_factor, cell_density_at_passage, volume],
  )?;
  Ok(())
}

pub fn get_latest_passage_for_flask(
  db: &Connection,
  flask_id: &str,
) -> SqliteResult<Option<FlaskPassageHistory>> {
  db.query_row(
    "SELECT id, flask_id, passage_number, timestamp, dilution_factor, cell_density_at_passage, volume
     FROM flask_passage_history
     WHERE flask_id = ?1
     ORDER BY timestamp DESC
     LIMIT 1",
    rusqlite::params![flask_id],
    |row| {
      Ok(FlaskPassageHistory {
        id: row.get(0)?,
        flask_id: row.get(1)?,
        passage_number: row.get(2)?,
        timestamp: row.get(3)?,
        dilution_factor: row.get(4)?,
        cell_density_at_passage: row.get(5)?,
        volume: row.get(6)?,
      })
    },
  )
  .optional()
}

pub fn get_latest_passage_density(db: &Connection, flask_id: &str) -> SqliteResult<Option<f64>> {
  db.query_row(
    "SELECT cell_density_at_passage
     FROM flask_passage_history
     WHERE flask_id = ?1
     ORDER BY timestamp DESC
     LIMIT 1",
    rusqlite::params![flask_id],
    |row| row.get(0),
  )
  .optional()
}
