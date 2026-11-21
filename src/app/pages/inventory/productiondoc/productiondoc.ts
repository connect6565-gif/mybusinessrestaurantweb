import { hasExtraBarcode } from '../../../shared/utils/extra-barcodes';
import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Observable, switchMap, tap } from 'rxjs';
import { Productservice } from '../../../core/services/product/productservice';
import { Productionservice } from '../../../core/services/Inventory/productionservice';
import { LocationService } from '../../../core/services/location/locationservice';
import { ProductDto } from '../../../shared/dto/product-dto';
import { ILocation } from '../../../shared/interfaces/location';
import { Production, ProductionSave, RecipeListItem } from '../../../shared/interfaces/production';
import { DateInput } from '../../../shared/components/date-input/date-input';
import { SearchSelect } from '../../../shared/components/search-select/search-select';
import { SearchOptionsPipe } from '../../../shared/components/search-select/search-options.pipe';
import { PricePipe } from '../../../shared/pipes/price.pipe';

import { NoticeService } from '../../../core/services/notice/notice-service';
// One line of the batch. Recipe materials come with the product (standard = recipe x quantity made);
// more materials are added with + and typed / scanned in the row, as on the other documents.
// materialId null = an empty row.
interface BatchRow {
  key: number;
  materialId: number | null;
  materialName: string | null;
  unitName: string | null;
  standardQuantity: number;     // 0 = not in the recipe (an extra material)
  quantity: number;             // actually used (waste included)
  onHand: number | null;        // at the location (null: not known until saved)
  unitCost: number;             // posted: the cost it went out at; else the current average cost
}

// Inventory > Production > a production batch: make (repack) a finished product from its recipe at one
// location. Saved = draft (nothing moves). Post takes the materials out at their average cost and brings the
// finished product in at the cost of what was used, so waste raises its cost. Unpost reverses it while what
// was made is still in stock.
//   /production/new (?productId= from a recipe)    /production/:id
// The toolbar: back to the list, save, post, unpost, cancel, new.
@Component({
  selector: 'app-productiondoc',
  imports: [PricePipe, SearchSelect, SearchOptionsPipe, DateInput, CommonModule, TranslocoDirective],
  templateUrl: './productiondoc.html',
})
export class ProductionDocPage implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(Productionservice);
  private readonly productService = inject(Productservice);
  private readonly locationService = inject(LocationService);
  private readonly transloco = inject(TranslocoService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  locations = signal<ILocation[]>([]);
  readonly leafLocations = computed(() => this.locations().filter(l => l.isLeaf !== false));
  recipes = signal<RecipeListItem[]>([]);
  products = signal<ProductDto[]>([]);

  // ---- The document ----
  current = signal<Production | null>(null);       // the saved document (null: new)
  locationId = signal<number | null>(null);
  productionDate = signal(isoDate(0));
  productId = signal<number | null>(null);
  quantity = signal<number>(1);
  note = signal('');
  rows = signal<BatchRow[]>([]);
  unitName = signal<string | null>(null);
  isKilogram = signal(false);
  isBusy = signal(false);
  loading = signal(false);
  private saved = signal('');
  private nextKey = 1;

  // Suggestions of the rows ("barcode - name")
  rowQuery = signal('');
  readonly suggestions = computed(() => {
    const q = this.rowQuery().toLowerCase().trim();
    const list = this.products();
    const found = !q ? list : list.filter(p =>
      (p.unitBarcode ?? '').toLowerCase().includes(q) ||
      (p.extraBarcodes ?? '').toLowerCase().includes(q) ||
      (p.productName ?? '').toLowerCase().includes(q) ||
      (p.productCode ?? '').toLowerCase().includes(q));
    return found.slice(0, 100);
  });

  // A saved production whose product is no longer in the recipes list (recipe deleted or product inactive)
  readonly productWithoutRecipe = computed(() => {
    const c = this.current();
    return c && !this.recipes().some(r => r.productId === c.productId) ? c : null;
  });
  readonly isDraft = computed(() => (this.current()?.statusId ?? 1) === 1);
  readonly lines = computed(() => this.rows().filter(r => r.materialId !== null));
  readonly totalCost = computed(() => round3(this.lines().reduce((s, l) => s + l.quantity * l.unitCost, 0)));
  readonly costPerUnit = computed(() => this.quantity() > 0 ? this.totalCost() / this.quantity() : 0);
  readonly shortLines = computed(() => this.isDraft() ? this.lines().filter(l => l.onHand !== null && l.quantity > l.onHand) : []);
  readonly isDirty = computed(() => this.isDraft() && this.snapshot() !== this.saved());

  ngOnInit(): void {
    this.locationService.getAssigned().subscribe({
      next: (list) => {
        this.locations.set(list ?? []);
        if (!this.current() && !this.locationId() && this.leafLocations().length === 1) this.locationId.set(this.leafLocations()[0].locationId);
      },
      error: (err) => console.error('Failed to load locations', err)
    });
    this.productService.productGetAll().subscribe({
      next: (list) => this.products.set(list ?? []),
      error: (err) => console.error('Failed to load products', err)
    });
    this.service.recipes().subscribe({
      next: (list) => {
        this.recipes.set((list ?? []).filter(r => r.isActive));
        // Opened from a recipe (Produce): a new production of that product
        const productId = Number(this.route.snapshot.queryParamMap.get('productId'));
        if (!this.current() && productId > 0 && this.recipes().some(r => r.productId === productId)) this.setProduct(String(productId));
      },
      error: (err) => console.error('Failed to load recipes', err)
    });
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(p => {
      const id = Number(p.get('id'));
      if (id > 0) this.open(id);
      else this.reset();
    });
  }

  private snapshot(): string {
    return JSON.stringify({
      loc: this.locationId(), d: this.productionDate(), p: this.productId(), q: this.quantity(), n: this.note().trim(),
      l: this.lines().map(l => [l.materialId, l.quantity]),
    });
  }

  private emptyRow(): BatchRow {
    return { key: this.nextKey++, materialId: null, materialName: null, unitName: null, standardQuantity: 0, quantity: 0, onHand: null, unitCost: 0 };
  }

  private reset(): void {
    this.current.set(null);
    this.productId.set(null);
    this.quantity.set(1);
    this.note.set('');
    this.productionDate.set(isoDate(0));
    this.rows.set([]);
    this.unitName.set(null);
    this.isKilogram.set(false);
    if (this.leafLocations().length === 1) this.locationId.set(this.leafLocations()[0].locationId);
    this.saved.set(this.snapshot());
  }

  private open(id: number): void {
    this.loading.set(true);
    this.service.get(id).subscribe({
      next: (p) => { this.loading.set(false); this.show(p); },
      error: (err) => { this.loading.set(false); this.showError(err); }
    });
  }

  private show(p: Production): void {
    this.current.set(p);
    this.locationId.set(p.locationId);
    this.productionDate.set((p.productionDate ?? '').substring(0, 10));
    this.productId.set(p.productId);
    this.quantity.set(Number(p.quantity));
    this.note.set(p.productionNote ?? '');
    this.unitName.set(p.unitName);
    this.isKilogram.set(p.isKilogram);
    const rows: BatchRow[] = p.lines.map(l => ({
      key: this.nextKey++,
      materialId: l.materialId,
      materialName: l.materialName,
      unitName: l.unitName,
      standardQuantity: Number(l.standardQuantity),
      quantity: Number(l.quantity),
      onHand: Number(l.onHand),
      unitCost: Number(p.statusId === 2 ? (l.unitCost ?? 0) : l.currentCost),
    }));
    this.rows.set(p.statusId === 1 ? [...rows, this.emptyRow()] : rows);
    this.saved.set(this.snapshot());
  }

  private async canLeave(): Promise<boolean> {
    return !this.isDirty() || (await this.notice.ask(this.transloco.translate('production.messages.discardChanges'), { danger: true }));
  }

  // ---- Header: product, quantity or location changed: the materials again from the recipe ----
  setProduct(value: string): void {
    this.productId.set(Number(value) || null);
    this.loadPlan();
  }

  setQuantity(value: string): void {
    this.quantity.set(Math.max(0, Number(value) || 0));
    this.loadPlan();
  }

  setLocation(value: string | number | null): void {
    this.locationId.set(Number(value) || null);
    this.loadPlan();
  }

  resetToRecipe(): void {
    this.loadPlan();
  }

  // The recipe x quantity at the location (used = standard); materials added by hand are dropped
  private loadPlan(): void {
    const productId = this.productId();
    if (!productId || !this.isDraft()) {
      if (!productId) this.rows.set([]);
      return;
    }
    this.service.plan(productId, this.quantity(), this.locationId()).subscribe({
      next: (plan) => {
        this.unitName.set(plan.unitName);
        this.isKilogram.set(plan.isKilogram);
        this.rows.set([
          ...plan.lines.map(l => ({
            key: this.nextKey++,
            materialId: l.materialId,
            materialName: l.materialName,
            unitName: l.unitName,
            standardQuantity: Number(l.standardQuantity),
            quantity: Number(l.standardQuantity),
            onHand: Number(l.onHand),
            unitCost: Number(l.unitCost),
          })),
          this.emptyRow(),
        ]);
      },
      error: (err) => this.showError(err)
    });
  }

  // ---- Rows ----
  addRow(): void {
    this.rows.update(rows => [...rows, this.emptyRow()]);
  }

  // A material added by hand goes; a recipe material stays (0 used = not used this time)
  removeRow(row: BatchRow): void {
    if (row.standardQuantity > 0) {
      this.patchRow(row.key, { quantity: 0 });
      return;
    }
    this.rows.update(rows => {
      const left = rows.filter(r => r.key !== row.key);
      return left.some(r => r.materialId === null) ? left : [...left, this.emptyRow()];
    });
  }

  setUsed(key: number, value: string): void {
    this.patchRow(key, { quantity: Math.max(0, Number(value) || 0) });
  }

  displayName(row: BatchRow): string {
    if (row.materialId === null) return '';
    const p = this.products().find(x => x.productId === row.materialId);
    return p ? `${p.unitBarcode} - ${p.productName}` : (row.materialName ?? '');
  }

  onRowInput(row: BatchRow, value: string): void {
    this.rowQuery.set(value);
    if (!value.trim()) {
      this.patchRow(row.key, { materialId: null, materialName: null, unitName: null, unitCost: 0, onHand: null });
      return;
    }
    const p = this.products().find(x => `${x.unitBarcode} - ${x.productName}` === value);
    if (p) this.setMaterial(row, p.productId);
  }

  // Enter in a row: a scanned barcode (or a product code)
  onRowEnter(row: BatchRow, value: string): void {
    const text = value.trim().toLowerCase();
    if (!text) return;
    const p = this.products().find(x => (x.unitBarcode ?? '').toLowerCase() === text || hasExtraBarcode(x.extraBarcodes, text) || (x.productCode ?? '').toLowerCase() === text);
    if (p) {
      this.setMaterial(row, p.productId);
      return;
    }
    this.productService.productGetByBarcode({ barcode: value.trim() }).subscribe({
      next: (found) => found?.productId ? this.setMaterial(row, found.productId)
        : this.notice.say(this.transloco.translate('recipes.messages.notFound', { barcode: value.trim() }), 'warning'),
      error: (err) => this.showError(err)
    });
  }

  private setMaterial(row: BatchRow, materialId: number): void {
    if (materialId === this.productId()) {
      this.notice.say(this.transloco.translate('recipes.messages.notItself'), 'warning');
      return;
    }
    if (this.rows().some(r => r.key !== row.key && r.materialId === materialId)) {
      this.notice.say(this.transloco.translate('recipes.messages.alreadyAdded'), 'warning');
      return;
    }
    // Its base unit and cost (on hand at the location shows once saved)
    this.service.recipe(materialId).subscribe({
      next: (m) => {
        this.patchRow(row.key, { materialId, materialName: m.productName, unitName: m.unitName, unitCost: m.unitCost, quantity: 1, onHand: null });
        this.rowQuery.set('');
        const rows = this.rows();
        if (rows[rows.length - 1]?.key === row.key) this.addRow();
      },
      error: (err) => this.showError(err)
    });
  }

  private patchRow(key: number, change: Partial<BatchRow>): void {
    this.rows.update(rows => rows.map(r => r.key === key ? { ...r, ...change } : r));
  }

  // ---- Toolbar ----
  async backToList(): Promise<void> {
    if ((await this.canLeave())) this.router.navigate(['/production']);
  }

  async newProduction(): Promise<void> {
    if (!(await this.canLeave())) return;
    if (this.route.snapshot.paramMap.get('id')) this.router.navigate(['/production/new']);
    else this.reset();
  }

  private payload(): ProductionSave | null {
    if (!this.locationId()) { this.notice.say(this.transloco.translate('production.messages.chooseLocation'), 'warning'); return null; }
    if (!this.productId()) { this.notice.say(this.transloco.translate('production.messages.chooseProduct'), 'warning'); return null; }
    const quantity = this.quantity();
    if (!(quantity > 0)) { this.notice.say(this.transloco.translate('production.messages.quantity'), 'warning'); return null; }
    if (!this.isKilogram() && !Number.isInteger(quantity)) {
      this.notice.say(this.transloco.translate('production.messages.wholeUnits'), 'warning');
      return null;
    }
    return {
      productionDate: this.productionDate() || null,
      locationId: this.locationId()!,
      productId: this.productId()!,
      quantity,
      productionNote: this.note().trim() || null,
      lines: this.lines().map(l => ({ materialId: l.materialId!, quantity: l.quantity })),
    };
  }

  private saveRequest(): Observable<Production> | null {
    const dto = this.payload();
    if (!dto) return null;
    const current = this.current();
    return current ? this.service.update(current.productionId, dto) : this.service.create(dto);
  }

  save(): void {
    const request = this.saveRequest();
    if (request) this.run(request, 'production.messages.saved');
  }

  // Saves the draft as it is on the screen, then posts it
  async post(): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate('production.messages.confirmPost')))) return;
    const request = this.saveRequest();
    if (!request) return;
    this.run(request.pipe(tap(p => this.current.set(p)), switchMap(p => this.service.post(p.productionId))), 'production.messages.posted');
  }

  async unpost(): Promise<void> {
    const current = this.current();
    if (!current || !(await this.notice.ask(this.transloco.translate('production.messages.confirmUnpost'), { danger: true }))) return;
    this.run(this.service.unpost(current.productionId), 'production.messages.unposted');
  }

  async cancel(): Promise<void> {
    const current = this.current();
    if (!current || !(await this.notice.ask(this.transloco.translate('production.messages.confirmCancel'), { danger: true }))) return;
    this.run(this.service.cancel(current.productionId), 'production.messages.cancelled');
  }

  private run(request: Observable<Production>, messageKey: string): void {
    const wasNew = !this.current();
    this.isBusy.set(true);
    request.subscribe({
      next: (p) => {
        this.isBusy.set(false);
        this.show(p);
        this.notice.say(this.transloco.translate(messageKey, { code: p.productionCode }), 'warning');
        // A new production saved: its own address, so a refresh opens it
        if (wasNew) this.router.navigate(['/production', p.productionId], { replaceUrl: true });
      },
      error: (err) => {
        this.isBusy.set(false);
        this.showError(err);
        // A failed post may have saved the draft first: show what is saved
        const current = this.current();
        if (current) this.open(current.productionId);
      }
    });
  }

  statusClass(statusId: number): string {
    return statusId === 2 ? 'bg-emerald-100 text-emerald-800' : statusId === 3 ? 'bg-gray-200 text-gray-600' : 'bg-amber-100 text-amber-800';
  }

  private showError(err: any): void {
    if (err?.status === 403) return;   // already reported by the interceptor
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}

function isoDate(daysFromToday: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromToday);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}
