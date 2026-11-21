import { TransferDetail } from "./transfer-detail";

export interface Transfer {
    transferId: number;
    transferCode: string;
    transferDate: string;
    transferStatusId: number;
    fromLocationId: number;
    toLocationId: number;
    totalCost: number;
    totalSell: number;
    transferDiscountPercent: number;
    transferDiscountAmount: number;
    transferNote?: string | null;
    userId?: string;
    details: TransferDetail[];
}
