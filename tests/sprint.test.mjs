import test from "node:test";
import assert from "node:assert/strict";
import { prices } from "../data/prices.js";
import { presetById } from "../data/items.js";
import { quoteUnit, scoreTrip } from "../js/calc.js";
import { linePay } from "../js/loyalty.js";
import { cartSummary } from "../js/shop.js";
import { aisleChecklist } from "../js/checklist.js";
import { explainMatch, parseReceiptText, suggestItems } from "../js/receipt.js";
import { sanitizeState, encodeShare, decodeShare, exportBackup, importBackup, SCHEMA_VERSION } from "../js/storage.js";
import { validateShelfData, priceJump } from "../js/health.js";

const TODAY = "2026-12-17";
const origin = { lat: 36.0726, lng: -79.792, label: "Greensboro" };

function options(extra = {}) {
  return {
    today: TODAY,
    weeklyAds: true,
    loyalty: { foodlion: true, harristeeter: true, lowes: true, target: true, lidl: true, publix: true },
    overrides: {},
    receipts: {},
    community: [],
    drive: { mode: "mpg", mpg: 26, gasPrice: 3.609, roadFactor: 1.3 },
    origin,
    priority: "balanced",
    ...extra,
  };
}

test("NC Publix BOGO rings one item at half off, and the toggle removes it", () => {
  const regular = prices.cereal.publix.name;
  const on = quoteUnit("cereal", "publix", "name", options());
  const off = quoteUnit("cereal", "publix", "name", options({
    loyalty: { publix: false },
  }));
  assert.equal(on.source, "bogo");
  assert.equal(on.deal.mode, "half-each");
  assert.equal(on.price, Math.round(regular * 50) / 100);
  assert.equal(linePay(on, 1), on.price);
  assert.equal(off.price, regular);
  assert.equal(off.deal, undefined);
  const tripOn = scoreTrip(options({ lines: [{ itemId: "cereal", qty: 1, tier: "name" }] }));
  const tripOff = scoreTrip(options({
    lines: [{ itemId: "cereal", qty: 1, tier: "name" }],
    loyalty: { publix: false },
  }));
  const shelfOn = tripOn.stores.find((store) => store.id === "publix").shelf;
  const shelfOff = tripOff.stores.find((store) => store.id === "publix").shelf;
  assert.equal(shelfOn, on.price);
  assert.ok(shelfOff > shelfOn);
});

test("Harris Teeter e-VIC BOGO charges for one of every two", () => {
  const quote = quoteUnit("yogurt", "harristeeter", "name", options());
  assert.equal(quote.deal.mode, "must-buy-2");
  assert.equal(linePay(quote, 1), quote.price);
  assert.equal(linePay(quote, 2), quote.price);
  assert.equal(linePay(quote, 3), Math.round(quote.price * 2 * 100) / 100);
  const off = quoteUnit("yogurt", "harristeeter", "name", options({
    loyalty: { harristeeter: false },
  }));
  assert.equal(off.deal, undefined);
  assert.equal(linePay(off, 2), Math.round(off.price * 2 * 100) / 100);
});

test("Food Lion MVP multi-buy and Lowes Fresh Rewards follow the card", () => {
  const butter = quoteUnit("butter", "foodlion", "store", options());
  assert.equal(butter.source, "deal");
  assert.equal(linePay(butter, 1), 2.99);
  assert.equal(linePay(butter, 2), 5);
  assert.equal(linePay(butter, 3), 7.99);
  const plain = quoteUnit("butter", "foodlion", "store", options({ loyalty: { foodlion: false } }));
  assert.ok(plain.price > 2.99);
  const bacon = quoteUnit("bacon", "lowes", "store", options());
  const baconOff = quoteUnit("bacon", "lowes", "store", options({ loyalty: { lowes: false } }));
  assert.equal(bacon.price, 4.99);
  assert.equal(bacon.source, "deal");
  assert.ok(baconOff.price > bacon.price);
});

test("a share link round-trips the basket, quantities, tiers, town, and already-have", () => {
  const state = sanitizeState({
    townId: "greensboro",
    lines: [
      { itemId: "milk", qty: 3, tier: "name", have: true },
      { itemId: "bread", qty: 2, tier: "store" },
    ],
    watch: [{ itemId: "eggs", tier: "store", priceAtStar: 2 }],
    priority: "quality",
  });
  const back = decodeShare(`#s=${encodeShare(state)}`);
  assert.equal(back.townId, "greensboro");
  assert.equal(back.priority, "quality");
  assert.equal(back.lines[0].itemId, "milk");
  assert.equal(back.lines[0].qty, 3);
  assert.equal(back.lines[0].tier, "name");
  assert.equal(back.lines[0].have, true);
  assert.equal(back.lines[1].qty, 2);
  assert.equal(back.lines[1].tier, "store");
  assert.equal(back.lines[1].have, undefined);
  assert.deepEqual(back.watch, []);
  assert.deepEqual(back.cart, []);
});

test("already have stays off the shelf and the in-store cart", () => {
  const lines = [
    { itemId: "milk", qty: 2, tier: "store" },
    { itemId: "eggs", qty: 1, tier: "store", have: true },
  ];
  const both = scoreTrip(options({ lines }));
  const milkOnly = scoreTrip(options({ lines: [{ itemId: "milk", qty: 2, tier: "store" }] }));
  for (const id of ["aldi", "publix", "foodlion"]) {
    assert.equal(
      both.stores.find((store) => store.id === id).shelf,
      milkOnly.stores.find((store) => store.id === id).shelf,
    );
  }
  const store = both.stores.find((entry) => entry.id === "foodlion");
  assert.equal(store.priced.some((row) => row.itemId === "eggs"), false);
  const summary = cartSummary({
    lines,
    priced: store.priced,
    checked: ["milk:store"],
    cap: 5,
  });
  assert.equal(summary.inCart, store.shelf);
  assert.equal(summary.estimated, store.shelf);
  assert.equal(summary.cartCount, 1);
  assert.equal(summary.over, store.shelf > 5);
  const none = cartSummary({ lines, priced: store.priced, checked: [], cap: 150 });
  assert.equal(none.inCart, 0);
  assert.equal(none.estimated, store.shelf);
  assert.equal(none.over, false);
});

test("the aisle checklist names the winner and budget swaps", () => {
  const lines = [{ itemId: "coke", qty: 1, tier: "name" }, { itemId: "milk", qty: 1, tier: "store", have: true }];
  const result = scoreTrip(options({ lines }));
  const text = aisleChecklist({
    lines,
    store: result.winner,
    placeLabel: "Greensboro",
    plan: {
      active: true,
      cap: 1,
      basket: result.winner.shelf,
      over: true,
      gap: 4,
      storeName: result.winner.name,
      swaps: [{ kind: "brand", qty: 1, name: "Cola", fromTier: "name", savings: 2.5 }],
    },
  });
  assert.match(text, new RegExp(`Winner: ${result.winner.name}`));
  assert.match(text, /Town: Greensboro/);
  assert.match(text, /\[x\] 1 × Whole milk/);
  assert.match(text, /\[ \] 1 × Cola/);
  assert.match(text, /Budget cap \$1\.00/);
  assert.match(text, /store brand, save \$2\.50/);
});

test("receipt typeahead suggests a few items and Campbell's or Quaker stay ambiguous", () => {
  const campbell = explainMatch("CAMPBELL'S");
  assert.equal(campbell.itemId, "");
  const campbellIds = campbell.candidates.map((row) => row.itemId);
  assert.ok(campbellIds.includes("tomatosoup"));
  assert.ok(campbellIds.includes("chickensoup"));
  const quaker = explainMatch("QUAKER");
  assert.equal(quaker.itemId, "");
  const quakerIds = quaker.candidates.map((row) => row.itemId);
  assert.ok(quakerIds.includes("oats"));
  assert.ok(quakerIds.includes("ricecakes"));
  const parsed = parseReceiptText("CAMPBELL'S TOMATO  1.79\nQUAKER  3.79\n");
  assert.equal(parsed.rows[1].itemId, "");
  assert.ok(parsed.rows[1].candidates.length >= 2);
  const suggestions = suggestItems("campbell");
  assert.ok(suggestions.length >= 2);
  assert.ok(suggestions.length <= 8);
  assert.equal(suggestItems("c").length, 0);
  assert.equal(suggestItems("").length, 0);
});

test("family bundles price, and sandwich night has a serving count", () => {
  for (const id of ["usuals", "sandwiches", "restock"]) {
    const preset = presetById[id];
    assert.equal(preset.bundle, true);
    const result = scoreTrip(options({ lines: preset.lines.map((line) => ({ ...line })) }));
    assert.ok(result.winner);
    assert.ok(result.winner.shelf > 0);
  }
  assert.equal(presetById.sandwiches.serves, 5);
  assert.match(presetById.usuals.lines.map((line) => line.itemId).join(" "), /diapers/);
  assert.match(presetById.usuals.lines.map((line) => line.itemId).join(" "), /fruitsnacks/);
  assert.match(presetById.restock.lines.map((line) => line.itemId).join(" "), /formula/);
});

test("backup schema round-trips watch list, receipts, overrides, and preferences", () => {
  const state = sanitizeState({
    townId: "greensboro",
    priority: "price",
    weeklyAds: false,
    loyalty: { foodlion: false, publix: true },
    budgetOn: true,
    budgetCap: 120,
    lines: [{ itemId: "bread", qty: 1, tier: "store", have: true }],
    watch: [{ itemId: "milk", tier: "store", priceAtStar: 2.85, starredAt: "2026-12-01" }],
    receipts: { aldi: { milk: { store: { price: 2.5, date: "2026-12-01" } } } },
    overrides: { aldi: { eggs: { store: 1.25 } } },
  });
  const file = exportBackup(state);
  assert.equal(file.schema, SCHEMA_VERSION);
  assert.equal(file.app, "shelfwise");
  const back = importBackup(file);
  assert.equal(back.townId, "greensboro");
  assert.equal(back.priority, "price");
  assert.equal(back.weeklyAds, false);
  assert.equal(back.loyalty.foodlion, false);
  assert.equal(back.loyalty.publix, true);
  assert.equal(back.budgetCap, 120);
  assert.equal(back.lines[0].have, true);
  assert.equal(back.watch[0].itemId, "milk");
  assert.equal(back.receipts.aldi.milk.store.price, 2.5);
  assert.equal(back.overrides.aldi.eggs.store, 1.25);
  assert.equal(importBackup({ app: "other", schema: 2 }), null);
  assert.equal(priceJump(2, 1), true);
  assert.equal(priceJump(1.4, 1), false);
});

test("the weekly data check accepts the bundled catalog", () => {
  const report = validateShelfData();
  assert.equal(report.ok, true, report.errors.join("\n"));
  assert.ok(report.checked > 200);
});
