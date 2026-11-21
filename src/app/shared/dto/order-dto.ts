import { OrderDetailDto } from "./order-detail-dto";

// One payment taken at the POS till; the amounts of an order must add up to its total
export interface OrderPaymentLineDto {
    PaymentMethodId: number;
    Amount: number;
}

// Orders page search (POST api/orders/search); every filter is optional
export interface OrderSearch {
    orderNumber?: string | null;    // "12", "#12" or "POS-12"
    customer?: string | null;       // part of the name or phone
    dateFrom?: string | null;       // yyyy-MM-dd, whole days, both included
    dateTo?: string | null;
    orderTypeId?: number | null;    // 1 = POS, 2 = online (shop); null = both
}

// A POS cart parked at the till (api/orders/held); cart is the JSON of HeldCart
export interface HeldOrder {
    heldOrderId: number;
    locationId: number;
    customerId: number | null;
    customerName: string | null;
    note: string | null;
    itemCount: number;
    totalAmount: number;
    cart?: string | null;          // only returned when the order is resumed
    createdByName: string | null;
    createdAt: string;
}

export interface HeldOrderSave {
    locationId: number;
    customerId: number | null;
    customerName: string | null;
    note: string | null;
    itemCount: number;
    totalAmount: number;
    cart: string;
}

export interface PaymentMethod {
    paymentMethodId: number;
    paymentMethodNameEn: string;
    paymentMethodNameAr: string;
    isLoyalty?: boolean;         // paying with loyalty points (a member's sale; app-pos-member)
}

export interface OrderDto {
    orderDate: string;              // string in .NET, keep as string here
    orderStatusId: number;
    paymentStatusId: number;
    customerId: number;
    customerName?: string;          // nullable -> optional
    customerEmail?: string;
    customerPhone?: string;
    shippingAddress?: string;
    city?: string;
    subTotal?: number;              // nullable decimal -> optional number
    shippingFee?: number;
    locationId: number;
    totalAmount: number;
    discountAmount?: number;        // amount off the whole order (after line discounts)
    OrderDetails: OrderDetailDto[];
    Payments: OrderPaymentLineDto[];
    Serials?: { ItemId: number; SerialNo: string }[];   // the serials scanned (products tracked by serial)
}
