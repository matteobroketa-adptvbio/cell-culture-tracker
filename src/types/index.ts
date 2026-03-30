export interface CellLine {
  id: string;
  name: string;
  doublingTime: number; // hours
  maxDensity: number; // cells/mL
  yellowAlertThreshold: number; // % of maxDensity (default 80)
  redAlertThreshold: number; // % of maxDensity (default 100)
  createdAt: string;
}

export interface Incubator {
  id: string;
  name: string;
  temperature: number; // Celsius
  description?: string;
  createdAt: string;
}

export interface FlaskMeasurement {
  id: string;
  flaskId: string;
  timestamp: string;
  measuredCellDensity: number; // cells/mL (actual measurement)
  volume: number; // mL
  notes?: string;
}

export interface Flask {
  id: string;
  incubatorId: string;
  cellLineId: string;
  flaskName?: string;
  flaskType: "T25" | "T75" | "T150";
  passageNumber: number;
  volume: number; // mL
  initialCellDensity: number; // cells/mL when created
  initialCellCount: number; // total cells
  createdAt: string;
  updatedAt: string;
}

export interface FlaskPassageHistory {
  id: string;
  flaskId: string;
  passageNumber: number;
  timestamp: string;
  dilutionFactor: number; // e.g., 3 for 1:3
  cellDensityAtPassage: number; // cells/mL after dilution
  volume: number; // mL
}

export interface GrowthData {
  timestamp: string;
  theoreticalDensity: number;
  measuredDensity?: number;
}

export interface UIState {
  selectedIncubatorId: string | null;
  selectedFlaskId: string | null;
  selectedFlaskIds: Set<string>; // for batch operations
  showFlaskDetails: boolean;
}
