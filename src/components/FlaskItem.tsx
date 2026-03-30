import { Flask, CellLine, FlaskMeasurement, FlaskPassageHistory } from "../types";
import { useAppStore } from "../lib/store";
import { getFlaskStatus, getCurrentDensity } from "../lib/calculations";
import { getMeasurements, getPassageHistory } from "../lib/api";
import { useState, useMemo, useEffect } from "react";

interface FlaskItemProps {
  flask: Flask;
  cellLine: CellLine;
  isSelected: boolean;
  onToggleSelect: () => void;
}

export default function FlaskItem({
  flask,
  cellLine,
  isSelected,
  onToggleSelect,
}: FlaskItemProps) {
  const setSelectedFlask = useAppStore((s) => s.setSelectedFlask);
  const [showHover, setShowHover] = useState(false);
  const [measurements, setMeasurements] = useState<FlaskMeasurement[]>([]);
  const [passages, setPassages] = useState<FlaskPassageHistory[]>([]);

  // Load measurements and passages
  useEffect(() => {
    const loadData = async () => {
      const [meas, pass] = await Promise.all([
        getMeasurements(flask.id).catch(() => []),
        getPassageHistory(flask.id).catch(() => []),
      ]);
      setMeasurements(meas || []);
      setPassages(pass || []);
    };
    loadData();
  }, [flask.id]);

  // Memoize the current density and status calculation
  const { currentDensity, currentCellCount, currentPassage, status } = useMemo(() => {
    const density = getCurrentDensity(
      cellLine,
      passages,
      measurements,
      new Date(),
      flask.initialCellDensity,
      new Date(flask.createdAt),
    );
    const cellCount = density * flask.volume;
    const latestPassage = passages
      .slice()
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())[0];
    const currentPassageNumber = latestPassage?.passageNumber ?? flask.passageNumber;
    const flaskStatus = getFlaskStatus(density, cellLine);
    return {
      currentDensity: density,
      currentCellCount: cellCount,
      currentPassage: currentPassageNumber,
      status: flaskStatus,
    };
  }, [flask, cellLine, passages, measurements]);

  const handleClick = (e: React.MouseEvent) => {
    if (e.ctrlKey || e.metaKey) {
      onToggleSelect();
    } else {
      setSelectedFlask(flask.id);
    }
  };

  return (
    <div
      onClick={handleClick}
      onMouseEnter={() => setShowHover(true)}
      onMouseLeave={() => setShowHover(false)}
      className={`flask-item status-${status} ${isSelected ? "ring-2 ring-blue-500 ring-offset-2" : ""} relative`}
    >
      {isSelected && (
        <div className="absolute top-2 right-2 w-5 h-5 bg-blue-600 rounded border-2 border-blue-700 flex items-center justify-center text-white text-xs font-bold">
          ✓
        </div>
      )}
      <div className="flask-icon">🧫</div>

      {!showHover ? (
        <div className="flask-info">
          <div>
            <span className="flask-info-label">Cell Line:</span>
            <div className="flask-info-value text-xs truncate">{cellLine.name}</div>
          </div>
          <div>
            <span className="flask-info-label">Passage:</span>
            <div className="flask-info-value">{currentPassage}</div>
          </div>
          <div>
            <span className="flask-info-label">Density:</span>
            <div className="flask-info-value text-xs">
              {(currentDensity / 1e6).toFixed(1)}M/mL
            </div>
          </div>
        </div>
      ) : (
        <div className="flask-info text-xs">
          <div>
            <strong>{cellLine.name}</strong>
          </div>
          <div>Passage: {currentPassage}</div>
          <div>Current Density: {(currentDensity / 1e6).toFixed(2)}M/mL</div>
          <div>Current Cells: {(currentCellCount / 1e6).toFixed(1)}M</div>
          <div>Status: <span className={`font-bold ${status === "healthy" ? "text-green-600" : status === "ready" ? "text-yellow-600" : "text-red-600"}`}>{status}</span></div>
          <div className="text-gray-400 mt-2">Click for details</div>
        </div>
      )}
    </div>
  );
}
