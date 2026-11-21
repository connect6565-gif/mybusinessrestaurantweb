export interface CategoryDto {
    // categoryId: number;
    // categoryParentId: number | null;
    // categoryName: string;
    // categoryDescription?: string;
    // slug?: string;
    // categoryImageUrl?: string;
    // isActive: boolean;
    // categoryLevel: number;
    // children?: CategoryDto[]; // recursive children

    categoryId: number;
    categoryParentId: number | null;
    categoryName: string;
    categoryDescription?: string;
    slug?: string;
    categoryImageUrl?: string;
    isActive: boolean;
    categoryLevel: number;
    children?: CategoryDto[]; // recursive children
    isExpanded?: boolean; // for UI state
    // English / Arabic (the API fills categoryName etc. in the request's language)
    categoryNameEn?: string | null;
    categoryNameAr?: string | null;
    categoryDescriptionEn?: string | null;
    categoryDescriptionAr?: string | null;
    slugEn?: string | null;
    slugAr?: string | null;

}
