export interface IAccount {
    accountId: number;
    accountParentId?: number;
    accountCode?: string;
    accountReference?: string;
    accountNameAr: string;
    accountNameEn: string;
    accountTypeId: number;
    accountStatusId: number;
    accountBalance: number;
    accountNote?: string;
    accountNatureId?: number | null; // 1 Assets, 2 Liabilities, 3 Equity, 4 Revenue, 5 Expenses (a top-level account's)
}
