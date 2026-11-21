import { ReturnDetail } from "./return-detail";

export interface Return {
    returnId: number;
    returnCode: string;
    returnDate: string;
    returnStatusId: number;
    supplierId: number;
    locationId: number;
    invoiceNumber?: string | null;
    totalCost: number;
    totalSell: number;
    returnDiscountPercent: number;
    returnDiscountAmount: number;
    returnNote?: string | null;
    userId?: string;
    details: ReturnDetail[];
}
