// Order details page (GET api/orders/{id}/details)
export interface OrderDetailsView {
    orderId: number;
    orderDate: string;
    orderStatusId: number;
    orderStatusNameEn: string | null;
    orderStatusNameAr: string | null;
    paymentStatusId: number;          // 2 = Paid
    customerId: number;
    customerName: string | null;
    customerEmail: string | null;
    customerPhone: string | null;
    shippingAddress: string | null;
    city: string | null;
    subTotal: number;                 // before discounts
    shippingFee: number;
    discountAmount: number;           // on the whole order, after line discounts
    totalAmount: number;
    locationId: number;
    locationName: string | null;
    createdDate: string | null;
    createdByName: string | null;
    updatedDate: string | null;
    updatedByName: string | null;
    orderTypeId: number;              // 1 = POS, 2 = online (shop)
    paymentMethodId: number | null;   // online: the method chosen at checkout
    paymentMethodNameEn: string | null;
    paymentMethodNameAr: string | null;
    lines: OrderLineView[];
    payments: OrderPaymentView[];
}

export interface OrderLineView {
    orderDetailId: number;
    productId: number;
    productNameEn: string | null;
    productNameAr: string | null;
    unitNameEn: string | null;
    unitNameAr: string | null;
    unitBarcode: string | null;
    quantity: number;
    unitPrice: number;
    discountPercent: number;
    discountAmount: number;           // money off the line
    lineTotal: number;
    // unitPrice is the price after; originalPrice the price before (the normal price at the location)
    originalPrice: number | null;
    priceSource: 'S' | 'L' | 'R' | null;   // 'S' special price (null: sold before these were kept)
    avgCost: number | null;           // average cost of the unit sold when it left stock (Orders page users only)
}

export interface OrderPaymentView {
    paymentId: number;
    paymentMethodId: number;
    paymentMethodNameEn: string | null;
    paymentMethodNameAr: string | null;
    amountPaid: number;
    processedAt: string | null;
    gatewayTransactionId: string | null;
    createdByName: string | null;
}
