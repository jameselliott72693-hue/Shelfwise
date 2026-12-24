/** Compact trip-budget bar. Off until the shopper turns the cap on. */

function round2(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function budgetBar(shelf, cap, on) {
  const amount = Number(cap);
  if (!on || shelf == null || shelf === "" || !Number.isFinite(amount) || amount <= 0) return null;
  const used = Number(shelf);
  if (!Number.isFinite(used)) return null;
  const gap = round2(used - amount);
  const over = gap > 0.009;
  const pct = Math.max(0, Math.min(100, Math.round((used / amount) * 100)));
  return {
    cap: round2(amount),
    used: round2(used),
    left: round2(amount - used),
    gap: over ? gap : 0,
    over,
    pct,
    fill: over ? 100 : pct,
  };
}
