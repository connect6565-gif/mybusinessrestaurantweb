import { Component, computed, inject, OnInit } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { ICartItem } from '@shared/interfaces/icart-item';
import { Cartservice } from '@core/services/cart/cartservice';
import { PricePipe } from '@shared/pipes/price.pipe';
import { ShopCatalog } from '../../shop/catalog';
import { ProductCard } from '../../shop/product-card';

// The cart: the lines (picture, category, price before / now, quantity, line total), how far from free delivery,
// the order summary with the checkout button, and products the customer may also like
@Component({
  selector: 'app-cart',
  imports: [PricePipe, TranslocoDirective, RouterLink, ProductCard],
  templateUrl: './cart.html',
  styleUrl: './cart.css',
})
export class Cart implements OnInit {

  private readonly cartService = inject(Cartservice);
  private readonly router = inject(Router);
  readonly catalog = inject(ShopCatalog);

  items = this.cartService.items;
  itemCount = this.cartService.itemCount;
  subtotal = this.cartService.subtotal;
  saved = this.cartService.saved;
  shippingFee = this.cartService.shippingFee;
  amountToFreeShipping = this.cartService.amountToFreeShipping;
  total = this.cartService.total;
  freeFrom = computed(() => this.cartService.info()?.freeShippingFrom ?? 0);
  lineCount = computed(() => this.items().length);

  // How much of the way to free delivery the cart is (0 - 100)
  freeProgress = computed(() => {
    const from = this.freeFrom();
    return from > 0 ? Math.min(100, Math.round(this.subtotal() / from * 100)) : 100;
  });

  // The shop's product for each line (its category); the cart line has no category of its own
  private readonly byProduct = computed(() => new Map(this.catalog.products().map(p => [p.productId, p])));

  // What to suggest: offers first, then best sellers, never what is already in the cart
  suggestions = computed(() => {
    const inCart = new Set(this.items().map(i => i.id));
    return [...this.catalog.products()]
      .filter(p => !inCart.has(p.productId))
      .sort((a, b) => this.catalog.discountPercent(b) - this.catalog.discountPercent(a) || (b.sold ?? 0) - (a.sold ?? 0))
      .slice(0, 5);
  });

  ngOnInit(): void {
    this.catalog.load();
  }

  categoryName(item: ICartItem): string {
    return this.catalog.categoryName(this.byProduct().get(item.id)?.categoryId);
  }

  imageUrl(item: ICartItem): string {
    return this.catalog.imageUrl(item.image);
  }

  lineSaved(item: ICartItem): number {
    return Math.max(0, ((item.regularPrice ?? item.price) - item.price) * item.quantity);
  }

  incrementQuantity(item: ICartItem) {
    this.cartService.updateQuantity(item.id, item.quantity + 1);
  }

  decrementQuantity(item: ICartItem) {
    this.cartService.updateQuantity(item.id, item.quantity - 1);
  }

  removeItem(id: number) {
    this.cartService.removeFromCart(id);
  }

  checkout() {
    this.router.navigate(['/checkout']);
  }

  continueShopping() {
    this.router.navigate(['/products']);
  }
}
