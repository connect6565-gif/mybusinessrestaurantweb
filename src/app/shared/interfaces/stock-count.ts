// Stocktaking (api/stockcount). statusId: 1 Draft, 2 Counting, 3 Counting finished, 4 Approved, 5 Cancelled
// (stockCount.status.N). Quantities in base units unless named otherwise; names in the user's language.

export type MemberRole = 'HEAD' | 'COUNTER' | 'AUDITOR';

export interface StockCountSessionSave {
  title: string | null;
  locationId: number;
  categoryId: number | null;
  isBlind: boolean;
  uncountedAsZero: boolean;
  notes: string | null;
  countDate: string | null;        // the stocktaking date (yyyy-MM-dd)
}

export interface StockCountMember {
  userId: string;
  userName?: string | null;
  memberRole: MemberRole;
}

export interface StockCountCommittee {
  committeeId: number;
  committeeNo?: number | null;       // 1, 2, 3 ... in its stock count
  committeeName: string | null;
  notes: string | null;
  entries: number;
  members: StockCountMember[];
}

export interface StockCountCommitteeSave {
  committeeNo?: number | null;       // 1, 2, 3 ... in its stock count
  committeeName: string | null;
  notes: string | null;
  members: StockCountMember[];
}

export interface StockCountZone {
  zoneId: number;
  zoneCode: string | null;
  zoneName: string | null;
  committeeId: number | null;
  committeeNo?: number | null;       // 1, 2, 3 ... in its stock count
  committeeName: string | null;
  isClosed: boolean;
  closedAt: string | null;
  closedByName: string | null;
  entries: number;
}

export interface StockCountZoneSave {
  zoneCode: string | null;
  zoneName: string | null;
  committeeId: number | null;
}

export interface StockCountProgress {
  products: number;
  countedProducts: number;
  entries: number;
  voidEntries: number;
  zones: number;
  closedZones: number;
  devices: number;
  lastEntryAt: string | null;
}

export interface StockCountSession {
  sessionId: number;
  sessionCode: string;
  title: string | null;
  locationId: number;
  locationName: string | null;
  categoryId: number | null;
  categoryName: string | null;
  isBlind: boolean;
  uncountedAsZero: boolean;
  statusId: number;
  snapshotAt: string | null;
  snapshotByName: string | null;
  countDate: string | null;        // the stocktaking date; null: a count of the old way (snapshot when counting started)
  adjustmentId: number | null;
  adjustmentCode: string | null;
  notes: string | null;
  createdAt: string;
  createdByName: string | null;
  openedAt: string | null;
  openedByName: string | null;
  closedAt: string | null;
  closedByName: string | null;
  approvedAt: string | null;
  approvedByName: string | null;
  cancelledAt: string | null;
  committees: StockCountCommittee[];
  zones: StockCountZone[];
  progress: StockCountProgress;
}

export interface StockCountSearch {
  dateFrom?: string | null;
  dateTo?: string | null;
  locationId?: number | null;
  statusId?: number | null;
  search?: string | null;
}

export interface StockCountListItem {
  sessionId: number;
  sessionCode: string;
  title: string | null;
  locationId: number;
  locationName: string | null;
  categoryName: string | null;
  statusId: number;
  isBlind: boolean;
  createdAt: string;
  openedAt: string | null;
  countDate: string | null;
  snapshotAt: string | null;
  approvedAt: string | null;
  adjustmentCode: string | null;
  committees: number;
  countedProducts: number;
  products: number;
}

// A count to add: by barcode (scanned) or product id; the API makes the entryGuid when empty
export interface StockCountEntryIn {
  entryGuid?: string;
  zoneId: number | null;
  productId?: number | null;
  barcode?: string | null;
  unitId?: number | null;
  quantity: number;
  countedAt?: string | null;
}

export interface StockCountEntryResult {
  entryGuid: string;
  status: 'OK' | 'DUPLICATE' | 'REJECTED';
  message: string | null;
  entryId: number | null;
}

export interface StockCountEntry {
  serialNo: number | null;   // 1, 2, 3 ... per committee of the session
  entryId: number;
  entryGuid: string;
  productId: number;
  unitId: number | null;
  productName: string | null;
  unitName: string | null;
  factor: number;
  quantity: number;
  baseQty: number;
  barcode: string | null;
  zoneId: number | null;
  zoneCode: string | null;
  committeeId: number | null;
  committeeNo?: number | null;       // 1, 2, 3 ... in its stock count
  committeeName: string | null;
  deviceId: number | null;
  deviceName: string | null;
  source: string | null;
  userName: string | null;
  countedAt: string;
  receivedAt: string;
  isVoid: boolean;
  voidReason: string | null;
  voidedByName: string | null;
  voidedAt: string | null;
}

// expected = snapshot + movements after it until counted; difference = counted - expected
export interface StockCountReviewLine {
  productId: number;
  productName: string | null;
  unitName: string | null;
  barcode: string | null;
  isKilogram: boolean;
  snapshotQty: number;
  moves: number;
  expectedQty: number | null;          // null until the snapshot is taken
  countedQty: number | null;
  difference: number | null;
  entries: number;
  zones: number;
  lastCountedAt: string | null;
  unitCost: number;
  differenceValue: number;
  onHandNow: number;
}

export interface StockCountUser {
  userId: string;
  userName: string | null;
  email: string | null;
}

export interface StockCountDevice {
  deviceId: number;
  deviceKey: string | null;
  deviceName: string | null;
  model: string | null;
  appVersion: string | null;
  locationId: number | null;
  locationName: string | null;
  isActive: boolean;
  notes: string | null;
  registeredAt: string;
  approvedAt: string | null;
  approvedByName: string | null;
  lastSyncAt: string | null;
  lastUserName: string | null;
}

export interface StockCountDeviceSave {
  deviceName: string | null;
  locationId: number | null;
  isActive: boolean;
  notes: string | null;
}

// A PDA added by hand: the device id its stocktaking app shows (Settings)
export interface StockCountDeviceAdd extends StockCountDeviceSave {
  deviceKey: string;
}

// A document dated on or before the stocktaking date that is not posted yet (the snapshot waits for it)
export interface StockCountPendingDoc {
  docType: 'RCV' | 'IRC' | 'RTN' | 'TRF' | 'ADJ' | 'PRD' | 'SIN' | 'SIR';
  docId: number;
  docCode: string | null;
  docDate: string;
  route: string | null;            // the page that opens it
}
