// Fixed assets (api/assets, api/assetdepreciation, api/assetsetup). Dates are yyyy-MM-dd (with a time part from the API).

export type AssetMethod = 'SL' | 'DB';            // straight line, declining balance
export type AssetDisposalType = 'SALE' | 'WRITEOFF';

export interface AssetCategory {
  categoryId: number;
  code: string | null;
  nameEn: string | null;
  nameAr: string | null;
  name?: string | null;
  method: AssetMethod;
  usefulLifeMonths: number;
  decliningRate: number | null;     // DB: percent a year
  assetAccountId: number | null;
  assetAccountName?: string | null;
  accumulatedAccountId: number | null;
  accumulatedAccountName?: string | null;
  expenseAccountId: number | null;
  expenseAccountName?: string | null;
  isActive: boolean;
  used?: number;
}

export interface AssetSettings {
  gainAccountId: number | null;
  lossAccountId: number | null;
}

export interface AssetAccountOption {
  accountId: number;
  accountCode: string | null;
  accountNameEn: string | null;
  accountNameAr: string | null;
}

export interface AssetEmployeeOption {
  employeeId: number;
  employeeCode: string;
  name: string | null;
  statusId: number;
}

export interface AssetSearch {
  search?: string | null;
  categoryId?: number | null;
  locationId?: number | null;
  employeeId?: number | null;
  statusId?: number | null;
}

export interface AssetListItem {
  assetId: number;
  assetCode: string;
  nameEn: string | null;
  nameAr: string | null;
  name: string | null;
  categoryId: number;
  categoryName: string | null;
  serialNumber: string | null;
  purchaseDate: string;
  depreciationStart: string;
  cost: number;
  salvageValue: number;
  method: AssetMethod;
  usefulLifeMonths: number;
  locationId: number;
  locationName: string | null;
  employeeId: number | null;
  employeeName: string | null;
  statusId: number;                 // 1 Draft, 2 Active, 3 Disposed, 4 Cancelled
  accumulated: number;
  bookValue: number;
  lastMonth: string | null;         // the last month depreciated
  disposalDate: string | null;
}

export interface AssetDepreciationRow {
  runId: number;
  runCode: string;
  periodMonth: string;
  statusId: number;                 // the run: 1 Draft, 2 Posted
  bookBefore: number;
  amount: number;
  accumulatedAfter: number;
  bookAfter: number;
  voucherCode: string | null;
}

export interface AssetTransfer {
  transferId: number;
  transferDate: string;
  fromLocationId: number;
  fromLocationName: string | null;
  toLocationId: number;
  toLocationName: string | null;
  fromEmployeeId: number | null;
  fromEmployeeName: string | null;
  toEmployeeId: number | null;
  toEmployeeName: string | null;
  notes: string | null;
  createdByName: string | null;
  createdAt: string | null;
}

export interface Asset extends AssetListItem {
  description: string | null;
  supplierId: number | null;
  supplierName: string | null;
  openingDepreciation: number;
  decliningRate: number | null;
  employeeCode: string | null;
  creditAccountId: number | null;
  creditAccountName: string | null;
  notes: string | null;
  voucherId: number | null;
  voucherCode: string | null;
  monthlyDepreciation: number | null;
  lastLifeMonth: string | null;
  disposalType: AssetDisposalType | null;
  disposalProceeds: number | null;
  disposalAccountId: number | null;
  disposalAccountName: string | null;
  disposalBookValue: number | null;
  disposalGainLoss: number | null;
  disposalNotes: string | null;
  disposalVoucherCode: string | null;
  createdByName: string | null;
  createdAt: string | null;
  updatedByName: string | null;
  updatedAt: string | null;
  activatedByName: string | null;
  activatedAt: string | null;
  disposedByName: string | null;
  disposedAt: string | null;
  depreciation: AssetDepreciationRow[];
  transfers: AssetTransfer[];
}

export interface AssetSave {
  assetCode: string | null;
  nameEn: string | null;
  nameAr: string | null;
  categoryId: number;
  serialNumber: string | null;
  description: string | null;
  supplierId: number | null;
  purchaseDate: string | null;
  depreciationStart: string | null;
  cost: number;
  salvageValue: number;
  openingDepreciation: number;
  method: AssetMethod;
  usefulLifeMonths: number;
  decliningRate: number | null;
  locationId: number;
  employeeId: number | null;
  creditAccountId: number | null;
  notes: string | null;
}

export interface AssetTransferSave {
  transferDate: string;
  toLocationId: number;
  toEmployeeId: number | null;
  notes: string | null;
}

export interface AssetDispose {
  disposalDate: string;
  disposalType: AssetDisposalType;
  proceeds: number;
  accountId: number | null;
  notes: string | null;
}

export interface AssetDepRunListItem {
  runId: number;
  runCode: string;
  periodMonth: string;
  postingDate: string;
  statusId: number;                 // 1 Draft, 2 Posted, 3 Cancelled / reversed
  totalAmount: number;
  assets: number;
  voucherId: number | null;
  voucherCode: string | null;
  createdByName: string | null;
  postedByName: string | null;
  postedAt: string | null;
}

export interface AssetDepRunLine {
  assetId: number;
  assetCode: string;
  assetName: string | null;
  categoryName: string | null;
  locationName: string | null;
  method: AssetMethod;
  cost: number;
  bookBefore: number;
  amount: number;
  accumulatedAfter: number;
  bookAfter: number;
}

export interface AssetDepRun extends AssetDepRunListItem {
  notes: string | null;
  createdAt: string | null;
  updatedByName: string | null;
  updatedAt: string | null;
  canReverse: boolean;
  lines: AssetDepRunLine[];
}
