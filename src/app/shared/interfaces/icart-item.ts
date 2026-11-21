export interface ICartItem {
    id: number;
    name: string;
    price: number;            // the online price at the shop location
    regularPrice?: number;    // the price before (higher when on a special price)
    priceSource?: 'S' | 'L' | 'R' | null;
    image: string;
    quantity: number;
    isWeighed?: boolean;   // sold by weight: the shop sells it in whole kilograms (quantity = kg)
}
