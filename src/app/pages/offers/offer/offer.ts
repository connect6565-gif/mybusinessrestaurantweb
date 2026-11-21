import { hasExtraBarcode } from '../../../shared/utils/extra-barcodes';
import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Offer, OfferItem, OfferService } from '../../../core/services/sales/offerservice';
import { Productservice } from '../../../core/services/product/productservice';
import { Categoryservice } from '../../../core/services/category/categoryservice';
import { LocationService } from '../../../core/services/location/locationservice';
import { ProductDto } from '../../../shared/dto/product-dto';
import { Category } from '../../../shared/interfaces/category';
import { ILocation } from '../../../shared/interfaces/location';
import { OfferType } from '../../../shared/utils/offers';
import { offerSummary } from '../offer-summary';
import { DateInput } from '../../../shared/components/date-input/date-input';
import { NoticeService } from '../../../core/services/notice/notice-service';

// A field that must be filled in before saving
type OfferField = 'nameEn' | 'nameAr' | 'buyQty' | 'getQty' | 'percent' | 'bundlePrice' | 'items' | 'getItems' | 'locations' | 'dates';

// One item of the offer: a product, or a category with its sub-categories
interface ItemRow {
  key: number;
  role: 'B' | 'G';
  productId: number | null;
  categoryId: number | null;
  name: string;
  barcode: string | null;
}

// Products > Offers > an offer:
//   /offer/new   a new offer       /offer/:id   that offer
// The toolbar: back to the list, save, delete, new. The items: the products / categories it is on (and, for
// "buy X get another item", those the customer gets). The POS apps and the server work it out the same way.
@Component({
  selector: 'app-offer',
  imports: [CommonModule, TranslocoDirective, DateInput],
  templateUrl: './offer.html',
})
export class OfferPage implements OnInit {
  private readonly service = inject(OfferService);
  private readonly productService = inject(Productservice);
  private readonly categoryService = inject(Categoryservice);
  private readonly locationService = inject(LocationService);
  private readonly transloco = inject(TranslocoService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notice = inject(NoticeService);

  readonly types: OfferType[] = ['SAME', 'OTHER', 'MIX', 'MULTI'];

  offer = signal<Offer>(emptyOffer());
  items = signal<ItemRow[]>([]);
  isSaving = signal(false);
  loading = signal(false);
  private saved = signal('');
  private nextKey = 1;

  products = signal<ProductDto[]>([]);
  categories = signal<Category[]>([]);
  locations = signal<ILocation[]>([]);

  // What is typed in the "add a product" box of each list
  query = signal<{ B: string; G: string }>({ B: '', G: '' });
  readonly suggestions = computed(() => {
    const q = (this.query().B || this.query().G).toLowerCase().trim();
    const list = this.products();
    const found = !q ? list : list.filter(p =>
      (p.unitBarcode ?? '').toLowerCase().includes(q) ||
      (p.extraBarcodes ?? '').toLowerCase().includes(q) ||
      (p.productName ?? '').toLowerCase().includes(q) ||
      (p.productCode ?? '').toLowerCase().includes(q));
    return found.slice(0, 100);
  });

  readonly isNew = computed(() => this.offer().offerId === 0);
  readonly isMulti = computed(() => this.offer().offerType === 'MULTI');
  readonly free = computed(() => this.offer().rewardPercent >= 100);
  readonly buyItems = computed(() => this.items().filter(i => i.role === 'B'));
  readonly getItems = computed(() => this.items().filter(i => i.role === 'G'));
  readonly summary = computed(() => offerSummary(this.transloco, this.offer()));
  readonly isDirty = computed(() => this.snapshot() !== this.saved());

  // What is missing or wrong, in the order of the page; the fields are outlined once a save was tried
  readonly submitted = signal(false);
  readonly problems = computed<{ field: OfferField; key: string }[]>(() => {
    const o = this.offer();
    const list: { field: OfferField; key: string }[] = [];
    if (!o.nameEn?.trim()) list.push({ field: 'nameEn', key: 'nameEn' });
    if (!o.nameAr?.trim()) list.push({ field: 'nameAr', key: 'nameAr' });
    if (o.offerType === 'MULTI') {
      if (!(o.buyQty >= 2)) list.push({ field: 'buyQty', key: 'multiQty' });
      if (!(o.bundlePrice !== null && o.bundlePrice > 0)) list.push({ field: 'bundlePrice', key: 'bundlePrice' });
    } else {
      if (!(o.buyQty >= 1)) list.push({ field: 'buyQty', key: 'buyQty' });
      if (!(o.getQty >= 1)) list.push({ field: 'getQty', key: 'getQty' });
      if (!(o.rewardPercent > 0 && o.rewardPercent <= 100)) list.push({ field: 'percent', key: 'percent' });
    }
    if (o.startDate && o.endDate && o.endDate < o.startDate) list.push({ field: 'dates', key: 'dates' });
    if (!o.allLocations && o.locationIds.length === 0) list.push({ field: 'locations', key: 'locations' });
    if (this.buyItems().length === 0) list.push({ field: 'items', key: o.offerType === 'OTHER' ? 'buyItems' : 'items' });
    if (o.offerType === 'OTHER' && this.getItems().length === 0) list.push({ field: 'getItems', key: 'getItems' });
    return list;
  });

  invalid(field: OfferField): boolean {
    return this.submitted() && this.problems().some(p => p.field === field);
  }

  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(p => {
      const id = Number(p.get('id'));
      if (id > 0) this.load(id);
      else this.reset();
    });
    this.productService.productGetAll().subscribe({
      next: (list) => this.products.set(list ?? []),
      error: (err) => console.error('Failed to load products', err)
    });
    this.categoryService.getAll().subscribe({
      next: (list) => this.categories.set(list ?? []),
      error: (err) => console.error('Failed to load categories', err)
    });
    this.locationService.getAll().subscribe({
      next: (list) => this.locations.set((list ?? []).filter(l => l.isLeaf !== false)),
      error: (err) => console.error('Failed to load locations', err)
    });
  }

  private snapshot(): string {
    return JSON.stringify({ o: { ...this.offer(), items: [], timesUsed: 0 }, i: this.items().map(i => [i.role, i.productId, i.categoryId]) });
  }

  private reset(): void {
    this.submitted.set(false);
    this.offer.set(emptyOffer());
    this.items.set([]);
    this.saved.set(this.snapshot());
  }

  private load(id: number): void {
    this.loading.set(true);
    this.service.get(id).subscribe({
      next: (o) => { this.loading.set(false); this.show(o); },
      error: (err) => { this.loading.set(false); this.showError(err); }
    });
  }

  private show(o: Offer): void {
    this.submitted.set(false);
    this.offer.set({
      ...o,
      startDate: o.startDate ? o.startDate.substring(0, 10) : null,
      endDate: o.endDate ? o.endDate.substring(0, 10) : null,
      locationIds: o.locationIds ?? [],
    });
    this.items.set((o.items ?? []).map(i => ({
      key: this.nextKey++, role: i.role, productId: i.productId, categoryId: i.categoryId,
      name: i.name ?? '', barcode: i.barcode ?? null,
    })));
    this.saved.set(this.snapshot());
  }

  private async canLeave(): Promise<boolean> {
    return !this.isDirty() || this.notice.confirm({
      title: this.transloco.translate('offers.messages.discardTitle'),
      message: this.transloco.translate('offers.messages.discardChanges'),
      okText: this.transloco.translate('offers.messages.discardOk'),
    });
  }

  // ---- Toolbar ----
  async backToList(): Promise<void> {
    if (await this.canLeave()) this.router.navigate(['/offers']);
  }

  async newOffer(): Promise<void> {
    if (!(await this.canLeave())) return;
    if (this.route.snapshot.paramMap.get('id')) this.router.navigate(['/offer/new']);
    else this.reset();
  }

  save(): void {
    this.submitted.set(true);
    const problems = this.problems();
    if (problems.length) {
      this.notice.warning(
        this.transloco.translate('offers.check.title'),
        this.transloco.translate('offers.check.message'),
        problems.map(p => this.transloco.translate('offers.check.' + p.key)));
      return;
    }
    const o = this.offer();
    const items: OfferItem[] = this.items()
      .filter(i => o.offerType === 'OTHER' || i.role === 'B')
      .map(i => ({ role: i.role, productId: i.productId, categoryId: i.categoryId }));
    this.isSaving.set(true);
    this.service.save({ ...o, items, locationIds: o.allLocations ? [] : o.locationIds }).subscribe({
      next: (r) => {
        this.isSaving.set(false);
        this.notice.success(this.transloco.translate('offers.messages.saved'), this.summary());
        if (o.offerId === 0) {
          this.saved.set(this.snapshot());
          this.router.navigate(['/offer', r.offerId], { replaceUrl: true });
        } else {
          this.load(r.offerId);
        }
      },
      error: (err) => { this.isSaving.set(false); this.showError(err); }
    });
  }

  async remove(): Promise<void> {
    const o = this.offer();
    if (o.offerId === 0) return;
    const ok = await this.notice.confirm({
      title: this.transloco.translate('offers.messages.confirmDelete', { name: o.nameEn || o.nameAr || '' }),
      message: this.transloco.translate('offers.messages.deleteHint'),
      okText: this.transloco.translate('common.delete'),
      danger: true,
    });
    if (!ok) return;
    this.service.delete(o.offerId).subscribe({
      next: () => { this.saved.set(this.snapshot()); this.router.navigate(['/offers']); },
      error: (err) => this.showError(err)
    });
  }

  // ---- The offer ----
  set<K extends keyof Offer>(field: K, value: Offer[K]): void {
    this.offer.update(o => ({ ...o, [field]: value }));
  }

  setNumber(field: 'buyQty' | 'getQty' | 'priority', value: string): void {
    this.set(field, Math.max(0, Math.floor(Number(value) || 0)));
  }

  setMax(value: string): void {
    const n = Math.floor(Number(value) || 0);
    this.set('maxPerSale', value === '' || n <= 0 ? null : n);
  }

  setType(type: OfferType): void {
    this.offer.update(o => ({
      ...o,
      offerType: type,
      buyQty: type === 'MULTI' ? Math.max(2, o.buyQty) : o.buyQty,
      getQty: type === 'MULTI' ? 0 : Math.max(1, o.getQty),
      bundlePrice: type === 'MULTI' ? o.bundlePrice : null,
    }));
  }

  setFree(free: boolean): void {
    this.set('rewardPercent', free ? 100 : 50);
  }

  setPercent(value: string): void {
    this.set('rewardPercent', Math.min(100, Math.max(0, Number(value) || 0)));
  }

  setBundle(value: string): void {
    this.set('bundlePrice', value === '' ? null : Math.max(0, Math.round((Number(value) || 0) * 1000) / 1000));
  }

  setDate(field: 'startDate' | 'endDate', value: string): void {
    this.set(field, value || null);
  }

  hasLocation(id: number): boolean {
    return this.offer().locationIds.includes(id);
  }

  toggleLocation(id: number, on: boolean): void {
    this.offer.update(o => ({
      ...o,
      locationIds: on ? [...o.locationIds.filter(x => x !== id), id] : o.locationIds.filter(x => x !== id)
    }));
  }

  // ---- The items ----
  // A suggestion picked ("barcode - name"): that product
  onQuery(role: 'B' | 'G', input: HTMLInputElement): void {
    const value = input.value;
    this.query.set(role === 'B' ? { B: value, G: '' } : { B: '', G: value });
    const p = this.products().find(x => `${x.unitBarcode} - ${x.productName}` === value);
    if (p) {
      this.addProduct(role, p);
      input.value = '';
      this.query.set({ B: '', G: '' });
    }
  }

  // Enter: a scanned barcode or a product code
  onEnter(role: 'B' | 'G', input: HTMLInputElement): void {
    const text = input.value.trim().toLowerCase();
    if (!text) return;
    const p = this.products().find(x => (x.unitBarcode ?? '').toLowerCase() === text || hasExtraBarcode(x.extraBarcodes, text) || (x.productCode ?? '').toLowerCase() === text
      || `${x.unitBarcode} - ${x.productName}`.toLowerCase() === text);
    if (p) {
      this.addProduct(role, p);
      input.value = '';
      return;
    }
    this.productService.productGetByBarcode({ barcode: input.value.trim() }).subscribe({
      next: (found) => {
        if (found?.productId) {
          this.addProduct(role, found);
          input.value = '';
        } else {
          this.notice.warning(this.transloco.translate('offers.messages.notFound', { barcode: input.value.trim() }));
        }
      },
      error: (err) => this.showError(err)
    });
  }

  private addProduct(role: 'B' | 'G', p: ProductDto): void {
    if (this.items().some(i => i.role === role && i.productId === p.productId)) {
      this.notice.show({ kind: 'info', title: this.transloco.translate('offers.messages.alreadyAdded'), message: p.productName });
    } else {
      this.items.update(list => [...list, {
        key: this.nextKey++, role, productId: p.productId, categoryId: null, name: p.productName ?? '', barcode: p.unitBarcode ?? null
      }]);
    }
  }

  addCategory(role: 'B' | 'G', select: HTMLSelectElement): void {
    const id = Number(select.value);
    select.value = '';
    if (!id) return;
    const c = this.categories().find(x => x.categoryId === id);
    if (this.items().some(i => i.role === role && i.categoryId === id)) {
      this.notice.show({ kind: 'info', title: this.transloco.translate('offers.messages.alreadyAdded'), message: c?.categoryName });
      return;
    }
    this.items.update(list => [...list, { key: this.nextKey++, role, productId: null, categoryId: id, name: c?.categoryName ?? '', barcode: null }]);
  }

  removeItem(key: number): void {
    this.items.update(list => list.filter(i => i.key !== key));
  }

  private showError(err: any): void {
    if (err?.status === 403) return;   // already reported by the interceptor
    this.notice.error(this.transloco.translate('offers.messages.notSaved'),
      err?.error?.message || this.transloco.translate('messages.unexpectedError'));
  }
}

function emptyOffer(): Offer {
  return {
    offerId: 0, code: '', nameEn: '', nameAr: '', offerType: 'SAME', buyQty: 1, getQty: 1, rewardPercent: 100,
    bundlePrice: null, maxPerSale: null, priority: 100, startDate: null, endDate: null, allLocations: true,
    isActive: true, note: '', items: [], locationIds: [],
  };
}
