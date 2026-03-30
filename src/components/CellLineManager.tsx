import { useState } from "react";
import { createCellLine } from "../lib/api";

interface CellLineManagerProps {
  isSetup?: boolean;
  onComplete?: () => void;
}

export default function CellLineManager({
  isSetup = false,
  onComplete,
}: CellLineManagerProps) {
  const [name, setName] = useState("");
  const [doublingTime, setDoublingTime] = useState<number | null>(null);
  const [maxDensity, setMaxDensity] = useState("");
  const [yellowAlert, setYellowAlert] = useState("80");
  const [redAlert, setRedAlert] = useState("100");
  const [useCustomDoubling, setUseCustomDoubling] = useState(false);
  const [customDoublingTime, setCustomDoublingTime] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");

  const handleAddCellLine = async () => {
    setError("");

    // Validation
    if (!name.trim()) {
      setError("Cell line name is required");
      return;
    }
    if (doublingTime === null && !useCustomDoubling) {
      setError("Please select or enter a doubling time");
      return;
    }
    if (!maxDensity) {
      setError("Max density is required");
      return;
    }

    const finalDoublingTime =
      useCustomDoubling && customDoublingTime
        ? parseFloat(customDoublingTime)
        : doublingTime;
    const parsedMaxDensity = parseFloat(maxDensity);
    const parsedYellowAlert = parseFloat(yellowAlert);
    const parsedRedAlert = parseFloat(redAlert);

    if (!finalDoublingTime || finalDoublingTime <= 0) {
      setError("Doubling time must be a positive number");
      return;
    }

    if (!Number.isFinite(parsedMaxDensity) || parsedMaxDensity <= 0) {
      setError("Max density must be a positive number");
      return;
    }

    if (!Number.isFinite(parsedYellowAlert) || parsedYellowAlert < 0 || parsedYellowAlert > 200) {
      setError("Yellow alert must be between 0 and 200");
      return;
    }

    if (!Number.isFinite(parsedRedAlert) || parsedRedAlert < 0 || parsedRedAlert > 200) {
      setError("Red alert must be between 0 and 200");
      return;
    }

    if (parsedYellowAlert > parsedRedAlert) {
      setError("Yellow alert cannot be greater than red alert");
      return;
    }

    try {
      setIsLoading(true);
      await createCellLine(
        name,
        finalDoublingTime,
        parsedMaxDensity,
        parsedYellowAlert,
        parsedRedAlert
      );

      // Reset form
      setName("");
      setDoublingTime(null);
      setMaxDensity("");
      setYellowAlert("80");
      setRedAlert("100");
      setUseCustomDoubling(false);
      setCustomDoublingTime("");

      if (onComplete) {
        onComplete();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create cell line");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg p-8 max-w-md w-full max-h-[90vh] overflow-y-auto">
        <h2 className="text-2xl font-bold mb-4">
          {isSetup ? "Welcome to Cell Culture Tracker" : "Manage Cell Lines"}
        </h2>

        {isSetup && (
          <p className="text-gray-600 mb-6">
            Before you begin, you need to create your cell line library with growth
            parameters.
          </p>
        )}

        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">Cell Line Name</label>
            <input
              type="text"
              placeholder="e.g., Jurkat-NFAT-eGFP"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 border rounded"
            />
            <p className="text-xs text-gray-500 mt-1">Letters, numbers, dots, dashes, and underscores allowed</p>
          </div>

          <div>
            <label className="block text-sm font-medium mb-2">
              Doubling Time (hours)
            </label>
            <div className="grid grid-cols-3 gap-2 mb-2">
              {[24, 48, 72].map((time) => (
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
            <label className="block text-sm font-medium mb-1">
              Max Density (cells/mL)
            </label>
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
              <label className="block text-sm font-medium mb-1">
                Yellow Alert %
              </label>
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

          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded text-red-700 text-sm">
              {error}
            </div>
          )}

          <button
            onClick={handleAddCellLine}
            disabled={isLoading}
            className="w-full px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed font-medium"
          >
            {isLoading ? "Adding..." : "Add Cell Line"}
          </button>
        </div>

        {!isSetup && onComplete && (
          <button
            onClick={onComplete}
            className="w-full mt-4 px-4 py-2 text-gray-600 border rounded hover:bg-gray-50"
          >
            Close
          </button>
        )}
      </div>
    </div>
  );
}
