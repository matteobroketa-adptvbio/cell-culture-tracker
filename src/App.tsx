import { useCallback, useEffect, useMemo, useState } from "react";
import { Incubator, Flask, CellLine } from "./types";
import { exportToCSV, getCellLines, getFlasks, getIncubators } from "./lib/api";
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

  const selectedFlask = useMemo(
    () => flasks.find((f) => f.id === selectedFlaskId) || null,
    [flasks, selectedFlaskId],
  );

  const reloadAllData = useCallback(async (preferredIncubatorId?: string | null) => {
    try {
      const [incs, lines] = await Promise.all([getIncubators(), getCellLines()]);
      setIncubators(incs);
      setCellLines(lines);

      const currentSelection = useAppStore.getState().selectedIncubatorId;
      const requestedIncubatorId = preferredIncubatorId ?? currentSelection;
      const activeIncubatorId =
        requestedIncubatorId && incs.some((inc) => inc.id === requestedIncubatorId)
          ? requestedIncubatorId
          : incs[0]?.id || null;

      useAppStore.setState({
        selectedIncubatorId: activeIncubatorId,
        selectedFlaskId: null,
      });

      if (activeIncubatorId) {
        const flaskData = await getFlasks(activeIncubatorId);
        setFlasks(flaskData);
      } else {
        setFlasks([]);
      }
    } catch (error) {
      console.error("Failed to load data:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  const reloadFlasksForIncubator = useCallback(async (incubatorId: string | null) => {
    if (!incubatorId) {
      setFlasks([]);
      return;
    }
    try {
      const flaskData = await getFlasks(incubatorId);
      setFlasks(flaskData);
    } catch (error) {
      console.error("Failed to load flasks:", error);
    }
  }, []);

  const handleExportCsv = useCallback(async () => {
    try {
      const csvContent = await exportToCSV();
      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `cell-culture-export-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error("Failed to export CSV:", error);
      alert("Failed to export CSV");
    }
  }, []);

  const handleCellLineManagerComplete = useCallback(async () => {
    setShowCellLineManager(false);
    await reloadAllData(useAppStore.getState().selectedIncubatorId);
  }, [reloadAllData]);

  // Load initial data
  useEffect(() => {
    reloadAllData();
  }, [reloadAllData]);

  // Load flasks when incubator changes
  useEffect(() => {
    if (selectedIncubatorId) {
      reloadFlasksForIncubator(selectedIncubatorId);
    }
  }, [reloadFlasksForIncubator, selectedIncubatorId]);

  if (loading) {
    return (
      <div className="flex items-center justify-center w-full h-full">
        <div className="text-gray-500">Loading...</div>
      </div>
    );
  }

  if (cellLines.length === 0) {
    return <CellLineManager isSetup onComplete={handleCellLineManagerComplete} />;
  }

  return (
    <div className="flex flex-col w-full h-full">
      <div className="flex items-center justify-between px-4 py-3 bg-white border-b">
        <h1 className="text-lg font-semibold">Cell Culture Tracker</h1>
        <div className="flex items-center gap-4">
          <button
            onClick={handleExportCsv}
            className="text-sm text-gray-700 hover:text-gray-900 font-medium"
          >
            Export CSV
          </button>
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
              setIncubators((prev) => [...prev, newIncubator]);
              useAppStore.setState({ selectedIncubatorId: newIncubator.id });
            }}
          />
          {selectedIncubatorId && (
            <FlaskGrid 
              flasks={flasks} 
              cellLines={cellLines}
              incubatorId={selectedIncubatorId}
              onFlaskAdded={(newFlask) => {
                setFlasks((prev) => [...prev, newFlask]);
              }}
              onFlaskDeleted={() => {
                reloadFlasksForIncubator(selectedIncubatorId);
              }}
            />
          )}
        </div>

        {selectedFlask && (
          <FlaskDetailsPanel 
            flask={selectedFlask}
            cellLine={cellLines.find((line) => line.id === selectedFlask.cellLineId) || null}
            onFlaskUpdated={() => {
              reloadFlasksForIncubator(selectedIncubatorId);
            }}
            onFlaskDeleted={() => {
              reloadFlasksForIncubator(selectedIncubatorId);
            }}
          />
        )}
      </div>

      {showCellLineManager && (
        <CellLineManager
          onComplete={handleCellLineManagerComplete}
        />
      )}
    </div>
  );
}
