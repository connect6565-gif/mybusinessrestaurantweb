export interface UserProfile {
    userId: string;
    username: string;
    fullName?: string | null;
    userImageUrl?: string | null;   // the picture on the navbar's user icon (null = the default icon)
    email: string;
    role: string;
    isAdmin?: boolean;
    isStaff?: boolean;      // back-office account; false = shop customer (only the shop, no back office)
    // Page permission keys the user's roles give them (see core/security/permissions.ts)
    permissions?: string[];
    // Locations the user may work with (assigned ones and their sub-locations); all for an Admin
    allLocations?: boolean;
    locationIds?: number[];
    // Largest POS discount in percent; null = no limit (Admin, or a role without a limit)
    maxDiscountPercent?: number | null;
}
