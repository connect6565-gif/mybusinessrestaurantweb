import { inject, Pipe, PipeTransform } from '@angular/core';
import { DecimalsService, PriceKind } from '../../core/services/settings/decimals-service';

// The value of a price input with all the decimals of Settings, without thousands separators
// (a number box cannot take them): 150 -> "150.000". null / undefined / '' -> ''.
//   <input type="number" appDecimals="sell" [value]="price(r) | priceInput" ...>
@Pipe({ name: 'priceInput', pure: false })
export class PriceInputPipe implements PipeTransform {
  private readonly decimals = inject(DecimalsService);

  transform(value: number | string | null | undefined, kind: PriceKind = 'sell'): string {
    if (value === null || value === undefined || value === '') return '';
    const n = Number(value);
    if (!isFinite(n)) return '';
    return this.decimals.round(n, kind).toFixed(this.decimals.digits(kind));
  }
}
