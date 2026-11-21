export interface Company {
    companyId?: number;
    companyName: string;            // computed by the API: the English name, else the Arabic one
    companyNameEn?: string | null;
    companyNameAr?: string | null;
    companyAddress: string;         // computed: the English address, else the Arabic one
    companyAddressEn?: string | null;
    companyAddressAr?: string | null;
    companyPhone: string;
    companyImageUrl?: string;
    companyEmail: string;
}
