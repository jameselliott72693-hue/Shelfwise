import test from "node:test";
import assert from "node:assert/strict";
import { presetById, presets, cloneLines } from "../data/items.js";
import { scoreTrip } from "../js/calc.js";
import { townById } from "../data/towns.js";
import {
  defaultState,
  loadState,
  saveState,
  sanitizeState,
  encodeShare,
  decodeShare,
  STORAGE_KEY,
} from "../js/storage.js";

const memory = new Map();

function installStorage() {
  memory.clear();
  globalThis.localStorage = {
    getItem(key) {
      return memory.has(key) ? memory.get(key) : null;
    },
    setItem(key, value) {
      memory.set(key, String(value));
    },
    removeItem(key) {
      memory.delete(key);
    },
  };
}

const origin = {
  lat: townById.summerfield.lat,
  lng: townById.summerfield.lng,
  label: "Summerfield",
};

function tripOptions(lines) {
  return {
    lines,
    origin,
    priority: "balanced",
    weeklyAds: true,
    loyalty: { foodlion: true, harristeeter: true, lowes: true, target: true, lidl: true, publix: true },
    overrides: {},
    receipts: {},
    community: [],
    drive: { mode: "mpg", mpg: 26, gasPrice: 3.609, roadFactor: 1.3, perMile: 0.139 },
    today: "2026-12-17",
  };
}

test("fresh state defaults to a blank list", () => {
  installStorage();
  assert.deepEqual(defaultState().lines, []);
  assert.deepEqual(loadState().lines, []);
  const emptyTrip = scoreTrip(tripOptions(defaultState().lines));
  assert.equal(emptyTrip.winner, null);
  assert.equal(emptyTrip.stores.length, 0);
  assert.equal(emptyTrip.split, null);
});

test("presets still load cleanly onto a blank list", () => {
  for (const preset of presets) {
    const lines = cloneLines(preset.lines);
    assert.ok(lines.length > 0, preset.id);
    const result = scoreTrip(tripOptions(lines));
    assert.ok(result.winner, preset.id);
    assert.equal(Number.isFinite(result.winner.allIn), true, preset.id);
    assert.equal(Number.isFinite(result.winner.shelf), true, preset.id);
  }
  assert.equal(presetById.family.name, "Family week");
  assert.equal(presetById.usuals.name, "Family Usuals");
  assert.equal(presetById.sandwiches.name, "Craft Sandwich Night for 5");
  assert.equal(presetById.restock.name, "Pantry & Baby Restock");
});

test("shared URL links still populate a list", () => {
  const shared = {
    ...defaultState(),
    townId: "greensboro",
    lines: cloneLines(presetById.family.lines),
  };
  const decoded = decodeShare(`#s=${encodeShare(shared)}`);
  assert.ok(decoded);
  assert.equal(decoded.townId, "greensboro");
  assert.equal(decoded.lines.length, presetById.family.lines.length);
  assert.equal(decoded.lines[0].itemId, "milk");
  const result = scoreTrip(tripOptions(decoded.lines));
  assert.ok(result.winner);
  assert.equal(Number.isFinite(result.winner.allIn), true);

  const blankShare = decodeShare(`#s=${encodeShare(defaultState())}`);
  assert.deepEqual(blankShare.lines, []);
});

test("existing saved lists persist and are not replaced by a blank default", () => {
  installStorage();
  const savedLines = cloneLines(presetById.usuals.lines);
  saveState({ ...defaultState(), lines: savedLines, townId: "high-point" });
  const loaded = loadState();
  assert.equal(loaded.townId, "high-point");
  assert.equal(loaded.lines.length, savedLines.length);
  assert.equal(loaded.lines[0].itemId, savedLines[0].itemId);
  assert.equal(loaded.lines.at(-1).itemId, savedLines.at(-1).itemId);

  const raw = JSON.parse(localStorage.getItem(STORAGE_KEY));
  assert.equal(raw.lines.length, savedLines.length);

  const sanitized = sanitizeState({
    townId: "burlington",
    lines: cloneLines(presetById.restock.lines),
  });
  assert.equal(sanitized.lines.length, presetById.restock.lines.length);
  assert.equal(sanitized.townId, "burlington");
});

test("a saved empty list stays empty", () => {
  installStorage();
  saveState({ ...defaultState(), lines: [] });
  assert.deepEqual(loadState().lines, []);
});
