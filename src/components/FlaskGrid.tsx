import { useEffect, useMemo, useRef, useState } from "react";
import { CellLine, Flask, Plate, PlateWell } from "../types";
import { useAppStore } from "../lib/store";
import { ChevronDown, ChevronRight, Plus } from "lucide-react";
import FlaskItem from "./FlaskItem";
import PlateItem from "./PlateItem";
import PlateMapperModal from "./PlateMapperModal";
import {
  batchPassageFlasks,
  createFlask,
  createPlate,
  deleteFlask,
  deletePlate,
  getMeasurements,
  getPlateWells,
  getPassageHistory,
  setPlateWells,
} from "../lib/api";
import {
  estimateHoursToDensity,
  getCurrentDensity,
  getFlaskStatus,
} from "../lib/calculations";
import { formatNumberWithCommas, parseFormattedNumber } from "../lib/formatting";

interface FlaskGridProps {
  flasks: Flask[];
  plates: Plate[];
  cellLines: CellLine[];
  incubatorId: string;
  incubatorName?: string;
  operatorInitials?: string;
  refreshKey: number;
  onFlaskAdded?: (flask: Flask) => void;
  onPlateAdded?: (plate: Plate) => void;
  onFlaskDeleted?: () => void;
  onPlateDeleted?: () => void;
}

interface FlaskGroup {
  id: string;
  name: string;
  flaskIds: string[];
  createdAt: string;
}

interface DragState {
  flaskId: string;
  groupId: string | null;
}

interface FlaskComputedState {
  currentDensity: number;
  currentPassage: number;
  status: "healthy" | "ready" | "overconfluent";
  dueSoon: boolean;
}

interface PendingDeleteAction {
  ids: string[];
  snapshotGroups: FlaskGroup[];
  snapshotUngroupedOrder: string[];
  timeoutId: number;
  expiresAt: number;
}

interface FlaskTemplate {
  id: string;
  label: string;
  flaskType: Flask["flaskType"];
  volume: number;
  passageNumber: number;
  initialCellCount: number;
}

const GROUP_STORAGE_KEY = "flaskGroupsByIncubator";
const UNGROUPED_ORDER_STORAGE_KEY = "flaskUngroupedOrderByIncubator";
const SORT_STORAGE_KEY = "flaskSortByIncubator";
const DENSITY_VIEW_STORAGE_KEY = "flaskDensityViewPreference";
const HANDOVER_NOTE_STORAGE_KEY = "shiftHandoverNoteByIncubator";
const FLASK_CARD_COLOR_STORAGE_KEY = "flaskCardColorById";
const PLATE_WELL_COLOR_STORAGE_KEY = "plateWellColorByPlateId";
const OPEN_ADD_FLASK_EVENT = "open-add-flask-dialog";
const FOCUS_FLASK_SEARCH_EVENT = "focus-flask-search";

const FLASK_TEMPLATES: FlaskTemplate[] = [
  {
    id: "starter-t25",
    label: "Starter T25",
    flaskType: "T25",
    volume: 5,
    passageNumber: 1,
    initialCellCount: 600000,
  },
  {
    id: "routine-t75",
    label: "Routine T75",
    flaskType: "T75",
    volume: 10,
    passageNumber: 1,
    initialCellCount: 2000000,
  },
  {
    id: "scaleup-t150",
    label: "Scale-up T150",
    flaskType: "T150",
    volume: 20,
    passageNumber: 1,
    initialCellCount: 5000000,
  },
];

const PLATE_FORMAT_OPTIONS: Plate["format"][] = [6, 12, 24, 36, 48, 96];

function createId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function loadGroupStore(): Record<string, FlaskGroup[]> {
  try {
    const raw = localStorage.getItem(GROUP_STORAGE_KEY);
    if (!raw) {
      return {};
    }
    const parsed = JSON.parse(raw) as Record<string, FlaskGroup[]>;
    return parsed || {};
  } catch {
    return {};
  }
}

function loadUngroupedOrderStore(): Record<string, string[]> {
  try {
    const raw = localStorage.getItem(UNGROUPED_ORDER_STORAGE_KEY);
    if (!raw) {
      return {};
    }
    const parsed = JSON.parse(raw) as Record<string, string[]>;
    return parsed || {};
  } catch {
    return {};
  }
}

function saveGroupsForIncubator(incubatorId: string, groups: FlaskGroup[]): void {
  const all = loadGroupStore();
  all[incubatorId] = groups;
  localStorage.setItem(GROUP_STORAGE_KEY, JSON.stringify(all));
}

function saveUngroupedOrderForIncubator(incubatorId: string, order: string[]): void {
  const all = loadUngroupedOrderStore();
  all[incubatorId] = order;
  localStorage.setItem(UNGROUPED_ORDER_STORAGE_KEY, JSON.stringify(all));
}

function loadGroupsForIncubator(incubatorId: string): FlaskGroup[] {
  const all = loadGroupStore();
  return all[incubatorId] || [];
}

function loadUngroupedOrderForIncubator(incubatorId: string): string[] {
  const all = loadUngroupedOrderStore();
  return all[incubatorId] || [];
}

function loadSortStore(): Record<string, string> {
  try {
    const raw = localStorage.getItem(SORT_STORAGE_KEY);
    if (!raw) {
      return {};
    }
    const parsed = JSON.parse(raw) as Record<string, string>;
    return parsed || {};
  } catch {
    return {};
  }
}

function saveSortForIncubator(incubatorId: string, sortMode: string): void {
  const all = loadSortStore();
  all[incubatorId] = sortMode;
  localStorage.setItem(SORT_STORAGE_KEY, JSON.stringify(all));
}

function loadSortForIncubator(incubatorId: string): string {
  const all = loadSortStore();
  return all[incubatorId] || "manual";
}

function loadHandoverStore(): Record<string, string> {
  try {
    const raw = localStorage.getItem(HANDOVER_NOTE_STORAGE_KEY);
    if (!raw) {
      return {};
    }
    const parsed = JSON.parse(raw) as Record<string, string>;
    return parsed || {};
  } catch {
    return {};
  }
}

function saveHandoverForIncubator(incubatorId: string, note: string): void {
  const all = loadHandoverStore();
  all[incubatorId] = note;
  localStorage.setItem(HANDOVER_NOTE_STORAGE_KEY, JSON.stringify(all));
}

function loadHandoverForIncubator(incubatorId: string): string {
  const all = loadHandoverStore();
  return all[incubatorId] || "";
}

function loadFlaskCardColorStore(): Record<string, string> {
  try {
    const raw = localStorage.getItem(FLASK_CARD_COLOR_STORAGE_KEY);
    if (!raw) {
      return {};
    }
    const parsed = JSON.parse(raw) as Record<string, string>;
    return parsed || {};
  } catch {
    return {};
  }
}

function loadPlateWellColorStore(): Record<string, Record<string, string>> {
  try {
    const raw = localStorage.getItem(PLATE_WELL_COLOR_STORAGE_KEY);
    if (!raw) {
      return {};
    }
    const parsed = JSON.parse(raw) as Record<string, Record<string, string>>;
    return parsed || {};
  } catch {
    return {};
  }
}

function sortUnique(ids: string[]): string[] {
  return Array.from(new Set(ids));
}

function insertBefore(list: string[], item: string, beforeId: string | null): string[] {
  const withoutItem = list.filter((id) => id !== item);
  if (!beforeId) {
    return [...withoutItem, item];
  }
  const index = withoutItem.indexOf(beforeId);
  if (index < 0) {
    return [...withoutItem, item];
  }
  const next = [...withoutItem];
  next.splice(index, 0, item);
  return next;
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName.toLowerCase();
  return (
    tag === "input" ||
    tag === "textarea" ||
    tag === "select" ||
    target.isContentEditable
  );
}

export default function FlaskGrid({
  flasks,
  plates,
  cellLines,
  incubatorId,
  incubatorName,
  operatorInitials,
  refreshKey,
  onFlaskAdded,
  onFlaskDeleted,
  onPlateAdded,
  onPlateDeleted,
}: FlaskGridProps) {
  const selectedFlaskIds = useAppStore((s) => s.selectedFlaskIds);
  const toggleFlaskSelection = useAppStore((s) => s.toggleFlaskSelection);
  const clearFlaskSelection = useAppStore((s) => s.clearFlaskSelection);
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [newVesselType, setNewVesselType] = useState<"flask" | "plate">("flask");
  const [showBatchPassageDialog, setShowBatchPassageDialog] = useState(false);
  const [selectedCellLineId, setSelectedCellLineId] = useState(cellLines[0]?.id || "");
  const [flaskName, setFlaskName] = useState("");
  const [flaskMedium, setFlaskMedium] = useState("");
  const [selectedFlaskType, setSelectedFlaskType] = useState<Flask["flaskType"]>("T75");
  const [volume, setVolume] = useState(10);
  const [passageNumber, setPassageNumber] = useState(1);
  const [initialCellCountDisplay, setInitialCellCountDisplay] = useState("2,000,000");
  const [isCreating, setIsCreating] = useState(false);
  const [batchDilutionFactor, setBatchDilutionFactor] = useState(3);
  const [batchVolume, setBatchVolume] = useState(10);
  const [isBatchProcessing, setIsBatchProcessing] = useState(false);
  const [groups, setGroups] = useState<FlaskGroup[]>([]);
  const [ungroupedOrder, setUngroupedOrder] = useState<string[]>([]);
  const [targetGroupId, setTargetGroupId] = useState("");
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);
  const [lastHoverReorderKey, setLastHoverReorderKey] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "healthy" | "ready" | "overconfluent" | "dueSoon">("all");
  const [passageFilter, setPassageFilter] = useState("");
  const [sortMode, setSortMode] = useState<"manual" | "name" | "updated" | "density" | "passage">("manual");
  const [densityMode, setDensityMode] = useState<"detailed" | "compact">(() => {
    try {
      return localStorage.getItem(DENSITY_VIEW_STORAGE_KEY) === "compact"
        ? "compact"
        : "detailed";
    } catch {
      return "detailed";
    }
  });
  const [computedByFlaskId, setComputedByFlaskId] = useState<Record<string, FlaskComputedState>>({});
  const [pendingDelete, setPendingDelete] = useState<PendingDeleteAction | null>(null);
  const [pendingDeleteRemainingSeconds, setPendingDeleteRemainingSeconds] = useState(0);
  const [hiddenFlaskIds, setHiddenFlaskIds] = useState<Set<string>>(new Set());
  const [handoverNote, setHandoverNote] = useState("");
  const [handoverSavedAt, setHandoverSavedAt] = useState<string | null>(null);
  const [plateName, setPlateName] = useState("");
  const [plateFormat, setPlateFormat] = useState<Plate["format"]>(96);
  const [plateCellLineMode, setPlateCellLineMode] = useState<"mixed" | "primary">("mixed");
  const [platePrimaryCellLineId, setPlatePrimaryCellLineId] = useState(cellLines[0]?.id || "");
  const [selectedPlate, setSelectedPlate] = useState<Plate | null>(null);
  const [plateWellsByPlateId, setPlateWellsByPlateId] = useState<Record<string, PlateWell[]>>({});
  const [flaskCardColorById, setFlaskCardColorById] = useState<Record<string, string>>(
    () => loadFlaskCardColorStore(),
  );
  const [selectedFlaskColor, setSelectedFlaskColor] = useState("#60a5fa");
  const [plateWellColorByPlateId, setPlateWellColorByPlateId] = useState<
    Record<string, Record<string, string>>
  >(() => loadPlateWellColorStore());
  const [isShortcutsExpanded, setIsShortcutsExpanded] = useState(false);
  const [isHandoverExpanded, setIsHandoverExpanded] = useState(false);
  const [isFiltersExpanded, setIsFiltersExpanded] = useState(false);
  const dragSnapshotRef = useRef<{ groups: FlaskGroup[]; ungroupedOrder: string[] } | null>(null);
  const dragCommittedRef = useRef(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const cellLineMap = useMemo(
    () => new Map(cellLines.map((cellLine) => [cellLine.id, cellLine])),
    [cellLines],
  );
  const visibleFlasks = useMemo(
    () => flasks.filter((flask) => !hiddenFlaskIds.has(flask.id)),
    [flasks, hiddenFlaskIds],
  );
  const flaskMap = useMemo(
    () => new Map(visibleFlasks.map((flask) => [flask.id, flask])),
    [visibleFlasks],
  );

  const persistGroups = (nextGroups: FlaskGroup[]) => {
    setGroups(nextGroups);
    saveGroupsForIncubator(incubatorId, nextGroups);
  };

  const persistUngroupedOrder = (nextOrder: string[]) => {
    setUngroupedOrder(nextOrder);
    saveUngroupedOrderForIncubator(incubatorId, nextOrder);
  };

  useEffect(() => {
    if (pendingDelete) {
      window.clearTimeout(pendingDelete.timeoutId);
    }
    setGroups(loadGroupsForIncubator(incubatorId));
    setUngroupedOrder(loadUngroupedOrderForIncubator(incubatorId));
    setSortMode((loadSortForIncubator(incubatorId) as "manual" | "name" | "updated" | "density" | "passage") || "manual");
    setSearchQuery("");
    setStatusFilter("all");
    setPassageFilter("");
    setComputedByFlaskId({});
    setHiddenFlaskIds(new Set());
    setPendingDelete(null);
    setHandoverNote(loadHandoverForIncubator(incubatorId));
    setHandoverSavedAt(null);
    setPlateWellsByPlateId({});
    setSelectedPlate(null);
    setNewVesselType("flask");
    setFlaskMedium("");
    clearFlaskSelection();
  }, [clearFlaskSelection, incubatorId]);

  useEffect(() => {
    if (!selectedCellLineId && cellLines.length > 0) {
      setSelectedCellLineId(cellLines[0].id);
    }
  }, [cellLines, selectedCellLineId]);

  useEffect(() => {
    if (!platePrimaryCellLineId && cellLines.length > 0) {
      setPlatePrimaryCellLineId(cellLines[0].id);
    }
  }, [cellLines, platePrimaryCellLineId]);

  useEffect(() => {
    const flaskIdSet = new Set(visibleFlasks.map((flask) => flask.id));

    const cleanedGroups = groups
      .map((group) => ({
        ...group,
        flaskIds: group.flaskIds.filter((id) => flaskIdSet.has(id)),
      }))
      .filter((group) => group.flaskIds.length > 0);

    const groupedIds = new Set(cleanedGroups.flatMap((group) => group.flaskIds));
    const cleanedUngroupedOrder = ungroupedOrder
      .filter((id) => flaskIdSet.has(id))
      .filter((id) => !groupedIds.has(id));

    for (const flask of visibleFlasks) {
      if (!groupedIds.has(flask.id) && !cleanedUngroupedOrder.includes(flask.id)) {
        cleanedUngroupedOrder.push(flask.id);
      }
    }

    if (JSON.stringify(cleanedGroups) !== JSON.stringify(groups)) {
      persistGroups(cleanedGroups);
    }
    if (JSON.stringify(cleanedUngroupedOrder) !== JSON.stringify(ungroupedOrder)) {
      persistUngroupedOrder(cleanedUngroupedOrder);
    }
  }, [visibleFlasks, groups, ungroupedOrder]);

  useEffect(() => {
    if (groups.length === 0) {
      setTargetGroupId("");
      return;
    }
    if (!groups.some((group) => group.id === targetGroupId)) {
      setTargetGroupId(groups[0].id);
    }
  }, [groups, targetGroupId]);

  useEffect(() => {
    saveSortForIncubator(incubatorId, sortMode);
  }, [incubatorId, sortMode]);

  useEffect(() => {
    localStorage.setItem(DENSITY_VIEW_STORAGE_KEY, densityMode);
  }, [densityMode]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      saveHandoverForIncubator(incubatorId, handoverNote);
      setHandoverSavedAt(new Date().toISOString());
    }, 250);
    return () => window.clearTimeout(timeoutId);
  }, [handoverNote, incubatorId]);

  useEffect(() => {
    localStorage.setItem(FLASK_CARD_COLOR_STORAGE_KEY, JSON.stringify(flaskCardColorById));
  }, [flaskCardColorById]);

  useEffect(() => {
    localStorage.setItem(PLATE_WELL_COLOR_STORAGE_KEY, JSON.stringify(plateWellColorByPlateId));
  }, [plateWellColorByPlateId]);

  useEffect(() => {
    const openAddFlask = () => setShowAddDialog(true);
    const focusSearch = () => {
      setIsFiltersExpanded(true);
      window.setTimeout(() => searchInputRef.current?.focus(), 0);
    };

    window.addEventListener(OPEN_ADD_FLASK_EVENT, openAddFlask as EventListener);
    window.addEventListener(FOCUS_FLASK_SEARCH_EVENT, focusSearch as EventListener);

    return () => {
      window.removeEventListener(OPEN_ADD_FLASK_EVENT, openAddFlask as EventListener);
      window.removeEventListener(FOCUS_FLASK_SEARCH_EVENT, focusSearch as EventListener);
    };
  }, []);

  useEffect(() => {
    if (!pendingDelete) {
      return;
    }

    const tick = () => {
      const remaining = Math.max(0, Math.ceil((pendingDelete.expiresAt - Date.now()) / 1000));
      setPendingDeleteRemainingSeconds(remaining);
    };

    tick();
    const intervalId = window.setInterval(tick, 250);
    return () => window.clearInterval(intervalId);
  }, [pendingDelete]);

  const groupedFlaskIds = useMemo(
    () => new Set(groups.flatMap((group) => group.flaskIds)),
    [groups],
  );

  useEffect(() => {
    let cancelled = false;

    const loadComputed = async () => {
      const entries = await Promise.all(
        visibleFlasks.map(async (flask) => {
          const cellLine = cellLineMap.get(flask.cellLineId);
          if (!cellLine) {
            return null;
          }

          try {
            const [measurements, passages] = await Promise.all([
              getMeasurements(flask.id),
              getPassageHistory(flask.id),
            ]);
            const now = new Date();
            const currentDensity = getCurrentDensity(
              cellLine,
              passages || [],
              measurements || [],
              now,
              flask.initialCellDensity,
              new Date(flask.createdAt),
            );
            const status = getFlaskStatus(currentDensity, cellLine);
            const latestPassage = (passages || [])
              .slice()
              .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())[0];
            const currentPassage = latestPassage?.passageNumber ?? flask.passageNumber;
            const yellowThreshold = (cellLine.yellowAlertThreshold / 100) * cellLine.maxDensity;
            const hoursToYellow = estimateHoursToDensity(currentDensity, yellowThreshold, cellLine, 168);
            const dueSoon =
              status === "healthy" &&
              hoursToYellow !== null &&
              Number.isFinite(hoursToYellow) &&
              hoursToYellow <= 24;

            return [
              flask.id,
              {
                currentDensity,
                currentPassage,
                status,
                dueSoon,
              } as FlaskComputedState,
            ] as const;
          } catch {
            return null;
          }
        }),
      );

      if (cancelled) {
        return;
      }

      const next: Record<string, FlaskComputedState> = {};
      for (const entry of entries) {
        if (entry) {
          next[entry[0]] = entry[1];
        }
      }
      setComputedByFlaskId(next);
    };

    void loadComputed();

    return () => {
      cancelled = true;
    };
  }, [visibleFlasks, cellLineMap, refreshKey]);

  useEffect(() => {
    let cancelled = false;

    const loadPlateWells = async () => {
      const entries = await Promise.all(
        plates.map(async (plate) => {
          try {
            const wells = await getPlateWells(plate.id);
            return [plate.id, wells] as const;
          } catch {
            return [plate.id, [] as PlateWell[]] as const;
          }
        }),
      );

      if (cancelled) {
        return;
      }

      const next: Record<string, PlateWell[]> = {};
      for (const [plateId, wells] of entries) {
        next[plateId] = wells;
      }
      setPlateWellsByPlateId(next);
    };

    void loadPlateWells();

    return () => {
      cancelled = true;
    };
  }, [plates, refreshKey]);

  useEffect(() => {
    const validPlateIds = new Set(plates.map((plate) => plate.id));
    setPlateWellColorByPlateId((prev) => {
      const next: Record<string, Record<string, string>> = {};
      let changed = false;
      for (const [plateId, colorsByWell] of Object.entries(prev)) {
        if (validPlateIds.has(plateId)) {
          next[plateId] = colorsByWell;
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [plates]);

  const ungroupedFlasks = useMemo(() => {
    const ordered = ungroupedOrder
      .map((id) => flaskMap.get(id))
      .filter((flask): flask is Flask => Boolean(flask));
    const missing = visibleFlasks.filter(
      (flask) => !groupedFlaskIds.has(flask.id) && !ungroupedOrder.includes(flask.id),
    );
    return [...ordered, ...missing];
  }, [visibleFlasks, flaskMap, groupedFlaskIds, ungroupedOrder]);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const parsedPassageFilter = parseInt(passageFilter, 10);

  const matchesFilters = (flask: Flask): boolean => {
    const cellLine = cellLineMap.get(flask.cellLineId);
    if (!cellLine) {
      return false;
    }
    const computed = computedByFlaskId[flask.id];
    const status = computed?.status ?? "healthy";
    const dueSoon = computed?.dueSoon ?? false;
    const passage = computed?.currentPassage ?? flask.passageNumber;

    if (normalizedQuery) {
      const haystack = [
        flask.flaskName || "",
        cellLine.name,
        flask.flaskType,
        flask.medium || "",
        `passage ${passage}`,
        status,
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(normalizedQuery)) {
        return false;
      }
    }

    if (statusFilter !== "all") {
      if (statusFilter === "dueSoon") {
        if (!dueSoon) {
          return false;
        }
      } else if (status !== statusFilter) {
        return false;
      }
    }

    if (!Number.isNaN(parsedPassageFilter) && passage < parsedPassageFilter) {
      return false;
    }

    return true;
  };

  const sortFlasks = (items: Flask[]): Flask[] => {
    if (sortMode === "manual") {
      return items;
    }

    const sorted = [...items];
    sorted.sort((a, b) => {
      const computedA = computedByFlaskId[a.id];
      const computedB = computedByFlaskId[b.id];
      switch (sortMode) {
        case "name": {
          const nameA = (a.flaskName || cellLineMap.get(a.cellLineId)?.name || "").toLowerCase();
          const nameB = (b.flaskName || cellLineMap.get(b.cellLineId)?.name || "").toLowerCase();
          return nameA.localeCompare(nameB);
        }
        case "updated":
          return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
        case "density":
          return (computedB?.currentDensity ?? b.initialCellDensity) - (computedA?.currentDensity ?? a.initialCellDensity);
        case "passage":
          return (computedB?.currentPassage ?? b.passageNumber) - (computedA?.currentPassage ?? a.passageNumber);
        default:
          return 0;
      }
    });
    return sorted;
  };

  const filteredUngroupedFlasks = useMemo(
    () => sortFlasks(ungroupedFlasks.filter((flask) => matchesFilters(flask))),
    [
      ungroupedFlasks,
      sortMode,
      searchQuery,
      statusFilter,
      passageFilter,
      computedByFlaskId,
      cellLineMap,
    ],
  );

  const filteredPlates = useMemo(() => {
    const query = normalizedQuery;
    return plates
      .filter((plate) => {
        if (!query) {
          return true;
        }
        const primaryName =
          plate.primaryCellLineId && cellLineMap.get(plate.primaryCellLineId)
            ? cellLineMap.get(plate.primaryCellLineId)!.name
            : plate.isMixed
              ? "mixed"
              : "";
        const haystack = [
          plate.name,
          `${plate.format}`,
          `${plate.format}-well`,
          primaryName,
          plate.isMixed ? "mixed" : "primary",
        ]
          .join(" ")
          .toLowerCase();
        return haystack.includes(query);
      })
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }, [cellLineMap, normalizedQuery, plates]);

  const filledWellCountByPlateId = useMemo(() => {
    const result: Record<string, number> = {};
    for (const [plateId, wells] of Object.entries(plateWellsByPlateId)) {
      result[plateId] = wells.filter(
        (well) => Boolean(well.cellLineId || well.seedingDensity !== undefined || well.notes),
      ).length;
    }
    return result;
  }, [plateWellsByPlateId]);

  const applyColorToSelectedFlasks = () => {
    if (selectedFlaskIds.size === 0) {
      alert("Select one or more flasks first");
      return;
    }
    const ids = Array.from(selectedFlaskIds);
    setFlaskCardColorById((prev) => {
      const next = { ...prev };
      for (const id of ids) {
        next[id] = selectedFlaskColor;
      }
      return next;
    });
  };

  const clearColorForSelectedFlasks = () => {
    if (selectedFlaskIds.size === 0) {
      alert("Select one or more flasks first");
      return;
    }
    const ids = Array.from(selectedFlaskIds);
    setFlaskCardColorById((prev) => {
      const next = { ...prev };
      for (const id of ids) {
        delete next[id];
      }
      return next;
    });
  };

  const withSelectionRemoved = (source: FlaskGroup[], selectedIds: string[]) =>
    source
      .map((group) => ({
        ...group,
        flaskIds: group.flaskIds.filter((id) => !selectedIds.includes(id)),
      }))
      .filter((group) => group.flaskIds.length > 0);

  const handleCreateGroupFromSelection = () => {
    if (selectedFlaskIds.size === 0) {
      alert("Select one or more flasks first");
      return;
    }

    const groupName = window.prompt("Group name", `Group ${groups.length + 1}`)?.trim();
    if (!groupName) {
      return;
    }

    const selectedIds = Array.from(selectedFlaskIds);
    const nextGroups = [
      ...withSelectionRemoved(groups, selectedIds),
      {
        id: createId(),
        name: groupName,
        flaskIds: sortUnique(selectedIds),
        createdAt: new Date().toISOString(),
      },
    ];

    persistGroups(nextGroups);
    persistUngroupedOrder(ungroupedOrder.filter((id) => !selectedIds.includes(id)));
    clearFlaskSelection();
  };

  const handleAddSelectionToGroup = () => {
    if (!targetGroupId) {
      alert("Select a target group");
      return;
    }
    if (selectedFlaskIds.size === 0) {
      alert("Select one or more flasks first");
      return;
    }

    const selectedIds = Array.from(selectedFlaskIds);
    const nextGroups = groups
      .map((group) => {
        const remaining = group.flaskIds.filter((id) => !selectedIds.includes(id));
        if (group.id === targetGroupId) {
          return {
            ...group,
            flaskIds: sortUnique([...remaining, ...selectedIds]),
          };
        }
        return {
          ...group,
          flaskIds: remaining,
        };
      })
      .filter((group) => group.flaskIds.length > 0);

    persistGroups(nextGroups);
    persistUngroupedOrder(ungroupedOrder.filter((id) => !selectedIds.includes(id)));
    clearFlaskSelection();
  };

  const handleUngroupSelection = () => {
    if (selectedFlaskIds.size === 0) {
      alert("Select one or more flasks first");
      return;
    }
    const selectedIds = Array.from(selectedFlaskIds);
    const nextGroups = withSelectionRemoved(groups, selectedIds);
    const nextUngrouped = sortUnique([...ungroupedOrder, ...selectedIds]);
    persistGroups(nextGroups);
    persistUngroupedOrder(nextUngrouped);
    clearFlaskSelection();
  };

  const handleRenameGroup = (groupId: string) => {
    const target = groups.find((group) => group.id === groupId);
    if (!target) {
      return;
    }
    const name = window.prompt("Rename group", target.name)?.trim();
    if (!name) {
      return;
    }
    const nextGroups = groups.map((group) =>
      group.id === groupId ? { ...group, name } : group,
    );
    persistGroups(nextGroups);
  };

  const handleDeleteGroup = (groupId: string) => {
    const target = groups.find((group) => group.id === groupId);
    if (!target) {
      return;
    }
    if (!window.confirm(`Delete group "${target.name}"?`)) {
      return;
    }
    const nextGroups = groups.filter((group) => group.id !== groupId);
    const nextUngrouped = sortUnique([...ungroupedOrder, ...target.flaskIds]);
    persistGroups(nextGroups);
    persistUngroupedOrder(nextUngrouped);
  };

  const finalizePendingDelete = async (action: PendingDeleteAction) => {
    try {
      await Promise.all(action.ids.map((id) => deleteFlask(id)));
      setHiddenFlaskIds((prev) => {
        const next = new Set(prev);
        action.ids.forEach((id) => next.delete(id));
        return next;
      });
      setFlaskCardColorById((prev) => {
        const next = { ...prev };
        action.ids.forEach((id) => {
          delete next[id];
        });
        return next;
      });
      onFlaskDeleted?.();
    } catch (error) {
      console.error("Failed to delete selected flasks:", error);
      alert("Failed to delete selected flasks");
      setHiddenFlaskIds((prev) => {
        const next = new Set(prev);
        action.ids.forEach((id) => next.delete(id));
        return next;
      });
      setGroups(action.snapshotGroups);
      setUngroupedOrder(action.snapshotUngroupedOrder);
      saveGroupsForIncubator(incubatorId, action.snapshotGroups);
      saveUngroupedOrderForIncubator(incubatorId, action.snapshotUngroupedOrder);
    } finally {
      setPendingDelete((current) => (current?.timeoutId === action.timeoutId ? null : current));
      setPendingDeleteRemainingSeconds(0);
    }
  };

  const handleUndoPendingDelete = () => {
    if (!pendingDelete) {
      return;
    }
    window.clearTimeout(pendingDelete.timeoutId);
    setGroups(pendingDelete.snapshotGroups);
    setUngroupedOrder(pendingDelete.snapshotUngroupedOrder);
    saveGroupsForIncubator(incubatorId, pendingDelete.snapshotGroups);
    saveUngroupedOrderForIncubator(incubatorId, pendingDelete.snapshotUngroupedOrder);
    setHiddenFlaskIds((prev) => {
      const next = new Set(prev);
      pendingDelete.ids.forEach((id) => next.delete(id));
      return next;
    });
    setPendingDelete(null);
    setPendingDeleteRemainingSeconds(0);
  };

  const handleDeleteSelectedFlasks = async () => {
    if (selectedFlaskIds.size === 0) {
      alert("Select one or more flasks first");
      return;
    }
    const ids = Array.from(selectedFlaskIds);
    if (!window.confirm(`Delete ${ids.length} selected flask(s)? This cannot be undone.`)) {
      return;
    }

    try {
      if (pendingDelete) {
        window.clearTimeout(pendingDelete.timeoutId);
        await finalizePendingDelete(pendingDelete);
      }

      const snapshotGroups = groups.map((group) => ({ ...group, flaskIds: [...group.flaskIds] }));
      const snapshotUngroupedOrder = [...ungroupedOrder];

      const nextGroups = groups
        .map((group) => ({
          ...group,
          flaskIds: group.flaskIds.filter((id) => !ids.includes(id)),
        }))
        .filter((group) => group.flaskIds.length > 0);
      const nextUngrouped = ungroupedOrder.filter((id) => !ids.includes(id));
      persistGroups(nextGroups);
      persistUngroupedOrder(nextUngrouped);
      setHiddenFlaskIds((prev) => {
        const next = new Set(prev);
        ids.forEach((id) => next.add(id));
        return next;
      });
      clearFlaskSelection();

      const expiresAt = Date.now() + 7000;
      const timeoutId = window.setTimeout(() => {
        void finalizePendingDelete({
          ids,
          snapshotGroups,
          snapshotUngroupedOrder,
          timeoutId,
          expiresAt,
        });
      }, 7000);

      setPendingDelete({
        ids,
        snapshotGroups,
        snapshotUngroupedOrder,
        timeoutId,
        expiresAt,
      });
      setPendingDeleteRemainingSeconds(7);
    } catch (error) {
      console.error("Failed to delete selected flasks:", error);
      alert("Failed to delete selected flasks");
    }
  };

  const handleCreateVessel = async () => {
    try {
      setIsCreating(true);

      if (newVesselType === "flask") {
        if (!selectedCellLineId) {
          alert("Please select a cell line");
          return;
        }

        const initialCellCount = parseFormattedNumber(initialCellCountDisplay);
        if (initialCellCount <= 0) {
          alert("Cell count must be greater than 0");
          return;
        }
        if (!Number.isFinite(volume) || volume <= 0) {
          alert("Volume must be greater than 0");
          return;
        }
        if (!Number.isFinite(passageNumber) || passageNumber < 0) {
          alert("Passage number cannot be negative");
          return;
        }

        const initialDensity = initialCellCount / volume;
        const newFlask = await createFlask(
          incubatorId,
          selectedCellLineId,
          selectedFlaskType,
          flaskMedium.trim() || undefined,
          volume,
          passageNumber,
          initialDensity,
          initialCellCount,
          flaskName.trim() || undefined,
        );
        onFlaskAdded?.(newFlask);
      } else {
        const trimmedPlateName = plateName.trim();
        if (!trimmedPlateName) {
          alert("Plate name is required");
          return;
        }
        if (plateCellLineMode === "primary" && !platePrimaryCellLineId) {
          alert("Select a primary cell line or switch to mixed mode");
          return;
        }

        const newPlate = await createPlate(
          incubatorId,
          trimmedPlateName,
          plateFormat,
          plateCellLineMode === "mixed",
          plateCellLineMode === "primary" ? platePrimaryCellLineId || undefined : undefined,
        );
        onPlateAdded?.(newPlate);
      }

      setSelectedCellLineId(cellLines[0]?.id || "");
      setFlaskName("");
      setFlaskMedium("");
      setSelectedFlaskType("T75");
      setVolume(10);
      setPassageNumber(1);
      setInitialCellCountDisplay("2,000,000");
      setPlateName("");
      setPlateFormat(96);
      setPlateCellLineMode("mixed");
      setPlatePrimaryCellLineId(cellLines[0]?.id || "");
      setNewVesselType("flask");
      setShowAddDialog(false);
    } catch (error) {
      console.error("Failed to create vessel:", error);
      alert("Failed to create vessel");
    } finally {
      setIsCreating(false);
    }
  };

  const handleCellCountChange = (value: string) => {
    const numericOnly = value.replace(/[^\d]/g, "");
    setInitialCellCountDisplay(
      numericOnly ? formatNumberWithCommas(parseInt(numericOnly, 10)) : "",
    );
  };

  const applyTemplate = (template: FlaskTemplate) => {
    setSelectedFlaskType(template.flaskType);
    setVolume(template.volume);
    setPassageNumber(template.passageNumber);
    setInitialCellCountDisplay(formatNumberWithCommas(template.initialCellCount));
  };

  const handleDeletePlate = async (plateId: string) => {
    if (!window.confirm("Delete this plate and all mapped wells?")) {
      return;
    }
    try {
      await deletePlate(plateId);
      setPlateWellsByPlateId((prev) => {
        const next = { ...prev };
        delete next[plateId];
        return next;
      });
      setPlateWellColorByPlateId((prev) => {
        const next = { ...prev };
        delete next[plateId];
        return next;
      });
      if (selectedPlate?.id === plateId) {
        setSelectedPlate(null);
      }
      onPlateDeleted?.();
    } catch (error) {
      console.error("Failed to delete plate:", error);
      alert("Failed to delete plate");
    }
  };

  const handleApplyPlateWells = async (
    plateId: string,
    wellKeys: string[],
    cellLineId?: string,
    seedingDensity?: number,
    notes?: string,
  ) => {
    const updated = await setPlateWells(plateId, wellKeys, cellLineId, seedingDensity, notes);
    setPlateWellsByPlateId((prev) => ({ ...prev, [plateId]: updated }));
    onPlateDeleted?.();
    return updated;
  };

  const handleApplyPlateWellColors = (
    plateId: string,
    wellKeys: string[],
    colorHex?: string,
  ) => {
    const normalizedKeys = wellKeys
      .map((key) => key.trim().toUpperCase())
      .filter(Boolean);
    if (normalizedKeys.length === 0) {
      return;
    }
    setPlateWellColorByPlateId((prev) => {
      const existing = { ...(prev[plateId] || {}) };
      for (const key of normalizedKeys) {
        if (colorHex) {
          existing[key] = colorHex;
        } else {
          delete existing[key];
        }
      }
      const next = { ...prev };
      if (Object.keys(existing).length > 0) {
        next[plateId] = existing;
      } else {
        delete next[plateId];
      }
      return next;
    });
  };

  const handleBatchPassage = async () => {
    if (selectedFlaskIds.size === 0) {
      alert("Please select at least one flask");
      return;
    }
    if (!Number.isFinite(batchDilutionFactor) || batchDilutionFactor <= 0) {
      alert("Dilution factor must be greater than 0");
      return;
    }
    if (!Number.isFinite(batchVolume) || batchVolume <= 0) {
      alert("Volume must be greater than 0");
      return;
    }

    try {
      setIsBatchProcessing(true);
      await batchPassageFlasks(
        Array.from(selectedFlaskIds),
        batchDilutionFactor,
        batchVolume,
        operatorInitials,
      );
      alert(`Successfully passaged ${selectedFlaskIds.size} flask(s)`);
      setShowBatchPassageDialog(false);
      clearFlaskSelection();
      onFlaskDeleted?.();
    } catch (error) {
      console.error("Failed to batch passage flasks:", error);
      alert("Failed to batch passage flasks");
    } finally {
      setIsBatchProcessing(false);
    }
  };

  const previewReorder = (targetFlaskId: string, targetGroupId: string | null) => {
    if (!dragState || dragState.flaskId === targetFlaskId) {
      return;
    }

    const hoveredKey = `${targetGroupId || "ungrouped"}:${targetFlaskId}`;
    if (lastHoverReorderKey === hoveredKey) {
      return;
    }

    const draggedId = dragState.flaskId;
    const strippedGroups = groups
      .map((group) => ({
        ...group,
        flaskIds: group.flaskIds.filter((id) => id !== draggedId),
      }))
      .filter((group) => group.flaskIds.length > 0 || group.id === targetGroupId);
    let nextUngrouped = ungroupedOrder.filter((id) => id !== draggedId);

    if (targetGroupId) {
      const mappedGroups = strippedGroups.map((group) =>
        group.id === targetGroupId
          ? { ...group, flaskIds: insertBefore(group.flaskIds, draggedId, targetFlaskId) }
          : group,
      );
      setGroups(mappedGroups);
      setUngroupedOrder(nextUngrouped);
    } else {
      nextUngrouped = insertBefore(nextUngrouped, draggedId, targetFlaskId);
      setGroups(strippedGroups.filter((group) => group.flaskIds.length > 0));
      setUngroupedOrder(nextUngrouped);
    }

    setLastHoverReorderKey(hoveredKey);
  };

  const previewMoveToSection = (targetGroupId: string | null) => {
    if (!dragState) {
      return;
    }

    const hoveredKey = `section:${targetGroupId || "ungrouped"}`;
    if (lastHoverReorderKey === hoveredKey) {
      return;
    }

    const draggedId = dragState.flaskId;
    const strippedGroups = groups
      .map((group) => ({
        ...group,
        flaskIds: group.flaskIds.filter((id) => id !== draggedId),
      }))
      .filter((group) => group.flaskIds.length > 0 || group.id === targetGroupId);
    let nextUngrouped = ungroupedOrder.filter((id) => id !== draggedId);

    if (targetGroupId) {
      const mappedGroups = strippedGroups.map((group) =>
        group.id === targetGroupId
          ? { ...group, flaskIds: [...group.flaskIds, draggedId] }
          : group,
      );
      setGroups(mappedGroups);
      setUngroupedOrder(nextUngrouped);
    } else {
      nextUngrouped = [...nextUngrouped, draggedId];
      setGroups(strippedGroups.filter((group) => group.flaskIds.length > 0));
      setUngroupedOrder(nextUngrouped);
    }

    setLastHoverReorderKey(hoveredKey);
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isTypingTarget(event.target)) {
        return;
      }

      if (!event.ctrlKey && !event.metaKey && !event.altKey && event.key.toLowerCase() === "n") {
        event.preventDefault();
        setShowAddDialog(true);
        return;
      }

      if (event.key === "Delete" && selectedFlaskIds.size > 0) {
        event.preventDefault();
        void handleDeleteSelectedFlasks();
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "g") {
        if (selectedFlaskIds.size === 0) {
          return;
        }
        event.preventDefault();
        handleCreateGroupFromSelection();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedFlaskIds, handleCreateGroupFromSelection, handleDeleteSelectedFlasks]);

  const handleDragStart = (flaskId: string, groupId: string | null) => {
    dragSnapshotRef.current = {
      groups,
      ungroupedOrder,
    };
    dragCommittedRef.current = false;
    setLastHoverReorderKey(null);
    setDragState({ flaskId, groupId });
  };

  const handleCardDrop = (
    targetFlaskId: string,
    targetGroupId: string | null,
    event: React.DragEvent,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    if (!dragState || dragState.flaskId === targetFlaskId) {
      setDragOverKey(null);
      return;
    }

    const draggedId = dragState.flaskId;
    const nextGroups = groups
      .map((group) => ({
        ...group,
        flaskIds: group.flaskIds.filter((id) => id !== draggedId),
      }))
      .filter((group) => group.flaskIds.length > 0 || group.id === targetGroupId);
    let nextUngrouped = ungroupedOrder.filter((id) => id !== draggedId);

    if (targetGroupId) {
      const mappedGroups = nextGroups.map((group) =>
        group.id === targetGroupId
          ? { ...group, flaskIds: insertBefore(group.flaskIds, draggedId, targetFlaskId) }
          : group,
      );
      persistGroups(mappedGroups);
      persistUngroupedOrder(nextUngrouped);
    } else {
      nextUngrouped = insertBefore(nextUngrouped, draggedId, targetFlaskId);
      persistGroups(nextGroups.filter((group) => group.flaskIds.length > 0));
      persistUngroupedOrder(nextUngrouped);
    }

    dragCommittedRef.current = true;
    dragSnapshotRef.current = null;
    setDragState(null);
    setDragOverKey(null);
    setLastHoverReorderKey(null);
  };

  const handleSectionDrop = (targetGroupId: string | null, event: React.DragEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (!dragState) {
      setDragOverKey(null);
      return;
    }

    const draggedId = dragState.flaskId;
    const nextGroups = groups
      .map((group) => ({
        ...group,
        flaskIds: group.flaskIds.filter((id) => id !== draggedId),
      }))
      .filter((group) => group.flaskIds.length > 0 || group.id === targetGroupId);
    let nextUngrouped = ungroupedOrder.filter((id) => id !== draggedId);

    if (targetGroupId) {
      const mappedGroups = nextGroups.map((group) =>
        group.id === targetGroupId
          ? { ...group, flaskIds: [...group.flaskIds, draggedId] }
          : group,
      );
      persistGroups(mappedGroups);
      persistUngroupedOrder(nextUngrouped);
    } else {
      nextUngrouped = [...nextUngrouped, draggedId];
      persistGroups(nextGroups.filter((group) => group.flaskIds.length > 0));
      persistUngroupedOrder(nextUngrouped);
    }

    dragCommittedRef.current = true;
    dragSnapshotRef.current = null;
    setDragState(null);
    setDragOverKey(null);
    setLastHoverReorderKey(null);
  };

  const renderFlaskCard = (flask: Flask, groupId: string | null) => {
    const cellLine = cellLineMap.get(flask.cellLineId);
    if (!cellLine) {
      return null;
    }
    const overKey = `${groupId || "ungrouped"}:${flask.id}`;

    return (
      <div
        key={flask.id}
        draggable={sortMode === "manual"}
        onDragStart={(event) => {
          if (sortMode !== "manual") {
            return;
          }
          event.dataTransfer.effectAllowed = "move";
          event.dataTransfer.setData("text/plain", flask.id);
          handleDragStart(flask.id, groupId);
        }}
        onDragOver={(event) => {
          if (sortMode !== "manual") {
            return;
          }
          event.preventDefault();
          event.stopPropagation();
          event.dataTransfer.dropEffect = "move";
          setDragOverKey(overKey);
          previewReorder(flask.id, groupId);
        }}
        onDragLeave={(event) => {
          if (sortMode !== "manual") {
            return;
          }
          event.stopPropagation();
          if (dragOverKey === overKey) {
            setDragOverKey(null);
          }
        }}
        onDrop={(event) => {
          if (sortMode !== "manual") {
            return;
          }
          handleCardDrop(flask.id, groupId, event);
        }}
        onDragEnd={() => {
          if (sortMode !== "manual") {
            return;
          }
          if (!dragCommittedRef.current && dragSnapshotRef.current) {
            setGroups(dragSnapshotRef.current.groups);
            setUngroupedOrder(dragSnapshotRef.current.ungroupedOrder);
          }
          dragCommittedRef.current = false;
          dragSnapshotRef.current = null;
          setDragState(null);
          setDragOverKey(null);
          setLastHoverReorderKey(null);
        }}
        className={`flask-drag-wrapper ${
          dragOverKey === overKey ? "drag-over-card" : ""
        } ${dragState?.flaskId === flask.id ? "dragging-card" : ""} ${
          sortMode !== "manual" ? "drag-disabled" : ""
        }`}
      >
        <FlaskItem
          flask={flask}
          cellLine={cellLine}
          refreshKey={refreshKey}
          densityMode={densityMode}
          onFlaskUpdated={onFlaskDeleted}
          isSelected={selectedFlaskIds.has(flask.id)}
          onToggleSelect={() => toggleFlaskSelection(flask.id)}
          customColor={flaskCardColorById[flask.id]}
        />
      </div>
    );
  };

  return (
    <>
      <div className="flex-1 overflow-hidden flex flex-col">
        {selectedFlaskIds.size > 0 && (
          <div className="bg-blue-50 border-b border-blue-200 px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
            <span className="text-sm font-medium text-blue-900">
              {selectedFlaskIds.size} flask(s) selected
            </span>
            <div className="flex gap-2 flex-wrap">
              <button
                onClick={() => setShowBatchPassageDialog(true)}
                className="px-3 py-1 bg-green-600 text-white text-sm rounded hover:bg-green-700 transition-colors"
              >
                Batch Passage
              </button>
              <button
                onClick={handleDeleteSelectedFlasks}
                className="px-3 py-1 bg-red-600 text-white text-sm rounded hover:bg-red-700 transition-colors"
              >
                Delete Selected
              </button>
              <button
                onClick={handleCreateGroupFromSelection}
                className="px-3 py-1 bg-indigo-600 text-white text-sm rounded hover:bg-indigo-700 transition-colors"
              >
                Create Group
              </button>
              {groups.length > 0 && (
                <>
                  <select
                    value={targetGroupId}
                    onChange={(e) => setTargetGroupId(e.target.value)}
                    className="px-2 py-1 border rounded text-sm"
                  >
                    {groups.map((group) => (
                      <option key={group.id} value={group.id}>
                        {group.name}
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={handleAddSelectionToGroup}
                    className="px-3 py-1 bg-purple-600 text-white text-sm rounded hover:bg-purple-700 transition-colors"
                  >
                    Add To Group
                  </button>
                </>
              )}
              <button
                onClick={handleUngroupSelection}
                className="px-3 py-1 bg-amber-600 text-white text-sm rounded hover:bg-amber-700 transition-colors"
              >
                Ungroup
              </button>
              <button
                onClick={() => clearFlaskSelection()}
                className="px-3 py-1 bg-gray-400 text-white text-sm rounded hover:bg-gray-500 transition-colors"
              >
                Clear
              </button>
              <div className="flex items-center gap-2 px-2 py-1 border rounded bg-white">
                <label className="text-xs text-gray-600">Color</label>
                <input
                  type="color"
                  value={selectedFlaskColor}
                  onChange={(event) => setSelectedFlaskColor(event.target.value)}
                  className="h-7 w-8 p-0 border rounded cursor-pointer"
                  title="Choose flask card color"
                />
                <button
                  onClick={applyColorToSelectedFlasks}
                  className="px-2 py-1 bg-blue-600 text-white text-xs rounded hover:bg-blue-700"
                >
                  Apply
                </button>
                <button
                  onClick={clearColorForSelectedFlasks}
                  className="px-2 py-1 border text-xs rounded hover:bg-gray-50"
                >
                  Clear Color
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="border-b bg-white">
          <button
            type="button"
            onClick={() => setIsShortcutsExpanded((prev) => !prev)}
            className="w-full px-4 py-2 flex items-center justify-between text-xs text-gray-600 hover:bg-gray-50"
          >
            <span className="font-semibold tracking-wide uppercase">Shortcuts</span>
            {isShortcutsExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>
          {isShortcutsExpanded && (
            <div className="px-4 pb-3 text-xs text-gray-500">
              <strong>N</strong> new vessel, <strong>Delete</strong> delete selected flasks,{" "}
              <strong>Ctrl+G</strong> group selected flasks
            </div>
          )}
        </div>

        <div className="border-b bg-white">
          <button
            type="button"
            onClick={() => setIsHandoverExpanded((prev) => !prev)}
            className="w-full px-4 py-2 flex items-center justify-between text-xs text-gray-600 hover:bg-gray-50"
          >
            <span className="font-semibold tracking-wide uppercase">Shift Handover Note</span>
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-gray-400">
                {handoverSavedAt ? `Saved ${new Date(handoverSavedAt).toLocaleTimeString()}` : ""}
              </span>
              {isHandoverExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </div>
          </button>
          {isHandoverExpanded && (
            <div className="px-4 pb-3">
              <textarea
                value={handoverNote}
                onChange={(event) => setHandoverNote(event.target.value)}
                className="w-full px-3 py-2 border rounded text-sm"
                rows={2}
                placeholder="Key context for next technician: media changes, interventions due, exceptions..."
              />
            </div>
          )}
        </div>

        <div className="border-b bg-white">
          <button
            type="button"
            onClick={() => setIsFiltersExpanded((prev) => !prev)}
            className="w-full px-4 py-2 flex items-center justify-between text-xs text-gray-600 hover:bg-gray-50"
          >
            <span className="font-semibold tracking-wide uppercase">Search & Filters</span>
            {isFiltersExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>
          {isFiltersExpanded && (
            <div className="px-4 pb-3">
              <div className="flex flex-wrap items-end gap-3">
                <div className="min-w-[220px] flex-1">
                  <label className="block text-xs text-gray-500 mb-1">Search</label>
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                    placeholder="Name, cell line, status, passage, plate..."
                    className="w-full px-3 py-2 border rounded text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs text-gray-500 mb-1">Status</label>
                  <select
                    value={statusFilter}
                    onChange={(event) =>
                      setStatusFilter(
                        event.target.value as "all" | "healthy" | "ready" | "overconfluent" | "dueSoon",
                      )
                    }
                    className="px-3 py-2 border rounded text-sm"
                  >
                    <option value="all">All</option>
                    <option value="healthy">Healthy</option>
                    <option value="ready">Ready</option>
                    <option value="overconfluent">Overconfluent</option>
                    <option value="dueSoon">Due Soon</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-gray-500 mb-1">Min Passage</label>
                  <input
                    type="number"
                    min={0}
                    value={passageFilter}
                    onChange={(event) => setPassageFilter(event.target.value)}
                    placeholder="Any"
                    className="w-24 px-3 py-2 border rounded text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs text-gray-500 mb-1">Sort</label>
                  <select
                    value={sortMode}
                    onChange={(event) =>
                      setSortMode(
                        event.target.value as "manual" | "name" | "updated" | "density" | "passage",
                      )
                    }
                    className="px-3 py-2 border rounded text-sm"
                  >
                    <option value="manual">Manual</option>
                    <option value="name">Name</option>
                    <option value="updated">Updated</option>
                    <option value="density">Density</option>
                    <option value="passage">Passage</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-gray-500 mb-1">Card View</label>
                  <div className="flex border rounded overflow-hidden">
                    <button
                      onClick={() => setDensityMode("detailed")}
                      className={`px-3 py-2 text-xs ${
                        densityMode === "detailed"
                          ? "bg-blue-600 text-white"
                          : "bg-white text-gray-700 hover:bg-gray-50"
                      }`}
                    >
                      Detailed
                    </button>
                    <button
                      onClick={() => setDensityMode("compact")}
                      className={`px-3 py-2 text-xs border-l ${
                        densityMode === "compact"
                          ? "bg-blue-600 text-white"
                          : "bg-white text-gray-700 hover:bg-gray-50"
                      }`}
                    >
                      Compact
                    </button>
                  </div>
                </div>
              </div>
              {sortMode !== "manual" && (
                <p className="text-xs text-amber-700 mt-2">
                  Drag-and-drop ordering is disabled while sorted. Switch to Manual to rearrange cards.
                </p>
              )}
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-6">
          <section className="group-section">
            <div className="group-header">
              <div>
                <h3 className="group-title">Plates</h3>
                <p className="group-subtitle">{filteredPlates.length} plate(s)</p>
              </div>
            </div>
            {filteredPlates.length > 0 ? (
              <div className="plate-grid-section">
                {filteredPlates.map((plate) => {
                  const primaryCellLine =
                    plate.primaryCellLineId && cellLineMap.get(plate.primaryCellLineId)
                      ? cellLineMap.get(plate.primaryCellLineId)!
                      : null;
                  const totalWells = plate.format;
                  const filledWells = filledWellCountByPlateId[plate.id] || 0;
                  return (
                    <PlateItem
                      key={plate.id}
                      plate={plate}
                      primaryCellLine={primaryCellLine}
                      filledWells={filledWells}
                      totalWells={totalWells}
                      onOpen={() => setSelectedPlate(plate)}
                      onDelete={() => void handleDeletePlate(plate.id)}
                    />
                  );
                })}
              </div>
            ) : (
              <p className="text-sm text-gray-500">No plates yet. Create one from New Vessel.</p>
            )}
          </section>

          {groups.map((group) => {
            const groupFlasks = sortFlasks(
              group.flaskIds
              .map((flaskId) => flaskMap.get(flaskId))
              .filter((flask): flask is Flask => Boolean(flask))
              .filter((flask) => matchesFilters(flask)),
            );
            if (groupFlasks.length === 0) {
              return null;
            }

            return (
              <section
                key={group.id}
                className="group-section"
                onDragOver={(event) => {
                  if (sortMode !== "manual") {
                    return;
                  }
                  event.preventDefault();
                  setDragOverKey(`section:${group.id}`);
                  previewMoveToSection(group.id);
                }}
                onDragLeave={() => {
                  if (sortMode !== "manual") {
                    return;
                  }
                  if (dragOverKey === `section:${group.id}`) {
                    setDragOverKey(null);
                  }
                }}
                onDrop={(event) => {
                  if (sortMode !== "manual") {
                    return;
                  }
                  handleSectionDrop(group.id, event);
                }}
              >
                <div className="group-header">
                  <div>
                    <h3 className="group-title">{group.name}</h3>
                    <p className="group-subtitle">{groupFlasks.length} flask(s)</p>
                  </div>
                  <div className="group-actions">
                    <button
                      onClick={() => handleRenameGroup(group.id)}
                      className="px-2 py-1 text-xs border rounded hover:bg-gray-100"
                    >
                      Rename
                    </button>
                    <button
                      onClick={() => handleDeleteGroup(group.id)}
                      className="px-2 py-1 text-xs border border-red-300 text-red-700 rounded hover:bg-red-50"
                    >
                      Delete
                    </button>
                  </div>
                </div>
                <div
                  className={`flask-grid-section ${
                    dragOverKey === `section:${group.id}` ? "drag-over-section" : ""
                  }`}
                >
                  {groupFlasks.map((flask) => renderFlaskCard(flask, group.id))}
                </div>
              </section>
            );
          })}

          <section
            className="group-section"
            onDragOver={(event) => {
              if (sortMode !== "manual") {
                return;
              }
              event.preventDefault();
              setDragOverKey("section:ungrouped");
              previewMoveToSection(null);
            }}
            onDragLeave={() => {
              if (sortMode !== "manual") {
                return;
              }
              if (dragOverKey === "section:ungrouped") {
                setDragOverKey(null);
              }
            }}
            onDrop={(event) => {
              if (sortMode !== "manual") {
                return;
              }
              handleSectionDrop(null, event);
            }}
          >
            <div className="group-header">
              <div>
                <h3 className="group-title">Ungrouped Flasks</h3>
                <p className="group-subtitle">{filteredUngroupedFlasks.length} flask(s)</p>
              </div>
            </div>
            <div
              className={`flask-grid-section ${
                dragOverKey === "section:ungrouped" ? "drag-over-section" : ""
              }`}
            >
              {filteredUngroupedFlasks.map((flask) => renderFlaskCard(flask, null))}
              <button
                onClick={() => setShowAddDialog(true)}
                className="flex items-center justify-center aspect-square rounded-lg border-2 border-dashed border-gray-300 hover:border-blue-400 hover:bg-blue-50 cursor-pointer transition-colors"
                title="Add new vessel"
              >
                <Plus size={32} className="text-gray-300" />
              </button>
            </div>
          </section>
        </div>
      </div>

      {pendingDelete && (
        <div className="fixed bottom-4 right-4 z-50 bg-gray-900 text-white px-4 py-3 rounded-lg shadow-lg flex items-center gap-3">
          <span className="text-sm">
            {pendingDelete.ids.length} flask(s) removed. Undo? {pendingDeleteRemainingSeconds}s
          </span>
          <button
            onClick={handleUndoPendingDelete}
            className="px-3 py-1 bg-blue-500 rounded text-xs font-medium hover:bg-blue-600"
          >
            Undo
          </button>
        </div>
      )}

      {selectedPlate && (
        <PlateMapperModal
          plate={selectedPlate}
          wells={plateWellsByPlateId[selectedPlate.id] || []}
          wellColorsByKey={plateWellColorByPlateId[selectedPlate.id] || {}}
          cellLines={cellLines}
          onClose={() => setSelectedPlate(null)}
          onApply={(wellKeys, cellLineId, seedingDensity, notes) =>
            handleApplyPlateWells(selectedPlate.id, wellKeys, cellLineId, seedingDensity, notes)
          }
          onApplyColors={(wellKeys, colorHex) =>
            handleApplyPlateWellColors(selectedPlate.id, wellKeys, colorHex)
          }
        />
      )}

      {showAddDialog && (
        <div className="fixed inset-0 bg-black bg-opacity-50 z-40 overflow-y-auto">
          <div className="min-h-full flex items-start justify-center p-4">
            <div className="bg-white rounded-lg p-6 max-w-md w-full mx-auto my-4 max-h-[92vh] overflow-y-auto">
            <h3 className="text-lg font-semibold mb-4">New Vessel</h3>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-2">Vessel Type</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setNewVesselType("flask")}
                    className={`px-3 py-2 border rounded text-sm font-medium ${
                      newVesselType === "flask"
                        ? "bg-blue-600 text-white border-blue-600"
                        : "bg-white text-gray-700 hover:bg-gray-50"
                    }`}
                  >
                    Flask
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewVesselType("plate")}
                    className={`px-3 py-2 border rounded text-sm font-medium ${
                      newVesselType === "plate"
                        ? "bg-blue-600 text-white border-blue-600"
                        : "bg-white text-gray-700 hover:bg-gray-50"
                    }`}
                  >
                    Plate
                  </button>
                </div>
              </div>

              {newVesselType === "flask" ? (
                <>
                  <div>
                    <label className="block text-sm font-medium mb-2">Quick Templates</label>
                    <div className="flex flex-wrap gap-2">
                      {FLASK_TEMPLATES.map((template) => (
                        <button
                          key={template.id}
                          onClick={() => applyTemplate(template)}
                          className="px-2 py-1 text-xs border rounded hover:bg-gray-50"
                          type="button"
                        >
                          {template.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium mb-1">Flask Name (optional)</label>
                    <input
                      type="text"
                      placeholder="e.g., Jurkat A1"
                      value={flaskName}
                      onChange={(e) => setFlaskName(e.target.value)}
                      className="w-full px-3 py-2 border rounded"
                      maxLength={80}
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium mb-2">Cell Line</label>
                    <select
                      value={selectedCellLineId}
                      onChange={(e) => setSelectedCellLineId(e.target.value)}
                      className="w-full px-3 py-2 border rounded"
                    >
                      {cellLines.map((cellLine) => (
                        <option key={cellLine.id} value={cellLine.id}>
                          {cellLine.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-medium mb-1">Flask Type</label>
                    <select
                      value={selectedFlaskType}
                      onChange={(e) => setSelectedFlaskType(e.target.value as Flask["flaskType"])}
                      className="w-full px-3 py-2 border rounded"
                    >
                      <option value="T25">T25</option>
                      <option value="T75">T75</option>
                      <option value="T150">T150</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-medium mb-1">Medium (optional)</label>
                    <input
                      type="text"
                      placeholder="e.g., RPMI + 10% FBS"
                      value={flaskMedium}
                      onChange={(e) => setFlaskMedium(e.target.value)}
                      className="w-full px-3 py-2 border rounded"
                      maxLength={80}
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium mb-1">Passage Number</label>
                    <input
                      type="number"
                      placeholder="1"
                      value={passageNumber}
                      onChange={(e) => setPassageNumber(parseInt(e.target.value, 10))}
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
                      Calculated Density:{" "}
                      {volume > 0
                        ? formatNumberWithCommas(
                            parseInt(initialCellCountDisplay.replace(/,/g, "") || "0", 10) / volume,
                          )
                        : "0"}{" "}
                      cells/mL
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="block text-sm font-medium mb-1">Plate Name</label>
                    <input
                      type="text"
                      value={plateName}
                      onChange={(event) => setPlateName(event.target.value)}
                      className="w-full px-3 py-2 border rounded"
                      placeholder="e.g., Experiment_A1"
                      maxLength={80}
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium mb-1">Plate Format</label>
                    <select
                      value={plateFormat}
                      onChange={(event) => setPlateFormat(Number(event.target.value) as Plate["format"])}
                      className="w-full px-3 py-2 border rounded"
                    >
                      {PLATE_FORMAT_OPTIONS.map((format) => (
                        <option key={format} value={format}>
                          {format}-well
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-medium mb-2">Cell Line Assignment</label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setPlateCellLineMode("mixed")}
                        className={`px-3 py-2 border rounded text-sm ${
                          plateCellLineMode === "mixed"
                            ? "bg-blue-600 text-white border-blue-600"
                            : "bg-white text-gray-700 hover:bg-gray-50"
                        }`}
                      >
                        Mixed
                      </button>
                      <button
                        type="button"
                        onClick={() => setPlateCellLineMode("primary")}
                        className={`px-3 py-2 border rounded text-sm ${
                          plateCellLineMode === "primary"
                            ? "bg-blue-600 text-white border-blue-600"
                            : "bg-white text-gray-700 hover:bg-gray-50"
                        }`}
                      >
                        Primary Line
                      </button>
                    </div>
                  </div>

                  {plateCellLineMode === "primary" && (
                    <div>
                      <label className="block text-sm font-medium mb-1">Primary Cell Line</label>
                      <select
                        value={platePrimaryCellLineId}
                        onChange={(event) => setPlatePrimaryCellLineId(event.target.value)}
                        className="w-full px-3 py-2 border rounded"
                      >
                        {cellLines.map((cellLine) => (
                          <option key={cellLine.id} value={cellLine.id}>
                            {cellLine.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div>
                    <label className="block text-sm font-medium mb-1">Incubator Location</label>
                    <div className="px-3 py-2 border rounded bg-gray-50 text-sm text-gray-700">
                      {incubatorName || incubatorId}
                    </div>
                  </div>
                  <p className="text-xs text-gray-500">
                    Plate wells are tracked for layout state and metadata only in this version.
                  </p>
                </>
              )}

              <div className="flex gap-2 justify-end">
                <button
                  onClick={() => setShowAddDialog(false)}
                  className="px-4 py-2 text-gray-600 border rounded hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  onClick={() => void handleCreateVessel()}
                  disabled={isCreating}
                  className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50"
                >
                  {isCreating ? "Creating..." : `Create ${newVesselType === "flask" ? "Flask" : "Plate"}`}
                </button>
              </div>
            </div>
            </div>
          </div>
        </div>
      )}

      {showBatchPassageDialog && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-40">
          <div className="bg-white rounded-lg p-6 max-w-sm w-full mx-4">
            <h3 className="text-lg font-semibold mb-4">Batch Passage</h3>
            <p className="text-sm text-gray-600 mb-4">
              Passage {selectedFlaskIds.size} selected flask(s)
            </p>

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
              {operatorInitials && (
                <div className="text-xs text-gray-500">Operator: {operatorInitials}</div>
              )}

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
