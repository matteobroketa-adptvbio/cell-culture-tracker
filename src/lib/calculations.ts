import { CellLine, FlaskPassageHistory, FlaskMeasurement } from "../types";

/**
 * Calculates density-dependent doubling time based on current density
 * Growth slows as cells approach maximum density
 */
function getAdjustedDoublingTime(
  currentDensity: number,
  cellLine: CellLine
): number {
  const maxDensity = cellLine.maxDensity;

  // Normalized density ratio (0 to 1)
  const densityRatio = Math.min(currentDensity / maxDensity, 0.99);

  // Doubling time increases exponentially as density approaches max
  // Formula: doublingTime = baseDT * 2^(densityRatio^2)
  const adjustedDT = cellLine.doublingTime * Math.pow(2, Math.pow(densityRatio, 2));

  return adjustedDT;
}

/**
 * Calculates theoretical cell density at a given time
 * Given exponential growth with density-dependent doubling time
 */
export function calculateTheoreticalGrowth(
  cellLine: CellLine,
  startTime: Date,
  startDensity: number,
  endTime: Date,
  measurements?: FlaskMeasurement[]
): { timestamp: Date; density: number }[] {
  const result: { timestamp: Date; density: number }[] = [];
  const timeStepMinutes = 60; // Calculate every hour
  const timeStepMs = timeStepMinutes * 60 * 1000;

  let currentTime = new Date(startTime);
  let currentDensity = startDensity;

  // If measurements exist, use them as reset points
  const sortedMeasurements = measurements?.slice().sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  ) || [];

  let measurementIndex = 0;
  let nextMeasurement = sortedMeasurements[measurementIndex];

  while (currentTime <= endTime) {
    // Check if we've passed a measurement point
    if (nextMeasurement && currentTime > new Date(nextMeasurement.timestamp)) {
      currentDensity = nextMeasurement.measuredCellDensity;
      measurementIndex++;
      nextMeasurement = sortedMeasurements[measurementIndex];
    }

    result.push({
      timestamp: new Date(currentTime),
      density: currentDensity,
    });

    // Calculate growth for next time step
    const doublingTime = getAdjustedDoublingTime(currentDensity, cellLine);
    const timeStepHours = timeStepMs / (60 * 60 * 1000);

    // Exponential growth: N(t) = N0 * 2^(t/DT)
    currentDensity = currentDensity * Math.pow(2, timeStepHours / doublingTime);

    // Don't exceed max density
    currentDensity = Math.min(currentDensity, cellLine.maxDensity);

    currentTime = new Date(currentTime.getTime() + timeStepMs);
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
 * Calculates current cell density at a specific time
 */
export function getCurrentDensity(
  cellLine: CellLine,
  passages: FlaskPassageHistory[],
  measurements: FlaskMeasurement[],
  asOfTime: Date,
  initialDensity: number,
  initialTimestamp: Date
): number {
  // Find the most recent measurement or passage before asOfTime
  const relevantMeasurements = measurements.filter(
    (m) => new Date(m.timestamp) <= asOfTime
  );
  const relevantPassages = passages.filter(
    (p) => new Date(p.timestamp) <= asOfTime
  );

  let startTime: Date = new Date(initialTimestamp);
  let startDensity: number = initialDensity;

  // Use most recent measurement
  if (relevantMeasurements.length > 0) {
    const lastMeasurement = relevantMeasurements.slice().sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    )[0];
    startTime = new Date(lastMeasurement.timestamp);
    startDensity = lastMeasurement.measuredCellDensity;
  }
  // Fallback to last passage
  else if (relevantPassages.length > 0) {
    const lastPassage = relevantPassages.slice().sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    )[0];
    startTime = new Date(lastPassage.timestamp);
    startDensity = lastPassage.cellDensityAtPassage;
  }

  // Calculate growth from start point to asOfTime
  const timeElapsedHours =
    (asOfTime.getTime() - startTime.getTime()) / (60 * 60 * 1000);

  // Account for lag after passage (6-hour lag)
  const effectiveTimeElapsed = Math.max(0, timeElapsedHours - 6);

  // Iteratively calculate density accounting for density-dependent doubling time
  let currentDensity = startDensity;
  const timeStepHours = 1;

  for (let t = 0; t < effectiveTimeElapsed; t += timeStepHours) {
    const doublingTime = getAdjustedDoublingTime(currentDensity, cellLine);
    currentDensity = currentDensity * Math.pow(2, timeStepHours / doublingTime);
    currentDensity = Math.min(currentDensity, cellLine.maxDensity);
  }

  return currentDensity;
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
 * Estimates hours required to reach a target density from current density.
 * Returns null when target is unreachable within maxHours.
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

  let density = Math.max(currentDensity, 1);
  let elapsed = 0;
  const stepHours = 0.5;

  while (elapsed <= maxHours) {
    const doublingTime = getAdjustedDoublingTime(density, cellLine);
    density = density * Math.pow(2, stepHours / doublingTime);
    density = Math.min(density, cellLine.maxDensity);
    elapsed += stepHours;

    if (density >= targetDensity) {
      return elapsed;
    }

    if (density >= cellLine.maxDensity) {
      break;
    }
  }

  return null;
}
