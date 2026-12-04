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
  operatorInitials?: string;
  notes?: string;
}

export interface Flask {
  id: string;
  incubatorId: string;
  cellLineId: string;
  flaskName?: string;
  flaskType: "T25" | "T75" | "T150";
  medium?: string;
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
  operatorInitials?: string;
}

export interface AuditEvent {
  id: string;
  timestamp: string;
  action: string;
  entityType: string;
  entityId: string;
  operatorInitials?: string;
  details?: string;
}

export interface AuditChainReport {
  valid: boolean;
  eventCount: number;
  headHash: string;
  firstInvalidSeq: number | null;
  problem: string | null;
}

export interface BackupPayload {
  version: string;
  exportedAt: string;
  incubators: Incubator[];
  cellLines: CellLine[];
  flasks: Flask[];
  plates: Plate[];
  measurements: FlaskMeasurement[];
  passages: FlaskPassageHistory[];
  plateWells: PlateWell[];
  auditEvents: AuditEvent[];
}

export interface InterventionReminder {
  id: string;
  incubatorId: string;
  flaskId?: string;
  title: string;
  dueAt: string;
  notes?: string;
  isDone: boolean;
  notifiedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Plate {
  id: string;
  incubatorId: string;
  name: string;
  format: 6 | 12 | 24 | 36 | 48 | 96;
  isMixed: boolean;
  primaryCellLineId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PlateWell {
  id: string;
  plateId: string;
  wellKey: string;
  cellLineId?: string;
  seedingDensity?: number;
  notes?: string;
  updatedAt: string;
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
