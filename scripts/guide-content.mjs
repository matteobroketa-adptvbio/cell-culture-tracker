export const GUIDE_WIDTH = 1920;
export const GUIDE_HEIGHT = 1080;
export const VIDEO_SECONDS_PER_SLIDE = 10;

export const GUIDE_SLIDES = [
  {
    id: "01",
    title: "1) Start With Structure",
    subtitle: "Create an incubator and at least one cell line",
    bullets: [
      "Open New Incubator and set location + temperature",
      "Use Manage Cell Lines to define growth thresholds",
      "Duplicate names are blocked to protect data quality",
    ],
    callout: "Goal: establish the lab context before any vessels are created",
    tips: ["New Incubator", "Manage Cell Lines", "Ctrl/Cmd+K"],
  },
  {
    id: "02",
    title: "2) Add Your Vessel",
    subtitle: "Choose Flask or Plate and capture key metadata",
    bullets: [
      "Flasks support T25, T75, and T150 formats",
      "Optional flask name keeps cards easy to scan",
      "Plates support 6/12/24/36/48/96-well templates",
    ],
    callout: "Goal: model real bench layout quickly and consistently",
    tips: ["New Vessel", "Flask Type", "Plate Template"],
  },
  {
    id: "03",
    title: "3) Record Operations",
    subtitle: "Capture measurements and passages with live updates",
    bullets: [
      "Cell density and total cell count update immediately",
      "Operator initials are stored for traceability",
      "Every event is timestamped and logged in audit history",
    ],
    callout: "Goal: maintain a reliable operational timeline",
    tips: ["Add Measurement", "Passage Flask", "Audit Trail"],
  },
  {
    id: "04",
    title: "4) Map Multi-Well Plates",
    subtitle: "Use the Plate Mapper to assign wells in bulk",
    bullets: [
      "Use rectangular lasso selection for fast groups",
      "Assign cell line, seeding density, notes, and color",
      "Filled wells display A1 labels and center content",
    ],
    callout: "Goal: track high-throughput layouts without flask clutter",
    tips: ["Plate Mapper", "Lasso Select", "Bulk Assign"],
  },
  {
    id: "05",
    title: "5) Organize The Grid",
    subtitle: "Keep flask cards focused, sortable, and actionable",
    bullets: [
      "Control-click to multi-select flasks and batch delete",
      "Drag cards to reorder and visually group workstreams",
      "Collapse side rows so the vessel grid stays central",
    ],
    callout: "Goal: improve speed and reduce UI noise during busy shifts",
    tips: ["Multi-Select", "Drag Reorder", "Collapse Rows"],
  },
  {
    id: "06",
    title: "6) Stay Audit-Ready",
    subtitle: "Use reminders and export tools for handoff and compliance",
    bullets: [
      "Schedule intervention reminders with optional notifications",
      "Export CSV, JSON backup, and PDF audit reports",
      "Use dark mode or command palette for faster operation",
    ],
    callout: "Goal: make daily execution, shift handover, and reporting simple",
    tips: ["Reminders", "Audit PDF", "Backup JSON"],
  },
];
