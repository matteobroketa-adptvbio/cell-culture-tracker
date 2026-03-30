import {
  CellLine,
  Flask,
  FlaskMeasurement,
  FlaskPassageHistory,
  Incubator,
} from "../types";

type InvokeFn = (command: string, args?: Record<string, unknown>) => Promise<any>;

const STORAGE_KEYS = {
  cellLines: "cellLines",
  incubators: "incubators",
  flasks: "flasks",
  measurements: "measurements",
  passages: "passages",
} as const;

function nowIso(): string {
  return new Date().toISOString();
}

function newId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function getStore<T>(key: string): T[] {
  try {
    return JSON.parse(localStorage.getItem(key) || "[]") as T[];
  } catch {
    return [];
  }
}

function setStore<T>(key: string, value: T[]): void {
  localStorage.setItem(key, JSON.stringify(value));
}

function normalizeFlaskType(value: unknown): Flask["flaskType"] {
  return value === "T25" || value === "T75" || value === "T150" ? value : "T75";
}

function normalizeFlask(flask: Flask): Flask {
  const normalizedName = typeof flask.flaskName === "string" ? flask.flaskName.trim() : "";
  return {
    ...flask,
    flaskName: normalizedName || undefined,
    flaskType: normalizeFlaskType((flask as Partial<Flask>).flaskType),
  };
}

function getMockFlasks(): Flask[] {
  return getStore<Flask>(STORAGE_KEYS.flasks).map(normalizeFlask);
}

function setMockFlasks(flasks: Flask[]): void {
  setStore(STORAGE_KEYS.flasks, flasks.map(normalizeFlask));
}

function getLatestMockDensity(
  flask: Flask,
  passages: FlaskPassageHistory[],
  measurements: FlaskMeasurement[],
): number {
  const latestMeasurement = measurements
    .filter((m) => m.flaskId === flask.id)
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())[0];
  if (latestMeasurement) {
    return latestMeasurement.measuredCellDensity;
  }

  const latestPassage = passages
    .filter((p) => p.flaskId === flask.id)
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())[0];
  if (latestPassage) {
    return latestPassage.cellDensityAtPassage;
  }

  return flask.initialCellDensity;
}

function escapeCsv(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }
  const str = String(value);
  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, "\"\"")}"`;
  }
  return str;
}

function toCsv(headers: string[], rows: unknown[][]): string {
  const lines: string[] = [];
  lines.push(headers.map((h) => escapeCsv(h)).join(","));
  for (const row of rows) {
    lines.push(row.map((v) => escapeCsv(v)).join(","));
  }
  return `${lines.join("\n")}\n`;
}

// Mock implementation for browser-only workflow.
const createMockInvoke = (): InvokeFn => {
  const touchMockFlask = (flaskId: string) => {
    const flasks = getMockFlasks();
    const flaskIndex = flasks.findIndex((flask) => flask.id === flaskId);
    if (flaskIndex >= 0) {
      flasks[flaskIndex] = {
        ...flasks[flaskIndex],
        updatedAt: nowIso(),
      };
      setMockFlasks(flasks);
    }
  };

  const executeMockPassage = (
    flaskId: string,
    dilutionFactor: number,
    volume: number,
  ): FlaskPassageHistory => {
    const flasks = getMockFlasks();
    const passages = getStore<FlaskPassageHistory>(STORAGE_KEYS.passages);
    const measurements = getStore<FlaskMeasurement>(STORAGE_KEYS.measurements);
    const flaskIndex = flasks.findIndex((flask) => flask.id === flaskId);
    if (flaskIndex < 0) {
      throw new Error("Flask not found");
    }

    const flask = flasks[flaskIndex];
    const sourceDensity = getLatestMockDensity(flask, passages, measurements);
    const cellDensityAtPassage = sourceDensity / dilutionFactor;

    const newPassage: FlaskPassageHistory = {
      id: newId(),
      flaskId,
      passageNumber: flask.passageNumber + 1,
      dilutionFactor,
      cellDensityAtPassage,
      volume,
      timestamp: nowIso(),
    };
    passages.push(newPassage);
    setStore(STORAGE_KEYS.passages, passages);

    flasks[flaskIndex] = {
      ...flask,
      passageNumber: newPassage.passageNumber,
      volume,
      initialCellDensity: cellDensityAtPassage,
      initialCellCount: cellDensityAtPassage * volume,
      updatedAt: nowIso(),
    };
    setMockFlasks(flasks);

    return newPassage;
  };

  return async (command: string, args: Record<string, unknown> = {}) => {
    switch (command) {
      case "create_cell_line": {
        const cellLines = getStore<CellLine>(STORAGE_KEYS.cellLines);
        const newCellLine: CellLine = {
          id: newId(),
          name: String(args.name || "").trim(),
          doublingTime: Number(args.doublingTime),
          maxDensity: Number(args.maxDensity),
          yellowAlertThreshold: Number(args.yellowAlertThreshold),
          redAlertThreshold: Number(args.redAlertThreshold),
          createdAt: nowIso(),
        };
        cellLines.push(newCellLine);
        setStore(STORAGE_KEYS.cellLines, cellLines);
        return newCellLine;
      }

      case "get_cell_lines":
        return getStore<CellLine>(STORAGE_KEYS.cellLines);

      case "update_cell_line": {
        const cellLines = getStore<CellLine>(STORAGE_KEYS.cellLines);
        const index = cellLines.findIndex((line) => line.id === args.id);
        if (index < 0) {
          throw new Error("Cell line not found");
        }
        cellLines[index] = {
          ...cellLines[index],
          name: String(args.name || cellLines[index].name),
          doublingTime: Number(args.doublingTime),
          maxDensity: Number(args.maxDensity),
          yellowAlertThreshold: Number(args.yellowAlertThreshold),
          redAlertThreshold: Number(args.redAlertThreshold),
        };
        setStore(STORAGE_KEYS.cellLines, cellLines);
        return cellLines[index];
      }

      case "delete_cell_line": {
        const id = String(args.id);
        const cellLines = getStore<CellLine>(STORAGE_KEYS.cellLines).filter((line) => line.id !== id);
        setStore(STORAGE_KEYS.cellLines, cellLines);

        const flasks = getMockFlasks();
        const removedFlaskIds = new Set(
          flasks.filter((flask) => flask.cellLineId === id).map((flask) => flask.id),
        );
        setMockFlasks(flasks.filter((flask) => flask.cellLineId !== id));
        setStore(
          STORAGE_KEYS.measurements,
          getStore<FlaskMeasurement>(STORAGE_KEYS.measurements).filter(
            (measurement) => !removedFlaskIds.has(measurement.flaskId),
          ),
        );
        setStore(
          STORAGE_KEYS.passages,
          getStore<FlaskPassageHistory>(STORAGE_KEYS.passages).filter(
            (passage) => !removedFlaskIds.has(passage.flaskId),
          ),
        );
        return undefined;
      }

      case "create_incubator": {
        const incubators = getStore<Incubator>(STORAGE_KEYS.incubators);
        const newIncubator: Incubator = {
          id: newId(),
          name: String(args.name || "").trim(),
          temperature: Number(args.temperature),
          description: args.description ? String(args.description) : undefined,
          createdAt: nowIso(),
        };
        incubators.push(newIncubator);
        setStore(STORAGE_KEYS.incubators, incubators);
        return newIncubator;
      }

      case "get_incubators":
        return getStore<Incubator>(STORAGE_KEYS.incubators);

      case "update_incubator": {
        const incubators = getStore<Incubator>(STORAGE_KEYS.incubators);
        const index = incubators.findIndex((incubator) => incubator.id === args.id);
        if (index < 0) {
          throw new Error("Incubator not found");
        }
        incubators[index] = {
          ...incubators[index],
          name: String(args.name || incubators[index].name),
          temperature: Number(args.temperature),
          description: args.description ? String(args.description) : undefined,
        };
        setStore(STORAGE_KEYS.incubators, incubators);
        return incubators[index];
      }

      case "delete_incubator": {
        const id = String(args.id);
        setStore(
          STORAGE_KEYS.incubators,
          getStore<Incubator>(STORAGE_KEYS.incubators).filter((incubator) => incubator.id !== id),
        );

        const flasks = getMockFlasks();
        const removedFlaskIds = new Set(
          flasks.filter((flask) => flask.incubatorId === id).map((flask) => flask.id),
        );
        setMockFlasks(flasks.filter((flask) => flask.incubatorId !== id));
        setStore(
          STORAGE_KEYS.measurements,
          getStore<FlaskMeasurement>(STORAGE_KEYS.measurements).filter(
            (measurement) => !removedFlaskIds.has(measurement.flaskId),
          ),
        );
        setStore(
          STORAGE_KEYS.passages,
          getStore<FlaskPassageHistory>(STORAGE_KEYS.passages).filter(
            (passage) => !removedFlaskIds.has(passage.flaskId),
          ),
        );
        return undefined;
      }

      case "create_flask": {
        const flasks = getMockFlasks();
        const createdAt = nowIso();
        const newFlask: Flask = {
          id: newId(),
          incubatorId: String(args.incubatorId),
          cellLineId: String(args.cellLineId),
          flaskName: args.flaskName ? String(args.flaskName).trim() : undefined,
          flaskType: String(args.flaskType || "T75") as Flask["flaskType"],
          volume: Number(args.volume),
          passageNumber: Number(args.passageNumber),
          initialCellDensity: Number(args.initialCellDensity),
          initialCellCount: Number(args.initialCellCount),
          createdAt,
          updatedAt: createdAt,
        };
        flasks.push(newFlask);
        setMockFlasks(flasks);
        return newFlask;
      }

      case "update_flask_name": {
        const id = String(args.id);
        const flasks = getMockFlasks();
        const index = flasks.findIndex((flask) => flask.id === id);
        if (index < 0) {
          throw new Error("Flask not found");
        }
        const normalizedName = args.flaskName ? String(args.flaskName).trim() : "";
        flasks[index] = {
          ...flasks[index],
          flaskName: normalizedName || undefined,
          updatedAt: nowIso(),
        };
        setMockFlasks(flasks);
        return flasks[index];
      }

      case "get_flasks": {
        const incubatorId = String(args.incubatorId);
        return getMockFlasks().filter(
          (flask) => flask.incubatorId === incubatorId,
        );
      }

      case "delete_flask": {
        const id = String(args.id);
        setMockFlasks(getMockFlasks().filter((flask) => flask.id !== id));
        setStore(
          STORAGE_KEYS.measurements,
          getStore<FlaskMeasurement>(STORAGE_KEYS.measurements).filter(
            (measurement) => measurement.flaskId !== id,
          ),
        );
        setStore(
          STORAGE_KEYS.passages,
          getStore<FlaskPassageHistory>(STORAGE_KEYS.passages).filter(
            (passage) => passage.flaskId !== id,
          ),
        );
        return undefined;
      }

      case "add_measurement": {
        const measurements = getStore<FlaskMeasurement>(STORAGE_KEYS.measurements);
        const newMeasurement: FlaskMeasurement = {
          id: newId(),
          flaskId: String(args.flaskId),
          timestamp: nowIso(),
          measuredCellDensity: Number(args.measuredCellDensity),
          volume: Number(args.volume),
          notes: args.notes ? String(args.notes) : undefined,
        };
        measurements.push(newMeasurement);
        setStore(STORAGE_KEYS.measurements, measurements);
        touchMockFlask(newMeasurement.flaskId);
        return newMeasurement;
      }

      case "get_measurements": {
        const flaskId = String(args.flaskId);
        return getStore<FlaskMeasurement>(STORAGE_KEYS.measurements)
          .filter((measurement) => measurement.flaskId === flaskId)
          .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
      }

      case "edit_measurement": {
        const measurements = getStore<FlaskMeasurement>(STORAGE_KEYS.measurements);
        const index = measurements.findIndex((measurement) => measurement.id === args.id);
        if (index < 0) {
          throw new Error("Measurement not found");
        }
        measurements[index] = {
          ...measurements[index],
          measuredCellDensity: Number(args.measuredCellDensity),
          volume: Number(args.volume),
          notes: args.notes ? String(args.notes) : undefined,
        };
        setStore(STORAGE_KEYS.measurements, measurements);
        touchMockFlask(measurements[index].flaskId);
        return measurements[index];
      }

      case "delete_measurement": {
        const id = String(args.id);
        const existing = getStore<FlaskMeasurement>(STORAGE_KEYS.measurements).find(
          (measurement) => measurement.id === id,
        );
        setStore(
          STORAGE_KEYS.measurements,
          getStore<FlaskMeasurement>(STORAGE_KEYS.measurements).filter(
            (measurement) => measurement.id !== id,
          ),
        );
        if (existing) {
          touchMockFlask(existing.flaskId);
        }
        return undefined;
      }

      case "passage_flask": {
        const flaskId = String(args.flaskId);
        const dilutionFactor = Number(args.dilutionFactor);
        const volume = Number(args.volume);
        return executeMockPassage(flaskId, dilutionFactor, volume);
      }

      case "get_passage_history": {
        const flaskId = String(args.flaskId);
        return getStore<FlaskPassageHistory>(STORAGE_KEYS.passages)
          .filter((passage) => passage.flaskId === flaskId)
          .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
      }

      case "edit_passage": {
        const passages = getStore<FlaskPassageHistory>(STORAGE_KEYS.passages);
        const passageIndex = passages.findIndex((passage) => passage.id === args.id);
        if (passageIndex < 0) {
          throw new Error("Passage not found");
        }

        const existing = passages[passageIndex];
        const dilutionFactor = Number(args.dilutionFactor);
        const volume = Number(args.volume);
        const sourceDensity = existing.cellDensityAtPassage * existing.dilutionFactor;
        const recalculatedDensity = sourceDensity / dilutionFactor;

        passages[passageIndex] = {
          ...existing,
          dilutionFactor,
          volume,
          cellDensityAtPassage: recalculatedDensity,
        };
        setStore(STORAGE_KEYS.passages, passages);
        touchMockFlask(existing.flaskId);

        // Update flask snapshot if this is the latest passage for the flask.
        const latestPassage = passages
          .filter((passage) => passage.flaskId === existing.flaskId)
          .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())[0];
        if (latestPassage && latestPassage.id === existing.id) {
          const flasks = getMockFlasks();
          const flaskIndex = flasks.findIndex((flask) => flask.id === existing.flaskId);
          if (flaskIndex >= 0) {
            flasks[flaskIndex] = {
              ...flasks[flaskIndex],
              passageNumber: existing.passageNumber,
              volume,
              initialCellDensity: recalculatedDensity,
              initialCellCount: recalculatedDensity * volume,
              updatedAt: nowIso(),
            };
            setMockFlasks(flasks);
          }
        }

        return passages[passageIndex];
      }

      case "batch_passage_flasks": {
        const flaskIds = (args.flaskIds as string[]) || [];
        const dilutionFactor = Number(args.dilutionFactor);
        const volume = Number(args.volume);
        const results: FlaskPassageHistory[] = [];

        for (const flaskId of flaskIds) {
          results.push(executeMockPassage(flaskId, dilutionFactor, volume));
        }
        return results;
      }

      case "export_to_csv": {
        const incubators = getStore<Incubator>(STORAGE_KEYS.incubators);
        const cellLines = getStore<CellLine>(STORAGE_KEYS.cellLines);
        const flasks = getMockFlasks();
        const measurements = getStore<FlaskMeasurement>(STORAGE_KEYS.measurements);
        const passages = getStore<FlaskPassageHistory>(STORAGE_KEYS.passages);

        const headers = [
          "recordType",
          "id",
          "flaskType",
          "incubatorId",
          "cellLineId",
          "flaskId",
          "name",
          "timestamp",
          "passageNumber",
          "measuredCellDensity",
          "dilutionFactor",
          "cellDensityAtPassage",
          "volume",
          "temperature",
          "notes",
          "createdAt",
          "updatedAt",
        ];

        const rows: unknown[][] = [];
        for (const incubator of incubators) {
          rows.push([
            "incubator",
            incubator.id,
            "",
            incubator.id,
            "",
            "",
            incubator.name,
            "",
            "",
            "",
            "",
            "",
            "",
            incubator.temperature,
            incubator.description || "",
            incubator.createdAt,
            "",
          ]);
        }
        for (const line of cellLines) {
          rows.push([
            "cellLine",
            line.id,
            "",
            "",
            line.id,
            "",
            line.name,
            "",
            "",
            "",
            "",
            "",
            line.maxDensity,
            line.doublingTime,
            `yellow=${line.yellowAlertThreshold};red=${line.redAlertThreshold}`,
            line.createdAt,
            "",
          ]);
        }
        for (const flask of flasks) {
          rows.push([
            "flask",
            flask.id,
            flask.flaskType,
            flask.incubatorId,
            flask.cellLineId,
            flask.id,
            flask.flaskName || "",
            "",
            flask.passageNumber,
            flask.initialCellDensity,
            "",
            "",
            flask.volume,
            "",
            `initialCellCount=${flask.initialCellCount}`,
            flask.createdAt,
            flask.updatedAt,
          ]);
        }
        for (const measurement of measurements) {
          rows.push([
            "measurement",
            measurement.id,
            flasks.find((f) => f.id === measurement.flaskId)?.flaskType || "",
            "",
            "",
            measurement.flaskId,
            "",
            measurement.timestamp,
            "",
            measurement.measuredCellDensity,
            "",
            "",
            measurement.volume,
            "",
            measurement.notes || "",
            "",
            "",
          ]);
        }
        for (const passage of passages) {
          rows.push([
            "passage",
            passage.id,
            flasks.find((f) => f.id === passage.flaskId)?.flaskType || "",
            "",
            "",
            passage.flaskId,
            "",
            passage.timestamp,
            passage.passageNumber,
            "",
            passage.dilutionFactor,
            passage.cellDensityAtPassage,
            passage.volume,
            "",
            "",
            "",
            "",
          ]);
        }

        return toCsv(headers, rows);
      }

      default:
        throw new Error(`Unknown command: ${command}`);
    }
  };
};

// Try to load Tauri invoke, fall back to mock implementation.
let invoke: InvokeFn;
try {
  const tauriModule = (window as any).__TAURI_CORE__;
  if (tauriModule && typeof tauriModule.invoke === "function") {
    invoke = tauriModule.invoke;
  } else {
    invoke = createMockInvoke();
  }
} catch {
  invoke = createMockInvoke();
}

// Incubator API
export async function createIncubator(
  name: string,
  temperature: number,
  description?: string,
): Promise<Incubator> {
  return invoke("create_incubator", { name, temperature, description });
}

export async function getIncubators(): Promise<Incubator[]> {
  return invoke("get_incubators");
}

export async function updateIncubator(
  id: string,
  name: string,
  temperature: number,
  description?: string,
): Promise<Incubator> {
  return invoke("update_incubator", { id, name, temperature, description });
}

export async function deleteIncubator(id: string): Promise<void> {
  return invoke("delete_incubator", { id });
}

// Flask API
export async function createFlask(
  incubatorId: string,
  cellLineId: string,
  flaskType: Flask["flaskType"],
  volume: number,
  passageNumber: number,
  initialCellDensity: number,
  initialCellCount: number,
  flaskName?: string,
): Promise<Flask> {
  return invoke("create_flask", {
    incubatorId,
    cellLineId,
    flaskName,
    flaskType,
    volume,
    passageNumber,
    initialCellDensity,
    initialCellCount,
  });
}

export async function getFlasks(incubatorId: string): Promise<Flask[]> {
  return invoke("get_flasks", { incubatorId });
}

export async function deleteFlask(id: string): Promise<void> {
  return invoke("delete_flask", { id });
}

export async function updateFlaskName(
  id: string,
  flaskName?: string,
): Promise<Flask> {
  return invoke("update_flask_name", { id, flaskName });
}

// Cell line API
export async function createCellLine(
  name: string,
  doublingTime: number,
  maxDensity: number,
  yellowAlertThreshold: number,
  redAlertThreshold: number,
): Promise<CellLine> {
  return invoke("create_cell_line", {
    name,
    doublingTime,
    maxDensity,
    yellowAlertThreshold,
    redAlertThreshold,
  });
}

export async function getCellLines(): Promise<CellLine[]> {
  return invoke("get_cell_lines");
}

export async function updateCellLine(
  id: string,
  name: string,
  doublingTime: number,
  maxDensity: number,
  yellowAlertThreshold: number,
  redAlertThreshold: number,
): Promise<CellLine> {
  return invoke("update_cell_line", {
    id,
    name,
    doublingTime,
    maxDensity,
    yellowAlertThreshold,
    redAlertThreshold,
  });
}

export async function deleteCellLine(id: string): Promise<void> {
  return invoke("delete_cell_line", { id });
}

// Measurement API
export async function addMeasurement(
  flaskId: string,
  measuredCellDensity: number,
  volume: number,
  notes?: string,
): Promise<FlaskMeasurement> {
  return invoke("add_measurement", {
    flaskId,
    measuredCellDensity,
    volume,
    notes,
  });
}

export async function getMeasurements(flaskId: string): Promise<FlaskMeasurement[]> {
  return invoke("get_measurements", { flaskId });
}

export async function editMeasurement(
  id: string,
  measuredCellDensity: number,
  volume: number,
  notes?: string,
): Promise<FlaskMeasurement> {
  return invoke("edit_measurement", {
    id,
    measuredCellDensity,
    volume,
    notes,
  });
}

export async function deleteMeasurement(id: string): Promise<void> {
  return invoke("delete_measurement", { id });
}

// Passage API
export async function passageFlask(
  flaskId: string,
  dilutionFactor: number,
  volume: number,
): Promise<FlaskPassageHistory> {
  return invoke("passage_flask", { flaskId, dilutionFactor, volume });
}

export async function getPassageHistory(flaskId: string): Promise<FlaskPassageHistory[]> {
  return invoke("get_passage_history", { flaskId });
}

export async function editPassage(
  id: string,
  dilutionFactor: number,
  volume: number,
): Promise<FlaskPassageHistory> {
  return invoke("edit_passage", { id, dilutionFactor, volume });
}

// Batch operations
export async function batchPassageFlasks(
  flaskIds: string[],
  dilutionFactor: number,
  volume: number,
): Promise<FlaskPassageHistory[]> {
  return invoke("batch_passage_flasks", { flaskIds, dilutionFactor, volume });
}

export async function exportToCSV(): Promise<string> {
  return invoke("export_to_csv");
}

