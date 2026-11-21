import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { environment } from '../../environments/environment';

// Which decimal places a number follows (Settings > Decimal places):
//   sell     : selling prices and sales amounts (POS, orders, invoices, receipts, the shop)
//   purchase : purchase prices and purchase documents (orders, receiving, supplier returns)
//   cost     : average cost, stock value, costs of stock movements and production
export type PriceKind = 'sell' | 'purchase' | 'cost';

export interface DecimalSettings {
  sellPriceDecimals: number;
  purchasePriceDecimals: number;
  costDecimals: number;
}

const DEFAULTS: DecimalSettings = { sellPriceDecimals: 3, purchasePriceDecimals: 3, costDecimals: 3 };

// The decimal places of prices, loaded once (api/settings/decimals, open to the shop too) and used by
// the price pipe ({{ x | price:'sell' }}) and the appDecimals input directive. Until it has loaded: 3.
@Injectable({ providedIn: 'root' })
export class DecimalsService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.baseUrl}/api/settings/decimals`;

  private readonly current = signal<DecimalSettings>(DEFAULTS);
  readonly settings = this.current.asReadonly();
  readonly sell = computed(() => this.current().sellPriceDecimals);
  readonly purchase = computed(() => this.current().purchasePriceDecimals);
  readonly cost = computed(() => this.current().costDecimals);

  constructor() {
    this.http.get<DecimalSettings>(this.url).subscribe({
      next: (s) => this.current.set({ ...DEFAULTS, ...s }),
      error: () => { /* the defaults stay */ }
    });
  }

  save(settings: DecimalSettings): Observable<DecimalSettings> {
    return this.http.put<DecimalSettings>(this.url, settings).pipe(tap(s => this.current.set({ ...DEFAULTS, ...s })));
  }

  digits(kind: PriceKind): number {
    return kind === 'purchase' ? this.purchase() : kind === 'cost' ? this.cost() : this.sell();
  }

  // The DecimalPipe format, e.g. '1.2-2'
  format(kind: PriceKind): string {
    const d = this.digits(kind);
    return `1.${d}-${d}`;
  }

  // The value rounded to the kind's decimals
  round(value: number, kind: PriceKind): number {
    const f = Math.pow(10, this.digits(kind));
    return Math.round((Number(value) || 0) * f) / f;
  }

  // The step of a number input: 0.01 for 2 decimals, 1 for none
  step(kind: PriceKind): string {
    const d = this.digits(kind);
    return d <= 0 ? '1' : (1 / Math.pow(10, d)).toFixed(d);
  }
}
