import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule, Location } from '@angular/common';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { catchError, debounceTime, distinctUntilChanged, filter, forkJoin, of, switchMap } from 'rxjs';
import { Productservice } from '../../../core/services/product/productservice';
import { BarcodeLabelsService, CustomLabelLayout, LabelCatalog, LabelCatalogUnit, LabelSize } from '../../../core/services/product/barcode-labels';
import { LanguageService } from '../../../core/i18n/languageservice';
import { ProductDto } from '../../../shared/dto/product-dto';
import { ProductUnitDto } from '../../../shared/dto/product-unit-dto';
import { openPdf } from '../../../shared/utils/open-pdf';
import { PricePipe } from '../../../shared/pipes/price.pipe';

import { NoticeService } from '../../../core/services/notice/notice-service';
// Lines handed over by another screen (Receiving) in the navigation state: { labelItems: [...] }
export interface LabelItemRequest {
  productId: number;
  unitId: number;
  copies: number;
}

// One product unit to print, and how many labels of it
interface LabelLine {
  key: number;
  productId: number;
  productName: string;
  units: ProductUnitDto[];          // the product's active units that have a barcode
  unitId: number;
  copies: number;
}

// A product of the picker: its units with a barcode (the base unit first)
interface PickProduct {
  productId: number;
  name: string;
  categoryId: number | null;
  brandId: number | null;
  units: LabelCatalogUnit[];
}

// The label stock of the custom size, kept for the next visit (this browser)
const CUSTOM_KEY = 'barcodeLabels.custom';
const DEFAULT_CUSTOM: CustomLabelLayout = {
  paper: 'roll', widthMm: 40, heightMm: 30, columns: 1, rows: 1, gapXMm: 2, gapYMm: 0, marginTopMm: 0, marginLeftMm: 0
};
const PAPER_MM: Record<string, [number, number]> = { a4: [210, 297], letter: [215.9, 279.4] };

// Barcode labels: pick product units (search by name or scan a barcode), how many labels of each,
// the label stock, and print them as a PDF. Opened with ?productId= from the product list, or with
// the lines of a document (navigation state labelItems) from Receiving.
@Component({
  selector: 'app-barcodelabels',
  imports: [PricePipe, CommonModule, ReactiveFormsModule, TranslocoDirective],
  templateUrl: './barcodelabels.html',
})
export class Barcodelabels implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly productService = inject(Productservice);
  private readonly labelsService = inject(BarcodeLabelsService);
  private readonly transloco = inject(TranslocoService);
  private readonly language = inject(LanguageService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly location = inject(Location);
  private readonly router = inject(Router);

  // Back to the page that opened this one (the product list, a receiving, ...). Opened directly
  // (a new tab, a reload) there is no such page in the app: then the product list.
  back(): void {
    const navigationId = (this.location.getState() as { navigationId?: number } | null)?.navigationId ?? 1;
    if (navigationId > 1) this.location.back();
    else this.router.navigate(['/products']);
  }

  readonly searchControl = new FormControl('');
  readonly barcodeControl = new FormControl('');
  searchResults = signal<ProductDto[]>([]);
  lines = signal<LabelLine[]>([]);
  isAdding = signal(false);
  private nextKey = 1;

  labelSize = signal<LabelSize>(this.loadSize());
  custom = signal<CustomLabelLayout>(this.loadCustom());
  textScale = signal(1);   // the text and the bars: 0.5 .. 2

  // How many labels one page holds, and why the custom labels do not fit their paper
  readonly perPage = computed(() => {
    const size = this.labelSize();
    if (size === 'a4') return 24;
    if (size !== 'custom') return 1;
    const c = this.custom();
    return c.paper === 'roll' ? c.columns : c.columns * c.rows;
  });
  readonly fitProblem = computed(() => {
    if (this.labelSize() !== 'custom') return null;
    const c = this.custom();
    if (!(c.widthMm >= 10 && c.widthMm <= 300 && c.heightMm >= 8 && c.heightMm <= 300)) return this.transloco.translate('barcodeLabels.custom.badSize');
    if (!(c.columns >= 1 && c.columns <= 10) || (c.paper !== 'roll' && !(c.rows >= 1 && c.rows <= 40)))
      return this.transloco.translate('barcodeLabels.custom.badCount');
    if (!(c.gapXMm >= 0 && c.gapXMm <= 50 && c.gapYMm >= 0 && c.gapYMm <= 50 && c.marginTopMm >= 0 && c.marginTopMm <= 100 && c.marginLeftMm >= 0 && c.marginLeftMm <= 100))
      return this.transloco.translate('barcodeLabels.custom.badGaps');
    const paper = PAPER_MM[c.paper];
    if (!paper) return null;
    const across = c.marginLeftMm + c.widthMm * c.columns + c.gapXMm * (c.columns - 1);
    const down = c.marginTopMm + c.heightMm * c.rows + c.gapYMm * (c.rows - 1);
    if (across > paper[0] + 0.5) return this.transloco.translate('barcodeLabels.custom.tooWide', { need: +across.toFixed(1), paper: paper[0] });
    if (down > paper[1] + 0.5) return this.transloco.translate('barcodeLabels.custom.tooHigh', { need: +down.toFixed(1), paper: paper[1] });
    return null;
  });
  // The preview: the label's shape (at most 220 x 140 px), the text following its size and the text size
  readonly preview = computed(() => {
    const size = this.labelSize();
    const [w, h] = size === 'custom' ? [this.custom().widthMm || 40, this.custom().heightMm || 30]
      : size === 'a4' ? [70, 37.125] : size === '50x30' ? [50, 30] : [38, 25];
    const px = Math.min(220 / w, 140 / h);
    const font = Math.max(5, Math.min(w / 50, h / 30) * 7.5 * (px / 2.835) * this.textScale());
    return { w: Math.round(w * px), h: Math.round(h * px), font, bars: Math.round(h * px * 0.37 * Math.min(this.textScale(), 1.6)), mm: `${+w.toFixed(1)} × ${+h.toFixed(1)} mm` };
  });

  // ---- The product picker: many products at once, by category, brand, or all ----
  pickerOpen = signal(false);
  catalog = signal<LabelCatalog | null>(null);
  catalogLoading = signal(false);
  pickSearch = signal('');
  pickCategory = signal<number | null>(null);
  pickBrand = signal<number | null>(null);
  picked = signal<Set<number>>(new Set());
  pickCopies = signal(1);

  readonly pickProducts = computed<PickProduct[]>(() => {
    const map = new Map<number, PickProduct>();
    for (const u of this.catalog()?.units ?? []) {
      let p = map.get(u.productId);
      if (!p) {
        p = { productId: u.productId, name: this.pick(u.productNameEn, u.productNameAr), categoryId: u.categoryId, brandId: u.brandId, units: [] };
        map.set(u.productId, p);
      }
      p.units.push(u);
    }
    return [...map.values()];
  });
  // The categories as a tree (a sub-category under its parent), for the dropdown
  readonly categoryOptions = computed(() => {
    const cats = this.catalog()?.categories ?? [];
    const out: { id: number; label: string }[] = [];
    const seen = new Set<number>();
    const walk = (parent: number | null, depth: number) => {
      for (const c of cats.filter(x => (x.parentId ?? null) === parent)) {
        if (seen.has(c.categoryId)) continue;
        seen.add(c.categoryId);
        out.push({ id: c.categoryId, label: '   '.repeat(depth) + this.pick(c.nameEn, c.nameAr) });
        walk(c.categoryId, depth + 1);
      }
    };
    walk(null, 0);
    // a category whose parent is not in the list
    for (const c of cats) if (!seen.has(c.categoryId)) out.push({ id: c.categoryId, label: this.pick(c.nameEn, c.nameAr) });
    return out;
  });
  readonly brandOptions = computed(() => (this.catalog()?.brands ?? []).map(b => ({ id: b.brandId, label: this.pick(b.nameEn, b.nameAr) })));
  // A category picks its sub-categories too
  private readonly categoryScope = computed(() => {
    const id = this.pickCategory();
    if (id == null) return null;
    const cats = this.catalog()?.categories ?? [];
    const scope = new Set<number>([id]);
    for (let grew = true; grew;) {
      grew = false;
      for (const c of cats) if (c.parentId != null && scope.has(c.parentId) && !scope.has(c.categoryId)) { scope.add(c.categoryId); grew = true; }
    }
    return scope;
  });
  readonly pickFiltered = computed(() => {
    const text = this.pickSearch().trim().toLowerCase();
    const scope = this.categoryScope();
    const brand = this.pickBrand();
    return this.pickProducts().filter(p =>
      (!scope || (p.categoryId != null && scope.has(p.categoryId))) &&
      (brand == null || p.brandId === brand) &&
      (!text || p.name.toLowerCase().includes(text) || p.units.some(u => u.unitBarcode.toLowerCase().includes(text))));
  });
  // At most 300 rows drawn (Select all still takes every product of the filter)
  readonly pickShown = computed(() => this.pickFiltered().slice(0, 300));
  readonly allFilteredPicked = computed(() => {
    const list = this.pickFiltered();
    const picked = this.picked();
    return list.length > 0 && list.every(p => picked.has(p.productId));
  });
  showName = signal(true);
  showPrice = signal(true);
  printLang = signal<'en' | 'ar'>(this.language.current() === 'ar' ? 'ar' : 'en');

  readonly totalLabels = computed(() => this.lines().reduce((sum, l) => sum + (l.copies || 0), 0));
  // The pages the labels take (sheets, or rows of a roll)
  readonly sheets = computed(() => Math.ceil(this.totalLabels() / Math.max(1, this.perPage())));

  ngOnInit(): void {
    this.searchControl.valueChanges.pipe(
      debounceTime(300),
      distinctUntilChanged(),
      filter(v => (v?.trim().length ?? 0) > 1 || !v),
      switchMap(v => v?.trim()
        ? this.productService.productGetByName({ searchTerm: v.trim() }).pipe(catchError(() => of([])))
        : of([])),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(products => this.searchResults.set(products ?? []));

    const productId = Number(this.route.snapshot.queryParamMap.get('productId'));
    if (productId) this.addProduct(productId);

    const items = (history.state?.labelItems ?? []) as LabelItemRequest[];
    if (items.length > 0) this.addItems(items);
  }

  openPicker(): void {
    this.pickerOpen.set(true);
    this.picked.set(new Set());
    if (this.catalog() || this.catalogLoading()) return;
    this.catalogLoading.set(true);
    this.labelsService.catalog().subscribe({
      next: (c) => { this.catalogLoading.set(false); this.catalog.set(c); },
      error: (err) => { this.catalogLoading.set(false); this.showError(err); }
    });
  }

  closePicker(): void {
    this.pickerOpen.set(false);
  }

  togglePick(productId: number): void {
    this.picked.update(s => {
      const next = new Set(s);
      if (next.has(productId)) next.delete(productId); else next.add(productId);
      return next;
    });
  }

  // Every product of the filter (not only the rows drawn), or none of them
  toggleAllFiltered(): void {
    const all = this.allFilteredPicked();
    this.picked.update(s => {
      const next = new Set(s);
      for (const p of this.pickFiltered()) {
        if (all) next.delete(p.productId); else next.add(p.productId);
      }
      return next;
    });
  }

  setPickCopies(value: string): void {
    this.pickCopies.set(Math.min(1000, Math.max(1, Math.floor(Number(value) || 1))));
  }

  // The products picked join the list: their base unit (else their first unit with a barcode); a product already
  // there gets more labels
  addPicked(): void {
    const ids = this.picked();
    const copies = this.pickCopies();
    const products = this.pickProducts().filter(p => ids.has(p.productId));
    if (products.length === 0) return;
    const lines = this.lines().map(l => ({ ...l }));
    for (const p of products) {
      const unit = p.units.find(u => u.unitFactor === 1) ?? p.units[0];
      const same = lines.find(l => l.productId === p.productId && l.unitId === unit.unitId);
      if (same) { same.copies = Math.min(1000, same.copies + copies); continue; }
      lines.push({
        key: this.nextKey++, productId: p.productId, productName: p.name, unitId: unit.unitId, copies,
        units: p.units.map(u => ({
          unitId: u.unitId, unitTypeName: u.unitNameEn || u.unitNameAr || '', unitNameAr: u.unitNameAr,
          unitFactor: u.unitFactor, unitBarcode: u.unitBarcode, unitPurchasePrice: 0, unitSell: u.unitSell
        } as ProductUnitDto))
      });
    }
    this.lines.set(lines);
    this.pickerOpen.set(false);
    this.notice.say(this.transloco.translate('barcodeLabels.picker.added', { count: products.length }), 'success');
  }

  // ---- The label size ----
  setSize(size: LabelSize): void {
    this.labelSize.set(size);
    this.store('barcodeLabels.size', size);
  }

  setPaper(paper: CustomLabelLayout['paper']): void {
    const next = { ...this.custom(), paper };
    if (paper === 'roll') next.rows = 1;
    else if (next.rows < 2) next.rows = 8;
    this.saveCustom(next);
  }

  setCustomNumber(field: Exclude<keyof CustomLabelLayout, 'paper'>, value: string): void {
    const n = Number(String(value).replace(',', '.'));
    const whole = field === 'columns' || field === 'rows';
    this.saveCustom({ ...this.custom(), [field]: Number.isFinite(n) ? (whole ? Math.floor(n) : n) : 0 });
  }

  setTextScale(value: string): void {
    this.textScale.set(Math.min(2, Math.max(0.5, Number(value) || 1)));
  }

  private saveCustom(next: CustomLabelLayout): void {
    this.custom.set(next);
    this.store(CUSTOM_KEY, JSON.stringify(next));
  }

  private loadSize(): LabelSize {
    try {
      const v = localStorage.getItem('barcodeLabels.size');
      return v === '50x30' || v === 'a4' || v === 'custom' ? v : '38x25';
    } catch { return '38x25'; }
  }

  private loadCustom(): CustomLabelLayout {
    try {
      const v = JSON.parse(localStorage.getItem(CUSTOM_KEY) ?? 'null');
      return v && typeof v === 'object' ? { ...DEFAULT_CUSTOM, ...v } : { ...DEFAULT_CUSTOM };
    } catch { return { ...DEFAULT_CUSTOM }; }
  }

  private store(key: string, value: string): void {
    try { localStorage.setItem(key, value); } catch { /* a private window: not kept */ }
  }

  // A document's lines: each unit with its number of labels. A unit without a barcode is left out
  // and the products concerned are named.
  addItems(items: LabelItemRequest[]): void {
    const productIds = [...new Set(items.map(i => i.productId))];
    this.isAdding.set(true);
    forkJoin(productIds.map(id => forkJoin({
      product: this.productService.productGetById(id),
      units: this.productService.getProductUnits(id)
    }))).subscribe({
      next: (loaded) => {
        this.isAdding.set(false);
        const skipped: string[] = [];
        const lines: LabelLine[] = [];
        loaded.forEach(({ product, units }, i) => {
          const productId = productIds[i];
          const name = this.pick(product.productNameEn, product.productNameAr);
          const withBarcode = (units ?? []).filter(u => !!u.unitBarcode?.trim());
          for (const item of items.filter(x => x.productId === productId)) {
            if (!withBarcode.some(u => u.unitId === item.unitId)) {
              skipped.push(name);
              continue;
            }
            const copies = Math.min(1000, Math.max(1, Math.ceil(item.copies || 1)));
            const same = lines.find(l => l.productId === productId && l.unitId === item.unitId);
            if (same) same.copies = Math.min(1000, same.copies + copies);
            else lines.push({ key: this.nextKey++, productId, productName: name, units: withBarcode, unitId: item.unitId, copies });
          }
        });
        this.lines.update(current => [...current, ...lines]);
        if (skipped.length > 0)
          this.notice.say(this.transloco.translate('barcodeLabels.messages.skippedNoBarcode', { products: [...new Set(skipped)].join(this.language.current() === 'ar' ? '، ' : ', ') }), 'warning');
      },
      error: (err) => {
        this.isAdding.set(false);
        this.showError(err);
      }
    });
  }

  // Scanning a barcode adds that unit of the product
  scanBarcode(): void {
    const barcode = this.barcodeControl.value?.trim();
    if (!barcode) return;
    this.productService.productGetByBarcode({ barcode }).subscribe({
      next: (product) => {
        if (!product?.productId) {
          this.notice.say(this.transloco.translate('barcodeLabels.messages.barcodeNotFound', { barcode }), 'warning');
          return;
        }
        this.addProduct(product.productId, barcode);
        this.barcodeControl.setValue('');
      },
      error: (err) => this.showError(err)
    });
  }

  pickResult(product: ProductDto): void {
    this.addProduct(product.productId);
    this.searchControl.setValue('', { emitEvent: false });
    this.searchResults.set([]);
  }

  // Adds the product (the unit with that barcode, else its first unit with a barcode); again = one more label
  addProduct(productId: number, barcode?: string): void {
    this.isAdding.set(true);
    forkJoin({
      product: this.productService.productGetById(productId),
      units: this.productService.getProductUnits(productId)
    }).subscribe({
      next: ({ product, units }) => {
        this.isAdding.set(false);
        const withBarcode = (units ?? []).filter(u => !!u.unitBarcode?.trim());
        if (withBarcode.length === 0) {
          this.notice.say(this.transloco.translate('barcodeLabels.messages.noBarcode'), 'warning');
          return;
        }
        const unit = withBarcode.find(u => u.unitBarcode === barcode) ?? withBarcode[0];
        const existing = this.lines().find(l => l.productId === productId && l.unitId === unit.unitId);
        if (existing) {
          this.setCopies(existing.key, String(existing.copies + 1));
          return;
        }
        const name = this.pick(product.productNameEn, product.productNameAr);
        this.lines.update(lines => [...lines, {
          key: this.nextKey++, productId, productName: name, units: withBarcode, unitId: unit.unitId, copies: 1
        }]);
      },
      error: (err) => {
        this.isAdding.set(false);
        this.showError(err);
      }
    });
  }

  unitOf(line: LabelLine): ProductUnitDto | undefined {
    return line.units.find(u => u.unitId === line.unitId);
  }

  unitName(unit: ProductUnitDto): string {
    return this.pick(unit.unitTypeName, unit.unitNameAr);
  }

  setUnit(key: number, unitId: string): void {
    this.lines.update(lines => lines.map(l => l.key === key ? { ...l, unitId: Number(unitId) } : l));
  }

  setCopies(key: number, value: string): void {
    const copies = Math.min(1000, Math.max(0, Math.floor(Number(value) || 0)));
    this.lines.update(lines => lines.map(l => l.key === key ? { ...l, copies } : l));
  }

  removeLine(key: number): void {
    this.lines.update(lines => lines.filter(l => l.key !== key));
  }

  clear(): void {
    this.lines.set([]);
  }

  print(): void {
    const items = this.lines().filter(l => l.copies > 0)
      .map(l => ({ productId: l.productId, unitId: l.unitId, copies: l.copies }));
    if (items.length === 0) {
      this.notice.say(this.transloco.translate('barcodeLabels.messages.nothingToPrint'), 'warning');
      return;
    }
    const problem = this.fitProblem();
    if (problem) {
      this.notice.say(problem, 'warning');
      return;
    }
    openPdf(this.labelsService.print({
      items,
      labelSize: this.labelSize(),
      showName: this.showName(),
      showPrice: this.showPrice(),
      lang: this.printLang(),
      textScale: this.textScale(),
      custom: this.labelSize() === 'custom' ? this.custom() : null
    }), (err) => this.showError(err), this.transloco);
  }

  // The name in the page language, falling back to the other
  private pick(en: string | null | undefined, ar: string | null | undefined): string {
    return (this.language.current() === 'ar' ? (ar || en) : (en || ar)) ?? '';
  }

  private showError(err: any): void {
    if (err?.status === 403) return; // already reported by the interceptor
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
