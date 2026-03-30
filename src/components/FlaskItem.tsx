import { useEffect, useMemo, useState } from "react";
import { Flask, CellLine, FlaskMeasurement, FlaskPassageHistory } from "../types";
import { useAppStore } from "../lib/store";
import {
  estimateHoursToDensity,
  getCurrentDensity,
  getFlaskStatus,
  getLatestRecordedVolume,
} from "../lib/calculations";
import { getMeasurements, getPassageHistory, updateFlaskName } from "../lib/api";
import { formatScientific } from "../lib/formatting";

interface FlaskItemProps {
  flask: Flask;
  cellLine: CellLine;
  refreshKey: number;
  densityMode: "detailed" | "compact";
  isSelected: boolean;
  onToggleSelect: () => void;
  onFlaskUpdated?: () => void;
  customColor?: string;
}

function hexToRgba(hex: string, alpha: number): string {
  const cleaned = hex.replace("#", "").trim();
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `rgba(37,99,235,${alpha})`;
  }
  const r = parseInt(cleaned.slice(0, 2), 16);
  const g = parseInt(cleaned.slice(2, 4), 16);
  const b = parseInt(cleaned.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function formatRelativeTime(timestamp: string, nowMs: number): string {
  const parsed = new Date(timestamp).getTime();
  if (!Number.isFinite(parsed)) {
    return "unknown";
  }

  const deltaMs = Math.max(0, nowMs - parsed);
  const minutes = Math.floor(deltaMs / (1000 * 60));
  if (minutes < 1) {
    return "just now";
  }
  if (minutes < 60) {
    return `${minutes}m ago`;
  }

  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `${hours}h ago`;
  }

  const days = Math.floor(hours / 24);
  if (days < 7) {
    return `${days}d ago`;
  }

  return new Date(parsed).toLocaleDateString();
}

export default function FlaskItem({
  flask,
  cellLine,
  refreshKey,
  densityMode,
  isSelected,
  onToggleSelect,
  onFlaskUpdated,
  customColor,
}: FlaskItemProps) {
  const setSelectedFlask = useAppStore((s) => s.setSelectedFlask);
  const [measurements, setMeasurements] = useState<FlaskMeasurement[]>([]);
  const [passages, setPassages] = useState<FlaskPassageHistory[]>([]);
  const [isEditingName, setIsEditingName] = useState(false);
  const [nameInput, setNameInput] = useState(flask.flaskName || "");
  const [isSavingName, setIsSavingName] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());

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
  }, [flask.id, flask.updatedAt, flask.passageNumber, refreshKey]);

  useEffect(() => {
    if (!isEditingName) {
      setNameInput(flask.flaskName || "");
    }
  }, [flask.flaskName, flask.id, isEditingName]);

  useEffect(() => {
    const intervalId = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(intervalId);
  }, []);

  const { currentDensity, currentCellCount, currentPassage, status, currentVolume } = useMemo(() => {
    const now = new Date();
    const density = getCurrentDensity(
      cellLine,
      passages,
      measurements,
      now,
      flask.initialCellDensity,
      new Date(flask.createdAt),
    );
    const latestVolume = getLatestRecordedVolume(passages, measurements, flask.volume, now);
    const cellCount = density * latestVolume;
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
      currentVolume: latestVolume,
    };
  }, [flask, cellLine, passages, measurements]);

  const densitySeries = useMemo(() => {
    const events: { t: number; density: number }[] = [
      { t: new Date(flask.createdAt).getTime(), density: flask.initialCellDensity },
      ...passages.map((passage) => ({
        t: new Date(passage.timestamp).getTime(),
        density: passage.cellDensityAtPassage,
      })),
      ...measurements.map((measurement) => ({
        t: new Date(measurement.timestamp).getTime(),
        density: measurement.measuredCellDensity,
      })),
      { t: Date.now(), density: currentDensity },
    ]
      .filter((point) => Number.isFinite(point.t) && Number.isFinite(point.density))
      .sort((a, b) => a.t - b.t);

    const deduped: { t: number; density: number }[] = [];
    for (const event of events) {
      if (!deduped.length || deduped[deduped.length - 1].t !== event.t) {
        deduped.push(event);
      } else {
        deduped[deduped.length - 1] = event;
      }
    }
    return deduped.slice(-12);
  }, [currentDensity, flask.createdAt, flask.initialCellDensity, measurements, passages]);

  const sparklinePath = useMemo(() => {
    if (densitySeries.length < 2) {
      return "";
    }
    const width = 130;
    const height = 26;
    const pad = 2;
    const minDensity = Math.min(...densitySeries.map((point) => point.density));
    const maxDensity = Math.max(...densitySeries.map((point) => point.density));
    const range = maxDensity - minDensity || 1;

    return densitySeries
      .map((point, index) => {
        const x =
          densitySeries.length === 1
            ? width / 2
            : pad + (index / (densitySeries.length - 1)) * (width - pad * 2);
        const y = height - pad - ((point.density - minDensity) / range) * (height - pad * 2);
        return `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(" ");
  }, [densitySeries]);

  const lastUpdatedLabel = useMemo(
    () => formatRelativeTime(flask.updatedAt, nowMs),
    [flask.updatedAt, nowMs],
  );

  const { dueSoon, dueSoonLabel } = useMemo(() => {
    const yellowThreshold = (cellLine.yellowAlertThreshold / 100) * cellLine.maxDensity;
    const hours = estimateHoursToDensity(currentDensity, yellowThreshold, cellLine, 168);
    const isDueSoon =
      status === "healthy" && hours !== null && Number.isFinite(hours) && hours <= 24;
    const rounded = hours === null ? null : Math.max(1, Math.round(hours));
    return {
      dueSoon: isDueSoon,
      dueSoonLabel: rounded === null ? null : `${rounded}h`,
    };
  }, [cellLine, currentDensity, status]);

  const handleClick = (e: React.MouseEvent) => {
    if (e.ctrlKey || e.metaKey) {
      onToggleSelect();
    } else {
      setSelectedFlask(flask.id);
    }
  };

  const handleSaveName = async () => {
    if (isSavingName) {
      return;
    }

    const normalizedName = nameInput.trim();
    const currentName = (flask.flaskName || "").trim();
    if (normalizedName === currentName) {
      setIsEditingName(false);
      return;
    }

    try {
      setIsSavingName(true);
      await updateFlaskName(flask.id, normalizedName || undefined);
      setIsEditingName(false);
      onFlaskUpdated?.();
    } catch (error) {
      console.error("Failed to update flask name from card:", error);
      alert("Failed to update flask name");
    } finally {
      setIsSavingName(false);
    }
  };

  const displayFlaskName = (flask.flaskName || "").trim();

  return (
    <div
      onClick={handleClick}
      className={`flask-item ${densityMode === "compact" ? "flask-item-compact" : ""} status-${status} ${
        isSelected ? "ring-2 ring-blue-500" : ""
      } relative ${customColor ? "has-custom-color" : ""}`}
      style={
        customColor
          ? {
              borderColor: customColor,
              boxShadow: `0 0 0 1px ${customColor}, 0 2px 10px ${hexToRgba(customColor, 0.16)}`,
            }
          : undefined
      }
    >
      {customColor && <div className="flask-color-accent" style={{ backgroundColor: customColor }} />}
      {isSelected && (
        <div className="absolute top-2 right-2 w-5 h-5 bg-blue-600 rounded border-2 border-blue-700 flex items-center justify-center text-white text-xs font-bold">
          ✓
        </div>
      )}
      {dueSoon && (
        <div className="absolute top-2 left-2 px-2 py-0.5 text-[10px] font-semibold rounded bg-amber-500 text-white">
          Due Soon {dueSoonLabel ? `(${dueSoonLabel})` : ""}
        </div>
      )}

      <div className="flask-info flask-card-layout">
        {(isEditingName || displayFlaskName) && (
          <div>
            <span className="flask-info-label">Flask Name:</span>
            {isEditingName ? (
              <input
                autoFocus
                maxLength={80}
                value={nameInput}
                onClick={(event) => event.stopPropagation()}
                onChange={(event) => setNameInput(event.target.value)}
                onBlur={() => {
                  void handleSaveName();
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    void handleSaveName();
                  }
                  if (event.key === "Escape") {
                    setNameInput(flask.flaskName || "");
                    setIsEditingName(false);
                  }
                }}
                className="w-full px-2 py-1 border rounded text-sm"
                placeholder="Optional flask name"
              />
            ) : (
              <div
                className="flask-card-name"
                title="Double-click to rename"
                onDoubleClick={(event) => {
                  event.stopPropagation();
                  setIsEditingName(true);
                }}
              >
                {displayFlaskName}
              </div>
            )}
          </div>
        )}

        <div>
          <span className="flask-info-label">Cell Line:</span>
          <div className="flask-card-cell-line" title={cellLine.name}>
            {cellLine.name}
          </div>
        </div>

        <div>
          <span className="flask-info-label">Passage:</span>
          <div className="flask-card-medium">{currentPassage}</div>
        </div>

        <div>
          <span className="flask-info-label">Density:</span>
          <div className="flask-card-medium">
            {densityMode === "compact"
              ? `${(currentDensity / 1e6).toFixed(2)}M/mL`
              : `${formatScientific(currentDensity)} cells/mL`}
          </div>
        </div>

        {densityMode === "detailed" && (
          <div>
            <span className="flask-info-label">Density Trend:</span>
            <svg viewBox="0 0 130 26" className="flask-sparkline" preserveAspectRatio="none">
              {sparklinePath && (
                <path d={sparklinePath} className={`flask-sparkline-path sparkline-${status}`} />
              )}
            </svg>
          </div>
        )}

        <div>
          <span className="flask-info-label">Cell Count:</span>
          <div className="flask-card-small">{formatScientific(currentCellCount)} cells</div>
        </div>

        <div>
          <span className="flask-info-label">Cell Flask:</span>
          <div className="flask-card-small">{flask.flaskType}</div>
        </div>

        <div>
          <span className="flask-info-label">Medium:</span>
          <div className="flask-card-small">{flask.medium || "Not set"}</div>
        </div>

        {densityMode === "detailed" && (
          <>
            <div>
              <span className="flask-info-label">Volume:</span>
              <div className="flask-card-small">{currentVolume} mL</div>
            </div>

            <div>
              <span className="flask-info-label">Updated:</span>
              <div className="flask-card-small">{lastUpdatedLabel}</div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
