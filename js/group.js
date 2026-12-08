import { aisles, itemById } from "../data/items.js";

/**
 * Group grocery rows by aisle for collapsible lists.
 * Display only: pass an optional shelf total per row. This does not price anything.
 * A null or non-number total counts as unpriced. Zero is a real price.
 */
export function groupByAisle(rows, lineTotal) {
  const list = Array.isArray(rows) ? rows : [];
  const buckets = new Map();

  list.forEach((row, index) => {
    if (!row || typeof row !== "object") return;
    const entry = itemById[row.itemId];
    const aisle = entry?.aisle || "Other";
    if (!buckets.has(aisle)) buckets.set(aisle, []);
    buckets.get(aisle).push({ row, index, entry: entry || null });
  });

  const extras = [];
  for (const aisle of buckets.keys()) {
    if (aisle !== "Other" && !aisles.includes(aisle)) extras.push(aisle);
  }
  const order = [...aisles, ...extras, "Other"];
  const priced = typeof lineTotal === "function";
  const groups = [];

  for (const aisle of order) {
    const items = buckets.get(aisle);
    if (!items?.length) continue;
    let qty = 0;
    let subtotal = null;
    let pricedCount = 0;
    let unpriced = 0;
    if (priced) {
      let cents = 0;
      for (const item of items) {
        const value = lineTotal(item.row, item);
        if (typeof value !== "number" || !Number.isFinite(value)) {
          unpriced += 1;
          continue;
        }
        cents += Math.round(value * 100);
        pricedCount += 1;
      }
      subtotal = pricedCount ? cents / 100 : null;
    }
    for (const item of items) {
      const value = Number(item.row.qty);
      if (Number.isFinite(value)) qty += value;
    }
    groups.push({
      aisle,
      count: items.length,
      qty,
      subtotal,
      priced: pricedCount,
      unpriced,
      items,
    });
  }

  return groups;
}
