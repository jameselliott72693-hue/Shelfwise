/**
 * Per-unit prices from a catalog size string.
 * Volume (fl oz, gal, pint) and weight (oz, lb) are normalized.
 * A size that does not match a known unit returns null. Nothing is inferred
 * from the item name.
 */

import { money } from "./format.js";

const VOLUME_UNITS = [
  ["fl oz", 1],
  ["gallon", 128],
  ["gallons", 128],
  ["gal", 128],
  ["quart", 32],
  ["quarts", 32],
  ["qt", 32],
  ["pint", 16],
  ["pints", 16],
  ["pt", 16],
  ["cup", 8],
  ["cups", 8],
  ["milliliter", 0.033814],
  ["milliliters", 0.033814],
  ["ml", 0.033814],
];

const WEIGHT_UNITS = [
  ["ounces", 1],
  ["ounce", 1],
  ["oz", 1],
  ["pounds", 16],
  ["pound", 16],
  ["lbs", 16],
  ["lb", 16],
];

const COUNT_UNITS = [
  ["double rolls", 1, "double roll"],
  ["double roll", 1, "double roll"],
  ["sq ft", 1, "sq ft"],
  ["dozen", 12, "ct"],
  ["count", 1, "ct"],
  ["heads", 1, "head"],
  ["head", 1, "head"],
  ["pizzas", 1, "pizza"],
  ["pizza", 1, "pizza"],
  ["bags", 1, "bag"],
  ["bag", 1, "bag"],
  ["bunches", 1, "bunch"],
  ["bunch", 1, "bunch"],
  ["each", 1, "ea"],
  ["ct", 1, "ct"],
];

function cleanSize(size) {
  return String(size || "").toLowerCase().replace(/,/g, " ").replace(/\s+/g, " ").trim();
}

function matchUnit(text) {
  const groups = [
    ["volume", VOLUME_UNITS],
    ["weight", WEIGHT_UNITS],
    ["count", COUNT_UNITS],
  ];
  for (const [kind, table] of groups) {
    for (const row of table) {
      const [name, factor, display] = row;
      if (text !== name && !text.startsWith(`${name} `)) continue;
      const rest = text.slice(name.length).trim();
      if (/\d/.test(rest)) return null;
      return { kind, factor, display: display || null };
    }
  }
  return null;
}

function parseSingle(raw) {
  const match = /^(\d+(?:\.\d+)?)\s+(.+)$/.exec(raw);
  if (!match) return null;
  const amount = Number(match[1]);
  if (!(amount > 0)) return null;
  const unit = matchUnit(match[2]);
  if (!unit) return null;
  return { amount, ...unit };
}

/** Parse a package size. Returns null when the unit is not explicit. */
export function parseSize(size) {
  const raw = cleanSize(size);
  if (!raw) return null;
  const multi = /^(\d+(?:\.\d+)?)\s*[×x]\s*(\d+(?:\.\d+)?)\s+(.+)$/.exec(raw);
  if (multi) {
    const inner = parseSingle(`${multi[2]} ${multi[3]}`);
    if (!inner) return null;
    return { ...inner, amount: Number(multi[1]) * inner.amount };
  }
  const pack = /^(\d+(?:\.\d+)?)\s+packs?\s+(\d+(?:\.\d+)?)\s+(.+)$/.exec(raw);
  if (pack) {
    const inner = parseSingle(`${pack[2]} ${pack[3]}`);
    if (!inner) return null;
    return { ...inner, amount: Number(pack[1]) * inner.amount };
  }
  return parseSingle(raw);
}

/**
 * Price per normalized unit.
 * Weight: per lb at 16 oz and up, otherwise per oz.
 * Volume: per gal at 128 fl oz and up, otherwise per fl oz.
 * Count: per ct, or the named unit (head, bag, double roll, sq ft, pizza).
 */
export function unitPrice(price, size) {
  const parsed = parseSize(size);
  const dollars = Number(price);
  if (!parsed || !Number.isFinite(dollars) || dollars < 0) return null;
  const total = parsed.amount * parsed.factor;
  if (!(total > 0)) return null;
  if (parsed.kind === "weight") {
    if (total >= 16) return { per: dollars / (total / 16), unit: "lb" };
    return { per: dollars / total, unit: "oz" };
  }
  if (parsed.kind === "volume") {
    if (total >= 128) return { per: dollars / (total / 128), unit: "gal" };
    return { per: dollars / total, unit: "fl oz" };
  }
  return { per: dollars / total, unit: parsed.display };
}

export function formatUnitPrice(price, size) {
  const unit = unitPrice(price, size);
  if (!unit) return "";
  // Two cents is enough until the price would round to $0.00.
  const digits = unit.per > 0 && unit.per < 0.01 ? 3 : 2;
  return `${money(unit.per, digits)}/${unit.unit}`;
}
