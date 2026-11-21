export interface ProductSearchDto {
    searchTerm: string;
    locationId?: number | null;   // the POS location: the price there
}
