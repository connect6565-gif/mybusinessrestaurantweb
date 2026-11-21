// Foreign purchases and landed costs (api/currencies, api/costoverheadtypes, api/landedcosts). Amounts are in the
// local currency unless they say otherwise; dates come as ISO strings.

export interface Currency {
  currencyId: number;
  currencyCode: string;
  nameEn: string | null;
  nameAr: string | null;
  name?: string | null;          // in the user's language (reads)
  symbol: string | null;
  decimalPlaces: number;
  exchangeRate: number;          // one unit in the local currency (the default rate of new documents)
  isBase: boolean;               // the local currency
  isActive: boolean;
  usedCount?: number;
}

export type AllocationMethod = 'VALUE' | 'QTY' | 'EQUAL' | 'MANUAL';
export const ALLOCATION_METHODS: AllocationMethod[] = ['VALUE', 'QTY', 'EQUAL', 'MANUAL'];

export interface CostOverheadType {
  overheadTypeId: number;
  nameEn: string | null;
  nameAr: string | null;
  name?: string | null;
  accountId: number | null;      // credited with its amounts
  accountCode?: string | null;
  accountName?: string | null;
  allocationMethod: AllocationMethod;
  isActive: boolean;
  sortOrder: number;
  usedCount?: number;
}

export interface PostingAccount {
  accountId: number;
  accountCode: string | null;
  accountName: string | null;
}

// 1 Saved, 2 Posted, 3 Cancelled
export const LandedCostStatus = { Saved: 1, Posted: 2, Cancelled: 3 } as const;

export interface LandedCostSearch {
  dateFrom?: string | null;
  dateTo?: string | null;
  statusId?: number | null;
  search?: string | null;
}

export interface LandedCostListItem {
  landedCostId: number;
  landedCostCode: string;
  landedCostDate: string;
  statusId: number;
  poId: number | null;
  poCode: string | null;
  notes: string | null;
  totalAmount: number;
  stockAmount: number | null;
  cogsAmount: number | null;
  receivingCodes: string | null;
  isPostedToAccounting: boolean;
}

export interface LandedCostReceiving {
  receivingId: number;
  receivingCode: string;
  receivingDate: string;
  isImport?: boolean;            // an import receiving (opens on Import receiving)
  invoiceNumber: string | null;
  poId: number | null;
  poCode: string | null;
  supplierId: number;
  supplierName: string | null;
  locationId: number;
  locationName: string | null;
  currencyCode: string | null;   // null: the local currency
  exchangeRate: number;
  localValue: number;            // its net cost in the local currency
  landedSoFar: number;           // posted landed costs on it
  receivingStatusId: number;
}

export interface LandedCostCharge {
  chargeLineNo: number;
  overheadTypeId: number | null;
  typeName?: string | null;
  reference: string | null;      // the bill's number
  currencyId: number | null;     // null: the local currency
  currencyCode?: string | null;
  foreignAmount: number;         // in its currency
  exchangeRate: number | null;
  amount?: number;               // local (reads)
  allocationMethod: AllocationMethod | null;
  creditAccountId: number | null;   // instead of the type's account
  effectiveAccountId?: number | null;
  accountCode?: string | null;
  accountName?: string | null;
  notes: string | null;
}

export interface LandedCostShare {
  chargeLineNo: number;
  amount: number;
}

export interface LandedCostLine {
  receivingId: number;
  serialNumber: number;
  itemId: number;
  productCode: string | null;
  productName: string | null;
  locationId: number;
  baseQty: number;
  lineValue: number;
  shares: LandedCostShare[];
}

export interface LandedCostPostedItem {
  itemId: number;
  productCode: string | null;
  productName: string | null;
  locationId: number;
  locationName: string | null;
  receivedQty: number;
  qtyOnHand: number;
  allocated: number;
  stockAmount: number;           // into the average cost
  cogsAmount: number;            // to cost of sales
}

export interface LandedCost {
  landedCostId: number;
  landedCostCode: string;
  landedCostDate: string;
  statusId: number;
  poId: number | null;
  poCode: string | null;
  notes: string | null;
  totalAmount: number;
  stockAmount: number | null;
  cogsAmount: number | null;
  postedAt: string | null;
  isPostedToAccounting: boolean;
  receivings: LandedCostReceiving[];
  charges: LandedCostCharge[];
  lines: LandedCostLine[];
  postedItems: LandedCostPostedItem[];
}

export interface LandedCostManual {
  chargeLineNo: number;
  receivingId: number;
  serialNumber: number;
  amount: number;
}

export interface LandedCostSave {
  landedCostDate: string;
  poId: number | null;
  notes: string | null;
  receivingIds: number[];
  charges: LandedCostCharge[];
  manual: LandedCostManual[];
}
