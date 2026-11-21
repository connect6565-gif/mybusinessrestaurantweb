// A cost center (api/CostCenters). Status: 1 = active, 0 = inactive (not offered on new vouchers)
export interface Costcenter {
    costCenterId: number;
    costCenterNameEn: string;
    costCenterNameAr: string;
    costCenterStatusId?: number | null;
}

export const CostCenterStatus = {
    Inactive: 0,
    Active: 1,
} as const;
