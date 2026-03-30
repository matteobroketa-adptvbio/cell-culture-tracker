import { useEffect, useState } from "react";
import { Flask, CellLine } from "../types";
import { useAppStore } from "../lib/store";
import { Plus } from "lucide-react";
import FlaskItem from "./FlaskItem";
import { createFlask, batchPassageFlasks } from "../lib/api";
import { formatNumberWithCommas, parseFormattedNumber } from "../lib/formatting";

interface FlaskGridProps {
  flasks: Flask[];
  cellLines: CellLine[];
  incubatorId: string;
  onFlaskAdded?: (flask: Flask) => void;
  onFlaskDeleted?: () => void;
}

export default function FlaskGrid({ flasks, cellLines, incubatorId, onFlaskAdded, onFlaskDeleted }: FlaskGridProps) {
  const selectedFlaskIds = useAppStore((s) => s.selectedFlaskIds);
  const toggleFlaskSelection = useAppStore((s) => s.toggleFlaskSelection);
  const clearFlaskSelection = useAppStore((s) => s.clearFlaskSelection);
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [showBatchPassageDialog, setShowBatchPassageDialog] = useState(false);
  const [selectedCellLineId, setSelectedCellLineId] = useState(cellLines[0]?.id || "");
  const [volume, setVolume] = useState(10);
  const [passageNumber, setPassageNumber] = useState(1);
  const [initialCellCountDisplay, setInitialCellCountDisplay] = useState("2,000,000");
  const [isCreating, setIsCreating] = useState(false);
  
  // Batch passage form state
  const [batchDilutionFactor, setBatchDilutionFactor] = useState(3);
  const [batchVolume, setBatchVolume] = useState(10);
  const [isBatchProcessing, setIsBatchProcessing] = useState(false);

  useEffect(() => {
    if (!selectedCellLineId && cellLines.length > 0) {
      setSelectedCellLineId(cellLines[0].id);
    }
  }, [cellLines, selectedCellLineId]);

  const handleAddFlask = async () => {
    if (!selectedCellLineId) {
      alert("Please select a cell line");
      return;
    }

    const initialCellCount = parseFormattedNumber(initialCellCountDisplay);
    
    if (initialCellCount <= 0) {
      alert("Cell count must be greater than 0");
      return;
    }

    if (volume <= 0) {
      alert("Volume must be greater than 0");
      return;
    }

    if (passageNumber < 0) {
      alert("Passage number cannot be negative");
      return;
    }

    try {
      setIsCreating(true);
      const initialDensity = initialCellCount / volume;
      const newFlask = await createFlask(
        incubatorId,
        selectedCellLineId,
        volume,
        passageNumber,
        initialDensity,
        initialCellCount
      );

      // Reset form
      setSelectedCellLineId(cellLines[0]?.id || "");
      setVolume(10);
      setPassageNumber(1);
      setInitialCellCountDisplay("2,000,000");
      setShowAddDialog(false);

      if (onFlaskAdded) {
        onFlaskAdded(newFlask);
      }
    } catch (error) {
      console.error("Failed to create flask:", error);
      alert("Failed to create flask");
    } finally {
      setIsCreating(false);
    }
  };

  const handleCellCountChange = (value: string) => {
    // Remove non-numeric characters except for the input
    const numericOnly = value.replace(/[^\d]/g, "");
    // Add commas back
    if (numericOnly) {
      setInitialCellCountDisplay(formatNumberWithCommas(parseInt(numericOnly, 10)));
    } else {
      setInitialCellCountDisplay("");
    }
  };

  const handleBatchPassage = async () => {
    if (selectedFlaskIds.size === 0) {
      alert("Please select at least one flask");
      return;
    }

    if (batchDilutionFactor <= 0) {
      alert("Dilution factor must be greater than 0");
      return;
    }

    if (batchVolume <= 0) {
      alert("Volume must be greater than 0");
      return;
    }

    try {
      setIsBatchProcessing(true);
      await batchPassageFlasks(
        Array.from(selectedFlaskIds),
        batchDilutionFactor,
        batchVolume
      );
      alert(`Successfully passaged ${selectedFlaskIds.size} flask(s)`);
      setShowBatchPassageDialog(false);
      clearFlaskSelection();
      if (onFlaskDeleted) onFlaskDeleted(); // Trigger parent refresh
    } catch (error) {
      console.error("Failed to batch passage flasks:", error);
      alert("Failed to batch passage flasks");
    } finally {
      setIsBatchProcessing(false);
    }
  };

  return (
    <>
      <div className="flex-1 overflow-hidden flex flex-col">
        {selectedFlaskIds.size > 0 && (
          <div className="bg-blue-50 border-b border-blue-200 px-4 py-3 flex items-center justify-between">
            <span className="text-sm font-medium text-blue-900">{selectedFlaskIds.size} flask(s) selected</span>
            <div className="flex gap-2">
              <button
                onClick={() => setShowBatchPassageDialog(true)}
                className="px-3 py-1 bg-green-600 text-white text-sm rounded hover:bg-green-700 transition-colors"
              >
                Batch Passage
              </button>
              <button
                onClick={() => clearFlaskSelection()}
                className="px-3 py-1 bg-gray-400 text-white text-sm rounded hover:bg-gray-500 transition-colors"
              >
                Clear
              </button>
            </div>
          </div>
        )}
        <div className="flask-grid">
          {flasks.map((flask) => {
            const cellLine = cellLines.find((cl) => cl.id === flask.cellLineId);
            if (!cellLine) {
              return null;
            }

            return (
              <FlaskItem
                key={flask.id}
                flask={flask}
                cellLine={cellLine}
                isSelected={selectedFlaskIds.has(flask.id)}
                onToggleSelect={() => toggleFlaskSelection(flask.id)}
              />
            );
          })}

          <button
            onClick={() => setShowAddDialog(true)}
            className="flex items-center justify-center aspect-square rounded-lg border-2 border-dashed border-gray-300 hover:border-blue-400 hover:bg-blue-50 cursor-pointer transition-colors"
            title="Add new flask"
          >
            <Plus size={32} className="text-gray-300" />
          </button>
        </div>
      </div>

      {showAddDialog && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-40">
          <div className="bg-white rounded-lg p-6 max-w-sm w-full mx-4">
            <h3 className="text-lg font-semibold mb-4">New Flask</h3>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-2">Cell Line</label>
                <select
                  value={selectedCellLineId}
                  onChange={(e) => setSelectedCellLineId(e.target.value)}
                  className="w-full px-3 py-2 border rounded"
                >
                  {cellLines.map((cl) => (
                    <option key={cl.id} value={cl.id}>
                      {cl.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">Passage Number</label>
                <input
                  type="number"
                  placeholder="1"
                  value={passageNumber}
                  onChange={(e) => setPassageNumber(parseInt(e.target.value))}
                  className="w-full px-3 py-2 border rounded"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">Volume (mL)</label>
                <input
                  type="number"
                  placeholder="10"
                  value={volume}
                  onChange={(e) => setVolume(parseFloat(e.target.value))}
                  className="w-full px-3 py-2 border rounded"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">Initial Cell Count</label>
                <input
                  type="text"
                  placeholder="2,000,000"
                  value={initialCellCountDisplay}
                  onChange={(e) => handleCellCountChange(e.target.value)}
                  className="w-full px-3 py-2 border rounded font-mono"
                />
                <p className="text-xs text-gray-500 mt-1">
                  Calculated Density: {volume > 0 ? formatNumberWithCommas(parseInt(initialCellCountDisplay.replace(/,/g, "") || "0", 10) / volume) : "0"} cells/mL
                </p>
              </div>

              <div className="flex gap-2 justify-end">
                <button
                  onClick={() => setShowAddDialog(false)}
                  className="px-4 py-2 text-gray-600 border rounded hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  onClick={handleAddFlask}
                  disabled={isCreating}
                  className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50"
                >
                  {isCreating ? "Creating..." : "Create"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showBatchPassageDialog && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-40">
          <div className="bg-white rounded-lg p-6 max-w-sm w-full mx-4">
            <h3 className="text-lg font-semibold mb-4">Batch Passage</h3>
            <p className="text-sm text-gray-600 mb-4">Passage {selectedFlaskIds.size} selected flask(s)</p>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">Dilution Factor</label>
                <input
                  type="number"
                  placeholder="e.g., 3 for 1:3"
                  value={batchDilutionFactor}
                  onChange={(e) => setBatchDilutionFactor(parseFloat(e.target.value))}
                  className="w-full px-3 py-2 border rounded"
                />
                <p className="text-xs text-gray-500 mt-1">
                  Each flask will be diluted 1:{batchDilutionFactor}
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">New Volume (mL)</label>
                <input
                  type="number"
                  value={batchVolume}
                  onChange={(e) => setBatchVolume(parseFloat(e.target.value))}
                  className="w-full px-3 py-2 border rounded"
                />
              </div>

              <div className="flex gap-2 justify-end">
                <button
                  onClick={() => setShowBatchPassageDialog(false)}
                  className="px-4 py-2 text-gray-600 border rounded hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  onClick={handleBatchPassage}
                  disabled={isBatchProcessing}
                  className="px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700 disabled:opacity-50"
                >
                  {isBatchProcessing ? "Processing..." : "Passage All"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
