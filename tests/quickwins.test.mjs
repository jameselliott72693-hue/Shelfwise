import test from "node:test";
import assert from "node:assert/strict";
import { items, itemById } from "../data/items.js";
import { chains } from "../data/stores.js";
import { quoteUnit } from "../js/calc.js";
import { priceAge, priceAgeSummary, STALE_DAYS } from "../js/format.js";
import { parseSize, unitPrice, formatUnitPrice } from "../js/units.js";
import { snapEligible, snapSubtotal, SNAP_AISLES } from "../js/snap.js";
import { diffWatch, newDropCount, seenWatch, cheapestQuote } from "../js/watch.js";
import { sanitizeState, encodeShare, decodeShare } from "../js/storage.js";

const TODAY = "2026-12-10";

function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 0.0001, `${actual} vs ${expected}`);
}

test("weight, volume, and count normalize to a shared unit", () => {
  assert.equal(STALE_DAYS, 14);
  const pound = unitPrice(4, "1 lb");
  const ounces = unitPrice(4, "16 oz");
  assert.equal(pound.unit, "lb");
  assert.equal(ounces.unit, "lb");
  close(pound.per, ounces.per);

  const gallon = unitPrice(4, "1 gal");
  const fluid = unitPrice(4, "128 fl oz");
  assert.equal(gallon.unit, "gal");
  assert.equal(fluid.unit, "gal");
  close(gallon.per, fluid.per);

  const dozen = unitPrice(4, "1 dozen");
  const count = unitPrice(4, "12 count");
  assert.equal(dozen.unit, "ct");
  assert.equal(count.unit, "ct");
  close(dozen.per, count.per);

  assert.equal(unitPrice(4, "16 fl oz").unit, "fl oz");
  assert.equal(unitPrice(4, "16 oz").unit, "lb");
  assert.equal(unitPrice(2.79, "8 oz").unit, "oz");
  close(unitPrice(1.77, "3 lb").per, 1.77 / 3);
  close(unitPrice(1.77, "3 lb bag").per, 1.77 / 3);
  assert.equal(formatUnitPrice(1.77, "3 lb"), "$0.59/lb");
  assert.equal(formatUnitPrice(3.79, "52 fl oz"), "$0.07/fl oz");
  assert.equal(formatUnitPrice(0.5, "75 sq ft"), "$0.007/sq ft");
  assert.equal(formatUnitPrice(8.49, "12 × 12 fl oz"), "$7.55/gal");
  assert.equal(formatUnitPrice(2.99, "1 dozen"), "$0.25/ct");
  assert.equal(formatUnitPrice(3.99, "24 × 16.9 fl oz").endsWith("/gal"), true);
  assert.equal(formatUnitPrice(6.49, "40 bags").endsWith("/bag"), true);
  assert.equal(formatUnitPrice(3.79, "75 sq ft").endsWith("/sq ft"), true);
  assert.equal(formatUnitPrice(1.99, "1 head").endsWith("/head"), true);
  assert.equal(unitPrice(4, "1 pint").unit, "fl oz");
  close(unitPrice(4, "24 pack 16.9 fl oz").per, unitPrice(4, "24 × 16.9 fl oz").per);
});

test("unknown or ambiguous sizes hide the unit price", () => {
  assert.equal(parseSize(""), null);
  assert.equal(parseSize("family size"), null);
  assert.equal(parseSize("8 oz 3 lb"), null);
  assert.equal(unitPrice(1, null), null);
  assert.equal(unitPrice(-1, "1 lb"), null);
  assert.equal(formatUnitPrice(1, "about a bunch"), "");
  const bare = unitPrice(5.2, "52 oz");
  const fluid = unitPrice(5.2, "52 fl oz");
  assert.equal(bare.unit, "lb");
  assert.equal(fluid.unit, "fl oz");
});

test("every bundled size parses, and fluid labels stay explicit", () => {
  for (const entry of items) {
    assert.ok(parseSize(entry.size), `${entry.id} ${entry.size}`);
    if (entry.premiumSize) assert.ok(parseSize(entry.premiumSize), `${entry.id} ${entry.premiumSize}`);
  }
  assert.equal(itemById.oj.size, "52 fl oz");
  assert.equal(itemById.coke.size, "12 × 12 fl oz");
  assert.equal(itemById.coke.premiumSize, "6 × 12 fl oz");
  assert.equal(itemById.water.size, "24 × 16.9 fl oz");
  assert.equal(itemById.broth.size, "32 fl oz");
  assert.equal(itemById.oil.size, "48 fl oz");
  assert.equal(itemById.icecream.size, "48 fl oz");
  assert.equal(itemById.dish.size, "24 fl oz");
  assert.equal(itemById.yogurt.size, "32 oz");
  assert.equal(itemById.mayo.size, "32 oz");
});

test("SNAP follows the aisle, with a per-item override", () => {
  assert.equal(SNAP_AISLES.Household, false);
  assert.equal(SNAP_AISLES.Personal, false);
  assert.equal(SNAP_AISLES.Pet, false);
  assert.equal(SNAP_AISLES.Produce, true);
  assert.equal(SNAP_AISLES.Baby, true);
  assert.equal(SNAP_AISLES.Deli, true);
  for (const entry of items) {
    const byAisle = SNAP_AISLES[entry.aisle] === true;
    const expected = typeof entry.snap === "boolean" ? entry.snap : byAisle;
    assert.equal(snapEligible(entry), expected, entry.id);
  }
  assert.equal(snapEligible(itemById.milk), true);
  assert.equal(snapEligible(itemById.coke), true);
  assert.equal(snapEligible(itemById.pizza), true);
  assert.equal(snapEligible(itemById.coffee), true);
  assert.equal(snapEligible(itemById.towels), false);
  assert.equal(snapEligible(itemById.dish), false);
  assert.equal(snapEligible(itemById.foil), false);
  assert.equal(snapEligible(itemById.diapers), false);
  assert.equal(snapEligible(itemById.wipes), false);
  assert.equal(snapEligible(itemById.formula), true);
  assert.equal(snapEligible(itemById.rotisserie), false);
  assert.equal(snapEligible(itemById.beer), false);
  assert.equal(snapEligible(itemById.wine), false);
  assert.equal(snapEligible(itemById.shampoo), false);
  assert.equal(snapEligible(itemById.dogfood), false);
  assert.equal(snapEligible({ aisle: "Produce", snap: false }), false);
  assert.equal(snapEligible({ aisle: "Household", snap: true }), true);
  assert.equal(snapEligible({ aisle: "Florist" }), false);
  assert.equal(snapEligible(null), false);
});

test("SNAP subtotal sums eligible lines and skips the rest", () => {
  const rows = [
    { itemId: "milk", lineShelf: 3.69 },
    { itemId: "towels", lineShelf: 6.99 },
    { itemId: "bread", lineShelf: 1.79 },
    { itemId: "missing", lineShelf: 4 },
    { itemId: "eggs", lineShelf: Number.NaN },
  ];
  assert.deepEqual(snapSubtotal(rows), { total: 5.48, count: 2 });
  assert.deepEqual(snapSubtotal(rows, () => ({ aisle: "Dairy", snap: false })), { total: 0, count: 0 });
  assert.deepEqual(snapSubtotal([{ itemId: "dish", lineShelf: 2.49 }], () => ({ aisle: "Household", snap: true })), { total: 2.49, count: 1 });
  assert.deepEqual(snapSubtotal(null), { total: 0, count: 0 });
});

test("price age uses the quote date and says when there is none", () => {
  assert.deepEqual(priceAge("receipt", "2026-12-07", TODAY), {
    text: "Receipt · 3 days ago",
    tone: "fresh",
    age: 3,
    stale: false,
  });
  assert.equal(priceAge("receipt", "2026-12-09", TODAY).text, "Receipt · 1 day ago");
  assert.equal(priceAge("ad", TODAY, TODAY).text, "Weekly ad · today");
  assert.equal(priceAge("receipt", "2026-11-26", TODAY).text, "Receipt · 14 days ago");
  assert.equal(priceAge("receipt", "2026-11-26", TODAY).tone, "fresh");
  const stale = priceAge("estimate", "2026-10-18", TODAY);
  assert.equal(stale.text, "Estimate · Oct 18");
  assert.equal(stale.tone, "stale");
  assert.equal(stale.stale, true);
  assert.equal(priceAge("receipt", "2026-11-25", TODAY).text, "Receipt · Nov 25");
  assert.equal(priceAge("estimate", "2025-10-18", TODAY).text, "Estimate · Oct 18, 2025");
  assert.equal(priceAge("card", "2026-10-18", TODAY).text, "Card −5% · Oct 18");
  assert.equal(priceAge("community", "2026-12-09", TODAY).text, "Community · 1 day ago");
  assert.equal(priceAge("yours", null, TODAY).text, "Typed · no date");
  assert.equal(priceAge("yours", "", TODAY).tone, "unknown");
  assert.equal(priceAge("receipt", "not-a-date", TODAY).text, "Receipt · no date");
  assert.equal(priceAge("receipt", "2026-12-20", TODAY).text, "Receipt · Dec 20");
  assert.equal(priceAge("receipt", "2026-12-20", TODAY).tone, "fresh");
});

test("store price summary picks the date most lines share", () => {
  const oct = { asOf: "2026-10-18" };
  const dec = { asOf: "2026-12-08" };
  assert.equal(priceAgeSummary([oct, oct, oct], TODAY).text, "Prices from Oct 18");
  assert.equal(priceAgeSummary([oct, oct, oct], TODAY).tone, "stale");
  assert.equal(priceAgeSummary([oct, oct, dec], TODAY).text, "Prices mostly from Oct 18");
  assert.equal(priceAgeSummary([dec, dec, { asOf: "" }], TODAY).text, "Prices mostly from Dec 8");
  assert.equal(priceAgeSummary([dec, dec, { asOf: "" }], TODAY).tone, "fresh");
  assert.equal(priceAgeSummary([oct, dec, { asOf: "2026-12-01" }], TODAY).text, "Prices from several dates");
  assert.equal(priceAgeSummary([oct, dec, { asOf: "2026-12-01" }], TODAY).tone, "unknown");
  assert.equal(priceAgeSummary([{ asOf: "2026-12-09" }, {}, {}], TODAY).text, "Some prices from Dec 9");
  assert.equal(priceAgeSummary([{ source: "yours" }, { source: "yours" }], TODAY).text, "Prices have no date");
  assert.equal(priceAgeSummary([], TODAY).text, "No prices on this list");
});

test("watch diff reports a drop since the last look, and keeps the change since starring", () => {
  const saved = { priceAtStar: 3.29, lastSeenPrice: 3.29, storeAtStar: "aldi", lastSeenStore: "aldi" };
  const dropped = { price: 2.89, storeId: "aldi", storeName: "Aldi", source: "estimate" };
  const diff = diffWatch(saved, dropped);
  assert.equal(diff.unseenDrop, true);
  assert.equal(diff.dropAmount, 0.4);
  assert.equal(diff.badge, "Price dropped $0.40 at Aldi");
  assert.deepEqual(diff.sinceStar, { direction: "down", amount: 0.4 });

  const seen = seenWatch(saved, dropped);
  const after = diffWatch(seen, dropped);
  assert.equal(after.unseenDrop, false);
  assert.equal(after.badge, "");
  assert.deepEqual(after.sinceStar, { direction: "down", amount: 0.4 });
  assert.equal(newDropCount([diff, after]), 1);

  const rise = diffWatch(saved, { price: 3.69, storeId: "publix", storeName: "Publix", source: "receipt" });
  assert.equal(rise.unseenDrop, false);
  assert.equal(rise.badge, "");
  assert.deepEqual(rise.sinceStar, { direction: "up", amount: 0.4 });

  const between = diffWatch(
    { priceAtStar: 3.29, lastSeenPrice: 2.5 },
    { price: 2.8, storeId: "aldi", storeName: "Aldi", source: "community" },
  );
  assert.equal(between.unseenDrop, false);
  assert.deepEqual(between.sinceStar, { direction: "down", amount: 0.49 });

  const again = diffWatch(
    { priceAtStar: 3.29, lastSeenPrice: 2.5 },
    { price: 2.1, storeId: "aldi", storeName: "Aldi", source: "receipt" },
  );
  assert.equal(again.dropAmount, 0.4);
  assert.equal(again.badge, "Price dropped $0.40 at Aldi");
  assert.equal(again.sinceStar.amount, 1.19);

  assert.equal(diffWatch(saved, null).unseenDrop, false);
  assert.equal(diffWatch({ priceAtStar: null, lastSeenPrice: null }, dropped).unseenDrop, false);
  assert.equal(diffWatch(saved, { price: 3.29, storeId: "aldi", storeName: "Aldi" }).sinceStar.direction, "same");
});

test("cheapest quote is the lowest chain price", () => {
  const options = {
    today: TODAY,
    weeklyAds: true,
    loyalty: { foodlion: false, harristeeter: false, lowes: false, target: false, lidl: false },
    overrides: {},
    receipts: {},
    community: [],
  };
  const best = cheapestQuote("milk", "store", options);
  let low = Infinity;
  for (const chain of chains) {
    const quote = quoteUnit("milk", chain.id, "store", options);
    if (quote) low = Math.min(low, quote.price);
  }
  assert.equal(best.price, low);
  assert.ok(best.storeName);
  assert.equal(best.source, "estimate");
  assert.equal(best.asOf, "2026-10-18");
});

test("watch list stays on this phone and out of the share link", () => {
  const state = sanitizeState({
    lines: [{ itemId: "milk", qty: 1, tier: "store" }],
    watch: [
      { itemId: "milk", tier: "store", priceAtStar: 2.85, lastSeenPrice: 2.5, storeAtStar: "aldi", lastSeenStore: "aldi", starredAt: "2026-12-01", asOfAtStar: "2026-10-18", sourceAtStar: "estimate" },
      { itemId: "milk", tier: "store", priceAtStar: 9 },
      { itemId: "nope", tier: "store", priceAtStar: 1 },
      { itemId: "towels", tier: "nope" },
      { itemId: "bread", tier: "store", priceAtStar: 900, starredAt: "yesterday" },
    ],
  });
  assert.equal(state.watch.length, 2);
  assert.equal(state.watch[0].itemId, "milk");
  assert.equal(state.watch[0].lastSeenPrice, 2.5);
  assert.equal(state.watch[0].starredAt, "2026-12-01");
  assert.equal(state.watch[1].itemId, "bread");
  assert.equal(state.watch[1].priceAtStar, null);
  assert.equal(state.watch[1].starredAt, "");
  const decoded = decodeShare(`#s=${encodeShare(state)}`);
  assert.deepEqual(decoded.watch, []);
  assert.ok(decoded.lines.length);
});
