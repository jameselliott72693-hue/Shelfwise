import { brandLabel, packageSize, itemById } from "../data/items.js";
import { PRICE_AS_OF_LABEL } from "../data/prices.js";
import { ageDays } from "./pool.js";

export const STALE_DAYS = 14;

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const SOURCE_NAME = {
  yours: "Typed",
  receipt: "Receipt",
  community: "Community",
  ad: "Weekly ad",
  estimate: "Estimate",
  card: "Card −5%",
  deal: "Member price",
  bogo: "BOGO",
};

export function money(value, digits = 2) {
  if (value == null || Number.isNaN(value)) return "—";
  const sign = value < 0 ? "−" : "";
  return `${sign}$${Math.abs(value).toFixed(digits)}`;
}

export function miles(value) {
  return (Math.round(value * 10) / 10).toFixed(1);
}

export function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[char]));
}

export function sourceLabel(source) {
  if (source === "ad") return "Ad estimate";
  if (source === "card") return "Card −5%";
  if (source === "deal") return "Member price";
  if (source === "bogo") return "BOGO";
  if (source === "yours") return "Your price";
  if (source === "receipt") return "Your receipt";
  if (source === "community") return "Community";
  return "Estimate";
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function prettyDate(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
  if (!match) return "";
  const month = MONTHS[Number(match[2]) - 1];
  if (!month) return "";
  return `${month} ${Number(match[3])}, ${match[1]}`;
}

/** Short calendar date. A different year keeps the year so it is not implied. */
export function shortDate(iso, today) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
  if (!match) return "";
  const month = SHORT_MONTHS[Number(match[2]) - 1];
  if (!month) return "";
  const day = Number(match[3]);
  const todayYear = /^(\d{4})-/.exec(String(today || ""));
  if (!todayYear || todayYear[1] !== match[1]) return `${month} ${day}, ${match[1]}`;
  return `${month} ${day}`;
}

/**
 * How old a price is. Within 14 days uses a relative phrase.
 * Older than that uses a short date. A missing or invalid date stays "no date".
 */
export function agePhrase(iso, today) {
  const age = ageDays(iso, today);
  if (age == null) return "";
  if (age === 0) return "today";
  if (age === 1) return "1 day ago";
  if (age > 1 && age <= STALE_DAYS) return `${age} days ago`;
  return shortDate(iso, today);
}

export function priceAge(source, asOf, today) {
  const name = SOURCE_NAME[source] || "Price";
  const age = ageDays(asOf, today);
  if (age == null) return { text: `${name} · no date`, tone: "unknown", age: null, stale: false };
  const stale = age > STALE_DAYS;
  return {
    text: `${name} · ${agePhrase(asOf, today)}`,
    tone: stale ? "stale" : "fresh",
    age,
    stale,
  };
}

/**
 * One line for a store total. Uses only dates already on the rows.
 * Majority of lines share a date: "Prices mostly from Oct 18".
 * Every line shares it: "Prices from Oct 18".
 */
export function priceAgeSummary(rows, today) {
  const list = Array.isArray(rows) ? rows : [];
  if (!list.length) return { text: "No prices on this list", tone: "unknown", asOf: null, age: null };
  const counts = new Map();
  for (const row of list) {
    const asOf = row?.asOf;
    if (ageDays(asOf, today) == null) continue;
    counts.set(asOf, (counts.get(asOf) || 0) + 1);
  }
  if (!counts.size) return { text: "Prices have no date", tone: "unknown", asOf: null, age: null };
  let bestDate = null;
  let bestN = 0;
  for (const [date, n] of counts) {
    if (n > bestN || (n === bestN && date > bestDate)) {
      bestDate = date;
      bestN = n;
    }
  }
  const when = shortDate(bestDate, today);
  const age = ageDays(bestDate, today);
  let text;
  if (bestN === list.length) text = `Prices from ${when}`;
  else if (bestN * 2 > list.length) text = `Prices mostly from ${when}`;
  else if (counts.size === 1) text = `Some prices from ${when}`;
  else text = "Prices from several dates";
  const tone = text === "Prices from several dates" ? "unknown" : (age > STALE_DAYS ? "stale" : "fresh");
  return { text, tone, asOf: bestDate, age };
}

export function sourceDetail(source, asOf, n) {
  const label = sourceLabel(source);
  if (source === "community") {
    const count = n ? `${n} report${n === 1 ? "" : "s"}` : "";
    return [label, count, asOf ? prettyDate(asOf) : ""].filter(Boolean).join(" · ");
  }
  if (source === "receipt") return asOf ? `${label} · ${prettyDate(asOf)}` : label;
  if (source === "yours") return label;
  const dated = asOf ? prettyDate(asOf) : "";
  if (dated) return `${label} · ${dated}`;
  if (source === "ad" || source === "estimate" || source === "card") return `${label} · ${PRICE_AS_OF_LABEL}`;
  return label;
}

export function tierLabel(tier) {
  if (tier === "name") return "Name brand";
  if (tier === "premium") return "Premium";
  return "Store brand";
}

export function listText({ lines, store, placeLabel, asOfLabel = PRICE_AS_OF_LABEL }) {
  const header = [
    "Shelfwise grocery list",
    `Place: ${placeLabel}`,
    store ? `Priced at: ${store.name}` : "Not priced at a store",
    `Prices: typed prices and receipt prices stay on this device. Other lines are community medians or Triad estimates as of ${asOfLabel}. Not a live register scan.`,
    "",
  ];
  const body = lines.map((line) => {
    const entry = itemById[line.itemId];
    if (!entry) return "";
    const priced = store?.priced?.find((row) => row.itemId === line.itemId && row.tier === line.tier);
    const brand = brandLabel(entry, store?.id, line.tier);
    const size = packageSize(entry, line.tier);
    const cost = priced ? `${money(priced.unit)} each, ${money(priced.lineShelf)} line` : "not sold at this brand";
    return `${line.qty} × ${entry.name} (${size}, ${tierLabel(line.tier)}: ${brand}) — ${cost}`;
  }).filter(Boolean);
  const totals = store
    ? ["", `Shelf ${money(store.shelf)}`, `Drive ${money(store.drive)}`, `Quality ${money(store.quality)}`, `All-in ${money(store.allIn)}`]
    : [];
  return [...header, ...body, ...totals, "", "Made with Shelfwise. Estimates only."].join("\n");
}
