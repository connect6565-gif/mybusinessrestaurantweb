// One tile of the picture POS (api/products/pos-catalog): an active selling unit of an active product
export interface PosCatalogItem {
  productId: number;
  productCode?: string | null;
  productNameEn: string | null;
  productNameAr: string | null;
  categoryId: number | null;
  imageCover: string | null;     // relative to the API (images/products/...)
  unitId: number;
  unitNameEn: string | null;
  unitNameAr: string | null;
  unitFactor: number;            // pieces per unit (1 = base unit)
  unitBarcode: string;
  extraBarcodes?: string | null;   // "a,b,c": scanning any finds this unit
  unitSell: number;              // the price at the till's location
  regularPrice?: number | null;  // the price before
  priceSource?: 'S' | 'L' | 'R' | null;   // 'S' special price: final, no discount on it
  specialTo?: string | null;
  isWeighed?: boolean;           // sold by weight: the cashier enters the kg
}
