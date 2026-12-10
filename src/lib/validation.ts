// Input rules for backend commands, mirrored from src-tauri/src/commands.rs.
//
// The desktop app enforces these in Rust. Browser mode stores data in
// localStorage through the mock in api.ts, which used to accept anything, so a
// browser-made backup could hold values the desktop app rejects. The mock now
// runs validateCommandArgs before every command.
//
// tests/fixtures/command-validation.json lists the cases both sides must agree
// on: tests/validation.test.cjs runs them through the mock, and a Rust test in
// commands.rs runs them through the Rust validators. Keep messages identical.

type Args = Record<string, unknown>;

class ValidationError extends Error {}

function fail(message: string): never {
  throw new ValidationError(message);
}

function num(value: unknown): number {
  return typeof value === "number" ? value : Number(value);
}

function text(value: unknown): string {
  return typeof value === "string" ? value : value === undefined || value === null ? "" : String(value);
}

// Mirrors normalize_optional_text: trimmed, empty means absent.
function optionalText(value: unknown): string | undefined {
  const trimmed = text(value).trim();
  return trimmed ? trimmed : undefined;
}

function requireText(field: string, value: unknown): void {
  if (!text(value).trim()) {
    fail(`${field} is required`);
  }
}

function positive(field: string, value: unknown): void {
  const n = num(value);
  if (!Number.isFinite(n) || n <= 0) {
    fail(`${field} must be greater than 0`);
  }
}

function nonNegative(field: string, value: unknown): void {
  const n = num(value);
  if (!Number.isFinite(n) || n < 0) {
    fail(`${field} cannot be negative`);
  }
}

function nonNegativeInt(field: string, value: unknown): void {
  if (num(value) < 0) {
    fail(`${field} cannot be negative`);
  }
}

function percentage(field: string, value: unknown): void {
  const n = num(value);
  if (!Number.isFinite(n) || n < 0 || n > 200) {
    fail(`${field} must be between 0 and 200`);
  }
}

// Rust measures String::len in UTF-8 bytes, so do the same here.
function byteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

function maxLength(message: string, value: string | undefined, limit = 80): void {
  if (value !== undefined && byteLength(value) > limit) {
    fail(message);
  }
}

function temperature(value: unknown): void {
  const n = num(value);
  if (!Number.isFinite(n) || n < 0 || n > 60) {
    fail("Temperature must be between 0 and 60°C");
  }
}

function cellLineThresholds(yellow: unknown, red: unknown): void {
  percentage("Yellow alert threshold", yellow);
  percentage("Red alert threshold", red);
  if (num(yellow) > num(red)) {
    fail("Yellow alert threshold cannot exceed red alert threshold");
  }
}

function flaskType(value: unknown): void {
  if (!["T25", "T75", "T150"].includes(text(value).trim())) {
    fail("Flask type must be one of: T25, T75, T150");
  }
}

function plateName(value: unknown): void {
  const trimmed = text(value).trim();
  if (!trimmed) {
    fail("Plate name is required");
  }
  maxLength("Plate name must be 80 characters or fewer", trimmed);
}

function plateFormat(value: unknown): void {
  if (![6, 12, 24, 36, 48, 96].includes(num(value))) {
    fail("Plate format must be one of: 6, 12, 24, 36, 48, 96");
  }
}

function operatorInitials(value: unknown): void {
  const initials = optionalText(value)?.toUpperCase();
  if (initials === undefined) {
    return;
  }
  if (initials.length > 12) {
    fail("Operator initials must be 12 characters or fewer");
  }
  if (!/^[A-Z0-9_-]+$/.test(initials)) {
    fail("Operator initials can only contain letters, numbers, '-' or '_'");
  }
}

function cellLine(args: Args): void {
  requireText("Cell line name", args.name);
  positive("Doubling time", args.doublingTime);
  positive("Max density", args.maxDensity);
  cellLineThresholds(args.yellowAlertThreshold, args.redAlertThreshold);
}

// Same checks, in the same order, as the matching Rust command, up to the
// point where it opens the database. Lookups that need data (not found,
// duplicate names) stay in the mock itself.
const rules: Record<string, (args: Args) => void> = {
  create_incubator(args) {
    requireText("Incubator name", args.name);
    temperature(args.temperature);
  },
  update_incubator(args) {
    requireText("Incubator id", args.id);
    requireText("Incubator name", args.name);
    temperature(args.temperature);
  },
  create_cell_line: cellLine,
  update_cell_line(args) {
    requireText("Cell line id", args.id);
    cellLine(args);
  },
  create_flask(args) {
    if (!text(args.incubatorId).trim() || !text(args.cellLineId).trim()) {
      fail("Incubator id and cell line id are required");
    }
    positive("Volume", args.volume);
    nonNegativeInt("Passage number", args.passageNumber);
    nonNegative("Initial cell density", args.initialCellDensity);
    nonNegative("Initial cell count", args.initialCellCount);
    maxLength("Flask name must be 80 characters or fewer", optionalText(args.flaskName));
    maxLength("Medium must be 80 characters or fewer", optionalText(args.medium));
    flaskType(args.flaskType);
  },
  update_flask_name(args) {
    requireText("Flask id", args.id);
    maxLength("Flask name must be 80 characters or fewer", optionalText(args.flaskName));
  },
  update_flask_medium(args) {
    requireText("Flask id", args.id);
    maxLength("Medium must be 80 characters or fewer", optionalText(args.medium));
  },
  create_plate(args) {
    requireText("Incubator id", args.incubatorId);
    plateName(args.name);
    plateFormat(args.format);
    if (!args.isMixed && !optionalText(args.primaryCellLineId)) {
      fail("Primary cell line is required when plate is not mixed");
    }
  },
  set_plate_wells(args) {
    requireText("Plate id", args.plateId);
    if (!Array.isArray(args.wellKeys) || args.wellKeys.length === 0) {
      fail("At least one well key is required");
    }
    if (args.seedingDensity !== undefined && args.seedingDensity !== null) {
      nonNegative("Seeding density", args.seedingDensity);
    }
  },
  add_measurement(args) {
    requireText("Flask id", args.flaskId);
    nonNegative("Measured cell density", args.measuredCellDensity);
    positive("Volume", args.volume);
    operatorInitials(args.operatorInitials);
  },
  edit_measurement(args) {
    requireText("Measurement id", args.id);
    nonNegative("Measured cell density", args.measuredCellDensity);
    positive("Volume", args.volume);
    operatorInitials(args.operatorInitials);
  },
  passage_flask(args) {
    requireText("Flask id", args.flaskId);
    operatorInitials(args.operatorInitials);
    positive("Dilution factor", args.dilutionFactor);
    positive("Volume", args.volume);
  },
  batch_passage_flasks(args) {
    if (!Array.isArray(args.flaskIds) || args.flaskIds.length === 0) {
      fail("At least one flask id is required");
    }
    operatorInitials(args.operatorInitials);
    if (args.flaskIds.some((id) => !text(id).trim())) {
      fail("Flask ids cannot be blank");
    }
    positive("Dilution factor", args.dilutionFactor);
    positive("Volume", args.volume);
  },
  edit_passage(args) {
    requireText("Passage id", args.id);
    positive("Dilution factor", args.dilutionFactor);
    positive("Volume", args.volume);
    operatorInitials(args.operatorInitials);
  },
};

export function validateCommandArgs(command: string, args: Args = {}): void {
  rules[command]?.(args);
}

export const validatedCommands = Object.keys(rules);
