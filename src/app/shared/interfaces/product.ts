import { ProductUnit } from './product-unit';

export interface Product {
    productId: number;
    productCode?: string | null;
    productNameAr: string;
    productNameEn?: string | null;
    isWeighed?: boolean;          // a scale item (sold through the scale)
    scaleCode?: string | null;    // the PLU the scale prints in its stickers = the base unit's barcode
    scaleSaleType?: 'WEIGHT' | 'COUNT';   // by weight (kg, base unit Kilogram) or by quantity (pieces)
    scaleDepartmentId?: number | null;
    expiryDays?: number | null;   // the scale prints the expiry date
    originCountryId?: number | null;  // Countries (optional)
    productTypeId?: number | null;    // ProductTypes: 1 Direct receiving, 2 Warehouse product, 3 PO receiving (required)
    productNatureId?: number | null;  // ProductNatures: Finished product, Raw material ... (optional)
    measurementUnitId?: number | null;   // MeasurementUnits: what one piece holds (optional; with the size)
    measurementSize?: number | null;     // how much of it: 0.250 Liter, 100 ml, 1.500 kg ...
    taxClassId?: number | null;       // TaxClasses; null = the default class of Settings > Taxes
    productDescriptionAr: string;
    productDescriptionEn?: string | null;
    categoryId?: number | null;
    brandId?: number | null;
    imageCover?: string | null;
    ratingsAverage?: number | null;
    ratingsQuantity?: number | null;
    sold?: number | null;
    isActive: boolean;
    userId: string;
    units: ProductUnit[];
}
