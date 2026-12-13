interface QuotationMoneyItem {
  quantity: number;
  unitPence: number | null;
}
export function quotationLinePence(item: QuotationMoneyItem): number | null;
export function quotationOptionPence(option: { items: ReadonlyArray<QuotationMoneyItem> }): number | null;
