import { useEffect, useState } from "react";
import { Incubator, Flask, CellLine } from "./types";
import { getIncubators, getFlasks, getCellLines } from "./lib/api";
import IncubatorTabs from "./components/IncubatorTabs";
import FlaskGrid from "./components/FlaskGrid";
import FlaskDetailsPanel from "./components/FlaskDetailsPanel";
import CellLineManager from "./components/CellLineManager";
import { useAppStore } from "./lib/store";
import "./App.css";

export default function App() {
  const [incubators, setIncubators] = useState<Incubator[]>([]);
  const [flasks, setFlasks] = useState<Flask[]>([]);
  const [cellLines, setCellLines] = useState<CellLine[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCellLineManager, setShowCellLineManager] = useState(false);

  const selectedIncubatorId = useAppStore((s) => s.selectedIncubatorId);
  const selectedFlaskId = useAppStore((s) => s.selectedFlaskId);

  // Load initial data
  useEffect(() => {
    async function loadData() {
      try {
        const [incs, lines] = await Promise.all([
          getIncubators(),
          getCellLines(),
        ]);
        setIncubators(incs);
        setCellLines(lines);

        // Select first incubator by default
        if (incs.length > 0) {
          const flasksData = await getFlasks(incs[0].id);
          setFlasks(flasksData);
          useAppStore.setState({ selectedIncubatorId: incs[0].id });
        }
      } catch (error) {
        console.error("Failed to load data:", error);
      } finally {
        setLoading(false);
      }
    }

    loadData();
  }, []);

  // Load flasks when incubator changes
  useEffect(() => {
    if (selectedIncubatorId) {
      getFlasks(selectedIncubatorId).then(setFlasks);
    }
  }, [selectedIncubatorId]);

  if (loading) {
    return (
      <div className="flex items-center justify-center w-full h-full">
        <div className="text-gray-500">Loading...</div>
      </div>
    );
  }

  if (cellLines.length === 0) {
    return <CellLineManager isSetup onComplete={() => setShowCellLineManager(false)} />;
  }

  return (
    <div className="flex flex-col w-full h-full">
      <div className="flex items-center justify-between px-4 py-3 bg-white border-b">
        <h1 className="text-lg font-semibold">Cell Culture Tracker</h1>
        <div className="flex items-center gap-4">
          <button
            onClick={() => setShowCellLineManager(true)}
            className="text-sm text-blue-600 hover:text-blue-700 font-medium"
          >
            Manage Cell Lines
          </button>
          <button
            onClick={() => setShowCellLineManager(true)}
            className="w-8 h-8 flex items-center justify-center text-2xl font-bold text-blue-600 hover:bg-blue-50 rounded-full transition"
            title="Add new cell line"
          >
            +
          </button>
        </div>
      </div>

      <div className="flex flex-1 overflow-hidden">
        <div className="flex flex-col flex-1">
          <IncubatorTabs 
            incubators={incubators}
            onIncubatorAdded={(newIncubator) => {
              setIncubators([...incubators, newIncubator]);
              useAppStore.setState({ selectedIncubatorId: newIncubator.id });
            }}
          />
          {selectedIncubatorId && (
            <FlaskGrid 
              flasks={flasks} 
              cellLines={cellLines}
              incubatorId={selectedIncubatorId}
              onFlaskAdded={(newFlask) => {
                setFlasks([...flasks, newFlask]);
              }}
              onFlaskDeleted={() => {
                // Reload flasks after deletion
                getFlasks(selectedIncubatorId).then(setFlasks);
              }}
            />
          )}
        </div>

        {selectedFlaskId && (
          <FlaskDetailsPanel 
            flask={flasks.find((f) => f.id === selectedFlaskId)!}
            onFlaskUpdated={() => {
              // Reload flasks after passage or measurement
              getFlasks(selectedIncubatorId).then(setFlasks);
            }}
            onFlaskDeleted={() => {
              // Reload flasks after deletion
              getFlasks(selectedIncubatorId).then(setFlasks);
            }}
          />
        )}
      </div>

      {showCellLineManager && (
        <CellLineManager
          onComplete={() => setShowCellLineManager(false)}
        />
      )}
    </div>
  );
}
