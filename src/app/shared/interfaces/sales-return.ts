// Sales returns (api/salesreturns). Status: 1 = Completed, 2 = Cancelled.

// A POS order as the return screen needs it
export interface SalesReturnOrder {
  orderId: number;
  orderCode: string | null;          // POS-12
  orderDate: string;
  orderStatusId: number;
  locationId: number | null;
  locationName: string | null;
  customerId: number | null;
  customerName: string | null;
  customerPhone: string | null;
  totalAmount: number;
  refundedAmount: number;            // by earlier returns
  cashierName: string | null;
  problem: string | null;            // why nothing can be returned (null = it can)
  lines: SalesReturnOrderLine[];
  refundMethods: SalesReturnRefundOption[];
}

export interface SalesReturnOrderLine {
  orderDetailId: number;
  productId: number;
  productName: string | null;
  unitName: string | null;
  barcode: string | null;
  factor: number;
  quantity: number;                  // sold, in the unit sold
  returnedQuantity: number;          // by earlier returns
  availableQuantity: number;         // still returnable
  isWeighed?: boolean;               // sold by weight: may come back in part of a kg (1.250)
  unitPrice: number;
  discountAmount: number;
  lineNet: number;
  unitRefund: number;                // per unit, after the line and order discounts
}

// Cash refunds any amount; another method at most maxRefund (paid with it less refunded)
export interface SalesReturnRefundOption {
  paymentMethodId: number;
  name: string | null;
  isCash: boolean;
  paidAmount: number;
  refundedAmount: number;
  maxRefund: number | null;
}

export interface SalesReturnCreate {
  orderId: number;
  reason: string | null;
  lines: { orderDetailId: number; quantity: number }[];
  refunds: { paymentMethodId: number; amount: number }[];
}

// What the chosen lines would refund (nothing saved)
export interface SalesReturnPreview {
  lines: { orderDetailId: number; quantity: number; gross: number; refund: number }[];
  subTotal: number;
  discountAmount: number;
  totalAmount: number;
}

export interface SalesReturn {
  salesReturnId: number;
  returnCode: string | null;
  orderId: number;
  orderCode: string | null;
  locationId: number;
  locationName: string | null;
  customerId: number | null;
  customerName: string | null;
  returnDate: string;
  statusId: number;
  reason: string | null;
  subTotal: number;
  discountAmount: number;
  totalAmount: number;               // refunded
  zReportId: number | null;
  isPosted: boolean;
  canCancel: boolean;
  createdByName: string | null;
  createdAt: string;
  updatedByName: string | null;
  updatedAt: string | null;
  lines: { orderDetailId: number; productId: number; productName: string | null; unitName: string | null;
           factor: number; quantity: number; unitPrice: number; discountAmount: number; lineTotal: number }[];
  refunds: { paymentMethodId: number; name: string | null; amount: number }[];
}

export interface SalesReturnListItem {
  salesReturnId: number;
  returnCode: string | null;
  orderId: number;
  orderCode: string | null;
  locationId: number;
  locationName: string | null;
  customerName: string | null;
  returnDate: string;
  statusId: number;
  totalAmount: number;
  zReportId: number | null;
  isPosted: boolean;
  canCancel: boolean;
  createdByName: string | null;
}

export interface SalesReturnSearch {
  dateFrom?: string | null;
  dateTo?: string | null;
  locationId?: number | null;
  orderId?: number | null;
  search?: string | null;
}
