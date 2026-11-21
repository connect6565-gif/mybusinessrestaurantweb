export interface BarcodeDto {
    barcode: string;
    locationId?: number | null;   // the POS location: the price there
}
