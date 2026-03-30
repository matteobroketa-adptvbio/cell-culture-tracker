import { jsPDF } from "jspdf";
import {
  AuditEvent,
  CellLine,
  Flask,
  FlaskMeasurement,
  FlaskPassageHistory,
  Incubator,
} from "../types";

interface AuditReportInput {
  incubators: Incubator[];
  cellLines: CellLine[];
  flasks: Flask[];
  measurements: FlaskMeasurement[];
  passages: FlaskPassageHistory[];
  auditEvents: AuditEvent[];
  generatedBy?: string;
}

function formatDateTime(value: string): string {
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) {
    return value;
  }
  return parsed.toLocaleString();
}

export function generateAuditPdfReport(input: AuditReportInput): void {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const left = 40;
  const pageHeight = doc.internal.pageSize.getHeight();
  let y = 44;

  const writeLine = (text: string, size = 10, bold = false) => {
    if (y > pageHeight - 40) {
      doc.addPage();
      y = 44;
    }
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(size);
    doc.text(text, left, y);
    y += size + 6;
  };

  const flaskCountByIncubator = new Map<string, number>();
  for (const flask of input.flasks) {
    flaskCountByIncubator.set(
      flask.incubatorId,
      (flaskCountByIncubator.get(flask.incubatorId) || 0) + 1,
    );
  }

  writeLine("Cell Culture Tracker - Audit Report", 16, true);
  writeLine(`Generated: ${new Date().toLocaleString()}`, 10);
  if (input.generatedBy) {
    writeLine(`Operator: ${input.generatedBy}`, 10);
  }
  writeLine("", 8);

  writeLine("Summary", 12, true);
  writeLine(`Incubators: ${input.incubators.length}`);
  writeLine(`Cell Lines: ${input.cellLines.length}`);
  writeLine(`Flasks: ${input.flasks.length}`);
  writeLine(`Measurements: ${input.measurements.length}`);
  writeLine(`Passages: ${input.passages.length}`);
  writeLine(`Audit Events: ${input.auditEvents.length}`);
  writeLine("", 8);

  writeLine("Incubator Snapshot", 12, true);
  for (const incubator of input.incubators) {
    const flaskCount = flaskCountByIncubator.get(incubator.id) || 0;
    writeLine(`- ${incubator.name} (${incubator.temperature} C): ${flaskCount} flask(s)`);
  }
  writeLine("", 8);

  const recentMeasurements = [...input.measurements]
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, 20);
  writeLine("Recent Measurements", 12, true);
  if (recentMeasurements.length === 0) {
    writeLine("No measurements recorded.");
  } else {
    for (const measurement of recentMeasurements) {
      writeLine(
        `- ${formatDateTime(measurement.timestamp)} | Flask ${measurement.flaskId} | ${measurement.measuredCellDensity.toExponential(
          2,
        )} cells/mL | Vol ${measurement.volume} mL${measurement.operatorInitials ? ` | ${measurement.operatorInitials}` : ""}`,
      );
    }
  }
  writeLine("", 8);

  const recentPassages = [...input.passages]
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, 20);
  writeLine("Recent Passages", 12, true);
  if (recentPassages.length === 0) {
    writeLine("No passages recorded.");
  } else {
    for (const passage of recentPassages) {
      writeLine(
        `- ${formatDateTime(passage.timestamp)} | Flask ${passage.flaskId} | P${passage.passageNumber} | 1:${passage.dilutionFactor} | ${passage.cellDensityAtPassage.toExponential(
          2,
        )} cells/mL${passage.operatorInitials ? ` | ${passage.operatorInitials}` : ""}`,
      );
    }
  }
  writeLine("", 8);

  const recentEvents = [...input.auditEvents]
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, 40);
  writeLine("Recent Audit Events", 12, true);
  if (recentEvents.length === 0) {
    writeLine("No audit events available.");
  } else {
    for (const event of recentEvents) {
      const detail = event.details ? ` | ${event.details}` : "";
      writeLine(
        `- ${formatDateTime(event.timestamp)} | ${event.action} ${event.entityType} (${event.entityId})${
          event.operatorInitials ? ` | ${event.operatorInitials}` : ""
        }${detail}`,
      );
    }
  }

  const filename = `cell-culture-audit-${new Date().toISOString().slice(0, 10)}.pdf`;
  doc.save(filename);
}
