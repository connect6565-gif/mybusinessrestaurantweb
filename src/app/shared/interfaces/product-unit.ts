export interface ProductUnit {
    unitId: number;
    unitFactor: number;
    unitBarcode: string;
    extraBarcodes?: string | null;   // "a,b,c": more barcodes of the unit (its own stays the default)
    unitPurchasePrice: number;
    unitSell: number;
    isActive: boolean;

    // Populated on reads only (joined from UnitTypes on the backend) - not required
    // when sending a unit row back on insert/update.
    unitNameEn?: string;
    unitNameAr?: string;
}
