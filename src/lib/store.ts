import { create } from "zustand";
import { UIState } from "../types";

interface AppStore extends UIState {
  setSelectedIncubator: (id: string | null) => void;
  setSelectedFlask: (id: string | null) => void;
  toggleFlaskSelection: (id: string) => void;
  clearFlaskSelection: () => void;
  setShowFlaskDetails: (show: boolean) => void;
}

export const useAppStore = create<AppStore>((set) => ({
  selectedIncubatorId: null,
  selectedFlaskId: null,
  selectedFlaskIds: new Set(),
  showFlaskDetails: false,

  setSelectedIncubator: (id) =>
    set({ selectedIncubatorId: id, selectedFlaskId: null }),

  setSelectedFlask: (id) => set({ selectedFlaskId: id }),

  toggleFlaskSelection: (id) =>
    set((state) => {
      const newSet = new Set(state.selectedFlaskIds);
      if (newSet.has(id)) {
        newSet.delete(id);
      } else {
        newSet.add(id);
      }
      return { selectedFlaskIds: newSet };
    }),

  clearFlaskSelection: () => set({ selectedFlaskIds: new Set() }),

  setShowFlaskDetails: (show) => set({ showFlaskDetails: show }),
}));
