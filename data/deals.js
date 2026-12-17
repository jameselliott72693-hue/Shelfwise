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
