import { computed, inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';
import { ToastrService } from 'ngx-toastr';
import { Productservice } from '@core/services/product/productservice';
import { Categoryservice } from '@core/services/category/categoryservice';
import { Cartservice } from '@core/services/cart/cartservice';
import { UserStateService } from '@core/services/auth/user-state-service';
import { environment } from '@core/environments/environment';
import { ProductDto } from '@shared/dto/product-dto';
import { Category } from '@shared/interfaces/category';

// The shop's catalogue, loaded once and shared by every page: the products the shop sells and the categories.
// Also the helpers the pages share: image addresses, a product's category, offers, adding to the cart.
@Injectable({ providedIn: 'root' })
export class ShopCatalog {
  private readonly productService = inject(Productservice);
  private readonly categoryService = inject(Categoryservice);
  private readonly cart = inject(Cartservice);
  private readonly userState = inject(UserStateService);
  private readonly router = inject(Router);
  private readonly toastr = inject(ToastrService);
  private readonly transloco = inject(TranslocoService);

  readonly products = signal<ProductDto[]>([]);
  readonly categories = signal<Category[]>([]);
  readonly loaded = signal(false);
  private requested = false;

  private readonly byId = computed(() => new Map(this.categories().map(c => [c.categoryId, c])));
  // The categories that have products (with their sub-categories): an empty one is not shown in the shop
  private readonly withProducts = computed(() => {
    const ids = new Set<number>();
    for (const p of this.products()) {
      let c = this.category(p.categoryId);
      for (let i = 0; c && i < 20; i++) { ids.add(c.categoryId); c = this.category(c.categoryParentId); }
    }
    return ids;
  });
  // The top categories (the menu bar, the home page)
  readonly topCategories = computed(() => this.categories().filter(c => !c.categoryParentId && c.isActive !== false && this.withProducts().has(c.categoryId)));

  hasProducts(categoryId: number): boolean {
    return this.withProducts().has(categoryId);
  }
  // Products with a special price (sold below their price before)
  readonly offers = computed(() => this.products().filter(p => this.isOffer(p)));

  load(): void {
    if (this.requested) return;
    this.requested = true;
    let left = 2;
    const done = () => { if (--left === 0) this.loaded.set(true); };
    this.productService.productShopGetAll().subscribe({
      // the model of sizes / colours is not sold itself
      next: (l) => { this.products.set((l ?? []).filter(p => p.isActive !== false)); done(); },
      error: () => done()
    });
    this.categoryService.getAll().subscribe({
      next: (l) => { this.categories.set(l ?? []); done(); },
      error: () => done()
    });
  }

  imageUrl(path: string | null | undefined): string {
    if (!path) return '';
    if (/^https?:\/\//i.test(path)) return path;
    const cleaned = path.replace(/\\/g, '/').replace(/\/\/+/g, '/').replace(/^\//, '');
    return `${(environment.baseUrl ?? '').replace(/\/+$/, '')}/${cleaned}`;
  }

  category(id: number | null | undefined): Category | undefined {
    return id ? this.byId().get(id) : undefined;
  }

  categoryName(id: number | null | undefined): string {
    return this.category(id)?.categoryName ?? '';
  }

  // A category and all the categories under it
  withSubCategories(id: number): Set<number> {
    const ids = new Set<number>([id]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const c of this.categories())
        if (c.categoryParentId && ids.has(c.categoryParentId) && !ids.has(c.categoryId)) { ids.add(c.categoryId); grew = true; }
    }
    return ids;
  }

  // The top category a category is under (itself when it is a top one)
  topOf(id: number | null | undefined): Category | undefined {
    let c = this.category(id);
    for (let i = 0; c?.categoryParentId && i < 20; i++) c = this.category(c.categoryParentId);
    return c;
  }

  isOffer(p: ProductDto): boolean {
    return p.regularPrice != null && p.regularPrice > p.unitSell;
  }

  discountPercent(p: ProductDto): number {
    return this.isOffer(p) && p.regularPrice! > 0 ? Math.round((p.regularPrice! - p.unitSell) / p.regularPrice! * 100) : 0;
  }

  // When the product was added (ms), for New arrivals; 0 when it has no date
  added(p: ProductDto): number {
    const t = p.createdAt ? Date.parse(p.createdAt) : NaN;
    return isNaN(t) ? 0 : t;
  }

  quantityInCart(productId: number): number {
    return this.cart.items().find(i => i.id === productId)?.quantity ?? 0;
  }

  // Into the cart (the cart belongs to an account: sign in first). A product with sizes / colours opens to choose one.
  add(p: ProductDto): void {
    if (p.isVariantModel) {
      this.router.navigate(['/productdetails', p.productId]);
      return;
    }
    if (!this.userState.isLoggedIn()) {
      this.router.navigate(['/login'], { queryParams: { returnUrl: this.router.url } });
      return;
    }
    this.cart.addToCart({
      id: p.productId,
      name: p.productName,
      price: p.unitSell,
      regularPrice: p.regularPrice ?? p.unitSell,
      priceSource: p.priceSource ?? null,
      image: this.imageUrl(p.imageCover),
      isWeighed: !!p.isWeighed,
    });
    this.toastr.success(this.transloco.translate('home.messages.addedToCart'), this.transloco.translate('home.messages.info'));
  }

  change(productId: number, by: number): void {
    const q = this.quantityInCart(productId) + by;
    this.cart.updateQuantity(productId, q);
    if (q <= 0) this.toastr.info(this.transloco.translate('home.messages.removedFromCart'), this.transloco.translate('home.messages.info'));
  }
}
