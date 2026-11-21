import { PosCustomerAccountView } from '../pos-customer-account';
import { PosCheckout } from '../pos-checkout';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';
import { Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule } from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';
import { TouchField } from '../../../shared/components/touch/touch-field';
import { TouchPad } from '../../../shared/components/touch/touch-pad';
import { PosTerminalGate } from '../../../shared/components/pos-terminal-gate/pos-terminal-gate';
import { PosBase } from '../pos-base';
import { Categoryservice } from '../../../core/services/category/categoryservice';
import { environment } from '../../../core/environments/environment';
import { CategoryDto } from '../../../shared/dto/category-dto';
import { PosCatalogItem } from '../../../shared/interfaces/pos-catalog-item';
import { CartItem } from '../../../shared/interfaces/cart-item';
import { PricePipe } from '../../../shared/pipes/price.pipe';

// A category of the picture POS, with its active sub-categories
interface GridCategory {
  id: number;
  parentId: number | null;
  name: string;
  imageUrl: string | null;
  children: GridCategory[];
}

// Sales > POS (pictures): the categories and the products as picture tiles; choosing a category shows
// the products of it and of all its sub-categories. Everything about the sale itself (stock, cart,
// discounts, payments, saving, receipt, holding) is PosBase - the same as the list design (Pos), so
// both save the same orders and can resume each other's held carts.
@Component({
  selector: 'app-pos-grid',
  imports: [ToolbarBack, PricePipe, CommonModule, ReactiveFormsModule, TranslocoDirective, PosTerminalGate, TouchField, TouchPad, PosCheckout, PosCustomerAccountView],
  templateUrl: './pos-grid.html',
})
export class PosGrid extends PosBase {
  private readonly categoryService = inject(Categoryservice);

  catalog = signal<PosCatalogItem[]>([]);
  catalogLoaded = signal(false);
  private categoryRoots = signal<GridCategory[]>([]);

  // The categories drilled into (breadcrumb) and the one the products are filtered by: the last of
  // the path, or a category without sub-categories picked among its siblings. Nothing = all products.
  path = signal<GridCategory[]>([]);
  pickedId = signal<number | null>(null);
  gridSearch = signal('');

  constructor() {
    super();
    this.categoryService.getCategoryTree().subscribe({
      next: (tree) => this.categoryRoots.set(this.buildTree(tree)),
      error: (err) => console.error('Failed to load categories', err)
    });
  }

  // The API's tree, flattened and rebuilt from the parent ids (active categories only)
  private buildTree(tree: CategoryDto[]): GridCategory[] {
    const flat: CategoryDto[] = [];
    const walk = (nodes: CategoryDto[] | undefined) => (nodes ?? []).forEach(n => { flat.push(n); walk(n.children); });
    walk(tree);

    const byId = new Map<number, GridCategory>();
    for (const c of flat) {
      const inactive = c.isActive === false || (c.isActive as unknown) === 0;
      if (inactive || byId.has(c.categoryId)) continue;
      byId.set(c.categoryId, {
        id: c.categoryId,
        parentId: c.categoryParentId ?? null,
        name: (c.categoryName ?? '').trim(),
        imageUrl: c.categoryImageUrl || null,
        children: []
      });
    }
    const roots: GridCategory[] = [];
    for (const c of byId.values()) {
      const parent = c.parentId !== null ? byId.get(c.parentId) : undefined;
      if (parent) parent.children.push(c); else roots.push(c);
    }
    const sort = (list: GridCategory[]) => {
      list.sort((a, b) => a.name.localeCompare(b.name));
      list.forEach(c => sort(c.children));
    };
    sort(roots);
    return roots;
  }

  // The category tiles on screen: the sub-categories of the last category drilled into, or the top ones
  readonly visibleCategories = computed(() => {
    const path = this.path();
    return path.length ? path[path.length - 1].children : this.categoryRoots();
  });

  readonly filterCategory = computed<GridCategory | null>(() => {
    const picked = this.pickedId();
    if (picked !== null) return this.visibleCategories().find(c => c.id === picked) ?? null;
    const path = this.path();
    return path.length ? path[path.length - 1] : null;
  });

  // Product tiles per category, counting its sub-categories too
  readonly countByCategory = computed(() => {
    const direct = new Map<number, number>();
    for (const item of this.catalog()) {
      if (item.categoryId !== null) direct.set(item.categoryId, (direct.get(item.categoryId) ?? 0) + 1);
    }
    const total = new Map<number, number>();
    const count = (c: GridCategory): number => {
      const n = (direct.get(c.id) ?? 0) + c.children.reduce((sum, child) => sum + count(child), 0);
      total.set(c.id, n);
      return n;
    };
    this.categoryRoots().forEach(count);
    return total;
  });

  readonly products = computed(() => {
    const category = this.filterCategory();
    let ids: Set<number> | null = null;
    if (category) {
      ids = new Set<number>();
      const add = (c: GridCategory) => { ids!.add(c.id); c.children.forEach(add); };
      add(category);
    }
    const term = this.gridSearch().trim().toLowerCase();
    return this.catalog().filter(item =>
      (!ids || (item.categoryId !== null && ids.has(item.categoryId))) &&
      (!term ||
        (item.productNameEn ?? '').toLowerCase().includes(term) ||
        (item.productNameAr ?? '').toLowerCase().includes(term) ||
        item.unitBarcode.toLowerCase().includes(term) ||
        (item.extraBarcodes ?? '').toLowerCase().includes(term) ||
        (item.productCode ?? '').toLowerCase().includes(term)));
  });

  // A category with sub-categories opens them; one without filters the products (again = off)
  pickCategory(category: GridCategory): void {
    if (category.children.length > 0) {
      this.path.update(p => [...p, category]);
      this.pickedId.set(null);
    } else {
      this.pickedId.set(this.pickedId() === category.id ? null : category.id);
    }
  }

  // Breadcrumb: -1 = all products
  goTo(index: number): void {
    this.path.update(p => p.slice(0, index + 1));
    this.pickedId.set(null);
  }

  isPicked(category: GridCategory): boolean {
    return this.pickedId() === category.id;
  }

  // ---- Tiles ----

  productName(item: PosCatalogItem): string {
    return this.language.current() === 'ar'
      ? (item.productNameAr || item.productNameEn || '')
      : (item.productNameEn || item.productNameAr || '');
  }

  // A tile without a picture: the category's colour and the first letter of the name
  private static readonly tileColors = ['#E3F2FD', '#E8F5E9', '#FFF3E0', '#F3E5F5', '#E0F7FA', '#FCE4EC', '#F1F8E9', '#FFFDE7'];

  tileColor(item: PosCatalogItem): string {
    return PosGrid.tileColors[(item.categoryId ?? 0) % PosGrid.tileColors.length];
  }

  initialOf(item: PosCatalogItem): string {
    return this.productName(item).trim().charAt(0).toUpperCase() || '?';
  }

  unitName(item: PosCatalogItem): string {
    return this.language.current() === 'ar'
      ? (item.unitNameAr || item.unitNameEn || '')
      : (item.unitNameEn || item.unitNameAr || '');
  }

  // Products sold in more than one unit show the unit on the tile
  readonly multiUnit = computed(() => {
    const counts = new Map<number, number>();
    this.catalog().forEach(i => counts.set(i.productId, (counts.get(i.productId) ?? 0) + 1));
    return new Set([...counts].filter(([, n]) => n > 1).map(([id]) => id));
  });

  // How many of this unit are in the cart
  inCart(item: PosCatalogItem): number {
    return this.cartItems().find(c => c.id === item.productId && c.barcode === item.unitBarcode)?.qty ?? 0;
  }

  // The tiles at the prices of the till's location (loaded once the location is known, again when it changes)
  protected override locationChanged(): void {
    super.locationChanged();
    const locationId = this.locationId();
    this.productService.productPosCatalog(locationId).subscribe({
      next: (items) => {
        if (this.locationId() !== locationId) return;
        this.catalog.set(items);
        this.catalogLoaded.set(true);
      },
      error: (err) => {
        this.catalogLoaded.set(true);
        console.error('Failed to load the POS catalog', err);
      }
    });
  }

  // Same line as scanning the unit's barcode on the list design (product + barcode)
  addTile(item: PosCatalogItem): void {
    if (this.lastOrderId()) {
      // The last order is saved: the next tile starts a new one
      this.newOrder();
    }
    const unit = this.multiUnit().has(item.productId) ? this.unitName(item) : '';
    const line: CartItem = {
      id: item.productId,
      barcode: item.unitBarcode,
      name: unit ? `${this.productName(item)} (${unit})` : this.productName(item),
      ...this.priceOf(item),
      stock: 1,
      factor: this.factorOf(item.unitFactor),
      qty: 1,
      isWeighed: !!item.isWeighed
    };
    if (line.isWeighed) {
      // A tile has no weight: the cashier enters it (or scans the scale sticker instead)
      this.askWeight(line.name).then(kg => { if (kg) this.addWeighed(line, kg); });
    } else if (this.checkStock(line.id, line.name, line.factor)) {
      this.addToCart(line);
    }
  }

  imageUrl(path: string | null): string | null {
    if (!path) return null;
    return /^https?:\/\//i.test(path) ? path : `${environment.baseUrl}/${path.replace(/^\/+/, '')}`;
  }

  // A picture that does not load shows the placeholder instead
  brokenImages = signal<Set<string>>(new Set());

  hideImage(url: string | null): void {
    if (url) this.brokenImages.update(s => new Set(s).add(url));
  }

  showImage(url: string | null): boolean {
    return !!url && !this.brokenImages().has(url);
  }
}
