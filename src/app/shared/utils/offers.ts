// POS offers, worked out exactly as the server does (SP_OfferApply in SP_Offers.sql) - the server checks the
// total against its own result, so a change here must be made there and in the Flutter POS (lib/pos/offers.dart).
//
// Each line that takes part is split into pieces (one per unit), in line order. For each offer (priority, id):
//   SAME   per product (in the order it first appears): groups of buy + get pieces; the last `get` pieces of each
//          group (ordered price high to low, then line order) get the reward
//   MIX    the same over all the pieces of the offer's items together (the cheapest get the reward)
//   OTHER  each time: `buy` pieces of the buy items (price high to low), then `get` other pieces of the get items
//          (price low to high) that get the reward; stops when either is short
//   MULTI  groups of `buy` pieces (price high to low) for the bundle price: the saving is shared over the group by
//          price, rounded to 3 decimals, the last piece takes the rest; stops when a group would not save
// Reward of a piece = ROUND(price x percent / 100, 3) (100% = free). maxPerSale caps the groups.
// A piece counts for one offer only. A line's offer is the offer of its first piece with a reward.

export type OfferType = 'SAME' | 'OTHER' | 'MIX' | 'MULTI';

// GET api/offers/pos?locationId=
export interface PosOffer {
  offerId: number;
  nameEn: string | null;
  nameAr: string | null;
  offerType: OfferType;
  buyQty: number;
  getQty: number;
  rewardPercent: number;
  bundlePrice: number | null;
  maxPerSale: number | null;
  priority: number;
  startDate: string | null;
  endDate: string | null;
  buyProductIds: number[];
  getProductIds: number[];
}

export interface OfferLineInput {
  productId: number;
  qty: number;            // whole pieces
  price: number;
  eligible: boolean;      // by the piece (base unit), not by weight, not at a special price, no cashier discount
}

export interface OfferLineResult {
  discount: number;       // 3 decimals
  offerId: number | null;
}

interface Piece {
  no: number;
  row: number;
  productId: number;
  price: number;          // fils (1/1000)
  used: boolean;
  disc: number;           // fils
  offerId: number | null;
}

// Half away from zero, as SQL ROUND
function roundHalfAway(value: number): number {
  return value < 0 ? -Math.floor(-value + 0.5) : Math.floor(value + 0.5);
}

const byPriceDesc = (a: Piece, b: Piece) => b.price - a.price || a.no - b.no;
const byPriceAsc = (a: Piece, b: Piece) => a.price - b.price || a.no - b.no;

// The offers running on `day` (yyyy-MM-dd), in the order they apply
export function offersOn(offers: PosOffer[], day: string): PosOffer[] {
  return offers
    .filter(o => (!o.startDate || o.startDate.substring(0, 10) <= day) && (!o.endDate || o.endDate.substring(0, 10) >= day))
    .sort((a, b) => a.priority - b.priority || a.offerId - b.offerId);
}

export function applyOffers(offers: PosOffer[], lines: OfferLineInput[], day: string): OfferLineResult[] {
  const pieces: Piece[] = [];
  lines.forEach((l, row) => {
    if (!l.eligible || l.qty <= 0 || l.qty !== Math.floor(l.qty) || l.qty > 32000) return;
    const price = Math.round(l.price * 1000);
    for (let k = 0; k < l.qty; k++) {
      pieces.push({ no: pieces.length, row, productId: l.productId, price, used: false, disc: 0, offerId: null });
    }
  });

  for (const o of offersOn(offers, day)) {
    const buy = new Set(o.buyProductIds);
    const get = new Set(o.getProductIds);
    const max = o.maxPerSale ?? Infinity;
    const pct = Math.round(o.rewardPercent * 1000);   // thousandths of a percent
    const reward = (p: Piece) => roundHalfAway(p.price * pct / 100000);
    let apps = 0;

    if ((o.offerType === 'SAME' || o.offerType === 'MIX') && o.buyQty >= 1 && o.getQty >= 1) {
      const group = o.buyQty + o.getQty;
      const products: (number | null)[] = [];
      if (o.offerType === 'SAME') {
        for (const p of pieces) if (!p.used && buy.has(p.productId) && !products.includes(p.productId)) products.push(p.productId);
      } else {
        products.push(null);
      }
      for (const product of products) {
        if (apps >= max) break;
        while (apps < max) {
          const picked = pieces.filter(p => !p.used && buy.has(p.productId) && (product === null || p.productId === product))
            .sort(byPriceDesc).slice(0, group);
          if (picked.length < group) break;
          picked.forEach((p, i) => { p.used = true; p.offerId = o.offerId; p.disc = i >= o.buyQty ? reward(p) : 0; });
          apps++;
        }
      }
    } else if (o.offerType === 'OTHER' && o.buyQty >= 1 && o.getQty >= 1) {
      while (apps < max) {
        const buys = pieces.filter(p => !p.used && buy.has(p.productId)).sort(byPriceDesc).slice(0, o.buyQty);
        if (buys.length < o.buyQty) break;
        const gets = pieces.filter(p => !p.used && !buys.includes(p) && get.has(p.productId)).sort(byPriceAsc).slice(0, o.getQty);
        if (gets.length < o.getQty) break;
        buys.forEach(p => { p.used = true; p.offerId = o.offerId; p.disc = 0; });
        gets.forEach(p => { p.used = true; p.offerId = o.offerId; p.disc = reward(p); });
        apps++;
      }
    } else if (o.offerType === 'MULTI' && o.buyQty >= 1 && o.bundlePrice !== null && o.bundlePrice !== undefined) {
      const bundle = Math.round(o.bundlePrice * 1000);
      while (apps < max) {
        const picked = pieces.filter(p => !p.used && buy.has(p.productId)).sort(byPriceDesc).slice(0, o.buyQty);
        if (picked.length < o.buyQty) break;
        const sum = picked.reduce((s, p) => s + p.price, 0);
        if (sum <= bundle) break;
        const save = sum - bundle;
        let shared = 0;
        picked.forEach((p, i) => {
          p.used = true;
          p.offerId = o.offerId;
          if (i < picked.length - 1) {
            p.disc = roundHalfAway(save * p.price / sum);
            shared += p.disc;
          } else {
            p.disc = save - shared;
          }
        });
        apps++;
      }
    }
  }

  return lines.map((_, row) => {
    const mine = pieces.filter(p => p.row === row);
    const first = mine.find(p => p.disc > 0);
    return { discount: mine.reduce((s, p) => s + p.disc, 0) / 1000, offerId: first ? first.offerId : null };
  });
}
