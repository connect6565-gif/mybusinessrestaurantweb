import { formatNumber } from '@angular/common';
import { inject, LOCALE_ID, Pipe, PipeTransform } from '@angular/core';
import { DecimalsService, PriceKind } from '../../core/services/settings/decimals-service';

// A price or amount with the decimal places of Settings (instead of number:'1.3-3'):
//   {{ item.price | price }}            selling price / sales amount
//   {{ r.unitPurchasePrice | price:'purchase' }}   {{ row.avgCost | price:'cost' }}
// Impure, so the shown values follow the setting when it loads or changes. null / undefined / '' show nothing.
@Pipe({ name: 'price', pure: false })
export class PricePipe implements PipeTransform {
  private readonly decimals = inject(DecimalsService);
  private readonly locale = inject(LOCALE_ID);

  transform(value: number | string | null | undefined, kind: PriceKind = 'sell'): string {
    if (value === null || value === undefined || value === '') return '';
    const n = Number(value);
    if (!isFinite(n)) return '';
    return formatNumber(n, this.locale, this.decimals.format(kind));
  }
}
