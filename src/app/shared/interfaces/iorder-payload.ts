// Shop checkout (POST api/orders/checkout). The lines are the customer's saved cart; prices,
// shipping and the total are worked out by the API, so none of them are sent.
export interface IOrderPayload {
    customerName: string;
    customerEmail: string;
    customerPhone: string;
    shippingAddress: string;
    city: string;
    paymentMethodId: number;
    usePoints?: number;             // a loyalty member pays this many points (the rest by the method)
}

export interface IOrderPlaced {
    orderId: number;
    totalAmount: number;
    message: string;
}

export interface IShopPaymentMethod {
    paymentMethodId: number;
    paymentMethodNameEn: string | null;
    paymentMethodNameAr: string | null;
    isShopEnabled: boolean;         // offered at the checkout
    isCashOnDelivery: boolean;      // paid to the courier; else paid online
}

// GET api/settings/shop-checkout
export interface IShopCheckoutInfo {
    isOpen: boolean;                // a shop location is set: orders can be placed
    shippingFee: number;
    freeShippingFrom: number;       // subtotal from which shipping is free; 0 = never
    paymentMethods: IShopPaymentMethod[];
}
