import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, of } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { ProductExportRequest, Productservice } from '../../core/services/product/productservice';
import { Categoryservice } from '../../core/services/category/categoryservice';
import { Brandservice } from '../../core/services/brand/brandservice';
import { ProductLookupService } from '../../core/services/product/productlookupservice';
import { SearchOption, SearchSelect } from '../../shared/components/search-select/search-select';
import { SearchOptionsPipe } from '../../shared/components/search-select/search-options.pipe';
import { Category } from '../../shared/interfaces/category';
import { Brand } from '../../shared/interfaces/brand';
import { Country, ProductNature, ProductType } from '../../shared/interfaces/product-lookups';

import { NoticeService } from '../../core/services/notice/notice-service';
interface ExportColumn { key: string; checked: boolean; }
interface SortLevel { key: string; descending: boolean; }
// Which products go in the file (null = all)
interface ExportFilters {
  search: string;
  categoryId: number | null;
  brandId: number | null;
  productTypeId: number | null;
  productNatureId: number | null;
  countryId: number | null;
  status: 'active' | 'inactive' | 'all';   // active: active products and their active units only
  weighed: boolean | null;                 // sold by weight or not
}
const NO_FILTERS: ExportFilters = { search: '', categoryId: null, brandId: null, productTypeId: null, productNatureId: null, countryId: null, status: 'active', weighed: null };

// The columns an export may have (the API knows the same keys); labels: productExport.columns.<key>
const ALL_COLUMNS = ['productId', 'productCode', 'nameEn', 'nameAr', 'descriptionEn', 'descriptionAr', 'category', 'brand',
  'productType', 'productNature', 'countryCode', 'country', 'unit', 'factor', 'barcode', 'purchasePrice', 'sellPrice',
  'active', 'weighed', 'scaleCode', 'expiryDays', 'scaleDepartmentId', 'createdAt'];
const DEFAULT_CHECKED = ['productCode', 'nameEn', 'nameAr', 'category', 'brand', 'barcode', 'purchasePrice', 'sellPrice', 'active'];
const STORAGE_KEY = 'productExport.options';

// Products > Export products: a CSV of the products with the columns ticked (in the order shown), sorted by
// up to three columns, one row per product (its base unit) or per unit, in UTF-8 (Excel: with BOM) or ANSI
// (Windows Arabic). Filters pick which products: search text, category (with its sub-categories), brand, type,
// nature, country of origin, active, sold by weight. The choices are remembered on this computer.
@Component({
  selector: 'app-productexport',
  imports: [TranslocoDirective, SearchSelect, SearchOptionsPipe],
  templateUrl: './productexport.html',
})
export class Productexport {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly productService = inject(Productservice);
  private readonly transloco = inject(TranslocoService);
  private readonly lookups = inject(ProductLookupService);

  // The lists of the filters
  readonly categories = toSignal(inject(Categoryservice).getAll().pipe(catchError(() => of([] as Category[]))), { initialValue: [] as Category[] });
  readonly brands = toSignal(inject(Brandservice).getAllBrands().pipe(catchError(() => of([] as Brand[]))), { initialValue: [] as Brand[] });
  readonly productTypes = toSignal(this.lookups.productTypes().pipe(catchError(() => of([] as ProductType[]))), { initialValue: [] as ProductType[] });
  readonly productNatures = toSignal(this.lookups.productNatures().pipe(catchError(() => of([] as ProductNature[]))), { initialValue: [] as ProductNature[] });
  readonly countries = toSignal(this.lookups.countries().pipe(catchError(() => of([] as Country[]))), { initialValue: [] as Country[] });

  // Categories with their path ("Clothes › Men › Shirts"), in tree order
  readonly categoryOptions = computed<SearchOption[]>(() => {
    const list = this.categories();
    const byId = new Map(list.map(c => [c.categoryId, c]));
    const path = (id: number): string[] => {
      const names: string[] = [];
      const seen = new Set<number>();
      for (let c = byId.get(id); c && !seen.has(c.categoryId); c = c.categoryParentId ? byId.get(c.categoryParentId) : undefined) {
        seen.add(c.categoryId);
        names.unshift(c.categoryName);
      }
      return names;
    };
    return list.map(c => ({ id: c.categoryId, label: path(c.categoryId).join(' › '), searchText: `${c.categoryNameEn ?? ''} ${c.categoryNameAr ?? ''}` }))
      .sort((a, b) => a.label.localeCompare(b.label));
  });

  filters = signal<ExportFilters>({ ...NO_FILTERS });
  readonly filterCount = computed(() => {
    const f = this.filters();
    return [f.search.trim(), f.categoryId, f.brandId, f.productTypeId, f.productNatureId, f.countryId, f.weighed].filter(v => v !== null && v !== '').length
      + (f.status !== 'active' ? 1 : 0);
  });

  columns = signal<ExportColumn[]>(ALL_COLUMNS.map(key => ({ key, checked: DEFAULT_CHECKED.includes(key) })));
  sort = signal<SortLevel[]>([{ key: 'nameEn', descending: false }]);
  rowsPer = signal<'product' | 'unit'>('product');
  encoding = signal<'utf8bom' | 'utf8' | 'ansi'>('utf8bom');
  separator = signal<',' | ';'>(',');
  exporting = signal(false);

  readonly allColumns = ALL_COLUMNS;
  readonly checkedCount = computed(() => this.columns().filter(c => c.checked).length);

  constructor() {
    this.restore();
  }

  toggle(key: string, checked: boolean): void {
    this.columns.update(list => list.map(c => c.key === key ? { ...c, checked } : c));
  }

  setAll(checked: boolean): void {
    this.columns.update(list => list.map(c => ({ ...c, checked })));
  }

  // Moves a column up (-1) or down (+1): the file has the columns in this order
  move(index: number, step: -1 | 1): void {
    this.columns.update(list => {
      const to = index + step;
      if (to < 0 || to >= list.length) return list;
      const copy = [...list];
      [copy[index], copy[to]] = [copy[to], copy[index]];
      return copy;
    });
  }

  addSort(): void {
    if (this.sort().length >= 3) return;
    const used = new Set(this.sort().map(s => s.key));
    this.sort.update(list => [...list, { key: ALL_COLUMNS.find(k => !used.has(k)) ?? 'productId', descending: false }]);
  }

  setSort(index: number, change: Partial<SortLevel>): void {
    this.sort.update(list => list.map((s, i) => i === index ? { ...s, ...change } : s));
  }

  removeSort(index: number): void {
    this.sort.update(list => list.filter((_, i) => i !== index));
  }

  setFilter(change: Partial<ExportFilters>): void {
    this.filters.update(f => ({ ...f, ...change }));
  }

  clearFilters(): void {
    this.filters.set({ ...NO_FILTERS });
  }

  reset(): void {
    this.clearFilters();
    this.columns.set(ALL_COLUMNS.map(key => ({ key, checked: DEFAULT_CHECKED.includes(key) })));
    this.sort.set([{ key: 'nameEn', descending: false }]);
    this.rowsPer.set('product');
    this.encoding.set('utf8bom');
    this.separator.set(',');
  }

  export(): void {
    const columns = this.columns().filter(c => c.checked).map(c => c.key);
    if (columns.length === 0) {
      this.notice.say(this.transloco.translate('productExport.chooseColumns'), 'warning');
      return;
    }
    const request: ProductExportRequest = {
      columns,
      sort: this.sort(),
      rowsPer: this.rowsPer(),
      encoding: this.encoding(),
      separator: this.separator(),
      includeInactive: this.filters().status !== 'active',
      isActive: this.filters().status === 'inactive' ? false : null,
      isWeighed: this.filters().weighed,
      search: this.filters().search.trim() || null,
      categoryId: this.filters().categoryId,
      brandId: this.filters().brandId,
      productTypeId: this.filters().productTypeId,
      productNatureId: this.filters().productNatureId,
      countryId: this.filters().countryId
    };
    this.save();
    this.exporting.set(true);
    this.productService.exportProducts(request).subscribe({
      next: (blob) => {
        this.exporting.set(false);
        const now = new Date();
        const pad = (n: number) => String(n).padStart(2, '0');
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `products-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}.csv`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      },
      error: async (err: HttpErrorResponse) => {
        this.exporting.set(false);
        // The error comes as a blob too: read its { message }
        let message: string | null = null;
        try { message = JSON.parse(await (err.error as Blob).text())?.message ?? null; } catch { /* not JSON */ }
        if (err.status === 403 && !message) return;   // already reported by the interceptor
        this.notice.say(message || this.transloco.translate('messages.unexpectedError'), 'error');
      }
    });
  }

  // ---- The choices, remembered on this computer ----
  private save(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        columns: this.columns(), sort: this.sort(), rowsPer: this.rowsPer(), encoding: this.encoding(),
        separator: this.separator(), filters: this.filters()
      }));
    } catch { /* storage unavailable: not remembered */ }
  }

  private restore(): void {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
      if (!saved) return;
      // Known columns in the saved order, then any column added since
      const known = (saved.columns ?? []).filter((c: ExportColumn) => ALL_COLUMNS.includes(c.key));
      const missing = ALL_COLUMNS.filter(k => !known.some((c: ExportColumn) => c.key === k)).map(key => ({ key, checked: false }));
      if (known.length) this.columns.set([...known, ...missing]);
      const sort = (saved.sort ?? []).filter((s: SortLevel) => ALL_COLUMNS.includes(s.key)).slice(0, 3);
      this.sort.set(sort);
      if (saved.rowsPer === 'unit' || saved.rowsPer === 'product') this.rowsPer.set(saved.rowsPer);
      if (['utf8bom', 'utf8', 'ansi'].includes(saved.encoding)) this.encoding.set(saved.encoding);
      if (saved.separator === ',' || saved.separator === ';') this.separator.set(saved.separator);
      const f = saved.filters ?? {};
      const id = (v: unknown) => typeof v === 'number' ? v : null;
      this.filters.set({
        search: typeof f.search === 'string' ? f.search : '',
        categoryId: id(f.categoryId), brandId: id(f.brandId), productTypeId: id(f.productTypeId),
        productNatureId: id(f.productNatureId), countryId: id(f.countryId),
        status: ['active', 'inactive', 'all'].includes(f.status) ? f.status : 'active',
        weighed: typeof f.weighed === 'boolean' ? f.weighed : null
      });
    } catch { /* nothing saved, or storage unavailable */ }
  }
}
