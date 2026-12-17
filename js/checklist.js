/**
 * Plain-text aisle checklist for a family text. The shelf figures are the
 * ranking on this phone. Typed prices are not inside the link itself.
 */

import { itemById, aisleLabel, packageSize } from "../data/items.js";
import { groupByAisle } from "./group.js";
import { money, tierLabel } from "./format.js";

export function aisleChecklist({ lines, store, placeLabel, plan }) {
  const shopping = [];
  const onHand = [];
  for (const line of lines || []) {
    if (!line || !itemById[line.itemId]) continue;
    if (line.have) onHand.push(line);
    else shopping.push(line);
  }

  const header = [
    "Shelfwise list",
    `Town: ${placeLabel || "Piedmont Triad"}`,
    store ? `Winner: ${store.name}` : "No complete store yet",
  ];
  if (store) header.push(`Estimated shelf ${money(store.shelf)}`);
  header.push("");

  const body = [];
  const groups = groupByAisle(shopping, (line) => lineShelf(store, line));
  if (!groups.length) body.push("Nothing left to buy.", "");
  for (const group of groups) {
    const sub = group.subtotal == null ? "" : ` · ${money(group.subtotal)}`;
    body.push(`${aisleLabel(group.aisle)}${sub}`);
    for (const item of group.items) body.push(checkLine(item.row, false));
    body.push("");
  }
  if (onHand.length) {
    body.push("Already have");
    for (const line of onHand) body.push(checkLine(line, true));
    body.push("");
  }
  if (plan?.active && plan.cap != null) {
    body.push(`Budget cap ${money(plan.cap)}`);
    if (plan.basket == null) body.push("Set a list before the cap can apply.");
    else if (!plan.over) body.push(`${plan.storeName} shelf is under the cap.`);
    else {
      body.push(`${plan.storeName} shelf is ${money(plan.gap)} over the cap.`);
      for (const swap of plan.swaps || []) {
        if (swap.kind === "split") body.push(`- Two-store split (${swap.name}), save ${money(swap.savings)} on the shelf`);
        else body.push(`- ${swap.qty} × ${swap.name}: ${tierLabel(swap.fromTier)} → store brand, save ${money(swap.savings)}`);
      }
    }
    body.push("");
  }
  body.push("Made with Shelfwise. Estimates only.");
  return [...header, ...body].join("\n").replace(/\n{3,}/g, "\n\n");
}

function lineShelf(store, line) {
  const row = store?.priced?.find((entry) => entry.itemId === line.itemId && entry.tier === line.tier);
  return row ? row.lineShelf : null;
}

function checkLine(line, have) {
  const entry = itemById[line.itemId];
  const box = have ? "[x]" : "[ ]";
  return `${box} ${line.qty} × ${entry.name} (${packageSize(entry, line.tier)})`;
}
