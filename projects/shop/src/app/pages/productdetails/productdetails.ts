import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { DatePipe } from '@angular/common';
import { Productservice } from '@core/services/product/productservice';
import { Cartservice } from '@core/services/cart/cartservice';
import { UserStateService } from '@core/services/auth/user-state-service';
import { catchError, forkJoin, of, switchMap, tap } from 'rxjs';
import { environment } from '@core/environments/environment';
import { ProductDto } from '@shared/dto/product-dto';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { ToastrService } from 'ngx-toastr';
import { PricePipe } from '@shared/pipes/price.pipe';
import { ShopCatalog } from '../../shop/catalog';
import { ProductCard } from '../../shop/product-card';

// A product in the shop: a gallery of its cover and its other images, the price of its base unit,
// and adding it to the cart (sign-in first).
@Component({
  selector: 'app-productdetails',
  imports: [PricePipe, TranslocoDirective, RouterLink, DatePipe, ProductCard],
  templateUrl: './productdetails.html',
  styleUrl: './productdetails.css',
})
export class Productdetails implements OnInit {

  private readonly activatedRoute = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly productsService = inject(Productservice);
  private readonly cartService = inject(Cartservice);
  private readonly userState = inject(UserStateService);
  private readonly transloco = inject(TranslocoService);
  private readonly toastr = inject(ToastrService);
  readonly catalog = inject(ShopCatalog);

  readonly freeFrom = computed(() => this.cartService.info()?.freeShippingFrom ?? 0);
  readonly shippingFee = computed(() => this.cartService.info()?.shippingFee ?? 0);
  // Home > top category > ... > the product's category
  readonly trail = computed(() => {
    const list = [];
    let c = this.catalog.category(this.productDetails()?.categoryId);
    for (let i = 0; c && i < 20; i++) { list.unshift(c); c = this.catalog.category(c.categoryParentId); }
    return list;
  });
  // Others of the same category (else of the same top category), the best sellers first
  readonly related = computed(() => {
    const p = this.productDetails();
    if (!p?.categoryId) return [];
    const same = this.catalog.products().filter(x => x.productId !== p.productId && x.categoryId === p.categoryId);
    const top = this.catalog.topOf(p.categoryId);
    const ids = top ? this.catalog.withSubCategories(top.categoryId) : new Set<number>();
    const list = same.length >= 5 ? same : [...same, ...this.catalog.products().filter(x => x.productId !== p.productId && x.categoryId !== p.categoryId && x.categoryId != null && ids.has(x.categoryId))];
    return list.sort((a, b) => (b.sold ?? 0) - (a.sold ?? 0)).slice(0, 5);
  });

  productDetails = signal<ProductDto | null>(null);
  isLoading = signal(true);
  errorMessage = signal('');

  // The cover first, then the product's other images (each once)
  images = signal<string[]>([]);
  selectedIndex = signal(0);
  readonly selectedImage = computed(() => this.images()[this.selectedIndex()] ?? '');

  readonly inCart = computed(() => {
    const id = this.productDetails()?.productId;
    return this.cartService.items().find(i => i.id === id)?.quantity ?? 0;
  });

  ngOnInit(): void {
    this.catalog.load();
    this.activatedRoute.paramMap.pipe(
      tap(() => {
        this.isLoading.set(true);
        this.errorMessage.set('');
        this.selectedIndex.set(0);
      }),
      switchMap((params) => {
        const productId = Number(params.get('id'));
        if (!productId) return of(null);
        return forkJoin({
          product: this.productsService.getSpecificProduct(String(productId)),
          // The gallery is extra: without it the page still shows the cover
          images: this.productsService.getProductImages(productId).pipe(catchError(() => of([])))
        }).pipe(catchError((err) => {
          console.error('API Error:', err);
          return of(null);
        }));
      })
    ).subscribe((res) => {
      this.isLoading.set(false);
      if (!res?.product) {
        this.productDetails.set(null);
        return;
      }
      const product = (res.product.data ?? res.product) as ProductDto;
      this.productDetails.set(product);

      const urls = [product.imageCover, ...(res.images ?? []).map(i => i.imageUrl)]
        .filter((u): u is string => !!u)
        .map(u => this.getImageUrl(u));
      this.images.set([...new Set(urls)]);
    });
  }

  select(index: number): void {
    this.selectedIndex.set(index);
  }

  previous(): void {
    const n = this.images().length;
    if (n > 1) this.selectedIndex.set((this.selectedIndex() - 1 + n) % n);
  }

  next(): void {
    const n = this.images().length;
    if (n > 1) this.selectedIndex.set((this.selectedIndex() + 1) % n);
  }

  addToCart(): void {
    const product = this.productDetails();
    if (!product) return;
    // The cart belongs to an account
    if (!this.userState.isLoggedIn()) {
      this.router.navigate(['/login'], { queryParams: { returnUrl: this.router.url } });
      return;
    }
    this.cartService.addToCart({
      id: product.productId,
      name: product.productName,
      price: product.unitSell,
      regularPrice: product.regularPrice ?? product.unitSell,
      priceSource: product.priceSource ?? null,
      image: this.getImageUrl(product.imageCover || ''),
      isWeighed: !!product.isWeighed,
    });
    this.toastr.success(this.transloco.translate('home.messages.addedToCart'), this.transloco.translate('home.messages.info'));
  }

  // Into the cart and straight to it
  buyNow(): void {
    const before = this.inCart();
    this.addToCart();
    if (this.userState.isLoggedIn() && this.inCart() > before) this.router.navigate(['/cart']);
  }

  // "Save 15%": the special price against the price before
  savePercent(before: number, now: number): number {
    return before > 0 ? Math.round((before - now) / before * 100) : 0;
  }

  private getImageUrl(imageUrl: string): string {
    if (!imageUrl) return '';
    if (imageUrl.startsWith('http://') || imageUrl.startsWith('https://')) return imageUrl;
    const cleaned = imageUrl.replace(/\/\/+/g, '/').replace(/^\//, '');
    const base = environment.baseUrl ?? '';
    return `${base.replace(/\/+$/, '')}/${cleaned}`;
  }
}
