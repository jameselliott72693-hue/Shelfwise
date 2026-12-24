/**
 * Door-to-door totals: in-store drive, curbside pickup, or delivery.
 * Fees come from the published estimates in data/fees.js. Time uses a
 * configurable dollars-per-hour value. Nothing here is a live checkout.
 */

import { chainById } from "../data/stores.js";
import { deliveryRows } from "../data/fees.js";

export const SHOP_MODES = [
  { id: "instore", label: "In-Store" },
  { id: "curbside", label: "Curbside" },
  { id: "delivery", label: "Delivery" },
];

export const DEFAULT_TIME_VALUE = 12;
export const DRIVE_MPH = 28;
export const SHOP_MINUTES = { instore: 35, curbside: 8, delivery: 0 };

function round2(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function clamp(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

export function timeCost(minutes, hourly) {
  const hours = Math.max(0, Number(minutes) || 0) / 60;
  return round2(hours * clamp(hourly, 0, 80, DEFAULT_TIME_VALUE));
}

export function driveMinutes(roundTripMiles, mph = DRIVE_MPH) {
  const miles = Math.max(0, Number(roundTripMiles) || 0);
  const speed = clamp(mph, 8, 70, DRIVE_MPH);
  return (miles / speed) * 60;
}

function pickDeliveryRow(rows) {
  const available = (rows || []).filter((row) => row.available && Number.isFinite(row.total));
  const own = available.find((row) => row.name === "Store delivery");
  if (own) return own;
  return available
    .filter((row) => row.name !== "Store pickup")
    .sort((a, b) => a.total - b.total || a.name.localeCompare(b.name))[0] || null;
}

function pickPickupRow(rows) {
  return (rows || []).find((row) => row.name === "Store pickup" && row.available) || null;
}

/**
 * One store, one shopping mode.
 * store: scored chain from scoreTrip (shelf, drive, quality, distance)
 */
export function doorQuote(store, options = {}) {
  if (!store) return null;
  const mode = SHOP_MODES.some((entry) => entry.id === options.mode) ? options.mode : "instore";
  const chain = chainById[store.id];
  const hourly = clamp(options.timeValue, 0, 80, DEFAULT_TIME_VALUE);
  const quality = Number(store.quality) || 0;
  const gas = Number(store.drive) || 0;
  const miles = Number(store.distance?.roundTrip) || 0;
  const driveMin = driveMinutes(miles);
  const rows = chain ? deliveryRows(chain, store.shelf, options.memberships || {}, options.tip || "none") : [];

  if (mode === "instore") {
    const minutes = driveMin + SHOP_MINUTES.instore;
    const time = timeCost(minutes, hourly);
    const total = round2(store.shelf + gas + time + quality);
    return {
      mode,
      available: true,
      serviceName: "In-store",
      food: round2(store.shelf),
      markup: 0,
      fee: 0,
      service: 0,
      tip: 0,
      gas: round2(gas),
      time,
      minutes: round2(minutes),
      quality: round2(quality),
      total,
      underMin: false,
    };
  }

  if (mode === "curbside") {
    const pickup = pickPickupRow(rows);
    if (!pickup) {
      return {
        mode,
        available: false,
        serviceName: "Curbside",
        note: chain?.services?.pickup?.note || "This chain has no curbside estimate in the Triad model.",
        total: null,
      };
    }
    const minutes = driveMin + SHOP_MINUTES.curbside;
    const time = timeCost(minutes, hourly);
    const total = round2(pickup.total + gas + time + quality);
    return {
      mode,
      available: true,
      serviceName: pickup.name,
      food: pickup.food,
      markup: pickup.markup,
      fee: pickup.fee,
      service: pickup.service,
      tip: pickup.tip,
      gas: round2(gas),
      time,
      minutes: round2(minutes),
      quality: round2(quality),
      total,
      underMin: Boolean(pickup.note && /under the \$/.test(pickup.note)),
      note: pickup.note,
    };
  }

  const delivery = pickDeliveryRow(rows);
  if (!delivery) {
    return {
      mode,
      available: false,
      serviceName: "Delivery",
      note: chain?.services?.delivery?.note || "This chain has no delivery estimate in the Triad model.",
      total: null,
    };
  }
  const minutes = SHOP_MINUTES.delivery;
  const time = timeCost(minutes, hourly);
  const total = round2(delivery.total + time + quality);
  return {
    mode,
    available: true,
    serviceName: delivery.name,
    food: delivery.food,
    markup: delivery.markup,
    fee: delivery.fee,
    service: delivery.service,
    tip: delivery.tip,
    gas: 0,
    time,
    minutes,
    quality: round2(quality),
    total,
    underMin: Boolean(delivery.note && /under the \$/.test(delivery.note)),
    note: delivery.note,
  };
}

export function doorRank(stores, options = {}) {
  const rows = [];
  for (const store of stores || []) {
    const quote = doorQuote(store, options);
    if (!quote) continue;
    rows.push({ store, quote });
  }
  rows.sort((a, b) => {
    const aOk = a.store.complete && a.quote.available;
    const bOk = b.store.complete && b.quote.available;
    if (aOk !== bOk) return aOk ? -1 : 1;
    const aTotal = a.quote.available ? a.quote.total : Number.POSITIVE_INFINITY;
    const bTotal = b.quote.available ? b.quote.total : Number.POSITIVE_INFINITY;
    if (aTotal !== bTotal) return aTotal - bTotal;
    return a.store.name.localeCompare(b.store.name);
  });
  const winner = rows.find((row) => row.store.complete && row.quote.available) || null;
  return { rows, winner };
}

/**
 * Where curbside or delivery beats driving yourself for this store.
 * markupRate is delivery markup as a fraction of shelf (0 for store delivery).
 * Returns { kind, shelf, delta } where kind is "always", "never", or "below"/"above".
 */
export function breakevenCart({ instoreFixed, otherFixed, markupRate = 0 }) {
  const driveSide = Number(instoreFixed) || 0;
  const otherSide = Number(otherFixed) || 0;
  const markup = Math.max(0, Number(markupRate) || 0);
  const gap = round2(driveSide - otherSide);
  if (markup <= 0.0001) {
    if (gap > 0.009) return { kind: "always", shelf: 0, delta: gap };
    if (gap < -0.009) return { kind: "never", shelf: null, delta: gap };
    return { kind: "even", shelf: 0, delta: 0 };
  }
  const shelf = round2(gap / markup);
  if (shelf <= 0) return { kind: "never", shelf: null, delta: gap };
  return { kind: "below", shelf, delta: gap };
}

export function doorBreakeven(store, options = {}) {
  const instore = doorQuote(store, { ...options, mode: "instore" });
  const other = doorQuote(store, options);
  if (!instore?.available || !other?.available) {
    return { instore, other, delta: null, breakeven: null };
  }
  const markupRate = store.shelf > 0 ? (Number(other.markup) || 0) / store.shelf : 0;
  const instoreFixed = round2(instore.gas + instore.time);
  const otherFixed = round2((other.fee || 0) + (other.service || 0) + (other.tip || 0) + (other.gas || 0) + (other.time || 0));
  return {
    instore,
    other,
    delta: round2(other.total - instore.total),
    breakeven: breakevenCart({ instoreFixed, otherFixed, markupRate }),
  };
}
