export interface AccountType {
    accountTypeId: number;
    accountTypeName: string;
}

// Accounting > Settings > Account types (api/accounts/accounttypes): a type of chart-of-accounts account.
// The built-in types (1-7) can be renamed, never deleted; a type accounts or payment methods use is not deleted.
export interface AccountTypeItem {
  accountTypeId: number;
  accountTypeNameEn: string;
  accountTypeNameAr: string;
  isBuiltIn?: boolean;
  accountCount?: number;
  methodCount?: number;
}
