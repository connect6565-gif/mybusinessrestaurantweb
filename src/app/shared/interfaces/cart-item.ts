export interface CartItem {
    id: number;
    barcode: string;
    name: string;
    price: number;
    qty: number;
    stock: number;
    // POS line discount: a percent of the line or a fixed amount (one of them)
    discountPercent?: number | null;
    discountAmount?: number | null;
    factor?: number;   // pieces per unit sold (POS: a carton of 10 = 10); 1 when not set
    isWeighed?: boolean;   // sold by weight: qty is in kg (1.250), from a scale sticker or typed in
    // The price at the till's location: price is what it sells at, regularPrice the price before;
    // priceSource 'S' a special price (final: no discount on it), 'L' the location's, 'R' the unit's own
    regularPrice?: number | null;
    priceSource?: 'S' | 'L' | 'R' | null;
    specialTo?: string | null;   // the last day of the special price
    taxRate?: number;            // percent (Settings > Taxes); 0 while taxes are off
    serials?: string[];          // a product tracked by serial: the serial of each unit (scanned); qty = their count
}
