import { CellLine, Plate } from "../types";

interface PlateItemProps {
  plate: Plate;
  primaryCellLine: CellLine | null;
  filledWells: number;
  totalWells: number;
  onOpen: () => void;
  onDelete: () => void;
}

export default function PlateItem({
  plate,
  primaryCellLine,
  filledWells,
  totalWells,
  onOpen,
  onDelete,
}: PlateItemProps) {
  return (
    <div className="plate-item">
      <div className="plate-item-header">
        <div>
          <div className="plate-item-title">{plate.name}</div>
          <div className="plate-item-subtitle">
            {plate.format}-well • {plate.isMixed ? "Mixed" : primaryCellLine?.name || "Primary"}
          </div>
        </div>
        <button
          onClick={(event) => {
            event.stopPropagation();
            onDelete();
          }}
          className="px-2 py-1 text-xs border border-red-300 text-red-700 rounded hover:bg-red-50"
        >
          Delete
        </button>
      </div>

      <button onClick={onOpen} className="plate-item-body" title="Open plate mapper">
        <div className="plate-item-grid-preview">
          <div className="plate-item-grid-fill" style={{ width: `${(filledWells / Math.max(totalWells, 1)) * 100}%` }} />
        </div>
        <div className="plate-item-meta">
          Filled wells: {filledWells}/{totalWells}
        </div>
        <div className="plate-item-meta">Updated: {new Date(plate.updatedAt).toLocaleString()}</div>
      </button>
    </div>
  );
}
