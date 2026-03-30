import { Fragment, MouseEvent, useEffect, useMemo, useRef, useState } from "react";
import { CellLine, Plate, PlateWell } from "../types";
import { buildWellKeys, getPlateDimensions } from "../lib/plates";

interface PlateMapperModalProps {
  plate: Plate;
  wells: PlateWell[];
  wellColorsByKey: Record<string, string>;
  cellLines: CellLine[];
  onClose: () => void;
  onApply: (
    wellKeys: string[],
    cellLineId?: string,
    seedingDensity?: number,
    notes?: string,
  ) => Promise<PlateWell[]>;
  onApplyColors: (wellKeys: string[], colorHex?: string) => void;
}

function hexToRgba(hex: string, alpha: number): string {
  const cleaned = hex.replace("#", "").trim();
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `rgba(37,99,235,${alpha})`;
  }
  const r = parseInt(cleaned.slice(0, 2), 16);
  const g = parseInt(cleaned.slice(2, 4), 16);
  const b = parseInt(cleaned.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export default function PlateMapperModal({
  plate,
  wells,
  wellColorsByKey,
  cellLines,
  onClose,
  onApply,
  onApplyColors,
}: PlateMapperModalProps) {
  const [localWells, setLocalWells] = useState<PlateWell[]>(wells);
  const [selectedWellKeys, setSelectedWellKeys] = useState<Set<string>>(new Set());
  const [isPainting, setIsPainting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [editorCellLineId, setEditorCellLineId] = useState("");
  const [editorSeedingDensity, setEditorSeedingDensity] = useState("");
  const [editorNotes, setEditorNotes] = useState("");
  const [editorColor, setEditorColor] = useState("#60a5fa");
  const selectionAnchorRef = useRef<string | null>(null);
  const selectionBaseRef = useRef<Set<string>>(new Set());
  const additiveSelectionRef = useRef(false);

  const { rows, cols } = getPlateDimensions(plate.format);
  const wellSizePx = useMemo(() => {
    if (plate.format >= 96) {
      return 52;
    }
    if (plate.format >= 48) {
      return 56;
    }
    if (plate.format >= 24) {
      return 60;
    }
    return 64;
  }, [plate.format]);
  const allWellKeys = useMemo(() => buildWellKeys(plate.format), [plate.format]);
  const rowLabels = useMemo(
    () => Array.from({ length: rows }, (_, index) => String.fromCharCode("A".charCodeAt(0) + index)),
    [rows],
  );
  const colLabels = useMemo(
    () => Array.from({ length: cols }, (_, index) => String(index + 1)),
    [cols],
  );
  const cellLineMap = useMemo(
    () => new Map(cellLines.map((line) => [line.id, line.name])),
    [cellLines],
  );
  const coordByWellKey = useMemo(() => {
    const map = new Map<string, { row: number; col: number }>();
    allWellKeys.forEach((wellKey, index) => {
      map.set(wellKey, { row: Math.floor(index / cols), col: index % cols });
    });
    return map;
  }, [allWellKeys, cols]);
  const wellByKey = useMemo(() => {
    const map = new Map<string, PlateWell>();
    for (const well of localWells) {
      map.set(well.wellKey.toUpperCase(), well);
    }
    return map;
  }, [localWells]);

  useEffect(() => {
    setLocalWells(wells);
  }, [wells]);

  useEffect(() => {
    if (!isPainting) {
      return;
    }
    const stopPainting = () => {
      setIsPainting(false);
      selectionAnchorRef.current = null;
      selectionBaseRef.current = new Set();
      additiveSelectionRef.current = false;
    };
    window.addEventListener("mouseup", stopPainting);
    return () => window.removeEventListener("mouseup", stopPainting);
  }, [isPainting]);

  useEffect(() => {
    if (selectedWellKeys.size !== 1) {
      return;
    }
    const singleSelected = Array.from(selectedWellKeys)[0];
    if (wellColorsByKey[singleSelected]) {
      setEditorColor(wellColorsByKey[singleSelected]);
    }
  }, [selectedWellKeys, wellColorsByKey]);

  const loadEditorFromWell = (wellKey: string) => {
    const existing = wellByKey.get(wellKey);
    setEditorCellLineId(existing?.cellLineId || "");
    setEditorSeedingDensity(
      Number.isFinite(existing?.seedingDensity) ? String(existing?.seedingDensity) : "",
    );
    setEditorNotes(existing?.notes || "");
  };

  const buildRectangularSelection = (anchorKey: string, targetKey: string): Set<string> => {
    const anchor = coordByWellKey.get(anchorKey);
    const target = coordByWellKey.get(targetKey);
    if (!anchor || !target) {
      return new Set([targetKey]);
    }
    const minRow = Math.min(anchor.row, target.row);
    const maxRow = Math.max(anchor.row, target.row);
    const minCol = Math.min(anchor.col, target.col);
    const maxCol = Math.max(anchor.col, target.col);
    const selected = new Set<string>();
    for (const [wellKey, coord] of coordByWellKey.entries()) {
      if (
        coord.row >= minRow &&
        coord.row <= maxRow &&
        coord.col >= minCol &&
        coord.col <= maxCol
      ) {
        selected.add(wellKey);
      }
    }
    return selected;
  };

  const applyRectangleSelection = (targetWellKey: string) => {
    const anchorKey = selectionAnchorRef.current;
    if (!anchorKey) {
      return;
    }
    const rectangularSelection = buildRectangularSelection(anchorKey, targetWellKey);
    if (!additiveSelectionRef.current) {
      setSelectedWellKeys(rectangularSelection);
      return;
    }
    const merged = new Set(selectionBaseRef.current);
    rectangularSelection.forEach((wellKey) => merged.add(wellKey));
    setSelectedWellKeys(merged);
  };

  const handlePaintStart = (
    event: MouseEvent<HTMLButtonElement>,
    wellKey: string,
  ) => {
    event.preventDefault();
    const additive = event.ctrlKey || event.metaKey || event.shiftKey;
    additiveSelectionRef.current = additive;
    selectionBaseRef.current = additive ? new Set(selectedWellKeys) : new Set();
    selectionAnchorRef.current = wellKey;
    setIsPainting(true);
    applyRectangleSelection(wellKey);
    loadEditorFromWell(wellKey);
    if (wellColorsByKey[wellKey]) {
      setEditorColor(wellColorsByKey[wellKey]);
    }
  };

  const handlePaintEnter = (wellKey: string) => {
    if (!isPainting) {
      return;
    }
    applyRectangleSelection(wellKey);
  };

  const applySelection = async (clearMode = false) => {
    if (selectedWellKeys.size === 0) {
      alert("Select one or more wells first");
      return;
    }

    const normalizedDensity = clearMode
      ? undefined
      : editorSeedingDensity.trim()
        ? parseFloat(editorSeedingDensity)
        : undefined;
    if (!clearMode && editorSeedingDensity.trim() && !Number.isFinite(normalizedDensity)) {
      alert("Seeding density must be a valid number");
      return;
    }

    try {
      setIsSaving(true);
      const updated = await onApply(
        Array.from(selectedWellKeys),
        clearMode ? undefined : editorCellLineId || undefined,
        normalizedDensity,
        clearMode ? undefined : editorNotes.trim() || undefined,
      );
      setLocalWells(updated);
    } catch (error) {
      console.error("Failed to update plate wells:", error);
      alert("Failed to update plate wells");
    } finally {
      setIsSaving(false);
    }
  };

  const applySelectedColor = (clear = false) => {
    if (selectedWellKeys.size === 0) {
      alert("Select one or more wells first");
      return;
    }
    onApplyColors(Array.from(selectedWellKeys), clear ? undefined : editorColor);
  };

  const getWellKey = (rowIndex: number, colIndex: number): string =>
    `${String.fromCharCode("A".charCodeAt(0) + rowIndex)}${colIndex + 1}`;

  return (
    <div className="fixed inset-0 z-50 bg-black bg-opacity-45 flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-6xl max-h-[94vh] rounded-lg border overflow-hidden flex flex-col">
        <div className="px-4 py-3 border-b flex items-center justify-between">
          <div>
            <h3 className="text-lg font-semibold">{plate.name}</h3>
            <p className="text-xs text-gray-500">
              Plate Mapper • {plate.format}-well • {rows}x{cols}
            </p>
          </div>
          <button onClick={onClose} className="px-3 py-1 text-sm border rounded hover:bg-gray-50">
            Close
          </button>
        </div>

        <div className="flex-1 overflow-hidden flex">
          <div className="flex-1 overflow-auto p-4">
            <div className="plate-mapper-grid-frame">
              <div
                className="plate-grid-layout"
                style={{ gridTemplateColumns: `26px repeat(${cols}, ${wellSizePx}px)` }}
              >
                <div className="plate-axis-corner" />
                {colLabels.map((label) => (
                  <div key={`col-${label}`} className="plate-axis-col">
                    {label}
                  </div>
                ))}

                {rowLabels.map((rowLabel, rowIndex) => (
                  <Fragment key={`row-${rowLabel}`}>
                    <div className="plate-axis-row">{rowLabel}</div>
                    {colLabels.map((_, colIndex) => {
                      const wellKey = getWellKey(rowIndex, colIndex);
                      const well = wellByKey.get(wellKey);
                      const filled = Boolean(
                        well && (well.cellLineId || well.seedingDensity !== undefined || well.notes),
                      );
                      const selected = selectedWellKeys.has(wellKey);
                      const assignedColor = wellColorsByKey[wellKey];
                      const cellLineName =
                        well?.cellLineId && cellLineMap.get(well.cellLineId)
                          ? cellLineMap.get(well.cellLineId)!
                          : "";
                      return (
                        <button
                          key={wellKey}
                          onMouseDown={(event) => handlePaintStart(event, wellKey)}
                          onMouseEnter={() => handlePaintEnter(wellKey)}
                          className={`plate-well ${filled ? "plate-well-filled" : "plate-well-empty"} ${
                            selected ? "plate-well-selected" : ""
                          }`}
                          title={wellKey}
                          style={
                            assignedColor
                              ? {
                                  borderColor: assignedColor,
                                  backgroundColor: hexToRgba(assignedColor, filled ? 0.28 : 0.2),
                                }
                              : undefined
                          }
                        >
                          <span className="plate-well-key">{wellKey}</span>
                          {cellLineName && (
                            <span className="plate-well-cell-line" title={cellLineName}>
                              {cellLineName}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </Fragment>
                ))}
              </div>
            </div>
          </div>

          <div className="w-80 border-l p-4 overflow-y-auto">
            <div className="mb-3">
              <div className="text-sm font-medium mb-1">Selected Wells</div>
              <div className="text-xs text-gray-500">
                {selectedWellKeys.size === 0
                  ? "None"
                  : `${selectedWellKeys.size} selected (${Array.from(selectedWellKeys)
                      .slice(0, 6)
                      .join(", ")}${selectedWellKeys.size > 6 ? ", ..." : ""})`}
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs text-gray-500 mb-1">Cell Line</label>
                <select
                  value={editorCellLineId}
                  onChange={(event) => setEditorCellLineId(event.target.value)}
                  className="w-full px-3 py-2 border rounded text-sm"
                >
                  <option value="">Unassigned</option>
                  {cellLines.map((line) => (
                    <option key={line.id} value={line.id}>
                      {line.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs text-gray-500 mb-1">Seeding Density</label>
                <input
                  type="number"
                  value={editorSeedingDensity}
                  onChange={(event) => setEditorSeedingDensity(event.target.value)}
                  className="w-full px-3 py-2 border rounded text-sm"
                  placeholder="cells/mL"
                />
              </div>

              <div>
                <label className="block text-xs text-gray-500 mb-1">Notes</label>
                <textarea
                  value={editorNotes}
                  onChange={(event) => setEditorNotes(event.target.value)}
                  rows={4}
                  className="w-full px-3 py-2 border rounded text-sm"
                  placeholder="Well notes"
                />
              </div>

              <div>
                <label className="block text-xs text-gray-500 mb-1">Well Color</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={editorColor}
                    onChange={(event) => setEditorColor(event.target.value)}
                    className="h-9 w-12 p-0 border rounded cursor-pointer"
                  />
                  <button
                    onClick={() => applySelectedColor(false)}
                    className="px-3 py-2 border rounded text-sm hover:bg-gray-50"
                  >
                    Apply Color
                  </button>
                  <button
                    onClick={() => applySelectedColor(true)}
                    className="px-3 py-2 border rounded text-sm hover:bg-gray-50"
                  >
                    Clear Color
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-2">
                <button
                  onClick={() => void applySelection(false)}
                  disabled={isSaving}
                  className="px-3 py-2 bg-blue-600 text-white rounded text-sm hover:bg-blue-700 disabled:opacity-50"
                >
                  {isSaving ? "Applying..." : "Apply to Selected"}
                </button>
                <button
                  onClick={() => void applySelection(true)}
                  disabled={isSaving}
                  className="px-3 py-2 border rounded text-sm hover:bg-gray-50 disabled:opacity-50"
                >
                  Clear Selected
                </button>
                <button
                  onClick={() => setSelectedWellKeys(new Set())}
                  className="px-3 py-2 border rounded text-sm hover:bg-gray-50"
                >
                  Clear Selection
                </button>
              </div>
              <p className="text-[11px] text-gray-500">
                Tip: click and drag from one well to another to select a rectangular block.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
