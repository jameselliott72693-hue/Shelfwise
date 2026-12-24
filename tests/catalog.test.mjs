import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  items,
  itemById,
  aisles,
  aisleLabel,
  brandOptions,
  filterCatalog,
  presets,
} from "../data/items.js";
import { chains, chainById } from "../data/stores.js";
import { prices, weeklyAds } from "../data/prices.js";
import { parseSize, unitPrice, formatUnitPrice } from "../js/units.js";
import { snapEligible, SNAP_AISLES } from "../js/snap.js";
import { addLine, setLineTier, useStoreBrand, sanitizeState, LIST_LIMIT } from "../js/storage.js";
import { scoreTrip } from "../js/calc.js";
import { presetById } from "../data/items.js";
import { townById } from "../data/towns.js";

const STORES = ["aldi", "lidl", "walmart", "foodlion", "target", "lowes", "harristeeter", "publix"];
const NON_FOOD = new Set(["Household", "Personal", "Pet"]);

test("the catalog covers everyday aisles and every chain", () => {
  assert.equal(chains.length, 8);
  assert.deepEqual([...chains.map((chain) => chain.id)].sort(), [...STORES].sort());
  assert.ok(items.length >= 200, `expected a large catalog, got ${items.length}`);
  const ids = new Set();
  for (const entry of items) {
    assert.equal(ids.has(entry.id), false, entry.id);
    ids.add(entry.id);
    assert.match(entry.id, /^[a-z][a-z0-9]+$/);
    assert.ok(aisles.includes(entry.aisle), entry.id);
    assert.ok(["produce", "meat", "other"].includes(entry.department), entry.id);
    assert.equal(typeof entry.name, "string");
    assert.ok(entry.base > 0 && entry.base < 80, entry.id);
  }
  for (const aisle of aisles) {
    assert.ok(items.some((entry) => entry.aisle === aisle), aisle);
  }
});

test("every package has a finite unit price and a price at all eight chains", () => {
  for (const entry of items) {
    assert.ok(parseSize(entry.size), `${entry.id} ${entry.size}`);
    const unit = unitPrice(entry.base, entry.size);
    assert.ok(unit && Number.isFinite(unit.per) && unit.per > 0, entry.id);
    const label = formatUnitPrice(entry.base, entry.size);
    assert.equal(label.includes("NaN"), false, entry.id);
    assert.ok(label.startsWith("$"), entry.id);
    if (entry.premiumSize) {
      assert.ok(unitPrice(entry.premiumBase, entry.premiumSize), entry.id);
    }
    for (const storeId of STORES) {
      const cell = prices[entry.id][storeId];
      assert.ok(cell, `${entry.id} ${storeId}`);
      assert.ok(Number.isFinite(cell.store) && cell.store > 0, `${entry.id} ${storeId} store`);
      for (const tier of ["name", "premium"]) {
        const value = cell[tier];
        if (value == null) continue;
        assert.ok(Number.isFinite(value) && value > 0, `${entry.id} ${storeId} ${tier}`);
        const size = tier === "premium" && entry.premiumSize ? entry.premiumSize : entry.size;
        const priced = unitPrice(value, size);
        assert.ok(priced && Number.isFinite(priced.per) && priced.per > 0, `${entry.id} ${tier}`);
      }
    }
  }
  assert.equal(unitPrice(8.99, "750 ml").unit, "fl oz");
  assert.equal(unitPrice(1.79, "1 bunch").unit, "bunch");
  assert.equal(formatUnitPrice(itemById.wine.base, itemById.wine.size).includes("NaN"), false);
});

test("SNAP flags follow food versus household, personal care, and pet", () => {
  for (const entry of items) {
    if (NON_FOOD.has(entry.aisle)) assert.equal(snapEligible(entry), false, entry.id);
    if (entry.snap === false) assert.equal(snapEligible(entry), false, entry.id);
    if (entry.snap !== false && SNAP_AISLES[entry.aisle] === true) assert.equal(snapEligible(entry), true, entry.id);
  }
  assert.equal(snapEligible(itemById.formula), true);
  assert.equal(snapEligible(itemById.babypouches), true);
  assert.equal(snapEligible(itemById.diapers), false);
  assert.equal(snapEligible(itemById.vitamins), false);
  assert.equal(snapEligible(itemById.ibuprofen), false);
  assert.equal(snapEligible(itemById.rotisserie), false);
  assert.equal(snapEligible(itemById.beer), false);
  assert.equal(snapEligible(itemById.litter), false);
  assert.equal(aisleLabel("Baby"), "Baby & kids");
  assert.equal(aisleLabel("Personal"), "Personal care");
  assert.equal(aisleLabel("Canned"), "Canned & jarred");
});

test("search finds items past the old 24-row cap and can browse a whole aisle", () => {
  assert.deepEqual(filterCatalog({}), []);
  const produce = filterCatalog({ aisle: "Produce" });
  assert.ok(produce.length > 24, produce.length);
  assert.ok(produce.every((entry) => entry.aisle === "Produce"));
  assert.ok(produce.some((entry) => entry.id === "bananas"));
  assert.ok(produce.some((entry) => entry.id === "carrots"));
  const tide = filterCatalog({ query: "tide" });
  assert.ok(tide.some((entry) => entry.id === "detergent"));
  assert.ok(tide.some((entry) => entry.id === "pods"));
  const cheerios = filterCatalog({ brand: "Cheerios" });
  assert.ok(cheerios.some((entry) => entry.id === "cereal"));
  const brands = brandOptions();
  for (const name of ["Cheerios", "Duke's", "Tide", "Coca-Cola", "Organic"]) {
    assert.ok(brands.includes(name), name);
  }
  assert.equal(brands[0], "Cheerios");
});

test("adding lines stops at the saved list cap and tier changes do not duplicate", () => {
  let lines = [];
  for (let i = 0; i < LIST_LIMIT; i += 1) {
    const result = addLine(lines, items[i].id, "store");
    assert.equal(result.added, true);
    lines = result.lines;
  }
  const blocked = addLine(lines, items[LIST_LIMIT].id, "store");
  assert.equal(blocked.added, false);
  assert.equal(blocked.reason, "limit");
  assert.equal(blocked.lines.length, LIST_LIMIT);
  const bumped = addLine([{ itemId: "milk", qty: 2, tier: "store" }], "milk", "store");
  assert.equal(bumped.lines.length, 1);
  assert.equal(bumped.lines[0].qty, 3);

  const merged = setLineTier([
    { itemId: "milk", qty: 2, tier: "store" },
    { itemId: "milk", qty: 1, tier: "name" },
  ], 1, "store");
  assert.equal(merged.length, 1);
  assert.equal(merged[0].tier, "store");
  assert.equal(merged[0].qty, 3);
  const filled = useStoreBrand([
    { itemId: "cereal", qty: 1, tier: "store" },
    { itemId: "cereal", qty: 2, tier: "name" },
  ], [{ itemId: "cereal", tier: "name" }]);
  assert.equal(filled.length, 1);
  assert.equal(filled[0].qty, 3);

  const saved = sanitizeState({
    lines: Array.from({ length: 90 }, (_, index) => ({
      itemId: index % 2 ? "bread" : "milk",
      qty: 1,
      tier: "store",
    })),
  });
  assert.equal(saved.lines.length, LIST_LIMIT);
  const cleared = sanitizeState({ lines: [] });
  assert.deepEqual(cleared.lines, []);
  const corrupt = sanitizeState({ lines: [{ itemId: "nope", qty: 1, tier: "store" }] });
  assert.deepEqual(corrupt.lines, []);
});

test("preset lines, weekly ads, and a December trip still price", () => {
  for (const preset of presets) {
    for (const line of preset.lines) assert.ok(itemById[line.itemId], `${preset.id} ${line.itemId}`);
  }
  for (const ad of weeklyAds) {
    assert.ok(itemById[ad.itemId], ad.itemId);
    assert.ok(chainById[ad.storeId], ad.storeId);
    assert.ok(ad.price > 0);
  }
  const origin = { lat: townById.summerfield.lat, lng: townById.summerfield.lng, label: "Summerfield" };
  const result = scoreTrip({
    lines: presetById.family.lines.map((line) => ({ ...line })),
    origin,
    priority: "balanced",
    weeklyAds: true,
    loyalty: { foodlion: true, harristeeter: true, lowes: true, target: true, lidl: true },
    overrides: {},
    drive: { mode: "mpg", mpg: 26, gasPrice: 3.609, roadFactor: 1.3, perMile: 0.139 },
    today: "2026-12-17",
  });
  assert.ok(result.winner);
  for (const store of result.stores) {
    assert.equal(store.ads, 0);
    assert.equal(Number.isFinite(store.allIn), true);
    assert.equal(Number.isFinite(store.shelf), true);
  }
});

test("the service worker cache bumped so phones pick up the blank list", () => {
  const sw = readFileSync(new URL("../sw.js", import.meta.url), "utf8");
  assert.match(sw, /const CACHE = "shelfwise-shell-v11"/);
  assert.match(sw, /data\/deals\.js/);
  assert.match(sw, /data\/meals\.js/);
  assert.match(sw, /js\/door\.js/);
  assert.match(sw, /js\/meals\.js/);
  assert.match(sw, /path\.includes\("\/data\/"\)/);
  assert.match(sw, /data\/items\.js/);
  assert.match(sw, /data\/more-items\.js/);
  assert.equal(sw.includes("shelfwise-shell-v10"), false);
});
