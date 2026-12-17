/**
 * Net price for a quoted line once a loyalty or BOGO deal is attached.
 * half-each: every unit is already half off (NC Publix), so qty does not change it.
 * must-buy-2: pairs pay for one unit. A single item pays full price.
 * multi: complete groups use the group price; leftovers pay the each price.
 */

function round2(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function linePay(quote, qty) {
  const count = Math.round(Number(qty));
  if (!quote || !Number.isFinite(Number(quote.price)) || !(count > 0)) return 0;
  const deal = quote.deal;
  if (deal?.mode === "must-buy-2") {
    const each = Number.isFinite(Number(deal.regular)) ? Number(deal.regular) : Number(quote.price);
    return round2(each * Math.ceil(count / 2));
  }
  if (deal?.mode === "multi" && count >= Number(deal.need) && Number(deal.need) > 0) {
    const need = Number(deal.need);
    const groups = Math.floor(count / need);
    const rest = count % need;
    const each = Number.isFinite(Number(deal.eachPrice)) ? Number(deal.eachPrice) : Number(quote.price);
    return round2(groups * Number(deal.groupPrice) + rest * each);
  }
  return round2(Number(quote.price) * count);
}

/** Dollar advantage of the deal versus paying the each price for every unit. */
export function dealSavings(quote, qty) {
  const count = Math.round(Number(qty));
  if (!quote || !(count > 0)) return 0;
  const straight = round2(Number(quote.price) * count);
  if (quote.deal?.mode === "must-buy-2") {
    const each = Number.isFinite(Number(quote.deal.regular)) ? Number(quote.deal.regular) : Number(quote.price);
    return round2(each * count - linePay(quote, count));
  }
  return round2(Math.max(0, straight - linePay(quote, count)));
}
