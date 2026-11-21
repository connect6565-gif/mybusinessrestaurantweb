export interface Supplier {
  supplierId: number;
  supplierCode: string;
  supplierName: string;          // in the user's language (from the API)
  supplierNameEn?: string | null;
  supplierNameAr?: string | null;
  discountPercent: number;
  supplierEmail?: string;
  supplierPhone?: string;
  supplierAddress?: string;
  supplierStatusId: number;
  supplierTypeId: number;
  // The supplier's account in the chart of accounts; null = not linked
  accountId?: number | null;
  // Returned by the API for display only
  accountCode?: string | null;
  accountNameEn?: string | null;
  accountNameAr?: string | null;
}

// An account a supplier can be linked to (GET api/suppliers/accounts):
// active posting accounts, supplier-type accounts (accountTypeId 3) first
export interface SupplierAccountOption {
  accountId: number;
  accountCode: string | null;
  accountNameEn: string | null;
  accountNameAr: string | null;
  accountTypeId: number;
  linkedSupplierId: number | null;     // the supplier already using it
  linkedSupplierName: string | null;
}

// What the supplier form sends: the display-only fields come from the API
export type SupplierSave = Omit<Supplier, 'supplierName' | 'accountCode' | 'accountNameEn' | 'accountNameAr'>;
