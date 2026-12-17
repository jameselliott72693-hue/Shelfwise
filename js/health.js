/**
 * Catalog and price checks for npm test and the weekly workflow.
 * A price jump is an increase of more than 50% versus the factor formula
 * (for a cell override) or versus the regular shelf (for an ad or member price).
 * Drops are allowed: a BOGO or a sale is not a jump.
 */

import { items, aisles } from "../data/items.js";
import { chains } from "../data/stores.js";
import {
  prices,
  weeklyAds,
  cellOverrides,
  STORE_FACTOR,
  NATIONAL_FACTOR,
  buildPrices,
} from "../data/prices.js";
import { deals } from "../data/deals.js";
import { parseSize } from "./units.js";

export const JUMP = 0.5;
const TIERS = ["store", "name", "premium"];
const KINDS = new Set(["price", "bogo", "multi"]);
const BOGO_MODES = new Set(["half-each", "must-buy-2"]);
const ISO = /^\d{4}-\d{2}-\d{2}$/;

function round2(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function formulaPrice(entry, tier, storeId) {
  if (tier === "store") return round2(entry.base * STORE_FACTOR[storeId]);
  if (tier === "name") {
    if (entry.nameBase == null || !entry.nameAt?.includes(storeId)) return null;
    return round2(entry.nameBase * NATIONAL_FACTOR[storeId]);
  }
  if (entry.premiumBase == null || !entry.premiumAt?.includes(storeId)) return null;
  return round2(entry.premiumBase * NATIONAL_FACTOR[storeId]);
}

export function priceJump(next, prev) {
  const after = Number(next);
  const before = Number(prev);
  if (!(before > 0) || !(after > 0)) return false;
  return after > before * (1 + JUMP);
}

export function validateShelfData() {
  const errors = [];
  const ids = new Set();
  let checked = 0;

  for (const entry of items) {
    checked += 1;
    if (!entry?.id || ids.has(entry.id)) errors.push(`Duplicate or missing item id: ${entry?.id}`);
    ids.add(entry.id);
    if (!entry.name) errors.push(`${entry.id} is missing a name`);
    if (!aisles.includes(entry.aisle)) errors.push(`${entry.id} has an unknown aisle ${entry.aisle}`);
    if (!(entry.base > 0) || entry.base > 500) errors.push(`${entry.id} base price is out of range`);
    if (!parseSize(entry.size)) errors.push(`${entry.id} size "${entry.size}" does not parse`);
    if (entry.premiumSize && !parseSize(entry.premiumSize)) {
      errors.push(`${entry.id} premium size "${entry.premiumSize}" does not parse`);
    }
    for (const chain of chains) {
      const cell = prices[entry.id]?.[chain.id];
      if (!cell) {
        errors.push(`${entry.id} is missing a price cell at ${chain.id}`);
        continue;
      }
      for (const tier of TIERS) {
        checked += 1;
        const value = cell[tier];
        if (value == null) continue;
        if (!Number.isFinite(value) || value <= 0 || value > 500) {
          errors.push(`${entry.id} ${chain.id} ${tier} price ${value} is not a usable dollar amount`);
        }
        const override = cellOverrides[entry.id]?.[chain.id];
        if (override && Object.prototype.hasOwnProperty.call(override, tier) && override[tier] != null) {
          const formula = formulaPrice(entry, tier, chain.id);
          if (formula != null && priceJump(override[tier], formula)) {
            errors.push(`${entry.id} ${chain.id} ${tier} jumps from formula ${formula} to ${override[tier]}`);
          }
        }
      }
    }
  }

  const rebuilt = buildPrices();
  for (const entry of items) {
    for (const chain of chains) {
      for (const tier of TIERS) {
        if (rebuilt[entry.id][chain.id][tier] !== prices[entry.id][chain.id][tier]) {
          errors.push(`${entry.id} ${chain.id} ${tier} drifted from buildPrices`);
        }
      }
    }
  }

  for (const ad of weeklyAds) {
    checked += 1;
    const where = `${ad?.itemId} ${ad?.storeId} ${ad?.tier}`;
    if (!ids.has(ad?.itemId)) errors.push(`Weekly ad item is not in the catalog: ${where}`);
    if (!chains.some((chain) => chain.id === ad?.storeId)) errors.push(`Weekly ad store is unknown: ${where}`);
    if (!TIERS.includes(ad?.tier)) errors.push(`Weekly ad tier is unknown: ${where}`);
    if (!(ad?.price > 0) || ad.price > 500) errors.push(`Weekly ad price is out of range: ${where}`);
    if (ad?.asOf && !ISO.test(ad.asOf)) errors.push(`Weekly ad asOf is not a date: ${where}`);
    if (ad?.validThrough && !ISO.test(ad.validThrough)) errors.push(`Weekly ad validThrough is not a date: ${where}`);
    const regular = prices[ad?.itemId]?.[ad?.storeId]?.[ad?.tier];
    if (regular != null && priceJump(ad.price, regular)) {
      errors.push(`Weekly ad ${where} jumps from ${regular} to ${ad.price}`);
    }
  }

  for (const deal of deals) {
    checked += 1;
    const where = `${deal?.itemId} ${deal?.storeId} ${deal?.tier}`;
    if (!ids.has(deal?.itemId)) errors.push(`Deal item is not in the catalog: ${where}`);
    if (!chains.some((chain) => chain.id === deal?.storeId)) errors.push(`Deal store is unknown: ${where}`);
    if (!TIERS.includes(deal?.tier)) errors.push(`Deal tier is unknown: ${where}`);
    if (!KINDS.has(deal?.kind)) errors.push(`Deal kind is unknown: ${where}`);
    if (!ISO.test(deal?.asOf || "") || !ISO.test(deal?.validThrough || "")) {
      errors.push(`Deal dates are missing: ${where}`);
    }
    const regular = prices[deal?.itemId]?.[deal?.storeId]?.[deal?.tier];
    if (regular == null) errors.push(`Deal ${where} is on a tier that store does not carry`);
    if (deal?.kind === "price") {
      if (!(deal.price > 0) || deal.price > 500) errors.push(`Deal price is out of range: ${where}`);
      if (regular != null && priceJump(deal.price, regular)) {
        errors.push(`Deal ${where} jumps from ${regular} to ${deal.price}`);
      }
    }
    if (deal?.kind === "bogo" && !BOGO_MODES.has(deal.mode)) errors.push(`Deal BOGO mode is unknown: ${where}`);
    if (deal?.kind === "multi") {
      if (!(deal.need >= 2) || !(deal.groupPrice > 0)) errors.push(`Deal multi is incomplete: ${where}`);
      if (deal.eachPrice != null && regular != null && priceJump(deal.eachPrice, regular)) {
        errors.push(`Deal each price ${where} jumps from ${regular} to ${deal.eachPrice}`);
      }
    }
  }

  return { ok: errors.length === 0, errors, checked };
}
