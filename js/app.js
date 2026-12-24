import { towns, townById } from "../data/towns.js";
import { chains, chainById } from "../data/stores.js";
import { items, itemById, aisles, presets, presetById, brandOptions, brandLabel, packageSize, cloneLines, aisleLabel, filterCatalog, aisleCounts } from "../data/items.js";
import { PRICE_AS_OF_LABEL } from "../data/prices.js";
import { FEE_NOTE, MEMBERSHIPS, deliveryRows } from "../data/fees.js";
import { GAS_FALLBACK } from "../data/gas.js";
import { scoreTrip, quoteUnit, budgetPlan, MODE_LABEL, QUALITY_RATE, qualityWord, SPLIT_MIN_SAVE } from "./calc.js";
import { loyaltyFreshness } from "../data/deals.js";
import { meals, mealById } from "../data/meals.js";
import { money, miles, esc, priceAge, priceAgeSummary, tierLabel, listText, prettyDate } from "./format.js";
import { cartKey, cartSummary } from "./shop.js";
import { SHOP_MODES, doorRank, doorBreakeven } from "./door.js";
import { budgetBar } from "./budget.js";
import { stockUpQuote, stockUpLabel } from "./stock.js";
import { mergeMealLines, addMealLines, haveKeysFromLines } from "./meals.js";
import { aisleChecklist } from "./checklist.js";
import { formatUnitPrice } from "./units.js";
import { snapEligible, snapSubtotal } from "./snap.js";
import { cheapestQuote, diffWatch, newDropCount } from "./watch.js";
import { loadState, saveState, encodeShare, decodeShare, deviceSession, addLine, setLineTier, useStoreBrand, LIST_LIMIT, SCHEMA_VERSION, exportBackup, importBackup, sanitizeState } from "./storage.js";
import { effectiveGas } from "./gas.js";
import { backendConfigured, fetchHealth, fetchGas, fetchPrices, submitPrices, createInstacartLink, fetchSharedList, saveSharedList } from "./remote.js";
import { parseReceiptText, suggestItems } from "./receipt.js";
import { readReceiptImage } from "./ocr.js";
import { registerServiceWorker, isStandalone, isIosSafari } from "./pwa.js";
import { isPartialNumber } from "./input.js";
import { instacartLinkUrl } from "./links.js";
import { groupByAisle } from "./group.js";
import { PANELS, loadUi, saveUi } from "./ui.js";

const RANK_PREVIEW = 3;
const SNAP_NOTE = "Eligibility follows USDA rules. Check at the register.";
const LOYALTY = [
  { id: "foodlion", name: "Food Lion MVP" },
  { id: "harristeeter", name: "Harris Teeter e-VIC" },
  { id: "lowes", name: "Lowes Foods Fresh Rewards" },
  { id: "publix", name: "NC Publix BOGO" },
  { id: "target", name: "Target Circle" },
  { id: "lidl", name: "Lidl Plus" },
];
const WEIGHTS = [
  { id: "price", label: "Cheapest" },
  { id: "balanced", label: "Balanced" },
  { id: "quality", label: "Quality-first" },
];

let state = loadState();
const shared = decodeShare(location.hash);
if (shared) {
  state = {
    ...state,
    townId: shared.townId,
    geo: shared.geo,
    priority: shared.priority,
    weeklyAds: shared.weeklyAds,
    loyalty: shared.loyalty,
    lines: shared.lines,
    drive: shared.drive,
    tip: shared.tip,
    memberships: shared.memberships,
    budgetOn: shared.budgetOn,
    budgetCap: shared.budgetCap,
    shopMode: shared.shopMode || state.shopMode,
    timeValue: shared.timeValue ?? state.timeValue,
    splitMinSave: shared.splitMinSave ?? state.splitMinSave,
  };
}

let renderTimer = 0;
let catalogFrame = 0;
const SEARCH_CAP = 36;
let toastTimer = 0;
let installEvent = null;
let updateReady = false;
let gasNote = "";
let receiptPaste = "";
let draft = null;
let shareOpen = false;
let fixing = "";
let ui = loadUi();
let scrollPanel = false;
let rendering = false;
const services = { instacart: null, gas: null, pool: null };

const app = document.getElementById("app");
app.addEventListener("click", onClick);
app.addEventListener("change", onChange);
app.addEventListener("input", onInput);
app.addEventListener("keydown", onKeyDown);
app.addEventListener("toggle", onToggle, true);

render();
registerServiceWorker(() => {
  updateReady = true;
  render();
});
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  installEvent = event;
  render();
});
window.addEventListener("online", () => render());
window.addEventListener("offline", () => render());
refreshRemote();

function currentOrigin() {
  if (state.geo) return { lat: state.geo.lat, lng: state.geo.lng, label: "your location" };
  const town = townById[state.townId] || townById.summerfield;
  return { lat: town.lat, lng: town.lng, label: town.name };
}

function localToday() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function gasNow() {
  return effectiveGas({ pumpPrice: state.drive.pumpPrice, live: state.liveGas });
}

function tripOptions(origin) {
  const gas = gasNow();
  return {
    lines: state.lines,
    origin,
    priority: state.priority,
    weeklyAds: state.weeklyAds,
    loyalty: state.loyalty,
    overrides: state.overrides,
    receipts: state.receipts,
    community: state.communityRows,
    townId: state.townId,
    today: localToday(),
    drive: { ...state.drive, gasPrice: gas.price },
    splitMinSave: state.splitMinSave,
    timeValue: state.timeValue,
  };
}

function doorOptions() {
  return {
    mode: state.shopMode || "instore",
    memberships: state.memberships,
    tip: state.tip,
    timeValue: state.timeValue,
  };
}

function rankedTrip(result) {
  if (!result.stores.length || (state.shopMode || "instore") === "instore") {
    return { result, door: null, winner: result.winner, runnerUp: result.runnerUp };
  }
  const door = doorRank(result.stores, doorOptions());
  const winner = door.winner?.store || null;
  const complete = door.rows.filter((row) => row.store.complete && row.quote.available);
  const runnerUp = complete[1]?.store || null;
  return { result, door, winner, runnerUp };
}

function persist() {
  saveState(state);
}

function scheduleRender() {
  clearTimeout(renderTimer);
  renderTimer = setTimeout(render, 180);
}

function render() {
  clearTimeout(renderTimer);
  cancelAnimationFrame(catalogFrame);
  rendering = true;
  try {
  const active = document.activeElement;
  const activeId = active && app.contains(active) ? active.id : "";
  const start = active && typeof active.selectionStart === "number" ? active.selectionStart : null;
  const end = active && typeof active.selectionEnd === "number" ? active.selectionEnd : null;
  const scrollY = window.scrollY;
  const answerScroll = document.querySelector(".stage-answer")?.scrollTop || 0;
  const origin = currentOrigin();
  const result = scoreTrip(tripOptions(origin));
  app.innerHTML = view(origin, result, rankedTrip(result));
  const answer = document.querySelector(".stage-answer");
  if (answer) answer.scrollTop = answerScroll;
  if (activeId) {
    const next = document.getElementById(activeId);
    if (next) {
      next.focus({ preventScroll: true });
      if (start != null && next.setSelectionRange) {
        try { next.setSelectionRange(start, end); } catch { /* number inputs */ }
      }
    }
  }
  if (scrollPanel) {
    const target = ui.panel === "rank"
      ? document.getElementById("results")
      : document.getElementById(`panel-${ui.panel}`);
    target?.scrollIntoView({ block: "start", behavior: "instant" });
    scrollPanel = false;
  } else {
    window.scrollTo({ top: scrollY, left: 0, behavior: "instant" });
  }
  } finally {
    rendering = false;
  }
}

function onToggle(event) {
  if (rendering) return;
  const details = event.target;
  if (!(details instanceof HTMLDetailsElement) || !details.isConnected) return;
  const key = details.dataset.remember;
  if (!key) return;
  const wasOpen = Boolean(ui.open[key]);
  if (wasOpen === details.open) return;
  ui.open[key] = details.open;
  saveUi(ui);
  if (key === "watch" && wasOpen && !details.open && acknowledgeDrops()) render();
  else if (key.startsWith("editor:")) render();
}

function onKeyDown(event) {
  const tab = event.target.closest?.("[role=tab]");
  if (!tab || !app.contains(tab)) return;
  const tabs = [...app.querySelectorAll("[role=tab]")];
  const index = tabs.indexOf(tab);
  let next = null;
  if (event.key === "ArrowRight") next = tabs[(index + 1) % tabs.length];
  else if (event.key === "ArrowLeft") next = tabs[(index - 1 + tabs.length) % tabs.length];
  else if (event.key === "Home") next = tabs[0];
  else if (event.key === "End") next = tabs[tabs.length - 1];
  else return;
  event.preventDefault();
  openPanel(next.dataset.panel);
  document.getElementById(`tab-${ui.panel}`)?.focus({ preventScroll: true });
}

function openPanel(id) {
  if (!PANELS.some((panel) => panel.id === id) || ui.panel === id) return;
  if (ui.panel === "list" && ui.open.watch) acknowledgeDrops();
  ui.panel = id;
  saveUi(ui);
  scrollPanel = true;
  render();
}

function remembered(key) {
  return ui.open[key] ? "open" : "";
}

function catalogOpenAttr() {
  if (Object.prototype.hasOwnProperty.call(ui.open, "catalog")) return ui.open.catalog ? "open" : "";
  return listIsEmpty() ? "open" : "";
}

function view(origin, result, ranked) {
  const watched = watchRows(origin);
  const drops = newDropCount(watched.map((row) => row.diff));
  return `
    ${updateReady ? `<div class="offline-wrap"><div class="offline-note update-note"><p>An update is ready.</p><button type="button" class="button" data-action="reload-app">Reload</button></div></div>` : ""}
    ${navigator.onLine ? "" : `<div class="offline-wrap"><p class="offline-note">Offline. Shelfwise is using the list and prices saved on this phone.</p></div>`}
    ${shareOpen ? shareModal(result) : ""}
    <div class="shell stage">
      <div class="stage-answer">
        ${winnerCard(origin, result, ranked)}
        ${tripBar(origin)}
        ${modeToggle()}
        ${loyaltyBanner()}
        ${budgetBarCard(result, ranked)}
      </div>
      <div class="stage-main">
        ${tabBar(drops)}
        <div class="panel" ${panelAttrs("rank")}>${ui.panel === "rank" ? rankPanel(origin, result, ranked) : ""}</div>
        <div class="panel" ${panelAttrs("list")}>${ui.panel === "list" ? listCard(result, watched, drops, ranked) : ""}</div>
        <div class="panel" ${panelAttrs("stores")}>${ui.panel === "stores" ? storesPanel(origin, result) : ""}</div>
        <div class="panel" ${panelAttrs("trip")}>${ui.panel === "trip" ? tripPanel(result) : ""}</div>
        <div class="panel" ${panelAttrs("scan")}>${ui.panel === "scan" ? receiptCard() : ""}</div>
        <div class="panel" ${panelAttrs("more")}>${ui.panel === "more" ? settingsPanel(origin) : ""}</div>
      </div>
    </div>
  `;
}

function panelAttrs(id) {
  const on = ui.panel === id;
  return `role="tabpanel" id="panel-${id}" aria-labelledby="tab-${id}" tabindex="0"${on ? "" : " hidden"}`;
}

function tabBar(drops) {
  return `
    <nav class="tabbar" aria-label="Sections">
      <div class="tablist" role="tablist" aria-orientation="horizontal">
        ${PANELS.map((panel) => {
          const on = ui.panel === panel.id;
          const count = panel.id === "list" ? drops : 0;
          const label = count
            ? `${panel.title}, ${count} new price drop${count === 1 ? "" : "s"}`
            : panel.title;
          return `<button type="button" class="tab" role="tab" id="tab-${panel.id}" aria-controls="panel-${panel.id}" aria-selected="${on}" aria-label="${esc(label)}" tabindex="${on ? "0" : "-1"}" data-action="panel" data-panel="${panel.id}">${esc(panel.label)}${count ? `<span class="tab-count">${count}</span>` : ""}</button>`;
        }).join("")}
      </div>
    </nav>
  `;
}

function tripBar(origin) {
  const geoOn = Boolean(state.geo);
  return `
    <div class="tripbar">
      <label class="field">
        <span>Town</span>
        <select id="town" data-action="town">
          ${geoOn ? `<option value="" selected>Your location</option>` : ""}
          ${towns.map((town) => `<option value="${town.id}" ${!geoOn && town.id === state.townId ? "selected" : ""}>${esc(town.name)}</option>`).join("")}
        </select>
      </label>
      <label class="field">
        <span>Ranking</span>
        <select id="priority" data-action="priority">
          ${["price", "balanced", "quality"].map((mode) => `<option value="${mode}" ${state.priority === mode ? "selected" : ""}>${esc(MODE_LABEL[mode])}</option>`).join("")}
        </select>
      </label>
      <div class="trip-actions">
        <button type="button" class="text-button" data-action="locate">Use my location</button>
        ${geoOn ? `<button type="button" class="text-button" data-action="forget-geo">Forget location</button>` : ""}
      </div>
      ${geoOn ? `<p class="hint">Using a point on this device near ${state.geo.lat.toFixed(2)}, ${state.geo.lng.toFixed(2)}. It is not sent anywhere.</p>` : ""}
      ${state.geoError ? `<p class="hint hint-warn">${esc(state.geoError)}</p>` : ""}
    </div>
  `;
}

function listIsEmpty() {
  return !state.lines.length;
}

function emptyListPrompt(title, body) {
  return `
    <section class="card empty-state">
      <div class="section-head">
        <h2>${esc(title)}</h2>
        <p>${esc(body)}</p>
      </div>
      <button type="button" class="button" data-action="panel" data-panel="list">Add items or load a preset</button>
    </section>
  `;
}

function rankPanel(origin, result, ranked) {
  return `
    ${result.stores.length ? rankList(result, ranked) : emptyListPrompt("Ranking", "Nothing to rank yet. Add items from the catalog or load a preset, and Shelfwise will compare the eight chains.")}
    ${doorCard(result, ranked)}
    ${splitCard(result)}
    ${budgetCard(origin, result)}
    ${installCard()}
  `;
}

function modeToggle() {
  const mode = state.shopMode || "instore";
  return `
    <div class="mode-toggle" role="radiogroup" aria-label="Shopping mode">
      ${SHOP_MODES.map((entry) => `
        <button type="button" role="radio" aria-checked="${mode === entry.id}" class="${mode === entry.id ? "is-on" : ""}" data-action="shop-mode" data-mode="${entry.id}">${esc(entry.label)}</button>
      `).join("")}
    </div>
  `;
}

function loyaltyBanner() {
  const fresh = loyaltyFreshness(localToday());
  if (!fresh.allExpired && !fresh.anyExpired) return "";
  const when = prettyDate(fresh.lastValid);
  const cardsOn = LOYALTY.some((card) => state.loyalty[card.id]);
  if (fresh.allExpired) {
    return `
      <p class="notice notice-expired" role="status">
        Loyalty and BOGO estimates ended ${esc(when)}. Toggling a card does not change a price until a new dated week is added. Shelfwise does not invent a current circular.
        ${cardsOn ? "" : " Cards are off."}
      </p>
    `;
  }
  return `
    <p class="notice notice-expired" role="status">
      ${fresh.expired} loyalty row${fresh.expired === 1 ? "" : "s"} ended ${esc(when)} and ${fresh.expired === 1 ? "is" : "are"} left out of the total.
    </p>
  `;
}

function budgetBarCard(result, ranked) {
  if (!state.budgetOn) return "";
  const winner = ranked?.winner || result.winner;
  if (!winner) return "";
  const bar = budgetBar(winner.shelf, state.budgetCap, true);
  if (!bar) return "";
  return `
    <div class="budget-bar ${bar.over ? "is-over" : ""}" role="meter" aria-valuemin="0" aria-valuemax="${bar.cap}" aria-valuenow="${bar.used}" aria-label="Trip budget">
      <p><span>Budget</span><strong>${money(bar.used)} of ${money(bar.cap)}</strong></p>
      <div class="budget-track" aria-hidden="true"><span style="width:${bar.fill}%"></span></div>
      <p class="hint">${bar.over ? `${money(bar.gap)} over the ${money(bar.cap)} cap at ${esc(winner.name)}.` : `${money(bar.left)} left at ${esc(winner.name)}.`}</p>
    </div>
  `;
}

function doorCard(result, ranked) {
  if (!result.winner) return "";
  const mode = state.shopMode || "instore";
  const focus = ranked?.winner || result.winner;
  const compare = doorBreakeven(focus, { ...doorOptions(), mode: mode === "instore" ? "delivery" : mode });
  const instore = doorBreakeven(result.winner, { ...doorOptions(), mode: "instore" });
  const delivery = doorBreakeven(result.winner, { ...doorOptions(), mode: "delivery" });
  const curbside = doorBreakeven(result.winner, { ...doorOptions(), mode: "curbside" });
  const line = (label, pack) => {
    if (!pack?.other?.available) return `<p class="hint">${esc(label)} is not in the Triad model for ${esc(result.winner.name)}.</p>`;
    const delta = pack.delta;
    const beat = delta < -0.009
      ? `${esc(label)} beats driving by ${money(-delta)}.`
      : delta > 0.009
        ? `Driving beats ${esc(label).toLowerCase()} by ${money(delta)}.`
        : `${esc(label)} and driving are even.`;
    let gate = "";
    if (pack.breakeven?.kind === "always") gate = `${label} beats driving at any cart size with these fees.`;
    else if (pack.breakeven?.kind === "never") gate = `${label} does not beat driving at these fees.`;
    else if (pack.breakeven?.kind === "below") gate = `${label} beats driving while the shelf stays under ${money(pack.breakeven.shelf)}.`;
    else if (pack.breakeven?.kind === "even") gate = `${label} and driving cost the same before markup.`;
    return `<p>${esc(beat)} ${esc(gate)}</p>`;
  };
  return `
    <section class="card" id="door">
      <div class="section-head">
        <h2>Door to door</h2>
        <p>In-store uses shelf, gas, and time. Curbside adds the pickup fee. Delivery uses each chain's fee, markup, service fee, and tip. Time is ${money(state.timeValue)} per hour.</p>
      </div>
      <div class="toolbar-row">
        <label class="field field-compact">
          <span>Time value, $ per hour</span>
          <input id="time-value" inputmode="decimal" data-action="time-value" value="${esc(state.timeValue)}" aria-label="Dollars per hour for drive and shop time">
        </label>
        <label class="field">
          <span>Tip</span>
          <select id="door-tip" data-action="tip">
            ${[["none", "No tip"], ["flat5", "$5"], ["pct10", "10%"]].map(([value, label]) => `<option value="${value}" ${state.tip === value ? "selected" : ""}>${label}</option>`).join("")}
          </select>
        </label>
      </div>
      ${line("Curbside", curbside)}
      ${line("Delivery", delivery)}
      ${mode !== "instore" && ranked?.door?.winner ? `<p class="hint">This ${esc(SHOP_MODES.find((entry) => entry.id === mode)?.label || mode)} rank uses ${esc(ranked.door.winner.quote.serviceName)} at ${esc(ranked.winner.name)} · ${money(ranked.door.winner.quote.total)} door to door.</p>` : ""}
      ${compare?.other?.available ? `
        <dl class="split3">
          <div><dt>Food</dt><dd>${money(compare.other.food)}</dd></div>
          <div><dt>Fees and tip</dt><dd>${money((compare.other.fee || 0) + (compare.other.service || 0) + (compare.other.tip || 0) + (compare.other.markup || 0))}</dd></div>
          <div><dt>Gas and time</dt><dd>${money((compare.other.gas || 0) + (compare.other.time || 0))}</dd></div>
        </dl>
      ` : ""}
      <p class="hint">Fee rows are published estimates, not a live checkout. Aldi and Lidl stay in-store only in this Triad model.</p>
    </section>
  `;
}

function storesPanel(origin, result) {
  return `
    ${result.stores.length ? detailCard(origin, result) : emptyListPrompt("Priced at a store", "Add items from the catalog or load a preset to price this list at each chain.")}
    ${editorCard(result)}
  `;
}

function tripPanel(result) {
  return `
    ${shopCard(result)}
    ${feeCard(result)}
    ${driveCard()}
  `;
}

function shopStore(result) {
  const id = state.shopStoreId || result.winner?.id || result.stores[0]?.id;
  return result.stores.find((entry) => entry.id === id) || result.winner || result.stores[0] || null;
}

function shopCard(result) {
  const store = shopStore(result);
  if (!store) {
    return `<section class="card empty-state" id="shop"><h2>In the store</h2><p>Add items from the catalog or load a preset, then pick a store for the aisle checklist.</p><button type="button" class="button" data-action="panel" data-panel="list">Add items or load a preset</button></section>`;
  }
  const summary = cartSummary({
    lines: state.lines,
    priced: store.priced,
    checked: state.cart,
    cap: state.budgetOn ? state.budgetCap : null,
  });
  const groups = groupByAisle(store.priced, (row) => row.lineShelf);
  const capText = summary.cap == null
    ? "No cap"
    : summary.over
      ? `${money(summary.gap)} over`
      : `${money(summary.left)} left`;
  return `
    <section class="card shop-card" id="shop">
      <div class="section-head">
        <h2>In the store</h2>
        <p>Aisle groups, one tap to check. Fix price saves on this phone for ${esc(store.name)}.</p>
      </div>
      <div class="toolbar-row">
        <label class="field">
          <span>Shopping at</span>
          <select id="shop-store" data-action="shop-store">
            ${result.stores.map((entry) => `<option value="${entry.id}" ${entry.id === store.id ? "selected" : ""}>${esc(entry.name)}${entry.complete ? "" : " · partial"}</option>`).join("")}
          </select>
        </label>
        <button type="button" class="button" data-action="share">Share</button>
      </div>
      <div class="cart-dock" aria-live="polite">
        <p><span>In cart</span><strong>${money(summary.inCart)}</strong></p>
        <p><span>Estimated</span><strong>${money(summary.estimated)}</strong></p>
        <p><span>Budget</span><strong>${esc(capText)}</strong></p>
      </div>
      ${store.missing.length ? `<p class="hint">Not at this brand: ${store.missing.map((item) => esc(item.name)).join(", ")}.</p>` : ""}
      ${groups.length ? aisleBlocks("shop", groups, "item", (group) => `
        <ul class="shop-list">
          ${group.items.map(({ row }) => shopRow(store, row)).join("")}
        </ul>
      `, false, false, true) : `<p>Nothing left to buy at this store.</p>`}
    </section>
  `;
}

function shopRow(store, row) {
  const entry = itemById[row.itemId];
  const key = cartKey(row.itemId, row.tier);
  const checked = (state.cart || []).includes(key);
  const open = fixing === key;
  const yours = state.overrides?.[store.id]?.[row.itemId]?.[row.tier];
  return `
    <li class="shop-row">
      <button type="button" class="shop-check ${checked ? "is-in" : ""}" data-action="cart-toggle" data-key="${esc(key)}" aria-pressed="${checked}">
        <span class="shop-box" aria-hidden="true"></span>
        <span class="shop-copy">
          <strong>${row.qty} × ${esc(row.name)}</strong>
          <span class="hint">${esc(aisleLabel(entry?.aisle))} · ${esc(packageSize(entry, row.tier))}${row.dealLabel ? ` · ${esc(row.dealLabel)}` : ""}</span>
        </span>
        <span class="shop-price">${money(row.lineShelf)}</span>
      </button>
      <button type="button" class="button button-quiet shop-fix" data-action="fix-open" data-key="${esc(key)}">Fix price</button>
      ${open ? `
        <label class="field shop-fix-field">
          <span>Price at ${esc(store.name)}</span>
          <input id="fix-${esc(row.itemId)}-${esc(row.tier)}" inputmode="decimal" data-action="fix-price" data-store="${esc(store.id)}" data-item="${esc(row.itemId)}" data-tier="${esc(row.tier)}" value="${yours != null ? yours : row.unit}" aria-label="Your price for ${esc(row.name)} at ${esc(store.name)}">
        </label>
      ` : ""}
    </li>
  `;
}

function settingsPanel(origin) {
  const geoOn = Boolean(state.geo);
  const cardsOn = LOYALTY.filter((card) => state.loyalty[card.id]).length;
  return `
    <section class="card" id="settings">
      <div class="section-head">
        <h2>Settings</h2>
        <p>Town and ranking stay with the winner. Ads, the budget, and loyalty cards are here.</p>
      </div>
      <div class="button-row">
        <button type="button" class="button" data-action="locate">Use my location</button>
        ${geoOn ? `<button type="button" class="button button-quiet" data-action="forget-geo">Forget location</button>` : ""}
      </div>
      <p class="hint">${geoOn
        ? `Using a point on this device near ${state.geo.lat.toFixed(2)}, ${state.geo.lng.toFixed(2)}. It is not sent anywhere.`
        : `From ${esc(origin.label)}, NC. The browser will ask before using your location, and that point stays on this device.`}
      </p>
      <label class="check">
        <input type="checkbox" data-action="ads" ${state.weeklyAds ? "checked" : ""}>
        Weekly ad estimates
      </label>
      <div class="toolbar-row budget-row">
        <label class="check">
          <input type="checkbox" data-action="budget" ${state.budgetOn ? "checked" : ""}>
          Weekly budget cap
        </label>
        <label class="field field-compact">
          <span>Cap per week</span>
          <input id="budget-cap" inputmode="decimal" data-action="budget-cap" value="${esc(state.budgetCap)}" aria-label="Weekly budget cap in dollars">
        </label>
      </div>
      <details class="loyalty" data-remember="loyalty" ${remembered("loyalty")}>
        <summary><span class="aisle-name">Loyalty cards</span><span class="aisle-meta">${cardsOn} on</span></summary>
        <div class="checks">
          ${LOYALTY.map((card) => `
            <label class="check">
              <input type="checkbox" data-action="loyalty" data-store="${card.id}" ${state.loyalty[card.id] ? "checked" : ""}>
              ${esc(card.name)}
            </label>
          `).join("")}
        </div>
        ${loyaltyBanner()}
        <p class="hint">Food Lion MVP, Harris Teeter e-VIC, and Lowes Foods Fresh Rewards unlock that chain's member prices. NC Publix BOGO rings one item at half off. Harris Teeter BOGO needs two. A store-brand card estimate is still 5% off at Food Lion, Harris Teeter, Lowes Foods, Target, and Lidl. Publix has no percent-off card. Aldi and Walmart have no shelf card. Walmart+ is a delivery toggle under Trip. These rows are estimates for December 16–22, 2026, and they follow the weekly-ad switch. An expired week is left out of the total.</p>
      </details>
      <p class="hint">Shelf lines are Triad estimates as of ${esc(PRICE_AS_OF_LABEL)} unless a tag shows a weekly ad, a member deal, your receipt, a community price, or a price you typed. A price older than 14 days is shaded as stale. Typed prices have no date. An ad past its sale date is marked expired and left out of the total. Gas is the latest EIA weekly price on this phone. Fees are published estimates. Nothing is scraped.</p>
      <div class="backup">
        <h3>Backup on this phone</h3>
        <p class="hint">Schema ${SCHEMA_VERSION}. The file holds the watch list, receipt prices, typed prices, and saved settings. It stays on this device until you move it.</p>
        <div class="button-row">
          <button type="button" class="button" data-action="export-backup">Export JSON</button>
          <label class="button button-quiet file-button">Import JSON
            <input class="sr-only" type="file" accept="application/json,.json" data-action="import-backup">
          </label>
        </div>
      </div>
    </section>
    <footer class="site-foot">
      <p>Shelfwise compares Aldi, Lidl, Walmart, Food Lion, Harris Teeter, Lowes Foods, Target, and Publix on this phone. Shelf prices are estimates, your receipts, or community medians. No store site is scraped.</p>
    </footer>
  `;
}

function winnerCard(origin, result, ranked) {
  const winner = ranked?.winner || result.winner;
  if (!winner) {
    const empty = listIsEmpty();
    return `
      <article class="winner" id="results" aria-live="polite">
        <p class="eyebrow">Piedmont Triad</p>
        <h2>${empty ? "Your list is empty" : "No complete basket yet"}</h2>
        <p>${empty
          ? "Add items from the catalog, or load a preset such as Family week. Shelfwise ranks the eight chains once the list has something to price."
          : (result.stores.length ? "Every chain is missing at least one item at the brand you picked. Switch those lines to store brand, or edit a shelf price." : "Add items from the catalog or load a preset, and Shelfwise will rank the eight chains.")}</p>
        ${empty ? `
          <div class="save-row">
            <button type="button" class="button winner-share" data-action="panel" data-panel="list">Add items or load a preset</button>
            <button type="button" class="button winner-share" data-action="share">Share</button>
          </div>
        ` : ""}
        ${weightPills()}
      </article>
    `;
  }
  const doorWinner = ranked?.door?.winner;
  const shownTotal = doorWinner ? doorWinner.quote.total : winner.allIn;
  const runner = ranked?.runnerUp || result.runnerUp;
  const runnerGap = runner
    ? (doorWinner
      ? (ranked.door.rows.find((row) => row.store.id === runner.id)?.quote.total ?? runner.allIn) - shownTotal
      : runner.allIn - winner.allIn)
    : null;
  const meta = storePriceMeta(winner);
  const versus = runner ? `vs ${runner.name}` : "This store fills the list";
  const modeLabel = SHOP_MODES.find((entry) => entry.id === (state.shopMode || "instore"))?.label || "In-Store";
  return `
    <article class="winner" id="results" aria-live="polite">
      <p class="eyebrow">Piedmont Triad · ${esc(origin.label)}</p>
      <p class="kicker">${state.shopMode && state.shopMode !== "instore" ? `${esc(modeLabel)} door to door` : "Best bang for the buck"}</p>
      <h2>${esc(winner.name)}</h2>
      <p class="winner-total"><span class="sr-only">All-in total </span>${money(shownTotal)}</p>
      ${weightPills()}
      <div class="delta-row" aria-label="${esc(versus)}">
        ${deltaChips(result, ranked).map((chip) => `
          <p class="delta-chip ${chip.good ? "is-good" : ""}">
            <span>${esc(chip.label)}</span>
            <strong>${esc(chip.text)}</strong>
          </p>
        `).join("")}
      </div>
      <p class="winner-note">${esc(versus)} · about ${miles(winner.distance.oneWay)} mi to ${esc(winner.nearest.city)}</p>
      <p class="winner-note">${agePill(meta.summary)} · SNAP-eligible subtotal ${money(meta.snap.total)}</p>
      <div class="save-row">
        ${runnerGap != null ? `<p><strong>${money(runnerGap)}</strong> less all-in than ${esc(runner.name)}</p>` : ""}
        <button type="button" class="button winner-share" data-action="share">Share</button>
      </div>
    </article>
  `;
}

function weightPills() {
  return `
    <div class="weight-pills" role="radiogroup" aria-label="Ranking weight">
      ${WEIGHTS.map((mode) => `
        <button type="button" role="radio" aria-checked="${state.priority === mode.id}" class="${state.priority === mode.id ? "is-on" : ""}" data-action="weight" data-priority="${mode.id}">${esc(mode.label)}</button>
      `).join("")}
    </div>
  `;
}

function deltaChips(result, ranked) {
  const doorMode = ranked?.door && (state.shopMode || "instore") !== "instore";
  if (doorMode && ranked.door.winner) {
    const winnerQuote = ranked.door.winner.quote;
    const runnerRow = ranked.runnerUp
      ? ranked.door.rows.find((row) => row.store.id === ranked.runnerUp.id)
      : null;
    const parts = [
      { key: "food", label: "Food", value: winnerQuote.food },
      { key: "fees", label: "Fees", value: (winnerQuote.fee || 0) + (winnerQuote.service || 0) + (winnerQuote.tip || 0) + (winnerQuote.markup || 0) },
      { key: "time", label: "Gas+time", value: (winnerQuote.gas || 0) + (winnerQuote.time || 0) },
    ];
    return parts.map((part) => {
      if (!runnerRow?.quote?.available) return { key: part.key, label: part.label, text: money(part.value), good: false };
      const other = part.key === "food"
        ? runnerRow.quote.food
        : part.key === "fees"
          ? (runnerRow.quote.fee || 0) + (runnerRow.quote.service || 0) + (runnerRow.quote.tip || 0) + (runnerRow.quote.markup || 0)
          : (runnerRow.quote.gas || 0) + (runnerRow.quote.time || 0);
      const delta = other - part.value;
      if (delta > 0.004) return { key: part.key, label: part.label, text: `${money(delta)} less`, good: true };
      if (delta < -0.004) return { key: part.key, label: part.label, text: `${money(-delta)} more`, good: false };
      return { key: part.key, label: part.label, text: "Even", good: false };
    });
  }
  const winner = result.winner;
  const other = result.runnerUp;
  return ["shelf", "drive", "quality"].map((key) => {
    const label = key[0].toUpperCase() + key.slice(1);
    if (!other) return { key, label, text: money(winner[key]), good: false };
    const delta = other[key] - winner[key];
    if (delta > 0.004) return { key, label, text: `${money(delta)} less`, good: true };
    if (delta < -0.004) return { key, label, text: `${money(-delta)} more`, good: false };
    return { key, label, text: "Even", good: false };
  });
}

function signed(value) {
  if (value > 0.004) return `+${money(value)}`;
  return money(value);
}

function rankList(result, ranked) {
  if (!result.stores.length) return "";
  const doorMode = ranked?.door && (state.shopMode || "instore") !== "instore";
  const ordered = doorMode
    ? ranked.door.rows.map((row) => row.store)
    : result.stores;
  const totals = ordered.map((store) => {
    if (!doorMode) return store.complete ? store.allIn : null;
    const quote = ranked.door.rows.find((row) => row.store.id === store.id)?.quote;
    return store.complete && quote?.available ? quote.total : null;
  }).filter((value) => value != null);
  const min = totals[0] ?? 0;
  const max = totals[totals.length - 1] ?? min;
  const span = max - min || 1;
  const more = ordered.length > RANK_PREVIEW;
  const winnerId = ranked?.winner?.id || result.winner?.id;
  return `
    <section>
      <div class="section-head">
        <h2>Stores</h2>
        <p>${more && !ui.rankAll ? `Top ${RANK_PREVIEW} of ${ordered.length}.` : "Bar length shows how close the total is to the winner."} Tap a store to price the whole list there.</p>
      </div>
      <ol class="ranks ${ui.rankAll ? "is-all" : ""}">
        ${ordered.map((store, index) => {
          const selected = (state.selectedStoreId || winnerId) === store.id;
          const quote = doorMode ? ranked.door.rows.find((row) => row.store.id === store.id)?.quote : null;
          const total = doorMode ? (quote?.available ? quote.total : null) : (store.complete ? store.allIn : null);
          const width = total != null ? Math.round(8 + (1 - (total - min) / span) * 92) : 8;
          const moneyLabel = !store.complete ? "Partial" : (total == null ? "No pickup" : money(total));
          const breakdown = doorMode && quote?.available
            ? `Shelf ${money(store.shelf)} · Fees ${money((quote.fee || 0) + (quote.service || 0) + (quote.tip || 0) + (quote.markup || 0))} · Gas ${money(quote.gas)} · Time ${money(quote.time)}`
            : `Shelf ${money(store.shelf)} · Drive ${money(store.drive)} · Quality ${money(store.quality)}`;
          return `
            <li class="${index >= RANK_PREVIEW ? "rank-extra" : ""}">
              <button type="button" class="rank-btn ${selected ? "is-selected" : ""} ${store.complete ? "" : "is-partial"}" data-action="select-store" data-store="${store.id}" aria-pressed="${selected}">
                <span class="rank-no">${index + 1}</span>
                <span class="rank-name">
                  <strong>${esc(store.name)}</strong>
                  <span>${store.complete ? `${esc(store.nearest.city)} · ${miles(store.distance.oneWay)} mi one way` : `Missing ${store.missing.length} item${store.missing.length === 1 ? "" : "s"}`}</span>
                </span>
                <span class="rank-money">${moneyLabel}</span>
                <span class="rank-meta">${breakdown}</span>
                <span class="rank-meta">${storeMetaLine(store)}</span>
                <span class="bar ${index === 0 && store.complete ? "bar-lead" : ""}" aria-hidden="true"><span style="width:${width}%"></span></span>
              </button>
            </li>
          `;
        }).join("")}
      </ol>
      ${more ? `<button type="button" class="button button-quiet rank-more" data-action="rank-all" aria-expanded="${ui.rankAll}">${ui.rankAll ? `Show top ${RANK_PREVIEW}` : `Show all ${result.stores.length} stores`}</button>` : ""}
    </section>
  `;
}

function splitCard(result) {
  const split = result.split;
  if (!result.winner) return "";
  if (!split) {
    return `<section class="card"><h2>Split trip</h2><p>No pair of these chains covers the list as two stops.</p></section>`;
  }
  const pairName = split.names.join(" + ");
  const minSave = split.minSave ?? state.splitMinSave ?? SPLIT_MIN_SAVE;
  const lead = split.worthIt
    ? `A second stop is worth it. ${pairName} beats ${result.winner.name} by ${money(split.net)} after shelf, detour, and quality.`
    : split.net > 0
      ? `${pairName} is only ${money(split.net)} cheaper after shelf, detour, and quality than ${result.winner.name}, under the ${money(minSave)} line for a second stop.`
      : `One stop is the better deal. ${pairName} is ${money(-split.net)} more after shelf, detour, and quality than ${result.winner.name}.`;
  return `
    <details class="card print-open" data-remember="split" ${remembered("split")}>
      <summary><span class="aisle-name">Split trip</span><span class="aisle-meta">${split.worthIt ? "Worth a second stop" : "One stop is better"}</span></summary>
      <p>${esc(lead)}</p>
      <label class="field field-compact">
        <span>Minimum savings for a second stop</span>
        <input id="split-min" inputmode="decimal" data-action="split-min" value="${esc(state.splitMinSave)}" aria-label="Minimum split-trip savings in dollars">
      </label>
      <dl class="split3 split4">
        <div><dt>Shelf change</dt><dd>${signed(-split.shelfSave)}</dd></div>
        <div><dt>Detour gas</dt><dd>${signed(split.extraDrive)}</dd></div>
        <div><dt>Detour time</dt><dd>${signed(split.extraTime || 0)}</dd></div>
        <div><dt>Quality change</dt><dd>${signed(split.qualityDelta)}</dd></div>
      </dl>
      <p class="hint">The pair drives a loop: home, first store, second store, home. Extra gas and time are that loop minus the winner's round trip, plus one extra stop. Quality still uses the ${esc(MODE_LABEL[state.priority].toLowerCase())} weight. Net ${money(split.net)} after shelf, detour, and quality. A split is recommended only when net savings meet ${money(minSave)}.</p>
      <div class="split-groups">
        ${split.groups.map((group) => `
          <div>
            <h3>${esc(group.name)}</h3>
            <p class="hint">${esc(group.nearest.city)} · about ${miles(group.distance.roundTrip)} mi round trip</p>
            <ul>${group.items.map((item) => `<li>${item.qty} × ${esc(item.name)}</li>`).join("")}</ul>
          </div>
        `).join("")}
      </div>
    </details>
  `;
}

function budgetCard(origin, result) {
  if (!state.budgetOn) return "";
  const plan = budgetPlan(result, state.lines, tripOptions(origin), state.budgetCap);
  if (!plan.active || plan.basket == null) {
    return `
      <section class="card" id="budget">
        <h2>Weekly budget</h2>
        <p>Set a cap after a store can fill the list.</p>
      </section>
    `;
  }
  if (!plan.over) {
    return `
      <section class="card" id="budget">
        <h2>Weekly budget</h2>
        <p>${esc(plan.storeName)} shelf is ${money(plan.basket)}, under the ${money(plan.cap)} weekly cap.</p>
      </section>
    `;
  }
  const swaps = plan.swaps.map((swap) => {
    if (swap.kind === "split") {
      return `
        <li>
          <span>
            <strong>${esc(swap.name)}</strong>
            <span class="hint">Two-store split · save ${money(swap.savings)} on the shelf${swap.extraDrive ? ` · extra drive ${money(swap.extraDrive)}` : ""}</span>
          </span>
        </li>
      `;
    }
    return `
      <li>
        <span>
          <strong>${swap.qty} × ${esc(swap.name)}</strong>
          <span class="hint">${esc(tierLabel(swap.fromTier))} → store brand at ${esc(swap.storeName)} · save ${money(swap.savings)}</span>
        </span>
        <button type="button" class="button" data-action="apply-swap" data-item="${esc(swap.itemId)}" data-from="${esc(swap.fromTier)}">Use store brand</button>
      </li>
    `;
  }).join("");
  const swapWord = plan.stackedCount === 1 ? "This store-brand swap saves" : `The top ${plan.stackedCount} store-brand swaps save`;
  const bring = plan.stackedCount === 1 ? "brings" : "bring";
  let summary = "No store-brand swap or two-store split lowers this shelf.";
  if (plan.stackedCount) {
    summary = plan.underAfterSwaps
      ? `${swapWord} ${money(plan.stackedSave)} and ${bring} the shelf to ${money(plan.shelfAfterSwaps)}, under the cap.`
      : `${swapWord} ${money(plan.stackedSave)} and ${bring} the shelf to ${money(plan.shelfAfterSwaps)}, still ${money(plan.stillOver)} over.`;
  } else if (plan.swaps.length) {
    summary = "A second stop is the larger shelf saving. Store-brand swaps on this list do not lower it.";
  }
  const splitNote = plan.swaps.some((swap) => swap.kind === "split")
    ? " A split is a separate trip. Its savings are not added to the store-brand swaps."
    : "";
  return `
    <section class="card" id="budget">
      <h2>Weekly budget</h2>
      <p>${esc(plan.storeName)} shelf is ${money(plan.basket)}, ${money(plan.gap)} over the ${money(plan.cap)} weekly cap.</p>
      ${plan.swaps.length ? `<ol class="budget-swaps">${swaps}</ol>` : ""}
      <p class="hint">${esc(summary)}${splitNote}</p>
    </section>
  `;
}

function quoteBadges(row, today) {
  const age = priceAge(row.source, row.asOf, today);
  const reports = row.source === "community" && row.n ? `${row.n} community report${row.n === 1 ? "" : "s"}` : "";
  const badges = [agePill(age, reports)];
  if (row.expiredAd) {
    const when = prettyDate(row.expiredAd.asOf);
    badges.push(`<span class="tag tag-expired">Expired ad${when ? ` · ${esc(when)}` : ""}</span>`);
  }
  if (row.expiredDeal) {
    const when = prettyDate(row.expiredDeal.validThrough || row.expiredDeal.asOf);
    badges.push(`<span class="tag tag-expired">Expired deal${when ? ` · ${esc(when)}` : ""}</span>`);
  }
  return `<span class="badge-row">${badges.join("")}</span>`;
}

function stockBadge(itemId, storeId, tier, quote) {
  const signal = stockUpQuote(quote, itemId, storeId, tier);
  if (!signal) return "";
  return `<span class="tag tag-stock">${esc(stockUpLabel(signal))}</span>`;
}

function agePill(age, title = "") {
  if (!age?.text) return "";
  const stale = age.stale ? `<span class="sr-only">, older than 14 days</span>` : "";
  const tip = title ? ` title="${esc(title)}"` : "";
  return `<span class="age-pill age-${esc(age.tone)}"${tip}>${esc(age.text)}${stale}</span>`;
}

function snapBadge(entry) {
  if (!snapEligible(entry)) return "";
  return `<span class="tag tag-snap" title="SNAP/EBT eligible under USDA rules. Check at the register.">SNAP</span>`;
}

function storePriceMeta(store) {
  const today = localToday();
  return {
    today,
    summary: priceAgeSummary(store?.priced || [], today),
    snap: snapSubtotal(store?.priced || []),
  };
}

function storeMetaLine(store) {
  if (!store?.priced?.length) return "";
  const meta = storePriceMeta(store);
  return `${agePill(meta.summary)} · SNAP-eligible subtotal ${money(meta.snap.total)}`;
}

function watchRows(origin) {
  const options = tripOptions(origin);
  return (state.watch || []).flatMap((entry) => {
    const item = itemById[entry.itemId];
    if (!item) return [];
    const current = cheapestQuote(entry.itemId, entry.tier, options);
    return [{ entry, item, current, diff: diffWatch(entry, current) }];
  });
}

function acknowledgeDrops() {
  const options = tripOptions(currentOrigin());
  let changed = false;
  for (const entry of state.watch || []) {
    const current = cheapestQuote(entry.itemId, entry.tier, options);
    const price = current ? current.price : null;
    const storeId = current ? current.storeId : "";
    if (entry.lastSeenPrice !== price || entry.lastSeenStore !== storeId) {
      entry.lastSeenPrice = price;
      entry.lastSeenStore = storeId;
      changed = true;
    }
  }
  if (changed) persist();
  return changed;
}

function isWatched(itemId, tier) {
  return (state.watch || []).some((row) => row.itemId === itemId && row.tier === tier);
}

function watchButton(entry, tier) {
  const on = isWatched(entry.id, tier);
  const verb = on ? "Remove" : "Add";
  const where = on ? "from" : "to";
  const name = `${entry.name}, ${tierLabel(tier).toLowerCase()}`;
  return `<button type="button" class="icon-button" data-action="watch" data-item="${esc(entry.id)}" data-tier="${esc(tier)}" aria-pressed="${on}" aria-label="${esc(`${verb} ${name} ${where} the watch list`)}"><span aria-hidden="true">${on ? "★" : "☆"}</span></button>`;
}

function toggleWatch(itemId, tier) {
  const entry = itemById[itemId];
  if (!entry || !["store", "name", "premium"].includes(tier)) return;
  const list = state.watch || [];
  const index = list.findIndex((row) => row.itemId === itemId && row.tier === tier);
  if (index >= 0) {
    list.splice(index, 1);
    state.watch = list;
    persist();
    render();
    return;
  }
  if (list.length >= 40) {
    toast("The watch list holds 40 items. Remove one to add another.");
    return;
  }
  const current = cheapestQuote(itemId, tier, tripOptions(currentOrigin()));
  list.push({
    itemId,
    tier,
    starredAt: localToday(),
    priceAtStar: current ? current.price : null,
    storeAtStar: current ? current.storeId : "",
    sourceAtStar: current ? current.source : "",
    asOfAtStar: current?.asOf || "",
    lastSeenPrice: current ? current.price : null,
    lastSeenStore: current ? current.storeId : "",
  });
  state.watch = list;
  persist();
  render();
}

function sinceStarText(diff) {
  const since = diff?.sinceStar;
  if (!since || since.direction === "same") return "";
  const sameAsBadge = diff.badge && since.direction === "down" && Math.abs(since.amount - diff.dropAmount) < 0.001;
  if (sameAsBadge) return "";
  const word = since.direction === "down" ? "Down" : "Up";
  return `${word} ${money(since.amount)} since you starred it`;
}

function detailCard(origin, result) {
  const store = result.stores.find((entry) => entry.id === state.selectedStoreId) || result.winner || result.stores[0];
  if (!store) return "";
  const showWinner = state.selectedStoreId && result.winner && state.selectedStoreId !== result.winner.id;
  const meta = storePriceMeta(store);
  const visible = ui.snapOnly
    ? store.priced.filter((row) => snapEligible(itemById[row.itemId]))
    : store.priced;
  const groups = groupByAisle(visible, (row) => row.lineShelf);
  return `
    <section class="card" id="store-list">
      <div class="section-head">
        <h2>Priced at ${esc(store.name)}</h2>
        <p>${store.complete ? "Every line at the brand you picked." : "This chain does not sell every chosen brand. The total below skips the missing lines."}</p>
      </div>
      <p class="meta-line">${agePill(meta.summary)}</p>
      <p class="snap-line"><strong>SNAP-eligible subtotal ${money(meta.snap.total)}</strong></p>
      <p class="hint">${SNAP_NOTE}</p>
      ${ui.snapOnly ? `<p class="hint">Showing SNAP items only. <button type="button" class="text-button" data-action="snap-all">Show every item</button></p>` : ""}
      <label class="field">
        <span>Store</span>
        <select id="store-filter" data-action="select-store">
          ${result.stores.map((entry) => `<option value="${entry.id}" ${entry.id === store.id ? "selected" : ""}>${esc(entry.name)}${entry.complete ? ` · ${money(entry.allIn)}` : " · partial"}</option>`).join("")}
        </select>
      </label>
      <p class="place-line">Nearest: ${esc(store.nearest.label)}, ${esc(store.nearest.address)}, ${esc(store.nearest.city)}. About ${miles(store.distance.oneWay)} miles one way from ${esc(origin.label)}, ${miles(store.distance.roundTrip)} round trip. ${esc(driveSentence())}</p>
      ${showWinner ? `<button type="button" class="button button-quiet" data-action="show-winner">Show the winner, ${esc(result.winner.name)}</button>` : ""}
      ${store.missing.length ? `
        <div class="callout">
          <p>Not sold at this brand: ${store.missing.map((item) => `${esc(item.name)} (${esc(tierLabel(item.tier).toLowerCase())})`).join(", ")}.</p>
          <button type="button" class="button" data-action="fill-store-brand">Use store brand for missing items</button>
        </div>
      ` : ""}
      ${store.expiredAds ? `<p class="hint">${store.expiredAds} weekly ad${store.expiredAds === 1 ? "" : "s"} past ${store.expiredAds === 1 ? "its" : "their"} sale date ${store.expiredAds === 1 ? "is" : "are"} marked expired and left out of this shelf.</p>` : ""}
      ${aisleBlocks("store", groups, "item", (group) => `
        <ul class="lines">
          ${group.items.map(({ row }) => {
            const entry = itemById[row.itemId];
            const unit = formatUnitPrice(row.unit, packageSize(entry, row.tier));
            return `
              <li>
                <span>
                  <strong>${row.qty} × ${esc(row.name)}</strong> ${snapBadge(entry)}
                  <span class="hint">${esc(packageSize(entry, row.tier))} · ${esc(tierLabel(row.tier))} · ${esc(brandLabel(entry, store.id, row.tier))}</span>
                </span>
                <span class="line-price">
                  ${quoteBadges(row, localToday())}
                  <span>${money(row.unit)} <span class="hint">→ ${money(row.lineShelf)}</span></span>
                  ${unit ? `<span class="unit-price">${esc(unit)}</span>` : ""}
                </span>
              </li>
            `;
          }).join("")}
        </ul>
      `, true)}
      <details class="fold print-open" data-remember="quality" ${remembered("quality")}>
        <summary>Quality by department</summary>
        <dl class="split3">
          ${["produce", "meat", "other"].map((key) => `
            <div>
              <dt>${key[0].toUpperCase()}${key.slice(1)} · ${esc(qualityWord(store.qualityScores[key]))}</dt>
              <dd>${money(store.departments[key].shelf)} <span class="hint">quality ${money(store.departments[key].quality)}</span></dd>
            </div>
          `).join("")}
        </dl>
        <p class="hint">${esc(store.qualityNote)} Each quality point moves ${(QUALITY_RATE * 100).toFixed(0)}% of that department's shelf dollars on Balanced, and double that on Quality first.</p>
      </details>
      <div class="button-row">
        <button type="button" class="button" data-action="instacart">Send list to Instacart</button>
        <button type="button" class="button" data-action="share">Share</button>
        <button type="button" class="button button-quiet" data-action="print">Print</button>
      </div>
      <label class="field">
        <span>More ways to send the list</span>
        <select id="list-action" data-action="list-action">
          <option value="">Download or delivery apps…</option>
          <option value="download">Download list</option>
          <option value="doordash">DoorDash search</option>
          <option value="ubereats">Uber Eats search</option>
        </select>
      </label>
      <p class="hint">Send list to Instacart opens a shopping list when the worker has an Instacart key. Otherwise it copies this list and opens Instacart search. DoorDash and Uber Eats cannot take a cart from outside their apps, so those choices copy the list and open search.</p>
    </section>
  `;
}

function driveSentence() {
  if (state.drive.mode === "perMile") {
    return `Fuel-only estimate at ${money(Number(state.drive.perMile))} per mile.`;
  }
  const gas = gasNow();
  return `Fuel estimate at ${Number(state.drive.mpg)} mpg and ${money(gas.price, 3)}/gal.`;
}

function lineShelf(store, line) {
  const row = store?.priced.find((entry) => entry.itemId === line.itemId && entry.tier === line.tier);
  return row ? row.lineShelf : null;
}

function aisleMeta(group, noun) {
  const word = group.count === 1 ? noun : `${noun}s`;
  const bits = [`${group.count} ${word}`];
  if (group.subtotal != null) bits.push(money(group.subtotal));
  if (group.unpriced) bits.push(`${group.unpriced} not sold here`);
  return bits.join(" · ");
}

function aisleBlocks(prefix, groups, noun, bodyFor, printOpen = false, lazy = false, startOpen = false) {
  if (!groups.length) return `<p class="hint">Nothing in this list yet.</p>`;
  return `<div class="aisle-groups">${groups.map((group) => {
    const key = `${prefix}:${group.aisle}`;
    const known = Object.prototype.hasOwnProperty.call(ui.open, key);
    const open = known ? Boolean(ui.open[key]) : startOpen;
    const body = lazy && !open ? "" : bodyFor(group);
    return `
      <details class="aisle${printOpen ? " print-open" : ""}" data-remember="${esc(key)}" ${open ? "open" : ""}>
        <summary>
          <span class="aisle-name">${esc(aisleLabel(group.aisle))}</span>
          <span class="aisle-meta">${esc(aisleMeta(group, noun))}</span>
        </summary>
        ${body}
      </details>
    `;
  }).join("")}</div>`;
}

function listCard(result, watched, drops, ranked) {
  const presetId = matchingPreset();
  const preset = presetById[presetId];
  const store = activeStore(result);
  const indexed = state.lines.map((row, lineIndex) => ({ ...row, lineIndex }));
  const hidden = ui.snapOnly ? indexed.filter((row) => !snapEligible(itemById[row.itemId])).length : 0;
  const shown = ui.snapOnly ? indexed.filter((row) => snapEligible(itemById[row.itemId])) : indexed;
  const groups = groupByAisle(shown, store ? (line) => (line.have ? 0 : lineShelf(store, line)) : undefined);
  const serves = preset?.serves;
  const perServing = serves && store ? store.shelf / serves : null;
  const bundles = presets.filter((entry) => entry.bundle);
  return `
    <section class="card" id="your-list">
      <div class="section-head">
        <h2>My list</h2>
        <p>${listIsEmpty()
          ? "Your list is empty. Add items from the catalog, or load a preset in one tap."
          : `${presetId === "custom" ? "Custom list." : esc(preset.blurb)} Switching a preset replaces these lines. Already have keeps a pantry item off the trip total.`}</p>
      </div>
      <div class="bundle-row" role="group" aria-label="Family bundles">
        ${bundles.map((entry) => `
          <button type="button" class="chip ${presetId === entry.id ? "is-on" : ""}" data-action="preset" data-preset="${entry.id}">${esc(entry.name)}</button>
        `).join("")}
      </div>
      ${perServing != null ? `<p class="serving" id="cost-per-serving">About ${money(perServing)} per serving for ${serves} at ${esc(store.name)}.</p>` : ""}
      <label class="field">
        <span>Preset</span>
        <select id="preset" data-action="preset">
          <option value="custom" ${presetId === "custom" ? "selected" : ""} disabled>Custom list</option>
          ${presets.map((entry) => `<option value="${entry.id}" ${presetId === entry.id ? "selected" : ""}>${esc(entry.name)}</option>`).join("")}
        </select>
      </label>
      <label class="check">
        <input id="snap-only" type="checkbox" data-action="snap-only" ${ui.snapOnly ? "checked" : ""}>
        SNAP items only
      </label>
      <p class="hint">${SNAP_NOTE}</p>
      ${hidden ? `<p class="hint">${hidden} item${hidden === 1 ? "" : "s"} hidden. The rank still uses the full list.</p>` : ""}
      ${budgetBarCard(result, ranked)}
      ${mealPlanner()}
      ${store ? `<p class="hint">Category subtotals are the shelf at ${esc(store.name)}. Open a category to change quantity or brand tier.</p>` : ""}
      ${shown.length ? aisleBlocks("list", groups, "item", (group) => `
        <ul class="edit-lines">
          ${group.items.map(({ row }) => {
            const entry = row && itemById[row.itemId];
            if (!entry) return "";
            const index = row.lineIndex;
            const priced = store?.priced.find((item) => item.itemId === row.itemId && item.tier === row.tier);
            const unit = priced ? formatUnitPrice(priced.unit, packageSize(entry, row.tier)) : "";
            return `
              <li class="${row.have ? "is-have" : ""}">
                ${watchButton(entry, row.tier)}
                <div class="line-copy">
                  <strong>${esc(entry.name)}</strong> ${snapBadge(entry)}
                  ${priced && store ? stockBadge(row.itemId, store.id, row.tier, { price: priced.unit, source: priced.source, expiredAd: priced.expiredAd, expiredDeal: priced.expiredDeal }) : ""}
                  <span class="hint">${esc(packageSize(entry, row.tier))}${unit ? ` · ${esc(unit)}` : ""}${row.have ? " · on hand" : ""}${priced?.dealLabel ? ` · ${esc(priced.dealLabel)}` : ""}</span>
                  ${priced ? `<span class="badge-row">${agePill(priceAge(priced.source, priced.asOf, localToday()))}${priced.expiredDeal ? `<span class="tag tag-expired">Expired deal</span>` : ""}</span>` : ""}
                </div>
                <label class="qty">
                  <span class="sr-only">Quantity of ${esc(entry.name)}</span>
                  <button type="button" data-action="qty" data-index="${index}" data-dir="-1" aria-label="Decrease ${esc(entry.name)}">−</button>
                  <input id="qty-${index}" inputmode="numeric" value="${row.qty}" data-action="qty-input" data-index="${index}">
                  <button type="button" data-action="qty" data-index="${index}" data-dir="1" aria-label="Increase ${esc(entry.name)}">+</button>
                </label>
                <label class="field field-compact">
                  <span class="sr-only">Brand tier for ${esc(entry.name)}</span>
                  <select data-action="tier" data-index="${index}">
                    ${["store", "name", "premium"].map((tier) => `<option value="${tier}" ${row.tier === tier ? "selected" : ""}>${tierLabel(tier)}</option>`).join("")}
                  </select>
                </label>
                <button type="button" class="text-button have-toggle ${row.have ? "is-on" : ""}" data-action="have" data-index="${index}" aria-pressed="${row.have ? "true" : "false"}">${row.have ? "Already have" : "Already have?"}</button>
                <button type="button" class="text-button" data-action="remove" data-index="${index}">Remove</button>
              </li>
            `;
          }).join("")}
        </ul>
      `) : `<p>${state.lines.length ? "No SNAP-eligible items on this list." : "The catalog is open below. Search or pick an aisle, then tap Add."}</p>`}
      <details class="fold" data-remember="catalog" ${catalogOpenAttr()}>
        <summary>Add an item</summary>
        ${catalogBlock()}
      </details>
      ${watchCard(watched, drops)}
    </section>
  `;
}

function mealPlanner() {
  const selected = state.mealIds || [];
  const merged = mergeMealLines(selected, haveKeysFromLines(state.lines));
  return `
    <details class="fold" data-remember="meals" ${remembered("meals")}>
      <summary>
        <span class="aisle-name">Meal planner</span>
        <span class="aisle-meta">${selected.length ? `${selected.length} dinner${selected.length === 1 ? "" : "s"}` : "5-person dinners"}</span>
      </summary>
      <p class="hint">Toggle the dinners for this week. Overlapping ingredients merge. Lines marked Already have stay off the add.</p>
      <div class="meal-grid">
        ${meals.map((meal) => {
          const on = selected.includes(meal.id);
          return `
            <button type="button" class="chip ${on ? "is-on" : ""}" data-action="meal-toggle" data-meal="${esc(meal.id)}" aria-pressed="${on}">
              ${esc(meal.name)}
            </button>
          `;
        }).join("")}
      </div>
      ${selected.length ? `
        <p class="hint">${merged.length} merged item${merged.length === 1 ? "" : "s"} for ${selected.map((id) => mealById[id]?.name).filter(Boolean).join(", ")}.</p>
        <ul class="plain-list">
          ${merged.slice(0, 8).map((line) => `<li>${line.qty} × ${esc(itemById[line.itemId]?.name || line.itemId)}</li>`).join("")}
        </ul>
        ${merged.length > 8 ? `<p class="hint">${merged.length - 8} more after the first eight.</p>` : ""}
        <button type="button" class="button" data-action="meal-add" ${merged.length ? "" : "disabled"}>Add merged meals to the list</button>
      ` : `<p class="hint">Pick at least one dinner to build a cart.</p>`}
    </details>
  `;
}

function watchCard(watched, drops) {
  const countLabel = watched.length ? `${watched.length} item${watched.length === 1 ? "" : "s"}` : "None";
  const dropLabel = drops ? ` · ${drops} new` : "";
  return `
    <details class="fold" id="watch-list" data-remember="watch" ${remembered("watch")}>
      <summary>
        <span class="aisle-name">Watch list</span>
        <span class="aisle-meta">${esc(countLabel + dropLabel)}</span>
      </summary>
      <p class="hint">The cheapest store right now, saved on this phone. A drop is versus the price when you starred it, or the last time you closed this list.</p>
      ${watched.length ? `
        <ul class="watch-list">
          ${watched.map(({ entry, item, current, diff }) => {
            const unit = current ? formatUnitPrice(current.price, packageSize(item, entry.tier)) : "";
            const since = sinceStarText(diff);
            const age = current ? priceAge(current.source, current.asOf, localToday()) : null;
            return `
              <li class="watch-row">
                ${watchButton(item, entry.tier)}
                <div class="line-copy">
                  <strong>${esc(item.name)}</strong> ${snapBadge(item)}
                  <span class="hint">${esc(tierLabel(entry.tier))} · ${esc(packageSize(item, entry.tier))}${unit ? ` · ${esc(unit)}` : ""}</span>
                  ${diff.badge ? `<span class="tag tag-drop">${esc(diff.badge)}</span>` : ""}
                  ${current ? stockBadge(entry.itemId, current.storeId, entry.tier, current) : ""}
                  ${current ? `<span class="hint">${esc(current.storeName)} · ${money(current.price)}</span>` : `<span class="hint">No price at these chains for this brand.</span>`}
                  ${age ? `<span class="badge-row">${agePill(age, current?.source === "community" && current.n ? `${current.n} community reports` : "")}</span>` : ""}
                  ${since ? `<span class="hint">${esc(since)}</span>` : ""}
                </div>
              </li>
            `;
          }).join("")}
        </ul>
      ` : `<p class="hint">Star an item here or under Add an item. Shelfwise keeps the list on this phone.</p>`}
    </details>
  `;
}

function catalogItemsHtml(entries) {
  return `<ul class="catalog-list">${entries.map((entry) => {
    const tier = addTier(entry);
    return `
      <li>
        <span class="line-copy"><strong>${esc(entry.name)}</strong> ${snapBadge(entry)} <span class="hint">${esc(aisleLabel(entry.aisle))} · ${esc(entry.size)}${entry.brands.name ? ` · ${esc(entry.brands.name)}` : ""}</span></span>
        <span class="row-actions">
          ${watchButton(entry, tier)}
          <button type="button" class="button" data-action="add" data-item="${esc(entry.id)}">Add</button>
        </span>
      </li>
    `;
  }).join("")}</ul>`;
}

function catalogResultsHtml() {
  const query = state.catalogQuery.trim();
  const aisle = state.catalogAisle;
  const brand = state.catalogBrand;
  if (!query && !aisle && !brand) {
    const counts = aisleCounts();
    return `
      <div class="aisle-picks" role="group" aria-label="Aisles">
        ${aisles.map((name) => `
          <button type="button" class="aisle-pick" data-action="aisle-pick" data-aisle="${esc(name)}">${esc(aisleLabel(name))}<span class="aisle-pick-count">${counts[name] || 0}</span></button>
        `).join("")}
      </div>
      <p class="hint">Pick an aisle or search. Every item has a store-brand price at all eight chains.</p>
    `;
  }
  const matches = filterCatalog({ query, aisle, brand });
  const cap = Boolean(query) && !aisle && matches.length > SEARCH_CAP;
  const shown = cap ? matches.slice(0, SEARCH_CAP) : matches;
  const more = matches.length - shown.length;
  const clear = `<button type="button" class="text-button" data-action="catalog-clear">Clear search</button>`;
  if (!shown.length) {
    return `${clear}<p class="hint" role="status">Nothing matches. Try a shorter name or another aisle.</p>`;
  }
  const note = `<p class="hint" role="status">${shown.length} item${shown.length === 1 ? "" : "s"}${more ? `. ${more} more — add an aisle or keep typing.` : ""}</p>`;
  const rows = shown.map((entry) => ({ itemId: entry.id }));
  const groups = groupByAisle(rows);
  const body = groups.length > 1
    ? aisleBlocks("find", groups, "item", (group) => catalogItemsHtml(group.items.map((item) => item.entry).filter(Boolean)), false, false, true)
    : catalogItemsHtml(shown);
  return `${clear}${note}${body}`;
}

function catalogBlock() {
  return `
    <div class="catalog">
      <label class="field">
        <span>Search items or brands</span>
        <input id="catalog-search" type="search" enterkeyhint="search" value="${esc(state.catalogQuery)}" data-action="search" placeholder="Milk, Tide, baby food" autocomplete="off">
      </label>
      <div class="toolbar-row">
        <label class="field">
          <span>Aisle</span>
          <select id="catalog-aisle" data-action="aisle">
            <option value="">All aisles</option>
            ${aisles.map((aisle) => `<option value="${esc(aisle)}" ${state.catalogAisle === aisle ? "selected" : ""}>${esc(aisleLabel(aisle))}</option>`).join("")}
          </select>
        </label>
        <label class="field">
          <span>Brand</span>
          <select id="catalog-brand" data-action="brand-select">
            <option value="">Any brand</option>
            ${brandOptions().map((brand) => `<option value="${esc(brand)}" ${state.catalogBrand === brand ? "selected" : ""}>${esc(brand)}</option>`).join("")}
          </select>
        </label>
      </div>
      <div id="catalog-results">${catalogResultsHtml()}</div>
    </div>
  `;
}

function editorCard(result) {
  const editorId = state.editorStoreId || state.selectedStoreId || result.winner?.id || "aldi";
  const chain = chainById[editorId] || chainById.aldi;
  const rowSpecs = state.editorAll
    ? items.flatMap((entry) => ["store", "name", "premium"].map((tier) => [entry, tier]))
    : state.lines.map((line) => [itemById[line.itemId], line.tier]);
  const edited = countOverrides(editorId);
  const rows = rowSpecs.filter(([entry]) => entry).map(([entry, tier]) => ({ itemId: entry.id, tier, entry }));
  const groups = groupByAisle(rows);
  return `
    <details class="card" id="shelf-prices" data-remember="editor" ${remembered("editor")}>
      <summary><span class="aisle-name">Edit shelf prices</span><span class="aisle-meta">${edited ? `${edited} typed` : "Estimates"}</span></summary>
      <p>Type over any price at ${esc(chain.name)}. A typed price replaces your receipt and the community price for that line. A blank field keeps the receipt, community price, or estimate.</p>
      <div class="toolbar-row">
        <label class="field">
          <span>Store to edit</span>
          <select id="editor-store" data-action="editor-store">
            ${chains.map((entry) => `<option value="${entry.id}" ${entry.id === chain.id ? "selected" : ""}>${esc(entry.name)}</option>`).join("")}
          </select>
        </label>
        <button type="button" class="button" data-action="reset-store" data-store="${chain.id}">Use estimates again</button>
      </div>
      <label class="check">
        <input type="checkbox" data-action="editor-all" ${state.editorAll ? "checked" : ""}>
        Show the whole catalog, not just this list
      </label>
      <p class="hint">${edited ? `${edited} typed price${edited === 1 ? "" : "s"} saved on this device for ${esc(chain.name)}.` : "No typed prices for this store yet."} Use estimates again also clears receipt prices for this store. Community prices stay.</p>
      ${listIsEmpty() && !state.editorAll ? `<p class="hint">This list is empty. Add items from the catalog or load a preset, or show the whole catalog to type a price.</p>` : ""}
      ${aisleBlocks("editor", groups, "price", (group) => `
        <div class="price-table" role="table" aria-label="${esc(group.aisle)} prices at ${esc(chain.name)}">
          <div class="price-row price-head" role="row">
            <span role="columnheader">Item</span>
            <span role="columnheader">Using</span>
            <span role="columnheader">Typed price</span>
          </div>
          ${group.items.map(({ row }) => priceRow(chain.id, row.entry, row.tier)).join("")}
        </div>
      `, false, true)}
    </details>
  `;
}

function priceRow(storeId, entry, tier) {
  const model = quoteUnit(entry.id, storeId, tier, {
    weeklyAds: state.weeklyAds,
    loyalty: state.loyalty,
    overrides: state.overrides,
    receipts: state.receipts,
    community: state.communityRows,
    townId: state.townId,
    today: localToday(),
  });
  const yours = state.overrides?.[storeId]?.[entry.id]?.[tier];
  const inputId = `px-${storeId}-${entry.id}-${tier}`;
  const unit = model ? formatUnitPrice(model.price, packageSize(entry, tier)) : "";
  return `
    <div class="price-row" role="row">
      <span role="cell">
        <strong>${esc(entry.name)}</strong> ${snapBadge(entry)}
        <span class="hint">${esc(tierLabel(tier))} · ${esc(brandLabel(entry, storeId, tier))} · ${esc(packageSize(entry, tier))}</span>
      </span>
      <span role="cell">${model ? `${money(model.price)} ${quoteBadges(model, localToday())}${unit ? `<span class="unit-price">${esc(unit)}</span>` : ""}` : "Not carried"}</span>
      <span role="cell">
        <label class="sr-only" for="${inputId}">Your price for ${esc(entry.name)}, ${esc(tierLabel(tier))}, at this store</label>
        <input id="${inputId}" inputmode="decimal" data-action="override" data-store="${storeId}" data-item="${entry.id}" data-tier="${tier}" value="${yours != null ? yours : ""}">
      </span>
    </div>
  `;
}

function feeCard(result) {
  const store = result.stores.find((entry) => entry.id === state.selectedStoreId) || result.winner || result.stores[0];
  if (!store) {
    return emptyListPrompt("Pickup and delivery", "Add items from the catalog or load a preset to compare pickup and delivery fees.");
  }
  const rows = deliveryRows(chainById[store.id], store.shelf, state.memberships, state.tip);
  const available = rows.filter((row) => row.available);
  const unavailable = rows.filter((row) => !row.available);
  const feeArticle = (row) => `
    <article class="fee">
      <header>
        <h3>${esc(row.name)}</h3>
        ${!row.everywhere ? `<span class="tag">Not everywhere in the Triad</span>` : ""}
      </header>
      <dl>
        <div><dt>Food</dt><dd>${money(row.food)}</dd></div>
        <div><dt>App markup</dt><dd>${money(row.markup)}</dd></div>
        <div><dt>Delivery or pickup</dt><dd>${money(row.fee)}</dd></div>
        <div><dt>Service fee</dt><dd>${money(row.service)}</dd></div>
        <div><dt>Tip</dt><dd>${money(row.tip)}</dd></div>
        <div><dt>Total</dt><dd>${money(row.total)}</dd></div>
      </dl>
      <p class="hint">Estimate · reviewed ${esc(row.asOfLabel || "")}. ${esc(row.note)}</p>
      ${row.sourceUrl ? `<p class="hint"><a class="source-link" href="${esc(row.sourceUrl)}" target="_blank" rel="noopener noreferrer">${esc(row.sourceLabel || "Source")}</a></p>` : ""}
    </article>
  `;
  return `
    <section class="card" id="delivery">
      <div class="section-head">
        <h2>Pickup and delivery</h2>
        <p>For the ${esc(store.name)} shelf of ${money(store.shelf)}. ${esc(FEE_NOTE)}</p>
      </div>
      <label class="field">
        <span>Tip on the fee estimate</span>
        <select id="tip" data-action="tip">
          ${[["none", "No tip"], ["flat5", "$5"], ["pct10", "10%"]].map(([value, label]) => `<option value="${value}" ${state.tip === value ? "selected" : ""}>${label}</option>`).join("")}
        </select>
      </label>
      <details class="fold" data-remember="members" ${remembered("members")}>
        <summary>Memberships</summary>
        <div class="checks">
          ${MEMBERSHIPS.map((member) => `
            <label class="check">
              <input type="checkbox" data-action="member" data-member="${member.id}" ${state.memberships[member.id] ? "checked" : ""}>
              ${esc(member.name)}
            </label>
          `).join("")}
        </div>
        <p class="hint">The Shipt toggle also covers the Target Circle 360 same-day fee estimate ($99 a year, or $49 with a Target Circle Card).</p>
      </details>
      <div class="fee-list">
        ${available.map(feeArticle).join("")}
      </div>
      ${unavailable.length ? `
        <details class="fold" data-remember="fees-off" ${remembered("fees-off")}>
          <summary>${unavailable.length} not offered at ${esc(store.name)}</summary>
          <ul class="plain-list">
            ${unavailable.map((row) => `<li><strong>${esc(row.name)}</strong> — ${esc(row.note)}</li>`).join("")}
          </ul>
        </details>
      ` : ""}
    </section>
  `;
}

function driveCard() {
  const perMile = state.drive.mode === "perMile";
  const gas = gasNow();
  const usingPump = gas.source === "pump";
  const published = effectiveGas({ live: state.liveGas });
  const sourceBits = [
    published.region,
    published.product,
    published.live ? "latest from the EIA API" : "bundled weekly price",
    published.released ? `released ${prettyDate(published.released)}` : "",
  ].filter(Boolean);
  return `
    <section class="card" id="drive">
      <div class="section-head">
        <h2>Gas and the drive</h2>
        <p>Distance is straight-line miles times a road factor, then a round trip. EIA has no Greensboro weekly series, so this is Lower Atlantic regular.</p>
      </div>
      <p class="gas-hero">${money(published.price, 3)} <span>/ gal</span></p>
      <p>${usingPump
        ? `Drive math is using your pump price, ${money(gas.price, 3)}/gal, instead of the EIA week.`
        : `Week of ${esc(prettyDate(published.period) || published.label)}. Drive math uses this price.`}</p>
      ${gasNote ? `<p class="hint hint-warn">${esc(gasNote)}</p>` : ""}
      <label class="field">Price I paid at the pump
        <input id="pump-price" inputmode="decimal" placeholder="Optional" value="${state.drive.pumpPrice ?? ""}" data-action="pump" ${perMile ? "disabled" : ""}>
      </label>
      <div class="button-row">
        ${state.drive.pumpPrice != null ? `<button type="button" class="button button-quiet" data-action="clear-pump">Use the EIA price</button>` : ""}
      </div>
      <details class="fold" data-remember="gas-advanced" ${remembered("gas-advanced")}>
        <summary>Fuel math and the EIA source</summary>
        <p>${esc(sourceBits.join(" · "))}.</p>
        ${published.sourceUrl ? `<p class="hint"><a class="source-link" href="${esc(published.sourceUrl)}" target="_blank" rel="noopener noreferrer">${esc(published.sourceName)}</a></p>` : ""}
        <p class="hint">${esc(gasStatusLine(published))}</p>
        <label class="field">
          <span>Fuel math</span>
          <select id="drive-mode" data-action="drive-mode">
            <option value="mpg" ${!perMile ? "selected" : ""}>MPG and gas price</option>
            <option value="perMile" ${perMile ? "selected" : ""}>Fuel only, per mile</option>
          </select>
        </label>
        <div class="drive-grid">
          <label class="field">Road factor
            <input id="drive-factor" inputmode="decimal" value="${state.drive.roadFactor}" data-action="drive" data-field="roadFactor">
          </label>
          <label class="field">Miles per gallon
            <input id="drive-mpg" inputmode="decimal" value="${state.drive.mpg}" data-action="drive" data-field="mpg" ${perMile ? "disabled" : ""}>
          </label>
          <label class="field">$ per mile
            <input id="drive-mile" inputmode="decimal" value="${state.drive.perMile}" data-action="drive" data-field="perMile" ${perMile ? "" : "disabled"}>
          </label>
        </div>
        <p class="hint">The default $ per mile is ${money(GAS_FALLBACK.price, 3)} ÷ 26 mpg. Time behind the wheel is not priced.</p>
      </details>
    </section>
  `;
}

function gasStatusLine(published) {
  if (!backendConfigured()) return "No price service is configured. This is the bundled EIA week, saved in the app.";
  if (published.live && state.liveGas?.stale) return "The price service last saved this EIA week. A fresh pull did not arrive.";
  if (published.live) return state.liveGas?.fetchedAt ? `Fetched ${state.liveGas.fetchedAt.slice(0, 16).replace("T", " ")} UTC.` : "Fetched from the EIA API.";
  return "The price service has not returned a newer week yet. Showing the bundled EIA price.";
}

function installCard() {
  if (state.installDismissed || isStandalone()) return "";
  const ios = isIosSafari();
  const canPrompt = Boolean(installEvent);
  return `
    <section class="install" id="install">
      <div>
        <h2>Add to your home screen</h2>
        <p>${ios
          ? "Safari: Share, then Add to Home Screen."
          : canPrompt
            ? "The list and last prices work offline."
            : "Use the browser menu, then Install app or Add to Home Screen."}</p>
      </div>
      <div class="button-row">
        ${canPrompt ? `<button type="button" class="button" data-action="install">Install</button>` : ""}
        <button type="button" class="button button-quiet" data-action="dismiss-install">Not now</button>
      </div>
    </section>
  `;
}

function receiptCard() {
  const reading = draft?.phase === "reading";
  const review = draft?.phase === "review";
  return `
    <section class="card" id="receipt">
      <div class="section-head">
        <h2>Scan a receipt</h2>
        <p>The photo is read on this phone and is not uploaded. You check every line before it changes a price.</p>
      </div>
      <div class="button-row">
        <label class="button file-button">Take a photo
          <input class="sr-only" type="file" accept="image/*" capture="environment" data-action="receipt-file">
        </label>
        <label class="button button-quiet file-button">Upload a photo
          <input class="sr-only" type="file" accept="image/*" data-action="receipt-file">
        </label>
      </div>
      <label class="field">Or paste receipt text
        <textarea id="receipt-paste" rows="4" data-action="receipt-paste">${esc(receiptPaste)}</textarea>
      </label>
      <button type="button" class="button button-quiet" data-action="receipt-paste-go">Read pasted text</button>
      ${reading ? `<p class="status-line" role="status">${esc(draft.message || "Reading the receipt…")}</p>` : ""}
      ${draft?.previewUrl ? `<img class="receipt-preview" alt="Receipt photo, kept on this phone" src="${esc(draft.previewUrl)}">` : ""}
      ${draft?.phase === "error" ? `<p class="hint hint-warn">${esc(draft.message)}</p>` : ""}
      ${review ? receiptReview() : ""}
    </section>
  `;
}

function receiptFinder(row, index) {
  const chosen = row.itemId ? itemById[row.itemId] : null;
  const typed = row.find != null ? row.find : (chosen ? chosen.name : "");
  const suggestions = row.find != null && row.find.trim().length >= 2 ? suggestItems(row.find, 6) : [];
  const candidates = !chosen && Array.isArray(row.candidates) ? row.candidates : [];
  const suggestionHtml = suggestions.length ? `
    <ul class="suggest" role="listbox" aria-label="Matching items">
      ${suggestions.map((entry) => `
        <li><button type="button" role="option" data-action="receipt-pick" data-index="${index}" data-item="${esc(entry.itemId)}" data-tier="${esc(entry.tier)}">${esc(entry.name)} <span class="hint">${esc(entry.size)} · ${esc(tierLabel(entry.tier))}</span></button></li>
      `).join("")}
    </ul>
  ` : "";
  const candidateHtml = candidates.length ? `
    <div class="candidate-row" role="group" aria-label="Possible matches">
      ${candidates.map((entry) => `
        <button type="button" class="chip" data-action="receipt-pick" data-index="${index}" data-item="${esc(entry.itemId)}" data-tier="${esc(entry.tier)}">${esc(entry.name)}</button>
      `).join("")}
    </div>
    <p class="hint">This line matches more than one item. Tap the right one.</p>
  ` : "";
  return `
    <label class="field">Shelfwise item
      <input id="receipt-find-${index}" type="search" enterkeyhint="search" data-action="receipt-find" data-index="${index}" value="${esc(typed)}" placeholder="Milk, Campbell's, Quaker" autocomplete="off">
    </label>
    ${chosen ? `<p class="hint">Using ${esc(chosen.name)}.</p>` : `<p class="hint">Type a name, or pick a match below.</p>`}
    ${candidateHtml}
    ${suggestionHtml}
  `;
}

function receiptReview() {
  const shareReady = backendConfigured();
  return `
    <div class="toolbar-row">
      <label class="field">Store on the receipt
        <select id="receipt-store" data-action="receipt-store">
          <option value="">Choose a store</option>
          ${chains.map((chain) => `<option value="${chain.id}" ${draft.storeId === chain.id ? "selected" : ""}>${esc(chain.name)}</option>`).join("")}
        </select>
      </label>
      <label class="field">Receipt date
        <input id="receipt-date" type="date" value="${esc(draft.date)}" data-action="receipt-date">
      </label>
      <label class="field">Town for the community pool
        <select id="receipt-town" data-action="receipt-town">
          ${towns.map((town) => `<option value="${town.id}" ${draft.townId === town.id ? "selected" : ""}>${esc(town.name)}</option>`).join("")}
        </select>
      </label>
    </div>
    <p class="hint">Check that the price is for one package, not a multi-quantity line total. Uncheck anything that is not a Shelfwise item.</p>
    <div>
      ${draft.rows.map((row, index) => `
        <div class="receipt-row ${row.include ? "" : "is-skipped"}">
          <label class="check">
            <input type="checkbox" data-action="receipt-include" data-index="${index}" ${row.include ? "checked" : ""}>
            Use this line
          </label>
          <p class="hint">${esc(row.raw)}</p>
          ${receiptFinder(row, index)}
          <div class="toolbar-row">
            <label class="field">Brand tier
              <select data-action="receipt-tier" data-index="${index}">
                ${["store", "name", "premium"].map((tier) => `<option value="${tier}" ${row.tier === tier ? "selected" : ""}>${tierLabel(tier)}</option>`).join("")}
              </select>
            </label>
            <label class="field">Price
              <input id="receipt-price-${index}" inputmode="decimal" data-action="receipt-price" data-index="${index}" value="${row.price}">
            </label>
          </div>
        </div>
      `).join("")}
    </div>
    <label class="check">
      <input type="checkbox" data-action="receipt-share" ${draft.share ? "checked" : ""} ${shareReady ? "" : "disabled"}>
      Share these prices with the Shelfwise community
    </label>
    <p class="hint">${shareReady
      ? "Optional. This sends the store, item, price, date, and town only. No photo, no name, no account."
      : "Community sharing needs the price service. Prices you confirm still save on this phone."}</p>
    <div class="button-row">
      <button type="button" class="button" data-action="receipt-save">Save checked prices</button>
      <button type="button" class="button button-quiet" data-action="receipt-cancel">Discard</button>
    </div>
  `;
}

function applyPreset(id) {
  const preset = presetById[id];
  if (!preset) return;
  state.lines = cloneLines(preset.lines);
  state.selectedStoreId = null;
  persist();
  render();
}

function runListAction(value) {
  if (value === "download") downloadList();
  else if (value === "share") shareList();
  else if (value === "print") window.print();
  else if (value === "doordash") openService("https://www.doordash.com/search?query=grocery", "List copied. DoorDash search is open. Paste the list there.");
  else if (value === "ubereats") openService("https://www.ubereats.com/search?q=grocery", "List copied. Uber Eats search is open. Paste the list there.");
  else if (value === "instacart") sendInstacart();
}

function matchingPreset() {
  for (const preset of presets) {
    if (preset.lines.length !== state.lines.length) continue;
    const same = preset.lines.every((line, index) => {
      const current = state.lines[index];
      return current && current.itemId === line.itemId && current.qty === line.qty && current.tier === line.tier;
    });
    if (same) return preset.id;
  }
  return "custom";
}

function countOverrides(storeId) {
  const bucket = state.overrides[storeId] || {};
  let count = 0;
  for (const tiers of Object.values(bucket)) count += Object.keys(tiers).length;
  return count;
}

function addTier(entry) {
  const brand = state.catalogBrand.trim().toLowerCase();
  if (!brand) return entry.defaultTier || "store";
  if ((entry.brands.name || "").toLowerCase() === brand) return "name";
  if ((entry.brands.premium || "").toLowerCase() === brand) return "premium";
  if ((entry.brands.name || "").toLowerCase().includes(brand)) return "name";
  if ((entry.brands.premium || "").toLowerCase().includes(brand)) return "premium";
  return "store";
}

function onClick(event) {
  const button = event.target.closest("[data-action]");
  if (!button || button.tagName === "INPUT" || button.tagName === "SELECT") return;
  const action = button.dataset.action;
  if (action === "select-store") {
    state.selectedStoreId = button.dataset.store;
    persist();
    if (ui.panel !== "stores") openPanel("stores");
    else render();
  } else if (action === "panel") {
    openPanel(button.dataset.panel);
  } else if (action === "rank-all") {
    ui.rankAll = !ui.rankAll;
    saveUi(ui);
    render();
  } else if (action === "show-winner") {
    state.selectedStoreId = null;
    persist();
    render();
  } else if (action === "preset") {
    applyPreset(button.dataset.preset);
  } else if (action === "qty") {
    const index = Number(button.dataset.index);
    const line = state.lines[index];
    if (!line) return;
    line.qty = Math.min(99, Math.max(1, line.qty + Number(button.dataset.dir)));
    persist();
    render();
  } else if (action === "remove") {
    state.lines.splice(Number(button.dataset.index), 1);
    persist();
    render();
  } else if (action === "watch") {
    toggleWatch(button.dataset.item, button.dataset.tier);
  } else if (action === "snap-all") {
    ui.snapOnly = false;
    saveUi(ui);
    render();
  } else if (action === "add") {
    const entry = itemById[button.dataset.item];
    if (!entry) return;
    const result = addLine(state.lines, entry.id, addTier(entry));
    if (!result.added && result.reason === "limit") {
      toast(`A list holds ${LIST_LIMIT} lines. Remove one to add another.`);
      return;
    }
    if (!result.added && result.reason === "qty") {
      toast("Quantity stays at 99.");
      return;
    }
    state.lines = result.lines;
    persist();
    render();
  } else if (action === "aisle-pick") {
    state.catalogAisle = button.dataset.aisle || "";
    render();
  } else if (action === "catalog-clear") {
    state.catalogQuery = "";
    state.catalogAisle = "";
    state.catalogBrand = "";
    render();
  } else if (action === "brand") {
    state.catalogBrand = button.dataset.brand || "";
    render();
  } else if (action === "reset-store") {
    delete state.overrides[button.dataset.store];
    delete state.receipts[button.dataset.store];
    persist();
    render();
    toast(`Typed and receipt prices cleared for ${chainById[button.dataset.store].name}.`);
  } else if (action === "locate") {
    locate();
  } else if (action === "forget-geo") {
    state.geo = null;
    state.geoError = "";
    persist();
    render();
  } else if (action === "apply-swap") {
    const index = state.lines.findIndex((entry) => entry.itemId === button.dataset.item && entry.tier === button.dataset.from);
    if (index >= 0) state.lines = setLineTier(state.lines, index, "store");
    persist();
    render();
  } else if (action === "fill-store-brand") {
    const origin = currentOrigin();
    const result = scoreTrip(tripOptions(origin));
    const store = result.stores.find((entry) => entry.id === (state.selectedStoreId || result.winner?.id));
    if (!store) return;
    state.lines = useStoreBrand(state.lines, store.missing);
    persist();
    render();
  } else if (action === "download") {
    downloadList();
  } else if (action === "share") {
    shareOpen = true;
    render();
  } else if (action === "share-close") {
    shareOpen = false;
    render();
  } else if (action === "share-link") {
    shareList();
    shareOpen = false;
    render();
  } else if (action === "share-text") {
    copyChecklist();
  } else if (action === "share-house") {
    startHouseholdShare();
  } else if (action === "share-join") {
    joinHouseholdShare();
  } else if (action === "weight") {
    if (!WEIGHTS.some((mode) => mode.id === button.dataset.priority)) return;
    state.priority = button.dataset.priority;
    persist();
    render();
  } else if (action === "shop-mode") {
    if (!SHOP_MODES.some((mode) => mode.id === button.dataset.mode)) return;
    state.shopMode = button.dataset.mode;
    persist();
    render();
  } else if (action === "meal-toggle") {
    const id = button.dataset.meal;
    if (!mealById[id]) return;
    const next = new Set(state.mealIds || []);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    state.mealIds = [...next];
    persist();
    render();
  } else if (action === "meal-add") {
    const merged = mergeMealLines(state.mealIds || [], haveKeysFromLines(state.lines));
    if (!merged.length) {
      toast("Those dinners are already marked as on hand.");
      return;
    }
    const result = addMealLines(state.lines, merged, LIST_LIMIT);
    state.lines = result.lines;
    persist();
    render();
    toast(`Added ${result.added + result.bumped} meal line${result.added + result.bumped === 1 ? "" : "s"} to the list.`);
  } else if (action === "have") {
    const line = state.lines[Number(button.dataset.index)];
    if (!line) return;
    line.have = !line.have;
    if (!line.have) delete line.have;
    persist();
    render();
  } else if (action === "cart-toggle") {
    const key = button.dataset.key;
    const cart = Array.isArray(state.cart) ? state.cart.slice() : [];
    const index = cart.indexOf(key);
    if (index >= 0) cart.splice(index, 1);
    else cart.push(key);
    state.cart = cart;
    persist();
    render();
  } else if (action === "fix-open") {
    fixing = fixing === button.dataset.key ? "" : button.dataset.key;
    render();
    const field = document.querySelector("[data-action=fix-price]");
    field?.focus();
  } else if (action === "receipt-pick") {
    const row = draft?.rows[Number(button.dataset.index)];
    const entry = itemById[button.dataset.item];
    if (!row || !entry) return;
    row.itemId = entry.id;
    row.tier = ["store", "name", "premium"].includes(button.dataset.tier) ? button.dataset.tier : "store";
    row.include = true;
    row.find = entry.name;
    row.candidates = [];
    render();
  } else if (action === "export-backup") {
    downloadBackup();
  } else if (action === "print") {
    window.print();
  } else if (action === "doordash") {
    openService("https://www.doordash.com/search?query=grocery", "List copied. DoorDash search is open. Paste the list there.");
  } else if (action === "ubereats") {
    openService("https://www.ubereats.com/search?q=grocery", "List copied. Uber Eats search is open. Paste the list there.");
  } else if (action === "instacart") {
    sendInstacart();
  } else if (action === "install") {
    promptInstall();
  } else if (action === "reload-app") {
    location.reload();
  } else if (action === "dismiss-install") {
    state.installDismissed = true;
    persist();
    render();
  } else if (action === "clear-pump") {
    state.drive.pumpPrice = null;
    persist();
    render();
  } else if (action === "receipt-paste-go") {
    openReview(receiptPaste);
  } else if (action === "receipt-cancel") {
    clearDraft();
    render();
  } else if (action === "receipt-save") {
    saveReceipt();
  }
}

function onChange(event) {
  const input = event.target;
  const action = input.dataset.action;
  if (action === "preset") {
    applyPreset(input.value);
  } else if (action === "select-store") {
    state.selectedStoreId = input.value || null;
    persist();
    render();
  } else if (action === "shop-store") {
    state.shopStoreId = input.value || null;
    fixing = "";
    persist();
    render();
  } else if (action === "list-action") {
    const value = input.value;
    input.value = "";
    runListAction(value);
  } else if (action === "town") {
    if (input.value) {
      state.townId = input.value;
      state.geo = null;
      state.geoError = "";
    }
    persist();
    render();
  } else if (action === "priority") {
    state.priority = input.value;
    persist();
    render();
  } else if (action === "ads") {
    state.weeklyAds = input.checked;
    persist();
    render();
  } else if (action === "snap-only") {
    ui.snapOnly = input.checked;
    saveUi(ui);
    render();
  } else if (action === "budget") {
    state.budgetOn = input.checked;
    persist();
    render();
  } else if (action === "loyalty") {
    state.loyalty[input.dataset.store] = input.checked;
    persist();
    render();
  } else if (action === "tier") {
    state.lines = setLineTier(state.lines, Number(input.dataset.index), input.value);
    persist();
    render();
  } else if (action === "aisle") {
    state.catalogAisle = input.value;
    render();
  } else if (action === "brand-select") {
    state.catalogBrand = input.value;
    render();
  } else if (action === "editor-store") {
    state.editorStoreId = input.value;
    persist();
    render();
  } else if (action === "editor-all") {
    state.editorAll = input.checked;
    persist();
    render();
  } else if (action === "tip") {
    state.tip = input.value;
    persist();
    render();
  } else if (action === "member") {
    state.memberships[input.dataset.member] = input.checked;
    persist();
    render();
  } else if (action === "drive-mode") {
    state.drive.mode = input.value;
    persist();
    render();
  } else if (action === "import-backup") {
    const file = input.files?.[0];
    input.value = "";
    if (file) readBackup(file);
  } else if (action === "fix-price" || action === "override" || action === "drive" || action === "qty-input" || action === "pump" || action === "budget-cap" || action === "time-value" || action === "split-min") {
    if (isPartialNumber(input.value)) {
      clearTimeout(renderTimer);
      return;
    }
    commitField(input);
    persist();
    render();
  } else if (action === "receipt-store") {
    if (draft) draft.storeId = input.value;
    render();
  } else if (action === "receipt-date") {
    if (draft) draft.date = input.value;
    render();
  } else if (action === "receipt-town") {
    if (draft) draft.townId = input.value;
    render();
  } else if (action === "receipt-include") {
    const row = draft?.rows[Number(input.dataset.index)];
    if (row) row.include = input.checked;
    render();
  } else if (action === "receipt-item") {
    const row = draft?.rows[Number(input.dataset.index)];
    if (row) {
      row.itemId = input.value;
      row.include = Boolean(input.value);
    }
    render();
  } else if (action === "receipt-tier") {
    const row = draft?.rows[Number(input.dataset.index)];
    if (row) row.tier = input.value;
    render();
  } else if (action === "receipt-share") {
    if (draft) draft.share = input.checked;
  } else if (action === "receipt-file") {
    const file = input.files?.[0];
    input.value = "";
    if (file) readPhoto(file);
  } else if (action === "receipt-price") {
    commitReceiptPrice(input);
  }
}

function onInput(event) {
  const input = event.target;
  const action = input.dataset.action;
  if (action === "search") {
    state.catalogQuery = input.value;
    if (ui.panel !== "list") return;
    cancelAnimationFrame(catalogFrame);
    catalogFrame = requestAnimationFrame(() => {
      const node = document.getElementById("catalog-results");
      if (!node) {
        render();
        return;
      }
      node.innerHTML = catalogResultsHtml();
    });
    return;
  }
  if (action === "receipt-paste") {
    receiptPaste = input.value;
    return;
  }
  if (action === "receipt-find") {
    const row = draft?.rows[Number(input.dataset.index)];
    if (!row) return;
    row.find = input.value;
    const chosen = row.itemId ? itemById[row.itemId] : null;
    if (!chosen || input.value.trim() !== chosen.name) {
      row.itemId = "";
      row.include = false;
    }
    render();
    return;
  }
  if (action === "receipt-price") {
    if (isPartialNumber(input.value)) return;
    commitReceiptPrice(input);
    return;
  }
  if (action === "fix-price" || action === "override" || action === "drive" || action === "qty-input" || action === "pump" || action === "budget-cap" || action === "time-value" || action === "split-min") {
    if (isPartialNumber(input.value)) {
      clearTimeout(renderTimer);
      return;
    }
    if (commitField(input)) scheduleRender();
  }
}

function commitField(input) {
  const raw = input.value.trim();
  if (input.dataset.action === "qty-input") {
    const qty = Number(raw);
    if (!Number.isFinite(qty)) return false;
    state.lines[Number(input.dataset.index)].qty = Math.min(99, Math.max(1, Math.round(qty)));
    return true;
  }
  if (input.dataset.action === "budget-cap") {
    if (raw === "") return false;
    if (!/^\d+(\.\d{1,2})?$/.test(raw)) return false;
    const value = Number(raw);
    if (value <= 0 || value > 2000) return false;
    state.budgetCap = Math.round(value * 100) / 100;
    return true;
  }
  if (input.dataset.action === "time-value") {
    if (raw === "") return false;
    if (!/^\d+(\.\d{1,2})?$/.test(raw)) return false;
    const value = Number(raw);
    if (value < 0 || value > 80) return false;
    state.timeValue = Math.round(value * 100) / 100;
    return true;
  }
  if (input.dataset.action === "split-min") {
    if (raw === "") return false;
    if (!/^\d+(\.\d{1,2})?$/.test(raw)) return false;
    const value = Number(raw);
    if (value < 0 || value > 200) return false;
    state.splitMinSave = Math.round(value * 100) / 100;
    return true;
  }
  if (input.dataset.action === "pump") {
    if (raw === "") {
      state.drive.pumpPrice = null;
      return true;
    }
    if (!/^\d+(\.\d{1,3})?$/.test(raw)) return false;
    state.drive.pumpPrice = Math.min(20, Math.max(0, Math.round(Number(raw) * 1000) / 1000));
    return true;
  }
  const decimals = input.dataset.action === "drive" ? 3 : 2;
  const pattern = decimals === 3 ? /^\d+(\.\d{1,3})?$/ : /^\d+(\.\d{1,2})?$/;
  if (raw !== "" && !pattern.test(raw)) return false;
  if (input.dataset.action === "drive") {
    if (raw === "") return false;
    const value = Number(raw);
    const field = input.dataset.field;
    const limits = { mpg: [5, 100], gasPrice: [0, 20], roadFactor: [1, 2.5], perMile: [0, 5] };
    const [min, max] = limits[field];
    state.drive[field] = Math.min(max, Math.max(min, value));
    return true;
  }
  const { store, item, tier } = input.dataset;
  state.overrides[store] ||= {};
  state.overrides[store][item] ||= {};
  if (raw === "") delete state.overrides[store][item][tier];
  else state.overrides[store][item][tier] = Number(raw);
  if (!Object.keys(state.overrides[store][item]).length) delete state.overrides[store][item];
  if (!Object.keys(state.overrides[store]).length) delete state.overrides[store];
  return true;
}

function activeStore(result) {
  return result.stores.find((entry) => entry.id === state.selectedStoreId) || result.winner || result.stores[0];
}

function currentListText() {
  const origin = currentOrigin();
  const result = scoreTrip(tripOptions(origin));
  const store = activeStore(result);
  return listText({ lines: state.lines, store, placeLabel: origin.label });
}

function downloadList() {
  const blob = new Blob([currentListText()], { type: "text/plain" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "shelfwise-list.txt";
  link.click();
  URL.revokeObjectURL(link.href);
  toast("List downloaded as text.");
}

function shareModal() {
  return `
    <div class="share-back">
      <button type="button" class="share-dismiss" data-action="share-close" aria-label="Close share"></button>
      <div class="share-modal" role="dialog" aria-modal="true" aria-labelledby="share-title">
        <h2 id="share-title">Share this list</h2>
        <p>${listIsEmpty()
          ? "This list is empty. You can still copy a link, or add items from the catalog or a preset first. Typed prices stay on this phone."
          : "No account. The link opens the same basket, quantities, tiers, and town on another phone. Typed prices stay on this one."}</p>
        <div class="button-row">
          <button type="button" class="button" data-action="share-link">Copy link</button>
          <button type="button" class="button button-quiet" data-action="share-text">Copy aisle checklist</button>
        </div>
        ${backendConfigured() ? `
          <p class="hint">A household code syncs this list through the price service. The #s= link still works with no backend.</p>
          <div class="button-row">
            <button type="button" class="button" data-action="share-house">${state.householdCode ? `Update code ${esc(state.householdCode)}` : "Create household code"}</button>
            <button type="button" class="button button-quiet" data-action="share-join">Join a code</button>
          </div>
        ` : `<p class="hint">The share link works with no account. Live household sync needs the optional worker.</p>`}
        <button type="button" class="text-button" data-action="share-close">Close</button>
      </div>
    </div>
  `;
}

function checklistNow() {
  const origin = currentOrigin();
  const result = scoreTrip(tripOptions(origin));
  const plan = budgetPlan(result, state.lines, tripOptions(origin), state.budgetOn ? state.budgetCap : 0);
  return aisleChecklist({
    lines: state.lines,
    store: result.winner,
    placeLabel: origin.label,
    plan,
  });
}

async function copyChecklist() {
  const ok = await copyText(checklistNow());
  shareOpen = false;
  render();
  toast(ok ? "Aisle checklist copied." : "Couldn't copy the checklist.");
}

function downloadBackup() {
  const blob = new Blob([JSON.stringify(exportBackup(state), null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "shelfwise-backup.json";
  link.click();
  URL.revokeObjectURL(link.href);
  toast("Backup downloaded. It stays on this device until you move the file.");
}

function readBackup(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const incoming = importBackup(JSON.parse(String(reader.result || "")));
      if (!incoming) {
        toast("That file is not a Shelfwise backup.");
        return;
      }
      state = {
        ...state,
        watch: incoming.watch,
        receipts: incoming.receipts,
        overrides: incoming.overrides,
        townId: incoming.townId,
        priority: incoming.priority,
        weeklyAds: incoming.weeklyAds,
        loyalty: incoming.loyalty,
        budgetOn: incoming.budgetOn,
        budgetCap: incoming.budgetCap,
        shopMode: incoming.shopMode,
        timeValue: incoming.timeValue,
        splitMinSave: incoming.splitMinSave,
        mealIds: incoming.mealIds,
        drive: incoming.drive,
        tip: incoming.tip,
        memberships: incoming.memberships,
        lines: incoming.lines,
      };
      persist();
      render();
      toast("Backup restored on this phone.");
    } catch {
      toast("That file is not a Shelfwise backup.");
    }
  };
  reader.readAsText(file);
}

function newHouseholdCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => alphabet[byte % alphabet.length]).join("");
}

async function startHouseholdShare() {
  if (!backendConfigured()) {
    toast("Household sync needs the optional worker. The share link still works.");
    return;
  }
  const code = state.householdCode || newHouseholdCode();
  try {
    await saveSharedList(code, { lines: state.lines, townId: state.townId });
    state.householdCode = code;
    persist();
    shareOpen = false;
    render();
    toast(`Household code ${code} is saved. Another phone can join that code.`);
  } catch {
    toast("The household list didn't save. The share link still works.");
  }
}

async function joinHouseholdShare() {
  if (!backendConfigured()) {
    toast("Household sync needs the optional worker. The share link still works.");
    return;
  }
  const typed = window.prompt("Household code");
  const code = String(typed || "").trim().toUpperCase();
  if (!/^[A-Z0-9]{6,10}$/.test(code)) {
    toast("Enter the 6 to 10 character household code.");
    return;
  }
  try {
    const body = await fetchSharedList(code);
    if (!Array.isArray(body.lines)) throw new Error("list");
    const incoming = sanitizeState({ ...state, lines: body.lines, townId: body.townId || state.townId });
    state.lines = incoming.lines;
    state.townId = incoming.townId;
    state.householdCode = code;
    persist();
    shareOpen = false;
    render();
    toast(`Joined household ${code}.`);
  } catch {
    toast("That household code was not found or has expired.");
  }
}

async function shareList() {
  const hash = `#s=${encodeShare(state)}`;
  history.replaceState(null, "", hash);
  const url = `${location.origin}${location.pathname}${location.search}${hash}`;
  const ok = await copyText(url);
  toast(ok
    ? "Share link copied. Edited shelf prices stay on this device and are not in the link."
    : "Couldn't copy the link. It is in the address bar.");
}

async function openService(url, message) {
  window.open(url, "_blank", "noopener,noreferrer");
  const ok = await copyText(currentListText());
  toast(ok ? message : "The search is open. Copy the list from the downloaded text if the clipboard was blocked.");
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.left = "-999px";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

function locate() {
  if (!navigator.geolocation) {
    state.geoError = "This browser can't share a location. Pick a town instead.";
    render();
    return;
  }
  state.geoError = "Asking the browser for a location…";
  render();
  navigator.geolocation.getCurrentPosition(
    (position) => {
      state.geo = { lat: position.coords.latitude, lng: position.coords.longitude };
      state.geoError = "";
      persist();
      render();
      toast("Location saved on this device only.");
    },
    () => {
      state.geoError = "Location permission was denied or unavailable. Pick a town instead.";
      render();
    },
    { enableHighAccuracy: false, maximumAge: 600000, timeout: 8000 },
  );
}

async function refreshRemote() {
  if (!backendConfigured()) return;
  try {
    const health = await fetchHealth();
    services.instacart = Boolean(health.instacart);
    services.gas = Boolean(health.gas);
    services.pool = Boolean(health.pool);
  } catch {
    services.instacart = false;
    gasNote = "The price service didn't answer. Showing the saved EIA price.";
  }
  if (services.gas !== false) {
    try {
      const gas = await fetchGas();
      if (Number.isFinite(Number(gas?.price)) && gas.period) {
        state.liveGas = {
          price: Number(gas.price),
          period: gas.period,
          label: gas.label || "",
          region: gas.region || "",
          product: gas.product || "",
          sourceName: gas.sourceName || "",
          sourceUrl: gas.sourceUrl || "",
          series: gas.series || "",
          fetchedAt: gas.fetchedAt || "",
          stale: Boolean(gas.stale),
          released: gas.released || "",
        };
        gasNote = gas.stale ? "The EIA pull failed. Showing the last week the price service saved." : "";
        persist();
      }
    } catch {
      gasNote = "The EIA price didn't load. Showing the newest saved weekly price.";
    }
  }
  if (services.pool !== false) {
    try {
      const pool = await fetchPrices();
      if (Array.isArray(pool.prices)) {
        state.communityRows = pool.prices;
        persist();
      }
    } catch {
      /* Keep the last community rows saved on this phone. */
    }
  }
  render();
}

async function promptInstall() {
  if (!installEvent) return;
  installEvent.prompt();
  await installEvent.userChoice.catch(() => {});
  installEvent = null;
  state.installDismissed = true;
  persist();
  render();
}

function clearDraft() {
  if (draft?.previewUrl) URL.revokeObjectURL(draft.previewUrl);
  draft = null;
}

function openReview(text, previewUrl = "") {
  const previous = draft?.previewUrl || "";
  if (previous && previous !== previewUrl) URL.revokeObjectURL(previous);
  const parsed = parseReceiptText(text);
  if (!parsed.rows.length) {
    draft = { phase: "error", message: "No prices were found. Try a clearer photo, or paste the receipt text.", previewUrl };
    render();
    return;
  }
  draft = {
    phase: "review",
    message: "",
    previewUrl,
    storeId: parsed.storeId,
    date: parsed.date || localToday(),
    townId: state.townId,
    share: false,
    rows: parsed.rows.map((row) => ({ ...row })),
  };
  ui.panel = "scan";
  saveUi(ui);
  render();
  document.getElementById("receipt")?.scrollIntoView({ block: "start", behavior: "instant" });
}

async function readPhoto(file) {
  clearDraft();
  const previewUrl = URL.createObjectURL(file);
  draft = { phase: "reading", message: "Reading the receipt on this phone…", previewUrl, rows: [] };
  ui.panel = "scan";
  saveUi(ui);
  render();
  try {
    const text = await readReceiptImage(file, (message) => {
      if (draft) draft.message = message;
      const node = document.querySelector("#receipt .status-line");
      if (node) node.textContent = message;
    });
    const url = draft?.previewUrl || previewUrl;
    openReview(text, url);
  } catch {
    draft = {
      phase: "error",
      message: "The reader couldn't finish. You can paste the receipt text instead. The photo stayed on this phone.",
      previewUrl,
      rows: [],
    };
    render();
  }
}

function commitReceiptPrice(input) {
  const row = draft?.rows[Number(input.dataset.index)];
  if (!row) return;
  const raw = input.value.trim();
  if (raw === "" || !/^\d+(\.\d{1,2})?$/.test(raw)) return;
  row.price = Number(raw);
}

function saveReceipt() {
  if (!draft || draft.phase !== "review") return;
  const storeId = draft.storeId;
  if (!chainById[storeId]) {
    toast("Choose the store on the receipt.");
    return;
  }
  const date = draft.date || localToday();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    toast("Enter the receipt date.");
    return;
  }
  const reports = [];
  for (const row of draft.rows) {
    if (!row.include || !itemById[row.itemId]) continue;
    const price = Number(row.price);
    if (!Number.isFinite(price) || price < 0.01 || price > 500) continue;
    const rounded = Math.round(price * 100) / 100;
    state.receipts[storeId] ||= {};
    state.receipts[storeId][row.itemId] ||= {};
    state.receipts[storeId][row.itemId][row.tier || "store"] = { price: rounded, date };
    reports.push({
      storeId,
      itemId: row.itemId,
      tier: row.tier || "store",
      price: rounded,
      date,
      town: draft.townId || "",
    });
  }
  if (!reports.length) {
    toast("Check at least one matched item before saving.");
    return;
  }
  const share = Boolean(draft.share) && backendConfigured();
  const session = share ? deviceSession() : "";
  persist();
  clearDraft();
  render();
  if (!share) {
    toast(`Saved ${reports.length} price${reports.length === 1 ? "" : "s"} on this phone.`);
    return;
  }
  if (!session) {
    toast("Saved on this phone. Sharing needs local storage for an anonymous id.");
    return;
  }
  submitPrices(reports, session).then((body) => {
    if (Array.isArray(body.prices)) state.communityRows = body.prices;
    persist();
    render();
    toast(`Saved on this phone and shared ${body.saved ?? reports.length} price${reports.length === 1 ? "" : "s"}.`);
  }).catch(() => {
    toast("Saved on this phone. The community pool didn't accept the share.");
  });
}

async function sendInstacart() {
  const lines = state.lines.map((line) => {
    const entry = itemById[line.itemId];
    return {
      name: `${entry?.name || "Item"} ${entry ? packageSize(entry, line.tier) : ""}`.trim(),
      quantity: line.qty,
      display: entry?.name || "Item",
    };
  });
  if (backendConfigured() && services.instacart !== false && lines.length) {
    try {
      const result = await createInstacartLink({
        title: "Shelfwise list",
        lines,
        linkback: location.href.split("#")[0],
      });
      const url = instacartLinkUrl(result.url);
      if (url) {
        window.open(url, "_blank", "noopener,noreferrer");
        toast("Instacart shopping list is open.");
        return;
      }
    } catch {
      /* Fall through to search. */
    }
  }
  await openService(
    "https://www.instacart.com/store/s?k=grocery",
    "List copied. Instacart search is open. Paste the list there. A one-tap list needs the worker and an Instacart key.",
  );
}

function toast(message) {
  const node = document.getElementById("toast");
  node.textContent = message;
  node.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { node.hidden = true; }, 3600);
}
