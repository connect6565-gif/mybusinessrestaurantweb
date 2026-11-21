import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { forkJoin, of, catchError, map } from 'rxjs';
import { PricingService, SpecialPrice } from '../../../core/services/pricing/pricingservice';
import { LocationService } from '../../../core/services/location/locationservice';
import { Productservice } from '../../../core/services/product/productservice';
import { ILocation } from '../../../shared/interfaces/location';
import { ProductDto } from '../../../shared/dto/product-dto';
import { ProductUnitDto } from '../../../shared/dto/product-unit-dto';
import { SearchSelect } from '../../../shared/components/search-select/search-select';
import { SearchOptionsPipe } from '../../../shared/components/search-select/search-options.pipe';
import { DateInput } from '../../../shared/components/date-input/date-input';
import { PricePipe } from '../../../shared/pipes/price.pipe';
import { Decimals } from '../../../shared/directives/decimals';
import { DecimalsService } from '../../../core/services/settings/decimals-service';
import { PriceInputPipe } from '../../../shared/pipes/price-input.pipe';
import { NoticeService } from '../../../core/services/notice/notice-service';

// One product of the promotion: typed or scanned in the row ("barcode - name"), as the lines of the other
// documents. productId null = an empty row. specialPriceId: the saved one it changes (0 = a new one).
interface PriceRow {
  key: number;
  specialPriceId: number;
  productId: number | null;
  productName: string | null;
  units: ProductUnitDto[];
  unitId: number;
  specialPrice: number;
}

let nextKey = 1;

// Products > Special prices > a promotion:
//   /specialprice/new   the place, dates and channels once, then a row per product: each row becomes a special price
//   /specialprice/:id   that special price (more rows add more special prices with the same place and dates)
// A special price is final: the POS gives no discount on it. It comes before the location's price and the
// product's own. Two active special prices for the same unit, place and channel cannot overlap (the API says which).
@Component({
  selector: 'app-specialprice',
  imports: [PriceInputPipe, Decimals, PricePipe, CommonModule, TranslocoDirective, SearchSelect, SearchOptionsPipe, DateInput],
  templateUrl: './specialprice.html',
})
export class SpecialPricePage implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(PricingService);
  private readonly locationService = inject(LocationService);
  private readonly productService = inject(Productservice);
  private readonly transloco = inject(TranslocoService);
  private readonly decimals = inject(DecimalsService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  locations = signal<ILocation[]>([]);
  products = signal<ProductDto[]>([]);
  rowQuery = signal('');
  readonly suggestions = computed(() => {
    const q = this.rowQuery().toLowerCase().trim();
    const list = this.products();
    const found = !q ? list : list.filter(p =>
      (p.unitBarcode ?? '').toLowerCase().includes(q) ||
      (p.productName ?? '').toLowerCase().includes(q) ||
      (p.productCode ?? '').toLowerCase().includes(q));
    return found.slice(0, 100);
  });

  // ---- The promotion: what every row shares ----
  editId = signal(0);                      // /specialprice/:id: the special price being changed
  loading = signal(false);
  saving = signal(false);
  locationId = signal<number | null>(null);
  dateFrom = signal(isoDate(0));
  dateTo = signal(isoDate(7));
  forPos = signal(true);
  forOnline = signal(true);
  isActive = signal(true);
  note = signal('');
  rows = signal<PriceRow[]>([]);
  private saved = signal('');

  readonly filled = computed(() => this.rows().filter(r => r.productId !== null));
  readonly isDirty = computed(() => this.snapshot() !== this.saved());

  ngOnInit(): void {
    this.locationService.getAssigned().subscribe({
      next: (all) => this.locations.set((all ?? []).filter(l => l.isLeaf !== false)),
      error: (e) => this.showError(e)
    });
    this.productService.productGetAll().subscribe({
      next: (list) => this.products.set((list ?? []).filter(p => p.isActive)),
      error: (e) => this.showError(e)
    });
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(p => {
      const id = Number(p.get('id'));
      if (id > 0) this.open(id);
      else this.reset();
    });
  }

  private snapshot(): string {
    return JSON.stringify([this.locationId(), this.dateFrom(), this.dateTo(), this.forPos(), this.forOnline(), this.isActive(),
      this.note().trim(), this.filled().map(r => [r.specialPriceId, r.productId, r.unitId, r.specialPrice])]);
  }

  private emptyRow(): PriceRow {
    return { key: nextKey++, specialPriceId: 0, productId: null, productName: null, units: [], unitId: 0, specialPrice: 0 };
  }

  private reset(): void {
    this.editId.set(0);
    this.locationId.set(null);
    this.dateFrom.set(isoDate(0));
    this.dateTo.set(isoDate(7));
    this.forPos.set(true);
    this.forOnline.set(true);
    this.isActive.set(true);
    this.note.set('');
    this.rows.set([this.emptyRow()]);
    this.saved.set(this.snapshot());
  }

  // A saved special price (the list of all of them has it)
  private open(id: number): void {
    this.loading.set(true);
    this.service.searchSpecialPrices({ state: 0 }).subscribe({
      next: (list) => {
        const sp = (list ?? []).find(x => x.specialPriceId === id);
        if (!sp) {
          this.loading.set(false);
          this.notice.say(this.transloco.translate('specialPrices.notFound'), 'warning');
          this.router.navigate(['/specialprices']);
          return;
        }
        this.editId.set(id);
        this.locationId.set(sp.locationId);
        this.dateFrom.set(sp.dateFrom.slice(0, 10));
        this.dateTo.set(sp.dateTo.slice(0, 10));
        this.forPos.set(sp.forPos);
        this.forOnline.set(sp.forOnline);
        this.isActive.set(sp.isActive);
        this.note.set(sp.note ?? '');
        this.productService.getProductUnits(sp.productId).subscribe({
          next: (units) => {
            this.loading.set(false);
            this.rows.set([{ key: nextKey++, specialPriceId: sp.specialPriceId, productId: sp.productId, productName: sp.productName ?? '',
              units: units ?? [], unitId: sp.unitId, specialPrice: sp.specialPrice }, this.emptyRow()]);
            this.saved.set(this.snapshot());
          },
          error: (e) => { this.loading.set(false); this.showError(e); }
        });
      },
      error: (e) => { this.loading.set(false); this.showError(e); }
    });
  }

  private async canLeave(): Promise<boolean> {
    return !this.isDirty() || this.notice.confirm({
      title: this.transloco.translate('specialPrices.messages.discardTitle'),
      message: this.transloco.translate('specialPrices.messages.discardChanges'),
      okText: this.transloco.translate('specialPrices.messages.discardOk'),
    });
  }

  // ---- Toolbar ----
  async backToList(): Promise<void> {
    if (await this.canLeave()) this.router.navigate(['/specialprices']);
  }

  async newPromotion(): Promise<void> {
    if (!(await this.canLeave())) return;
    if (this.route.snapshot.paramMap.get('id')) this.router.navigate(['/specialprice/new']);
    else this.reset();
  }

  async remove(): Promise<void> {
    const id = this.editId();
    const row = this.rows().find(r => r.specialPriceId === id);
    if (!id) return;
    if (!(await this.notice.ask(this.transloco.translate('specialPrices.confirmDelete', { name: row?.productName ?? '' }), { danger: true }))) return;
    this.service.deleteSpecialPrice(id).subscribe({
      next: () => { this.saved.set(this.snapshot()); this.router.navigate(['/specialprices']); },
      error: (e) => this.showError(e)
    });
  }

  // ---- The rows ----
  addRow(): void {
    this.rows.update(rows => [...rows, this.emptyRow()]);
  }

  removeRow(row: PriceRow): void {
    if (row.specialPriceId) return;   // a saved special price is deleted with the toolbar
    this.rows.update(rows => {
      const left = rows.filter(r => r.key !== row.key);
      return left.length ? left : [this.emptyRow()];   // keep one row to type in
    });
  }

  unitOf(row: PriceRow): ProductUnitDto | undefined {
    return row.units.find(u => u.unitId === row.unitId);
  }

  displayName(row: PriceRow): string {
    if (row.productId === null) return '';
    const u = this.unitOf(row) ?? row.units[0];
    return u?.unitBarcode ? `${u.unitBarcode} - ${row.productName ?? ''}` : (row.productName ?? '');
  }

  // A suggestion picked ("barcode - name"): that product
  onRowInput(row: PriceRow, input: HTMLInputElement): void {
    const value = input.value;
    this.rowQuery.set(value);
    if (!value.trim()) {
      if (!row.specialPriceId) this.patchRow(row.key, { productId: null, productName: null, units: [], unitId: 0, specialPrice: 0 });
      return;
    }
    const p = this.products().find(x => `${x.unitBarcode} - ${x.productName}` === value);
    if (p) this.setProduct(row, p.productId, p.productName ?? '', p.unitBarcode);
  }

  // Enter: a scanned barcode (any unit's) or a product code
  onRowEnter(row: PriceRow, input: HTMLInputElement): void {
    const text = input.value.trim();
    if (!text) return;
    const lower = text.toLowerCase();
    const p = this.products().find(x => (x.unitBarcode ?? '').toLowerCase() === lower || (x.productCode ?? '').toLowerCase() === lower);
    if (p) {
      this.setProduct(row, p.productId, p.productName ?? '', p.unitBarcode);
      return;
    }
    this.productService.productGetByBarcode({ barcode: text }).subscribe({
      next: (found) => found?.productId ? this.setProduct(row, found.productId, found.productName ?? '', text)
        : this.notice.say(this.transloco.translate('specialPrices.messages.notFound', { barcode: text }), 'warning'),
      error: (err) => this.showError(err)
    });
  }

  // The product's units; the unit of the scanned barcode first, else the base unit
  private setProduct(row: PriceRow, productId: number, productName: string, barcode?: string | null): void {
    this.productService.getProductUnits(productId).subscribe({
      next: (units) => {
        const list = units ?? [];
        const unit = list.find(u => !!barcode && u.unitBarcode === barcode) ?? list[0];
        if (!unit) return;
        if (this.rows().some(r => r.key !== row.key && r.productId === productId && r.unitId === unit.unitId)) {
          this.notice.say(this.transloco.translate('specialPrices.messages.alreadyAdded', { name: productName }), 'info');
          return;
        }
        this.patchRow(row.key, { productId, productName, units: list, unitId: unit.unitId, specialPrice: 0 });
        this.rowQuery.set('');
        const rows = this.rows();
        if (rows[rows.length - 1]?.key === row.key) this.addRow();
      },
      error: (e) => this.showError(e)
    });
  }

  setUnit(row: PriceRow, unitId: number): void {
    this.patchRow(row.key, { unitId });
  }

  setPrice(row: PriceRow, value: string, round = false): void {
    const n = Math.max(0, Number(value) || 0);
    this.patchRow(row.key, { specialPrice: round ? this.decimals.round(n, 'sell') : n });
  }

  private patchRow(key: number, change: Partial<PriceRow>): void {
    this.rows.update(rows => rows.map(r => r.key === key ? { ...r, ...change } : r));
  }

  // The special price against the unit's own price, e.g. -15%
  percentOff(special: number, regular: number | null | undefined): string {
    if (!regular || !special) return '';
    const pct = Math.round((special - regular) / regular * 1000) / 10;
    return `${pct > 0 ? '+' : ''}${pct}%`;
  }

  // ---- Saving: a special price per row ----
  async save(): Promise<void> {
    const rows = this.filled();
    const problems: string[] = [];
    if (!rows.length) problems.push(this.transloco.translate('specialPrices.chooseProduct'));
    if (rows.some(r => !(r.specialPrice > 0))) problems.push(this.transloco.translate('specialPrices.enterPrice'));
    if (!this.dateFrom() || !this.dateTo()) problems.push(this.transloco.translate('specialPrices.enterDates'));
    else if (this.dateTo() < this.dateFrom()) problems.push(this.transloco.translate('specialPrices.messages.dateOrder'));
    if (!this.forPos() && !this.forOnline()) problems.push(this.transloco.translate('specialPrices.chooseChannel'));
    if (problems.length) {
      this.notice.warning(this.transloco.translate('specialPrices.messages.checkTitle'), null, problems);
      return;
    }
    // Not lower than the regular price: ask once for all of them
    const notLower = rows.filter(r => { const u = this.unitOf(r); return u && r.specialPrice >= u.unitSell; });
    if (notLower.length && !(await this.notice.confirm({
      title: this.transloco.translate('specialPrices.messages.notLowerTitle'),
      items: notLower.map(r => `${r.productName} — ${this.unitOf(r)?.unitTypeName}: ${r.specialPrice} ≥ ${this.unitOf(r)?.unitSell}`),
    }))) return;

    this.saving.set(true);
    const requests = rows.map(r => this.service.saveSpecialPrice({
      specialPriceId: r.specialPriceId, productId: r.productId!, unitId: r.unitId, locationId: this.locationId(),
      specialPrice: this.decimals.round(r.specialPrice, 'sell'), dateFrom: this.dateFrom(), dateTo: this.dateTo(),
      forPos: this.forPos(), forOnline: this.forOnline(), isActive: this.isActive(), note: this.note().trim() || null,
    } as SpecialPrice).pipe(
      map(res => ({ row: r, id: res.specialPriceId, error: null as string | null })),
      catchError(err => of({ row: r, id: 0, error: (err?.error?.message as string) || this.transloco.translate('messages.unexpectedError') }))
    ));
    forkJoin(requests).subscribe(results => {
      this.saving.set(false);
      const done = results.filter(x => x && !x.error) as { row: PriceRow; id: number }[];
      const failed = results.filter(x => x && x.error) as { row: PriceRow; error: string }[];
      // The saved rows keep their id (saving again changes them); the failed ones stay to fix
      this.rows.update(list => list.map(r => {
        const ok = done.find(d => d.row.key === r.key);
        return ok ? { ...r, specialPriceId: ok.id } : r;
      }));
      if (!failed.length) {
        this.saved.set(this.snapshot());
        this.notice.say(this.transloco.translate('specialPrices.messages.saved', { count: done.length }), 'success');
        this.router.navigate(['/specialprices']);
      } else {
        this.notice.show({
          kind: 'error',
          title: this.transloco.translate('specialPrices.messages.someFailed', { saved: done.length, failed: failed.length }),
          items: failed.map(f => `${f.row.productName}: ${f.error}`),
        });
      }
    });
  }

  private showError(err: any): void {
    if (err?.status === 403 && !err?.error?.message) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}

// Local calendar date, days from today, as yyyy-MM-dd
function isoDate(addDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + addDays);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
