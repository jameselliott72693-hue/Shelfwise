import { itemById } from "../data/items.js";
import { townById } from "../data/towns.js";

export const STORAGE_KEY = "shelfwise.v1";
export const SCHEMA_VERSION = 2;
const SESSION_KEY = "shelfwise.session";

/** Random per-phone id so the community pool can ignore a double tap without merging two shoppers. */
export function deviceSession() {
  try {
    const existing = localStorage.getItem(SESSION_KEY);
    if (existing && /^[a-zA-Z0-9]{16,64}$/.test(existing)) return existing;
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    const id = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    localStorage.setItem(SESSION_KEY, id);
    return id;
  } catch {
    return "";
  }
}

const TIERS = new Set(["store", "name", "premium"]);
export const LIST_LIMIT = 80;
const PRIORITIES = new Set(["price", "balanced", "quality"]);
const TIPS = new Set(["none", "flat5", "pct10"]);
const SHOP_MODES = new Set(["instore", "curbside", "delivery"]);
const MEAL_IDS = new Set(["sandwiches", "tacos", "pasta", "sheetpan", "breakfast", "burgers"]);
const LOYALTY_IDS = ["foodlion", "harristeeter", "lowes", "target", "lidl", "publix"];
const MEMBER_IDS = ["walmartPlus", "instacartPlus", "dashPass", "uberOne", "shipt", "lowesToGo"];

export function defaultState() {
  return {
    townId: "summerfield",
    geo: null,
    priority: "balanced",
    weeklyAds: true,
    loyalty: { foodlion: true, harristeeter: true, lowes: true, target: true, lidl: true, publix: true },
    cart: [],
    shopStoreId: null,
    lines: [],
    overrides: {},
    drive: { mode: "mpg", mpg: 26, gasPrice: 3.609, roadFactor: 1.3, perMile: 0.139, pumpPrice: null },
    receipts: {},
    communityRows: [],
    liveGas: null,
    installDismissed: false,
    budgetOn: false,
    budgetCap: 150,
    shopMode: "instore",
    timeValue: 12,
    splitMinSave: 8,
    mealIds: [],
    householdCode: "",
    tip: "none",
    memberships: {
      walmartPlus: false,
      instacartPlus: false,
      dashPass: false,
      uberOne: false,
      shipt: false,
      lowesToGo: false,
    },
    selectedStoreId: null,
    catalogQuery: "",
    catalogAisle: "",
    catalogBrand: "",
    editorStoreId: null,
    editorAll: false,
    geoError: "",
    watch: [],
  };
}

function copyLines(lines) {
  return (Array.isArray(lines) ? lines : []).map((line) => ({
    itemId: line.itemId,
    qty: line.qty,
    tier: line.tier,
    ...(line.have ? { have: true } : {}),
  }));
}

/** Add a catalog line, or bump quantity when that item and tier are already listed. */
export function addLine(lines, itemId, tier) {
  const next = copyLines(lines);
  if (!itemById[itemId] || !TIERS.has(tier)) return { lines: next, added: false, reason: "invalid" };
  const existing = next.find((line) => line.itemId === itemId && line.tier === tier);
  if (existing) {
    if (existing.qty >= 99) return { lines: next, added: false, reason: "qty" };
    existing.qty += 1;
    return { lines: next, added: true, reason: "qty" };
  }
  if (next.length >= LIST_LIMIT) return { lines: next, added: false, reason: "limit" };
  next.push({ itemId, qty: 1, tier });
  return { lines: next, added: true, reason: "new" };
}

/** Change one line's tier. A line already at that tier absorbs the quantity. */
export function setLineTier(lines, index, tier) {
  const next = copyLines(lines);
  const line = next[index];
  if (!line || !TIERS.has(tier)) return next;
  if (line.tier === tier) return next;
  const other = next.findIndex((entry, i) => i !== index && entry.itemId === line.itemId && entry.tier === tier);
  if (other === -1) {
    line.tier = tier;
    return next;
  }
  next[other] = { ...next[other], qty: Math.min(99, next[other].qty + line.qty) };
  next.splice(index, 1);
  return next;
}

/** Move missing name or premium lines to store brand, merging with a line already there. */
export function useStoreBrand(lines, missing) {
  let next = copyLines(lines);
  for (const row of missing || []) {
    const index = next.findIndex((line) => line.itemId === row?.itemId && line.tier === row?.tier);
    if (index < 0 || row.tier === "store") continue;
    next = setLineTier(next, index, "store");
  }
  return next;
}

function cleanLines(lines) {
  if (!Array.isArray(lines)) return null;
  if (!lines.length) return [];
  const next = [];
  for (const line of lines.slice(0, LIST_LIMIT)) {
    const itemId = line?.itemId || line?.[0];
    const qty = Number(line?.qty ?? line?.[1]);
    const tier = line?.tier || line?.[2];
    if (!itemById[itemId] || !TIERS.has(tier)) continue;
    const safeQty = Number.isFinite(qty) ? Math.min(99, Math.max(1, Math.round(qty))) : 1;
    const have = line?.have === true || line?.[3] === 1 || line?.[3] === true;
    next.push({ itemId, qty: safeQty, tier, ...(have ? { have: true } : {}) });
  }
  return next.length ? next : null;
}

const LEGACY_GAS = 4.11;

function cleanPump(raw) {
  if (raw?.drive && Object.prototype.hasOwnProperty.call(raw.drive, "pumpPrice")) {
    return pumpNumber(raw.drive.pumpPrice);
  }
  const legacy = Number(raw?.drive?.gasPrice);
  if (Number.isFinite(legacy) && Math.abs(legacy - LEGACY_GAS) > 0.001) return pumpNumber(legacy);
  return null;
}

function pumpNumber(value) {
  if (value == null || value === "") return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || number > 20) return null;
  return Math.round(number * 1000) / 1000;
}

function cleanReceipts(raw) {
  const receipts = {};
  if (!raw || typeof raw !== "object") return receipts;
  for (const [storeId, items] of Object.entries(raw)) {
    if (!items || typeof items !== "object") continue;
    for (const [itemId, tiers] of Object.entries(items)) {
      if (!itemById[itemId] || !tiers || typeof tiers !== "object") continue;
      for (const [tier, value] of Object.entries(tiers)) {
        if (!TIERS.has(tier) || !value || typeof value !== "object") continue;
        const price = Number(value.price);
        const date = String(value.date || "");
        if (!Number.isFinite(price) || price < 0 || price > 500) continue;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
        receipts[storeId] ||= {};
        receipts[storeId][itemId] ||= {};
        receipts[storeId][itemId][tier] = { price: Math.round(price * 100) / 100, date };
      }
    }
  }
  return receipts;
}

function cleanCommunity(raw) {
  if (!Array.isArray(raw)) return [];
  const rows = [];
  for (const row of raw.slice(0, 2000)) {
    const price = Number(row?.price);
    const n = Number(row?.n);
    const asOf = String(row?.asOf || "");
    const tier = row?.tier;
    if (!row?.storeId || !itemById[row?.itemId] || !TIERS.has(tier)) continue;
    if (!Number.isFinite(price) || price < 0.01 || price > 500) continue;
    if (!Number.isFinite(n) || n < 1) continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf)) continue;
    rows.push({
      storeId: String(row.storeId),
      itemId: row.itemId,
      tier,
      town: row.town ? String(row.town) : null,
      price: Math.round(price * 100) / 100,
      n: Math.round(n),
      asOf,
    });
  }
  return rows;
}

function cleanLiveGas(raw) {
  const price = Number(raw?.price);
  const period = String(raw?.period || "");
  if (!Number.isFinite(price) || price <= 0 || price > 20) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(period)) return null;
  return {
    price: Math.round(price * 1000) / 1000,
    period,
    label: typeof raw.label === "string" ? raw.label.slice(0, 80) : "",
    region: typeof raw.region === "string" ? raw.region.slice(0, 80) : "",
    product: typeof raw.product === "string" ? raw.product.slice(0, 80) : "",
    sourceName: typeof raw.sourceName === "string" ? raw.sourceName.slice(0, 120) : "",
    sourceUrl: typeof raw.sourceUrl === "string" ? raw.sourceUrl.slice(0, 300) : "",
    series: typeof raw.series === "string" ? raw.series.slice(0, 40) : "",
    fetchedAt: typeof raw.fetchedAt === "string" ? raw.fetchedAt.slice(0, 40) : "",
    stale: Boolean(raw.stale),
  };
}

const WATCH_SOURCES = new Set(["yours", "receipt", "community", "ad", "estimate", "card", "deal", "bogo", ""]);

function isoOrEmpty(value) {
  const text = String(value || "");
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : "";
}

function moneyOrNull(value) {
  if (value == null || value === "") return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || number > 500) return null;
  return Math.round(number * 100) / 100;
}

function cleanId(value) {
  return typeof value === "string" ? value.slice(0, 40) : "";
}

export function cleanWatch(raw) {
  if (!Array.isArray(raw)) return [];
  const rows = [];
  const seen = new Set();
  for (const row of raw.slice(0, 40)) {
    const itemId = row?.itemId;
    const tier = row?.tier;
    if (!itemById[itemId] || !TIERS.has(tier)) continue;
    const key = `${itemId}:${tier}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const source = WATCH_SOURCES.has(row?.sourceAtStar) ? row.sourceAtStar : "";
    rows.push({
      itemId,
      tier,
      starredAt: isoOrEmpty(row?.starredAt),
      priceAtStar: moneyOrNull(row?.priceAtStar),
      storeAtStar: cleanId(row?.storeAtStar),
      sourceAtStar: source,
      asOfAtStar: isoOrEmpty(row?.asOfAtStar),
      lastSeenPrice: moneyOrNull(row?.lastSeenPrice),
      lastSeenStore: cleanId(row?.lastSeenStore),
    });
  }
  return rows;
}

function cleanOverrides(raw) {
  const overrides = {};
  if (!raw || typeof raw !== "object") return overrides;
  for (const [storeId, items] of Object.entries(raw)) {
    if (!items || typeof items !== "object") continue;
    for (const [itemId, tiers] of Object.entries(items)) {
      if (!itemById[itemId] || !tiers || typeof tiers !== "object") continue;
      for (const [tier, value] of Object.entries(tiers)) {
        if (!TIERS.has(tier)) continue;
        const number = Number(value);
        if (!Number.isFinite(number) || number < 0 || number > 500) continue;
        overrides[storeId] ||= {};
        overrides[storeId][itemId] ||= {};
        overrides[storeId][itemId][tier] = Math.round(number * 100) / 100;
      }
    }
  }
  return overrides;
}

export function sanitizeState(raw) {
  const base = defaultState();
  if (!raw || typeof raw !== "object") return base;
  const lines = cleanLines(raw.lines);
  return {
    ...base,
    townId: townById[raw.townId] ? raw.townId : base.townId,
    geo: raw.geo && Number.isFinite(Number(raw.geo.lat)) && Number.isFinite(Number(raw.geo.lng))
      ? { lat: Number(raw.geo.lat), lng: Number(raw.geo.lng) }
      : null,
    priority: PRIORITIES.has(raw.priority) ? raw.priority : base.priority,
    weeklyAds: raw.weeklyAds !== false,
    loyalty: Object.fromEntries(LOYALTY_IDS.map((id) => [id, raw.loyalty?.[id] !== false])),
    lines: lines == null ? base.lines : lines,
    overrides: cleanOverrides(raw.overrides),
    drive: {
      mode: raw.drive?.mode === "perMile" ? "perMile" : "mpg",
      mpg: numberOr(raw.drive?.mpg, 26),
      gasPrice: numberOr(raw.drive?.gasPrice, 3.609),
      roadFactor: numberOr(raw.drive?.roadFactor, 1.3),
      perMile: numberOr(raw.drive?.perMile, 0.139),
      pumpPrice: cleanPump(raw),
    },
    receipts: cleanReceipts(raw.receipts),
    communityRows: cleanCommunity(raw.communityRows),
    liveGas: cleanLiveGas(raw.liveGas),
    installDismissed: Boolean(raw.installDismissed),
    budgetOn: raw.budgetOn === true,
    budgetCap: cleanBudget(raw.budgetCap),
    shopMode: SHOP_MODES.has(raw.shopMode) ? raw.shopMode : base.shopMode,
    timeValue: cleanTimeValue(raw.timeValue),
    splitMinSave: cleanSplitMin(raw.splitMinSave),
    mealIds: cleanMealIds(raw.mealIds),
    householdCode: cleanHouseholdCode(raw.householdCode),
    tip: TIPS.has(raw.tip) ? raw.tip : "none",
    memberships: Object.fromEntries(MEMBER_IDS.map((id) => [id, Boolean(raw.memberships?.[id])])),
    selectedStoreId: typeof raw.selectedStoreId === "string" ? raw.selectedStoreId : null,
    editorStoreId: typeof raw.editorStoreId === "string" ? raw.editorStoreId : null,
    editorAll: Boolean(raw.editorAll),
    watch: cleanWatch(raw.watch),
    cart: cleanCart(raw.cart),
    shopStoreId: typeof raw.shopStoreId === "string" ? raw.shopStoreId : null,
  };
}

function cleanCart(raw) {
  if (!Array.isArray(raw)) return [];
  const keys = [];
  const seen = new Set();
  for (const value of raw.slice(0, LIST_LIMIT)) {
    const [itemId, tier] = String(value || "").split(":");
    const key = `${itemId}:${tier}`;
    if (!itemById[itemId] || !TIERS.has(tier) || seen.has(key)) continue;
    seen.add(key);
    keys.push(key);
  }
  return keys;
}

export function exportBackup(state) {
  const clean = sanitizeState(state);
  return {
    schema: SCHEMA_VERSION,
    app: "shelfwise",
    watch: clean.watch,
    receipts: clean.receipts,
    overrides: clean.overrides,
    preferences: {
      townId: clean.townId,
      priority: clean.priority,
      weeklyAds: clean.weeklyAds,
      loyalty: clean.loyalty,
      budgetOn: clean.budgetOn,
      budgetCap: clean.budgetCap,
      shopMode: clean.shopMode,
      timeValue: clean.timeValue,
      splitMinSave: clean.splitMinSave,
      mealIds: clean.mealIds,
      drive: clean.drive,
      tip: clean.tip,
      memberships: clean.memberships,
      lines: clean.lines,
    },
  };
}

export function importBackup(raw) {
  if (!raw || raw.app !== "shelfwise") return null;
  if (raw.schema !== 1 && raw.schema !== SCHEMA_VERSION) return null;
  const prefs = raw.preferences && typeof raw.preferences === "object" ? raw.preferences : {};
  return sanitizeState({
    ...prefs,
    watch: raw.watch,
    receipts: raw.receipts,
    overrides: raw.overrides,
  });
}

function cleanBudget(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0 || number > 2000) return 150;
  return Math.round(number * 100) / 100;
}

function cleanTimeValue(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || number > 80) return 12;
  return Math.round(number * 100) / 100;
}

function cleanSplitMin(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || number > 200) return 8;
  return Math.round(number * 100) / 100;
}

function cleanMealIds(raw) {
  if (!Array.isArray(raw)) return [];
  const ids = [];
  for (const id of raw) {
    if (!MEAL_IDS.has(id) || ids.includes(id)) continue;
    ids.push(id);
  }
  return ids;
}

function cleanHouseholdCode(value) {
  const code = String(value || "").trim().toUpperCase();
  return /^[A-Z0-9]{6,10}$/.test(code) ? code : "";
}

function numberOr(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    return sanitizeState(JSON.parse(raw));
  } catch {
    return defaultState();
  }
}

export function saveState(state) {
  const payload = {
    townId: state.townId,
    geo: state.geo,
    priority: state.priority,
    weeklyAds: state.weeklyAds,
    loyalty: state.loyalty,
    lines: state.lines,
    overrides: state.overrides,
    drive: state.drive,
    receipts: state.receipts,
    communityRows: state.communityRows,
    liveGas: state.liveGas,
    installDismissed: Boolean(state.installDismissed),
    budgetOn: state.budgetOn === true,
    budgetCap: cleanBudget(state.budgetCap),
    shopMode: SHOP_MODES.has(state.shopMode) ? state.shopMode : "instore",
    timeValue: cleanTimeValue(state.timeValue),
    splitMinSave: cleanSplitMin(state.splitMinSave),
    mealIds: cleanMealIds(state.mealIds),
    householdCode: cleanHouseholdCode(state.householdCode),
    tip: state.tip,
    memberships: state.memberships,
    selectedStoreId: state.selectedStoreId,
    editorStoreId: state.editorStoreId,
    editorAll: state.editorAll,
    watch: cleanWatch(state.watch),
    cart: cleanCart(state.cart),
    shopStoreId: typeof state.shopStoreId === "string" ? state.shopStoreId : null,
    schema: SCHEMA_VERSION,
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
}

export function encodeShare(state) {
  const payload = {
    v: 2,
    town: state.townId,
    geo: state.geo ? { lat: Math.round(state.geo.lat * 1000) / 1000, lng: Math.round(state.geo.lng * 1000) / 1000 } : null,
    priority: state.priority,
    ads: state.weeklyAds ? 1 : 0,
    cards: state.loyalty,
    drive: state.drive,
    tip: state.tip,
    members: state.memberships,
    budget: state.budgetOn ? Math.round(Number(state.budgetCap) * 100) / 100 : 0,
    lines: state.lines.map((line) => (
      line.have ? [line.itemId, line.qty, line.tier, 1] : [line.itemId, line.qty, line.tier]
    )),
  };
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function decodeShare(hash) {
  const raw = hash.startsWith("#s=") ? hash.slice(3) : "";
  if (!raw || raw.length > 8000) return null;
  try {
    const pad = raw.length % 4 === 0 ? "" : "=".repeat(4 - (raw.length % 4));
    const padded = raw.replace(/-/g, "+").replace(/_/g, "/") + pad;
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const data = JSON.parse(new TextDecoder().decode(bytes));
    if (data?.v !== 1 && data?.v !== 2) return null;
    return sanitizeState({
      townId: data.town,
      geo: data.geo,
      priority: data.priority,
      weeklyAds: data.ads !== 0,
      loyalty: data.cards,
      lines: data.lines,
      drive: data.drive,
      tip: data.tip,
      memberships: data.members,
      budgetOn: Number(data.budget) > 0,
      budgetCap: Number(data.budget) > 0 ? Number(data.budget) : 150,
    });
  } catch {
    return null;
  }
}
