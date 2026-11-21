import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, map, of } from 'rxjs';
import { CarouselModule, OwlOptions } from 'ngx-owl-carousel-o';
import { TranslocoDirective } from '@jsverse/transloco';
import { LanguageService } from '@core/i18n/languageservice';
import { ShopBanner, ShopBannersService } from '@core/services/settings/shop-banners';
import { CompanyStateService } from '@core/services/company/company-state-service';
import { Cartservice } from '@core/services/cart/cartservice';
import { PricePipe } from '@shared/pipes/price.pipe';
import { ShopCatalog } from '../../shop/catalog';
import { ProductCard } from '../../shop/product-card';

// The two images beside the carousel until the back office sets side banners
const DEFAULT_SIDE_IMAGES = ['/images/grocery-banner.png', '/images/grocery-banner-2.jpeg'];

// The shop's front page: the banners (Shop Banners in the back office), what the shop offers, the categories, the
// products on offer, the newest and the best sellers
@Component({
  selector: 'app-home',
  imports: [CarouselModule, RouterLink, TranslocoDirective, ProductCard, PricePipe],
  templateUrl: './home.html',
  styleUrl: './home.css',
})
export class Home implements OnInit {
  readonly catalog = inject(ShopCatalog);
  readonly company = inject(CompanyStateService);
  private readonly cart = inject(Cartservice);
  private readonly language = inject(LanguageService);
  private readonly bannersService = inject(ShopBannersService);

  readonly freeFrom = computed(() => this.cart.info()?.freeShippingFrom ?? 0);
  readonly shippingFee = computed(() => this.cart.info()?.shippingFee ?? 0);

  // ---- Banners: no active carousel slide, a welcome panel instead; no side banner, the built-in images ----
  readonly banners = signal<ShopBanner[]>([]);
  readonly heroBanners = computed(() => this.banners().filter(b => b.placement === 'HERO'));
  readonly sideSlots = computed(() => {
    const side = this.banners().filter(b => b.placement === 'SIDE').slice(0, 2);
    return [0, 1].map(i => side[i] ?? { defaultImage: DEFAULT_SIDE_IMAGES[i] });
  });
  readonly heroOptions = computed<OwlOptions>(() => ({
    loop: this.heroBanners().length > 1, mouseDrag: true, touchDrag: true, pullDrag: false, dots: true,
    autoplay: this.heroBanners().length > 1, autoplayTimeout: 5000, autoplaySpeed: 800, autoplayHoverPause: true,
    navSpeed: 700, navText: ['', ''], items: 1, nav: false, rtl: this.language.isRtl()
  }));

  // ---- The sections ----
  readonly categories = computed(() => this.catalog.topCategories().slice(0, 12));
  readonly offers = computed(() => [...this.catalog.offers()].sort((a, b) => this.catalog.discountPercent(b) - this.catalog.discountPercent(a)).slice(0, 10));
  // Added in the last 60 days, the newest first (no section when nothing is new)
  readonly newest = computed(() => {
    const from = Date.now() - 60 * 24 * 3600 * 1000;
    return this.catalog.products().filter(p => this.catalog.added(p) >= from)
      .sort((a, b) => this.catalog.added(b) - this.catalog.added(a) || b.productId - a.productId).slice(0, 10);
  });
  // Really sold in the last 90 days (the API counts orders, posted invoices and returns), the most first
  readonly bestSellers = computed(() => this.catalog.products().filter(p => (p.sold ?? 0) > 0)
    .sort((a, b) => (b.sold ?? 0) - (a.sold ?? 0) || a.productName.localeCompare(b.productName)).slice(0, 10));

  ngOnInit(): void {
    this.catalog.load();
    this.company.ensureLoaded();
    this.bannersService.getActive().subscribe({
      next: (b) => this.banners.set(b ?? []),
      error: (err) => console.error('Failed to load the home page banners', err)
    });
  }

  bannerTitle(b: ShopBanner): string {
    return (this.language.current() === 'ar' ? (b.titleAr || b.titleEn) : (b.titleEn || b.titleAr)) ?? '';
  }

  bannerSubtitle(b: ShopBanner): string {
    return (this.language.current() === 'ar' ? (b.subtitleAr || b.subtitleEn) : (b.subtitleEn || b.subtitleAr)) ?? '';
  }

  // A shop page opens in the shop; a web address in a new tab
  isShopLink(link: string | null | undefined): boolean {
    return !!link && link.startsWith('/') && !link.startsWith('//');
  }

  // How many products a category has (with its sub-categories)
  countIn(categoryId: number): number {
    const ids = this.catalog.withSubCategories(categoryId);
    return this.catalog.products().filter(p => p.categoryId != null && ids.has(p.categoryId)).length;
  }
}
