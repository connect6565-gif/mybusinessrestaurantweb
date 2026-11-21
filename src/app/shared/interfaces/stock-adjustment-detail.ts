export interface StockAdjustmentDetail {
    itemId: number;   // holds the selected Product's productId
    unitId: number;
    factor: number;
    systemQuantity: number;
    actualQuantity: number;
    differenceQuantity: number; // actual - system; recomputed by the backend
    itemCost: number | null;
    itemSell: number;
    itemTotalCost: number;
    itemTotalSell: number;
    detailNote?: string | null;
}
