import { Component, computed, inject, input, OnInit, output, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { FormGroup, ReactiveFormsModule } from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';
import { LandedCostService } from '../../../core/services/purchasing/landedcostservice';
import { Currency } from '../../interfaces/landed-cost';
import { LanguageService } from '../../../core/i18n/languageservice';

// The currency row of a purchase order / receiving: the currency (none: the local one), its exchange rate (one unit in
// the local currency, from the currency's rate, editable) and the document's total in the local currency.
// The form needs controls currencyId (null = local) and exchangeRate. Changing the currency emits the old and new
// rates, so the page can convert its line costs (their local value stays the same).
//   <app-document-currency [group]="form" [total]="totalCost" [editable]="canEdit" (rateChange)="convertCosts($event)" />
@Component({
  selector: 'app-document-currency',
  imports: [ReactiveFormsModule, TranslocoDirective, DecimalPipe],
  templateUrl: './document-currency.html',
  host: { class: 'contents' },
})
export class DocumentCurrency implements OnInit {
  private readonly service = inject(LandedCostService);
  private readonly language = inject(LanguageService);

  readonly group = input.required<FormGroup>();
  readonly total = input<number>(0);
  readonly editable = input<boolean>(true);
  readonly rateChange = output<{ from: number; to: number }>();

  readonly currencies = signal<Currency[]>([]);
  readonly base = computed(() => this.currencies().find(c => c.isBase) ?? null);

  ngOnInit(): void {
    this.service.allCurrencies().subscribe({
      next: (list) => this.currencies.set(list ?? []),
      error: (err) => console.error('Failed to load the currencies', err)
    });
  }

  name(c: Currency): string {
    const n = this.language.current() === 'ar' ? (c.nameAr || c.nameEn) : (c.nameEn || c.nameAr);
    return `${c.currencyCode}${n ? ' - ' + n : ''}`;
  }

  // The chosen currency (null: the local one)
  current(): Currency | null {
    const id = Number(this.group().get('currencyId')?.value) || null;
    return id ? this.currencies().find(c => c.currencyId === id) ?? null : null;
  }

  isForeign(): boolean {
    const c = this.current();
    return !!c && !c.isBase;
  }

  rate(): number {
    return this.isForeign() ? (Number(this.group().get('exchangeRate')?.value) || 0) : 1;
  }

  localTotal(): number {
    return (Number(this.total()) || 0) * this.rate();
  }

  onCurrency(raw: string): void {
    const from = this.rate();
    const id = Number(raw) || null;
    const c = id ? this.currencies().find(x => x.currencyId === id) ?? null : null;
    const foreign = !!c && !c.isBase;
    this.group().patchValue({ currencyId: foreign ? id : null, exchangeRate: foreign ? c!.exchangeRate : 1 });
    this.group().markAsDirty();
    const to = foreign ? c!.exchangeRate : 1;
    if (from > 0 && to > 0 && from !== to) this.rateChange.emit({ from, to });
  }
}
