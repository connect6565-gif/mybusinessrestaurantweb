// Current stock of one item at one location (GET api/Stock/balance).
// Quantities and costs are per BASE unit (the product's first unit, factor 1).
export interface StockBalance {
    itemId: number;
    locationId: number;
    qtyOnHand: number;
    avgCost: number;
    stockValue: number;
    lastMovementAt?: string | null;
    productNameEn?: string | null;
    productNameAr?: string | null;
    locationName?: string | null;
}
