import test from "node:test";
import assert from "node:assert/strict";
import { groupByAisle } from "../js/group.js";
import { defaultUi, sanitizeUi } from "../js/ui.js";
import { aisles, itemById, presetById } from "../data/items.js";
import { scoreTrip } from "../js/calc.js";
import { townById } from "../data/towns.js";

test("rows stay in catalog aisle order and keep their original indexes", () => {
  const rows = [
    { itemId: "milk", qty: 1 },
    { itemId: "bananas", qty: 2 },
    { itemId: "eggs", qty: 1 },
    { itemId: "missing-item", qty: 4 },
  ];
  const groups = groupByAisle(rows);
  assert.deepEqual(groups.map((group) => group.aisle), ["Produce", "Dairy", "Other"]);
  assert.deepEqual(aisles.indexOf("Produce") < aisles.indexOf("Dairy"), true);
  assert.equal(groups[0].items[0].index, 1);
  assert.equal(groups[0].items[0].row.itemId, "bananas");
  assert.deepEqual(groups[1].items.map((item) => item.index), [0, 2]);
  assert.equal(groups[2].items[0].entry, null);
  assert.equal(groups[2].qty, 4);
  assert.equal(groups[0].subtotal, null);
  assert.equal(groups[0].priced, 0);
  assert.equal(groups[0].unpriced, 0);
});

test("family week counts and shelf subtotals follow the scored lines", () => {
  const lines = presetById.family.lines.map((line) => ({ ...line }));
  const groups = groupByAisle(lines, (line) => itemById[line.itemId].base * line.qty);
  const byAisle = Object.fromEntries(groups.map((group) => [group.aisle, group]));
  assert.deepEqual(groups.map((group) => group.aisle), ["Produce", "Meat", "Dairy", "Frozen", "Pantry", "Drinks"]);
  for (const aisle of ["Produce", "Meat", "Dairy", "Frozen", "Pantry", "Drinks"]) {
    const expected = lines.filter((line) => itemById[line.itemId].aisle === aisle);
    assert.equal(byAisle[aisle].count, expected.length);
    assert.equal(byAisle[aisle].qty, expected.reduce((sum, line) => sum + line.qty, 0));
    const cents = expected.reduce((sum, line) => sum + Math.round(itemById[line.itemId].base * line.qty * 100), 0);
    assert.equal(byAisle[aisle].subtotal, cents / 100);
    assert.equal(byAisle[aisle].unpriced, 0);
  }
  assert.equal(byAisle.Produce.items[0].row.itemId, "bananas");
  assert.equal(groups.reduce((sum, group) => sum + group.count, 0), lines.length);
});

test("null is unpriced and zero is a real subtotal", () => {
  const rows = [
    { itemId: "milk", qty: 2 },
    { itemId: "eggs", qty: 1 },
  ];
  const partial = groupByAisle(rows, (row) => (row.itemId === "milk" ? null : 2.5));
  assert.equal(partial[0].aisle, "Dairy");
  assert.equal(partial[0].priced, 1);
  assert.equal(partial[0].unpriced, 1);
  assert.equal(partial[0].subtotal, 2.5);
  assert.equal(partial[0].qty, 3);

  const free = groupByAisle(rows, () => 0);
  assert.equal(free[0].subtotal, 0);
  assert.equal(free[0].priced, 2);
  assert.equal(free[0].unpriced, 0);
});

test("category subtotals add up to the scored shelf", () => {
  const origin = { lat: townById.summerfield.lat, lng: townById.summerfield.lng, label: "Summerfield" };
  const result = scoreTrip({
    lines: presetById.family.lines.map((line) => ({ ...line })),
    origin,
    priority: "balanced",
    weeklyAds: true,
    loyalty: { foodlion: true, harristeeter: true, lowes: true, target: true, lidl: true },
    overrides: {},
    drive: { mode: "mpg", mpg: 26, gasPrice: 3.609, roadFactor: 1.3, perMile: 0.139 },
    today: "2026-10-20",
  });
  const store = result.winner;
  const groups = groupByAisle(store.priced, (row) => row.lineShelf);
  const cents = groups.reduce((sum, group) => sum + Math.round(group.subtotal * 100), 0);
  assert.equal(cents, Math.round(store.shelf * 100));
  assert.equal(groups.reduce((sum, group) => sum + group.count, 0), store.priced.length);
});

test("empty and messy rows do not throw or mutate the list", () => {
  assert.deepEqual(groupByAisle(undefined), []);
  assert.deepEqual(groupByAisle([]), []);
  const rows = [{ itemId: "bread", qty: 1 }, null, "nope"];
  const snapshot = JSON.parse(JSON.stringify(rows));
  const groups = groupByAisle(rows, () => 1.26);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].aisle, "Pantry");
  assert.equal(groups[0].count, 1);
  assert.equal(groups[0].subtotal, 1.26);
  assert.deepEqual(rows, snapshot);
});

test("an aisle outside the catalog list is kept, ahead of Other", () => {
  const groups = groupByAisle([
    { itemId: "nope", qty: 1 },
    { itemId: "milk", qty: 1 },
  ]);
  assert.deepEqual(groups.map((group) => group.aisle), ["Dairy", "Other"]);
});

test("section memory rejects unknown panels and non-boolean open flags", () => {
  assert.deepEqual(sanitizeUi(null), defaultUi());
  assert.equal(sanitizeUi({ panel: "stores", rankAll: true, open: { "list:Produce": true } }).panel, "stores");
  assert.equal(sanitizeUi({ panel: "nope" }).panel, "rank");
  assert.equal(sanitizeUi({ rankAll: "yes" }).rankAll, false);
  assert.equal(sanitizeUi({ rankAll: true }).rankAll, true);
  const open = sanitizeUi({
    open: {
      "list:Produce": true,
      "store:Dairy": false,
      loyalty: true,
      "has space": true,
      "<script>": true,
      1: true,
    },
  }).open;
  assert.deepEqual(open, { "list:Produce": true, "store:Dairy": false, loyalty: true });
});
