// Location accounts and posting inventory / POS transactions to accounting.
// Role names are translated with accountingRoles.<roleKey>.

export const ACCOUNTING_ROLES = [
  'Inventory', 'CashSales', 'CardSales', 'SalesRevenue', 'SalesDiscount',
  'CostOfSales', 'SalesReturns', 'Purchases', 'Transfer', 'Adjustment', 'OutputTax',
  'LoyaltyLiability', 'LoyaltyExpense', 'LoyaltyBreakage',
] as const;
export type AccountingRole = typeof ACCOUNTING_ROLES[number];

// One role of a location (GET api/locations/{id}/accounts)
export interface LocationAccount {
  roleKey: AccountingRole;
  ownAccountId: number | null;              // set on this location
  effectiveAccountId: number | null;        // what posting uses: own, else the nearest parent's
  inheritedFromLocationId: number | null;
  inheritedFromName: string | null;
  accountCode: string | null;               // of the effective account
  accountName: string | null;
}

export interface AccountOption {
  accountId: number;
  accountCode: string | null;
  accountNameEn: string | null;
  accountNameAr: string | null;
  accountTypeId: number;
}

// POS: online orders (till sales are posted through their Z read, ZRD); SRT: sales returns posted one by one before
export type AcctTransactionType = 'RCV' | 'RTN' | 'TRF' | 'ADJ' | 'POS' | 'ZRD' | 'SRT' | 'SIN' | 'SIR' | 'CRC' | 'LCV' | 'LPT'
  // Human Resources, approved and not posted yet: payroll, end of service, employee loan (accounts: HR settings)
  | 'PRL' | 'EOS' | 'LON'
  // manual vouchers saved but not posted yet: journal, receipt, payment (posted as they are)
  | 'JV' | 'RV' | 'PV';

export interface AcctPendingFilter {
  dateFrom?: string | null;
  dateTo?: string | null;
  locationId?: number | null;
  types?: AcctTransactionType[];
}

export interface AcctMissingAccount {
  roleKey: AccountingRole;
  locationId: number | null;
  locationName: string | null;
}

// A transaction waiting to be posted; problem = why it cannot be posted yet
export interface AcctPendingItem {
  transactionType: AcctTransactionType;
  transactionId: number;
  kind: 'POST' | 'REVERSE';                 // REVERSE = a POS sale cancelled after posting
  code: string | null;
  docDate: string | null;
  locationId: number | null;
  locationName: string | null;
  location2Id: number | null;
  location2Name: string | null;
  amount: number;
  problem: string | null;
  missingAccounts: AcctMissingAccount[];
}

export interface AcctPostItem {
  transactionType: AcctTransactionType;
  transactionId: number;
  kind: 'POST' | 'REVERSE';
}

export interface AcctPostResult extends AcctPostItem {
  success: boolean;
  voucherId: number | null;
  voucherCode: string | null;               // null on success = nothing to book
  message: string | null;
}
