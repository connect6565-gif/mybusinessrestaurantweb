import { TranslocoService } from '@jsverse/transloco';
import { OfferType } from '../../shared/utils/offers';

// "Buy 1, get 1 free", "Any 3 for 10.000" ... in the user's language
export function offerSummary(t: TranslocoService,
  o: { offerType: OfferType; buyQty: number; getQty: number; rewardPercent: number; bundlePrice: number | null }): string {
  const reward = o.rewardPercent >= 100 ? t.translate('offers.summary.free') : t.translate('offers.summary.percentOff', { percent: +o.rewardPercent });
  switch (o.offerType) {
    case 'SAME': return t.translate('offers.summary.SAME', { buy: o.buyQty, get: o.getQty, reward });
    case 'OTHER': return t.translate('offers.summary.OTHER', { buy: o.buyQty, get: o.getQty, reward });
    case 'MIX': return t.translate('offers.summary.MIX', { count: o.buyQty + o.getQty, get: o.getQty, reward });
    case 'MULTI': return t.translate('offers.summary.MULTI', { buy: o.buyQty, price: (o.bundlePrice ?? 0).toFixed(3) });
  }
}
