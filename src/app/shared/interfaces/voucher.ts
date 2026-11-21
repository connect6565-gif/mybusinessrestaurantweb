import { VoucherDetail } from "./voucher-detail";

export interface Voucher {
    voucherId: number;
    voucherCode: string;
    voucherDate: string; // ISO string
    voucherTypeId: number;
    voucherStatusId: number;
    totalAmount: number;
    voucherDescription: string;
    userId: string;
    isAuto?: boolean;        // false = manual, true = created by the system (read-only)
    voucherPeriodId?: number | null; // 1 Normal, 2 Opening, 3 Closing
    paymentMethodId?: number | null; // receipt / payment vouchers
    chequeNo?: string | null;        // paid by cheque
    chequeDate?: string | null;      // may be post-dated
    payeeName?: string | null;       // payment vouchers: the name on the cheque
    reference?: string | null;
    details: VoucherDetail[];
}
