import { PosCustomerAccountView } from '../../pos/pos-customer-account';
import { PosMember } from '../../pos/pos-member';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';
import { Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { TouchField } from '../../../shared/components/touch/touch-field';
import { TouchPad } from '../../../shared/components/touch/touch-pad';
import { PosTerminalGate } from '../../../shared/components/pos-terminal-gate/pos-terminal-gate';
import { RestaurantPosBase } from './restaurant-pos-base';
import { Categoryservice } from '../../../core/services/category/categoryservice';
import { environment } from '../../../core/environments/environment';
import { CategoryDto } from '../../../shared/dto/category-dto';
import { PosCatalogItem } from '../../../shared/interfaces/pos-catalog-item';
import { PricePipe } from '../../../shared/pipes/price.pipe';
import { UserStateService } from '../../../core/services/auth/user-state-service';
import { Permission } from '../../../core/security/permissions';

// A category of the menu, with its active sub-categories
interface MenuCategory {
  id: number;
  parentId: number | null;
  name: string;
  imageUrl: string | null;
  children: MenuCategory[];
}

// Sales > Restaurant POS: the floor (tables, takeaway and delivery checks), then a check with the menu as picture
// tiles (copied from the picture POS, pages/pos/pos-grid). The work on the check itself - lines, options, kitchen,
// discounts, payments - is RestaurantPosBase.
@Component({
  selector: 'app-restaurant-pos',
  imports: [ToolbarBack, PricePipe, CommonModule, ReactiveFormsModule, RouterLink, TranslocoDirective, PosTerminalGate, TouchField, TouchPad, PosMember, PosCustomerAccountView],
  templateUrl: './restaurant-pos.html',
})
export class RestaurantPos extends RestaurantPosBase {
  private readonly categoryService = inject(Categoryservice);
  private readonly users = inject(UserStateService);
  private categoryRoots = signal<MenuCategory[]>([]);

  // The kitchen screen and set-up links are shown to those who may open them
  readonly canKitchen = computed(() => this.users.hasPermission(Permission.Kitchen));
  readonly canSetup = computed(() => this.users.hasPermission(Permission.RestaurantSetup));

  // The categories drilled into (breadcrumb) and the one the products are filtered by: the last of
  // the path, or a category without sub-categories picked among its siblings. Nothing = all products.
  path = signal<MenuCategory[]>([]);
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
  private buildTree(tree: CategoryDto[]): MenuCategory[] {
    const flat: CategoryDto[] = [];
    const walk = (nodes: CategoryDto[] | undefined) => (nodes ?? []).forEach(n => { flat.push(n); walk(n.children); });
    walk(tree);

    const byId = new Map<number, MenuCategory>();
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
    const roots: MenuCategory[] = [];
    for (const c of byId.values()) {
      const parent = c.parentId !== null ? byId.get(c.parentId) : undefined;
      if (parent) parent.children.push(c); else roots.push(c);
    }
    const sort = (list: MenuCategory[]) => {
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

  readonly filterCategory = computed<MenuCategory | null>(() => {
    const picked = this.pickedId();
    if (picked !== null) return this.visibleCategories().find(c => c.id === picked) ?? null;
    const path = this.path();
    return path.length ? path[path.length - 1] : null;
  });

  // The products not sold as dishes (service charge, tip, delivery fee) are not on the menu
  private readonly chargeProducts = computed(() => {
    const s = this.settings();
    return new Set([s?.serviceChargeProductId, s?.tipProductId, s?.deliveryFeeProductId].filter((id): id is number => !!id));
  });

  private readonly menuCatalog = computed(() => this.catalog().filter(i => !this.chargeProducts().has(i.productId)));

  // Product tiles per category, counting its sub-categories too
  readonly countByCategory = computed(() => {
    const direct = new Map<number, number>();
    for (const item of this.menuCatalog()) {
      if (item.categoryId !== null) direct.set(item.categoryId, (direct.get(item.categoryId) ?? 0) + 1);
    }
    const total = new Map<number, number>();
    const count = (c: MenuCategory): number => {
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
      const add = (c: MenuCategory) => { ids!.add(c.id); c.children.forEach(add); };
      add(category);
    }
    const term = this.gridSearch().trim().toLowerCase();
    return this.menuCatalog().filter(item =>
      (!ids || (item.categoryId !== null && ids.has(item.categoryId))) &&
      (!term ||
        (item.productNameEn ?? '').toLowerCase().includes(term) ||
        (item.productNameAr ?? '').toLowerCase().includes(term) ||
        item.unitBarcode.toLowerCase().includes(term) ||
        (item.extraBarcodes ?? '').toLowerCase().includes(term) ||
        (item.productCode ?? '').toLowerCase().includes(term)));
  });

  // A category with sub-categories opens them; one without filters the products (again = off)
  pickCategory(category: MenuCategory): void {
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

  isPickedCategory(category: MenuCategory): boolean {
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
    return RestaurantPos.tileColors[(item.categoryId ?? 0) % RestaurantPos.tileColors.length];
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

  // How many of this unit are in the check
  inCart(item: PosCatalogItem): number {
    return this.cartItems().filter(c => c.id === item.productId && c.barcode === item.unitBarcode).reduce((sum, c) => sum + c.qty, 0);
  }

  // The same line as scanning the unit's barcode; a dish with options asks for them first
  addTile(item: PosCatalogItem): void {
    const unit = this.multiUnit().has(item.productId) ? this.unitName(item) : '';
    this.addProduct({
      id: item.productId,
      barcode: item.unitBarcode,
      name: unit ? `${this.productName(item)} (${unit})` : this.productName(item),
      ...this.priceOf(item),
      stock: 1,
      factor: this.factorOf(item.unitFactor),
      qty: 1,
      isWeighed: !!item.isWeighed
    });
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
