import { useCallback, useEffect, useMemo, useState } from "react";
import { Incubator, Flask, CellLine } from "./types";
import { exportToCSV, getCellLines, getFlasks, getIncubators } from "./lib/api";
import IncubatorTabs from "./components/IncubatorTabs";
import FlaskGrid from "./components/FlaskGrid";
import FlaskDetailsPanel from "./components/FlaskDetailsPanel";
import CellLineManager from "./components/CellLineManager";
import { useAppStore } from "./lib/store";
import { Moon, Search, Sun } from "lucide-react";
import "./App.css";

const OPEN_ADD_FLASK_EVENT = "open-add-flask-dialog";
const FOCUS_FLASK_SEARCH_EVENT = "focus-flask-search";

interface CommandAction {
  id: string;
  label: string;
  keywords: string[];
  run: () => void;
}

export default function App() {
  const [incubators, setIncubators] = useState<Incubator[]>([]);
  const [flasks, setFlasks] = useState<Flask[]>([]);
  const [cellLines, setCellLines] = useState<CellLine[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCellLineManager, setShowCellLineManager] = useState(false);
  const [cellLineManagerMode, setCellLineManagerMode] = useState<"add" | "manage">("manage");
  const [flaskRefreshKey, setFlaskRefreshKey] = useState(0);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [commandQuery, setCommandQuery] = useState("");
  const [activeCommandIndex, setActiveCommandIndex] = useState(0);
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    try {
      const stored = localStorage.getItem("themePreference");
      return stored === "dark" ? "dark" : "light";
    } catch {
      return "light";
    }
  });

  const selectedIncubatorId = useAppStore((s) => s.selectedIncubatorId);
  const selectedFlaskId = useAppStore((s) => s.selectedFlaskId);

  const selectedFlask = useMemo(
    () => flasks.find((f) => f.id === selectedFlaskId) || null,
    [flasks, selectedFlaskId],
  );

  const selectedIncubatorIndex = useMemo(
    () => incubators.findIndex((incubator) => incubator.id === selectedIncubatorId),
    [incubators, selectedIncubatorId],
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

  const reloadCellLinesAndCurrentFlasks = useCallback(async () => {
    try {
      const lines = await getCellLines();
      setCellLines(lines);
      await reloadFlasksForIncubator(useAppStore.getState().selectedIncubatorId);
    } catch (error) {
      console.error("Failed to refresh cell lines/flasks:", error);
    }
  }, [reloadFlasksForIncubator]);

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

  const handleCellLineManagerClose = useCallback(() => {
    setShowCellLineManager(false);
  }, []);

  const openCellLineManager = useCallback((mode: "add" | "manage") => {
    setCellLineManagerMode(mode);
    setShowCellLineManager(true);
  }, []);

  const openCommandPalette = useCallback(() => {
    setShowCommandPalette(true);
    setCommandQuery("");
    setActiveCommandIndex(0);
  }, []);

  const closeCommandPalette = useCallback(() => {
    setShowCommandPalette(false);
    setCommandQuery("");
    setActiveCommandIndex(0);
  }, []);

  const commandActions = useMemo<CommandAction[]>(() => {
    const actions: CommandAction[] = [
      {
        id: "new-flask",
        label: "New Flask",
        keywords: ["add", "create", "flask", "culture"],
        run: () => window.dispatchEvent(new Event(OPEN_ADD_FLASK_EVENT)),
      },
      {
        id: "find-flask",
        label: "Find Flask",
        keywords: ["search", "filter", "find"],
        run: () => window.dispatchEvent(new Event(FOCUS_FLASK_SEARCH_EVENT)),
      },
      {
        id: "toggle-theme",
        label: `Switch to ${theme === "light" ? "Dark" : "Light"} Mode`,
        keywords: ["theme", "dark", "light"],
        run: () => setTheme((prev) => (prev === "light" ? "dark" : "light")),
      },
      {
        id: "export",
        label: "Export CSV",
        keywords: ["export", "csv", "report"],
        run: () => {
          void handleExportCsv();
        },
      },
      {
        id: "manage-cell-lines",
        label: "Manage Cell Lines",
        keywords: ["cell", "line", "edit", "delete", "library"],
        run: () => openCellLineManager("manage"),
      },
      {
        id: "add-cell-line",
        label: "Add Cell Line",
        keywords: ["cell", "line", "create", "new"],
        run: () => openCellLineManager("add"),
      },
    ];

    if (selectedIncubatorIndex > 0) {
      actions.push({
        id: "previous-incubator",
        label: "Previous Incubator",
        keywords: ["previous", "incubator", "left"],
        run: () =>
          useAppStore.setState({
            selectedIncubatorId: incubators[selectedIncubatorIndex - 1].id,
            selectedFlaskId: null,
          }),
      });
    }

    if (selectedIncubatorIndex >= 0 && selectedIncubatorIndex < incubators.length - 1) {
      actions.push({
        id: "next-incubator",
        label: "Next Incubator",
        keywords: ["next", "incubator", "right"],
        run: () =>
          useAppStore.setState({
            selectedIncubatorId: incubators[selectedIncubatorIndex + 1].id,
            selectedFlaskId: null,
          }),
      });
    }

    return actions;
  }, [
    handleExportCsv,
    incubators,
    openCellLineManager,
    selectedIncubatorIndex,
    theme,
  ]);

  const filteredCommandActions = useMemo(() => {
    const query = commandQuery.trim().toLowerCase();
    if (!query) {
      return commandActions;
    }
    return commandActions.filter((action) => {
      const haystack = `${action.label} ${action.keywords.join(" ")}`.toLowerCase();
      return haystack.includes(query);
    });
  }, [commandActions, commandQuery]);

  useEffect(() => {
    if (activeCommandIndex >= filteredCommandActions.length) {
      setActiveCommandIndex(Math.max(0, filteredCommandActions.length - 1));
    }
  }, [activeCommandIndex, filteredCommandActions.length]);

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

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("themePreference", theme);
  }, [theme]);

  useEffect(() => {
    const handleGlobalKeydown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (showCommandPalette) {
          closeCommandPalette();
        } else {
          openCommandPalette();
        }
        return;
      }

      if (!showCommandPalette) {
        return;
      }

      if (event.key === "Escape") {
        event.preventDefault();
        closeCommandPalette();
        return;
      }

      if (event.key === "ArrowDown") {
        event.preventDefault();
        setActiveCommandIndex((prev) =>
          filteredCommandActions.length === 0
            ? 0
            : (prev + 1) % filteredCommandActions.length,
        );
        return;
      }

      if (event.key === "ArrowUp") {
        event.preventDefault();
        setActiveCommandIndex((prev) =>
          filteredCommandActions.length === 0
            ? 0
            : (prev - 1 + filteredCommandActions.length) % filteredCommandActions.length,
        );
        return;
      }

      if (event.key === "Enter") {
        event.preventDefault();
        const action = filteredCommandActions[activeCommandIndex];
        if (action) {
          action.run();
          closeCommandPalette();
        }
      }
    };

    window.addEventListener("keydown", handleGlobalKeydown);
    return () => window.removeEventListener("keydown", handleGlobalKeydown);
  }, [
    activeCommandIndex,
    closeCommandPalette,
    filteredCommandActions,
    openCommandPalette,
    showCommandPalette,
  ]);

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
            onClick={openCommandPalette}
            className="text-sm text-gray-700 hover:text-gray-900 font-medium flex items-center gap-1"
            title="Command Palette (Ctrl/Cmd+K)"
          >
            <Search size={16} />
            Command
          </button>
          <button
            onClick={() => setTheme((prev) => (prev === "light" ? "dark" : "light"))}
            className="text-sm text-gray-700 hover:text-gray-900 font-medium flex items-center gap-1"
            title="Toggle dark mode"
          >
            {theme === "light" ? <Moon size={16} /> : <Sun size={16} />}
            {theme === "light" ? "Dark" : "Light"}
          </button>
          <button
            onClick={handleExportCsv}
            className="text-sm text-gray-700 hover:text-gray-900 font-medium"
          >
            Export CSV
          </button>
          <button
            onClick={() => openCellLineManager("manage")}
            className="text-sm text-blue-600 hover:text-blue-700 font-medium"
          >
            Manage Cell Lines
          </button>
          <button
            onClick={() => openCellLineManager("add")}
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
              refreshKey={flaskRefreshKey}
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
              setFlaskRefreshKey((prev) => prev + 1);
            }}
            onFlaskDeleted={() => {
              reloadFlasksForIncubator(selectedIncubatorId);
              setFlaskRefreshKey((prev) => prev + 1);
            }}
          />
        )}
      </div>

      {showCellLineManager && (
        <CellLineManager
          initialMode={cellLineManagerMode}
          onClose={handleCellLineManagerClose}
          onCellLinesChanged={reloadCellLinesAndCurrentFlasks}
        />
      )}

      {showCommandPalette && (
        <div className="fixed inset-0 z-50 bg-black bg-opacity-40 flex items-start justify-center pt-20 px-4">
          <div className="w-full max-w-2xl bg-white border rounded-lg shadow-2xl overflow-hidden">
            <div className="px-4 py-3 border-b">
              <input
                autoFocus
                type="text"
                value={commandQuery}
                onChange={(event) => {
                  setCommandQuery(event.target.value);
                  setActiveCommandIndex(0);
                }}
                placeholder="Type a command..."
                className="w-full px-3 py-2 border rounded"
              />
            </div>
            <div className="max-h-80 overflow-y-auto">
              {filteredCommandActions.length === 0 ? (
                <div className="px-4 py-3 text-sm text-gray-500">No matching commands</div>
              ) : (
                filteredCommandActions.map((action, index) => (
                  <button
                    key={action.id}
                    onClick={() => {
                      action.run();
                      closeCommandPalette();
                    }}
                    className={`w-full px-4 py-3 text-left text-sm border-b last:border-b-0 ${
                      index === activeCommandIndex ? "bg-blue-50" : "hover:bg-gray-50"
                    }`}
                  >
                    {action.label}
                  </button>
                ))
              )}
            </div>
            <div className="px-4 py-2 text-xs text-gray-500 border-t bg-gray-50">
              Enter to run • Esc to close • Arrow keys to navigate
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
