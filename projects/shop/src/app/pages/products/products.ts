import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslocoDirective } from '@jsverse/transloco';
import { ShopCatalog } from '../../shop/catalog';
import { ProductCard } from '../../shop/product-card';
import { ProductDto } from '@shared/dto/product-dto';

type Sort = 'featured' | 'newest' | 'priceLow' | 'priceHigh' | 'discount' | 'name';
const PAGE = 24;

// All products: the catalogue with a search (?q=), a category (?category=, with its sub-categories), offers only
// (?offers=1), a price range and the order; the filters are in the address, so a filtered list can be shared.
// 24 products at a time ("Show more").
@Component({
  selector: 'app-products',
  imports: [TranslocoDirective, RouterLink, ProductCard],
  templateUrl: './products.html',
})
export class Products {
  readonly catalog = inject(ShopCatalog);
  private readonly router = inject(Router);
  private readonly params = toSignal(inject(ActivatedRoute).queryParamMap);

  readonly q = computed(() => (this.params()?.get('q') ?? '').trim());
  readonly categoryId = computed(() => Number(this.params()?.get('category')) || null);
  readonly offersOnly = computed(() => this.params()?.get('offers') === '1');
  readonly sort = computed(() => (this.params()?.get('sort') as Sort) || 'featured');
  readonly minPrice = computed(() => this.num(this.params()?.get('min')));
  readonly maxPrice = computed(() => this.num(this.params()?.get('max')));
  readonly shown = signal(PAGE);
  readonly filtersOpen = signal(false);   // phones: the filters panel
  readonly sorts: Sort[] = ['featured', 'newest', 'priceLow', 'priceHigh', 'discount', 'name'];

  readonly category = computed(() => this.catalog.category(this.categoryId()));
  // The category's own sub-categories (to go further down), else its brothers
  readonly subCategories = computed(() => {
    const id = this.categoryId();
    if (!id) return this.catalog.topCategories();
    const kids = this.catalog.categories().filter(c => c.categoryParentId === id && this.catalog.hasProducts(c.categoryId));
    return kids.length ? kids : this.catalog.categories().filter(c => c.categoryParentId === (this.category()?.categoryParentId ?? null) && !!c.categoryParentId && this.catalog.hasProducts(c.categoryId));
  });
  // The way up: Home > top category > ... > this category
  readonly trail = computed(() => {
    const list = [];
    let c = this.category();
    for (let i = 0; c && i < 20; i++) { list.unshift(c); c = this.catalog.category(c.categoryParentId); }
    return list;
  });

  readonly results = computed(() => {
    const q = this.q().toLowerCase();
    const cats = this.categoryId() ? this.catalog.withSubCategories(this.categoryId()!) : null;
    const min = this.minPrice(), max = this.maxPrice();
    let list = this.catalog.products().filter(p =>
      (!cats || (p.categoryId != null && cats.has(p.categoryId)))
      && (!this.offersOnly() || this.catalog.isOffer(p))
      && (min == null || p.unitSell >= min) && (max == null || p.unitSell <= max)
      && (!q || `${p.productName} ${p.productCode ?? ''} ${p.unitBarcode ?? ''} ${this.catalog.categoryName(p.categoryId)}`.toLowerCase().includes(q)));
    const by: Record<Sort, (a: ProductDto, b: ProductDto) => number> = {
      featured: (a, b) => (b.sold ?? 0) - (a.sold ?? 0) || this.catalog.discountPercent(b) - this.catalog.discountPercent(a) || b.productId - a.productId,
      newest: (a, b) => this.catalog.added(b) - this.catalog.added(a) || b.productId - a.productId,
      priceLow: (a, b) => a.unitSell - b.unitSell,
      priceHigh: (a, b) => b.unitSell - a.unitSell,
      discount: (a, b) => this.catalog.discountPercent(b) - this.catalog.discountPercent(a),
      name: (a, b) => a.productName.localeCompare(b.productName),
    };
    return [...list].sort(by[this.sort()] ?? by.featured);
  });
  readonly page = computed(() => this.results().slice(0, this.shown()));
  readonly hasFilters = computed(() => !!(this.q() || this.categoryId() || this.offersOnly() || this.minPrice() != null || this.maxPrice() != null));

  private num(v: string | null | undefined): number | null {
    const n = v == null || v === '' ? NaN : Number(v);
    return isFinite(n) ? n : null;
  }

  // Change one filter in the address (null removes it); the list starts again from the top
  set(key: string, value: string | number | null): void {
    this.shown.set(PAGE);
    this.router.navigate([], { queryParams: { [key]: value === '' ? null : value }, queryParamsHandling: 'merge' });
  }

  setPrice(min: string, max: string): void {
    this.shown.set(PAGE);
    this.router.navigate([], { queryParams: { min: min || null, max: max || null }, queryParamsHandling: 'merge' });
  }

  clear(): void {
    this.shown.set(PAGE);
    this.router.navigate([], { queryParams: { sort: this.sort() === 'featured' ? null : this.sort() } });
  }

  more(): void {
    this.shown.update(n => n + PAGE);
  }

  // How many products a category has (with its sub-categories)
  countIn(categoryId: number): number {
    const ids = this.catalog.withSubCategories(categoryId);
    return this.catalog.products().filter(p => p.categoryId != null && ids.has(p.categoryId)).length;
  }
}
