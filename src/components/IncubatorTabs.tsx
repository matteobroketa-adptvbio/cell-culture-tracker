import { useState } from "react";
import { Incubator } from "../types";
import { useAppStore } from "../lib/store";
import { Plus } from "lucide-react";
import { createIncubator } from "../lib/api";

interface IncubatorTabsProps {
  incubators: Incubator[];
  onIncubatorAdded?: (incubator: Incubator) => void;
}

export default function IncubatorTabs({ incubators, onIncubatorAdded }: IncubatorTabsProps) {
  const selectedIncubatorId = useAppStore((s) => s.selectedIncubatorId);
  const setSelectedIncubator = useAppStore((s) => s.setSelectedIncubator);
  const [isCreating, setIsCreating] = useState(false);
  const [showDialog, setShowDialog] = useState(false);
  const [newName, setNewName] = useState("");
  const [newTemp, setNewTemp] = useState(37);

  const handleCreateIncubator = async () => {
    if (!newName.trim()) {
      alert("Please enter an incubator name");
      return;
    }
    if (!Number.isFinite(newTemp)) {
      alert("Please enter a valid temperature");
      return;
    }

    try {
      setIsCreating(true);
      const newIncubator = await createIncubator(newName, newTemp);
      setNewName("");
      setNewTemp(37);
      setShowDialog(false);
      
      if (onIncubatorAdded) {
        onIncubatorAdded(newIncubator);
      }
    } catch (error) {
      console.error("Failed to create incubator:", error);
      alert("Failed to create incubator");
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <>
      <div className="flex items-center gap-1 px-4 py-2 bg-white border-b overflow-x-auto">
        {incubators.map((incubator) => (
          <button
            key={incubator.id}
            onClick={() => setSelectedIncubator(incubator.id)}
            className={`px-4 py-2 rounded-t flex items-center gap-2 whitespace-nowrap border-b-2 transition-colors ${
              selectedIncubatorId === incubator.id
                ? "border-blue-500 bg-blue-50"
                : "border-transparent hover:bg-gray-50"
            }`}
          >
            <span>{incubator.name}</span>
            <span className="text-xs text-gray-500">({incubator.temperature}°C)</span>
          </button>
        ))}

        <button
          onClick={() => setShowDialog(true)}
          className="ml-auto p-2 hover:bg-gray-100 rounded transition-colors"
          title="Add new incubator"
        >
          <Plus size={18} />
        </button>
      </div>

      {showDialog && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-40">
          <div className="bg-white rounded-lg p-6 max-w-sm w-full mx-4">
            <h3 className="text-lg font-semibold mb-4">New Incubator</h3>
            
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">Incubator Name</label>
                <input
                  type="text"
                  placeholder="e.g., Main Incubator"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full px-3 py-2 border rounded"
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">Temperature (°C)</label>
                <input
                  type="number"
                  placeholder="37"
                  value={newTemp}
                  onChange={(e) => setNewTemp(parseFloat(e.target.value))}
                  className="w-full px-3 py-2 border rounded"
                />
              </div>

              <div className="flex gap-2 justify-end">
                <button
                  onClick={() => setShowDialog(false)}
                  className="px-4 py-2 text-gray-600 border rounded hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  onClick={handleCreateIncubator}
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
    </>
  );
}
