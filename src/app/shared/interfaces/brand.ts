export interface Brand {
    brandId: number;
    brandName: string;
    brandDescription?: string;
    brandImageUrl?: string;
    isActive: boolean;
    // English / Arabic (the API fills brandName / brandDescription in the request's language)
    brandNameEn?: string | null;
    brandNameAr?: string | null;
    brandDescriptionEn?: string | null;
    brandDescriptionAr?: string | null;
}
