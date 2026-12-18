// One stock ledger line (POST api/Stock/movements/search), written when a document is
// posted, plus a reversing line when it is unposted. Quantities and costs are per BASE unit.
export interface StockMovement {
    movementId: number;
    movementDate: string;
    transactionType: StockTransactionType;
    transactionId: number;
    transactionCode?: string | null;
    isReversal: boolean;   // written by an Unpost
    isReversed: boolean;   // this posting was later undone by an Unpost
    itemId: number;
    locationId: number;
    qtyIn: number;
    qtyOut: number;
    unitCost: number;
    movementValue: number;
    qtyAfter: number;      // running balance after this line
    avgCostAfter: number;
    valueAfter: number;
    createdBy?: string | null;
    productNameEn?: string | null;
    productNameAr?: string | null;
    locationName?: string | null;
}

export type StockTransactionType = 'RCV' | 'RTN' | 'TRF' | 'ADJ' | 'POS' | 'SRT' | 'PRD' | 'SIN' | 'SIR' | 'LCV';

export interface StockMovementSearch {
    itemId?: number | null;
    locationId?: number | null;
    transactionType?: StockTransactionType | null;
    dateFrom?: string | null;   // yyyy-MM-dd, inclusive
    dateTo?: string | null;     // yyyy-MM-dd, inclusive
}
