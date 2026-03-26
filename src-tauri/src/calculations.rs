use crate::models::CellLine;

/// Calculates density-dependent doubling time
pub fn get_adjusted_doubling_time(current_density: f64, cell_line: &CellLine) -> f64 {
  let max_density = cell_line.max_density;
  let density_ratio = (current_density / max_density).min(0.99);

  // Doubling time increases exponentially as density approaches max
  // Formula: doublingTime = baseDT * 2^(densityRatio^2)
  cell_line.doubling_time * (2.0_f64).powf(density_ratio * density_ratio)
}

/// Calculates theoretical cell density after time elapsed with density-dependent growth
pub fn calculate_theoretical_density(
  current_density: f64,
  hours_elapsed: f64,
  cell_line: &CellLine,
) -> f64 {
  let mut result_density = current_density;
  let time_step = 1.0; // Calculate in 1-hour steps

  let steps = (hours_elapsed / time_step).ceil() as i32;
  for _ in 0..steps {
    let adjusted_dt = get_adjusted_doubling_time(result_density, cell_line);
    result_density = result_density * (2.0_f64).powf(time_step / adjusted_dt);
    result_density = result_density.min(cell_line.max_density);
  }

  result_density
}

/// Determines flask status based on density
pub fn get_flask_status(current_density: f64, cell_line: &CellLine) -> String {
  let yellow_threshold = (cell_line.yellow_alert_threshold / 100.0) * cell_line.max_density;
  let red_threshold = (cell_line.red_alert_threshold / 100.0) * cell_line.max_density;

  if current_density >= red_threshold {
    "overconfluent".to_string()
  } else if current_density >= yellow_threshold {
    "ready".to_string()
  } else {
    "healthy".to_string()
  }
}
