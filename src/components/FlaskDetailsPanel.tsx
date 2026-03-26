import { useState, useMemo, useEffect } from "react";
import { Flask, CellLine, FlaskPassageHistory, FlaskMeasurement } from "../types";
import { useAppStore } from "../lib/store";
import { addMeasurement, passageFlask, getPassageHistory, deleteFlask, getMeasurements, getCellLines } from "../lib/api";
import { formatScientific, formatNumberWithCommas, parseFormattedNumber } from "../lib/formatting";
import { getCurrentDensity, getFlaskStatus, calculateTheoreticalGrowth } from "../lib/calculations";
import GrowthChart from "./GrowthChart";

interface FlaskDetailsPanelProps {
  flask: Flask;
  onFlaskUpdated?: () => void;
  onFlaskDeleted?: () => void;
}

export default function FlaskDetailsPanel({ flask, onFlaskUpdated, onFlaskDeleted }: FlaskDetailsPanelProps) {
  const setSelectedFlask = useAppStore((s) => s.setSelectedFlask);
  const [showMeasurementDialog, setShowMeasurementDialog] = useState(false);
  const [showPassageDialog, setShowPassageDialog] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [showChart, setShowChart] = useState(false);
  const [measurements, setMeasurements] = useState<FlaskMeasurement[]>([]);
  const [passages, setPassages] = useState<FlaskPassageHistory[]>([]);
  const [cellLines, setCellLines] = useState<CellLine[]>([]);

  // Measurement form state
  const [measuredDensityDisplay, setMeasuredDensityDisplay] = useState("");
  const [measurementVolume, setMeasurementVolume] = useState(flask.volume.toString());
  const [measurementNotes, setMeasurementNotes] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Passage form state
  const [dilutionFactor, setDilutionFactor] = useState(3);
  const [passageVolume, setPassageVolume] = useState(flask.volume.toString());

  // Fetch cell lines on mount
  useEffect(() => {
    getCellLines().then(setCellLines);
  }, []);

  // Get the cell line for this flask
  const cellLine = useMemo(() => cellLines.find((cl) => cl.id === flask.cellLineId), [cellLines, flask.cellLineId]);

  // Calculate current values whenever measurements/passages change
  const { currentDensity, currentCellCount, currentPassageNumber, status } = useMemo(() => {
    if (!cellLine || !measurements || !passages) return { currentDensity: 0, currentCellCount: 0, currentPassageNumber: flask.passageNumber, status: "healthy" };

    const now = new Date();
    const density = getCurrentDensity(cellLine, passages, measurements, now);
    const cellCount = density * flask.volume;
    const latestPassage = passages.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())[0];
    const passageNum = latestPassage ? latestPassage.passageNumber : flask.passageNumber;
    const flaskStatus = getFlaskStatus(density, cellLine);

    return {
      currentDensity: density,
      currentCellCount: cellCount,
      currentPassageNumber: passageNum,
      status: flaskStatus,
    };
  }, [cellLine, measurements, passages, flask.passageNumber, flask.volume]);

  // Calculate growth trajectory data for chart
  const growthData = useMemo(() => {
    if (!cellLine || !measurements || measurements.length === 0) {
      // If no measurements, generate theoretical trajectory from creation
      const now = new Date();
      const flaskCreatedTime = new Date(flask.createdAt);
      return calculateTheoreticalGrowth(
        cellLine!,
        flaskCreatedTime,
        flask.initialCellDensity,
        now,
        []
      );
    }

    // Use measured data as reset points
    const now = new Date();
    const flaskCreatedTime = new Date(flask.createdAt);

    return calculateTheoreticalGrowth(
      cellLine,
      flaskCreatedTime,
      flask.initialCellDensity,
      now,
      measurements
    );
  }, [cellLine, flask, measurements]);

  const loadHistory = async () => {
    const [meas, pass] = await Promise.all([
      getMeasurements(flask.id),
      getPassageHistory(flask.id),
    ]);
    setMeasurements(meas || []);
    setPassages(pass || []);
  };

  const handleRecordMeasurement = async () => {
    if (!measuredDensityDisplay) {
      alert("Please enter a cell density");
      return;
    }

    try {
      setIsSubmitting(true);
      const measuredDensity = parseFormattedNumber(measuredDensityDisplay);
      await addMeasurement(
        flask.id,
        measuredDensity,
        parseFloat(measurementVolume),
        measurementNotes
      );
      alert("Measurement recorded successfully");
      setShowMeasurementDialog(false);
      setMeasuredDensityDisplay("");
      setMeasurementNotes("");
      await loadHistory();
      if (onFlaskUpdated) onFlaskUpdated();
    } catch (error) {
      console.error("Failed to record measurement:", error);
      alert("Failed to record measurement");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePassageFlask = async () => {
    if (dilutionFactor <= 0) {
      alert("Dilution factor must be greater than 0");
      return;
    }

    try {
      setIsSubmitting(true);
      await passageFlask(flask.id, dilutionFactor, parseFloat(passageVolume));
      alert("Flask passaged successfully");
      setShowPassageDialog(false);
      await loadHistory();
      if (onFlaskUpdated) onFlaskUpdated();
    } catch (error) {
      console.error("Failed to passage flask:", error);
      alert("Failed to passage flask");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteFlask = async () => {
    if (!window.confirm("Are you sure you want to delete this flask? This cannot be undone.")) {
      return;
    }

    try {
      await deleteFlask(flask.id);
      setSelectedFlask(null);
      if (onFlaskDeleted) onFlaskDeleted();
    } catch (error) {
      console.error("Failed to delete flask:", error);
      alert("Failed to delete flask");
    }
  };

  const handleShowHistory = async () => {
    if (!showHistory) {
      await loadHistory();
    }
    setShowHistory(!showHistory);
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
              ✕
            </button>
          </div>

          <div className="space-y-4">
            <div className={`p-3 rounded ${status === "healthy" ? "bg-green-50 border-green-200" : status === "ready" ? "bg-yellow-50 border-yellow-200" : "bg-red-50 border-red-200"} border`}>
              <div className="flex items-center justify-between">
                <div>
                  <label className="block text-sm font-medium text-gray-600 mb-1">
                    Current Passage
                  </label>
                  <div className="text-2xl font-bold">{currentPassageNumber}</div>
                </div>
                <div className={`px-3 py-1 rounded text-white text-xs font-semibold ${status === "healthy" ? "bg-green-600" : status === "ready" ? "bg-yellow-600" : "bg-red-600"}`}>
                  {status === "healthy" ? "Healthy" : status === "ready" ? "Ready" : "Overconfluent"}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-600 mb-1">
                Volume
              </label>
              <div>{flask.volume}mL</div>
            </div>

            <div className="p-3 bg-blue-50 border border-blue-200 rounded">
              <label className="block text-sm font-medium text-gray-600 mb-1">
                Current Cell Count
              </label>
              <div className="text-lg font-bold text-blue-700">{formatScientific(currentCellCount)} cells</div>
            </div>

            <div className="p-3 bg-blue-50 border border-blue-200 rounded">
              <label className="block text-sm font-medium text-gray-600 mb-1">
                Current Cell Density
              </label>
              <div className="text-lg font-bold text-blue-700">{formatScientific(currentDensity)} cells/mL</div>
            </div>

            <div className="pt-2 border-t text-xs text-gray-500">
              <div>Initial: {formatScientific(flask.initialCellCount)} cells</div>
              <div>Created: {new Date(flask.createdAt).toLocaleDateString()}</div>
            </div>

            <div className="pt-4 border-t">
              <h3 className="font-semibold mb-3">Actions</h3>
              <div className="space-y-2">
                <button
                  onClick={() => setShowMeasurementDialog(true)}
                  className="w-full px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 transition-colors"
                >
                  Record Measurement
                </button>
                <button
                  onClick={() => setShowPassageDialog(true)}
                  className="w-full px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700 transition-colors"
                >
                  Passage Flask
                </button>
                <button
                  onClick={() => {
                    setShowChart(!showChart);
                    if (!showChart) loadHistory();
                  }}
                  className="w-full px-4 py-2 border border-gray-300 rounded hover:bg-gray-50 transition-colors"
                >
                  {showChart ? "Hide Chart" : "View Growth Chart"}
                </button>
                <button
                  onClick={handleShowHistory}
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
                {cellLine && (
                  <>
                    <GrowthChart
                      growthData={growthData}
                      measurements={measurements}
                      maxDensity={cellLine.maxDensity}
                      yellowThreshold={(cellLine.yellorAlertThreshold / 100) * cellLine.maxDensity}
                      redThreshold={(cellLine.redAlertThreshold / 100) * cellLine.maxDensity}
                    />
                    <div className="mt-3 grid grid-cols-2 gap-2 text-xs bg-gray-50 p-2 rounded">
                      <div className="flex justify-between">
                        <span>Time Elapsed:</span>
                        <span>{Math.round((new Date().getTime() - new Date(flask.createdAt).getTime()) / (1000 * 60 * 60))}h</span>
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
                )}
              </div>
            )}

            {showHistory && (
              <div className="pt-4 border-t max-h-64 overflow-y-auto">
                <h3 className="font-semibold mb-2">History</h3>
                
                {measurements.length > 0 && (
                  <div className="mb-4">
                    <h4 className="text-sm font-medium text-gray-700 mb-2">Measurements</h4>
                    <div className="space-y-2 text-xs">
                      {measurements.map((m) => (
                        <div key={m.id} className="bg-gray-50 p-2 rounded">
                          <div>{formatScientific(m.measuredCellDensity)} cells/mL</div>
                          <div className="text-gray-500">{new Date(m.createdAt).toLocaleDateString()}</div>
                          {m.notes && <div className="text-gray-600 italic">{m.notes}</div>}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {passages.length > 0 && (
                  <div>
                    <h4 className="text-sm font-medium text-gray-700 mb-2">Passages</h4>
                    <div className="space-y-2 text-xs">
                      {passages.map((p) => (
                        <div key={p.id} className="bg-gray-50 p-2 rounded">
                          <div>Dilution: 1:{p.dilutionFactor} • Volume: {p.volume}mL</div>
                          <div className="text-gray-500">{new Date(p.passageDate).toLocaleDateString()}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {measurements.length === 0 && passages.length === 0 && (
                  <p className="text-sm text-gray-500">No measurements or passages yet</p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Measurement Dialog */}
      {showMeasurementDialog && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 max-w-sm w-full mx-4">
            <h3 className="text-lg font-semibold mb-4">Record Measurement</h3>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">
                  Cell Density (cells/mL)
                </label>
                <input
                  type="text"
                  placeholder="e.g., 1,500,000"
                  value={measuredDensityDisplay}
                  onChange={(e) => {
                    const numericOnly = e.target.value.replace(/[^\d]/g, "");
                    if (numericOnly) {
                      setMeasuredDensityDisplay(formatNumberWithCommas(parseInt(numericOnly, 10)));
                    } else {
                      setMeasuredDensityDisplay("");
                    }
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

              <div className="flex gap-2 justify-end">
                <button
                  onClick={() => setShowMeasurementDialog(false)}
                  className="px-4 py-2 text-gray-600 border rounded hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  onClick={handleRecordMeasurement}
                  disabled={isSubmitting}
                  className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50"
                >
                  {isSubmitting ? "Recording..." : "Record"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Passage Dialog */}
      {showPassageDialog && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 max-w-sm w-full mx-4">
            <h3 className="text-lg font-semibold mb-4">Passage Flask</h3>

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
                <p className="text-xs text-gray-500 mt-1">
                  New density: {formatScientific(flask.initialCellDensity / dilutionFactor)} cells/mL
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">New Volume (mL)</label>
                <input
                  type="number"
                  value={passageVolume}
                  onChange={(e) => setPassageVolume(e.target.value)}
                  className="w-full px-3 py-2 border rounded"
                />
              </div>

              <div className="flex gap-2 justify-end">
                <button
                  onClick={() => setShowPassageDialog(false)}
                  className="px-4 py-2 text-gray-600 border rounded hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  onClick={handlePassageFlask}
                  disabled={isSubmitting}
                  className="px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700 disabled:opacity-50"
                >
                  {isSubmitting ? "Passaging..." : "Passage"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
