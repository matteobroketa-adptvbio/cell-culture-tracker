import { useEffect, useState } from "react";
import { Incubator } from "../types";
import { useAppStore } from "../lib/store";
import { Plus, Trash2 } from "lucide-react";
import { createIncubator, deleteIncubator } from "../lib/api";

interface IncubatorTabsProps {
  incubators: Incubator[];
  onIncubatorAdded?: (incubator: Incubator) => void;
  onIncubatorDeleted?: (deletedId: string) => void | Promise<void>;
}

const OPEN_ADD_INCUBATOR_EVENT = "open-add-incubator-dialog";

export default function IncubatorTabs({
  incubators,
  onIncubatorAdded,
  onIncubatorDeleted,
}: IncubatorTabsProps) {
  const selectedIncubatorId = useAppStore((s) => s.selectedIncubatorId);
  const setSelectedIncubator = useAppStore((s) => s.setSelectedIncubator);
  const [isCreating, setIsCreating] = useState(false);
  const [deletingIncubatorId, setDeletingIncubatorId] = useState<string | null>(null);
  const [showDialog, setShowDialog] = useState(false);
  const [newName, setNewName] = useState("");
  const [newTemp, setNewTemp] = useState(37);

  useEffect(() => {
    const openDialog = () => setShowDialog(true);
    window.addEventListener(OPEN_ADD_INCUBATOR_EVENT, openDialog as EventListener);
    return () => window.removeEventListener(OPEN_ADD_INCUBATOR_EVENT, openDialog as EventListener);
  }, []);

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

  const handleDeleteSelectedIncubator = async () => {
    const selected =
      incubators.find((incubator) => incubator.id === selectedIncubatorId) || incubators[0];
    if (!selected) {
      return;
    }

    const confirmed = window.confirm(
      `Delete incubator "${selected.name}"?\n\nThis will also delete all flasks and plates inside it.`,
    );
    if (!confirmed) {
      return;
    }

    try {
      setDeletingIncubatorId(selected.id);
      await deleteIncubator(selected.id);
      if (onIncubatorDeleted) {
        await onIncubatorDeleted(selected.id);
      } else {
        const fallback = incubators.find((incubator) => incubator.id !== selected.id);
        setSelectedIncubator(fallback?.id || null);
      }
    } catch (error) {
      console.error("Failed to delete incubator:", error);
      alert("Failed to delete incubator");
    } finally {
      setDeletingIncubatorId(null);
    }
  };

  return (
    <>
      <div className="flex items-center gap-2 px-4 py-2 bg-white border-b">
        <div className="flex-1 overflow-x-auto">
          <div className="flex items-center gap-1 min-w-max">
            {incubators.length === 0 && (
              <div className="text-sm text-gray-500 px-2 py-1">No incubators yet</div>
            )}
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
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={() => setShowDialog(true)}
            className="p-2 hover:bg-gray-100 rounded transition-colors"
            title="Add new incubator"
          >
            <Plus size={18} />
          </button>
          <button
            onClick={() => void handleDeleteSelectedIncubator()}
            disabled={incubators.length === 0 || deletingIncubatorId !== null}
            className="px-2 py-1.5 hover:bg-red-50 text-red-600 rounded transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1 text-sm border border-red-200"
            title="Delete selected incubator"
          >
            <Trash2 size={16} />
            <span>Delete</span>
          </button>
        </div>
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
