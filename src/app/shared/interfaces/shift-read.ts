// POS X read (open period: zReportId null) or Z read (closed period) of one location,
// for all its users (cashierId null) or one user's sales there
export interface ShiftRead {
  zReportId: number | null;
  zNumber: number | null;
  lastZNumber: number | null;      // X read: the latest Z of the same scope
  locationId: number;
  locationName: string | null;
  cashierId: string | null;
  cashierName: string | null;
  terminalId?: number | null;      // a terminal's read
  terminalCode?: string | null;
  terminalName?: string | null;
  periodFrom: string | null;
  periodTo: string;
  salesCount: number;
  itemsCount: number;
  grossSales: number;              // before discounts
  discounts: number;
  netSales: number;
  averageSale: number;
  cancelledCount: number;
  cancelledAmount: number;
  returnsCount: number;            // sales returns of the period
  returnsAmount: number;           // refunded by them
  netAfterReturns: number;
  cashRefunds: number;
  // Cash of online cash-on-delivery orders handed in here (online orders are not till sales)
  codCount: number;
  codAmount: number;
  taxAmount?: number;              // tax of the sales less the tax of the returns
  expectedCash: number;            // cash payments + cash on delivery collected - cash refunds
  countedCash: number | null;      // Z: what the cashier counted
  cashDifference: number | null;   // counted - expected (over / short)
  firstOrderId: number | null;
  lastOrderId: number | null;
  heldOrders: number;
  closedByName: string | null;
  closedAt: string | null;
  payments: ShiftReadLine[];
  cashiers: ShiftReadLine[];
  refunds: ShiftReadLine[];        // returns paid out, per method
  terminals?: ShiftReadLine[];     // sales per terminal
}

// A terminal of the location, with the sales not in a Z yet
export interface ShiftTerminal {
  terminalId: number;
  code: string;
  name: string | null;
  isActive: boolean;
  openSales: number;
  openAmount: number;
}

export interface ShiftReadLine {
  name: string | null;
  count: number;
  amount: number;
}

// A user who sold at a location, with the sales not in a Z yet
export interface ShiftCashier {
  userId: string;
  userName: string | null;
  openSales: number;
  openAmount: number;
}

export interface ZReportListItem {
  zReportId: number;
  zNumber: number;
  locationId: number;
  locationName: string | null;
  cashierId: string | null;        // null = a Z of the whole location
  cashierName: string | null;
  terminalId?: number | null;
  terminalCode?: string | null;
  terminalName?: string | null;
  periodFrom: string | null;
  periodTo: string;
  salesCount: number;
  netSales: number;
  returnsAmount: number;
  expectedCash: number;
  countedCash: number | null;
  cashDifference: number | null;
  closedByName: string | null;
  closedAt: string;
}
