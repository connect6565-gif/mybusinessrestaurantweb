// Lookups of the product screen (api/lookups). Name: in the user's language; En / Ar for editing.

export interface Country {
  countryId: number;
  countryCode: string;            // ISO 3166 alpha-2, e.g. KW
  countryNameAr: string | null;
  countryNameEn: string | null;
  countryName?: string | null;
  products?: number;              // products from it (read only)
}

// How a product is received: a fixed list (1 Direct receiving, 2 Warehouse product, 3 PO receiving)
export interface ProductType {
  productTypeId: number;
  productTypeNameAr: string | null;
  productTypeNameEn: string | null;
  productTypeName?: string | null;
  products?: number;              // products of this type (read only)
}

// A unit of measure (Products > Unit types): Piece, Carton and Kilogram are system units, never changed or deleted;
// the user adds more (Box, Dozen, Litre ...)
export interface UnitTypeItem {
  unitId: number;
  unitNameEn: string | null;
  unitNameAr: string | null;
  unitName?: string | null;
  isSystem?: boolean;             // read only
  products?: number;              // product units using it (read only)
}

// What a product is: Finished product, Raw material ... (Products > Product Natures)
// What one piece of a product holds is measured in: Liter, ml, kg, g ... (Products > Product lookups)
export interface MeasurementUnit {
  measurementUnitId: number;
  unitNameEn: string | null;
  unitNameAr: string | null;
  unitName?: string | null;
  symbol: string | null;          // L, ml, kg, g ...
  sortOrder?: number | null;
  products?: number;              // products with this unit (read only: one in use cannot be deleted)
}

export interface ProductNature {
  productNatureId: number;
  productNatureNameAr: string | null;
  productNatureNameEn: string | null;
  productNatureName?: string | null;
  products?: number;              // products of this nature (read only)
}
