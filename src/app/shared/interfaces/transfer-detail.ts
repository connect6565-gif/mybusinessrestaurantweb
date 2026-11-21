export interface TransferDetail {
    itemId: number;   // holds the selected Product's productId
    unitId: number;
    factor: number;
    quantity: number;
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
