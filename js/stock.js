/**
 * Stock-up radar. A badge appears only when the quoted price is at least
 * 20% below the bundled shelf estimate, and only when that quote is an
 * active ad, member deal, BOGO, receipt, typed price, or community median.
 * A stale October estimate or a 5% card guess does not count.
 */

import { prices } from "../data/prices.js";

export const STOCK_UP_RATIO = 0.8;
const HONEST = new Set(["ad", "deal", "bogo", "receipt", "yours", "community"]);

function round2(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function baselineShelf(itemId, storeId, tier) {
  const value = prices[itemId]?.[storeId]?.[tier];
  return Number.isFinite(value) && value > 0 ? value : null;
}

export function stockUpQuote(quote, itemId, storeId, tier) {
  if (!quote || !HONEST.has(quote.source)) return null;
  if (quote.expiredAd || quote.expiredDeal) return null;
  const baseline = baselineShelf(itemId, storeId, tier);
  const price = Number(quote.price);
  if (!(baseline > 0) || !Number.isFinite(price) || price < 0) return null;
  if (price > baseline * STOCK_UP_RATIO + 0.001) return null;
  const off = round2(1 - price / baseline);
  return {
    baseline: round2(baseline),
    price: round2(price),
    off,
    pct: Math.round(off * 100),
    source: quote.source,
  };
}

export function stockUpLabel(signal) {
  if (!signal) return "";
  return `Stock-up · ${signal.pct}% below the shelf estimate`;
}
