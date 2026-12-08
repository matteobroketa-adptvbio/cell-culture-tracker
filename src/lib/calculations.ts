import { CellLine, FlaskPassageHistory, FlaskMeasurement } from "../types";

/** Hours after seeding or passaging before cells resume growth. */
export const POST_PASSAGE_LAG_HOURS = 6;

const MS_PER_HOUR = 60 * 60 * 1000;

function hoursBetween(from: Date, to: Date): number {
  return (to.getTime() - from.getTime()) / MS_PER_HOUR;
}

function hasUsableGrowthParameters(cellLine: CellLine): boolean {
  return (
    Number.isFinite(cellLine.doublingTime) &&
    cellLine.doublingTime > 0 &&
    Number.isFinite(cellLine.maxDensity) &&
    cellLine.maxDensity > 0
  );
}

/**
 * Logistic growth projection.
 *
 * At low density the culture doubles every `doublingTime` hours; growth slows
 * smoothly to zero as density approaches `maxDensity`:
 *
 *   N(t) = K / (1 + ((K - N0) / N0) * e^(-r t)),  r = ln 2 / doublingTime
 *
 * The closed form is exact for any elapsed time, so results do not depend on
 * a step size. A recorded density at or above `maxDensity` is returned as is.
 */
export function projectDensity(
  startDensity: number,
  hoursElapsed: number,
  cellLine: CellLine,
): number {
  if (!Number.isFinite(startDensity) || startDensity <= 0) return Math.max(0, startDensity || 0);
  if (!Number.isFinite(hoursElapsed) || hoursElapsed <= 0) return startDensity;
  if (!hasUsableGrowthParameters(cellLine)) return startDensity;

  const capacity = cellLine.maxDensity;
  if (startDensity >= capacity) return startDensity;

  const rate = Math.LN2 / cellLine.doublingTime;
  return capacity / (1 + ((capacity - startDensity) / startDensity) * Math.exp(-rate * hoursElapsed));
}

type DensityAnchor = { time: Date; density: number; lagHours: number };

/**
 * The record a projection starts from: the most recent measurement or passage
 * at or before `asOfTime`, else the flask's seeding. Passages and seeding are
 * followed by a lag; a measurement is not, because it does not disturb the
 * culture. On a tie the passage wins, since it records the post-split density.
 */
function latestAnchor(
  passages: FlaskPassageHistory[],
  measurements: FlaskMeasurement[],
  asOfTime: Date,
  initialDensity: number,
  initialTimestamp: Date,
): DensityAnchor {
  let anchor: DensityAnchor = {
    time: new Date(initialTimestamp),
    density: initialDensity,
    lagHours: POST_PASSAGE_LAG_HOURS,
  };
  const consider = (candidate: DensityAnchor, winsTies: boolean) => {
    if (candidate.time > asOfTime || Number.isNaN(candidate.time.getTime())) return;
    if (candidate.time > anchor.time || (winsTies && candidate.time.getTime() === anchor.time.getTime())) {
      anchor = candidate;
    }
  };
  for (const m of measurements) {
    consider({ time: new Date(m.timestamp), density: m.measuredCellDensity, lagHours: 0 }, false);
  }
  for (const p of passages) {
    consider(
      { time: new Date(p.timestamp), density: p.cellDensityAtPassage, lagHours: POST_PASSAGE_LAG_HOURS },
      true,
    );
  }
  return anchor;
}

function densityFromAnchor(anchor: DensityAnchor, at: Date, cellLine: CellLine): number {
  const growingHours = Math.max(0, hoursBetween(anchor.time, at) - anchor.lagHours);
  return projectDensity(anchor.density, growingHours, cellLine);
}

/**
 * Hourly points for the growth chart, from `startTime` to `endTime`.
 *
 * Each point is projected from the latest record at or before it, so the
 * chart matches getCurrentDensity. Pass the flask's passages: its stored
 * initial density is overwritten by every passage, so without them the chart
 * would start from the wrong density. When passages exist, points before the
 * first recorded event are omitted because the seeding density is no longer
 * known.
 */
export function calculateTheoreticalGrowth(
  cellLine: CellLine,
  startTime: Date,
  startDensity: number,
  endTime: Date,
  measurements: FlaskMeasurement[] = [],
  passages: FlaskPassageHistory[] = [],
): { timestamp: Date; density: number }[] {
  const result: { timestamp: Date; density: number }[] = [];
  const stepMs = MS_PER_HOUR;

  let firstKnown = new Date(startTime);
  if (passages.length > 0) {
    const eventTimes = [...passages.map((p) => p.timestamp), ...measurements.map((m) => m.timestamp)]
      .map((t) => new Date(t).getTime())
      .filter((t) => !Number.isNaN(t));
    firstKnown = new Date(Math.min(...eventTimes));
  }

  for (let t = firstKnown.getTime(); t <= endTime.getTime(); t += stepMs) {
    const at = new Date(t);
    const anchor = latestAnchor(passages, measurements, at, startDensity, startTime);
    result.push({ timestamp: at, density: densityFromAnchor(anchor, at, cellLine) });
  }

  return result;
}

/**
 * Calculates the color status of a flask based on current density
 */
export function getFlaskStatus(
  currentDensity: number,
  cellLine: CellLine
): "healthy" | "ready" | "overconfluent" {
  const yellowThreshold =
    (cellLine.yellowAlertThreshold / 100) * cellLine.maxDensity;
  const redThreshold =
    (cellLine.redAlertThreshold / 100) * cellLine.maxDensity;

  if (currentDensity >= redThreshold) {
    return "overconfluent";
  }
  if (currentDensity >= yellowThreshold) {
    return "ready";
  }
  return "healthy";
}

/**
 * Projected cell density at `asOfTime`, starting from the flask's most recent
 * record (measurement, passage, or seeding).
 */
export function getCurrentDensity(
  cellLine: CellLine,
  passages: FlaskPassageHistory[],
  measurements: FlaskMeasurement[],
  asOfTime: Date,
  initialDensity: number,
  initialTimestamp: Date
): number {
  const anchor = latestAnchor(passages, measurements, asOfTime, initialDensity, initialTimestamp);
  return densityFromAnchor(anchor, asOfTime, cellLine);
}

/**
 * Returns the latest recorded volume from measurement/passage history.
 * Falls back to the flask base volume when no history exists.
 */
export function getLatestRecordedVolume(
  passages: FlaskPassageHistory[],
  measurements: FlaskMeasurement[],
  fallbackVolume: number,
  asOfTime: Date = new Date(),
): number {
  const latestMeasurement = measurements
    .filter((m) => new Date(m.timestamp) <= asOfTime)
    .slice()
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())[0];

  const latestPassage = passages
    .filter((p) => new Date(p.timestamp) <= asOfTime)
    .slice()
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())[0];

  if (!latestMeasurement && !latestPassage) {
    return fallbackVolume;
  }
  if (!latestMeasurement) {
    return latestPassage!.volume;
  }
  if (!latestPassage) {
    return latestMeasurement.volume;
  }

  return new Date(latestMeasurement.timestamp) >= new Date(latestPassage.timestamp)
    ? latestMeasurement.volume
    : latestPassage.volume;
}

/**
 * Hours of growth needed to go from `currentDensity` to `targetDensity` under
 * the logistic model (closed form, no stepping). Returns 0 when the target is
 * already reached, and null when it cannot be reached within `maxHours`:
 * at or above `maxDensity` the logistic curve never arrives.
 */
export function estimateHoursToDensity(
  currentDensity: number,
  targetDensity: number,
  cellLine: CellLine,
  maxHours = 240,
): number | null {
  if (!Number.isFinite(currentDensity) || !Number.isFinite(targetDensity)) {
    return null;
  }
  if (targetDensity <= currentDensity) {
    return 0;
  }
  if (currentDensity <= 0 || !hasUsableGrowthParameters(cellLine)) {
    return null;
  }
  const capacity = cellLine.maxDensity;
  if (targetDensity >= capacity) {
    return null;
  }

  const rate = Math.LN2 / cellLine.doublingTime;
  const hours =
    Math.log((targetDensity * (capacity - currentDensity)) / (currentDensity * (capacity - targetDensity))) / rate;

  return hours <= maxHours ? hours : null;
}
