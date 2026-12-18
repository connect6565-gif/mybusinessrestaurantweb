// Loyalty points and membership (api/loyalty; Database/StoredProcedures/SP_Loyalty.sql)

export interface LoyaltySettings {
  enabled: boolean;
  pointValue: number;          // one point in the local currency
  minRedeem: number;           // the fewest points paid with at a time
  expiryMonths: number;        // points expire this many months after they were given (the oldest first); 0 never
  paymentMethodId: number | null;
  activeMembers: number;
  pointsOutstanding: number;
}

export interface LoyaltyTier {
  tierId: number;
  nameEn: string | null;
  nameAr: string | null;
  minSpend: number;            // spend of the last 12 months to reach it
  earnRate: number;            // points per 1 spent
  discountPercent: number;     // given on the member's POS sales
  color: string | null;
  isActive: boolean;
  memberCount: number;
}

export interface LoyaltyMemberListItem {
  customerId: number;
  cardNo: string;
  customerName: string | null;
  phone: string | null;
  email: string | null;
  tierId: number | null;
  tierName: string | null;
  tierColor: string | null;
  tierLocked: boolean;
  joinedOn: string;
  expiresOn: string | null;
  isActive: boolean;
  isExpired: boolean;
  pointsBalance: number;
  spend12m: number;
  lastActivity: string | null;
}

export type LoyaltyTransType = 'EARN' | 'REDEEM' | 'RETURN' | 'REFUND' | 'ADJUST' | 'EXPIRE';

export interface LoyaltyTransaction {
  transId: number;
  transDate: string;
  transType: LoyaltyTransType;
  points: number;
  value: number;
  baseAmount: number;
  sourceType: 'ORD' | 'SIN' | 'SRT' | 'SIR' | null;
  sourceId: number | null;
  documentCode: string | null;
  locationName: string | null;
  isReversal: boolean;
  isReversed: boolean;
  note: string | null;
  createdByName: string | null;
  createdAt: string;
}

export interface LoyaltyMember extends LoyaltyMemberListItem {
  earnRate: number;
  discountPercent: number;
  balanceValue: number;
  notes: string | null;
  nextTierName: string | null;
  spendToNextTier: number | null;
  expiringSoon: number;        // points that expire within the next 30 days
  expiryMonths: number;
  transactions: LoyaltyTransaction[];
}

export interface LoyaltyMemberSave {
  cardNo: string | null;       // empty: MB + the customer no.
  expiresOn: string | null;
  isActive: boolean;
  tierId: number | null;
  tierLocked: boolean;         // the tier set by hand (else it follows the spend)
  notes: string | null;
}

// The POS / the shop: a member with what the till needs
export interface LoyaltyPosMember {
  customerId: number;
  cardNo: string;
  customerName: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  tierName: string | null;
  tierColor: string | null;
  discountPercent: number;
  earnRate: number;
  pointsBalance: number;
  balanceValue: number;
  pointValue: number;
  minRedeem: number;
  canUse: boolean;             // earns and pays with points now
  expiresOn: string | null;
  expiringSoon: number;        // points that expire within the next 30 days
}
