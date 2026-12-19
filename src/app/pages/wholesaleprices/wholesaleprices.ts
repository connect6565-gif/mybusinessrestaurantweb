import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { PriceLevel, PriceListRow, SalesInvoiceService } from '../../core/services/sales/salesinvoiceservice';
import { SearchSelect } from '../../shared/components/search-select/search-select';
import { SearchOptionsPipe } from '../../shared/components/search-select/search-options.pipe';
import { PricePipe } from '../../shared/pipes/price.pipe';
import { Decimals } from '../../shared/directives/decimals';
import { DecimalsService } from '../../core/services/settings/decimals-service';
import { PriceInputPipe } from '../../shared/pipes/price-input.pipe';

import { NoticeService } from '../../core/services/notice/notice-service';
type PricedFilter = 'all' | 'priced' | 'notPriced';

// Management > Wholesale Prices: choose a price list and set the price of every product unit on it in one grid.
// Empty = no price on the list: customers on it pay the normal sell price. Changes are kept on the page
// (highlighted) until Save; a bulk tool sets the shown rows to "sell price minus %".
// The lists themselves are managed on Management > Price Lists; each customer is given one (customer page > Credit).
@Component({
  selector: 'app-wholesaleprices',
  imports: [PriceInputPipe, Decimals, PricePipe, CommonModule, RouterLink, TranslocoDirective, SearchSelect, SearchOptionsPipe],
  templateUrl: './wholesaleprices.html',
})
export class Wholesaleprices implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(SalesInvoiceService);
  private readonly transloco = inject(TranslocoService);
  private readonly route = inject(ActivatedRoute);
  private readonly decimals = inject(DecimalsService);

  lists =signal<PriceLevel[]>([]);
  listId = signal<number | null>(null);
  rows = signal<PriceListRow[]>([]);
  loading = signal(false);
  saving = signal(false);

  // Changed prices, by "productId:unitId" (null = remove the price from the list)
  edits = signal<Record<string, number | null>>({});

  // Filters
  search = signal('');
  categoryId = signal<number | null>(null);
  priced = signal<PricedFilter>('all');
  activeOnly = signal(true);

  // Bulk: sell price minus this percent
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
    const priced = this.priced();
    const activeOnly = this.activeOnly();
    return this.rows().filter(r => {
      if (activeOnly && !r.productActive) return false;
      if (cat != null && r.categoryId !== cat) return false;
      const p = this.price(r);
      if (priced === 'priced' && p == null) return false;
      if (priced === 'notPriced' && p != null) return false;
      if (words.length) {
        const text = normalize(`${r.productName ?? ''} ${r.barcode ?? ''} ${r.productId}`);
        if (!words.every(w => text.includes(w))) return false;
      }
      return true;
    });
  });

  readonly pricedCount = computed(() => this.rows().filter(r => this.price(r) != null).length);

  ngOnInit(): void {
    this.service.priceLevels().subscribe({
      next: (list) => {
        this.lists.set(list ?? []);
        // ?list= from the Price Lists page, else the first active list
        const asked = Number(this.route.snapshot.queryParamMap.get('list'));
        const first = (list ?? []).find(l => l.priceLevelId === asked) ?? (list ?? []).find(l => l.isActive) ?? (list ?? [])[0];
        if (first) this.selectList(first.priceLevelId);
      },
      error: (e) => this.showError(e)
    });
  }

  key(r: PriceListRow): string {
    return `${r.productId}:${r.unitId}`;
  }

  // The price shown: the change made on the page, else the saved one
  price(r: PriceListRow): number | null {
    const e = this.edits();
    const k = this.key(r);
    return k in e ? e[k] : r.price;
  }

  isChanged(r: PriceListRow): boolean {
    return this.key(r) in this.edits();
  }

  // Another list chosen: unsaved changes are lost, so ask first (and show the open list again if not)
  async onListChange(select: HTMLSelectElement): Promise<void> {
    if (this.changedCount() > 0 && !(await this.notice.ask(this.transloco.translate('wholesalePrices.discardChanges', { n: this.changedCount() }), { danger: true }))) {
      select.value = String(this.listId());
      return;
    }
    this.selectList(Number(select.value));
  }

  private selectList(id: number): void {
    this.listId.set(id);
    this.edits.set({});
    this.load();
  }

  private load(): void {
    const id = this.listId();
    if (!id) return;
    this.loading.set(true);
    this.service.listPrices(id).subscribe({
      next: (rows) => { this.rows.set(rows ?? []); this.loading.set(false); },
      error: (e) => { this.loading.set(false); this.showError(e); }
    });
  }

  setPrice(r: PriceListRow, raw: string): void {
    // rounded to the decimal places of sell prices (Settings)
    const value = raw === '' || raw == null ? null : Math.max(0, this.decimals.round(Number(raw) || 0, 'sell'));
    this.edits.update(e => {
      const next = { ...e };
      // Back to what is saved: not a change any more
      if (value === r.price) delete next[this.key(r)];
      else next[this.key(r)] = value;
      return next;
    });
  }

  // Sell price minus the percent, for every row shown
  async applyPercent(): Promise<void> {
    const pct = Number(this.bulkPercent());
    if (!(pct >= 0 && pct < 100)) {
      this.notice.say(this.transloco.translate('wholesalePrices.percentRange'), 'warning');
      return;
    }
    const rows = this.shown();
    if (!rows.length) return;
    if (!(await this.notice.ask(this.transloco.translate('wholesalePrices.confirmApply', { n: rows.length, pct })))) return;
    for (const r of rows) this.setPrice(r, String(round3(r.unitSell * (100 - pct) / 100)));
  }

  // Remove the prices of the rows shown (they go back to the sell price)
  async clearShown(): Promise<void> {
    const rows = this.shown().filter(r => this.price(r) != null);
    if (!rows.length) return;
    if (!(await this.notice.ask(this.transloco.translate('wholesalePrices.confirmClear', { n: rows.length }), { danger: true }))) return;
    for (const r of rows) this.setPrice(r, '');
  }

  async discard(): Promise<void> {
    if (this.changedCount() && (await this.notice.ask(this.transloco.translate('wholesalePrices.discardChanges', { n: this.changedCount() }), { danger: true })))
      this.edits.set({});
  }

  save(): void {
    const id = this.listId();
    if (!id) { this.notice.say(this.transloco.translate('formProblems.choosePriceList'), 'warning'); return; }
    if (!this.changedCount()) { this.notice.say(this.transloco.translate('formProblems.nothingToSave'), 'warning'); return; }
    const prices = Object.entries(this.edits()).map(([k, price]) => {
      const [productId, unitId] = k.split(':').map(Number);
      return { productId, unitId, price };
    });
    this.saving.set(true);
    this.service.saveListPrices(id, prices).subscribe({
      next: (rows) => {
        this.saving.set(false);
        this.rows.set(rows ?? []);
        this.edits.set({});
        this.notice.say(this.transloco.translate('wholesalePrices.saved', { n: prices.length }), 'success');
      },
      error: (e) => { this.saving.set(false); this.showError(e); }
    });
  }

  // Difference from the sell price, e.g. -10%
  diff(r: PriceListRow): string {
    const p = this.price(r);
    if (p == null || !r.unitSell) return '';
    const pct = Math.round((p - r.unitSell) / r.unitSell * 1000) / 10;
    return pct === 0 ? '0%' : `${pct > 0 ? '+' : ''}${pct}%`;
  }

  // Margin over cost of the list price
  margin(r: PriceListRow): string {
    const p = this.price(r);
    if (p == null || !p) return '';
    return `${Math.round((p - r.unitPurchasePrice) / p * 1000) / 10}%`;
  }

  belowCost(r: PriceListRow): boolean {
    const p = this.price(r);
    return p != null && p < r.unitPurchasePrice;
  }

  listName(l: PriceLevel): string {
    return (l.priceLevelName ?? '') + (l.isActive ? '' : ` (${this.transloco.translate('wholesalePrices.inactive')})`);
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
