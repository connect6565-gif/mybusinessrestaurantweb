import { StockAdjustmentDetail } from "./stock-adjustment-detail";

export interface StockAdjustment {
    adjustmentId: number;
    adjustmentCode: string;
    adjustmentDate: string;
    adjustmentStatusId: number;
    adjustmentReasonId: number;
    locationId: number;
    totalCost: number;
    totalSell: number;
    adjustmentNote?: string | null;
    userId?: string;
    details: StockAdjustmentDetail[];
}
