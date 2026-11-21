// A category for the product screen (api/categories/product-options): products go on the last level only
export interface CategoryProductOption {
  categoryId: number;
  categoryName: string | null;      // in the request's language
  categoryNameEn?: string | null;
  categoryNameAr?: string | null;
  pathName: string | null;     // "Electronics › Mobiles"
  depth: number;               // level, worked out from the parent links
  isLeaf: boolean;
  isActive: boolean;
  acceptsProducts: boolean;
  maxLevels: number;           // Settings: category levels (0 = no limit)
}
