// Shape returned by GET /api/Products/{productId}/units
export interface ProductUnitDto {
    unitId: number;
    unitTypeName: string;          // English (Arabic when it has none)
    unitNameAr?: string | null;
    unitFactor: number;
    unitBarcode: string;
    extraBarcodes?: string | null;   // "a,b,c": the unit's extra barcodes
    unitPurchasePrice: number;
    unitSell: number;
}
