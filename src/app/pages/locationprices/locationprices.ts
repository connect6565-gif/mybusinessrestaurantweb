import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { LocationPriceRow, PricingService } from '../../core/services/pricing/pricingservice';
import { LocationService } from '../../core/services/location/locationservice';
import { ILocation } from '../../shared/interfaces/location';
import { SearchSelect } from '../../shared/components/search-select/search-select';
import { SearchOptionsPipe } from '../../shared/components/search-select/search-options.pipe';
import { PricePipe } from '../../shared/pipes/price.pipe';
import { Decimals } from '../../shared/directives/decimals';
import { DecimalsService } from '../../core/services/settings/decimals-service';
import { PriceInputPipe } from '../../shared/pipes/price-input.pipe';

import { NoticeService } from '../../core/services/notice/notice-service';
type SetFilter = 'all' | 'set' | 'notSet';

// The prices of a row at the location (null = the product's own price applies there)
interface RowPrices {
  sell: number | null;
  purchase: number | null;
}

// Management > Location Prices: choose a location and set the sell price and the purchase price of every
// product unit there in one grid. Empty = the product's own price applies at that location.
//   Sell price     : what the POS sells at there (and the online shop at its Online Store location), unless a
//                    special price applies; a customer's price list still comes first on sales invoices
//   Purchase price : filled in on purchase orders and receiving for that location (a suggestion, not the cost)
// Changes stay on the page (highlighted) until Save; bulk tools set the shown rows to "own price ± %".
@Component({
  selector: 'app-locationprices',
  imports: [PriceInputPipe, Decimals, PricePipe, CommonModule, TranslocoDirective, SearchSelect, SearchOptionsPipe],
  templateUrl: './locationprices.html',
})
export class Locationprices implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(PricingService);
  private readonly locationService = inject(LocationService);
  private readonly transloco = inject(TranslocoService);
  private readonly decimals = inject(DecimalsService);

  locations = signal<ILocation[]>([]);
  locationId = signal<number | null>(null);
  rows = signal<LocationPriceRow[]>([]);
  loading = signal(false);
  saving = signal(false);

  // Changed rows, by "productId:unitId": both prices as they will be saved
  edits = signal<Record<string, RowPrices>>({});

  // Filters
  search = signal('');
  categoryId = signal<number | null>(null);
  setFilter = signal<SetFilter>('all');
  activeOnly = signal(true);

  // Bulk: the product's own price plus / minus this percent
  bulkPercent = signal<number | null>(null);

  readonly changedCount = computed(() => Object.keys(this.edits()).length);

  readonly categories = computed(() => {
    const seen = new Map<number, string>();
    for (const r of this.rows()) if (r.categoryId != null && !seen.has(r.categoryId)) seen.set(r.categoryId, r.categoryName ?? '');
    return [...seen.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  });

  readonly shown = computed(() => {
    const words = normalize(this.search()).split(' ').filter(Boolean);
    const cat = this.categoryId();
    const filter = this.setFilter();
    const activeOnly = this.activeOnly();
    return this.rows().filter(r => {
      if (activeOnly && !r.productActive) return false;
      if (cat != null && r.categoryId !== cat) return false;
      const p = this.prices(r);
      const isSet = p.sell != null || p.purchase != null;
      if (filter === 'set' && !isSet) return false;
      if (filter === 'notSet' && isSet) return false;
      if (words.length) {
        const text = normalize(`${r.productName ?? ''} ${r.barcode ?? ''} ${r.productId}`);
        if (!words.every(w => text.includes(w))) return false;
      }
      return true;
    });
  });

  readonly setCount = computed(() => this.rows().filter(r => { const p = this.prices(r); return p.sell != null || p.purchase != null; }).length);

  ngOnInit(): void {
    // Prices are set where the goods are sold and bought: last-level locations the user works with
    this.locationService.getAssigned().subscribe({
      next: (all) => {
        const leaves = (all ?? []).filter(l => l.isLeaf !== false);
        this.locations.set(leaves);
        if (leaves.length) this.selectLocation(leaves[0].locationId);
      },
      error: (e) => this.showError(e)
    });
  }

  key(r: LocationPriceRow): string {
    return `${r.productId}:${r.unitId}`;
  }

  // The prices shown: the change made on the page, else the saved ones
  prices(r: LocationPriceRow): RowPrices {
    return this.edits()[this.key(r)] ?? { sell: r.locationSell, purchase: r.locationPurchasePrice };
  }

  isChanged(r: LocationPriceRow): boolean {
    return this.key(r) in this.edits();
  }

  // Another location chosen: unsaved changes are lost, so ask first
  async onLocationPicked(id: number | string | null): Promise<void> {
    const next = Number(id) || null;
    if (next === this.locationId()) return;
    if (this.changedCount() > 0 && !(await this.notice.ask(this.transloco.translate('locationPrices.discardChanges', { n: this.changedCount() }), { danger: true }))) {
      // keep the open location (the dropdown shows it again)
      const keep = this.locationId();
      this.locationId.set(null);
      setTimeout(() => this.locationId.set(keep));
      return;
    }
    if (next) this.selectLocation(next);
  }

  private selectLocation(id: number): void {
    this.locationId.set(id);
    this.edits.set({});
    this.load();
  }

  private load(): void {
    const id = this.locationId();
    if (!id) return;
    this.loading.set(true);
    this.service.locationPrices(id).subscribe({
      next: (rows) => { this.rows.set(rows ?? []); this.loading.set(false); },
      error: (e) => { this.loading.set(false); this.showError(e); }
    });
  }

  setPrice(r: LocationPriceRow, field: keyof RowPrices, raw: string): void {
    // rounded to the decimal places of Settings (sell / purchase prices)
    const value = raw === '' || raw == null ? null : Math.max(0, this.decimals.round(Number(raw) || 0, field === 'sell' ? 'sell' : 'purchase'));
    const next: RowPrices = { ...this.prices(r), [field]: value };
    this.edits.update(e => {
      const copy = { ...e };
      // Back to what is saved: not a change any more
      if (next.sell === r.locationSell && next.purchase === r.locationPurchasePrice) delete copy[this.key(r)];
      else copy[this.key(r)] = next;
      return copy;
    });
  }

  // The product's own price ± the percent, for every row shown
  async applyPercent(field: keyof RowPrices): Promise<void> {
    const pct = Number(this.bulkPercent());
    if (!(pct > -100 && pct <= 500)) {
      this.notice.say(this.transloco.translate('locationPrices.percentRange'), 'warning');
      return;
    }
    const rows = this.shown();
    if (!rows.length) return;
    const what = this.transloco.translate(field === 'sell' ? 'locationPrices.sellPrice' : 'locationPrices.purchasePrice');
    if (!(await this.notice.ask(this.transloco.translate('locationPrices.confirmApply', { n: rows.length, pct, what })))) return;
    for (const r of rows) {
      const own = field === 'sell' ? r.unitSell : r.unitPurchasePrice;
      this.setPrice(r, field, String(round3(own * (100 + pct) / 100)));
    }
  }

  // Remove the location's prices of the rows shown (the product's own prices apply there again)
  async clearShown(): Promise<void> {
    const rows = this.shown().filter(r => { const p = this.prices(r); return p.sell != null || p.purchase != null; });
    if (!rows.length) return;
    if (!(await this.notice.ask(this.transloco.translate('locationPrices.confirmClear', { n: rows.length }), { danger: true }))) return;
    for (const r of rows) {
      this.setPrice(r, 'sell', '');
      this.setPrice(r, 'purchase', '');
    }
  }

  async discard(): Promise<void> {
    if (this.changedCount() && (await this.notice.ask(this.transloco.translate('locationPrices.discardChanges', { n: this.changedCount() }), { danger: true })))
      this.edits.set({});
  }

  save(): void {
    const id = this.locationId();
    if (!id) { this.notice.say(this.transloco.translate('formProblems.chooseLocation'), 'warning'); return; }
    if (!this.changedCount()) { this.notice.say(this.transloco.translate('formProblems.nothingToSave'), 'warning'); return; }
    const prices = Object.entries(this.edits()).map(([k, p]) => {
      const [productId, unitId] = k.split(':').map(Number);
      return { productId, unitId, unitSell: p.sell, unitPurchasePrice: p.purchase };
    });
    this.saving.set(true);
    this.service.saveLocationPrices(id, prices).subscribe({
      next: (rows) => {
        this.saving.set(false);
        this.rows.set(rows ?? []);
        this.edits.set({});
        this.notice.say(this.transloco.translate('locationPrices.saved', { n: prices.length }), 'success');
      },
      error: (e) => { this.saving.set(false); this.showError(e); }
    });
  }

  // The location's sell price against the product's own, e.g. +5%
  diff(r: LocationPriceRow): string {
    const p = this.prices(r).sell;
    if (p == null || !r.unitSell) return '';
    const pct = Math.round((p - r.unitSell) / r.unitSell * 1000) / 10;
    return pct === 0 ? '0%' : `${pct > 0 ? '+' : ''}${pct}%`;
  }

  // Sells below what it is bought at, at this location
  belowPurchase(r: LocationPriceRow): boolean {
    const p = this.prices(r);
    const sell = p.sell ?? r.unitSell;
    const buy = p.purchase ?? r.unitPurchasePrice;
    return sell < buy;
  }

  private showError(err: any): void {
    if (err?.status === 403 && !err?.error?.message) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

// Lower case; Arabic letter variants folded (أ إ آ -> ا, ة -> ه, ى -> ي); extra spaces removed
function normalize(text: string): string {
  return (text ?? '')
    .toLocaleLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[ً-ْ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
