export interface Category {
    categoryId: number;
    categoryName: string;
    categoryParentId?: number | null;   // null = a top category
    categoryDescription?: string;
    slug: string;
    categoryImageUrl?: string;
    isActive: boolean;
    // English / Arabic (the API fills categoryName etc. in the request's language)
    categoryNameEn?: string | null;
    categoryNameAr?: string | null;
    categoryDescriptionEn?: string | null;
    categoryDescriptionAr?: string | null;
    slugEn?: string | null;
    slugAr?: string | null;
}
