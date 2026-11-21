export interface AccountDto {
    accountId: number;
    accountParentId?: number | null;
    accountCode?: string | null;   // <-- allow null
    accountReference?: string | null;
    accountNameAr: string;
    accountNameEn: string;
    accountTypeId: number;
    accountStatusId: number;
    accountBalance?: number | null;
    accountNote?: string | null;
    accountNatureId?: number | null; // 1 Assets, 2 Liabilities, 3 Equity, 4 Revenue, 5 Expenses (a top-level account's)
    children?: AccountDto[];
    isExpanded?: boolean;
}
