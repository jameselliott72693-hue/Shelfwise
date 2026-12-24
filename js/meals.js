/**
 * Merge selected dinner templates into one shopping list.
 * Overlapping item+tier quantities add. Already-have marks skip that line.
 */

import { itemById } from "../data/items.js";
import { mealById } from "../data/meals.js";

const TIERS = new Set(["store", "name", "premium"]);

function haveKey(itemId, tier) {
  return `${itemId}:${tier}`;
}

export function haveKeysFromLines(lines) {
  const keys = new Set();
  for (const line of lines || []) {
    if (line?.have && line.itemId && line.tier) keys.add(haveKey(line.itemId, line.tier));
  }
  return keys;
}

/**
 * selectedIds: meal ids
 * haveKeys: Set or array of "itemId:tier"
 * Returns merged { itemId, qty, tier } lines, catalog-valid only.
 */
export function mergeMealLines(selectedIds, haveKeys = []) {
  const skip = haveKeys instanceof Set ? haveKeys : new Set(haveKeys || []);
  const merged = new Map();
  for (const id of selectedIds || []) {
    const meal = mealById[id];
    if (!meal) continue;
    for (const line of meal.lines || []) {
      if (!itemById[line.itemId] || !TIERS.has(line.tier)) continue;
      const key = haveKey(line.itemId, line.tier);
      if (skip.has(key)) continue;
      const qty = Math.min(99, Math.max(1, Math.round(Number(line.qty) || 1)));
      const current = merged.get(key);
      if (current) current.qty = Math.min(99, current.qty + qty);
      else merged.set(key, { itemId: line.itemId, qty, tier: line.tier });
    }
  }
  return [...merged.values()];
}

/** Add merged meal lines onto an existing list, bumping quantity when the same item and tier are already there. */
export function addMealLines(existing, mealLines, limit = 80) {
  const next = (existing || []).map((line) => ({
    itemId: line.itemId,
    qty: line.qty,
    tier: line.tier,
    ...(line.have ? { have: true } : {}),
  }));
  let added = 0;
  let bumped = 0;
  for (const line of mealLines || []) {
    if (!itemById[line.itemId] || !TIERS.has(line.tier)) continue;
    const found = next.find((entry) => entry.itemId === line.itemId && entry.tier === line.tier);
    if (found) {
      if (found.have) continue;
      found.qty = Math.min(99, found.qty + line.qty);
      bumped += 1;
      continue;
    }
    if (next.length >= limit) break;
    next.push({ itemId: line.itemId, qty: Math.min(99, Math.max(1, line.qty)), tier: line.tier });
    added += 1;
  }
  return { lines: next, added, bumped };
}
