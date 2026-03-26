import { Incubator, Flask, CellLine, FlaskPassageHistory, FlaskMeasurement } from "../types";

// Create mock implementation for browser testing using localStorage
const createMockInvoke = (): ((command: string, args?: any) => Promise<any>) => {
  return async (command: string, args?: any) => {
    if (command === "create_cell_line") {
      const cellLines = JSON.parse(
        localStorage.getItem("cellLines") || "[]"
      );
      const newCellLine: CellLine = {
        id: Date.now().toString(),
        name: args.name,
        doublingTime: args.doublingTime,
        maxDensity: args.maxDensity,
        yellowAlertThreshold: args.yellowAlertThreshold,
        redAlertThreshold: args.redAlertThreshold,
      };
      cellLines.push(newCellLine);
      localStorage.setItem("cellLines", JSON.stringify(cellLines));
      return newCellLine;
    }

    if (command === "get_cell_lines") {
      return JSON.parse(localStorage.getItem("cellLines") || "[]");
    }

    if (command === "create_incubator") {
      const incubators = JSON.parse(
        localStorage.getItem("incubators") || "[]"
      );
      const newIncubator: Incubator = {
        id: Date.now().toString(),
        name: args.name,
        temperature: args.temperature,
      };
      incubators.push(newIncubator);
      localStorage.setItem("incubators", JSON.stringify(incubators));
      return newIncubator;
    }

    if (command === "get_incubators") {
      return JSON.parse(localStorage.getItem("incubators") || "[]");
    }

    if (command === "create_flask") {
      const flasks = JSON.parse(localStorage.getItem("flasks") || "[]");
      const newFlask: Flask = {
        id: Date.now().toString(),
        incubatorId: args.incubatorId,
        cellLineId: args.cellLineId,
        volume: args.volume,
        passageNumber: args.passageNumber,
        initialCellDensity: args.initialCellDensity,
        initialCellCount: args.initialCellCount,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      flasks.push(newFlask);
      localStorage.setItem("flasks", JSON.stringify(flasks));
      return newFlask;
    }

    if (command === "get_flasks") {
      const flasks = JSON.parse(localStorage.getItem("flasks") || "[]");
      return flasks.filter((f: Flask) => f.incubatorId === args.incubatorId);
    }

    if (command === "delete_flask") {
      const flasks = JSON.parse(localStorage.getItem("flasks") || "[]");
      const filtered = flasks.filter((f: Flask) => f.id !== args.id);
      localStorage.setItem("flasks", JSON.stringify(filtered));
      return undefined;
    }

    if (command === "delete_incubator") {
      const incubators = JSON.parse(
        localStorage.getItem("incubators") || "[]"
      );
      const filtered = incubators.filter((i: Incubator) => i.id !== args.id);
      localStorage.setItem("incubators", JSON.stringify(filtered));
      return undefined;
    }

    if (command === "add_measurement") {
      const measurements = JSON.parse(
        localStorage.getItem("measurements") || "[]"
      );
      const newMeasurement: FlaskMeasurement = {
        id: Date.now().toString(),
        flaskId: args.flaskId,
        measuredCellDensity: args.measuredCellDensity,
        volume: args.volume,
        notes: args.notes || "",
        createdAt: new Date().toISOString(),
      };
      measurements.push(newMeasurement);
      localStorage.setItem("measurements", JSON.stringify(measurements));
      return newMeasurement;
    }

    if (command === "get_measurements") {
      const measurements = JSON.parse(
        localStorage.getItem("measurements") || "[]"
      );
      return measurements.filter((m: FlaskMeasurement) => m.flaskId === args.flaskId);
    }

    if (command === "edit_measurement") {
      const measurements = JSON.parse(
        localStorage.getItem("measurements") || "[]"
      );
      const index = measurements.findIndex((m: FlaskMeasurement) => m.id === args.id);
      if (index !== -1) {
        measurements[index] = {
          ...measurements[index],
          measuredCellDensity: args.measuredCellDensity,
          volume: args.volume,
          notes: args.notes || "",
        };
        localStorage.setItem("measurements", JSON.stringify(measurements));
        return measurements[index];
      }
      throw new Error("Measurement not found");
    }

    if (command === "delete_measurement") {
      const measurements = JSON.parse(
        localStorage.getItem("measurements") || "[]"
      );
      const filtered = measurements.filter((m: FlaskMeasurement) => m.id !== args.id);
      localStorage.setItem("measurements", JSON.stringify(filtered));
      return undefined;
    }

    if (command === "passage_flask") {
      const passages = JSON.parse(
        localStorage.getItem("passages") || "[]"
      );
      const flasks = JSON.parse(
        localStorage.getItem("flasks") || "[]"
      );
      
      // Find the flask to get current passage number
      const flask = flasks.find((f: Flask) => f.id === args.flaskId);
      const currentPassageNumber = flask?.passageNumber || 1;
      const newPassageNumber = currentPassageNumber + 1;
      
      // Calculate density after dilution
      const cellDensityAtPassage = flask?.initialCellDensity / args.dilutionFactor || 0;
      
      const newPassage: FlaskPassageHistory = {
        id: Date.now().toString(),
        flaskId: args.flaskId,
        passageNumber: newPassageNumber,
        dilutionFactor: args.dilutionFactor,
        volume: args.volume,
        cellDensityAtPassage,
        timestamp: new Date().toISOString(),
      };
      passages.push(newPassage);
      localStorage.setItem("passages", JSON.stringify(passages));
      
      // Update the flask's passage number and other fields
      const flaskIndex = flasks.findIndex((f: Flask) => f.id === args.flaskId);
      if (flaskIndex !== -1) {
        flasks[flaskIndex] = {
          ...flasks[flaskIndex],
          passageNumber: newPassageNumber,
          initialCellDensity: cellDensityAtPassage,
          initialCellCount: cellDensityAtPassage * args.volume,
          updatedAt: new Date().toISOString(),
        };
        localStorage.setItem("flasks", JSON.stringify(flasks));
      }
      
      return newPassage;
    }

    if (command === "get_passage_history") {
      const passages = JSON.parse(
        localStorage.getItem("passages") || "[]"
      );
      return passages.filter((p: FlaskPassageHistory) => p.flaskId === args.flaskId);
    }

    if (command === "edit_passage") {
      const passages = JSON.parse(
        localStorage.getItem("passages") || "[]"
      );
      const index = passages.findIndex((p: FlaskPassageHistory) => p.id === args.id);
      if (index !== -1) {
        passages[index] = {
          ...passages[index],
          dilutionFactor: args.dilutionFactor,
          volume: args.volume,
        };
        localStorage.setItem("passages", JSON.stringify(passages));
        return passages[index];
      }
      throw new Error("Passage not found");
    }

    if (command === "batch_passage_flasks") {
      const passages = JSON.parse(
        localStorage.getItem("passages") || "[]"
      );
      const newPassages = args.flaskIds.map((flaskId: string) => ({
        id: Date.now().toString() + Math.random(),
        flaskId,
        dilutionFactor: args.dilutionFactor,
        volume: args.volume,
        passageDate: new Date().toISOString(),
      }));
      passages.push(...newPassages);
      localStorage.setItem("passages", JSON.stringify(passages));
      return newPassages;
    }

    if (command === "export_to_csv") {
      return "cellLine,density,volume\nHeLa,1000000,10\n";
    }

    throw new Error(`Unknown command: ${command}`);
  };
};

// Try to load Tauri invoke, fall back to mock implementation
let invoke: (command: string, args?: any) => Promise<any>;

try {
  // TypeScript dynamic import that works in both CJS and ESM
  const tauriModule = (window as any).__TAURI_CORE__;
  if (tauriModule && tauriModule.invoke) {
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
  temperature: number
): Promise<Incubator> {
  return invoke("create_incubator", { name, temperature });
}

export async function getIncubators(): Promise<Incubator[]> {
  return invoke("get_incubators");
}

export async function deleteIncubator(id: string): Promise<void> {
  return invoke("delete_incubator", { id });
}

// Flask API
export async function createFlask(
  incubatorId: string,
  cellLineId: string,
  volume: number,
  passageNumber: number,
  initialCellDensity: number,
  initialCellCount: number
): Promise<Flask> {
  return invoke("create_flask", {
    incubatorId,
    cellLineId,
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

// Cell Line API
export async function createCellLine(
  name: string,
  doublingTime: number,
  maxDensity: number,
  yellowAlertThreshold: number,
  redAlertThreshold: number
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

// Measurement API
export async function addMeasurement(
  flaskId: string,
  measuredCellDensity: number,
  volume: number,
  notes?: string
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
  notes?: string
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
  volume: number
): Promise<FlaskPassageHistory> {
  return invoke("passage_flask", { flaskId, dilutionFactor, volume });
}

export async function getPassageHistory(flaskId: string): Promise<FlaskPassageHistory[]> {
  return invoke("get_passage_history", { flaskId });
}

export async function editPassage(
  id: string,
  dilutionFactor: number,
  volume: number
): Promise<FlaskPassageHistory> {
  return invoke("edit_passage", { id, dilutionFactor, volume });
}

// Batch operations
export async function batchPassageFlasks(
  flaskIds: string[],
  dilutionFactor: number,
  volume: number
): Promise<FlaskPassageHistory[]> {
  return invoke("batch_passage_flasks", { flaskIds, dilutionFactor, volume });
}

export async function exportToCSV(): Promise<string> {
  return invoke("export_to_csv");
}
