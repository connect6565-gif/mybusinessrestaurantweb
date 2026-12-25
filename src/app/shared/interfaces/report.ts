// Reports (api/reports). Titles, descriptions and column headers come from the i18n files:
// reports.list.<key>.title / .description and reports.cols.<column key>.

export type ReportGroup = 'inventory' | 'sales' | 'accounting' | 'management' | 'hr' | 'attendance' | 'assets';

export type ReportFilterKey = 'date' | 'asof' | 'location' | 'supplier' | 'customer' | 'category' | 'product' | 'brand' | 'account'
  | 'department' | 'employee' | 'leavetype'    // human resources reports
  | 'costcenter'                               // budget reports
  | 'assetcategory';                           // fixed assets reports

// text, i18n (row has <key>En and <key>Ar), int, qty, money, percent, date, datetime, bool
export type ReportColumnType = 'text' | 'i18n' | 'int' | 'qty' | 'money' | 'percent' | 'date' | 'datetime' | 'bool';

export interface ReportColumn {
    key: string;
    type: ReportColumnType;
    total: boolean;            // added up in the totals row
}

export interface ReportInfo {
    key: string;
    group: ReportGroup;
    filters: ReportFilterKey[];
    required: ReportFilterKey[];
    columns: ReportColumn[];
}

export interface ReportFilters {
    dateFrom?: string | null;  // yyyy-MM-dd, whole days, both included
    dateTo?: string | null;
    locationId?: number | null;
    supplierId?: number | null;
    customerId?: number | null;
    categoryId?: number | null;
    productId?: number | null;
    brandId?: number | null;
    accountId?: number | null;
    costCenterId?: number | null;   // budget reports
    departmentId?: number | null;   // human resources reports
    employeeId?: number | null;
    leaveTypeId?: number | null;
    assetCategoryId?: number | null;   // fixed assets reports
}

export interface ReportResult {
    key: string;
    columns: ReportColumn[];
    rows: Record<string, any>[];
    truncated: boolean;        // more rows than maxRows: narrow the filters
    maxRows: number;
}
