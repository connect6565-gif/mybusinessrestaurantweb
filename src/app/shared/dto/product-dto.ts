// Where a selling price came from: 'S' special (final: no discount on it), 'L' the location's, 'R' the unit's own
export type PriceSource = 'S' | 'L' | 'R';

export interface ProductDto {
    productId: number;
    productCode?: string | null;     // typed in, unique (empty = the next number)
    productTypeId?: number | null;   // how it is received: 1 Direct receiving, 2 Warehouse product, 3 PO receiving
    productName: string;
    productDescription: string;
    categoryId?: number | null;
    brandId?: number | null;
    imageCover?: string | null;
    ratingsAverage?: number | null;
    ratingsQuantity?: number | null;
    sold?: number | null;         // the shop: really sold in the last 90 days
    createdAt?: string | null;    // when the product was added (the shop's New arrivals)
    isActive: boolean;
    unitPurchasePrice: number;
    unitSell: number;                // the price it sells at (at the POS location: special, location or own)
    regularPrice?: number | null;    // the normal price there (the price before)
    priceSource?: PriceSource | null;
    specialTo?: string | null;       // the last day of the special price
    taxRate?: number;                // percent; 0 while taxes are off
    unitBarcode: string;
    extraBarcodes?: string | null;   // "extra>unit barcode,...": the extra barcodes of every unit (search, scan)
    unitFactor?: number;   // pieces per unit (1 = base unit)
    isWeighed?: boolean;   // sold by weight (price per kg)
    scaleQuantity?: number | null;   // a scale sticker was scanned: its weight in kg
    isVariantModel?: boolean;        // MyBusiness's size / color model; never set in the restaurant (shared shop code)
}
