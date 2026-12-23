export function quotationLinePence(item) {
  if (!Number.isFinite(item?.quantity) || item.quantity <= 0 ||
      !Number.isSafeInteger(item.unitPence) || item.unitPence < 0) return null;
  // Quantities support hundredths. Multiply as integers before the one
  // penny rounding step so 1.15 × 50p does not become 57.499999999p.
  const quantityHundredths = Math.round(item.quantity * 100);
  if (quantityHundredths / 100 !== item.quantity) return null;
  const gross = Math.round(quantityHundredths * item.unitPence / 100);
  const discount = item.discountPence ?? 0;
  if (!Number.isSafeInteger(gross) || !Number.isSafeInteger(discount) ||
      discount < 0 || discount > gross) return null;
  return gross - discount;
}

export function quotationOptionPence(option) {
  if (!option?.items?.length) return null;
  let total = 0;
  for (const item of option.items) {
    const amount = quotationLinePence(item);
    if (amount === null) return null;
    total += amount;
  }
  return total;
}
