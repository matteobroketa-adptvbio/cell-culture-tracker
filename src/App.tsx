import { ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Incubator, Flask, CellLine, InterventionReminder, Plate } from "./types";
import {
  exportBackup,
  exportToCSV,
  getAuditEvents,
  getCellLines,
  getFlasks,
  getIncubators,
  getPlates,
  getMeasurements,
  getPassageHistory,
  importBackup,
} from "./lib/api";
import IncubatorTabs from "./components/IncubatorTabs";
import FlaskGrid from "./components/FlaskGrid";
import FlaskDetailsPanel from "./components/FlaskDetailsPanel";
import CellLineManager from "./components/CellLineManager";
import { useAppStore } from "./lib/store";
import { Moon, Search, Sun } from "lucide-react";
import "./App.css";

const OPEN_ADD_FLASK_EVENT = "open-add-flask-dialog";
const OPEN_ADD_INCUBATOR_EVENT = "open-add-incubator-dialog";
const FOCUS_FLASK_SEARCH_EVENT = "focus-flask-search";
const REMINDERS_STORAGE_KEY = "interventionRemindersV1";
const NOTIFICATIONS_STORAGE_KEY = "scheduledNotificationsEnabled";
const PROJECT_GITHUB_URL = "https://github.com/matteobroketa/cell-culture-tracker";

function createId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function loadReminders(): InterventionReminder[] {
  try {
    const raw = localStorage.getItem(REMINDERS_STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw) as InterventionReminder[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

interface CommandAction {
  id: string;
  label: string;
  keywords: string[];
  run: () => void;
}

export default function App() {
  const [incubators, setIncubators] = useState<Incubator[]>([]);
  const [flasks, setFlasks] = useState<Flask[]>([]);
  const [plates, setPlates] = useState<Plate[]>([]);
  const [cellLines, setCellLines] = useState<CellLine[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCellLineManager, setShowCellLineManager] = useState(false);
  const [cellLineManagerMode, setCellLineManagerMode] = useState<"add" | "manage">("manage");
  const [flaskRefreshKey, setFlaskRefreshKey] = useState(0);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [commandQuery, setCommandQuery] = useState("");
  const [activeCommandIndex, setActiveCommandIndex] = useState(0);
  const [operatorInitials, setOperatorInitials] = useState(() => {
    try {
      return localStorage.getItem("operatorInitials") || "";
    } catch {
      return "";
    }
  });
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    try {
      const stored = localStorage.getItem("themePreference");
      return stored === "dark" ? "dark" : "light";
    } catch {
      return "light";
    }
  });
  const [reminders, setReminders] = useState<InterventionReminder[]>(() => loadReminders());
  const [showReminderModal, setShowReminderModal] = useState(false);
  const [newReminderTitle, setNewReminderTitle] = useState("");
  const [newReminderDueAt, setNewReminderDueAt] = useState("");
  const [newReminderFlaskId, setNewReminderFlaskId] = useState("");
  const [newReminderNotes, setNewReminderNotes] = useState("");
  const [notificationsEnabled, setNotificationsEnabled] = useState(() => {
    try {
      return localStorage.getItem(NOTIFICATIONS_STORAGE_KEY) === "true";
    } catch {
      return false;
    }
  });

  const selectedIncubatorId = useAppStore((s) => s.selectedIncubatorId);
  const selectedFlaskId = useAppStore((s) => s.selectedFlaskId);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  const selectedFlask = useMemo(
    () => flasks.find((f) => f.id === selectedFlaskId) || null,
    [flasks, selectedFlaskId],
  );

  const selectedIncubatorIndex = useMemo(
    () => incubators.findIndex((incubator) => incubator.id === selectedIncubatorId),
    [incubators, selectedIncubatorId],
  );

  const activeReminders = useMemo(
    () =>
      reminders.filter((reminder) =>
        selectedIncubatorId ? reminder.incubatorId === selectedIncubatorId : true,
      ),
    [reminders, selectedIncubatorId],
  );

  const dueReminderCount = useMemo(() => {
    const now = Date.now();
    return activeReminders.filter(
      (reminder) => !reminder.isDone && new Date(reminder.dueAt).getTime() <= now,
    ).length;
  }, [activeReminders]);

  const sortedActiveReminders = useMemo(
    () =>
      [...activeReminders].sort(
        (a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime(),
      ),
    [activeReminders],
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
        const [flaskData, plateData] = await Promise.all([
          getFlasks(activeIncubatorId),
          getPlates(activeIncubatorId),
        ]);
        setFlasks(flaskData);
        setPlates(plateData);
      } else {
        setFlasks([]);
        setPlates([]);
      }
    } catch (error) {
      console.error("Failed to load data:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  const reloadVesselsForIncubator = useCallback(async (incubatorId: string | null) => {
    if (!incubatorId) {
      setFlasks([]);
      setPlates([]);
      return;
    }
    try {
      const [flaskData, plateData] = await Promise.all([
        getFlasks(incubatorId),
        getPlates(incubatorId),
      ]);
      setFlasks(flaskData);
      setPlates(plateData);
    } catch (error) {
      console.error("Failed to load vessels:", error);
    }
  }, []);

  const reloadCellLinesAndCurrentFlasks = useCallback(async () => {
    try {
      const lines = await getCellLines();
      setCellLines(lines);
      await reloadVesselsForIncubator(useAppStore.getState().selectedIncubatorId);
    } catch (error) {
      console.error("Failed to refresh cell lines/flasks:", error);
    }
  }, [reloadVesselsForIncubator]);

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

  const normalizeOperatorInitials = useCallback((value: string) => {
    const normalized = value.toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 12);
    setOperatorInitials(normalized);
  }, []);

  const handleExportBackup = useCallback(async () => {
    try {
      const payload = await exportBackup();
      const backupJson = JSON.stringify(payload, null, 2);
      const blob = new Blob([backupJson], { type: "application/json;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `cell-culture-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error("Failed to export backup:", error);
      alert("Failed to export backup");
    }
  }, []);

  const handleRestoreBackupFile = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      if (!file) {
        return;
      }

      try {
        const text = await file.text();
        const payload = JSON.parse(text);
        const confirmed = window.confirm(
          "Restore this backup and replace all current data? This cannot be undone.",
        );
        if (!confirmed) {
          return;
        }
        await importBackup(payload, true);
        await reloadAllData();
        setFlaskRefreshKey((prev) => prev + 1);
        alert("Backup restored successfully");
      } catch (error) {
        console.error("Failed to restore backup:", error);
        alert("Failed to restore backup file");
      } finally {
        event.target.value = "";
      }
    },
    [reloadAllData],
  );

  const handleExportAuditPdf = useCallback(async () => {
    try {
      const [incs, lines] = await Promise.all([getIncubators(), getCellLines()]);
      const flasksByIncubator = await Promise.all(incs.map((inc) => getFlasks(inc.id)));
      const allFlasks = flasksByIncubator.flat();
      const historyByFlask = await Promise.all(
        allFlasks.map(async (flask) => {
          const [measurements, passages] = await Promise.all([
            getMeasurements(flask.id),
            getPassageHistory(flask.id),
          ]);
          return { measurements, passages };
        }),
      );
      const allMeasurements = historyByFlask.flatMap((entry) => entry.measurements);
      const allPassages = historyByFlask.flatMap((entry) => entry.passages);
      const auditEvents = await getAuditEvents();
      const { generateAuditPdfReport } = await import("./lib/reporting");

      generateAuditPdfReport({
        incubators: incs,
        cellLines: lines,
        flasks: allFlasks,
        measurements: allMeasurements,
        passages: allPassages,
        auditEvents,
        generatedBy: operatorInitials || undefined,
      });
    } catch (error) {
      console.error("Failed to export audit PDF:", error);
      alert("Failed to export audit PDF");
    }
  }, [operatorInitials]);

  const handleToggleNotifications = useCallback(async () => {
    const next = !notificationsEnabled;
    if (next && "Notification" in window && Notification.permission === "default") {
      await Notification.requestPermission();
    }
    setNotificationsEnabled(next);
  }, [notificationsEnabled]);

  const handleCreateReminder = useCallback(() => {
    if (!selectedIncubatorId) {
      alert("Select an incubator first");
      return;
    }
    if (!newReminderTitle.trim()) {
      alert("Reminder title is required");
      return;
    }
    if (!newReminderDueAt) {
      alert("Choose a due time");
      return;
    }

    const nowIso = new Date().toISOString();
    const reminder: InterventionReminder = {
      id: createId(),
      incubatorId: selectedIncubatorId,
      flaskId: newReminderFlaskId || undefined,
      title: newReminderTitle.trim(),
      dueAt: new Date(newReminderDueAt).toISOString(),
      notes: newReminderNotes.trim() || undefined,
      isDone: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    setReminders((prev) => [...prev, reminder]);
    setNewReminderTitle("");
    setNewReminderDueAt("");
    setNewReminderFlaskId("");
    setNewReminderNotes("");
  }, [newReminderDueAt, newReminderFlaskId, newReminderNotes, newReminderTitle, selectedIncubatorId]);

  const toggleReminderDone = useCallback((id: string) => {
    setReminders((prev) =>
      prev.map((reminder) =>
        reminder.id === id
          ? (() => {
              const nextDone = !reminder.isDone;
              return {
                ...reminder,
                isDone: nextDone,
                notifiedAt: nextDone ? reminder.notifiedAt : undefined,
                updatedAt: new Date().toISOString(),
              };
            })()
          : reminder,
      ),
    );
  }, []);

  const deleteReminder = useCallback((id: string) => {
    setReminders((prev) => prev.filter((reminder) => reminder.id !== id));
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
        id: "new-incubator",
        label: "New Incubator",
        keywords: ["add", "create", "incubator", "temperature", "location"],
        run: () => window.dispatchEvent(new Event(OPEN_ADD_INCUBATOR_EVENT)),
      },
      {
        id: "new-flask",
        label: "New Vessel",
        keywords: ["add", "create", "flask", "plate", "culture", "vessel"],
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
        id: "audit-pdf",
        label: "Export Audit PDF",
        keywords: ["audit", "pdf", "report", "compliance"],
        run: () => {
          void handleExportAuditPdf();
        },
      },
      {
        id: "backup",
        label: "Backup JSON",
        keywords: ["backup", "json", "restore"],
        run: () => {
          void handleExportBackup();
        },
      },
      {
        id: "restore",
        label: "Restore Backup",
        keywords: ["restore", "backup", "import"],
        run: () => restoreInputRef.current?.click(),
      },
      {
        id: "reminders",
        label: "Scheduled Reminders",
        keywords: ["reminder", "notification", "schedule", "due"],
        run: () => setShowReminderModal(true),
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
    handleExportBackup,
    handleExportAuditPdf,
    handleExportCsv,
    incubators,
    openCellLineManager,
    restoreInputRef,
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
      reloadVesselsForIncubator(selectedIncubatorId);
    }
  }, [reloadVesselsForIncubator, selectedIncubatorId]);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("themePreference", theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem("operatorInitials", operatorInitials);
  }, [operatorInitials]);

  useEffect(() => {
    localStorage.setItem(REMINDERS_STORAGE_KEY, JSON.stringify(reminders));
  }, [reminders]);

  useEffect(() => {
    localStorage.setItem(NOTIFICATIONS_STORAGE_KEY, String(notificationsEnabled));
  }, [notificationsEnabled]);

  useEffect(() => {
    if (!notificationsEnabled || !("Notification" in window)) {
      return;
    }

    const tick = () => {
      if (Notification.permission !== "granted") {
        return;
      }
      const now = Date.now();
      let changed = false;
      setReminders((prev) =>
        prev.map((reminder) => {
          const isDue = !reminder.isDone && new Date(reminder.dueAt).getTime() <= now;
          if (!isDue || reminder.notifiedAt) {
            return reminder;
          }
          changed = true;
          const title = `Intervention due: ${reminder.title}`;
          const bodyParts = [];
          if (reminder.flaskId) {
            bodyParts.push(`Flask ${reminder.flaskId}`);
          }
          if (reminder.notes) {
            bodyParts.push(reminder.notes);
          }
          new Notification(title, { body: bodyParts.join(" | ") || "Check scheduled intervention." });
          return {
            ...reminder,
            notifiedAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          };
        }),
      );
      if (!changed) {
        return;
      }
    };

    tick();
    const intervalId = window.setInterval(tick, 30_000);
    return () => window.clearInterval(intervalId);
  }, [notificationsEnabled]);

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
        <a
          href={PROJECT_GITHUB_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="text-lg font-semibold text-gray-900 hover:text-blue-700 transition-colors"
          title="Open project GitHub repository"
        >
          Cell Culture Tracker
        </a>
        <div className="flex items-center gap-3 flex-wrap justify-end">
          <label className="text-xs text-gray-600 flex items-center gap-2">
            Operator
            <input
              type="text"
              value={operatorInitials}
              onChange={(event) => normalizeOperatorInitials(event.target.value)}
              className="w-20 px-2 py-1 border rounded text-sm font-semibold tracking-wide"
              placeholder="AB"
              maxLength={12}
              title="Initials recorded on measurements and passages"
            />
          </label>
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
            onClick={handleExportAuditPdf}
            className="text-sm text-gray-700 hover:text-gray-900 font-medium"
          >
            Audit PDF
          </button>
          <button
            onClick={handleExportBackup}
            className="text-sm text-gray-700 hover:text-gray-900 font-medium"
          >
            Backup JSON
          </button>
          <button
            onClick={() => restoreInputRef.current?.click()}
            className="text-sm text-gray-700 hover:text-gray-900 font-medium"
          >
            Restore
          </button>
          <button
            onClick={() => setShowReminderModal(true)}
            className="text-sm text-gray-700 hover:text-gray-900 font-medium"
          >
            Reminders{dueReminderCount > 0 ? ` (${dueReminderCount})` : ""}
          </button>
          <button
            onClick={() => void handleToggleNotifications()}
            className={`text-xs px-2 py-1 border rounded ${
              notificationsEnabled
                ? "bg-green-50 border-green-300 text-green-700"
                : "bg-gray-50 border-gray-300 text-gray-600"
            }`}
            title="Enable desktop notifications for due reminders"
          >
            {notificationsEnabled ? "Notifications On" : "Notifications Off"}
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
      <input
        ref={restoreInputRef}
        type="file"
        accept=".json,application/json"
        onChange={handleRestoreBackupFile}
        className="hidden"
      />

      <div className="flex flex-1 overflow-hidden">
        <div className="flex flex-col flex-1">
          <IncubatorTabs 
            incubators={incubators}
            onIncubatorAdded={(newIncubator) => {
              setIncubators((prev) => [...prev, newIncubator]);
              useAppStore.setState({ selectedIncubatorId: newIncubator.id });
            }}
            onIncubatorDeleted={() => {
              void reloadAllData();
              setFlaskRefreshKey((prev) => prev + 1);
            }}
          />
          {incubators.length === 0 && (
            <div className="flex-1 flex items-center justify-center bg-gray-50 border-t">
              <div className="max-w-md mx-6 bg-white border rounded-lg p-6 text-center">
                <h3 className="text-lg font-semibold text-gray-900 mb-2">Set Up Your First Incubator</h3>
                <p className="text-sm text-gray-600 mb-4">
                  Begin by creating an incubator location so flasks and plates can be tracked.
                </p>
                <button
                  onClick={() => window.dispatchEvent(new Event(OPEN_ADD_INCUBATOR_EVENT))}
                  className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700"
                >
                  Create First Incubator
                </button>
              </div>
            </div>
          )}
          {incubators.length > 0 && selectedIncubatorId && (
            <FlaskGrid 
              flasks={flasks} 
              plates={plates}
              cellLines={cellLines}
              incubatorId={selectedIncubatorId}
              incubatorName={
                incubators.find((incubator) => incubator.id === selectedIncubatorId)?.name ||
                undefined
              }
              operatorInitials={operatorInitials || undefined}
              refreshKey={flaskRefreshKey}
              onFlaskAdded={(newFlask) => {
                setFlasks((prev) => [...prev, newFlask]);
              }}
              onPlateAdded={(newPlate) => {
                setPlates((prev) => [...prev, newPlate]);
              }}
              onPlateDeleted={() => {
                reloadVesselsForIncubator(selectedIncubatorId);
              }}
              onFlaskDeleted={() => {
                reloadVesselsForIncubator(selectedIncubatorId);
              }}
            />
          )}
          {incubators.length > 0 && !selectedIncubatorId && (
            <div className="flex-1 flex items-center justify-center bg-gray-50 border-t">
              <p className="text-sm text-gray-600">Select an incubator to continue.</p>
            </div>
          )}
        </div>

        {selectedFlask && (
          <FlaskDetailsPanel 
            flask={selectedFlask}
            cellLine={cellLines.find((line) => line.id === selectedFlask.cellLineId) || null}
            operatorInitials={operatorInitials || undefined}
            onFlaskUpdated={() => {
              reloadVesselsForIncubator(selectedIncubatorId);
              setFlaskRefreshKey((prev) => prev + 1);
            }}
            onFlaskDeleted={() => {
              reloadVesselsForIncubator(selectedIncubatorId);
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

      {showReminderModal && (
        <div className="fixed inset-0 z-50 bg-black bg-opacity-40 flex items-start justify-center pt-16 px-4">
          <div className="w-full max-w-2xl bg-white border rounded-lg shadow-2xl overflow-hidden">
            <div className="px-4 py-3 border-b flex items-center justify-between">
              <h3 className="text-base font-semibold">Scheduled Interventions</h3>
              <button
                onClick={() => setShowReminderModal(false)}
                className="text-sm text-gray-500 hover:text-gray-700"
              >
                Close
              </button>
            </div>
            <div className="p-4 border-b space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  value={newReminderTitle}
                  onChange={(event) => setNewReminderTitle(event.target.value)}
                  className="px-3 py-2 border rounded text-sm"
                  placeholder="Reminder title"
                />
                <input
                  type="datetime-local"
                  value={newReminderDueAt}
                  onChange={(event) => setNewReminderDueAt(event.target.value)}
                  className="px-3 py-2 border rounded text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={newReminderFlaskId}
                  onChange={(event) => setNewReminderFlaskId(event.target.value)}
                  className="px-3 py-2 border rounded text-sm"
                >
                  <option value="">Any flask (incubator-wide)</option>
                  {flasks.map((flask) => (
                    <option key={flask.id} value={flask.id}>
                      {(flask.flaskName || flask.id).slice(0, 36)}
                    </option>
                  ))}
                </select>
                <button
                  onClick={handleCreateReminder}
                  className="px-4 py-2 bg-blue-600 text-white rounded text-sm hover:bg-blue-700"
                >
                  Add Reminder
                </button>
              </div>
              <textarea
                value={newReminderNotes}
                onChange={(event) => setNewReminderNotes(event.target.value)}
                className="w-full px-3 py-2 border rounded text-sm"
                rows={2}
                placeholder="Optional notes for this intervention"
              />
            </div>
            <div className="max-h-80 overflow-y-auto">
              {sortedActiveReminders.length === 0 ? (
                <div className="px-4 py-3 text-sm text-gray-500">No reminders for this incubator.</div>
              ) : (
                sortedActiveReminders.map((reminder) => {
                  const isDue = !reminder.isDone && new Date(reminder.dueAt).getTime() <= Date.now();
                  return (
                    <div key={reminder.id} className="px-4 py-3 border-b last:border-b-0">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-sm font-medium">{reminder.title}</div>
                          <div className="text-xs text-gray-500">
                            Due {new Date(reminder.dueAt).toLocaleString()}
                            {reminder.flaskId ? ` • Flask ${reminder.flaskId}` : ""}
                          </div>
                          {reminder.notes && (
                            <div className="text-xs text-gray-600 mt-1">{reminder.notes}</div>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {isDue && !reminder.isDone && (
                            <span className="text-[11px] px-2 py-1 rounded bg-red-100 text-red-700 border border-red-200">
                              Due
                            </span>
                          )}
                          <button
                            onClick={() => toggleReminderDone(reminder.id)}
                            className="px-2 py-1 text-xs border rounded hover:bg-gray-50"
                          >
                            {reminder.isDone ? "Reopen" : "Done"}
                          </button>
                          <button
                            onClick={() => deleteReminder(reminder.id)}
                            className="px-2 py-1 text-xs border border-red-300 text-red-700 rounded hover:bg-red-50"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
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
