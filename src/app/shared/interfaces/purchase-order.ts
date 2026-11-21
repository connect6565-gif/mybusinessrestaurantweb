// Purchase order (api/PurchaseOrder). Status ids (PurchaseOrderStatus table):
// 1 Saved, 2 Approved (open for receiving), 3 Cancelled, 4 Partially Received, 5 Fully Received.
export interface PurchaseOrder {
    poId: number;
    poCode: string;
    poDate: string;
    expectedDate?: string | null;
    poStatusId: number;
    supplierId: number;
    locationId: number;
    totalCost: number;
    totalSell: number;
    poDiscountPercent: number;
    poDiscountAmount: number;
    poNote?: string | null;
    currencyId?: number | null;      // null: the local currency
    exchangeRate?: number | null;    // one unit in the local currency
    isImport?: boolean;              // Purchasing > Imports (IPO numbers)
    userId?: string;
    details: PurchaseOrderDetail[];
}

export interface PurchaseOrderDetail {
    itemId: number;
    unitId: number;
    factor: number;
    quantity: number;
    receivedQuantity?: number;   // read only: received so far, in this line's unit
    itemCost: number | null;
    itemSell: number;
    itemTotalCost: number;
    itemTotalSell: number;
    itemDiscountPercent: number;
    itemDiscountAmount: number;
    itemCostDiscounted: number;
    itemNetCost: number;
    itemNetSell: number;
}

// A line that still has something to receive (GET api/PurchaseOrder/{id}/outstanding)
export interface PurchaseOrderOutstanding {
    serialNumber: number;
    itemId: number;
    unitId: number;
    factor: number;
    orderedQuantity: number;
    receivedQuantity: number;
    outstandingQuantity: number;
    itemCost: number | null;
    itemSell: number;
    itemDiscountPercent: number;
}

export const PurchaseOrderStatus = {
    Saved: 1,
    Approved: 2,
    Cancelled: 3,
    PartiallyReceived: 4,
    FullyReceived: 5
} as const;
