export interface VoucherType {
    voucherTypeId: number;
    voucherTypeName: string;
    isActive?: boolean;      // an inactive type is only shown on its old vouchers
}
