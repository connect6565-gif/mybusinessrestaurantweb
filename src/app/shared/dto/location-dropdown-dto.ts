export interface LocationDropdownDto {
    locationId: number;
    locationName: string;
    parentId?: number | null;
    locationTypeId: number;
    locationAddress?: string | null;
    locationPhone?: string | null;
    isLeaf?: boolean;              // no sub-locations: documents can be made here (from the API)
}
