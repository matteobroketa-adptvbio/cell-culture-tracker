import { useEffect, useMemo, useState } from "react";
import { CellLine } from "../types";
import {
  createCellLine,
  deleteCellLine,
  getCellLines,
  openExternalUrl,
  updateCellLine,
} from "../lib/api";

interface CellLineManagerProps {
  isSetup?: boolean;
  initialMode?: "add" | "manage";
  onComplete?: () => void;
  onClose?: () => void;
  onCellLinesChanged?: () => void | Promise<void>;
}

const PRESET_DOUBLING_TIMES = [24, 48, 72];

export default function CellLineManager({
  isSetup = false,
  initialMode = "add",
  onComplete,
  onClose,
  onCellLinesChanged,
}: CellLineManagerProps) {
  const [mode, setMode] = useState<"add" | "manage">(isSetup ? "add" : initialMode);
  const [cellLines, setCellLines] = useState<CellLine[]>([]);
  const [isLoadingCellLines, setIsLoadingCellLines] = useState(false);

  const [editingCellLineId, setEditingCellLineId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [doublingTime, setDoublingTime] = useState<number | null>(null);
  const [maxDensity, setMaxDensity] = useState("");
  const [yellowAlert, setYellowAlert] = useState("80");
  const [redAlert, setRedAlert] = useState("100");
  const [useCustomDoubling, setUseCustomDoubling] = useState(false);
  const [customDoublingTime, setCustomDoublingTime] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const isEditing = editingCellLineId !== null;

  const clearForm = () => {
    setEditingCellLineId(null);
    setName("");
    setDoublingTime(null);
    setMaxDensity("");
    setYellowAlert("80");
    setRedAlert("100");
    setUseCustomDoubling(false);
    setCustomDoublingTime("");
  };

  const loadCellLineLibrary = async () => {
    try {
      setIsLoadingCellLines(true);
      const lines = await getCellLines();
      setCellLines(lines);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load cell lines");
    } finally {
      setIsLoadingCellLines(false);
    }
  };

  useEffect(() => {
    if (!isSetup) {
      loadCellLineLibrary();
    }
  }, [isSetup]);

  const applyCellLineToForm = (cellLine: CellLine) => {
    setEditingCellLineId(cellLine.id);
    setName(cellLine.name);
    setMaxDensity(String(cellLine.maxDensity));
    setYellowAlert(String(cellLine.yellowAlertThreshold));
    setRedAlert(String(cellLine.redAlertThreshold));
    if (PRESET_DOUBLING_TIMES.includes(cellLine.doublingTime)) {
      setDoublingTime(cellLine.doublingTime);
      setUseCustomDoubling(false);
      setCustomDoublingTime("");
    } else {
      setDoublingTime(cellLine.doublingTime);
      setUseCustomDoubling(true);
      setCustomDoublingTime(String(cellLine.doublingTime));
    }
    setMode("add");
    setError("");
  };

  const finalDoublingTime = useMemo(() => {
    if (useCustomDoubling && customDoublingTime) {
      return parseFloat(customDoublingTime);
    }
    return doublingTime;
  }, [customDoublingTime, doublingTime, useCustomDoubling]);

  const validateForm = (): boolean => {
    if (!name.trim()) {
      setError("Cell line name is required");
      return false;
    }
    if (finalDoublingTime === null) {
      setError("Please select or enter a doubling time");
      return false;
    }

    const parsedMaxDensity = parseFloat(maxDensity);
    const parsedYellowAlert = parseFloat(yellowAlert);
    const parsedRedAlert = parseFloat(redAlert);

    if (!Number.isFinite(finalDoublingTime) || finalDoublingTime <= 0) {
      setError("Doubling time must be a positive number");
      return false;
    }
    if (!Number.isFinite(parsedMaxDensity) || parsedMaxDensity <= 0) {
      setError("Max density must be a positive number");
      return false;
    }
    if (!Number.isFinite(parsedYellowAlert) || parsedYellowAlert < 0 || parsedYellowAlert > 200) {
      setError("Yellow alert must be between 0 and 200");
      return false;
    }
    if (!Number.isFinite(parsedRedAlert) || parsedRedAlert < 0 || parsedRedAlert > 200) {
      setError("Red alert must be between 0 and 200");
      return false;
    }
    if (parsedYellowAlert > parsedRedAlert) {
      setError("Yellow alert cannot be greater than red alert");
      return false;
    }
    return true;
  };

  const notifyCellLineChanged = async () => {
    if (onCellLinesChanged) {
      await onCellLinesChanged();
    }
  };

  const handleSaveCellLine = async () => {
    setError("");
    if (!validateForm()) {
      return;
    }

    try {
      setIsSaving(true);

      const parsedMaxDensity = parseFloat(maxDensity);
      const parsedYellowAlert = parseFloat(yellowAlert);
      const parsedRedAlert = parseFloat(redAlert);
      const payload = [
        name.trim(),
        finalDoublingTime!,
        parsedMaxDensity,
        parsedYellowAlert,
        parsedRedAlert,
      ] as const;

      if (isEditing && editingCellLineId) {
        await updateCellLine(editingCellLineId, ...payload);
      } else {
        await createCellLine(...payload);
      }

      if (!isSetup) {
        await loadCellLineLibrary();
      }
      await notifyCellLineChanged();

      if (isSetup) {
        onComplete?.();
        return;
      }

      clearForm();
      setMode("manage");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save cell line");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteCellLine = async (cellLine: CellLine) => {
    const confirmed = window.confirm(
      `Delete "${cellLine.name}" and all flasks linked to it? This cannot be undone.`,
    );
    if (!confirmed) {
      return;
    }

    try {
      setDeletingId(cellLine.id);
      setError("");
      await deleteCellLine(cellLine.id);
      if (!isSetup) {
        await loadCellLineLibrary();
      }
      await notifyCellLineChanged();
      if (editingCellLineId === cellLine.id) {
        clearForm();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete cell line");
    } finally {
      setDeletingId(null);
    }
  };

  const closeModal = () => {
    if (onClose) {
      onClose();
      return;
    }
    onComplete?.();
  };

  const openCellLineHelp = async (cellLineName: string) => {
    const query = encodeURIComponent(`${cellLineName} cell line culture tips tricks`);
    const url = `https://www.google.com/search?q=${query}`;
    try {
      await openExternalUrl(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to open help link");
    }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg p-8 max-w-2xl w-full max-h-[90vh] overflow-y-auto">
        <h2 className="text-2xl font-bold mb-4">
          {isSetup ? "Welcome to Cell Culture Tracker" : "Manage Cell Lines"}
        </h2>

        {isSetup && (
          <p className="text-gray-600 mb-6">
            Before you begin, create your first cell line with growth parameters.
          </p>
        )}

        {!isSetup && (
          <div className="flex gap-2 mb-6">
            <button
              onClick={() => setMode("add")}
              className={`px-3 py-2 border rounded text-sm font-medium transition ${
                mode === "add"
                  ? "bg-blue-600 text-white border-blue-600"
                  : "bg-white text-gray-700 border-gray-300 hover:border-blue-400"
              }`}
            >
              Add New
            </button>
            <button
              onClick={() => setMode("manage")}
              className={`px-3 py-2 border rounded text-sm font-medium transition ${
                mode === "manage"
                  ? "bg-blue-600 text-white border-blue-600"
                  : "bg-white text-gray-700 border-gray-300 hover:border-blue-400"
              }`}
            >
              Edit / Delete
            </button>
          </div>
        )}

        {(mode === "add" || isSetup) && (
          <div className="space-y-4">
            <h3 className="text-base font-semibold">
              {isEditing ? "Edit Cell Line" : "Add Cell Line"}
            </h3>

            <div>
              <label className="block text-sm font-medium mb-1">Cell Line Name</label>
              <input
                type="text"
                placeholder="e.g., Jurkat-NFAT-eGFP"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 border rounded"
              />
              <p className="text-xs text-gray-500 mt-1">
                Letters, numbers, dots, dashes, and underscores allowed
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium mb-2">Doubling Time (hours)</label>
              <div className="grid grid-cols-3 gap-2 mb-2">
                {PRESET_DOUBLING_TIMES.map((time) => (
                  <button
                    key={time}
                    onClick={() => {
                      setDoublingTime(time);
                      setUseCustomDoubling(false);
                    }}
                    className={`px-3 py-2 border rounded font-medium transition ${
                      doublingTime === time && !useCustomDoubling
                        ? "bg-blue-600 text-white border-blue-600"
                        : "bg-white text-gray-700 border-gray-300 hover:border-blue-400"
                    }`}
                  >
                    {time}h
                  </button>
                ))}
              </div>
              {!useCustomDoubling && (
                <button
                  onClick={() => setUseCustomDoubling(true)}
                  className="w-full px-3 py-2 border border-gray-300 rounded text-gray-700 hover:border-blue-400 transition"
                >
                  Custom
                </button>
              )}
              {useCustomDoubling && (
                <div className="flex gap-2">
                  <input
                    type="number"
                    placeholder="Enter custom hours"
                    value={customDoublingTime}
                    onChange={(e) => setCustomDoublingTime(e.target.value)}
                    className="flex-1 px-3 py-2 border rounded"
                  />
                  <button
                    onClick={() => setUseCustomDoubling(false)}
                    className="px-3 py-2 border rounded text-gray-600 hover:bg-gray-50"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium mb-1">Max Density (cells/mL)</label>
              <input
                type="number"
                placeholder="e.g., 1500000"
                value={maxDensity}
                onChange={(e) => setMaxDensity(e.target.value)}
                className="w-full px-3 py-2 border rounded"
              />
            </div>

            <div className="flex gap-4">
              <div className="flex-1">
                <label className="block text-sm font-medium mb-1">Yellow Alert %</label>
                <input
                  type="number"
                  value={yellowAlert}
                  onChange={(e) => setYellowAlert(e.target.value)}
                  className="w-full px-3 py-2 border rounded"
                />
              </div>
              <div className="flex-1">
                <label className="block text-sm font-medium mb-1">Red Alert %</label>
                <input
                  type="number"
                  value={redAlert}
                  onChange={(e) => setRedAlert(e.target.value)}
                  className="w-full px-3 py-2 border rounded"
                />
              </div>
            </div>

            <div className="flex gap-2">
              {isEditing && !isSetup && (
                <button
                  onClick={clearForm}
                  className="px-4 py-2 text-gray-600 border rounded hover:bg-gray-50"
                >
                  Cancel Edit
                </button>
              )}
              <button
                onClick={handleSaveCellLine}
                disabled={isSaving}
                className="flex-1 px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed font-medium"
              >
                {isSaving ? "Saving..." : isEditing ? "Save Changes" : "Add Cell Line"}
              </button>
            </div>
          </div>
        )}

        {!isSetup && mode === "manage" && (
          <div className="space-y-3">
            <h3 className="text-base font-semibold">Cell Line Library</h3>

            {isLoadingCellLines && (
              <div className="text-sm text-gray-500">Loading cell lines...</div>
            )}

            {!isLoadingCellLines && cellLines.length === 0 && (
              <div className="p-3 bg-gray-50 border rounded text-sm text-gray-600">
                No cell lines yet. Use "Add New" to create one.
              </div>
            )}

            {!isLoadingCellLines && cellLines.length > 0 && (
              <div className="space-y-2">
                {cellLines.map((cellLine) => (
                  <div
                    key={cellLine.id}
                    className="p-3 border rounded flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-medium">{cellLine.name}</div>
                      <div className="text-xs text-gray-500 mt-1">
                        DT: {cellLine.doublingTime}h • Max: {cellLine.maxDensity.toLocaleString()}{" "}
                        cells/mL • Alerts: {cellLine.yellowAlertThreshold}% /{" "}
                        {cellLine.redAlertThreshold}%
                      </div>
                    </div>
                    <div className="flex gap-2 shrink-0">
                      <button
                        onClick={() => applyCellLineToForm(cellLine)}
                        className="px-2 py-1 text-xs border rounded hover:bg-gray-100"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => void openCellLineHelp(cellLine.name)}
                        className="px-2 py-1 text-xs border border-blue-300 text-blue-700 rounded hover:bg-blue-50"
                      >
                        Help
                      </button>
                      <button
                        onClick={() => handleDeleteCellLine(cellLine)}
                        disabled={deletingId === cellLine.id}
                        className="px-2 py-1 text-xs border border-red-300 text-red-700 rounded hover:bg-red-50 disabled:opacity-50"
                      >
                        {deletingId === cellLine.id ? "Deleting..." : "Delete"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {error && (
          <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded text-red-700 text-sm">
            {error}
          </div>
        )}

        {!isSetup && (
          <button
            onClick={closeModal}
            className="w-full mt-6 px-4 py-2 text-gray-600 border rounded hover:bg-gray-50"
          >
            Close
          </button>
        )}
      </div>
    </div>
  );
}
