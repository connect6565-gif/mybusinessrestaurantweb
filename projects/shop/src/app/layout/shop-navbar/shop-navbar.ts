import { Component, computed, effect, ElementRef, HostListener, inject, OnInit, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { UserStateService } from '@core/services/auth/user-state-service';
import { Cartservice } from '@core/services/cart/cartservice';
import { CompanyStateService } from '@core/services/company/company-state-service';
import { AppLanguage, LanguageService } from '@core/i18n/languageservice';
import { ChangePassword } from '@layout/change-password/change-password';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, filter, map, of } from 'rxjs';
import { PricePipe } from '@shared/pipes/price.pipe';
import { ShopCatalog } from '../../shop/catalog';

// The shop's header: a strip with the phone, email, free delivery and the language; the logo, the product search,
// the customer's account and the cart (with its total); and the categories (each opens All products on it).
// No back-office menus here - those live in the back-office app.
@Component({
  selector: 'app-shop-navbar',
  imports: [RouterLink, RouterLinkActive, TranslocoDirective, ChangePassword, PricePipe],
  templateUrl: './shop-navbar.html',
})
export class ShopNavbar implements OnInit {
  readonly userState = inject(UserStateService);
  readonly company = inject(CompanyStateService);
  readonly language = inject(LanguageService);
  readonly catalog = inject(ShopCatalog);
  private readonly cart = inject(Cartservice);
  private readonly router = inject(Router);
  private readonly elRef = inject(ElementRef);

  readonly itemCount = this.cart.itemCount;
  readonly subtotal = this.cart.subtotal;
  // Delivery is free from this amount (Settings: the shop's shipping); 0: never free
  readonly freeFrom = computed(() => this.cart.info()?.freeShippingFrom ?? 0);
  readonly failedLogo = signal<string | null>(null);
  readonly userMenuOpen = signal(false);
  readonly showChangePassword = signal(false);
  // The search box keeps what was searched (All products ?q=)
  readonly query = signal('');
  // Sign in / Register bring the customer back to the page they were on
  private readonly url = signal('/home');
  readonly returnTo = computed(() => {
    const u = this.url();
    return /^\/(home|login|register)?(\?|$)/.test(u) ? {} : { returnUrl: u };
  });

  constructor() {
    // The cart belongs to the signed-in account: load it whenever someone signs in
    effect(() => {
      if (this.userState.isLoggedIn()) this.cart.loadCartFromDb();
    });
    this.router.events.pipe(filter(e => e instanceof NavigationEnd)).subscribe(() => {
      const q = this.router.parseUrl(this.router.url).queryParams['q'];
      this.query.set(typeof q === 'string' ? q : '');
      this.url.set(this.router.url);
      this.userMenuOpen.set(false);
    });
  }

  ngOnInit(): void {
    this.company.ensureLoaded();
    this.catalog.load();
  }

  search(event: Event): void {
    event.preventDefault();
    const q = this.query().trim();
    this.router.navigate(['/products'], { queryParams: q ? { q } : {} });
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.elRef.nativeElement.contains(event.target)) this.userMenuOpen.set(false);
  }

  changeLanguage(lang: AppLanguage): void {
    this.language.setLanguage(lang);
  }

  signOut(): void {
    this.userMenuOpen.set(false);
    this.userState.clearUser();
  }
}
