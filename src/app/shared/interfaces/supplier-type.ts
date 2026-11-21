export interface SupplierType {
    supplierTypeId: number;
    supplierTypeName?: string | null;      // in the user's language (from the API)
    supplierTypeNameEn: string | null;
    supplierTypeNameAr: string | null;
    suppliers?: number;                    // suppliers of this type: it cannot be deleted
}
