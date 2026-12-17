import { items, itemById, filterCatalog } from "../data/items.js";
import { chainById } from "../data/stores.js";
import { round2 } from "./pool.js";

const STORE_PATTERNS = [
  [/harris\s*teeter/i, "harristeeter"],
  [/food\s*lion/i, "foodlion"],
  [/lowe'?s\s*foods/i, "lowes"],
  [/wal[\s-]*mart/i, "walmart"],
  [/\btarget\b/i, "target"],
  [/\bpublix\b/i, "publix"],
  [/\baldi\b/i, "aldi"],
  [/\blidl\b/i, "lidl"],
];

const MONTHS = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

const STOP = new Set(["with", "from", "pack", "size", "count", "large", "whole", "plain", "salted", "ground", "fresh"]);
const NICKNAMES = { coke: "coca cola", dukes: "duke s" };

function normalize(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
}

function containsPhrase(haystack, phrase) {
  if (!phrase) return false;
  return ` ${haystack} `.includes(` ${phrase} `);
}

function tierForPhrase(entry, phrase) {
  const name = normalize(entry.brands?.name);
  const premium = normalize(entry.brands?.premium);
  if (NICKNAMES[phrase] && name && (name === NICKNAMES[phrase] || phrase.includes(name))) return "name";
  if (name && (phrase === name || phrase.includes(name))) return "name";
  if (premium && (phrase === premium || phrase.includes(premium))) return "premium";
  if (phrase.includes("organic") && entry.premiumBase != null) return "premium";
  return "store";
}

const claimedTokens = new Set();

function aliasesFor(entry) {
  const found = [];
  const add = (text, weight, full = false) => {
    const phrase = normalize(text);
    if (phrase.length < 3) return;
    found.push({ phrase, weight, tier: tierForPhrase(entry, phrase), full });
  };
  add(entry.name, 4, true);
  add(entry.brands?.name, 8);
  add(entry.brands?.premium, 8);
  for (const tag of entry.tags || []) add(tag, 8);
  for (const brand of Object.values(entry.storeBrands || {})) add(brand, 8);
  const tokens = normalize(entry.name).split(" ").filter((token) => token.length >= 4 && !STOP.has(token));
  // The first staple to use a noun keeps the short alias. Later items still
  // match their full name, so "store bread" stays sandwich bread and
  // "garlic bread" can be its own row.
  for (const token of tokens) {
    if (claimedTokens.has(token)) continue;
    claimedTokens.add(token);
    found.push({ phrase: token, weight: 4, tier: "store" });
  }
  return found;
}

const ALIASES = items.flatMap((entry) => aliasesFor(entry).map((alias) => ({ ...alias, itemId: entry.id })));

function uniqueCandidates(rows) {
  const seen = new Set();
  const out = [];
  for (const row of rows) {
    if (!row || seen.has(row.itemId) || !itemById[row.itemId]) continue;
    seen.add(row.itemId);
    out.push({ itemId: row.itemId, tier: row.tier, name: itemById[row.itemId].name });
    if (out.length >= 6) break;
  }
  return out;
}

function rankLabel(label) {
  const haystack = normalize(label);
  if (!haystack) return [];
  const scores = new Map();
  for (const alias of ALIASES) {
    if (!containsPhrase(haystack, alias.phrase)) continue;
    const current = scores.get(alias.itemId) || { score: 0, tier: "store", tierWeight: 0, full: false, nameLength: 0 };
    current.score += alias.weight + Math.min(alias.phrase.length, 20) / 10;
    if (alias.full) {
      current.full = true;
      if (alias.phrase.length > current.nameLength) current.nameLength = alias.phrase.length;
    }
    if (alias.weight > current.tierWeight && alias.tier !== "store") {
      current.tier = alias.tier;
      current.tierWeight = alias.weight;
    }
    scores.set(alias.itemId, current);
  }
  const ranked = [];
  for (const [itemId, info] of scores) ranked.push({ itemId, ...info });
  ranked.sort((a, b) => b.score - a.score);
  return ranked;
}

/** Clear match, or candidates when two products share the line (Campbell's, Quaker). */
export function explainMatch(label) {
  const ranked = rankLabel(label);
  const best = ranked[0];
  if (!best || best.score < 4 || !itemById[best.itemId]) {
    return { itemId: "", tier: "store", candidates: [] };
  }
  const fulls = ranked.filter((row) => row.full);
  if (fulls.length) {
    fulls.sort((a, b) => b.nameLength - a.nameLength || b.score - a.score);
    const winner = fulls[0];
    const next = fulls[1];
    if (next && next.nameLength === winner.nameLength && winner.score < next.score + 3) {
      const close = fulls.filter((row) => row.nameLength === winner.nameLength && row.score + 3 > winner.score);
      return { itemId: "", tier: "store", candidates: uniqueCandidates(close.length ? close : fulls) };
    }
    return { itemId: winner.itemId, tier: winner.tier, candidates: [] };
  }
  const second = ranked[1];
  if (second && best.score < second.score + 3) {
    const close = ranked.filter((row) => row.score + 3 > best.score);
    return { itemId: "", tier: "store", candidates: uniqueCandidates(close) };
  }
  return { itemId: best.itemId, tier: best.tier, candidates: [] };
}

export function matchItem(label) {
  const found = explainMatch(label);
  if (!found.itemId) return null;
  return { itemId: found.itemId, tier: found.tier };
}

function tierForQuery(entry, query) {
  const q = normalize(query);
  const name = normalize(entry.brands?.name);
  const premium = normalize(entry.brands?.premium);
  if (name && (q === name || q.includes(name))) return "name";
  if (premium && (q === premium || q.includes(premium))) return "premium";
  for (const tag of entry.tags || []) {
    const phrase = normalize(tag);
    if (phrase && (q === phrase || q.includes(phrase))) {
      if (name && phrase === name) return "name";
      if (premium && phrase === premium) return "premium";
    }
  }
  return "store";
}

/** Phone typeahead. Empty until two characters, and never the whole catalog. */
export function suggestItems(query, limit = 8) {
  const q = String(query || "").trim();
  if (q.length < 2) return [];
  const cap = Math.max(1, Math.min(12, Number(limit) || 8));
  return filterCatalog({ query: q }).slice(0, cap).map((entry) => ({
    itemId: entry.id,
    name: entry.name,
    aisle: entry.aisle,
    size: entry.size,
    tier: tierForQuery(entry, q),
  }));
}

export function detectStore(text) {
  for (const [pattern, id] of STORE_PATTERNS) {
    if (pattern.test(text) && chainById[id]) return id;
  }
  return "";
}

export function detectDate(text) {
  const iso = String(text || "").match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const slash = String(text || "").match(/\b(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/);
  if (slash) {
    let year = Number(slash[3]);
    if (year < 100) year += 2000;
    const month = Number(slash[1]);
    const day = Number(slash[2]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }
  const named = String(text || "").match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2}),?\s+(20\d{2})\b/i);
  if (named) {
    const month = MONTHS[named[1].slice(0, 3).toLowerCase()];
    const day = Number(named[2]);
    if (month && day >= 1 && day <= 31) {
      return `${named[3]}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }
  return "";
}

function isSkipLine(line) {
  const padded = ` ${normalize(line)} `;
  return /\b(subtotal|total|tax|change|visa|mastercard|debit|credit|cash|payment|balance|tender|coupon|savings|discount|survey|approved|cashier|auth|invoice)\b/.test(padded);
}

export function parsePriceLine(line) {
  const cleaned = String(line || "").replace(/[|$]/g, " ").replace(/\s+/g, " ").trim();
  const leading = cleaned.match(/^(\d+)\s*@\s*(\d+\.\d{2})\s+(.+)$/);
  if (leading && leading[3].trim().length >= 2) {
    return { label: leading[3].trim(), price: round2(Number(leading[2])) };
  }
  const each = cleaned.match(/^(.*?)\s(\d+)\s*@\s*(\d+\.\d{2})\s*$/);
  if (each && each[1].trim().length >= 2) {
    return { label: each[1].trim(), price: round2(Number(each[3])) };
  }
  const tail = cleaned.match(/^(.*\D)\s+(\d+\.\d{2})\s*[A-Za-z]?$/);
  if (!tail) return null;
  const label = tail[1].replace(/\s+[xX*]\s*$/, "").trim();
  if (label.length < 2) return null;
  return { label, price: round2(Number(tail[2])) };
}

export function parseReceiptText(text) {
  const raw = String(text || "");
  const rows = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || isSkipLine(trimmed)) continue;
    const priced = parsePriceLine(trimmed);
    if (!priced) continue;
    const match = explainMatch(priced.label);
    rows.push({
      raw: trimmed,
      label: priced.label,
      price: priced.price,
      itemId: match.itemId,
      tier: match.tier || "store",
      include: Boolean(match.itemId),
      candidates: match.candidates,
    });
  }
  return {
    storeId: detectStore(raw),
    date: detectDate(raw),
    rows,
  };
}
