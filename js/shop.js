/** In-store cart math. Already-have lines stay off the estimated total. */

export function cartKey(itemId, tier) {
  return `${itemId}:${tier}`;
}

function cents(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100);
}

export function cartSummary({ lines, priced, checked, cap }) {
  const keys = new Set(Array.isArray(checked) ? checked : []);
  const rows = Array.isArray(priced) ? priced : [];
  let cartCents = 0;
  let estCents = 0;
  let cartCount = 0;
  let shopCount = 0;

  for (const line of lines || []) {
    if (!line || line.have) continue;
    const row = rows.find((entry) => entry.itemId === line.itemId && entry.tier === line.tier);
    if (!row || !Number.isFinite(Number(row.lineShelf))) continue;
    shopCount += 1;
    estCents += cents(row.lineShelf);
    if (keys.has(cartKey(line.itemId, line.tier))) {
      cartCount += 1;
      cartCents += cents(row.lineShelf);
    }
  }

  const inCart = cartCents / 100;
  const estimated = estCents / 100;
  const budget = Number(cap);
  const hasCap = Number.isFinite(budget) && budget > 0;
  const gap = hasCap ? Math.round((estimated - budget) * 100) / 100 : 0;
  return {
    inCart,
    estimated,
    cartCount,
    shopCount,
    cap: hasCap ? Math.round(budget * 100) / 100 : null,
    over: hasCap && gap > 0.009,
    gap: hasCap ? gap : 0,
    left: hasCap ? Math.round((budget - estimated) * 100) / 100 : null,
  };
}
