/**
 * All-in = shelf + drive + quality.
 * Shelf is what you pay at the store. Drive is fuel for a round trip to the
 * nearest store. Quality is a credit (negative) or a penalty (positive) from
 * this app's produce / meat / other scores. It is not a register charge.
 *
 * Balanced counts each quality point as QUALITY_RATE of that department's
 * shelf dollars. Quality-first doubles that. Cheapest ignores it.
 */

import { chains, chainById } from "../data/stores.js";
import { itemById } from "../data/items.js";
import { prices, adFor, adCovers, adValidThrough, PRICE_AS_OF } from "../data/prices.js";
import { dealFor } from "../data/deals.js";
import { GAS_FALLBACK } from "../data/gas.js";
import { pickCommunityPrice } from "./pool.js";
import { linePay } from "./loyalty.js";

export const QUALITY_RATE = 0.09;
export const QUALITY_WEIGHT = { price: 0, balanced: 1, quality: 2 };
export const CARD_RATE = 0.05;
export const SPLIT_MIN_SAVE = 8;
export const AD_FRESH_DAYS = 7;
export const BUDGET_SWAP_LIMIT = 5;
export const DRIVE_MPH = 28;
export const EXTRA_STOP_MINUTES = 12;
export const DEFAULT_TIME_VALUE = 12;

export const MODE_LABEL = {
  price: "Cheapest",
  balanced: "Balanced",
  quality: "Quality-first",
};

function round2(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function cents(value) {
  return Math.sign(value) * Math.round(Math.abs(value) * 100);
}

function fromCents(value) {
  return value / 100;
}

function clamp(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

export function haversineMiles(lat1, lng1, lat2, lng2) {
  const radius = 3958.7613;
  const toRad = (degrees) => (degrees * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * radius * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function nearestLocation(chain, origin) {
  let best = null;
  for (const place of chain.locations) {
    const straight = haversineMiles(origin.lat, origin.lng, place.lat, place.lng);
    if (!best || straight < best.straight) best = { ...place, straight };
  }
  return best;
}

export function tripDistance(straight, roadFactor) {
  const factor = clamp(roadFactor, 1, 2.5, 1.3);
  const oneWay = straight * factor;
  return { straight, factor, oneWay, roundTrip: oneWay * 2 };
}

export function fuelCost(roundTripMiles, drive) {
  if (drive.mode === "perMile") {
    return roundTripMiles * clamp(drive.perMile, 0, 5, 0.158);
  }
  const mpg = clamp(drive.mpg, 5, 100, 26);
  const gas = clamp(drive.gasPrice, 0, 20, GAS_FALLBACK.price);
  return (roundTripMiles / mpg) * gas;
}

function memberOn(chain, loyalty) {
  return Boolean(chain?.loyalty) && loyalty?.[chain.id] !== false;
}

function cardRateFor(chain, loyalty) {
  if (!memberOn(chain, loyalty)) return 0;
  const rate = chain.loyalty.cardRate;
  return rate == null ? CARD_RATE : rate;
}

export function quoteUnit(itemId, storeId, tier, options) {
  const chain = chainById[storeId];
  const override = options.overrides?.[storeId]?.[itemId]?.[tier];
  if (override != null && override !== "" && Number.isFinite(Number(override)) && Number(override) >= 0) {
    return { price: round2(Number(override)), source: "yours" };
  }

  const receipt = options.receipts?.[storeId]?.[itemId]?.[tier];
  const receiptPrice = receipt && typeof receipt === "object" ? Number(receipt.price) : Number(receipt);
  if (receipt != null && receipt !== "" && Number.isFinite(receiptPrice) && receiptPrice >= 0) {
    const quoted = { price: round2(receiptPrice), source: "receipt" };
    if (receipt && typeof receipt === "object" && receipt.date) quoted.asOf = receipt.date;
    return quoted;
  }

  const today = options.today || new Date().toISOString().slice(0, 10);
  const community = pickCommunityPrice(options.community, {
    storeId,
    itemId,
    tier,
    townId: options.townId || "",
    today,
  });
  if (community) {
    return { price: round2(community.price), source: "community", asOf: community.asOf, n: community.n };
  }

  const regular = prices[itemId]?.[storeId]?.[tier];
  const ad = adFor(itemId, storeId, tier);
  const rate = cardRateFor(chain, options.loyalty);
  const cardOn = rate > 0;

  let estimate = regular == null ? null : regular;
  let estimateSource = "estimate";
  if (estimate != null && tier === "store" && cardOn) {
    estimate = round2(estimate * (1 - rate));
    estimateSource = "card";
  }

  const adEligible = Boolean(options.weeklyAds && ad && (!ad.loyalty || memberOn(chain, options.loyalty)));
  const current = adEligible && adCovers(ad, today);
  const through = ad ? adValidThrough(ad) : "";
  const expired = adEligible && !current && Boolean(through) && today > through;

  let quoted = null;
  if (current && (estimate == null || ad.price <= estimate)) {
    quoted = { price: round2(ad.price), source: "ad", asOf: ad.asOf || PRICE_AS_OF };
  } else if (estimate != null) {
    quoted = { price: estimate, source: estimateSource, asOf: PRICE_AS_OF };
    if (expired && ad.price != null && ad.price <= estimate) {
      quoted.expiredAd = { price: round2(ad.price), asOf: ad.asOf || null };
    }
  }
  if (!quoted) return null;
  return applyDeal(quoted, itemId, storeId, tier, options, today, regular);
}

function applyDeal(quoted, itemId, storeId, tier, options, today, regular) {
  const deal = dealFor(itemId, storeId, tier);
  if (!deal) return quoted;
  if (options.weeklyAds === false) return quoted;
  if (!adCovers(deal, today)) {
    const through = adValidThrough(deal);
    if (through && today > through) {
      quoted.expiredDeal = {
        asOf: deal.asOf || null,
        validThrough: through,
        label: deal.label || "Member deal",
      };
    }
    return quoted;
  }
  const chain = chainById[storeId];
  if (deal.loyalty && !memberOn(chain, options.loyalty)) return quoted;

  if (deal.kind === "bogo") {
    const base = Number.isFinite(Number(deal.regular)) ? Number(deal.regular) : regular;
    if (base == null) return quoted;
    const mode = deal.mode || chain?.loyalty?.bogo || "must-buy-2";
    if (mode === "half-each") {
      const half = round2(base * 0.5);
      if (half > quoted.price + 0.001) return quoted;
      return {
        price: half,
        source: "bogo",
        asOf: deal.asOf,
        deal: {
          kind: "bogo",
          mode: "half-each",
          regular: round2(base),
          label: deal.label || "BOGO · half off for one",
        },
      };
    }
    const each = round2(Math.min(quoted.price, base));
    return {
      ...quoted,
      price: each,
      deal: {
        kind: "bogo",
        mode: "must-buy-2",
        regular: each,
        label: deal.label || "BOGO · must buy 2",
      },
    };
  }

  if (deal.kind === "multi" && Number(deal.need) >= 2 && Number(deal.groupPrice) > 0) {
    const each = Number.isFinite(Number(deal.eachPrice)) ? round2(Number(deal.eachPrice)) : quoted.price;
    const useEach = each <= quoted.price + 0.001 ? each : quoted.price;
    const next = {
      ...quoted,
      price: useEach,
      deal: {
        kind: "multi",
        mode: "multi",
        need: Number(deal.need),
        groupPrice: round2(Number(deal.groupPrice)),
        eachPrice: useEach,
        regular: useEach,
        label: deal.label || `${deal.need} for $${deal.groupPrice}`,
      },
    };
    if (useEach < quoted.price - 0.001) {
      next.source = "deal";
      next.asOf = deal.asOf;
    }
    return next;
  }

  if (deal.kind === "price" && Number.isFinite(Number(deal.price)) && Number(deal.price) <= quoted.price + 0.001) {
    return {
      price: round2(Number(deal.price)),
      source: "deal",
      asOf: deal.asOf,
      deal: {
        kind: "price",
        mode: "price",
        regular: quoted.price,
        label: deal.label || "Member price",
      },
    };
  }
  return quoted;
}

function emptyDepartments() {
  return {
    produce: { shelf: 0, quality: 0 },
    meat: { shelf: 0, quality: 0 },
    other: { shelf: 0, quality: 0 },
  };
}

function quoteTable(lines, options) {
  const table = {};
  for (const chain of chains) {
    table[chain.id] = lines.map((line) => {
      if (!line || !itemById[line.itemId]) return undefined;
      return quoteUnit(line.itemId, chain.id, line.tier, options);
    });
  }
  return table;
}

function scoreChain(chain, lines, options, origin, quoted) {
  const weight = QUALITY_WEIGHT[options.priority] ?? 1;
  const nearest = nearestLocation(chain, origin);
  const distance = tripDistance(nearest.straight, options.drive.roadFactor);
  const drive = round2(fuelCost(distance.roundTrip, options.drive));
  const departments = emptyDepartments();
  const priced = [];
  const missing = [];
  let shelfCents = 0;
  let qualityCents = 0;
  let ads = 0;
  let expiredAds = 0;
  let cards = 0;
  let yours = 0;
  let receiptCount = 0;
  let communityCount = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const entry = itemById[line?.itemId];
    if (!entry || line.have) continue;
    const quote = quoted[i];
    if (!quote) {
      missing.push({ itemId: line.itemId, name: entry.name, tier: line.tier, qty: line.qty });
      continue;
    }
    const lineShelf = linePay(quote, line.qty);
    const straight = round2(quote.price * line.qty);
    const point = chain.quality[entry.department] || 0;
    const lineQuality = round2(-point * lineShelf * QUALITY_RATE * weight);
    shelfCents += cents(lineShelf);
    qualityCents += cents(lineQuality);
    departments[entry.department].shelf = round2(departments[entry.department].shelf + lineShelf);
    departments[entry.department].quality = round2(departments[entry.department].quality + lineQuality);
    const saved = lineShelf + 0.001 < straight;
    let source = quote.source;
    if (quote.deal && (quote.deal.mode === "half-each" || saved)) {
      source = quote.deal.mode === "multi" || quote.deal.mode === "price" ? "deal" : "bogo";
    }
    if (source === "ad") ads += 1;
    if (quote.expiredAd) expiredAds += 1;
    if (source === "card") cards += 1;
    if (source === "yours") yours += 1;
    if (source === "receipt") receiptCount += 1;
    if (source === "community") communityCount += 1;
    priced.push({
      itemId: line.itemId,
      name: entry.name,
      qty: line.qty,
      tier: line.tier,
      department: entry.department,
      unit: line.qty ? round2(lineShelf / line.qty) : quote.price,
      source,
      asOf: quote.asOf || null,
      expiredAd: quote.expiredAd || null,
      expiredDeal: quote.expiredDeal || null,
      n: quote.n || 0,
      dealLabel: quote.deal?.label || "",
      lineShelf,
      lineQuality,
    });
  }

  const shelf = fromCents(shelfCents);
  const quality = fromCents(qualityCents);
  const allIn = fromCents(cents(shelf) + cents(drive) + cents(quality));

  return {
    id: chain.id,
    name: chain.name,
    complete: missing.length === 0 && priced.length > 0,
    missing,
    priced,
    departments,
    nearest,
    distance,
    shelf,
    drive,
    quality,
    allIn,
    ads,
    expiredAds,
    cards,
    yours,
    receiptCount,
    communityCount,
    qualityScores: chain.quality,
    qualityNote: chain.qualityNote,
  };
}

function assignCost(quote, qty, chain, department, weight) {
  const shelf = linePay(quote, qty);
  const point = chain.quality[department] || 0;
  const quality = round2(-point * shelf * QUALITY_RATE * weight);
  return { shelf, quality, score: shelf + quality };
}

function loopMiles(origin, leftPlace, rightPlace, roadFactor) {
  const factor = clamp(roadFactor, 1, 2.5, 1.3);
  const homeLeft = haversineMiles(origin.lat, origin.lng, leftPlace.lat, leftPlace.lng) * factor;
  const homeRight = haversineMiles(origin.lat, origin.lng, rightPlace.lat, rightPlace.lng) * factor;
  const between = haversineMiles(leftPlace.lat, leftPlace.lng, rightPlace.lat, rightPlace.lng) * factor;
  return homeLeft + between + homeRight;
}

function timeValueOf(options) {
  return clamp(options.timeValue, 0, 80, DEFAULT_TIME_VALUE);
}

function minutesCost(miles, extraMinutes, options) {
  const driveMin = (Math.max(0, miles) / DRIVE_MPH) * 60;
  return round2(((driveMin + extraMinutes) / 60) * timeValueOf(options));
}

function scorePair(left, right, lines, options, tripsById, table, origin) {
  const weight = QUALITY_WEIGHT[options.priority] ?? 1;
  const leftTrip = tripsById[left.id];
  const rightTrip = tripsById[right.id];
  const leftQuotes = table[left.id];
  const rightQuotes = table[right.id];
  const groups = {
    [left.id]: [],
    [right.id]: [],
  };
  let shelfCents = 0;
  let qualityCents = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const entry = itemById[line?.itemId];
    if (!entry || line.have) continue;
    const leftQuote = leftQuotes[i];
    const rightQuote = rightQuotes[i];
    if (!leftQuote && !rightQuote) return null;

    let pick = left;
    let quote = leftQuote;
    if (!leftQuote) {
      pick = right;
      quote = rightQuote;
    } else if (rightQuote) {
      const leftCost = assignCost(leftQuote, line.qty, left, entry.department, weight);
      const rightCost = assignCost(rightQuote, line.qty, right, entry.department, weight);
      if (rightCost.score < leftCost.score - 0.001) {
        pick = right;
        quote = rightQuote;
      } else if (Math.abs(rightCost.score - leftCost.score) <= 0.001 && rightTrip.fuel < leftTrip.fuel) {
        pick = right;
        quote = rightQuote;
      }
    }

    const cost = assignCost(quote, line.qty, pick, entry.department, weight);
    shelfCents += cents(cost.shelf);
    qualityCents += cents(cost.quality);
    groups[pick.id].push({ itemId: line.itemId, name: entry.name, qty: line.qty });
  }

  if (groups[left.id].length === 0 || groups[right.id].length === 0) return null;

  const loop = origin
    ? loopMiles(origin, leftTrip.nearest, rightTrip.nearest, options.drive.roadFactor)
    : leftTrip.distance.roundTrip + rightTrip.distance.roundTrip;
  const drive = round2(fuelCost(loop, options.drive));
  const time = minutesCost(loop, EXTRA_STOP_MINUTES, options);
  const shelf = fromCents(shelfCents);
  const quality = fromCents(qualityCents);
  const allIn = fromCents(cents(shelf) + cents(drive) + cents(quality) + cents(time));

  return {
    ids: [left.id, right.id],
    names: [left.name, right.name],
    groups: [
      { id: left.id, name: left.name, items: groups[left.id], nearest: leftTrip.nearest, distance: leftTrip.distance },
      { id: right.id, name: right.name, items: groups[right.id], nearest: rightTrip.nearest, distance: rightTrip.distance },
    ],
    shelf,
    drive,
    loopMiles: round2(loop),
    time,
    quality,
    allIn,
  };
}

function bestSplit(lines, options, tripsById, table, origin) {
  let best = null;
  for (let i = 0; i < chains.length; i += 1) {
    for (let j = i + 1; j < chains.length; j += 1) {
      const pair = scorePair(chains[i], chains[j], lines, options, tripsById, table, origin);
      if (!pair) continue;
      if (!best || pair.allIn < best.allIn) best = pair;
    }
  }
  return best;
}

export function scoreTrip(options) {
  const lines = options.lines || [];
  const origin = options.origin;
  if (!lines.length || !origin) {
    return { stores: [], winner: null, runnerUp: null, priciest: null, split: null };
  }

  const table = quoteTable(lines, options);
  const stores = chains.map((chain) => scoreChain(chain, lines, options, origin, table[chain.id]));
  const tripsById = Object.fromEntries(stores.map((store) => [store.id, {
    nearest: store.nearest,
    distance: store.distance,
    fuel: fuelCost(store.distance.roundTrip, options.drive),
  }]));
  stores.sort((a, b) => {
    if (a.complete !== b.complete) return a.complete ? -1 : 1;
    if (a.allIn !== b.allIn) return a.allIn - b.allIn;
    return a.name.localeCompare(b.name);
  });

  const complete = stores.filter((store) => store.complete);
  const winner = complete[0] || null;
  const runnerUp = complete[1] || null;
  const priciest = complete.length ? complete[complete.length - 1] : null;
  const pair = lines.length ? bestSplit(lines, options, tripsById, table, origin) : null;
  const minSave = clamp(options.splitMinSave, 0, 200, SPLIT_MIN_SAVE);

  let split = null;
  if (pair && winner) {
    const winnerTime = minutesCost(winner.distance.roundTrip, 0, options);
    const winnerAllIn = fromCents(cents(winner.allIn) + cents(winnerTime));
    const net = fromCents(cents(winnerAllIn) - cents(pair.allIn));
    split = {
      ...pair,
      net,
      minSave,
      worthIt: net + 0.001 >= minSave,
      shelfSave: fromCents(cents(winner.shelf) - cents(pair.shelf)),
      extraDrive: fromCents(cents(pair.drive) - cents(winner.drive)),
      extraTime: fromCents(cents(pair.time) - cents(winnerTime)),
      qualityDelta: fromCents(cents(pair.quality) - cents(winner.quality)),
      winnerTime,
    };
  }

  return { stores, winner, runnerUp, priciest, split };
}

export function budgetPlan(result, lines, quoteOptions, cap, limit = BUDGET_SWAP_LIMIT) {
  const amount = Number(cap);
  const active = Number.isFinite(amount) && amount > 0;
  const winner = result?.winner || null;
  const empty = {
    active,
    cap: active ? round2(amount) : null,
    basket: winner ? winner.shelf : null,
    over: false,
    gap: 0,
    swaps: [],
    storeId: winner?.id || null,
    storeName: winner?.name || "",
    stackedSave: 0,
    stackedCount: 0,
    underAfterSwaps: false,
    shelfAfterSwaps: winner ? winner.shelf : null,
    stillOver: 0,
  };
  if (!active || !winner) return empty;

  const basket = winner.shelf;
  const gap = round2(basket - amount);
  if (gap <= 0.009) {
    return { ...empty, basket, over: false, gap: 0, shelfAfterSwaps: basket };
  }

  const swaps = [];
  for (const line of lines || []) {
    if (!line || line.have || line.tier === "store") continue;
    const entry = itemById[line.itemId];
    if (!entry) continue;
    const current = quoteUnit(line.itemId, winner.id, line.tier, quoteOptions);
    const storeBrand = quoteUnit(line.itemId, winner.id, "store", quoteOptions);
    if (!current || !storeBrand) continue;
    const savings = round2(linePay(current, line.qty) - linePay(storeBrand, line.qty));
    if (savings <= 0.009) continue;
    swaps.push({
      kind: "brand",
      itemId: line.itemId,
      name: entry.name,
      qty: line.qty,
      fromTier: line.tier,
      toTier: "store",
      savings,
      storeId: winner.id,
      storeName: winner.name,
    });
  }

  if (result.split && result.split.shelfSave > 0.009) {
    swaps.push({
      kind: "split",
      itemId: null,
      name: result.split.names.join(" + "),
      qty: null,
      fromTier: null,
      toTier: null,
      savings: result.split.shelfSave,
      storeId: null,
      storeName: result.split.names.join(" + "),
      extraDrive: result.split.extraDrive,
      allInNet: result.split.net,
      names: result.split.names.slice(),
    });
  }

  swaps.sort((a, b) => b.savings - a.savings || String(a.name).localeCompare(String(b.name)));
  const top = swaps.slice(0, Math.max(1, Math.min(5, limit)));

  let stacked = 0;
  let stackedCount = 0;
  for (const swap of top) {
    if (swap.kind !== "brand") continue;
    stacked = round2(stacked + swap.savings);
    stackedCount += 1;
    if (stacked + 0.001 >= gap) break;
  }

  return {
    active: true,
    cap: round2(amount),
    basket,
    over: true,
    gap,
    swaps: top,
    storeId: winner.id,
    storeName: winner.name,
    stackedSave: stacked,
    stackedCount,
    underAfterSwaps: stacked + 0.001 >= gap,
    shelfAfterSwaps: round2(basket - stacked),
    stillOver: round2(Math.max(0, gap - stacked)),
  };
}

export function qualityWord(score) {
  if (score >= 2) return "well above typical";
  if (score === 1) return "above typical";
  if (score === 0) return "typical";
  if (score === -1) return "below typical";
  return "well below typical";
}
