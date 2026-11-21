// Production / repacking (api/production). Quantities are in each product's base unit (factor 1);
// names come in the user's language.

// A material and its quantity (recipe: per ONE finished base unit; production: actually used)
export interface MaterialQuantity {
  materialId: number;
  quantity: number;
}

export interface RecipeListItem {
  productId: number;
  productName: string | null;
  isActive: boolean;
  unitName: string | null;
  materials: number;
  estimatedCost: number;        // from the base units' cost on the product screen
  recipeNote: string | null;
  changedAt: string | null;
  changedByName: string | null;
}

export interface RecipeLine {
  materialId: number;
  materialName: string | null;
  unitName: string | null;
  quantity: number;
  unitCost: number;
}

// A product and its recipe (hasRecipe false: none yet). unitCost: its base unit's cost (as a material)
export interface Recipe {
  productId: number;
  productName: string | null;
  unitName: string | null;
  isKilogram: boolean;
  hasRecipe: boolean;
  recipeNote: string | null;
  unitCost: number;
  lines: RecipeLine[];
}

export interface RecipeSave {
  recipeNote: string | null;
  lines: MaterialQuantity[];
}

export interface ProductionPlanLine {
  materialId: number;
  materialName: string | null;
  unitName: string | null;
  recipeQuantity: number;
  standardQuantity: number;
  onHand: number;
  unitCost: number;             // average cost at the location (else the product screen cost)
}

export interface ProductionPlan {
  productId: number;
  productName: string | null;
  unitName: string | null;
  isKilogram: boolean;
  hasRecipe: boolean;
  onHand: number;
  lines: ProductionPlanLine[];
}

// lines empty = the recipe x quantity
export interface ProductionSave {
  productionDate: string | null;
  locationId: number;
  productId: number;
  quantity: number;
  productionNote: string | null;
  lines: MaterialQuantity[];
}

export interface ProductionLine {
  serialNumber: number;
  materialId: number;
  materialName: string | null;
  unitName: string | null;
  standardQuantity: number;
  quantity: number;
  unitCost: number | null;      // posted: the cost it went out at
  totalCost: number | null;
  onHand: number;               // now, at the production's location
  currentCost: number;
}

// statusId: 1 saved (draft), 2 posted, 3 cancelled (documentStatus.N)
export interface Production {
  productionId: number;
  productionCode: string;
  productionDate: string;
  statusId: number;
  locationId: number;
  locationName: string | null;
  productId: number;
  productName: string | null;
  unitName: string | null;
  isKilogram: boolean;
  quantity: number;
  totalCost: number | null;
  unitCost: number | null;
  productionNote: string | null;
  onHand: number;
  createdByName: string | null;
  createdAt: string | null;
  updatedByName: string | null;
  updatedAt: string | null;
  lines: ProductionLine[];
}

export interface ProductionSearch {
  dateFrom?: string | null;
  dateTo?: string | null;
  locationId?: number | null;
  statusId?: number | null;
  search?: string | null;
}

export interface ProductionListItem {
  productionId: number;
  productionCode: string;
  productionDate: string;
  statusId: number;
  locationId: number;
  locationName: string | null;
  productId: number;
  productName: string | null;
  unitName: string | null;
  quantity: number;
  totalCost: number | null;
  unitCost: number | null;
  createdByName: string | null;
}
