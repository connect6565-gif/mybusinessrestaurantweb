// A product at one stock location (product screen > Locations). Quantities in the base unit.
// isActive false: the product is not sold there (POS; the shop for its location).
export interface ProductLocation {
  locationId: number;
  locationName: string | null;
  isActive: boolean;
  minQty: number | null;      // reorder level
  maxQty: number | null;
  // Read only: what documents not posted yet will take out of this location; available = on hand - reserved
  reservedQty: number;
  reservedReturns: number;    // saved supplier returns
  reservedTransfers: number;  // saved transfers from here
  reservedHeld: number;       // POS orders held at the till
  reservedProduction: number; // draft productions (materials)
  onHand: number;             // read only
  available: number;          // read only
  avgCost: number;            // read only: average cost at this location
  stockValue: number;         // read only
}

export interface ProductLocationSave {
  locationId: number;
  isActive: boolean;
  minQty: number | null;
  maxQty: number | null;
}
