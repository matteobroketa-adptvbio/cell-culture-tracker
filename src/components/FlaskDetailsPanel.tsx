import { useEffect, useMemo, useState } from "react";
import { CellLine, Flask, FlaskMeasurement, FlaskPassageHistory } from "../types";
import { useAppStore } from "../lib/store";
import {
  addMeasurement,
  deleteFlask,
  deleteMeasurement,
  editMeasurement,
  editPassage,
  getMeasurements,
  getPassageHistory,
  passageFlask,
  updateFlaskMedium,
  updateFlaskName,
} from "../lib/api";
import {
  formatNumberWithCommas,
  formatScientific,
  parseFormattedNumber,
} from "../lib/formatting";
import {
  calculateTheoreticalGrowth,
  getCurrentDensity,
  getFlaskStatus,
  getLatestRecordedVolume,
} from "../lib/calculations";
import GrowthChart from "./GrowthChart";

interface FlaskDetailsPanelProps {
  flask: Flask;
  cellLine: CellLine | null;
  operatorInitials?: string;
  onFlaskUpdated?: () => void;
  onFlaskDeleted?: () => void;
}

export default function FlaskDetailsPanel({
  flask,
  cellLine,
  operatorInitials,
  onFlaskUpdated,
  onFlaskDeleted,
}: FlaskDetailsPanelProps) {
  const setSelectedFlask = useAppStore((s) => s.setSelectedFlask);
  const [showMeasurementDialog, setShowMeasurementDialog] = useState(false);
  const [showPassageDialog, setShowPassageDialog] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [showChart, setShowChart] = useState(false);
  const [showExpandedChart, setShowExpandedChart] = useState(false);
  const [measurements, setMeasurements] = useState<FlaskMeasurement[]>([]);
  const [passages, setPassages] = useState<FlaskPassageHistory[]>([]);
  const [activeMeasurement, setActiveMeasurement] = useState<FlaskMeasurement | null>(null);
  const [activePassage, setActivePassage] = useState<FlaskPassageHistory | null>(null);
  const [flaskNameInput, setFlaskNameInput] = useState(flask.flaskName || "");
  const [flaskMediumInput, setFlaskMediumInput] = useState(flask.medium || "");
  const [isSavingFlaskName, setIsSavingFlaskName] = useState(false);
  const [isSavingFlaskMedium, setIsSavingFlaskMedium] = useState(false);

  // Measurement form state
  const [measuredDensityDisplay, setMeasuredDensityDisplay] = useState("");
  const [measurementVolume, setMeasurementVolume] = useState(flask.volume.toString());
  const [measurementNotes, setMeasurementNotes] = useState("");
  const [isSubmittingMeasurement, setIsSubmittingMeasurement] = useState(false);

  // Passage form state
  const [dilutionFactor, setDilutionFactor] = useState(3);
  const [passageVolume, setPassageVolume] = useState(flask.volume.toString());
  const [isSubmittingPassage, setIsSubmittingPassage] = useState(false);

  const sortedMeasurements = useMemo(
    () =>
      measurements
        .slice()
        .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()),
    [measurements],
  );
  const sortedPassages = useMemo(
    () =>
      passages
        .slice()
        .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()),
    [passages],
  );

  const loadHistory = async () => {
    const [meas, pass] = await Promise.all([
      getMeasurements(flask.id),
      getPassageHistory(flask.id),
    ]);
    setMeasurements(meas || []);
    setPassages(pass || []);
  };

  useEffect(() => {
    loadHistory().catch((error) => {
      console.error("Failed to load flask history:", error);
    });
    setMeasurementVolume(flask.volume.toString());
    setPassageVolume(flask.volume.toString());
    setFlaskNameInput(flask.flaskName || "");
    setFlaskMediumInput(flask.medium || "");
  }, [flask.id, flask.volume, flask.flaskName, flask.medium]);

  const {
    currentDensity,
    currentCellCount,
    currentVolume,
    currentPassageNumber,
    status,
  }: {
    currentDensity: number;
    currentCellCount: number;
    currentVolume: number;
    currentPassageNumber: number;
    status: "healthy" | "ready" | "overconfluent";
  } = useMemo(() => {
    if (!cellLine) {
      return {
        currentDensity: flask.initialCellDensity,
        currentCellCount: flask.initialCellCount,
        currentVolume: flask.volume,
        currentPassageNumber: flask.passageNumber,
        status: "healthy",
      };
    }

    const now = new Date();
    const density = getCurrentDensity(
      cellLine,
      sortedPassages,
      sortedMeasurements,
      now,
      flask.initialCellDensity,
      new Date(flask.createdAt),
    );
    const volume = getLatestRecordedVolume(sortedPassages, sortedMeasurements, flask.volume, now);
    const cellCount = density * volume;
    const latestPassage = sortedPassages[sortedPassages.length - 1];
    const passageNum = latestPassage ? latestPassage.passageNumber : flask.passageNumber;
    const flaskStatus = getFlaskStatus(density, cellLine);

    return {
      currentDensity: density,
      currentCellCount: cellCount,
      currentVolume: volume,
      currentPassageNumber: passageNum,
      status: flaskStatus,
    };
  }, [
    cellLine,
    flask.createdAt,
    flask.initialCellCount,
    flask.initialCellDensity,
    flask.passageNumber,
    flask.volume,
    sortedMeasurements,
    sortedPassages,
  ]);

  const growthData = useMemo(() => {
    if (!cellLine) {
      return [];
    }

    return calculateTheoreticalGrowth(
      cellLine,
      new Date(flask.createdAt),
      flask.initialCellDensity,
      new Date(),
      sortedMeasurements,
    );
  }, [cellLine, flask.createdAt, flask.initialCellDensity, sortedMeasurements]);

  const qualityWarnings = useMemo(() => {
    const warnings: { id: string; severity: "warning" | "critical"; message: string }[] = [];
    const now = Date.now();

    const latestMeasurement = sortedMeasurements[sortedMeasurements.length - 1];
    if (latestMeasurement) {
      const measurementAgeHours =
        (now - new Date(latestMeasurement.timestamp).getTime()) / (1000 * 60 * 60);
      if (measurementAgeHours > 72) {
        warnings.push({
          id: "stale-measurement",
          severity: "warning",
          message: `No measurement recorded for ${Math.round(measurementAgeHours)} hours.`,
        });
      }
    } else {
      warnings.push({
        id: "no-measurements",
        severity: "warning",
        message: "No measurements recorded yet for this flask.",
      });
    }

    if (sortedMeasurements.length >= 2) {
      const previous = sortedMeasurements[sortedMeasurements.length - 2];
      const latest = sortedMeasurements[sortedMeasurements.length - 1];
      if (previous.measuredCellDensity > 0) {
        const ratio = latest.measuredCellDensity / previous.measuredCellDensity;
        if (ratio > 3 || ratio < 0.33) {
          warnings.push({
            id: "density-jump",
            severity: "critical",
            message: "Latest measurement differs sharply from previous reading. Verify entry.",
          });
        }
      }
    }

    if (cellLine && currentDensity > cellLine.maxDensity * 1.15) {
      warnings.push({
        id: "over-max-density",
        severity: "critical",
        message: "Current density exceeds 115% of configured max density.",
      });
    }

    const recentOperators = [
      ...sortedMeasurements.slice(-3).map((entry) => entry.operatorInitials),
      ...sortedPassages.slice(-2).map((entry) => entry.operatorInitials),
    ];
    const missingOperatorCount = recentOperators.filter((value) => !value).length;
    if (missingOperatorCount >= 2) {
      warnings.push({
        id: "missing-operator",
        severity: "warning",
        message: "Recent records are missing operator initials.",
      });
    }

    return warnings;
  }, [cellLine, currentDensity, sortedMeasurements, sortedPassages]);

  const openMeasurementDialog = (measurement?: FlaskMeasurement) => {
    if (measurement) {
      setActiveMeasurement(measurement);
      setMeasuredDensityDisplay(formatNumberWithCommas(Math.round(measurement.measuredCellDensity)));
      setMeasurementVolume(String(measurement.volume));
      setMeasurementNotes(measurement.notes || "");
    } else {
      setActiveMeasurement(null);
      setMeasuredDensityDisplay("");
      setMeasurementVolume(String(flask.volume));
      setMeasurementNotes("");
    }
    setShowMeasurementDialog(true);
  };

  const openPassageDialog = (passage?: FlaskPassageHistory) => {
    if (passage) {
      setActivePassage(passage);
      setDilutionFactor(passage.dilutionFactor);
      setPassageVolume(String(passage.volume));
    } else {
      setActivePassage(null);
      setDilutionFactor(3);
      setPassageVolume(String(flask.volume));
    }
    setShowPassageDialog(true);
  };

  const handleMeasurementSubmit = async () => {
    if (!measuredDensityDisplay) {
      alert("Please enter a cell density");
      return;
    }
    const parsedVolume = parseFloat(measurementVolume);
    if (!Number.isFinite(parsedVolume) || parsedVolume <= 0) {
      alert("Volume must be greater than 0");
      return;
    }

    try {
      setIsSubmittingMeasurement(true);
      const measuredDensity = parseFormattedNumber(measuredDensityDisplay);

      if (activeMeasurement) {
        await editMeasurement(
          activeMeasurement.id,
          measuredDensity,
          parsedVolume,
          operatorInitials,
          measurementNotes.trim() || undefined,
        );
      } else {
        await addMeasurement(
          flask.id,
          measuredDensity,
          parsedVolume,
          operatorInitials,
          measurementNotes.trim() || undefined,
        );
      }

      setShowMeasurementDialog(false);
      await loadHistory();
      onFlaskUpdated?.();
    } catch (error) {
      console.error("Failed to save measurement:", error);
      alert("Failed to save measurement");
    } finally {
      setIsSubmittingMeasurement(false);
    }
  };

  const handleDeleteMeasurement = async (id: string) => {
    if (!window.confirm("Delete this measurement?")) {
      return;
    }
    try {
      await deleteMeasurement(id);
      await loadHistory();
      onFlaskUpdated?.();
    } catch (error) {
      console.error("Failed to delete measurement:", error);
      alert("Failed to delete measurement");
    }
  };

  const handlePassageSubmit = async () => {
    if (!Number.isFinite(dilutionFactor) || dilutionFactor <= 0) {
      alert("Dilution factor must be greater than 0");
      return;
    }
    const parsedVolume = parseFloat(passageVolume);
    if (!Number.isFinite(parsedVolume) || parsedVolume <= 0) {
      alert("Volume must be greater than 0");
      return;
    }

    try {
      setIsSubmittingPassage(true);
      if (activePassage) {
        await editPassage(activePassage.id, dilutionFactor, parsedVolume, operatorInitials);
      } else {
        await passageFlask(flask.id, dilutionFactor, parsedVolume, operatorInitials);
      }
      setShowPassageDialog(false);
      await loadHistory();
      onFlaskUpdated?.();
    } catch (error) {
      console.error("Failed to save passage:", error);
      alert("Failed to save passage");
    } finally {
      setIsSubmittingPassage(false);
    }
  };

  const handleDeleteFlask = async () => {
    if (!window.confirm("Are you sure you want to delete this flask? This cannot be undone.")) {
      return;
    }

    try {
      await deleteFlask(flask.id);
      setSelectedFlask(null);
      onFlaskDeleted?.();
    } catch (error) {
      console.error("Failed to delete flask:", error);
      alert("Failed to delete flask");
    }
  };

  const handleSaveFlaskName = async () => {
    try {
      setIsSavingFlaskName(true);
      await updateFlaskName(flask.id, flaskNameInput.trim() || undefined);
      onFlaskUpdated?.();
    } catch (error) {
      console.error("Failed to update flask name:", error);
      alert("Failed to update flask name");
    } finally {
      setIsSavingFlaskName(false);
    }
  };

  const handleSaveFlaskMedium = async () => {
    try {
      setIsSavingFlaskMedium(true);
      await updateFlaskMedium(flask.id, flaskMediumInput.trim() || undefined);
      onFlaskUpdated?.();
    } catch (error) {
      console.error("Failed to update flask medium:", error);
      alert("Failed to update flask medium");
    } finally {
      setIsSavingFlaskMedium(false);
    }
  };

  return (
    <>
      <div className="w-80 bg-white border-l overflow-y-auto shadow-lg">
        <div className="p-6">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-xl font-bold">Flask Details</h2>
            <button
              onClick={() => setSelectedFlask(null)}
              className="text-gray-400 hover:text-gray-600 text-xl"
              title="Close panel"
            >
              x
            </button>
          </div>

          {!cellLine && (
            <div className="p-3 mb-4 rounded border border-red-300 bg-red-50 text-sm text-red-700">
              Cell line record is missing for this flask.
            </div>
          )}

          {qualityWarnings.length > 0 && (
            <div className="space-y-2 mb-4">
              {qualityWarnings.map((warning) => (
                <div
                  key={warning.id}
                  className={`p-2 rounded border text-xs ${
                    warning.severity === "critical"
                      ? "bg-red-50 border-red-200 text-red-700"
                      : "bg-yellow-50 border-yellow-200 text-yellow-800"
                  }`}
                >
                  {warning.message}
                </div>
              ))}
            </div>
          )}

          <div className="space-y-4">
            <div
              className={`p-3 rounded ${
                status === "healthy"
                  ? "bg-green-50 border-green-200"
                  : status === "ready"
                    ? "bg-yellow-50 border-yellow-200"
                    : "bg-red-50 border-red-200"
              } border`}
            >
              <div className="flex items-center justify-between">
                <div>
                  <label className="block text-sm font-medium text-gray-600 mb-1">
                    Current Passage
                  </label>
                  <div className="text-2xl font-bold">{currentPassageNumber}</div>
                </div>
                <div
                  className={`px-3 py-1 rounded text-white text-xs font-semibold ${
                    status === "healthy"
                      ? "bg-green-600"
                      : status === "ready"
                        ? "bg-yellow-600"
                        : "bg-red-600"
                  }`}
                >
                  {status === "healthy"
                    ? "Healthy"
                    : status === "ready"
                      ? "Ready"
                      : "Overconfluent"}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-600 mb-1">Flask Name</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={flaskNameInput}
                  onChange={(e) => setFlaskNameInput(e.target.value)}
                  className="flex-1 px-3 py-2 border rounded"
                  placeholder="Optional name for this flask"
                  maxLength={80}
                />
                <button
                  onClick={handleSaveFlaskName}
                  disabled={isSavingFlaskName}
                  className="px-3 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50"
                >
                  {isSavingFlaskName ? "Saving..." : "Save"}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-600 mb-1">Cell Line</label>
              <div>{cellLine?.name || "Unknown"}</div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-600 mb-1">Flask Type</label>
              <div>{flask.flaskType}</div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-600 mb-1">Medium</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={flaskMediumInput}
                  onChange={(e) => setFlaskMediumInput(e.target.value)}
                  className="flex-1 px-3 py-2 border rounded"
                  placeholder="e.g., RPMI + 10% FBS"
                  maxLength={80}
                />
                <button
                  onClick={handleSaveFlaskMedium}
                  disabled={isSavingFlaskMedium}
                  className="px-3 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50"
                >
                  {isSavingFlaskMedium ? "Saving..." : "Save"}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-600 mb-1">Current Volume</label>
              <div>{currentVolume} mL</div>
            </div>

            <div className="p-3 bg-blue-50 border border-blue-200 rounded">
              <label className="block text-sm font-medium text-gray-600 mb-1">
                Current Cell Count
              </label>
              <div className="text-lg font-bold text-blue-700">
                {formatScientific(currentCellCount)} cells
              </div>
            </div>

            <div className="p-3 bg-blue-50 border border-blue-200 rounded">
              <label className="block text-sm font-medium text-gray-600 mb-1">
                Current Cell Density
              </label>
              <div className="text-lg font-bold text-blue-700">
                {formatScientific(currentDensity)} cells/mL
              </div>
            </div>

            <div className="pt-2 border-t text-xs text-gray-500">
              <div>Initial: {formatScientific(flask.initialCellCount)} cells</div>
              <div>Created: {new Date(flask.createdAt).toLocaleString()}</div>
            </div>

            <div className="pt-4 border-t">
              <h3 className="font-semibold mb-3">Actions</h3>
              <div className="space-y-2">
                <button
                  onClick={() => openMeasurementDialog()}
                  className="w-full px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 transition-colors"
                >
                  Record Measurement
                </button>
                <button
                  onClick={() => openPassageDialog()}
                  className="w-full px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700 transition-colors"
                >
                  Passage Flask
                </button>
                <button
                  onClick={() => setShowChart((prev) => !prev)}
                  className="w-full px-4 py-2 border border-gray-300 rounded hover:bg-gray-50 transition-colors"
                >
                  {showChart ? "Hide Chart" : "View Growth Chart"}
                </button>
                <button
                  onClick={() => setShowHistory((prev) => !prev)}
                  className="w-full px-4 py-2 border border-gray-300 rounded hover:bg-gray-50 transition-colors"
                >
                  {showHistory ? "Hide History" : "View History"}
                </button>
                <button
                  onClick={handleDeleteFlask}
                  className="w-full px-4 py-2 bg-red-600 text-white rounded hover:bg-red-700 transition-colors"
                >
                  Delete Flask
                </button>
              </div>
            </div>

            {showChart && (
              <div className="pt-4 border-t">
                <h3 className="font-semibold mb-3">Growth Trajectory</h3>
                {cellLine ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setShowExpandedChart(true)}
                      className="w-full text-left border border-transparent rounded hover:border-blue-300 transition-colors"
                      title="Click to open larger chart"
                    >
                      <GrowthChart
                        growthData={growthData}
                        measurements={sortedMeasurements}
                        maxDensity={cellLine.maxDensity}
                        yellowThreshold={(cellLine.yellowAlertThreshold / 100) * cellLine.maxDensity}
                        redThreshold={(cellLine.redAlertThreshold / 100) * cellLine.maxDensity}
                      />
                    </button>
                    <p className="mt-1 text-[11px] text-gray-500">Click chart to expand</p>
                    <div className="mt-3 grid grid-cols-2 gap-2 text-xs bg-gray-50 p-2 rounded">
                      <div className="flex justify-between">
                        <span>Time Elapsed:</span>
                        <span>
                          {Math.round(
                            (new Date().getTime() - new Date(flask.createdAt).getTime()) /
                              (1000 * 60 * 60),
                          )}
                          h
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>Initial:</span>
                        <span>{formatScientific(flask.initialCellDensity)}</span>
                      </div>
                      <div className="flex justify-between font-bold text-blue-600 col-span-2">
                        <span>Current:</span>
                        <span>{formatScientific(currentDensity)}</span>
                      </div>
                    </div>
                  </>
                ) : (
                  <p className="text-sm text-gray-500">Growth chart unavailable without cell line metadata.</p>
                )}
              </div>
            )}

            {showHistory && (
              <div className="pt-4 border-t max-h-72 overflow-y-auto">
                <h3 className="font-semibold mb-2">History</h3>

                {sortedMeasurements.length > 0 && (
                  <div className="mb-4">
                    <h4 className="text-sm font-medium text-gray-700 mb-2">Measurements</h4>
                    <div className="space-y-2 text-xs">
                      {sortedMeasurements.map((measurement) => (
                        <div key={measurement.id} className="bg-gray-50 p-2 rounded">
                          <div>{formatScientific(measurement.measuredCellDensity)} cells/mL</div>
                          <div className="text-gray-500">
                            {new Date(measurement.timestamp).toLocaleString()}
                          </div>
                          {measurement.notes && (
                            <div className="text-gray-600 italic">{measurement.notes}</div>
                          )}
                          {measurement.operatorInitials && (
                            <div className="text-gray-500">Operator: {measurement.operatorInitials}</div>
                          )}
                          <div className="mt-2 flex gap-2">
                            <button
                              onClick={() => openMeasurementDialog(measurement)}
                              className="px-2 py-1 border rounded hover:bg-gray-100"
                            >
                              Edit
                            </button>
                            <button
                              onClick={() => handleDeleteMeasurement(measurement.id)}
                              className="px-2 py-1 border border-red-300 text-red-700 rounded hover:bg-red-50"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {sortedPassages.length > 0 && (
                  <div>
                    <h4 className="text-sm font-medium text-gray-700 mb-2">Passages</h4>
                    <div className="space-y-2 text-xs">
                      {sortedPassages.map((passage) => (
                        <div key={passage.id} className="bg-gray-50 p-2 rounded">
                          <div>
                            Passage {passage.passageNumber} • Dilution 1:{passage.dilutionFactor}
                          </div>
                          <div>
                            Density: {formatScientific(passage.cellDensityAtPassage)} cells/mL
                          </div>
                          <div>Volume: {passage.volume} mL</div>
                          {passage.operatorInitials && (
                            <div className="text-gray-500">Operator: {passage.operatorInitials}</div>
                          )}
                          <div className="text-gray-500">
                            {new Date(passage.timestamp).toLocaleString()}
                          </div>
                          <div className="mt-2">
                            <button
                              onClick={() => openPassageDialog(passage)}
                              className="px-2 py-1 border rounded hover:bg-gray-100"
                            >
                              Edit
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {sortedMeasurements.length === 0 && sortedPassages.length === 0 && (
                  <p className="text-sm text-gray-500">No measurements or passages yet.</p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {showMeasurementDialog && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 max-w-sm w-full mx-4">
            <h3 className="text-lg font-semibold mb-4">
              {activeMeasurement ? "Edit Measurement" : "Record Measurement"}
            </h3>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">Cell Density (cells/mL)</label>
                <input
                  type="text"
                  placeholder="e.g., 1,500,000"
                  value={measuredDensityDisplay}
                  onChange={(e) => {
                    const numericOnly = e.target.value.replace(/[^\d]/g, "");
                    setMeasuredDensityDisplay(
                      numericOnly ? formatNumberWithCommas(parseInt(numericOnly, 10)) : "",
                    );
                  }}
                  className="w-full px-3 py-2 border rounded font-mono"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">Volume (mL)</label>
                <input
                  type="number"
                  value={measurementVolume}
                  onChange={(e) => setMeasurementVolume(e.target.value)}
                  className="w-full px-3 py-2 border rounded"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">Notes (optional)</label>
                <textarea
                  placeholder="Any notes about this measurement..."
                  value={measurementNotes}
                  onChange={(e) => setMeasurementNotes(e.target.value)}
                  className="w-full px-3 py-2 border rounded"
                  rows={3}
                />
              </div>
              {operatorInitials && (
                <div className="text-xs text-gray-500">Operator: {operatorInitials}</div>
              )}

              <div className="flex gap-2 justify-end">
                <button
                  onClick={() => setShowMeasurementDialog(false)}
                  className="px-4 py-2 text-gray-600 border rounded hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  onClick={handleMeasurementSubmit}
                  disabled={isSubmittingMeasurement}
                  className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50"
                >
                  {isSubmittingMeasurement ? "Saving..." : activeMeasurement ? "Save" : "Record"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showPassageDialog && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 max-w-sm w-full mx-4">
            <h3 className="text-lg font-semibold mb-4">
              {activePassage ? "Edit Passage" : "Passage Flask"}
            </h3>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">Dilution Factor</label>
                <input
                  type="number"
                  placeholder="e.g., 3 for 1:3"
                  value={dilutionFactor}
                  onChange={(e) => setDilutionFactor(parseFloat(e.target.value))}
                  className="w-full px-3 py-2 border rounded"
                />
                {dilutionFactor > 0 && (
                  <p className="text-xs text-gray-500 mt-1">
                    New density: {formatScientific(currentDensity / dilutionFactor)} cells/mL
                  </p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">Volume (mL)</label>
                <input
                  type="number"
                  value={passageVolume}
                  onChange={(e) => setPassageVolume(e.target.value)}
                  className="w-full px-3 py-2 border rounded"
                />
              </div>
              {operatorInitials && (
                <div className="text-xs text-gray-500">Operator: {operatorInitials}</div>
              )}

              <div className="flex gap-2 justify-end">
                <button
                  onClick={() => setShowPassageDialog(false)}
                  className="px-4 py-2 text-gray-600 border rounded hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  onClick={handlePassageSubmit}
                  disabled={isSubmittingPassage}
                  className="px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700 disabled:opacity-50"
                >
                  {isSubmittingPassage ? "Saving..." : activePassage ? "Save" : "Passage"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showExpandedChart && cellLine && (
        <div className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center z-[60] p-4">
          <div className="bg-white rounded-lg border w-full max-w-5xl max-h-[94vh] overflow-hidden">
            <div className="px-4 py-3 border-b flex items-center justify-between">
              <h3 className="text-base font-semibold">Growth Trajectory (Expanded)</h3>
              <button
                onClick={() => setShowExpandedChart(false)}
                className="px-3 py-1 border rounded hover:bg-gray-50"
              >
                Close
              </button>
            </div>
            <div className="p-4">
              <GrowthChart
                growthData={growthData}
                measurements={sortedMeasurements}
                maxDensity={cellLine.maxDensity}
                yellowThreshold={(cellLine.yellowAlertThreshold / 100) * cellLine.maxDensity}
                redThreshold={(cellLine.redAlertThreshold / 100) * cellLine.maxDensity}
                heightClassName="h-[70vh]"
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
