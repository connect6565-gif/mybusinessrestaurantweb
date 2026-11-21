// Status ids shared by receiving, return, transfer and stock adjustment documents.
// Insert always creates a Saved document; only the post/unpost/cancel endpoints change it.
export const DocumentStatus = {
    Saved: 1,      // "Draft" for stock adjustments
    Posted: 2,     // "Approved" for stock adjustments
    Cancelled: 3
} as const;
