export function quotationLinePence(item) {
  if (!Number.isFinite(item?.quantity) || item.quantity <= 0 ||
      !Number.isSafeInteger(item.unitPence) || item.unitPence < 0) return null;
  // Match the invoice engine: round each extended line price once to pence.
  return Math.round(item.quantity * item.unitPence);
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
