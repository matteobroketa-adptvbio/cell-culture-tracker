//! Density bookkeeping used by the native commands.
//!
//! Growth projection lives in the frontend (src/lib/calculations.ts); the
//! backend only needs the last recorded density when it computes a passage.
//! The earlier Rust copy of the growth model was never called and has been
//! removed so the two cannot drift apart.

use chrono::{DateTime, Utc};

fn parse_instant(timestamp: &str) -> Option<DateTime<Utc>> {
  DateTime::parse_from_rfc3339(timestamp)
    .ok()
    .map(|t| t.with_timezone(&Utc))
}

/// True when `candidate` is a later instant than `current`. Compares parsed
/// RFC 3339 instants, so "Z" and "+00:00" or differing fractional digits do
/// not decide the order; falls back to text order if either fails to parse.
pub fn is_later(candidate: &str, current: &str) -> bool {
  match (parse_instant(candidate), parse_instant(current)) {
    (Some(a), Some(b)) => a > b,
    _ => candidate > current,
  }
}

/// Density from the most recent of the last measurement and the last passage.
/// On a tie the passage wins, since its density is the post-split value.
pub fn latest_recorded_density(
  measurement: Option<(&str, f64)>,
  passage: Option<(&str, f64)>,
  initial_density: f64,
) -> f64 {
  match (measurement, passage) {
    (Some((mt, md)), Some((pt, pd))) => {
      if is_later(mt, pt) {
        md
      } else {
        pd
      }
    }
    (Some((_, md)), None) => md,
    (None, Some((_, pd))) => pd,
    (None, None) => initial_density,
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn passage_after_measurement_wins() {
    let d = latest_recorded_density(
      Some(("2026-01-01T10:00:00Z", 1.0e6)),
      Some(("2026-01-02T10:00:00+00:00", 1.0e5)),
      5.0e4,
    );
    assert_eq!(d, 1.0e5);
  }

  #[test]
  fn measurement_after_passage_wins() {
    let d = latest_recorded_density(
      Some(("2026-01-03T10:00:00Z", 4.0e5)),
      Some(("2026-01-02T10:00:00Z", 1.0e5)),
      5.0e4,
    );
    assert_eq!(d, 4.0e5);
  }

  #[test]
  fn tie_prefers_passage() {
    let d = latest_recorded_density(
      Some(("2026-01-02T10:00:00Z", 1.0e6)),
      Some(("2026-01-02T10:00:00.000+00:00", 1.0e5)),
      0.0,
    );
    assert_eq!(d, 1.0e5);
  }

  #[test]
  fn falls_back_to_initial_density() {
    assert_eq!(latest_recorded_density(None, None, 3.0e4), 3.0e4);
  }

  #[test]
  fn instants_not_text_decide_order() {
    // Offsets differ, so text order would get both of these wrong.
    assert!(is_later("2026-01-02T11:00:00+01:00", "2026-01-02T09:59:59Z"));
    assert!(!is_later("2026-01-02T10:00:00+01:00", "2026-01-02T09:30:00Z"));
  }
}
