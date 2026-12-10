/**
 * Watch list diffs. A drop is the cheapest price now versus the last price
 * the shopper looked at, or the price when they starred the item.
 * No network. The caller stores the row in localStorage.
 */

import { chains } from "../data/stores.js";
import { money } from "./format.js";
import { quoteUnit } from "./calc.js";
import { round2 } from "./pool.js";

function numberOrNull(value) {
  if (value == null || value === "") return null;
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return round2(number);
}

export function cheapestQuote(itemId, tier, options) {
  let best = null;
  for (const chain of chains) {
    const quote = quoteUnit(itemId, chain.id, tier, options || {});
    if (!quote || !Number.isFinite(quote.price)) continue;
    const candidate = {
      price: quote.price,
      source: quote.source,
      asOf: quote.asOf || null,
      n: quote.n || 0,
      storeId: chain.id,
      storeName: chain.name,
    };
    if (!best || candidate.price < best.price - 0.0001 || (Math.abs(candidate.price - best.price) <= 0.0001 && candidate.storeName.localeCompare(best.storeName) < 0)) {
      best = candidate;
    }
  }
  return best;
}

/**
 * saved: { priceAtStar, lastSeenPrice }
 * current: { price, storeId, storeName } or null
 */
export function diffWatch(saved, current) {
  const price = numberOrNull(current?.price);
  const storeName = current?.storeName || "";
  const storeId = current?.storeId || "";
  const seen = numberOrNull(saved?.lastSeenPrice);
  const starred = numberOrNull(saved?.priceAtStar);
  const baseline = seen != null ? seen : starred;
  const unseenDrop = baseline != null && price != null && price <= baseline - 0.01;
  const dropAmount = unseenDrop ? round2(baseline - price) : 0;
  let sinceStar = null;
  if (starred != null && price != null) {
    const delta = round2(price - starred);
    if (delta <= -0.01) sinceStar = { direction: "down", amount: round2(-delta) };
    else if (delta >= 0.01) sinceStar = { direction: "up", amount: delta };
    else sinceStar = { direction: "same", amount: 0 };
  }
  const badge = unseenDrop && storeName ? `Price dropped ${money(dropAmount)} at ${storeName}` : "";
  return { price, storeId, storeName, unseenDrop, dropAmount, sinceStar, badge };
}

export function newDropCount(diffs) {
  let count = 0;
  for (const diff of diffs || []) {
    if (diff?.unseenDrop) count += 1;
  }
  return count;
}

/** Mark the current cheapest price as seen. The starred price stays put. */
export function seenWatch(saved, current) {
  return {
    ...saved,
    lastSeenPrice: numberOrNull(current?.price),
    lastSeenStore: current?.storeId || "",
  };
}
