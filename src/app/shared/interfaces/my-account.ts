// The online shop's My account (api/shopaccount; Database/StoredProcedures/SP_ShopAccount.sql)

export interface MyAccount {
  customerId: number;
  customerName: string | null;
  accountEmail: string | null;   // the sign-in
  phone: string | null;
  address: string | null;
  city?: string | null;
  memberSince: string | null;
  orderCount: number;
  isMember: boolean;             // a loyalty member
}

export interface MyAccountOrder {
  orderId: number;
  orderDate: string;
  orderTypeId: number;           // 1 in our store, 2 online
  orderStatusId: number;
  paymentStatusId: number;       // 2 paid
  totalAmount: number;
  lineCount: number;
  itemCount: number;
  locationName: string | null;
  paymentMethodName: string | null;
}

export interface MyAccountOrderDetail extends MyAccountOrder {
  subTotal: number;
  shippingFee: number;
  discountAmount: number;
  taxAmount: number;
  taxIncluded: boolean | null;
  customerName: string | null;
  customerPhone: string | null;
  shippingAddress: string | null;
  city: string | null;
  lines: { productId: number; productName: string | null; quantity: number; unitPrice: number; discountAmount: number; lineTotal: number; imageUrl: string | null }[];
  payments: { methodName: string | null; isLoyalty: boolean; amount: number }[];
}

export interface MyAccountPoints {
  transId: number;
  transDate: string;
  transType: 'EARN' | 'REDEEM' | 'RETURN' | 'REFUND' | 'ADJUST' | 'EXPIRE';
  points: number;
  value: number;
  isReversal: boolean;
  orderId: number | null;
  documentCode: string | null;
}

// Marketing messages (api/marketing/consent): optional, off unless the customer turned it on; dates are UTC
export interface MarketingConsent {
  consent: boolean;
  consentAt: string | null;
  withdrawnAt: string | null;
}
