export interface OrderDetailDto {
    ProductId: number;
    Quantity: number;
    UnitPrice: number;
    Discount: number;
    UnitBarcode?: string | null;   // unit sold; null = base unit
}
