/**
 * Dated Triad loyalty and BOGO estimates for the week of December 16–22, 2026.
 * These are comparable-package estimates, not a scanned circular and not a
 * live register. quoteUnit ignores a row outside asOf–validThrough.
 *
 * kind:
 *   price — member each-price when that chain's card is on
 *   bogo  — half-each (NC Publix: one item rings at half) or must-buy-2
 *           (Harris Teeter e-VIC: the second item is free, one item is full price)
 *   multi — buy `need` for groupPrice; fewer rings at eachPrice
 *
 * loyalty: true means the chain toggle has to be on. The weekly-ad switch
 * also has to be on, same as the other circular rows.
 */

import { adCovers, adValidThrough } from "./prices.js";

export const DEAL_AS_OF = "2026-12-16";
export const DEAL_THROUGH = "2026-12-22";

const week = { asOf: DEAL_AS_OF, validThrough: DEAL_THROUGH };

export const deals = [
  // Food Lion MVP. Member each-price, not a blanket percent.
  {
    ...week,
    itemId: "chicken",
    storeId: "foodlion",
    tier: "store",
    kind: "price",
    price: 8.97,
    loyalty: true,
    label: "MVP · $2.99/lb estimate",
  },
  {
    ...week,
    itemId: "butter",
    storeId: "foodlion",
    tier: "store",
    kind: "multi",
    need: 2,
    groupPrice: 5,
    eachPrice: 2.99,
    loyalty: true,
    label: "MVP · 2 for $5, or $2.99 each",
  },

  // Harris Teeter e-VIC. BOGO means buy two: one rings full, one rings free.
  {
    ...week,
    itemId: "chickensoup",
    storeId: "harristeeter",
    tier: "name",
    kind: "bogo",
    mode: "must-buy-2",
    loyalty: true,
    label: "e-VIC BOGO · must buy 2",
  },
  {
    ...week,
    itemId: "yogurt",
    storeId: "harristeeter",
    tier: "name",
    kind: "bogo",
    mode: "must-buy-2",
    loyalty: true,
    label: "e-VIC BOGO · must buy 2",
  },
  {
    ...week,
    itemId: "chips",
    storeId: "harristeeter",
    tier: "name",
    kind: "bogo",
    mode: "must-buy-2",
    loyalty: true,
    label: "e-VIC BOGO · must buy 2",
  },

  // Lowes Foods Fresh Rewards member price.
  {
    ...week,
    itemId: "bacon",
    storeId: "lowes",
    tier: "store",
    kind: "price",
    price: 4.99,
    loyalty: true,
    label: "Fresh Rewards price",
  },

  // NC Publix BOGO. One item rings at half off. You do not have to buy two.
  {
    ...week,
    itemId: "cereal",
    storeId: "publix",
    tier: "name",
    kind: "bogo",
    mode: "half-each",
    loyalty: true,
    label: "NC Publix BOGO · half off for one",
  },
  {
    ...week,
    itemId: "oats",
    storeId: "publix",
    tier: "name",
    kind: "bogo",
    mode: "half-each",
    loyalty: true,
    label: "NC Publix BOGO · half off for one",
  },
  {
    ...week,
    itemId: "tomatosoup",
    storeId: "publix",
    tier: "name",
    kind: "bogo",
    mode: "half-each",
    loyalty: true,
    label: "NC Publix BOGO · half off for one",
  },
  {
    ...week,
    itemId: "chickensoup",
    storeId: "publix",
    tier: "name",
    kind: "bogo",
    mode: "half-each",
    loyalty: true,
    label: "NC Publix BOGO · half off for one",
  },
  {
    ...week,
    itemId: "mayo",
    storeId: "publix",
    tier: "name",
    kind: "bogo",
    mode: "half-each",
    loyalty: true,
    label: "NC Publix BOGO · half off for one",
  },
  {
    ...week,
    itemId: "icecream",
    storeId: "publix",
    tier: "name",
    kind: "bogo",
    mode: "half-each",
    loyalty: true,
    label: "NC Publix BOGO · half off for one",
  },
];

function dealKey(itemId, storeId, tier) {
  return `${itemId}\0${storeId}\0${tier}`;
}

export function indexDeals(rows) {
  const index = new Map();
  for (const deal of rows || []) {
    if (!deal) continue;
    const key = dealKey(deal.itemId, deal.storeId, deal.tier);
    const current = index.get(key);
    if (!current || String(deal.asOf || "") >= String(current.asOf || "")) index.set(key, deal);
  }
  return index;
}

const dealIndex = indexDeals(deals);

export function dealFor(itemId, storeId, tier) {
  return dealIndex.get(dealKey(itemId, storeId, tier)) || null;
}

/**
 * Freshness of the bundled loyalty and BOGO rows. quoteUnit ignores a row
 * outside asOf–validThrough, so an expired week changes no prices. This
 * summary is what the banner uses. It never invents a replacement circular.
 */
export function loyaltyFreshness(today, rows = deals) {
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(today || "") ? today : "";
  let current = 0;
  let expired = 0;
  let upcoming = 0;
  let lastValid = "";
  let firstAsOf = "";
  for (const deal of rows || []) {
    if (!deal) continue;
    const through = adValidThrough(deal);
    if (through && (!lastValid || through > lastValid)) lastValid = through;
    if (deal.asOf && (!firstAsOf || deal.asOf < firstAsOf)) firstAsOf = deal.asOf;
    if (!iso) continue;
    if (adCovers(deal, iso)) current += 1;
    else if (through && iso > through) expired += 1;
    else upcoming += 1;
  }
  const total = (rows || []).filter(Boolean).length;
  return {
    total,
    current,
    expired,
    upcoming,
    lastValid: lastValid || DEAL_THROUGH,
    firstAsOf: firstAsOf || DEAL_AS_OF,
    allExpired: total > 0 && current === 0 && expired === total,
    anyExpired: expired > 0,
    anyCurrent: current > 0,
  };
}
