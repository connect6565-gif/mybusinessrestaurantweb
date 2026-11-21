export interface ReceivingDetail {
  serialNumber?: number;
  receivingId?: number;
  itemId: number;
  unitId: number;
  factor: number;
  quantity: number;
  freeQuantity?: number; // free units, no cost (0 when none)
  itemCost: number;
  itemSell: number;
  itemTotalCost: number;
  itemTotalSell: number;
  itemDiscountPercent: number;
  itemDiscountAmount: number;
  itemCostDiscounted: number;
  itemNetCost: number;
  itemNetSell: number;
}
