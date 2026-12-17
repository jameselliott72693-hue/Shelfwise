/** Which section is open, and which disclosures the shopper left open. Not part of the share link. */

export const UI_KEY = "shelfwise.ui";

export const PANELS = [
  { id: "rank", label: "Rank", title: "Store ranking" },
  { id: "list", label: "List", title: "My list" },
  { id: "stores", label: "Stores", title: "Stores and prices" },
  { id: "trip", label: "Trip", title: "In-store shopping" },
  { id: "scan", label: "Scan", title: "Receipts" },
  { id: "more", label: "More", title: "Settings" },
];

const PANEL_IDS = new Set(PANELS.map((panel) => panel.id));
const OPEN_KEY = /^[a-z][a-z0-9:-]{0,40}$/i;

export function defaultUi() {
  return { panel: "rank", rankAll: false, open: {}, snapOnly: false };
}

export function sanitizeUi(raw) {
  const base = defaultUi();
  if (!raw || typeof raw !== "object") return base;
  const open = {};
  if (raw.open && typeof raw.open === "object" && !Array.isArray(raw.open)) {
    for (const [key, value] of Object.entries(raw.open)) {
      if (!OPEN_KEY.test(key) || typeof value !== "boolean") continue;
      open[key] = value;
      if (Object.keys(open).length >= 80) break;
    }
  }
  return {
    panel: PANEL_IDS.has(raw.panel) ? raw.panel : base.panel,
    rankAll: raw.rankAll === true,
    open,
    snapOnly: raw.snapOnly === true,
  };
}

export function loadUi() {
  try {
    const raw = localStorage.getItem(UI_KEY);
    if (!raw) return defaultUi();
    return sanitizeUi(JSON.parse(raw));
  } catch {
    return defaultUi();
  }
}

export function saveUi(ui) {
  const clean = sanitizeUi(ui);
  try {
    localStorage.setItem(UI_KEY, JSON.stringify(clean));
  } catch {
    /* Private mode can refuse storage. The in-memory choice still lasts for this visit. */
  }
  return clean;
}
