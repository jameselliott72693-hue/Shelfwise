/**
 * SNAP/EBT eligibility for the catalog.
 * USDA: food for home preparation is eligible. Hot prepared food, alcohol,
 * tobacco, vitamins and supplements, and non-food household items are not.
 * The aisle is the category. An item's own `snap` boolean overrides it.
 * Unknown categories are not marked eligible.
 */

import { itemById } from "../data/items.js";

export const SNAP_AISLES = {
  Produce: true,
  Meat: true,
  Dairy: true,
  Frozen: true,
  Pantry: true,
  Drinks: true,
  Household: false,
};

export function snapEligible(entry) {
  if (!entry || typeof entry !== "object") return false;
  if (typeof entry.snap === "boolean") return entry.snap;
  if (Object.prototype.hasOwnProperty.call(SNAP_AISLES, entry.aisle)) return SNAP_AISLES[entry.aisle];
  return false;
}

/** Sum lineShelf for SNAP-eligible rows. lineShelf already includes quantity. */
export function snapSubtotal(rows, resolve) {
  const lookup = resolve || ((row) => itemById[row?.itemId]);
  let cents = 0;
  let count = 0;
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row || typeof row !== "object") continue;
    if (!snapEligible(lookup(row))) continue;
    const value = Number(row.lineShelf);
    if (!Number.isFinite(value)) continue;
    cents += Math.round((value + Number.EPSILON) * 100);
    count += 1;
  }
  return { total: cents / 100, count };
}
