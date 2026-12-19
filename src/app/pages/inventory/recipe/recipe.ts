import { hasExtraBarcode } from '../../../shared/utils/extra-barcodes';
import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { catchError, debounceTime, distinctUntilChanged, of, switchMap } from 'rxjs';
import { Productservice } from '../../../core/services/product/productservice';
import { Productionservice } from '../../../core/services/Inventory/productionservice';
import { ProductDto } from '../../../shared/dto/product-dto';
import { Recipe } from '../../../shared/interfaces/production';
import { PricePipe } from '../../../shared/pipes/price.pipe';

import { NoticeService } from '../../../core/services/notice/notice-service';
// One line of the materials table: the product is typed or scanned in the row ("barcode - name"),
// as on the other documents (transfer, receiving ...). materialId null = an empty row.
interface MaterialRow {
  key: number;
  materialId: number | null;
  materialName: string | null;
  unitName: string | null;
  quantity: number;
  unitCost: number;
}

// Inventory > Recipes > a recipe: what ONE base unit of a finished product uses (e.g. "Cashew bag 250 g" =
// 0.250 kg cashews + 1 bag + 1 label). Materials, packing included, are ordinary products in stock.
//   /recipe       a new recipe: choose the finished product first
//   /recipe/:id   the recipe of that product (a new one when it has none yet)
// The toolbar: back to the list, save, delete, produce, new. The materials: a row per material, + adds a row.
@Component({
  selector: 'app-recipe',
  imports: [PricePipe, CommonModule, ReactiveFormsModule, TranslocoDirective],
  templateUrl: './recipe.html',
})
export class RecipePage implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(Productionservice);
  private readonly productService = inject(Productservice);
  private readonly transloco = inject(TranslocoService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  recipe = signal<Recipe | null>(null);
  rows = signal<MaterialRow[]>([]);
  note = signal('');
  isSaving = signal(false);
  loading = signal(false);
  private saved = signal('');           // the lines and note as last loaded / saved (to see unsaved changes)
  private nextKey = 1;

  // Every product, for the suggestions of the rows ("barcode - name")
  products = signal<ProductDto[]>([]);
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

  // The finished product of a new recipe
  readonly productSearch = new FormControl('');
  productResults = signal<ProductDto[]>([]);

  readonly materials = computed(() => this.rows().filter(r => r.materialId !== null));
  readonly unitCost = computed(() => round3(this.materials().reduce((s, l) => s + (Number(l.quantity) || 0) * (l.unitCost || 0), 0)));
  readonly isDirty = computed(() => !!this.recipe() && this.snapshot() !== this.saved());

  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(p => {
      const id = Number(p.get('productId'));
      if (id > 0) this.load(id);
      else this.reset();
    });
    this.productService.productGetAll().subscribe({
      next: (list) => this.products.set(list ?? []),
      error: (err) => console.error('Failed to load products', err)
    });
    this.productSearch.valueChanges.pipe(
      debounceTime(300),
      distinctUntilChanged(),
      switchMap(v => (v?.trim().length ?? 0) > 1
        ? this.productService.productGetByName({ searchTerm: v!.trim() }).pipe(catchError(() => of([])))
        : of([])),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(list => {
      const seen = new Set<number>();
      this.productResults.set((list ?? []).filter(p => !seen.has(p.productId) && !!seen.add(p.productId)).slice(0, 20));
    });
  }

  private snapshot(): string {
    return JSON.stringify({ n: this.note().trim(), l: this.materials().map(l => [l.materialId, Number(l.quantity) || 0]) });
  }

  private emptyRow(): MaterialRow {
    return { key: this.nextKey++, materialId: null, materialName: null, unitName: null, quantity: 1, unitCost: 0 };
  }

  private reset(): void {
    this.recipe.set(null);
    this.rows.set([]);
    this.note.set('');
    this.saved.set(this.snapshot());
  }

  private load(productId: number): void {
    this.loading.set(true);
    this.service.recipe(productId).subscribe({
      next: (r) => { this.loading.set(false); this.show(r); },
      error: (err) => { this.loading.set(false); this.showError(err); }
    });
  }

  private show(r: Recipe): void {
    this.recipe.set(r);
    const rows: MaterialRow[] = r.lines.map(l => ({ key: this.nextKey++, ...l }));
    // A recipe always shows a row to type the next material in
    this.rows.set(rows.length ? rows : [this.emptyRow()]);
    this.note.set(r.recipeNote ?? '');
    this.saved.set(this.snapshot());
  }

  // Unsaved changes are lost on leaving: ask first
  private async canLeave(): Promise<boolean> {
    return !this.isDirty() || (await this.notice.ask(this.transloco.translate('recipes.messages.discardChanges'), { danger: true }));
  }

  // ---- Toolbar ----
  async backToList(): Promise<void> {
    if ((await this.canLeave())) this.router.navigate(['/recipes']);
  }

  async newRecipe(): Promise<void> {
    if (!(await this.canLeave())) return;
    if (this.route.snapshot.paramMap.get('productId')) this.router.navigate(['/recipe']);
    else this.reset();
  }

  async produce(): Promise<void> {
    const r = this.recipe();
    if (!r?.hasRecipe || !(await this.canLeave())) return;
    this.router.navigate(['/production/new'], { queryParams: { productId: r.productId } });
  }

  save(): void {
    const product = this.recipe();
    if (!product) { this.notice.say(this.transloco.translate('formProblems.chooseProduct'), 'warning'); return; }
    const lines = this.materials();
    if (lines.length === 0 || lines.some(l => !(l.quantity > 0))) {
      this.notice.say(this.transloco.translate('recipes.messages.quantities'), 'warning');
      return;
    }
    this.isSaving.set(true);
    this.service.saveRecipe(product.productId, {
      recipeNote: this.note().trim() || null,
      lines: lines.map(l => ({ materialId: l.materialId!, quantity: l.quantity }))
    }).subscribe({
      next: (r) => {
        this.isSaving.set(false);
        this.show(r);
        this.notice.say(this.transloco.translate('recipes.messages.saved', { name: r.productName }), 'success');
      },
      error: (err) => { this.isSaving.set(false); this.showError(err); }
    });
  }

  async remove(): Promise<void> {
    const product = this.recipe();
    if (!product?.hasRecipe) return;
    if (!(await this.notice.ask(this.transloco.translate('recipes.messages.confirmDelete', { name: product.productName }), { danger: true }))) return;
    this.service.deleteRecipe(product.productId).subscribe({
      next: () => this.router.navigate(['/recipes']),
      error: (err) => this.showError(err)
    });
  }

  // ---- The finished product of a new recipe ----

  // A barcode typed and Enter: that product
  scanProduct(): void {
    const barcode = this.productSearch.value?.trim();
    if (!barcode) return;
    this.productService.productGetByBarcode({ barcode }).subscribe({
      next: (p) => p?.productId ? this.pickProduct(p.productId) : this.notice.say(this.transloco.translate('recipes.messages.notFound', { barcode }), 'warning'),
      error: (err) => this.showError(err)
    });
  }

  // The recipe of that product: its own page (an existing recipe opens as it is)
  pickProduct(productId: number): void {
    this.productSearch.setValue('', { emitEvent: false });
    this.productResults.set([]);
    this.router.navigate(['/recipe', productId], { replaceUrl: true });
  }

  // ---- The rows ----

  addRow(): void {
    this.rows.update(rows => [...rows, this.emptyRow()]);
  }

  removeRow(key: number): void {
    this.rows.update(rows => {
      const left = rows.filter(r => r.key !== key);
      return left.length ? left : [this.emptyRow()];   // keep one row to type in
    });
  }

  displayName(row: MaterialRow): string {
    if (row.materialId === null) return '';
    const p = this.products().find(x => x.productId === row.materialId);
    return p ? `${p.unitBarcode} - ${p.productName}` : (row.materialName ?? '');
  }

  // Typing in a row: the suggestions follow; a suggestion picked, or a barcode / code typed exactly, sets the material
  onRowInput(row: MaterialRow, value: string): void {
    this.rowQuery.set(value);
    const text = value.trim();
    if (!text) {
      this.patchRow(row.key, { materialId: null, materialName: null, unitName: null, unitCost: 0 });
      return;
    }
    const p = this.products().find(x => `${x.unitBarcode} - ${x.productName}` === value);
    if (p) this.setMaterial(row, p.productId);
  }

  // Enter in a row: a scanned barcode (or a product code) sets the material
  onRowEnter(row: MaterialRow, value: string): void {
    const text = value.trim().toLowerCase();
    if (!text) return;
    const p = this.products().find(x => (x.unitBarcode ?? '').toLowerCase() === text || hasExtraBarcode(x.extraBarcodes, text) || (x.productCode ?? '').toLowerCase() === text);
    if (p) {
      this.setMaterial(row, p.productId);
      return;
    }
    // A barcode of another unit (a carton ...): the API knows every barcode
    this.productService.productGetByBarcode({ barcode: value.trim() }).subscribe({
      next: (found) => found?.productId ? this.setMaterial(row, found.productId)
        : this.notice.say(this.transloco.translate('recipes.messages.notFound', { barcode: value.trim() }), 'warning'),
      error: (err) => this.showError(err)
    });
  }

  private setMaterial(row: MaterialRow, materialId: number): void {
    const product = this.recipe();
    if (!product) return;
    if (materialId === product.productId) {
      this.notice.say(this.transloco.translate('recipes.messages.notItself'), 'warning');
      this.patchRow(row.key, { materialId: null });
      return;
    }
    if (this.rows().some(r => r.key !== row.key && r.materialId === materialId)) {
      this.notice.say(this.transloco.translate('recipes.messages.alreadyAdded'), 'warning');
      this.patchRow(row.key, { materialId: null });
      return;
    }
    // The material's base unit and its cost
    this.service.recipe(materialId).subscribe({
      next: (m) => {
        this.patchRow(row.key, { materialId, materialName: m.productName, unitName: m.unitName, unitCost: m.unitCost });
        this.rowQuery.set('');
        // The last row filled: a new empty one, ready for the next material
        const rows = this.rows();
        if (rows[rows.length - 1]?.key === row.key) this.addRow();
      },
      error: (err) => this.showError(err)
    });
  }

  setQuantity(key: number, value: string): void {
    this.patchRow(key, { quantity: Math.max(0, Number(value) || 0) });
  }

  private patchRow(key: number, change: Partial<MaterialRow>): void {
    this.rows.update(rows => rows.map(r => r.key === key ? { ...r, ...change } : r));
  }

  private showError(err: any): void {
    if (err?.status === 403) return;   // already reported by the interceptor
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}
