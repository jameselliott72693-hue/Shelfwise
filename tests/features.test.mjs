import test from "node:test";
import assert from "node:assert/strict";
import { deals, loyaltyFreshness, DEAL_THROUGH } from "../data/deals.js";
import { meals } from "../data/meals.js";
import { itemById, presetById } from "../data/items.js";
import { prices } from "../data/prices.js";
import { quoteUnit, scoreTrip, SPLIT_MIN_SAVE } from "../js/calc.js";
import { doorQuote, doorRank, breakevenCart, doorBreakeven, DEFAULT_TIME_VALUE } from "../js/door.js";
import { budgetBar } from "../js/budget.js";
import { stockUpQuote, STOCK_UP_RATIO } from "../js/stock.js";
import { mergeMealLines, addMealLines, haveKeysFromLines } from "../js/meals.js";
import { defaultState, sanitizeState } from "../js/storage.js";
import { townById } from "../data/towns.js";

const origin = {
  lat: townById.summerfield.lat,
  lng: townById.summerfield.lng,
  label: "Summerfield",
};

function options(extra = {}) {
  return {
    today: "2026-12-17",
    weeklyAds: true,
    loyalty: { foodlion: true, harristeeter: true, lowes: true, target: true, lidl: true, publix: true },
    overrides: {},
    receipts: {},
    community: [],
    drive: { mode: "mpg", mpg: 26, gasPrice: 3.609, roadFactor: 1.3, perMile: 0.139 },
    origin,
    priority: "balanced",
    splitMinSave: 8,
    timeValue: 12,
    lines: presetById.family.lines.map((line) => ({ ...line })),
    ...extra,
  };
}

test("loyalty freshness reports the December 16–22 week and the expired state", () => {
  assert.equal(deals.length, 12);
  const live = loyaltyFreshness("2026-12-17");
  assert.equal(live.anyCurrent, true);
  assert.equal(live.allExpired, false);
  assert.equal(live.lastValid, DEAL_THROUGH);
  const expired = loyaltyFreshness("2026-12-24");
  assert.equal(expired.allExpired, true);
  assert.equal(expired.current, 0);
  assert.equal(expired.expired, 12);
  assert.equal(expired.lastValid, "2026-12-22");
  const on = quoteUnit("cereal", "publix", "name", options({ today: "2026-12-17" }));
  const off = quoteUnit("cereal", "publix", "name", options({ today: "2026-12-24" }));
  assert.equal(on.source, "bogo");
  assert.notEqual(off.source, "bogo");
  assert.equal(off.price, prices.cereal.publix.name);
  assert.equal(off.expiredDeal.validThrough, "2026-12-22");
  const tripOn = scoreTrip(options({ today: "2026-12-17", lines: [{ itemId: "cereal", qty: 1, tier: "name" }] }));
  const tripOff = scoreTrip(options({ today: "2026-12-24", lines: [{ itemId: "cereal", qty: 1, tier: "name" }] }));
  const shelfOn = tripOn.stores.find((store) => store.id === "publix").shelf;
  const shelfOff = tripOff.stores.find((store) => store.id === "publix").shelf;
  assert.ok(shelfOff > shelfOn);
});

test("door-to-door math prices in-store, curbside, and delivery without NaN", () => {
  const result = scoreTrip(options());
  assert.ok(result.winner);
  const instore = doorQuote(result.winner, { mode: "instore", timeValue: DEFAULT_TIME_VALUE, tip: "none", memberships: {} });
  assert.equal(instore.available, true);
  assert.equal(Number.isFinite(instore.total), true);
  assert.ok(instore.total > result.winner.shelf);
  const walmart = result.stores.find((store) => store.id === "walmart");
  const curb = doorQuote(walmart, { mode: "curbside", timeValue: 12, tip: "flat5", memberships: {} });
  assert.equal(curb.available, true);
  assert.ok(curb.fee >= 0);
  assert.equal(curb.tip, 5);
  const aldi = result.stores.find((store) => store.id === "aldi");
  const aldiCurb = doorQuote(aldi, { mode: "curbside", timeValue: 12, tip: "none", memberships: {} });
  assert.equal(aldiCurb.available, false);
  const ranked = doorRank(result.stores, { mode: "delivery", timeValue: 12, tip: "none", memberships: {} });
  assert.ok(ranked.winner);
  assert.equal(Number.isFinite(ranked.winner.quote.total), true);
  const even = breakevenCart({ instoreFixed: 10, otherFixed: 4, markupRate: 0 });
  assert.equal(even.kind, "always");
  const never = breakevenCart({ instoreFixed: 3, otherFixed: 12, markupRate: 0 });
  assert.equal(never.kind, "never");
  const below = breakevenCart({ instoreFixed: 12, otherFixed: 4, markupRate: 0.1 });
  assert.equal(below.kind, "below");
  assert.equal(below.shelf, 80);
  const compare = doorBreakeven(walmart, { mode: "delivery", timeValue: 12, tip: "none", memberships: {} });
  assert.equal(Number.isFinite(compare.delta), true);
  const empty = scoreTrip(options({ lines: [] }));
  assert.equal(empty.winner, null);
  assert.equal(doorRank(empty.stores, { mode: "delivery" }).winner, null);
});

test("split trip uses a loop detour and the $8 default threshold", () => {
  assert.equal(SPLIT_MIN_SAVE, 8);
  const result = scoreTrip(options());
  assert.ok(result.split);
  assert.equal(result.split.minSave, 8);
  assert.ok(result.split.loopMiles > result.winner.distance.roundTrip);
  assert.equal(Number.isFinite(result.split.extraTime), true);
  assert.equal(result.split.groups[0].items.length > 0, true);
  assert.equal(result.split.groups[1].items.length > 0, true);
  const strict = scoreTrip(options({ splitMinSave: 80 }));
  assert.equal(strict.split.worthIt, false);
  const loose = scoreTrip(options({ splitMinSave: 0 }));
  if (loose.split.net > 0) assert.equal(loose.split.worthIt, true);
});

test("budget bar and stock-up radar stay honest", () => {
  const under = budgetBar(90, 150, true);
  assert.equal(under.over, false);
  assert.equal(under.left, 60);
  const over = budgetBar(180, 150, true);
  assert.equal(over.over, true);
  assert.equal(over.gap, 30);
  assert.equal(budgetBar(90, 150, false), null);
  assert.equal(budgetBar(null, 150, true), null);

  const baseline = prices.cereal.publix.name;
  const live = quoteUnit("cereal", "publix", "name", options({ today: "2026-12-17" }));
  const signal = stockUpQuote(live, "cereal", "publix", "name");
  assert.ok(signal);
  assert.ok(live.price <= baseline * STOCK_UP_RATIO + 0.001);
  const expired = quoteUnit("cereal", "publix", "name", options({ today: "2026-12-24" }));
  assert.equal(stockUpQuote(expired, "cereal", "publix", "name"), null);
  const estimate = quoteUnit("milk", "aldi", "store", options({ today: "2026-12-24", weeklyAds: false }));
  assert.equal(estimate.source, "estimate");
  assert.equal(stockUpQuote(estimate, "milk", "aldi", "store"), null);
  const receipt = stockUpQuote({ price: 1.5, source: "receipt" }, "milk", "aldi", "store");
  assert.ok(receipt);
  assert.ok(receipt.pct >= 20);
});

test("meal templates map to catalog ids and merge overlapping quantities", () => {
  assert.equal(meals.length, 6);
  for (const meal of meals) {
    assert.equal(meal.serves, 5);
    for (const line of meal.lines) {
      assert.ok(itemById[line.itemId], `${meal.id} ${line.itemId}`);
    }
  }
  const merged = mergeMealLines(["tacos", "burgers"]);
  const beef = merged.find((line) => line.itemId === "beef" && line.tier === "store");
  assert.equal(beef.qty, 4);
  const cheddar = merged.find((line) => line.itemId === "cheddar");
  assert.equal(cheddar.qty, 2);
  const skipped = mergeMealLines(["tacos"], haveKeysFromLines([{ itemId: "beef", qty: 1, tier: "store", have: true }]));
  assert.equal(skipped.some((line) => line.itemId === "beef"), false);
  const added = addMealLines([{ itemId: "beef", qty: 1, tier: "store" }], [{ itemId: "beef", qty: 2, tier: "store" }, { itemId: "salsa", qty: 1, tier: "store" }]);
  assert.equal(added.lines.find((line) => line.itemId === "beef").qty, 3);
  assert.equal(added.added, 1);
  const trip = scoreTrip(options({ lines: mergeMealLines(["pasta", "sheetpan"]) }));
  assert.ok(trip.winner);
  assert.equal(Number.isFinite(trip.winner.allIn), true);
});

test("blank default list and new persisted settings stay safe", () => {
  const blank = defaultState();
  assert.deepEqual(blank.lines, []);
  assert.equal(blank.shopMode, "instore");
  assert.equal(blank.splitMinSave, 8);
  assert.equal(blank.budgetOn, false);
  const empty = scoreTrip(options({ lines: blank.lines }));
  assert.equal(empty.winner, null);
  assert.equal(empty.stores.length, 0);
  const clean = sanitizeState({ shopMode: "delivery", timeValue: 15, splitMinSave: 10, mealIds: ["tacos", "nope"], householdCode: "ab12cd" });
  assert.equal(clean.shopMode, "delivery");
  assert.equal(clean.timeValue, 15);
  assert.equal(clean.splitMinSave, 10);
  assert.deepEqual(clean.mealIds, ["tacos"]);
  assert.equal(clean.householdCode, "AB12CD");
});
